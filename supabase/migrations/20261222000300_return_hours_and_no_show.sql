-- Planned returns have opening hours too, and a paid no-show gets money back.

alter table public.business_settings
  add column return_opens time not null default '07:00',
  add column return_closes time not null default '20:00',
  add constraint business_settings_return_hours check (return_opens < return_closes);
grant select (return_opens, return_closes) on public.business_settings to anon, authenticated;
grant update (return_opens, return_closes) on public.business_settings to authenticated;

-- For planned returns only. record_return() saves the real time, whenever it is.
create function private.check_return_hours(p_return timestamptz) returns void
language plpgsql stable set search_path = '' as $$
declare s public.business_settings; return_time time;
begin
  select * into s from public.business_settings;
  return_time := (p_return at time zone s.time_zone)::time;
  if return_time < s.return_opens or return_time > s.return_closes then
    perform private.fail('return_hours', format('Returns are between %s and %s',
      to_char(s.return_opens, 'FMHH12:MI AM'), to_char(s.return_closes, 'FMHH12:MI AM')));
  end if;
end $$;
revoke all on function private.check_return_hours(timestamptz) from public, anon, authenticated, service_role;

-- Pickup and return hours apply to everyone. The notice period applies to online requests.
create or replace function private.check_times(p_pickup timestamptz, p_return timestamptz, p_online boolean)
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
  perform private.check_return_hours(p_return);
  if p_online and p_pickup < now() + make_interval(mins => s.min_notice_minutes) then
    perform private.fail('short_notice', 'Please choose a later pickup time');
  elsif not p_online and p_pickup < now() - interval '15 minutes' then
    perform private.fail('past_pickup', 'The pickup time has already passed');
  end if;
end $$;

-- Same as before, plus the return hours for the new planned return.
create or replace function public.extend_rental(p_booking uuid, p_new_return timestamptz) returns public.bookings
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_staff(); b public.bookings; held tstzrange; charged integer; extra integer;
begin
  b := private.lock_booking(p_booking);
  if b.status <> 'active' then perform private.fail('bad_status', 'Only active rentals can be extended'); end if;
  if p_new_return is null or not isfinite(p_new_return) or p_new_return <= b.return_at or p_new_return <= now() then
    perform private.fail('bad_times', 'The new return time must be later');
  end if;
  perform private.check_return_hours(p_new_return);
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

-- A no-show never had the car, so it owes nothing and anything paid is due back.
create or replace function private.amount_due(p_booking uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select case when b.status in ('cancelled', 'declined', 'expired', 'no_show') then 0 else b.rental_total_pesewas
    + coalesce((select sum(c.amount_pesewas) from public.charges c where c.booking_id = b.id), 0)::bigint end
  from public.bookings b where b.id = p_booking
$$;
