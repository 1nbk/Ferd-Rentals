-- Rules the database enforces on every write, whoever makes it.

-- Errors carry a stable key in HINT, so the website can react to them,
-- and a plain-language MESSAGE that is safe to show.
create function private.fail(p_key text, p_message text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = 'P0001', message = p_message, hint = p_key;
end $$;

create function private.my_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid()
$$;

create function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
    where id = auth.uid() and role in ('admin', 'superadmin'))
$$;

create function private.is_superadmin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'superadmin')
$$;

create function private.write_log(p_action text, p_entity text, p_entity_id text, p_details jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.activity_log (actor_id, actor_role, action, entity, entity_id, details)
  values (auth.uid(), private.my_role(), p_action, p_entity, p_entity_id, coalesce(p_details, '{}'))
$$;

-- What the customer owes in total, what they have paid, what they got back,
-- and what the business still holds (paid minus refunded).
create function private.amount_due(p_booking uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select b.rental_total_pesewas
    + coalesce((select sum(c.amount_pesewas) from public.charges c where c.booking_id = b.id), 0)::bigint
  from public.bookings b where b.id = p_booking
$$;

create function private.amount_paid(p_booking uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount_pesewas), 0)::bigint from public.payments
  where booking_id = p_booking and voided_at is null
$$;

create function private.amount_refunded(p_booking uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount_pesewas), 0)::bigint from public.refunds where booking_id = p_booking
$$;

