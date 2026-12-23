import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { at, sandboxRunner, type Sandbox } from './helpers.ts';

const { open, close, run } = sandboxRunner();
beforeAll(open);
afterAll(close);

const summary = (s: Sandbox, staff: string, booking: string) =>
  s.call(staff, 'staff_booking_summary', { p_booking: booking });

describe('handover', () => {
  test('refuses every step that is out of order', run(async (s) => {
    const admin = await s.person('admin');
    const { id } = await s.staffBooking(admin, await s.car());
    await s.refused('licence_needed', () => s.documents(admin, id));
    await s.refused('documents_needed', () => s.pay(admin, id, 20000));
    await s.refused('licence_needed', () => s.handOver(admin, id));
    await s.refused('licence_expires', () => s.licence(admin, id, at(6).slice(0, 10)));
    await s.licence(admin, id);
    await s.refused('documents_needed', () => s.pay(admin, id, 20000));
    await s.refused('terms_needed', () => s.call(admin, 'record_documents_signed', { p_booking: id }));
    await s.documents(admin, id);
    await s.refused('payment_needed', () => s.handOver(admin, id));
    await s.pay(admin, id, 19999);
    await s.refused('payment_needed', () => s.handOver(admin, id));
    await s.refused('payment_needed', () => s.sql(`update public.bookings set status = 'active' where id = $1`, [id]));
    await s.refused('too_much', () => s.pay(admin, id, 2));
    await s.pay(admin, id, 1);
    await s.refused('condition_needed', () => s.call(admin, 'complete_handover',
      { p_booking: id, p_mileage: 1, p_fuel_percent: 50, p_photo_paths: [] }));
    await s.handOver(admin, id);
    const [booking] = await s.sql('select status, terms_version_id from public.bookings where id = $1', [id]);
    expect(booking.status).toBe('active');
    expect(booking.terms_version_id).toBeTruthy();
  }));

  test('a price change after payment must be settled, or shows a refund', run(async (s) => {
    const admin = await s.person('admin');
    const { id } = await s.staffBooking(admin, await s.car());
    await s.licence(admin, id);
    await s.documents(admin, id);
    await s.pay(admin, id, 20000);
    const change = (back: string) => s.call(admin, 'change_booking',
      { p_booking: id, p_pickup_place: 'Test place', p_return: back });
    await change(at(6));
    expect(await summary(s, admin, id)).toMatchObject({ refund_due_pesewas: '10000', balance_pesewas: '0' });
    await change(at(8));
    expect(await summary(s, admin, id)).toMatchObject({ balance_pesewas: '10000' });
    await s.refused('payment_needed', () => s.handOver(admin, id));
  }));

  test('only a superadmin can void or correct a payment', run(async (s) => {
    const [admin, boss] = [await s.person('admin'), await s.person('superadmin')];
    const { id } = await s.staffBooking(admin, await s.car());
    await s.licence(admin, id);
    await s.documents(admin, id);
    const { record_payment: payment } = await s.pay(admin, id, 20000);
    const correct = (who: string) => s.call(who, 'correct_payment', { p_payment: payment,
      p_amount_pesewas: 15000, p_method: 'card', p_reference: 'T1', p_reason: 'Typed wrong' });
    await s.refused('not_allowed', () => s.call(admin, 'void_payment', { p_payment: payment, p_reason: 'x' }));
    await s.refused('not_allowed', () => correct(admin));
    await correct(boss);
    expect(await summary(s, admin, id)).toMatchObject({ paid_pesewas: '15000', balance_pesewas: '5000' });
  }));
});

describe('during and after a rental', () => {
  test('extending charges extra days and needs the car to be free', run(async (s) => {
    const [admin, car] = [await s.person('admin'), await s.car()];
    const id = await s.activeRental(admin, car);
    await s.staffBooking(admin, car, at(10), at(11));
    await s.refused('car_not_free', () => s.call(admin, 'extend_rental', { p_booking: id, p_new_return: at(10) }));
    await s.call(admin, 'extend_rental', { p_booking: id, p_new_return: at(8, '11:00') });
    expect(await summary(s, admin, id)).toMatchObject({ due_pesewas: '40000', balance_pesewas: '20000' });
    await s.pay(admin, id, 20000);
    expect(await summary(s, admin, id)).toMatchObject({ balance_pesewas: '0' });
  }));

  test('an unpaid balance does not block the return, and unused time is released', run(async (s) => {
    const [admin, car] = [await s.person('admin'), await s.car()];
    const id = await s.activeRental(admin, car);
    // The database's own clock, which stands still inside a transaction.
    const [{ now }] = await s.sql('select now()::text as now, 1 as id');
    await s.call(admin, 'record_return', { p_booking: id, p_returned_at: now,
      p_mileage: 1200, p_fuel_percent: 70 });
    const [booking] = await s.sql('select status from public.bookings where id = $1', [id]);
    expect(booking.status).toBe('completed');
    expect((await s.request(await s.person(), car, at(5), at(7))).status).toBe('pending');
    await s.call(admin, 'add_charge', { p_booking: id, p_kind: 'damage', p_amount_pesewas: 5000, p_note: 'Scratch' });
    expect(await summary(s, admin, id)).toMatchObject({ balance_pesewas: '5000' });
  }));

  test('a late car takes no new bookings, warns about the next one, and keeps it', run(async (s) => {
    const [admin, car] = [await s.person('admin'), await s.car()];
    const id = await s.activeRental(admin, car);
    await s.makeLate(id, 3);
    // The next booking starts 30 minutes from now, inside the preparation gap.
    const next = await s.sql(`insert into public.reservations (car_id, kind, during) values
      ($1, 'servicing', tstzrange(now() + interval '30 minutes', now() + interval '1 day')) returning id`, [car]);
    await s.refused('just_booked', async () => s.request(await s.person(), car, at(20), at(21)));
    await s.refused('car_overdue', () => s.staffBooking(admin, car, at(20), at(21)));
    expect(await summary(s, admin, id)).toMatchObject({ is_overdue: true, next_booking_affected: true });
    const [{ now }] = await s.sql('select now()::text as now, 1 as id');
    await s.call(admin, 'record_return', { p_booking: id, p_returned_at: now, p_mileage: 1200, p_fuel_percent: 70 });
    expect(await summary(s, admin, id)).toMatchObject({ is_overdue: false, gap_was_shortened: true });
    const [kept] = await s.sql('select released_at from public.reservations where id = $1', [next[0].id]);
    expect(kept.released_at).toBeNull();
  }));
});
