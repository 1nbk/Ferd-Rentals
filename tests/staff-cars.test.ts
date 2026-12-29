import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { at, sandboxRunner } from './helpers.ts';

const { open, close, run } = sandboxRunner();
beforeAll(open);
afterAll(close);

test('an admin adds and edits cars, but never the price, and the car stays hidden without one', run(async (s) => {
  const [admin, boss] = [await s.person('admin'), await s.person('superadmin')];
  const [car] = await s.as(admin, `insert into public.cars (make, model, features) values ('TEST', $1, '{Radio}') returning id, is_hidden, daily_price_pesewas`, [randomUUID()]);
  expect(car).toMatchObject({ is_hidden: true, daily_price_pesewas: null });
  await s.refused('23514', () => s.as(admin, 'update public.cars set is_hidden = false where id = $1', [car.id]));
  await s.refused('42501', () => s.as(admin, 'update public.cars set daily_price_pesewas = 5 where id = $1', [car.id]));
  await s.refused('42501', () => s.as(admin, 'update public.cars set archived_at = now() where id = $1', [car.id]));
  await s.refused('not_allowed', () => s.call(admin, 'set_car_price', { p_car: car.id, p_daily_price_pesewas: 5000 }));
  await s.call(boss, 'set_car_price', { p_car: car.id, p_daily_price_pesewas: 5000 });
  expect(await s.as(admin, 'update public.cars set is_hidden = true, seats = 5, has_sample_details = false where id = $1 returning seats, is_hidden', [car.id]))
    .toEqual([{ seats: 5, is_hidden: true }]);
}));

test('a customer can change no car, photo, number plate or servicing dates', run(async (s) => {
  const [me, admin, car] = [await s.person(), await s.person('admin'), await s.car()];
  await s.as(admin, `insert into public.car_private (car_id, number_plate) values ($1, $2)`, [car, `TEST ${randomUUID().slice(0, 8)}`]);
  await s.as(admin, `insert into public.car_photos (car_id, storage_path, alt_text, is_sample) values ($1, 'x', 'x', false)`, [car]);
  expect(await s.as(me, `update public.cars set make = 'x' where id = $1 returning id`, [car])).toEqual([]);
  expect(await s.as(me, 'delete from public.car_photos where car_id = $1 returning id', [car])).toEqual([]);
  expect(await s.as(me, 'select car_id from public.car_private')).toEqual([]);
  await s.refused('42501', () => s.as(me, `insert into public.car_photos (car_id, storage_path, alt_text, is_sample) values ($1, 'y', 'y', false)`, [car]));
  await s.refused('not_allowed', () => s.call(me, 'block_car_for_servicing', { p_car: car, p_from: at(1), p_to: at(2) }));
  for (const [name, args] of [
    ['set_customer_blocked', { p_user: me, p_blocked: false }], ['record_payment', { p_booking: randomUUID(), p_amount_pesewas: 1, p_method: 'cash' }],
    ['complete_handover', { p_booking: randomUUID(), p_mileage: 1, p_fuel_percent: 1, p_photo_paths: ['x'] }],
    ['record_return', { p_booking: randomUUID(), p_returned_at: at(0), p_mileage: 1, p_fuel_percent: 1 }],
  ] as const) await s.refused('not_allowed', () => s.call(me, name, args));
}));

test('servicing dates and bookings never overlap, and removing the block frees them', run(async (s) => {
  const [admin, me, car] = [await s.person('admin'), await s.person(), await s.car()];
  const block = () => s.call(admin, 'block_car_for_servicing', { p_car: car, p_from: at(5), p_to: at(6), p_note: 'Oil' });
  await block();
  const [held] = await s.as(admin, `select id, kind, note from public.reservations where car_id = $1 and released_at is null and during && tstzrange($2, $3)`, [car, at(4), at(8)]);
  expect(held).toMatchObject({ kind: 'servicing', note: 'Oil' });
  await s.refused('just_booked', () => s.request(me, car, at(5), at(7)));
  await s.call(admin, 'remove_servicing_block', { p_reservation: held.id });
  await s.request(me, car, at(5), at(7));
  await s.refused('car_not_free', block);
}));

test('staff book for a customer with an account, but not for a blocked one', run(async (s) => {
  const [admin, me, car] = [await s.person('admin'), await s.person(), await s.car()];
  const book = () => s.call(admin, 'create_staff_booking', { p_car: car, p_pickup: at(5), p_return: at(7), p_pickup_place: 'Test place', p_customer: me });
  const { id } = await book();
  expect(await s.as(me, 'select id, status, customer_name from public.bookings')).toEqual([{ id, status: 'confirmed', customer_name: 'Test Person' }]);
  await s.call(admin, 'set_customer_blocked', { p_user: me, p_blocked: true, p_reason: 'Test' });
  await s.refused('blocked', book);
  await s.refused('blocked', () => s.request(me, car, at(20), at(21)));
}));
