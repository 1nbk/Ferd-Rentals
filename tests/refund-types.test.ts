import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { at, sandboxRunner, type Sandbox } from './helpers.ts';

const { open, close, run } = sandboxRunner();
beforeAll(open);
afterAll(close);

const summary = (s: Sandbox, staff: string, booking: string) =>
  s.call(staff, 'staff_booking_summary', { p_booking: booking });

describe('refund types and voiding', () => {
  test('the type has to be chosen, and money due back is limited to what is due', run(async (s) => {
    const boss = await s.person('superadmin');
    const { id } = await s.paidBooking(boss);
    await s.refused('kind_needed', () => s.refund(boss, id, null, 100));
    await s.refused('not_due_back', () => s.refund(boss, id, 'due_back', 1));
    await s.call(boss, 'change_booking', { p_booking: id, p_pickup_place: 'Test place', p_return: at(6) });
    expect(await summary(s, boss, id)).toMatchObject({ refund_due_pesewas: '10000' });
    await s.refused('not_due_back', () => s.refund(boss, id, 'due_back', 10001));
    await s.refund(boss, id, 'due_back', 10000);
    expect(await summary(s, boss, id)).toMatchObject({ paid_pesewas: '20000', refunded_pesewas: '10000',
      refund_due_pesewas: '0', balance_pesewas: '0' });
    // The money went back, so a later price rise has to be paid again.
    await s.call(boss, 'change_booking', { p_booking: id, p_pickup_place: 'Test place', p_return: at(7) });
    expect(await summary(s, boss, id)).toMatchObject({ balance_pesewas: '10000' });
    await s.refused('payment_needed', () => s.handOver(boss, id));
    await s.pay(boss, id, 10000);
    await s.handOver(boss, id);
  }));

  test('goodwill is written off: never unpaid, and no block on the handover', run(async (s) => {
    const boss = await s.person('superadmin');
    const { id } = await s.paidBooking(boss);
    await s.refund(boss, id, 'goodwill', 5000);
    const settled = { refunded_pesewas: '5000', balance_pesewas: '0', refund_due_pesewas: '0' };
    expect(await summary(s, boss, id)).toMatchObject(settled);
    await s.refused('too_much', () => s.pay(boss, id, 1));
    await s.handOver(boss, id);
    expect(await summary(s, boss, id)).toMatchObject(settled);
    await s.call(boss, 'add_charge', { p_booking: id, p_kind: 'damage', p_amount_pesewas: 3000 });
    expect(await summary(s, boss, id)).toMatchObject({ balance_pesewas: '3000' });
  }));

  test('cancelling a paid booking shows everything paid, less refunds, as due back', run(async (s) => {
    const [admin, boss] = [await s.person('admin'), await s.person('superadmin')];
    const { id } = await s.paidBooking(admin);
    await s.refund(boss, id, 'goodwill', 5000);
    await s.call(admin, 'cancel_booking', { p_booking: id, p_reason: 'Test' });
    expect(await summary(s, admin, id)).toMatchObject({ refund_due_pesewas: '15000', balance_pesewas: '0' });
    await s.refund(boss, id, 'due_back', 15000);
    expect(await summary(s, admin, id)).toMatchObject({ refund_due_pesewas: '0', balance_pesewas: '0' });
    const { id: unpaid } = await s.staffBooking(admin, await s.car());
    await s.call(admin, 'cancel_booking', { p_booking: unpaid, p_reason: 'Test' });
    expect(await summary(s, admin, unpaid)).toMatchObject({ refund_due_pesewas: '0', balance_pesewas: '0' });
  }));

  test('only a superadmin can void a refund, once, with a reason, and the record stays', run(async (s) => {
    const [admin, boss, me] = [await s.person('admin'), await s.person('superadmin'), await s.person()];
    const { id } = await s.paidBooking(admin);
    const { record_refund: refund } = await s.refund(boss, id, 'goodwill', 20000);
    const cancel = (who: string, reason = ' Wrong booking ') => s.call(who, 'void_refund', { p_refund: refund, p_reason: reason });
    for (const who of [admin, me]) await s.refused('not_allowed', () => cancel(who));
    await s.refused('reason_needed', () => cancel(boss, ' '));
    await cancel(boss);
    const [row] = await s.as(admin, 'select * from public.refunds where id = $1', [refund]);
    expect(row).toMatchObject({ amount_pesewas: '20000', reason: 'Test refund', recorded_by: boss,
      voided_by: boss, void_reason: 'Wrong booking' });
    expect(row.voided_at).toBeTruthy();
    const [log] = await s.sql(`select actor_id, happened_at, details, id from public.activity_log
      where action = 'refund_voided' and entity_id = $1`, [refund]);
    expect(log).toMatchObject({ actor_id: boss, details: { reason: 'Wrong booking', amount_pesewas: 20000 } });
    await s.refused('refund_fixed', () => cancel(boss));
    await s.refused('refund_fixed', () => s.sql(
      'update public.refunds set voided_at = null, voided_by = null, void_reason = null where id = $1', [refund]));
    await s.refused('read_only', () => s.sql('delete from public.refunds where id = $1', [refund]));
    // A voided refund no longer counts, so the money can be refunded properly.
    expect(await summary(s, admin, id)).toMatchObject({ refunded_pesewas: '0', balance_pesewas: '0' });
    await s.refund(boss, id, 'goodwill', 20000);
    await s.refused('too_much', () => s.refund(boss, id, 'goodwill', 1));
  }));
});
