import { afterAll, beforeAll, expect, test } from 'vitest';
import { at, sandboxRunner } from './helpers.ts';
import { lastMonth, logKinds, logText, readPeriod, readSettings, settingFields, type AllSettings } from '../src/lib/manage-text.ts';

const { open, close, run } = sandboxRunner();
beforeAll(open);
afterAll(close);

type Report = { received: number; refunded: number; goodwill: number; rentals: number; methods: { method: string; received: number }[];
  cars: { id: string; received: number; refunded: number; rentals: number }[]; open: { id: string; balance: number; due_back: number }[] };

test('the income report adds up payments and refunds, and leaves out voided ones', run(async (s) => {
  const [boss, admin, me] = [await s.person('superadmin'), await s.person('admin'), await s.person()];
  const today = at(0).slice(0, 10);
  const report = async (from = today, to = today) => (await s.call(boss, 'income_report', { p_from: from, p_to: to })).income_report as Report;
  const before = await report();
  const car = await s.car();
  const id = await s.activeRental(admin, car); // GH₵200 in cash
  const wrong = await s.paidBooking(admin);
  await s.call(boss, 'void_payment', { p_payment: wrong.payment, p_reason: 'Test' });
  const cancelled = await s.paidBooking(admin);
  await s.call(admin, 'cancel_booking', { p_booking: cancelled.id, p_reason: 'Test' });
  await s.refund(boss, cancelled.id, 'due_back', 5000);
  await s.refund(boss, id, 'goodwill', 1000);
  const mistake = (await s.refund(boss, id, 'goodwill', 700)).record_refund;
  await s.call(boss, 'void_refund', { p_refund: mistake, p_reason: 'Test' });
  await s.call(admin, 'add_charge', { p_booking: id, p_kind: 'damage', p_amount_pesewas: 3000, p_note: 'Test' });
  const now = await report();
  expect({ received: now.received - before.received, refunded: now.refunded - before.refunded, goodwill: now.goodwill - before.goodwill, rentals: now.rentals - before.rentals })
    .toEqual({ received: 40000, refunded: 6000, goodwill: 1000, rentals: 1 });
  expect(now.cars.find((one) => one.id === car)).toMatchObject({ received: 20000, refunded: 1000, rentals: 1 });
  expect(now.methods.reduce((sum, one) => sum + one.received, 0)).toBe(now.received);
  // Goodwill never shows as unpaid, and a cancelled paid booking shows what is still due back.
  expect(now.open.find((one) => one.id === id)).toMatchObject({ balance: 3000, due_back: 0 });
  expect(now.open.find((one) => one.id === cancelled.id)).toMatchObject({ balance: 0, due_back: 15000 });
  expect(now.open.some((one) => one.id === wrong.id)).toBe(false);
  expect((await report('2020-01-01', '2020-01-31')).received).toBe(0);
  await s.refused('bad_dates', () => report(today, '2020-01-01'));
  for (const who of [admin, me]) await s.refused('not_allowed', () => s.call(who, 'income_report', { p_from: today, p_to: today }));
  await s.refused('42501', () => s.call(null, 'income_report', { p_from: today, p_to: today }));
}, { steady: true }));

test('new terms are needed for new bookings, and old versions stay', run(async (s) => {
  const [boss, me, car] = [await s.person('superadmin'), await s.person(), await s.car()];
  const [old] = await s.sql('select id, version from public.terms_versions order by version desc limit 1');
  await s.call(boss, 'publish_terms', { p_body: 'TEST terms' });
  const [now] = await s.as(boss, 'select id, version, published_by from public.terms_versions order by version desc limit 1');
  expect(now).toMatchObject({ version: Number(old.version) + 1, published_by: boss });
  await s.refused('terms_changed', () => s.request(me, car, at(5), at(7), { p_terms_version: old.id }));
  await s.request(me, car);
  expect(await s.sql('select id from public.terms_versions where id = $1', [old.id])).toHaveLength(1);
}));

const settings: AllSettings = { phone: null, whatsapp: '+233241234567', pickup_opens: '07:00:00', pickup_closes: '20:00:00', return_opens: '07:00:00', return_closes: '20:00:00',
  min_notice_minutes: 240, pending_expiry_minutes: 1440, preparation_gap_minutes: 150, max_pending_requests: 2, late_return_charge_pesewas: null };

test('saving the settings form without changes changes nothing', () => {
  const errors = {};
  expect(readSettings(settingFields(settings), errors)).toEqual({ ...settings, pickup_opens: '07:00', pickup_closes: '20:00', return_opens: '07:00', return_closes: '20:00' });
  expect(errors).toEqual({});
});

test('settings that make no sense are refused', () => {
  const errors: Record<string, string> = {};
  readSettings({ ...settingFields(settings), phone: '12', pickup_opens: '21:00', return_closes: '', notice: '-1', expiry: '0', gap: 'two', max_pending: '0', late_charge: '0' }, errors);
  expect(Object.keys(errors).sort()).toEqual(['expiry', 'gap', 'late_charge', 'max_pending', 'notice', 'phone', 'pickup_closes', 'return_closes']);
});

test('the activity log reads in plain words', () => {
  expect(logText({ action: 'settings_changed', details: { from: { ...settings, id: true }, to: { ...settings, id: true, min_notice_minutes: 60, late_return_charge_pesewas: 25000, pickup_opens: '08:00:00' } } }).lines.sort())
    .toEqual(['Late return charge: empty to GH₵250', 'Notice for online requests: 4 hours to 1 hour', 'Pickups from: 7:00 AM to 8:00 AM']);
  expect(logText({ action: 'role_changed', details: { from: 'customer', to: 'admin' } })).toEqual({ title: 'Role changed', lines: ['Customer to Admin'] });
  expect(logText({ action: 'price_changed', details: { from: null, to: 100000 } }).lines).toEqual(['not set to GH₵1,000']);
  expect(logText({ action: 'refund_recorded', details: { amount_pesewas: 5000, method: 'cash', kind: 'due_back', reason: 'Late' } }).lines).toEqual(['GH₵50, cash, money due back', 'Reason: Late']);
  expect(logText({ action: 'booking_status_changed', details: { from: 'active', to: 'completed', reason: null } }).lines).toEqual(['Customer has the car to Completed']);
  expect(logText({ action: 'something_new', details: {} })).toEqual({ title: 'something new', lines: [] });
});

test('every action the database logs has a name and a filter', run(async (s) => {
  const functions = await s.sql(`select p.oid::text as id, prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private') and prosrc like '%write_log(%'`);
  const logged = new Set(functions.flatMap((one) => [...String(one.prosrc).matchAll(/write_log\((?:case[^,]*?then '(\w+)' else '(\w+)' end|'(\w+)')/g)].flatMap((found) => found.slice(1).filter(Boolean))));
  expect(logged.size).toBeGreaterThanOrEqual(16);
  const known = Object.values(logKinds).flatMap(([, actions]) => actions as readonly string[]);
  expect([...logged].filter((action) => !known.includes(action))).toEqual([]);
}));

test('report dates start with this month, and bad ones are ignored', () => {
  expect(readPeriod({}, '2026-12-29')).toEqual({ from: '2026-12-01', to: '2026-12-29' });
  expect(readPeriod({ from: '2026-02-31', to: "x'" }, '2026-12-29')).toEqual({ from: '2026-12-01', to: '2026-12-29' });
  expect(lastMonth('2027-01-15')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  expect(lastMonth('2028-03-31')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
});
