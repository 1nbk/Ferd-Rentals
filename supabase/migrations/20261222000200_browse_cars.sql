-- What visitors see when they look for a car. Identical cars come back as one
-- row, using the same definition of "identical" as request_booking().
--   no dates:  every listed car
--   dates:     only cars free for the whole period, with the total price
--   one car:   that car's row, even when none are free (available = 0)
create function public.browse_cars(
  p_pickup timestamptz default null, p_return timestamptz default null, p_car uuid default null)
returns table (car_id uuid, make text, model text, year integer, car_type text,
  transmission public.transmission, seats integer, features text[], description text,
  daily_price_pesewas bigint, has_sample_details boolean, photos jsonb,
  available integer, rental_days integer, rental_total_pesewas bigint)
language plpgsql stable security definer set search_path = '' as $$
declare days integer; wanted tstzrange;
begin
  if p_pickup is not null or p_return is not null then
    perform private.check_times(p_pickup, p_return, true);
    days := private.rental_days(p_pickup, p_return);
    wanted := private.hold_range(p_pickup, p_return);
  end if;
  return query
  with listed as (
    select c.*, wanted is null or (not private.is_overdue(c.id) and not exists (
        select 1 from public.reservations r left join public.bookings b on b.id = r.booking_id
        where r.car_id = c.id and r.released_at is null and r.during && wanted
          -- An out-of-date request no longer holds the car.
          and (b.status = 'pending' and b.expires_at <= now()) is not true)) as is_free
    from public.cars c where not c.is_hidden and c.archived_at is null
  ), grouped as (
    select l.make, l.model, l.year, l.car_type, l.transmission, l.seats, l.features, l.daily_price_pesewas,
      -- The chosen car, or else one that has a picture, stands for the group.
      (array_agg(l.id order by (l.id = p_car) desc,
        exists (select 1 from public.car_photos f where f.car_id = l.id) desc, l.id))[1] as id,
      bool_or(l.has_sample_details) as sample, (count(*) filter (where l.is_free))::integer as free_count
    from listed l
    group by l.make, l.model, l.year, l.car_type, l.transmission, l.seats, l.features, l.daily_price_pesewas
    having case when p_car is null then bool_or(l.is_free) else bool_or(l.id = p_car) end
  )
  select g.id, g.make, g.model, g.year, g.car_type, g.transmission, g.seats, g.features, c.description,
    g.daily_price_pesewas, g.sample,
    coalesce((select jsonb_agg(jsonb_build_object('path', f.storage_path, 'alt', f.alt_text, 'is_sample', f.is_sample)
      order by f.sort_order, f.id) from public.car_photos f where f.car_id = g.id), '[]'),
    g.free_count, days, g.daily_price_pesewas * days
  from grouped g join public.cars c on c.id = g.id
  order by g.daily_price_pesewas, g.make, g.model, g.id;
end $$;

revoke all on function public.browse_cars(timestamptz, timestamptz, uuid) from public, authenticated, service_role;
grant execute on function public.browse_cars(timestamptz, timestamptz, uuid) to anon, authenticated;
