-- For the staff area: WhatsApp messages sent by hand, failed messages, and free cars with prices.

alter table public.messages
  add column handled_at timestamptz,
  add column handled_by uuid references public.profiles (id) on delete restrict,
  add constraint messages_handled_complete check ((handled_at is null) = (handled_by is null));

-- Staff sent it from their own WhatsApp. Works once, so the first person's name stays.
create function public.mark_whatsapp_sent(p_message uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_staff();
begin
  update public.messages set status = 'sent', sent_at = now(), sent_by = me
    where id = p_message and channel = 'whatsapp' and status = 'staff_task';
  if not found then perform private.fail('already_done', 'This message is already marked as sent'); end if;
end $$;

-- Staff told the customer another way. The message stays on record as failed.
create function public.mark_failure_handled(p_message uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_staff();
begin
  update public.messages set handled_at = now(), handled_by = me
    where id = p_message and status = 'failed' and handled_at is null;
  if not found then perform private.fail('already_done', 'This message is already dealt with'); end if;
end $$;

-- Failures staff still have to deal with. A failed SMS that went on as an email
-- isn't one, unless that email failed too, and then the email is listed.
create function public.failures_to_handle() returns setof public.messages
language sql stable security definer set search_path = '' as $$
  select m.* from public.messages m
  where private.is_staff() and m.status = 'failed' and m.handled_at is null
    and not (m.channel = 'sms' and exists (select 1 from public.messages e
      where e.booking_id = m.booking_id and e.event_key = m.event_key and e.channel = 'email'))
  order by m.created_at
$$;

-- Prices and free cars for staff, who don't need to give notice.
--   no booking:  every listed car, one row for each real car
--   a booking:   only its own car, at its saved price, without counting its own hold
create function public.staff_quote(p_pickup timestamptz, p_return timestamptz, p_booking uuid default null)
returns table (car_id uuid, make text, model text, number_plate text, daily_price_pesewas bigint,
  rental_days integer, rental_total_pesewas bigint, is_free boolean)
language plpgsql stable security definer set search_path = '' as $$
declare days integer; wanted tstzrange; own public.bookings;
begin
  perform private.require_staff();
  if p_booking is not null then
    select * into own from public.bookings where id = p_booking;
    if own.id is null then perform private.fail('not_found', 'Booking not found'); end if;
  end if;
  -- Times that stay the same are always fine, even once the pickup time has passed.
  if (p_pickup, p_return) is distinct from (own.pickup_at, own.return_at) then
    perform private.check_times(p_pickup, p_return, false);
  end if;
  days := private.rental_days(p_pickup, p_return);
  wanted := private.hold_range(p_pickup, p_return);
  return query
  select c.id, c.make, c.model, v.number_plate, x.price, days, x.price * days,
    not private.is_overdue(c.id) and not exists (
      select 1 from public.reservations r left join public.bookings b on b.id = r.booking_id
      where r.car_id = c.id and r.released_at is null and r.during && wanted
        and r.booking_id is distinct from own.id
        and (b.status = 'pending' and b.expires_at <= now()) is not true)
  from public.cars c
  left join public.car_private v on v.car_id = c.id
  cross join lateral (select coalesce(own.daily_price_pesewas, c.daily_price_pesewas) as price) x
  where case when own.id is null then not c.is_hidden and c.archived_at is null else c.id = own.car_id end
  order by x.price, c.make, c.model, v.number_plate nulls last, c.id;
end $$;

revoke all on function public.mark_whatsapp_sent(uuid), public.mark_failure_handled(uuid),
  public.failures_to_handle(), public.staff_quote(timestamptz, timestamptz, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.mark_whatsapp_sent(uuid), public.mark_failure_handled(uuid),
  public.failures_to_handle(), public.staff_quote(timestamptz, timestamptz, uuid) to authenticated;
