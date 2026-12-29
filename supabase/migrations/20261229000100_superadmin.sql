-- Superadmin area: nobody changes their own role, and the income report.

create or replace function public.set_user_role(p_user uuid, p_role public.app_role) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_superadmin();
begin
  if p_user = me then
    perform private.fail('own_role', 'You cannot change your own role. Ask another superadmin');
  end if;
  update public.profiles set role = p_role where id = p_user;
  if not found then perform private.fail('not_found', 'Account not found'); end if;
end $$;

-- Money taken and given back between two dates in Ghana, both included. Voided entries don't count.
-- "open" is everything still to settle now, whatever the dates.
create function public.income_report(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare first timestamptz; after_last timestamptz; result jsonb;
begin
  perform private.require_superadmin();
  if p_from is null or p_to is null or p_to < p_from then
    perform private.fail('bad_dates', 'The last day must be on or after the first day');
  end if;
  first := p_from::timestamp at time zone 'Africa/Accra';
  after_last := (p_to + 1)::timestamp at time zone 'Africa/Accra';
  with moves as (
    select p.booking_id, p.method, p.amount_pesewas as received, 0::bigint as refunded, 0::bigint as goodwill
      from public.payments p where p.voided_at is null and p.recorded_at >= first and p.recorded_at < after_last
    union all
    select f.booking_id, f.method, 0, f.amount_pesewas, case when f.kind = 'goodwill' then f.amount_pesewas else 0 end
      from public.refunds f where f.voided_at is null and f.refunded_on between p_from and p_to
  ), handed as (
    select b.car_id, count(*)::int as rentals from public.rental_records r join public.bookings b on b.id = r.booking_id
      where r.handed_over_at >= first and r.handed_over_at < after_last group by b.car_id
  ), per_car as (
    select b.car_id, sum(m.received) as received, sum(m.refunded) as refunded
      from moves m join public.bookings b on b.id = m.booking_id group by b.car_id
  ), cars as (
    select c.id, c.make, c.model, v.number_plate, coalesce(p.received, 0) as received, coalesce(p.refunded, 0) as refunded, coalesce(h.rentals, 0) as rentals
      from public.cars c left join public.car_private v on v.car_id = c.id
      left join per_car p on p.car_id = c.id left join handed h on h.car_id = c.id
      where p.car_id is not null or h.car_id is not null
  ), unsettled as (
    select b.id, b.reference, b.customer_name, b.status, b.pickup_at,
      case when b.status in ('active', 'completed') then greatest(private.amount_due(b.id) - private.amount_held(b.id), 0) else 0 end as balance,
      private.amount_due_back(b.id) as due_back
      from public.bookings b where b.status in ('active', 'completed') or exists (select 1 from public.payments p where p.booking_id = b.id)
  )
  select jsonb_build_object(
    'received', (select coalesce(sum(received), 0) from moves),
    'refunded', (select coalesce(sum(refunded), 0) from moves),
    'goodwill', (select coalesce(sum(goodwill), 0) from moves),
    'rentals', (select coalesce(sum(rentals), 0) from handed),
    'methods', (select coalesce(jsonb_agg(to_jsonb(x) order by x.received desc, x.method), '[]') from
      (select method, sum(received) as received, sum(refunded) as refunded from moves group by method) x),
    'cars', (select coalesce(jsonb_agg(to_jsonb(x) order by x.received - x.refunded desc, x.make, x.model, x.id), '[]') from cars x),
    'open', (select coalesce(jsonb_agg(to_jsonb(x) order by x.pickup_at, x.id), '[]') from unsettled x where x.balance > 0 or x.due_back > 0)
  ) into result;
  return result;
end $$;

revoke all on function public.income_report(date, date) from public, anon, authenticated, service_role;
grant execute on function public.income_report(date, date) to authenticated;
