-- Refund types, voiding a refund, and money due back after a cancellation.

create type public.refund_kind as enum ('goodwill', 'due_back');

alter table public.refunds
  add column kind public.refund_kind not null,
  add column voided_at timestamptz,
  add column voided_by uuid references public.profiles (id) on delete restrict,
  add column void_reason text check (length(btrim(void_reason)) > 0),
  add constraint refunds_void_complete check (
    (voided_at is null) = (void_reason is null) and (voided_at is null) = (voided_by is null));

-- A booking closed before handover owes nothing.
create or replace function private.amount_due(p_booking uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select case when b.status in ('cancelled', 'declined', 'expired') then 0 else b.rental_total_pesewas
    + coalesce((select sum(c.amount_pesewas) from public.charges c where c.booking_id = b.id), 0)::bigint end
  from public.bookings b where b.id = p_booking
$$;

create or replace function private.amount_refunded(p_booking uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount_pesewas), 0)::bigint from public.refunds
  where booking_id = p_booking and voided_at is null
$$;

-- What still counts towards the price. A goodwill refund is written off, so it
-- is not taken away here. This decides balances, payments and handover.
create or replace function private.amount_held(p_booking uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select private.amount_paid(p_booking) - coalesce((select sum(amount_pesewas) from public.refunds
    where booking_id = p_booking and voided_at is null and kind = 'due_back'), 0)::bigint
$$;

-- The most that can still be given back: paid minus every refund of either type.
create function private.amount_refundable(p_booking uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select private.amount_paid(p_booking) - private.amount_refunded(p_booking)
$$;

create function private.amount_due_back(p_booking uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select greatest(least(private.amount_held(p_booking) - private.amount_due(p_booking),
    private.amount_refundable(p_booking)), 0)
$$;

create or replace function private.check_refunds_covered() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.amount_refundable(new.booking_id) < 0 then
    perform private.fail('already_refunded', 'The customer has already been refunded more than this would leave as paid');
  end if;
  return null;
end $$;

-- Refunds are never deleted. The only change allowed is voiding, once.
drop trigger refunds_read_only on public.refunds;
create trigger refunds_read_only before delete or truncate on public.refunds
  for each statement execute function private.refuse_change();

drop trigger refunds_guard on public.refunds;
create or replace function private.guard_refund() returns trigger
language plpgsql security definer set search_path = '' as $$
declare void_columns constant text[] := array['voided_at', 'voided_by', 'void_reason'];
begin
  if tg_op = 'UPDATE' then
    if old.voided_at is not null or new.voided_at is null
       or to_jsonb(new) - void_columns is distinct from to_jsonb(old) - void_columns then
      perform private.fail('refund_fixed', 'A recorded refund can only be voided, once');
    end if;
    return new;
  end if;
  perform 1 from public.bookings where id = new.booking_id for no key update;
  if new.refunded_on > (now() at time zone 'Africa/Accra')::date then
    perform private.fail('bad_date', 'The refund date cannot be in the future');
  end if;
  if new.amount_pesewas > private.amount_refundable(new.booking_id) then
    perform private.fail('too_much', 'This is more than the customer paid');
  end if;
  if new.kind = 'due_back' and new.amount_pesewas > private.amount_due_back(new.booking_id) then
    perform private.fail('not_due_back', 'This is more than the money due back. Record anything extra as goodwill');
  end if;
  return new;
end $$;
create trigger refunds_guard before insert or update on public.refunds
  for each row execute function private.guard_refund();

drop trigger refunds_log on public.refunds;
create or replace function private.log_refund() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.write_log(case when tg_op = 'INSERT' then 'refund_recorded' else 'refund_voided' end,
    'refund', new.id::text, jsonb_build_object('booking_id', new.booking_id, 'kind', new.kind,
      'amount_pesewas', new.amount_pesewas, 'method', new.method, 'refunded_on', new.refunded_on,
      'reason', case when tg_op = 'INSERT' then new.reason else new.void_reason end));
  return new;
end $$;
create trigger refunds_log after insert or update on public.refunds
  for each row execute function private.log_refund();

-- The type is now a required choice, so the old version goes.
drop function public.record_refund(uuid, bigint, public.payment_method, date, text);
create function public.record_refund(
  p_booking uuid, p_kind public.refund_kind, p_amount_pesewas bigint, p_method public.payment_method,
  p_refunded_on date, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_superadmin(); b public.bookings; new_id uuid;
begin
  b := private.lock_booking(p_booking);
  if p_kind is null then
    perform private.fail('kind_needed', 'Choose goodwill or money due back');
  end if;
  insert into public.refunds (booking_id, kind, amount_pesewas, method, refunded_on, reason, recorded_by)
    values (b.id, p_kind, p_amount_pesewas, p_method, p_refunded_on,
      private.need_text(p_reason, 'reason_needed', 'Give a reason'), me) returning id into new_id;
  return new_id;
end $$;

create function public.void_refund(p_refund uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_superadmin(); booking uuid;
begin
  select booking_id into booking from public.refunds where id = p_refund;
  if booking is null then perform private.fail('not_found', 'Refund not found'); end if;
  perform private.lock_booking(booking);
  update public.refunds set voided_at = now(), voided_by = me,
    void_reason = private.need_text(p_reason, 'reason_needed', 'Give a reason') where id = p_refund;
end $$;

create or replace function public.staff_booking_summary(p_booking uuid default null)
returns table (booking_id uuid, due_pesewas bigint, paid_pesewas bigint, refunded_pesewas bigint,
  balance_pesewas bigint, refund_due_pesewas bigint, is_overdue boolean, next_booking_affected boolean, gap_was_shortened boolean)
language sql stable security definer set search_path = '' as $$
  select b.id, m.due, private.amount_paid(b.id), private.amount_refunded(b.id),
    greatest(m.due - private.amount_held(b.id), 0), private.amount_due_back(b.id), o.late,
    o.late and exists (
      select 1 from public.reservations n
      where n.car_id = b.car_id and n.released_at is null and n.booking_id is distinct from b.id
        and lower(n.during) >= b.return_at
        and lower(n.during) < now() + make_interval(mins => s.preparation_gap_minutes)),
    coalesce(r.gap_was_shortened, false)
  from public.bookings b
  cross join public.business_settings s
  cross join lateral (select private.amount_due(b.id) as due) m
  cross join lateral (select b.status = 'active' and b.return_at < now() as late) o
  left join public.rental_records r on r.booking_id = b.id
  where private.is_staff() and (p_booking is null or b.id = p_booking)
$$;

revoke all on function private.amount_refundable(uuid), private.amount_due_back(uuid),
  public.record_refund(uuid, public.refund_kind, bigint, public.payment_method, date, text),
  public.void_refund(uuid, text) from public, anon, authenticated, service_role;
grant execute on function
  public.record_refund(uuid, public.refund_kind, bigint, public.payment_method, date, text),
  public.void_refund(uuid, text) to authenticated;
