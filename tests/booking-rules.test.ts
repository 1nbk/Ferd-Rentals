import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { at, sandboxRunner } from './helpers.ts';

const { open, close, run } = sandboxRunner();
beforeAll(open);
afterAll(close);

describe('requesting a car', () => {
  test('saves the price, rounds days up and holds the car', run(async (s) => {
    const [me, car] = [await s.person(), await s.car()];
    const booking = await s.request(me, car, at(5, '10:00'), at(7, '13:00'));
    expect(booking).toMatchObject({ status: 'pending', rental_days: 3, rental_total_pesewas: '30000' });
    await s.refused('just_booked', async () => s.request(await s.person(), car));
  }));

  test('a start inside the preparation gap is refused, and one after it is allowed', run(async (s) => {
    const [a, b, car] = [await s.person(), await s.person(), await s.car()];
    await s.request(a, car, at(5, '10:00'), at(6, '10:00'));
    await s.refused('just_booked', () => s.request(b, car, at(6, '11:59'), at(8)));
    expect((await s.request(b, car, at(6, '12:00'), at(8))).status).toBe('pending');
  }));

  test('declined, cancelled and expired requests free the dates', run(async (s) => {
    const [admin, car] = [await s.person('admin'), await s.car()];
    const people = [await s.person(), await s.person(), await s.person(), await s.person()];
    const first = await s.request(people[0], car);
    await s.call(admin, 'decline_booking', { p_booking: first.id, p_reason: 'Test' });
    const second = await s.request(people[1], car);
    await s.call(people[1], 'cancel_booking', { p_booking: second.id });
    const third = await s.request(people[2], car);
    await s.sql(`update public.bookings set expires_at = now() - interval '1 minute' where id = $1`, [third.id]);
    await s.refused('expired', () => s.confirm(admin, third.id));
    expect((await s.request(people[3], car)).status).toBe('pending');
    const [closed] = await s.sql('select status from public.bookings where id = $1', [third.id]);
    expect(closed.status).toBe('expired');
  }));

  test('needs the current terms, a valid licence, allowed times and a signed-in customer', run(async (s) => {
    const [me, car, admin] = [await s.person(), await s.car(), await s.person('admin')];
    const [oldTerms] = await s.sql('select id from public.terms_versions order by version desc limit 1');
    await s.refused('terms_needed', () => s.request(me, car, at(5), at(7), { p_accept_terms: false }));
    await s.refused('licence_needed', () => s.request(me, car, at(5), at(7), { p_has_valid_licence: false }));
    await s.refused('pickup_hours', () => s.request(me, car, at(5, '06:59'), at(7)));
    await s.refused('pickup_hours', () => s.request(me, car, at(5, '20:01'), at(7)));
    await s.refused('short_notice', () => s.request(me, car, at(-1), at(7)));
    await s.refused('bad_times', () => s.request(me, car, at(7), at(5)));
    await s.refused('use_staff_booking', () => s.request(admin, car));
    await s.refused('42501', () => s.call(null, 'request_booking', { p_car: car, p_pickup: at(5), p_return: at(7),
      p_terms_version: oldTerms.id, p_accept_terms: true, p_has_valid_licence: true }));
    await s.call(await s.person('superadmin'), 'publish_terms', { p_body: 'PLACEHOLDER 2', p_is_placeholder: true });
    await s.refused('terms_changed', () => s.request(me, car, at(5), at(7), { p_terms_version: oldTerms.id }));
    const booking = await s.request(me, car, at(5, '07:00'), at(7));
    expect(booking.terms_accepted_at).toBeTruthy();
    expect(booking.terms_version_id).not.toBe(oldTerms.id);
  }));

  test('allows 2 pending requests at once and refuses blocked customers', run(async (s) => {
    const [me, admin] = [await s.person(), await s.person('admin')];
    await s.request(me, await s.car());
    await s.request(me, await s.car());
    const car = await s.car();
    await s.refused('too_many_pending', () => s.request(me, car));
    const other = await s.person();
    await s.call(admin, 'set_customer_blocked', { p_user: other, p_blocked: true, p_reason: 'Test' });
    await s.refused('blocked', () => s.request(other, car));
  }));

  test('assigns another identical car when the chosen one is taken', run(async (s) => {
    const model = 'TEST identical pair';
    const cars = [await s.car(model), await s.car(model)];
    const one = await s.request(await s.person(), cars[0]);
    const two = await s.request(await s.person(), cars[0]);
    expect([one.car_id, two.car_id].sort()).toEqual([...cars].sort());
    await s.refused('just_booked', async () => s.request(await s.person(), cars[0]));
  }));

  test('hidden cars and servicing dates cannot be booked', run(async (s) => {
    const [me, admin, car] = [await s.person(), await s.person('admin'), await s.car()];
    const block = await s.call(admin, 'block_car_for_servicing', { p_car: car, p_from: at(6), p_to: at(6, '12:00') });
    await s.refused('just_booked', () => s.request(me, car));
    await s.call(admin, 'remove_servicing_block', { p_reservation: block.block_car_for_servicing });
    await s.as(admin, 'update public.cars set is_hidden = true where id = $1', [car]);
    await s.refused('car_not_found', () => s.request(me, car));
  }));

  test('the database itself refuses overlapping reservations', run(async (s) => {
    const car = await s.car();
    const add = () => s.sql(`insert into public.reservations (car_id, kind, during)
      values ($1, 'servicing', tstzrange($2, $3))`, [car, at(5), at(6)]);
    await add();
    await s.refused('23P01', add);
  }));
});
