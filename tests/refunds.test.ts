import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { at, sandboxRunner } from './helpers.ts';

const { open, close, run } = sandboxRunner();
beforeAll(open);
afterAll(close);

describe('refunds', () => {
  test('only a superadmin can record one, and every detail is saved', run(async (s) => {
    const [admin, boss, me] = [await s.person('admin'), await s.person('superadmin'), await s.person()];
    const { id } = await s.paidBooking(admin);
    for (const who of [admin, me]) {
      await s.refused('not_allowed', () => s.refund(who, id, 'goodwill', 100));
    }
    await s.refused('42501', () => s.refund(null as never, id, 'goodwill', 100));
    for (const who of [admin, me, boss]) {
      await s.refused('42501', () => s.as(who, `insert into public.refunds (booking_id, kind, amount_pesewas, method, refunded_on, reason, recorded_by)
        values ($1, 'goodwill', 100, 'cash', current_date, 'x', $2)`, [id, who]));
    }
    await s.refund(boss, id, 'goodwill', 5000, { p_refunded_on: at(-1).slice(0, 10), p_reason: ' Shorter rental ' });
    const saved = await s.as(admin, `select amount_pesewas, method, refunded_on::text, reason, recorded_by, id
      from public.refunds where booking_id = $1`, [id]);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ amount_pesewas: '5000', method: 'mobile_money',
      refunded_on: at(-1).slice(0, 10), reason: 'Shorter rental', recorded_by: boss });
    expect(await s.as(me, 'select id from public.refunds')).toHaveLength(0);
    const [log] = await s.sql(`select actor_id, details, id from public.activity_log
      where action = 'refund_recorded' and entity_id = $1`, [saved[0].id]);
    expect(log).toMatchObject({ actor_id: boss, details: { amount_pesewas: 5000, reason: 'Shorter rental' } });
    await s.refused('refund_fixed', () => s.sql('update public.refunds set amount_pesewas = 1 where booking_id = $1', [id]));
    await s.refused('read_only', () => s.sql('delete from public.refunds where booking_id = $1', [id]));
  }));

  test('needs an amount, method, date and reason', run(async (s) => {
    const boss = await s.person('superadmin');
    const { id } = await s.paidBooking(boss);
    await s.refused('reason_needed', () => s.refund(boss, id, 'goodwill', 100, { p_reason: '  ' }));
    await s.refused('bad_date', () => s.refund(boss, id, 'goodwill', 100, { p_refunded_on: at(1).slice(0, 10) }));
    await s.refused('23502', () => s.refund(boss, id, 'goodwill', 100, { p_refunded_on: null }));
    await s.refused('23502', () => s.refund(boss, id, 'goodwill', 100, { p_method: null }));
    await s.refused('23514', () => s.refund(boss, id, 'goodwill', 0));
    await s.refused('23514', () => s.refund(boss, id, 'goodwill', -100));
  }));

  test('can never add up to more than the customer paid', run(async (s) => {
    const boss = await s.person('superadmin');
    const { id: unpaid } = await s.staffBooking(boss, await s.car());
    await s.refused('too_much', () => s.refund(boss, unpaid, 'goodwill', 1));
    const { id, payment } = await s.paidBooking(boss);
    await s.refused('too_much', () => s.refund(boss, id, 'goodwill', 20001));
    await s.refund(boss, id, 'goodwill', 15000);
    await s.refused('too_much', () => s.refund(boss, id, 'goodwill', 5001));
    // Voiding or lowering the payment can't get round the limit either.
    await s.refused('already_refunded', () => s.call(boss, 'void_payment', { p_payment: payment, p_reason: 'x' }));
    const correct = (amount: number) => s.call(boss, 'correct_payment', { p_payment: payment,
      p_amount_pesewas: amount, p_method: 'card', p_reference: null, p_reason: 'Typed wrong' });
    await s.refused('already_refunded', () => correct(14999));
    await correct(15000);
    await s.refused('too_much', () => s.refund(boss, id, 'goodwill', 1));
  }));
});
