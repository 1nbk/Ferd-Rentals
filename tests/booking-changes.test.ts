import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { at, sandboxRunner } from './helpers.ts';

const { open, close, run } = sandboxRunner();
beforeAll(open);
afterAll(close);

describe('confirming and changing', () => {
  test('needs a call that reached the customer, and a pickup place', run(async (s) => {
    const [admin, booking] = [await s.person('admin'), await s.request(await s.person(), await s.car())];
    const confirm = (place: string) => s.call(admin, 'confirm_booking', { p_booking: booking.id, p_pickup_place: place });
    await s.refused('call_needed', () => confirm('Test place'));
    await s.call(admin, 'log_contact_call', { p_booking: booking.id, p_channel: 'phone', p_reached: false });
    await s.refused('call_needed', () => confirm('Test place'));
    await s.call(admin, 'log_contact_call', { p_booking: booking.id, p_channel: 'whatsapp', p_reached: true });
    await s.refused('pickup_place_needed', () => confirm('  '));
    await s.refused('23514', () => s.sql(`update public.bookings set status = 'confirmed' where id = $1`, [booking.id]));
    expect(await confirm('Test place')).toMatchObject({ status: 'confirmed', return_place: 'Test place' });
  }));

  test('new times are priced at the saved rate and refused if the car is not free', run(async (s) => {
    const [admin, boss, car] = [await s.person('admin'), await s.person('superadmin'), await s.car()];
    const booking = await s.request(await s.person(), car, at(5), at(7));
    await s.request(await s.person(), car, at(9), at(10));
    await s.call(boss, 'set_car_price', { p_car: car, p_daily_price_pesewas: 99900 });
    const [same] = await s.sql('select daily_price_pesewas, rental_total_pesewas from public.bookings where id = $1', [booking.id]);
    expect(same).toMatchObject({ daily_price_pesewas: '10000', rental_total_pesewas: '20000' });
    await s.refused('car_not_free', () => s.confirm(admin, booking.id, { p_return: at(9, '09:00') }));
    const confirmed = await s.confirm(admin, booking.id, { p_return: at(8) });
    expect(confirmed).toMatchObject({ rental_days: 3, rental_total_pesewas: '30000' });
    await s.refused('car_not_free', () => s.call(admin, 'change_booking',
      { p_booking: booking.id, p_pickup_place: 'Test place', p_return: at(9, '09:00') }));
    await s.call(admin, 'change_booking', { p_booking: booking.id, p_pickup_place: 'New place' });
    const log = await s.sql(`select details from public.activity_log
      where action = 'booking_details_changed' and entity_id = $1 order by id desc limit 1`, [booking.id]);
    expect(log[0].details).toMatchObject({ to: { pickup_place: 'New place' } });
  }));

  test('staff bookings start confirmed, need a place and may be at short notice', run(async (s) => {
    const [admin, car] = [await s.person('admin'), await s.car()];
    await s.refused('pickup_place_needed', () => s.staffBooking(admin, car, at(5), at(7), { p_pickup_place: '' }));
    await s.refused('pickup_hours', () => s.staffBooking(admin, car, at(5, '05:00'), at(7)));
    expect(await s.staffBooking(admin, car)).toMatchObject({ status: 'confirmed', terms_version_id: null });
    await s.refused('not_allowed', async () => s.staffBooking(await s.person(), await s.car()));
    await s.refused('not_allowed', async () => s.staffBooking(admin, await s.car(), at(5), at(7), { p_customer: admin }));
    const boss = await s.person('superadmin');
    expect((await s.staffBooking(boss, await s.car(), at(5), at(7), { p_customer: boss })).status).toBe('confirmed');
  }));

  test('the 4-hour notice is for online requests only, and pickup hours are for everyone', run(async (s) => {
    const [me, admin] = [await s.person(), await s.person('admin')];
    for (const time of ['06:59', '20:01']) {
      await s.refused('pickup_hours', async () => s.request(me, await s.car(), at(5, time), at(7)));
      await s.refused('pickup_hours', async () => s.staffBooking(admin, await s.car(), at(5, time), at(7)));
    }
    for (const time of ['07:00', '20:00']) {
      expect((await s.staffBooking(admin, await s.car(), at(5, time), at(7))).status).toBe('confirmed');
    }
    // Open all day inside this rolled-back test, so it passes at any time of day.
    await s.sql(`update public.business_settings set pickup_opens = '00:00', pickup_closes = '24:00'`);
    const soon = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
    await s.refused('short_notice', async () => s.request(me, await s.car(), soon(235), at(7)));
    expect((await s.request(me, await s.car(), soon(245), at(7))).status).toBe('pending');
    const booking = await s.staffBooking(admin, await s.car(), soon(30), at(7));
    expect(booking.status).toBe('confirmed');
    await s.call(admin, 'change_booking', { p_booking: booking.id, p_pickup_place: 'Test place', p_pickup: soon(60) });
  }));

  test('refuses status changes that are not allowed', run(async (s) => {
    const [admin, me] = [await s.person('admin'), await s.person()];
    const booking = await s.request(me, await s.car());
    const force = (status: string) => () => s.sql('update public.bookings set status = $2 where id = $1', [booking.id, status]);
    await s.refused('bad_status', force('active'));
    await s.refused('bad_status', force('completed'));
    await s.refused('not_expired', force('expired'));
    await s.confirm(admin, booking.id);
    await s.refused('too_early', () => s.call(admin, 'mark_no_show', { p_booking: booking.id }));
    await s.refused('reason_needed', () => s.call(admin, 'cancel_booking', { p_booking: booking.id }));
    await s.sql(`update public.bookings set pickup_at = now() - interval '1 hour' where id = $1`, [booking.id]);
    await s.refused('too_late', () => s.call(me, 'cancel_booking', { p_booking: booking.id }));
    await s.call(admin, 'mark_no_show', { p_booking: booking.id });
    await s.refused('bad_status', force('confirmed'));
  }));
});