create function private.amount_held(p_booking uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select private.amount_paid(p_booking) - private.amount_refunded(p_booking)
$$;

-- The activity log, published terms and refunds can only be added to.
create function private.refuse_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform private.fail('read_only', tg_table_name || ' records cannot be changed or deleted');
  return null;
end $$;
create trigger activity_log_read_only before update or delete or truncate on public.activity_log
  for each statement execute function private.refuse_change();
create trigger terms_read_only before update or delete or truncate on public.terms_versions
  for each statement execute function private.refuse_change();

create trigger refunds_read_only before update or delete or truncate on public.refunds
  for each statement execute function private.refuse_change();

-- Roles: always keep one superadmin, and log every change.
create function private.guard_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'superadmin' and (tg_op = 'DELETE' or new.role <> 'superadmin') then
    -- One at a time, so two superadmins can't remove each other at the same moment.
    perform pg_advisory_xact_lock(hashtext('ferds:last-superadmin'));
    if not exists (select 1 from public.profiles where role = 'superadmin' and id <> old.id) then
      perform private.fail('last_superadmin', 'The last superadmin cannot be removed or downgraded');
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if new.role <> old.role then
    perform private.write_log('role_changed', 'profile', new.id::text,
      jsonb_build_object('from', old.role, 'to', new.role));
  end if;
  if new.is_blocked <> old.is_blocked then
    perform private.write_log(case when new.is_blocked then 'customer_blocked' else 'customer_unblocked' end,
      'profile', new.id::text, jsonb_build_object('reason', new.blocked_reason));
  end if;
  return new;
end $$;
create trigger profiles_guard before update or delete on public.profiles
  for each row execute function private.guard_profile();

create function private.log_car() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.daily_price_pesewas is distinct from old.daily_price_pesewas then
    perform private.write_log('price_changed', 'car', new.id::text,
      jsonb_build_object('from', old.daily_price_pesewas, 'to', new.daily_price_pesewas));
  end if;
  if new.archived_at is distinct from old.archived_at then
    perform private.write_log('car_archived', 'car', new.id::text, '{}');
  end if;
  return new;
end $$;
create trigger cars_log after update on public.cars
  for each row execute function private.log_car();

create function private.log_settings() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new is distinct from old then
    perform private.write_log('settings_changed', 'business_settings', null,
      jsonb_build_object('from', to_jsonb(old), 'to', to_jsonb(new)));
  end if;
  return new;
end $$;
create trigger settings_log after update on public.business_settings
  for each row execute function private.log_settings();

create function private.log_terms() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.write_log('terms_published', 'terms_version', new.id::text,
    jsonb_build_object('version', new.version));
  return new;
end $$;
create trigger terms_log after insert on public.terms_versions
  for each row execute function private.log_terms();

-- Bookings: starting status, allowed changes, and what each change needs.
create function private.guard_booking() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  rec public.rental_records;
begin
  if tg_op = 'INSERT' then
    if new.source = 'online' then
      if new.status <> 'pending' then
        perform private.fail('bad_status', 'Online bookings must start as Pending');
      end if;
      if new.terms_version_id is distinct from
         (select id from public.terms_versions order by version desc limit 1) then
        perform private.fail('terms_changed', 'Please read and accept the current terms and conditions');
      end if;
    elsif new.status <> 'confirmed' then
      perform private.fail('bad_status', 'Bookings made by staff must start as Confirmed');
    end if;
    return new;
  end if;

  if new.source <> old.source or new.daily_price_pesewas <> old.daily_price_pesewas
     or new.customer_id is distinct from old.customer_id or new.reference <> old.reference then
    perform private.fail('fixed_detail', 'The customer, reference and saved daily price of a booking cannot be changed');
  end if;

  if new.status = old.status then return new; end if;

  if not (case old.status
    when 'pending' then new.status in ('confirmed', 'declined', 'cancelled', 'expired')
    when 'confirmed' then new.status in ('active', 'cancelled', 'no_show')
    when 'active' then new.status = 'completed'
    else false end) then
    perform private.fail('bad_status', format('This booking is %s and cannot become %s', old.status, new.status));
  end if;

  select * into rec from public.rental_records where booking_id = new.id;

  if new.status = 'confirmed' and not exists (
    select 1 from public.contact_calls where booking_id = new.id and customer_reached) then
    perform private.fail('call_needed', 'Log a call where the customer was reached before confirming');
  elsif new.status = 'expired' and old.expires_at > now() then
    perform private.fail('not_expired', 'This request has not expired yet');
  elsif new.status = 'no_show' and new.pickup_at > now() then
    perform private.fail('too_early', 'A no-show can only be marked after the pickup time');
  elsif new.status = 'active' then
    if rec.licence_checked_at is null then
      perform private.fail('licence_needed', 'Check the ID and driver''s licence first');
    elsif rec.licence_expires_on < (new.return_at at time zone 'Africa/Accra')::date then
      perform private.fail('licence_expires', 'The driver''s licence must be valid until the return date');
    elsif rec.documents_signed_at is null or new.terms_version_id is null then
      perform private.fail('documents_needed', 'Record the signed documents first');
    elsif private.amount_held(new.id) < private.amount_due(new.id) then
      perform private.fail('payment_needed', 'Record the full payment first');
    elsif rec.handed_over_at is null or not exists (
      select 1 from public.condition_photos where booking_id = new.id and stage = 'handover') then
      perform private.fail('condition_needed', 'Record the mileage, fuel level and condition photos first');
    end if;
  elsif new.status = 'completed' and rec.returned_at is null then
    perform private.fail('return_needed', 'Record the return details first');
  end if;
  return new;
end $$;
create trigger bookings_guard before insert or update on public.bookings
  for each row execute function private.guard_booking();

create function private.after_booking() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  keys constant text[] := array['pickup_at', 'return_at', 'pickup_place', 'pickup_landmark',
    'pickup_map_url', 'return_place', 'rental_total_pesewas'];
  before_values jsonb; after_values jsonb;
begin
  if tg_op = 'INSERT' then
    perform private.write_log('booking_created', 'booking', new.id::text,
      jsonb_build_object('status', new.status, 'source', new.source));
    return new;
  end if;
  if new.status <> old.status then
    perform private.write_log('booking_status_changed', 'booking', new.id::text,
      jsonb_build_object('from', old.status, 'to', new.status, 'reason', new.closed_reason));
    if new.status in ('declined', 'cancelled', 'expired', 'no_show') then
      update public.reservations set released_at = now()
        where booking_id = new.id and released_at is null;
    end if;
  end if;
  select jsonb_object_agg(k, to_jsonb(old) -> k), jsonb_object_agg(k, to_jsonb(new) -> k)
    into before_values, after_values
    from unnest(keys) k where to_jsonb(old) -> k is distinct from to_jsonb(new) -> k;
  if after_values is not null then
    perform private.write_log('booking_details_changed', 'booking', new.id::text,
      jsonb_build_object('from', before_values, 'to', after_values));
  end if;
  return new;
end $$;
create trigger bookings_after after insert or update on public.bookings
  for each row execute function private.after_booking();

-- Payments: only after the documents are signed, and never more than is owed.
create function private.guard_payment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare b public.bookings;
begin
  if tg_op = 'UPDATE' then
    if old.voided_at is not null or new.amount_pesewas <> old.amount_pesewas
       or new.booking_id <> old.booking_id or new.method <> old.method
       or new.reference is distinct from old.reference
       or new.recorded_by is distinct from old.recorded_by or new.recorded_at <> old.recorded_at then
      perform private.fail('payment_fixed', 'A recorded payment can only be voided, once');
    end if;
    return new;
  end if;
  select * into b from public.bookings where id = new.booking_id for no key update;
  if b.status not in ('confirmed', 'active', 'completed') then
    perform private.fail('bad_status', 'Payments can only be recorded on confirmed or later bookings');
  end if;
  if not exists (select 1 from public.rental_records
    where booking_id = new.booking_id and documents_signed_at is not null) then
    perform private.fail('documents_needed', 'Record the signed documents before taking payment');
  end if;
  if private.amount_held(new.booking_id) + new.amount_pesewas > private.amount_due(new.booking_id) then
    perform private.fail('too_much', 'This is more than the customer owes');
  end if;
  return new;
end $$;
create trigger payments_guard before insert or update on public.payments
  for each row execute function private.guard_payment();

create function private.log_payment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.write_log(case when tg_op = 'INSERT' then 'payment_recorded' else 'payment_voided' end,
    'payment', new.id::text, jsonb_build_object('booking_id', new.booking_id,
      'amount_pesewas', new.amount_pesewas, 'method', new.method, 'reason', new.void_reason));
  return new;
end $$;
create trigger payments_log after insert or update on public.payments
  for each row execute function private.log_payment();

-- Refunds: never more in total than the customer paid. Locking the booking
-- makes simultaneous refunds run one at a time.
create function private.guard_refund() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.bookings where id = new.booking_id for no key update;
  if new.refunded_on > (now() at time zone 'Africa/Accra')::date then
    perform private.fail('bad_date', 'The refund date cannot be in the future');
  end if;
  if new.amount_pesewas > private.amount_held(new.booking_id) then
    perform private.fail('too_much', 'This is more than the customer paid');
  end if;
  return new;
end $$;
create trigger refunds_guard before insert on public.refunds
  for each row execute function private.guard_refund();

create function private.log_refund() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.write_log('refund_recorded', 'refund', new.id::text, jsonb_build_object(
    'booking_id', new.booking_id, 'amount_pesewas', new.amount_pesewas, 'method', new.method,
    'refunded_on', new.refunded_on, 'reason', new.reason));
  return new;
end $$;
create trigger refunds_log after insert on public.refunds
  for each row execute function private.log_refund();

-- Voiding a payment must not leave refunds larger than what was paid. This can
-- be deferred, because a correction voids one payment and then adds another.
create function private.check_refunds_covered() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.amount_held(new.booking_id) < 0 then
    perform private.fail('already_refunded', 'The customer has already been refunded more than this would leave as paid');
  end if;
  return null;
end $$;
create constraint trigger payments_cover_refunds after update on public.payments
  deferrable initially immediate
  for each row execute function private.check_refunds_covered();

create function private.log_charge() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.write_log('charge_added', 'charge', new.id::text, jsonb_build_object(
    'booking_id', new.booking_id, 'kind', new.kind, 'amount_pesewas', new.amount_pesewas));
  return new;
end $$;
create trigger charges_log after insert on public.charges
  for each row execute function private.log_charge();
