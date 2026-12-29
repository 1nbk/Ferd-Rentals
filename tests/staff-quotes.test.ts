import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { at, sandboxRunner, type Sandbox } from './helpers.ts';

const { open, close, run } = sandboxRunner();
beforeAll(open);
afterAll(close);

const quote = (s: Sandbox, who: string, pickup = at(5), back = at(7), booking: string | null = null) =>
  s.as(who, 'select *, car_id as id from public.staff_quote($1, $2, $3)', [pickup, back, booking]);

test('staff see free cars and prices without the notice period, and only inside the hours', run(async (s) => {
  const [admin, car, taken, hidden] = [await s.person('admin'), await s.car(), await s.car(), await s.car()];
  await s.request(await s.person(), taken);
  await s.sql('update public.cars set is_hidden = true where id = $1', [hidden]);
  const rows = await quote(s, admin, at(5), at(7, '13:00'));
  expect(rows.find((row) => row.id === car)).toMatchObject({ is_free: true, rental_days: 3, rental_total_pesewas: '30000' });
  expect(rows.find((row) => row.id === taken)).toMatchObject({ is_free: false });
  expect(rows.find((row) => row.id === hidden)).toBeUndefined();
  await s.refused('pickup_hours', () => quote(s, admin, at(5, '06:00')));
  await s.refused('return_hours', () => quote(s, admin, at(5), at(7, '21:00')));
  await s.refused('past_pickup', () => quote(s, admin, at(-1), at(7)));
  await s.sql(`update public.business_settings set pickup_opens = '00:00', pickup_closes = '24:00'`);
  const soon = new Date(Date.now() + 10 * 60_000).toISOString();
  expect((await quote(s, admin, soon, at(2))).find((row) => row.id === car)).toMatchObject({ is_free: true });
}));

test('new times for a booking use its saved price and ignore its own hold', run(async (s) => {
  const [admin, boss, car] = [await s.person('admin'), await s.person('superadmin'), await s.car()];
  const booking = await s.request(await s.person(), car);
  await s.request(await s.person(), car, at(10), at(12));
  await s.call(boss, 'set_car_price', { p_car: car, p_daily_price_pesewas: 99900 });
  expect(await quote(s, admin, at(5), at(8), booking.id)).toMatchObject([{ id: car, is_free: true, rental_total_pesewas: '30000' }]);
  expect(await quote(s, admin, at(5), at(10), booking.id)).toMatchObject([{ is_free: false }]);
  // The same answer the real change gives.
  expect(await s.confirm(admin, booking.id, { p_return: at(8) })).toMatchObject({ rental_total_pesewas: '30000' });
  await s.refused('not_found', () => quote(s, admin, at(5), at(7), randomUUID()));
}));

test('a missed pickup can still be opened and changed without touching its times', run(async (s) => {
  const admin = await s.person('admin');
  const { id } = await s.staffBooking(admin, await s.car());
  const [row] = await s.sql(`update public.bookings set pickup_at = date_trunc('second', now()) - interval '2 hours' where id = $1 returning id, pickup_at, return_at`, [id]);
  expect(await quote(s, admin, row.pickup_at as string, row.return_at as string, id)).toMatchObject([{ is_free: true }]);
  expect(await s.call(admin, 'change_booking', { p_booking: id, p_pickup_place: 'New place' })).toMatchObject({ pickup_place: 'New place' });
}));
