-- Everything people can do that changes a booking. Each function checks the
-- caller's role itself. Tables give no direct write access for these actions.

create function private.require_staff() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if not private.is_staff() then
    perform private.fail('not_allowed', 'Only staff can do this');
  end if;
  return auth.uid();
end $$;

create function private.require_superadmin() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if not private.is_superadmin() then
    perform private.fail('not_allowed', 'Only a superadmin can do this');
  end if;
  return auth.uid();
end $$;

create function private.need_text(p_value text, p_key text, p_message text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if coalesce(length(btrim(p_value)), 0) = 0 then perform private.fail(p_key, p_message); end if;
  return btrim(p_value);
end $$;

-- 24-hour periods, rounded up, at least one.
create function private.rental_days(p_pickup timestamptz, p_return timestamptz) returns integer
language sql immutable set search_path = '' as $$
  select greatest(1, ceil(extract(epoch from (p_return - p_pickup)) / 86400))::integer
$$;

-- Pickup hours apply to everyone. The notice period applies to online requests.
create function private.check_times(p_pickup timestamptz, p_return timestamptz, p_online boolean)
returns void language plpgsql stable set search_path = '' as $$
declare
  s public.business_settings;
  pickup_time time;
begin
  select * into s from public.business_settings;
  if p_pickup is null or p_return is null or not isfinite(p_pickup) or not isfinite(p_return)
     or p_return <= p_pickup then
    perform private.fail('bad_times', 'The return must be after the pickup');
  end if;
  pickup_time := (p_pickup at time zone s.time_zone)::time;
  if pickup_time < s.pickup_opens or pickup_time > s.pickup_closes then
    perform private.fail('pickup_hours', format('Pickups are between %s and %s',
      to_char(s.pickup_opens, 'FMHH12:MI AM'), to_char(s.pickup_closes, 'FMHH12:MI AM')));
  end if;
  if p_online and p_pickup < now() + make_interval(mins => s.min_notice_minutes) then
    perform private.fail('short_notice', 'Please choose a later pickup time');
  elsif not p_online and p_pickup < now() - interval '15 minutes' then
    perform private.fail('past_pickup', 'The pickup time has already passed');
  end if;
end $$;

create function private.hold_range(p_pickup timestamptz, p_return timestamptz) returns tstzrange
language sql stable set search_path = '' as $$
  select tstzrange(p_pickup, p_return + make_interval(mins => preparation_gap_minutes))
  from public.business_settings
$$;

create function private.is_overdue(p_car uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bookings
    where car_id = p_car and status = 'active' and return_at < now())
$$;

create function private.lock_booking(p_booking uuid) returns public.bookings
language plpgsql set search_path = '' as $$
declare b public.bookings;
begin
  select * into b from public.bookings where id = p_booking for no key update;
  if b.id is null then perform private.fail('not_found', 'Booking not found'); end if;
  return b;
end $$;

-- Closes out-of-date requests for one car, one customer, or (no arguments) all.
create function private.expire_requests(p_car uuid default null, p_customer uuid default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  update public.bookings set status = 'expired', closed_reason = 'Not confirmed in time'
  where id in (
    select id from public.bookings
    where status = 'pending' and expires_at <= now()
      and ((p_car is null and p_customer is null) or car_id = p_car or customer_id = p_customer)
    order by id for update);
  get diagnostics n = row_count;
  return n;
end $$;

-- Moves a booking's held period. The exclusion constraint refuses overlaps.
create function private.move_hold(p_booking uuid, p_range tstzrange) returns void
language plpgsql set search_path = '' as $$
begin
  update public.reservations set during = p_range where booking_id = p_booking and released_at is null;
exception when exclusion_violation then
  perform private.fail('car_not_free', 'The car is not free for those times');
end $$;

------------------------------------------------------------------ accounts

-- Called once, after the email code is verified. Details come from sign-up.
create function public.complete_sign_up() returns public.profiles
language plpgsql security definer set search_path = '' as $$
declare
  u record; p public.profiles; dob date;
begin
  select id, email, email_confirmed_at, raw_user_meta_data as d into u
    from auth.users where id = auth.uid();
  if u.id is null or u.email_confirmed_at is null then
    perform private.fail('email_not_verified', 'Enter the code we emailed you first');
  end if;
  select * into p from public.profiles where id = u.id;
  if p.id is not null then return p; end if;
  begin
    dob := (u.d ->> 'date_of_birth')::date;
  exception when others then dob := null;
  end;
  if dob is null or dob < date '1900-01-01' then
    perform private.fail('bad_date_of_birth', 'Enter your date of birth');
  elsif dob > ((now() at time zone 'Africa/Accra')::date - interval '18 years')::date then
    perform private.fail('under_18', 'You must be at least 18 to rent a car');
  end if;
  -- The role is never read from sign-up details.
  insert into public.profiles (id, full_name, date_of_birth, email, phone, whatsapp, contact_method)
  values (u.id, u.d ->> 'full_name', dob, u.email, u.d ->> 'phone', u.d ->> 'whatsapp',
    coalesce(u.d ->> 'contact_method', 'email')::public.contact_method)
  returning * into p;
  return p;
end $$;

-- Used once by the setup script with the server's secret key.
create function public.create_first_superadmin(
  p_user uuid, p_full_name text, p_date_of_birth date, p_phone text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('ferds:last-superadmin'));
  if exists (select 1 from public.profiles where role = 'superadmin') then
    perform private.fail('already_set_up', 'A superadmin already exists');
  end if;
  insert into public.profiles (id, full_name, date_of_birth, email, phone, role)
  select id, p_full_name, p_date_of_birth, email, p_phone, 'superadmin' from auth.users
    where id = p_user and email_confirmed_at is not null;
  if not found then perform private.fail('not_found', 'Verified account not found'); end if;
  perform private.write_log('first_superadmin_created', 'profile', p_user::text, '{}');
end $$;

create function public.set_user_role(p_user uuid, p_role public.app_role) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_superadmin();
  update public.profiles set role = p_role where id = p_user;
  if not found then perform private.fail('not_found', 'Account not found'); end if;
end $$;

create function public.set_customer_blocked(p_user uuid, p_blocked boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_staff();
  if p_blocked then perform private.need_text(p_reason, 'reason_needed', 'Give a reason'); end if;
  update public.profiles set is_blocked = p_blocked,
    blocked_reason = case when p_blocked then btrim(p_reason) end
    where id = p_user and role = 'customer';
  if not found then perform private.fail('not_found', 'Customer not found'); end if;
end $$;

------------------------------------------------------------------ cars, terms and settings

create function public.set_car_price(p_car uuid, p_daily_price_pesewas bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_superadmin();
  if p_daily_price_pesewas is null or p_daily_price_pesewas <= 0 then
    perform private.fail('bad_price', 'Enter a price above zero');
  end if;
  -- The first price also makes a newly added car visible.
  update public.cars set daily_price_pesewas = p_daily_price_pesewas,
    is_hidden = case when daily_price_pesewas is null then false else is_hidden end
    where id = p_car and archived_at is null;
  if not found then perform private.fail('not_found', 'Car not found'); end if;
end $$;

create function public.archive_car(p_car uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_superadmin();
  perform 1 from public.cars where id = p_car for no key update;
  if exists (select 1 from public.bookings
    where car_id = p_car and status in ('pending', 'confirmed', 'active')) then
    perform private.fail('car_in_use', 'This car still has open bookings');
  end if;
  update public.cars set archived_at = now(), is_hidden = true where id = p_car and archived_at is null;
  if not found then perform private.fail('not_found', 'Car not found'); end if;
end $$;

create function public.block_car_for_servicing(
  p_car uuid, p_from timestamptz, p_to timestamptz, p_note text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare new_id uuid; me uuid := private.require_staff();
begin
  if p_from is null or p_to is null or p_to <= p_from then
    perform private.fail('bad_times', 'The end must be after the start');
  end if;
  perform 1 from public.cars where id = p_car and archived_at is null for no key update;
  if not found then perform private.fail('not_found', 'Car not found'); end if;
  perform private.expire_requests(p_car);
  insert into public.reservations (car_id, kind, during, note, created_by)
    values (p_car, 'servicing', tstzrange(p_from, p_to), p_note, me) returning id into new_id;
  return new_id;
exception when exclusion_violation then
  perform private.fail('car_not_free', 'The car is already booked or blocked for those times');
end $$;

create function public.remove_servicing_block(p_reservation uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_staff();
  update public.reservations set released_at = now()
    where id = p_reservation and kind = 'servicing' and released_at is null;
  if not found then perform private.fail('not_found', 'Servicing block not found'); end if;
end $$;

create function public.publish_terms(p_body text, p_is_placeholder boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare new_id uuid; me uuid := private.require_superadmin();
begin
  perform private.need_text(p_body, 'terms_needed', 'Enter the terms');
  perform pg_advisory_xact_lock(hashtext('ferds:terms'));
  insert into public.terms_versions (version, body, is_placeholder, published_by)
    select max(version) + 1, p_body, p_is_placeholder, me from public.terms_versions
    returning id into new_id;
  return new_id;
end $$;

-- Includes settings customers must not see, such as the undecided late charge.
create function public.get_all_settings() returns public.business_settings
language plpgsql stable security definer set search_path = '' as $$
declare s public.business_settings;
begin
  perform private.require_staff();
  select * into s from public.business_settings;
  return s;
end $$;

------------------------------------------------------------------ booking requests

-- The chosen car stands for all identical cars. The system assigns a free one.
create function public.request_booking(
  p_car uuid, p_pickup timestamptz, p_return timestamptz,
  p_terms_version uuid, p_accept_terms boolean, p_has_valid_licence boolean)
returns public.bookings language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles; chosen public.cars; c public.cars; b public.bookings; s public.business_settings;
  days integer;
begin
  -- Locking the profile makes one customer's requests run one at a time.
  select * into me from public.profiles where id = auth.uid() for no key update;
  if me.id is null then perform private.fail('sign_in_needed', 'Sign in to book'); end if;
  if me.role <> 'customer' then
    perform private.fail('use_staff_booking', 'Staff make bookings in the admin area');
  end if;
  if me.is_blocked then
    perform private.fail('blocked', 'You cannot make new bookings. Please contact us');
  end if;
  if p_accept_terms is not true then
    perform private.fail('terms_needed', 'Accept the terms and conditions to continue');
  end if;
  if p_has_valid_licence is not true then
    perform private.fail('licence_needed', 'Confirm that your driver''s licence is valid until the return date');
  end if;
  perform private.check_times(p_pickup, p_return, true);
  select * into s from public.business_settings;

  select * into chosen from public.cars where id = p_car and not is_hidden and archived_at is null;
  if chosen.id is null then perform private.fail('car_not_found', 'This car is not available'); end if;

  perform private.expire_requests(null, me.id);
  if (select count(*) from public.bookings where customer_id = me.id and status = 'pending')
     >= s.max_pending_requests then
    perform private.fail('too_many_pending', 'You already have the most requests allowed. Wait for our call or cancel one');
  end if;

  days := private.rental_days(p_pickup, p_return);

  -- Always lock in id order, so simultaneous requests can't deadlock.
  for c in
    select * from public.cars x
    where not x.is_hidden and x.archived_at is null
      and (x.make, x.model, x.daily_price_pesewas, x.features)
        = (chosen.make, chosen.model, chosen.daily_price_pesewas, chosen.features)
      and (x.year, x.car_type, x.transmission, x.seats)
        is not distinct from (chosen.year, chosen.car_type, chosen.transmission, chosen.seats)
    order by x.id for no key update
  loop
    perform private.expire_requests(c.id);
    continue when private.is_overdue(c.id);
    begin
      insert into public.bookings (source, status, car_id, customer_id, customer_name, customer_phone,
        customer_whatsapp, customer_email, contact_method, pickup_at, return_at, daily_price_pesewas,
        rental_days, rental_total_pesewas, terms_version_id, terms_accepted_at, licence_declared_at,
        expires_at, created_by)
      values ('online', 'pending', c.id, me.id, me.full_name, me.phone, me.whatsapp, me.email,
        me.contact_method, p_pickup, p_return, c.daily_price_pesewas, days,
        c.daily_price_pesewas * days, p_terms_version, now(), now(),
        least(now() + make_interval(mins => s.pending_expiry_minutes), p_pickup), me.id)
      returning * into b;
      insert into public.reservations (car_id, kind, booking_id, during, created_by)
      values (c.id, 'booking', b.id, private.hold_range(p_pickup, p_return), me.id);
      return b;
    exception when exclusion_violation then
      null; -- Not free. Try the next identical car.
    end;
  end loop;
  perform private.fail('just_booked', 'This car was just booked');
end $$;

create function public.create_staff_booking(
  p_car uuid, p_pickup timestamptz, p_return timestamptz, p_pickup_place text,
  p_customer uuid default null, p_name text default null, p_phone text default null,
  p_contact_method public.contact_method default null, p_whatsapp text default null, p_email text default null,
  p_landmark text default null, p_map_url text default null, p_return_place text default null,
  p_staff_notes text default null)
returns public.bookings language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_staff();
  cust public.profiles; c public.cars; b public.bookings; days integer; place text;
begin
  if p_customer = me and not private.is_superadmin() then
    perform private.fail('not_allowed', 'Admins cannot make bookings for themselves');
  end if;
  place := private.need_text(p_pickup_place, 'pickup_place_needed', 'Enter the agreed pickup place');
  perform private.check_times(p_pickup, p_return, false);
  if p_customer is not null then
    select * into cust from public.profiles where id = p_customer;
    if cust.id is null then perform private.fail('not_found', 'Customer not found'); end if;
    if cust.is_blocked then perform private.fail('blocked', 'This customer is blocked from booking'); end if;
  else
    perform private.need_text(p_name, 'name_needed', 'Enter the customer''s name');
    perform private.need_text(p_phone, 'phone_needed', 'Enter the customer''s phone number');
    if p_contact_method is null then
      perform private.fail('contact_method_needed', 'Ask how the customer wants to be contacted');
    end if;
  end if;
  select * into c from public.cars
    where id = p_car and archived_at is null and daily_price_pesewas is not null for no key update;
  if c.id is null then perform private.fail('car_not_found', 'This car is not available'); end if;
  perform private.expire_requests(c.id);
  if private.is_overdue(c.id) then
    perform private.fail('car_overdue', 'This car is overdue and cannot be booked until it is returned');
  end if;
  days := private.rental_days(p_pickup, p_return);
  insert into public.bookings (source, status, car_id, customer_id, customer_name, customer_phone,
    customer_whatsapp, customer_email, contact_method, pickup_at, return_at, daily_price_pesewas,
    rental_days, rental_total_pesewas, pickup_place, pickup_landmark, pickup_map_url, return_place, created_by)
  values ('staff', 'confirmed', c.id, cust.id, coalesce(cust.full_name, btrim(p_name)),
    coalesce(cust.phone, p_phone), coalesce(cust.whatsapp, p_whatsapp),
    coalesce(cust.email, nullif(btrim(p_email), '')), coalesce(cust.contact_method, p_contact_method),
    p_pickup, p_return, c.daily_price_pesewas, days, c.daily_price_pesewas * days, place,
    p_landmark, p_map_url, coalesce(nullif(btrim(p_return_place), ''), place), me)
  returning * into b;
  insert into public.rental_records (booking_id, staff_notes) values (b.id, p_staff_notes);
  begin
    insert into public.reservations (car_id, kind, booking_id, during, created_by)
    values (c.id, 'booking', b.id, private.hold_range(p_pickup, p_return), me);
  exception when exclusion_violation then
    perform private.fail('car_not_free', 'The car is not free for those times');
  end;
  return b;
end $$;

------------------------------------------------------------------ calls and confirmation

create function public.log_contact_call(
  p_booking uuid, p_channel public.call_channel, p_reached boolean, p_notes text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_staff(); b public.bookings; new_id uuid;
begin
  b := private.lock_booking(p_booking);
  if b.status not in ('pending', 'confirmed', 'active') then
    perform private.fail('bad_status', 'This booking is closed');
  end if;
  insert into public.contact_calls (booking_id, called_by, channel, customer_reached, notes)
    values (b.id, me, p_channel, p_reached, p_notes) returning id into new_id;
  return new_id;
end $$;

-- Shared by confirming and by later changes. Times are optional.
create function private.apply_booking_details(
  b public.bookings, p_status public.booking_status, p_pickup_place text, p_landmark text,
  p_map_url text, p_return_place text, p_staff_notes text, p_pickup timestamptz, p_return timestamptz)
returns public.bookings language plpgsql set search_path = '' as $$
declare
  place text := private.need_text(p_pickup_place, 'pickup_place_needed', 'Enter the agreed pickup place');
  new_pickup timestamptz := coalesce(p_pickup, b.pickup_at);
  new_return timestamptz := coalesce(p_return, b.return_at);
  days integer; result public.bookings;
begin
  if (new_pickup, new_return) is distinct from (b.pickup_at, b.return_at) then
    perform private.check_times(new_pickup, new_return, false);
    perform 1 from public.cars where id = b.car_id for no key update;
    perform private.expire_requests(b.car_id);
    if private.is_overdue(b.car_id) then
      perform private.fail('car_overdue', 'This car is overdue. Wait until it is returned');
    end if;
    perform private.move_hold(b.id, private.hold_range(new_pickup, new_return));
  end if;
  days := private.rental_days(new_pickup, new_return);
  update public.bookings set status = p_status, pickup_at = new_pickup, return_at = new_return,
    rental_days = days, rental_total_pesewas = daily_price_pesewas * days, pickup_place = place,
    pickup_landmark = nullif(btrim(p_landmark), ''), pickup_map_url = nullif(btrim(p_map_url), ''),
    return_place = coalesce(nullif(btrim(p_return_place), ''), place)
    where id = b.id returning * into result;
  insert into public.rental_records (booking_id, staff_notes) values (b.id, p_staff_notes)
    on conflict (booking_id) do update
    set staff_notes = coalesce(excluded.staff_notes, rental_records.staff_notes);
  return result;
end $$;

create function public.confirm_booking(
  p_booking uuid, p_pickup_place text, p_landmark text default null, p_map_url text default null,
  p_return_place text default null, p_staff_notes text default null,
  p_pickup timestamptz default null, p_return timestamptz default null)
returns public.bookings language plpgsql security definer set search_path = '' as $$
declare b public.bookings;
begin
  perform private.require_staff();
  b := private.lock_booking(p_booking);
  if b.status <> 'pending' then perform private.fail('bad_status', 'Only pending requests can be confirmed'); end if;
  if b.expires_at <= now() then perform private.fail('expired', 'This request has expired'); end if;
  return private.apply_booking_details(b, 'confirmed', p_pickup_place, p_landmark, p_map_url,
    p_return_place, p_staff_notes, p_pickup, p_return);
end $$;

create function public.change_booking(
  p_booking uuid, p_pickup_place text, p_landmark text default null, p_map_url text default null,
  p_return_place text default null, p_staff_notes text default null,
  p_pickup timestamptz default null, p_return timestamptz default null)
returns public.bookings language plpgsql security definer set search_path = '' as $$
declare b public.bookings;
begin
  perform private.require_staff();
  b := private.lock_booking(p_booking);
  if b.status <> 'confirmed' then perform private.fail('bad_status', 'Only confirmed bookings can be changed'); end if;
  return private.apply_booking_details(b, 'confirmed', p_pickup_place, p_landmark, p_map_url,
    p_return_place, p_staff_notes, p_pickup, p_return);
end $$;

create function public.decline_booking(p_booking uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare b public.bookings;
begin
  perform private.require_staff();
  b := private.lock_booking(p_booking);
  update public.bookings set status = 'declined',
    closed_reason = private.need_text(p_reason, 'reason_needed', 'Give a reason') where id = b.id;
end $$;

create function public.cancel_booking(p_booking uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare b public.bookings; staff boolean := private.is_staff();
begin
  -- Someone else's booking looks the same as one that doesn't exist.
  if not staff and not exists (
    select 1 from public.bookings where id = p_booking and customer_id = auth.uid()) then
    perform private.fail('not_found', 'Booking not found');
  end if;
  b := private.lock_booking(p_booking);
  if staff then
    perform private.need_text(p_reason, 'reason_needed', 'Give a reason');
  elsif b.pickup_at <= now() then
    perform private.fail('too_late', 'The pickup time has passed. Please contact us');
  end if;
  update public.bookings set status = 'cancelled',
    closed_reason = coalesce(nullif(btrim(p_reason), ''), 'Cancelled by customer') where id = b.id;
end $$;

create function public.mark_no_show(p_booking uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare b public.bookings;
begin
  perform private.require_staff();
  b := private.lock_booking(p_booking);
  update public.bookings set status = 'no_show' where id = b.id;
end $$;

------------------------------------------------------------------ handover

create function private.lock_for_handover(p_booking uuid) returns public.bookings
language plpgsql set search_path = '' as $$
declare b public.bookings;
begin
  perform private.require_staff();
  b := private.lock_booking(p_booking);
  if b.status <> 'confirmed' then
    perform private.fail('bad_status', 'Handover needs a confirmed booking');
  end if;
  insert into public.rental_records (booking_id) values (b.id) on conflict do nothing;
  return b;
end $$;

-- Step 1
create function public.record_licence_check(
  p_booking uuid, p_licence_expires_on date, p_id_checked boolean, p_licence_checked boolean, p_is_adult boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare b public.bookings;
begin
  b := private.lock_for_handover(p_booking);
  if p_id_checked is not true or p_licence_checked is not true then
    perform private.fail('licence_needed', 'Check both the ID and the driver''s licence');
  end if;
  if p_is_adult is not true then
    perform private.fail('under_18', 'The customer must be at least 18');
  end if;
  if p_licence_expires_on is null
     or p_licence_expires_on < (b.return_at at time zone 'Africa/Accra')::date then
    perform private.fail('licence_expires', 'The driver''s licence must be valid until the return date');
  end if;
  update public.rental_records set licence_expires_on = p_licence_expires_on,
    licence_checked_at = now(), licence_checked_by = auth.uid() where booking_id = b.id;
end $$;

-- Step 2. Customers booked by staff accept the terms here.
create function public.record_documents_signed(
  p_booking uuid, p_customer_accepted_terms boolean default false, p_photo_path text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare b public.bookings;
begin
  b := private.lock_for_handover(p_booking);
  if not exists (select 1 from public.rental_records where booking_id = b.id and licence_checked_at is not null) then
    perform private.fail('licence_needed', 'Check the ID and driver''s licence first');
  end if;
  if b.terms_version_id is null then
    if p_customer_accepted_terms is not true then
      perform private.fail('terms_needed', 'The customer must accept the terms and conditions');
    end if;
    update public.bookings set terms_accepted_at = now(), terms_version_id =
      (select id from public.terms_versions order by version desc limit 1) where id = b.id;
  end if;
  update public.rental_records set documents_signed_at = now(), documents_signed_by = auth.uid(),
    document_photo_path = coalesce(p_photo_path, document_photo_path) where booking_id = b.id;
end $$;

-- Step 3, and later payments for extensions and extra charges.
create function public.record_payment(
  p_booking uuid, p_amount_pesewas bigint, p_method public.payment_method, p_reference text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_staff(); b public.bookings; new_id uuid;
begin
  b := private.lock_booking(p_booking);
  insert into public.payments (booking_id, amount_pesewas, method, reference, recorded_by)
    values (b.id, p_amount_pesewas, p_method, nullif(btrim(p_reference), ''), me) returning id into new_id;
  return new_id;
end $$;

create function public.void_payment(p_payment uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_superadmin(); booking uuid;
begin
  select booking_id into booking from public.payments where id = p_payment;
  if booking is null then perform private.fail('not_found', 'Payment not found'); end if;
  perform private.lock_booking(booking);
  update public.payments set voided_at = now(), voided_by = me,
    void_reason = private.need_text(p_reason, 'reason_needed', 'Give a reason') where id = p_payment;
end $$;

-- Voids the wrong entry and records the right one, so both stay on record.
create function public.correct_payment(
  p_payment uuid, p_amount_pesewas bigint, p_method public.payment_method, p_reference text, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare booking uuid; new_id uuid;
begin
  set constraints public.payments_cover_refunds deferred;
  perform public.void_payment(p_payment, p_reason);
  select booking_id into booking from public.payments where id = p_payment;
  new_id := public.record_payment(booking, p_amount_pesewas, p_method, p_reference);
  -- Checks now that earlier refunds are still covered.
  set constraints public.payments_cover_refunds immediate;
  return new_id;
end $$;

create function public.record_refund(
  p_booking uuid, p_amount_pesewas bigint, p_method public.payment_method, p_refunded_on date, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_superadmin(); b public.bookings; new_id uuid;
begin
  b := private.lock_booking(p_booking);
  insert into public.refunds (booking_id, amount_pesewas, method, refunded_on, reason, recorded_by)
    values (b.id, p_amount_pesewas, p_method, p_refunded_on,
      private.need_text(p_reason, 'reason_needed', 'Give a reason'), me) returning id into new_id;
  return new_id;
end $$;

-- Step 4
create function public.complete_handover(
  p_booking uuid, p_mileage integer, p_fuel_percent integer, p_photo_paths text[])
returns void language plpgsql security definer set search_path = '' as $$
declare b public.bookings; r public.rental_records;
begin
  b := private.lock_for_handover(p_booking);
  select * into r from public.rental_records where booking_id = b.id;
  if r.licence_checked_at is null then
    perform private.fail('licence_needed', 'Check the ID and driver''s licence first');
  elsif r.documents_signed_at is null then
    perform private.fail('documents_needed', 'Record the signed documents first');
  elsif private.amount_held(b.id) < private.amount_due(b.id) then
    perform private.fail('payment_needed', 'Record the full payment first');
  elsif p_mileage is null or p_fuel_percent is null or coalesce(cardinality(p_photo_paths), 0) = 0 then
    perform private.fail('condition_needed', 'Record the mileage, fuel level and condition photos first');
  end if;
  perform 1 from public.cars where id = b.car_id for no key update;
  if private.is_overdue(b.car_id) then
    perform private.fail('car_overdue', 'This car has not been returned yet');
  end if;
  -- An early pickup also has to fit the car's other reservations.
  if now() < b.pickup_at then
    perform private.move_hold(b.id, private.hold_range(now(), b.return_at));
  end if;
  insert into public.condition_photos (booking_id, stage, storage_path)
    select b.id, 'handover', path from unnest(p_photo_paths) path;
  update public.rental_records set handed_over_at = now(), handed_over_by = auth.uid(),
    mileage_out = p_mileage, fuel_out_percent = p_fuel_percent where booking_id = b.id;
  update public.bookings set status = 'active' where id = b.id;
end $$;

------------------------------------------------------------------ during and after the rental

create function public.add_charge(
  p_booking uuid, p_kind public.charge_kind, p_amount_pesewas bigint, p_note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_staff(); b public.bookings; new_id uuid;
begin
  b := private.lock_booking(p_booking);
  if b.status not in ('active', 'completed') then
    perform private.fail('bad_status', 'Extra charges can only be added after handover');
  end if;
  if p_kind = 'extension' then
    perform private.fail('use_extension', 'Use Extend rental to charge extra days');
  end if;
  insert into public.charges (booking_id, kind, amount_pesewas, note, created_by)
    values (b.id, p_kind, p_amount_pesewas, p_note, me) returning id into new_id;
  return new_id;
end $$;

create function public.extend_rental(p_booking uuid, p_new_return timestamptz) returns public.bookings
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_staff(); b public.bookings; held tstzrange; charged integer; extra integer;
begin
  b := private.lock_booking(p_booking);
  if b.status <> 'active' then perform private.fail('bad_status', 'Only active rentals can be extended'); end if;
  if p_new_return is null or not isfinite(p_new_return) or p_new_return <= b.return_at or p_new_return <= now() then
    perform private.fail('bad_times', 'The new return time must be later');
  end if;
  if (select licence_expires_on from public.rental_records where booking_id = b.id)
     < (p_new_return at time zone 'Africa/Accra')::date then
    perform private.fail('licence_expires', 'The driver''s licence must be valid until the return date');
  end if;
  perform 1 from public.cars where id = b.car_id for no key update;
  perform private.expire_requests(b.car_id);
  select during into held from public.reservations where booking_id = b.id;
  perform private.move_hold(b.id, private.hold_range(lower(held), p_new_return));
  select b.rental_days + coalesce(sum(extra_days), 0) into charged
    from public.charges where booking_id = b.id and kind = 'extension';
  extra := private.rental_days(b.pickup_at, p_new_return) - charged;
  if extra > 0 then
    insert into public.charges (booking_id, kind, amount_pesewas, extra_days, created_by)
      values (b.id, 'extension', extra * b.daily_price_pesewas, extra, me);
  end if;
  update public.bookings set return_at = p_new_return where id = b.id returning * into b;
  return b;
end $$;

-- p_charges example: [{"kind":"damage","amount_pesewas":5000,"note":"Scratch"}]
create function public.record_return(
  p_booking uuid, p_returned_at timestamptz, p_mileage integer, p_fuel_percent integer,
  p_damage_notes text default null, p_charges jsonb default '[]', p_photo_paths text[] default '{}')
returns void language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings; r public.rental_records; held tstzrange; wanted timestamptz; next_start timestamptz;
  c jsonb;
begin
  perform private.require_staff();
  b := private.lock_booking(p_booking);
  if b.status <> 'active' then perform private.fail('bad_status', 'Only active rentals can be returned'); end if;
  select * into r from public.rental_records where booking_id = b.id;
  if p_returned_at is null or p_returned_at > now() or p_returned_at < r.handed_over_at then
    perform private.fail('bad_times', 'The return time must be between the handover and now');
  end if;
  if p_mileage is null or p_fuel_percent is null then
    perform private.fail('return_needed', 'Record the mileage and fuel level');
  elsif p_mileage < r.mileage_out then
    perform private.fail('bad_mileage', 'The mileage is lower than at handover');
  end if;
  for c in select * from jsonb_array_elements(coalesce(p_charges, '[]')) loop
    perform public.add_charge(b.id, (c ->> 'kind')::public.charge_kind,
      (c ->> 'amount_pesewas')::bigint, c ->> 'note');
  end loop;
  insert into public.condition_photos (booking_id, stage, storage_path)
    select b.id, 'return', path from unnest(coalesce(p_photo_paths, '{}')) path;

  -- Release unused time, but keep the preparation gap. If the car is late, the
  -- next reservation stays and the gap is cut short.
  perform 1 from public.cars where id = b.car_id for no key update;
  select during into held from public.reservations where booking_id = b.id;
  wanted := upper(private.hold_range(lower(held), greatest(p_returned_at, lower(held) + interval '1 second')));
  select min(lower(during)) into next_start from public.reservations
    where car_id = b.car_id and released_at is null and booking_id is distinct from b.id
      and lower(during) >= upper(held);
  perform private.move_hold(b.id, tstzrange(lower(held), least(wanted, next_start)));

  update public.rental_records set returned_at = p_returned_at, returned_by = auth.uid(),
    mileage_in = p_mileage, fuel_in_percent = p_fuel_percent, damage_notes = nullif(btrim(p_damage_notes), ''),
    gap_was_shortened = coalesce(next_start < wanted, false) where booking_id = b.id;
  update public.bookings set status = 'completed' where id = b.id;
end $$;

-- Money and warnings for staff. Returns nothing to anyone else.
create function public.staff_booking_summary(p_booking uuid default null)
returns table (booking_id uuid, due_pesewas bigint, paid_pesewas bigint, refunded_pesewas bigint,
  balance_pesewas bigint, refund_due_pesewas bigint, is_overdue boolean, next_booking_affected boolean, gap_was_shortened boolean)
language sql stable security definer set search_path = '' as $$
  select b.id, m.due, m.paid, m.refunded, greatest(m.due - m.paid + m.refunded, 0),
    greatest(m.paid - m.refunded - m.due, 0), o.late,
    o.late and exists (
      select 1 from public.reservations n
      where n.car_id = b.car_id and n.released_at is null and n.booking_id is distinct from b.id
        and lower(n.during) >= b.return_at
        and lower(n.during) < now() + make_interval(mins => s.preparation_gap_minutes)),
    coalesce(r.gap_was_shortened, false)
  from public.bookings b
  cross join public.business_settings s
  cross join lateral (select private.amount_due(b.id) as due, private.amount_paid(b.id) as paid,
    private.amount_refunded(b.id) as refunded) m
  cross join lateral (select b.status = 'active' and b.return_at < now() as late) o
  left join public.rental_records r on r.booking_id = b.id
  where private.is_staff() and (p_booking is null or b.id = p_booking)
$$;
