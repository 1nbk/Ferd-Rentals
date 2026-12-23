import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { at, sandboxRunner, type Sandbox } from './helpers.ts';

const { open, close, run } = sandboxRunner();
beforeAll(open);
afterAll(close);

/** What a visitor sees for one car: its row, or undefined when it isn't listed. */
const see = async (s: Sandbox, car: string, pickup: string | null = at(5), back: string | null = at(7)) =>
  (await s.as(null, 'select * from public.browse_cars($1, $2)', [pickup, back])).find((row) => row.car_id === car);

test('shows a free car with its total price, and hides it for taken dates and the gap', run(async (s) => {
  const [me, car] = [await s.person(), await s.car()];
  expect(await see(s, car, at(5), at(7, '13:00'))).toMatchObject({
    available: 1, rental_days: 3, daily_price_pesewas: '10000', rental_total_pesewas: '30000' });
  await s.request(me, car, at(5), at(7));
  expect(await see(s, car, at(6), at(9))).toBeUndefined();
  expect(await see(s, car, at(7, '11:59'), at(9))).toBeUndefined();
  expect(await see(s, car, at(7, '12:00'), at(9))).toMatchObject({ available: 1 });
  // A return that leaves too little time to prepare the car for the next customer.
  expect(await see(s, car, at(3), at(5, '09:00'))).toBeUndefined();
  // Without dates every listed car shows, and with its own page it shows as taken.
  expect(await see(s, car, null, null)).toMatchObject({ available: 1, rental_total_pesewas: null });
  const [own] = await s.as(null, 'select * from public.browse_cars($1, $2, $3)', [at(5), at(7), car]);
  expect(own).toMatchObject({ car_id: car, available: 0 });
}));

test('an out-of-date request does not hide a car, and servicing does', run(async (s) => {
  const [me, admin, car] = [await s.person(), await s.person('admin'), await s.car()];
  const booking = await s.request(me, car);
  await s.sql(`update public.bookings set expires_at = now() - interval '1 minute' where id = $1`, [booking.id]);
  expect(await see(s, car)).toBeDefined();
  await s.call(admin, 'block_car_for_servicing', { p_car: car, p_from: at(6), p_to: at(6, '12:00') });
  expect(await see(s, car)).toBeUndefined();
}));

test('an overdue, hidden or archived car is not offered', run(async (s) => {
  const [admin, boss, late, other] = [await s.person('admin'), await s.person('superadmin'), await s.car(), await s.car()];
  await s.makeLate(await s.activeRental(admin, late), 3);
  expect(await see(s, late, at(20), at(21))).toBeUndefined();
  await s.as(admin, 'update public.cars set is_hidden = true where id = $1', [other]);
  expect(await see(s, other)).toBeUndefined();
  expect(await s.as(null, 'select * from public.browse_cars(null, null, $1)', [other])).toHaveLength(0);
  await s.as(admin, 'update public.cars set is_hidden = false where id = $1', [other]);
  await s.call(boss, 'archive_car', { p_car: other });
  expect(await see(s, other)).toBeUndefined();
}));

test('identical cars are one row that counts the free ones', run(async (s) => {
  const model = `TEST ${randomUUID()}`;
  const cars = [await s.car(model), await s.car(model), await s.car(model)];
  await s.sql(`insert into public.car_photos (car_id, storage_path, alt_text) values ($1, $2, 'Test')`, [cars[1], `test/${model}`]);
  const rows = async () => (await s.as(null, 'select * from public.browse_cars($1, $2)', [at(5), at(7)]))
    .filter((row) => row.model === model);
  expect(await rows()).toMatchObject([{ available: 3, car_id: cars[1], photos: [{ alt: 'Test' }] }]);
  const booking = await s.request(await s.person(), cars[0]);
  expect(await rows()).toMatchObject([{ available: 2 }]);
  // Any difference makes a separate row, and a row with no free car is left out.
  const change = (id: unknown) => s.sql('update public.cars set seats = 7 where id = $1', [id]);
  await change(booking.car_id);
  expect(await rows()).toMatchObject([{ available: 2 }]);
  await s.sql('update public.cars set seats = 5 where id = $1', [cars.find((id) => id !== booking.car_id)]);
  expect(await rows()).toMatchObject([{ available: 1 }, { available: 1 }]);
}));

test('visitors get plain refusals for bad times', run(async (s) => {
  const car = await s.car();
  await s.refused('bad_times', () => see(s, car, at(7), at(5)));
  await s.refused('bad_times', () => see(s, car, at(5), null));
  await s.refused('pickup_hours', () => see(s, car, at(5, '06:30'), at(7)));
  await s.refused('short_notice', () => see(s, car, at(-1), at(7)));
}));
