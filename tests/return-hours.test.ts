import { afterAll, beforeAll, expect, test } from 'vitest';
import { at, sandboxRunner } from './helpers.ts';

const { open, close, run } = sandboxRunner();
beforeAll(open);
afterAll(close);

test('planned returns are between 7 AM and 8 PM for everyone', run(async (s) => {
  const [me, admin] = [await s.person(), await s.person('admin')];
  for (const time of ['06:59', '20:01']) {
    await s.refused('return_hours', async () => s.request(me, await s.car(), at(5), at(7, time)));
    await s.refused('return_hours', async () => s.staffBooking(admin, await s.car(), at(5), at(7, time)));
    await s.refused('return_hours', () => s.as(null, 'select * from public.browse_cars($1, $2)', [at(5), at(7, time)]));
  }
  for (const time of ['07:00', '20:00']) {
    expect((await s.staffBooking(admin, await s.car(), at(5), at(7, time))).status).toBe('confirmed');
  }
  const { id } = await s.staffBooking(admin, await s.car());
  await s.refused('return_hours', () => s.call(admin, 'change_booking',
    { p_booking: id, p_pickup_place: 'Test place', p_return: at(7, '21:00') }));
  const rental = await s.activeRental(admin, await s.car());
  await s.refused('return_hours', () => s.call(admin, 'extend_rental', { p_booking: rental, p_new_return: at(8, '21:00') }));
}));

test('the return hours are a superadmin setting that visitors can read', run(async (s) => {
  const [admin, boss, me] = [await s.person('admin'), await s.person('superadmin'), await s.person()];
  const change = (who: string) => s.as(who, `update public.business_settings set return_closes = '18:00' returning id`);
  expect(await change(admin)).toHaveLength(0);
  expect(await change(me)).toHaveLength(0);
  expect(await change(boss)).toHaveLength(1);
  const [seen] = await s.as(null, 'select return_opens, return_closes from public.business_settings');
  expect(seen).toMatchObject({ return_opens: '07:00:00', return_closes: '18:00:00' });
  await s.refused('return_hours', async () => s.request(me, await s.car(), at(5), at(7, '18:30')));
  expect((await s.request(me, await s.car(), at(5, '18:30'), at(7, '18:00'))).status).toBe('pending');
}));

test('staff can record the real return time outside those hours', run(async (s) => {
  const admin = await s.person('admin');
  const id = await s.activeRental(admin, await s.car());
  await s.makeLate(id, 30);
  // The most recent 2 AM that has already happened.
  const [{ night }] = await s.sql(`select (date_trunc('day', now() - interval '2 hours') + interval '2 hours')::text as night, 1 as id`);
  await s.call(admin, 'record_return', { p_booking: id, p_returned_at: night, p_mileage: 1200, p_fuel_percent: 70 });
  const [saved] = await s.sql(`select to_char(returned_at at time zone 'Africa/Accra', 'HH24:MI') as time, 1 as id
    from public.rental_records where booking_id = $1`, [id]);
  expect(saved.time).toBe('02:00');
}));

test('a paid no-show is due everything back, less refunds, and an unpaid one owes nothing', run(async (s) => {
  const [admin, boss] = [await s.person('admin'), await s.person('superadmin')];
  const summary = (id: string) => s.call(admin, 'staff_booking_summary', { p_booking: id });
  const noShow = async (id: string) => {
    await s.sql(`update public.bookings set pickup_at = now() - interval '1 hour' where id = $1`, [id]);
    await s.call(admin, 'mark_no_show', { p_booking: id });
  };
  const { id } = await s.paidBooking(admin);
  await s.refund(boss, id, 'goodwill', 5000);
  await noShow(id);
  expect(await summary(id)).toMatchObject({ refund_due_pesewas: '15000', balance_pesewas: '0' });
  await s.refused('too_much', () => s.refund(boss, id, 'due_back', 15001));
  await s.refund(boss, id, 'due_back', 15000);
  expect(await summary(id)).toMatchObject({ refund_due_pesewas: '0', refunded_pesewas: '20000' });
  const { id: unpaid } = await s.staffBooking(admin, await s.car());
  await noShow(unpaid);
  expect(await summary(unpaid)).toMatchObject({ refund_due_pesewas: '0', balance_pesewas: '0' });
}));
