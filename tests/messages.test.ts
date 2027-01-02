import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { at, sandboxRunner, type Sandbox } from './helpers.ts';

const { open, close, run } = sandboxRunner();
beforeAll(open);
afterAll(close);

const list = (s: Sandbox, booking: string) => s.sql(
  'select * from public.messages where booking_id = $1 order by created_at, channel', [booking]);
const sent = async (s: Sandbox, booking: string) => (await list(s, booking)).map((m) => `${m.event} ${m.channel} ${m.status}`);
const prefer = (s: Sandbox, user: string, method: string) => s.as(user,
  `update public.profiles set contact_method = $2, whatsapp = '+233200000009' where id = $1`, [user, method]);
/** Claims everything waiting and answers for one message. */
async function deliver(s: Sandbox, booking: string, error: string | null) {
  await s.sql(`update public.messages set next_attempt_at = now() where booking_id = $1 and status = 'queued'`, [booking]);
  const claimed = (await s.sql('select * from public.claim_messages(1000)')).filter((m) => m.booking_id === booking);
  for (const m of claimed) await s.sql('select public.finish_message($1, $2)', [m.id, error]);
  return claimed.length;
}

test('each message follows the chosen contact method, and WhatsApp makes an email and a staff task', run(async (s) => {
  for (const [method, expected] of [
    ['email', ['received email queued']], ['sms', ['received sms queued']],
    ['whatsapp', ['received email queued', 'received whatsapp staff_task']],
  ] as const) {
    const user = await s.person();
    await prefer(s, user, method);
    const { id } = await s.request(user, await s.car());
    expect((await sent(s, id)).sort()).toEqual(expected);
  }
}));

test('every step sends its own message once', run(async (s) => {
  const [user, staff] = [await s.person(), await s.person('admin')];
  const { id } = await s.request(user, await s.car());
  await s.confirm(staff, id);
  await s.call(staff, 'change_booking', { p_booking: id, p_pickup_place: 'New place' });
  await s.call(staff, 'change_booking', { p_booking: id, p_pickup_place: 'New place' });
  await s.call(user, 'cancel_booking', { p_booking: id });
  const rows = await list(s, id);
  expect(rows.map((m) => m.event).sort()).toEqual(['cancelled', 'changed', 'confirmed', 'received']);
  expect(rows.find((m) => m.event === 'changed')!.details).toMatchObject({ pickup_place: 'New place', to_pay_pesewas: 20000 });

  const declined = await s.request(user, await s.car());
  await s.call(staff, 'decline_booking', { p_booking: declined.id, p_reason: 'Test' });
  expect((await sent(s, declined.id)).sort()).toEqual(['declined email queued', 'received email queued']);
}));

test('an expired request and a finished rental send a message', run(async (s) => {
  const [user, staff] = [await s.person(), await s.person('admin')];
  const { id } = await s.request(user, await s.car());
  await s.sql(`update public.bookings set expires_at = now() - interval '1 minute' where id = $1`, [id]);
  await s.sql('select public.queue_due_messages()');
  expect(await sent(s, id)).toContain('expired email queued');

  const rental = await s.activeRental(staff, await s.car());
  await s.sql(`update public.bookings set pickup_at = now() - interval '3 days' where id = $1`, [rental]);
  await s.sql(`update public.rental_records set handed_over_at = now() - interval '3 days' where booking_id = $1`, [rental]);
  await s.call(staff, 'record_return', { p_booking: rental, p_returned_at: new Date(Date.now() - 60_000).toISOString(),
    p_mileage: 1100, p_fuel_percent: 70 });
  expect(await sent(s, rental)).toContain('completed sms queued');
}));

test('reminders go out once, and again only for a new time', run(async (s) => {
  const staff = await s.person('admin');
  const rental = await s.activeRental(staff, await s.car());
  const due = async () => {
    await s.sql('select public.queue_due_messages()');
    return (await list(s, rental)).filter((m) => m.event === 'return_reminder').length;
  };
  expect(await due()).toBe(0);
  await s.sql(`update public.bookings set pickup_at = now() - interval '2 days', return_at = now() + interval '1 hour' where id = $1`, [rental]);
  expect(await due()).toBe(1);
  expect(await due()).toBe(1);
  await s.sql(`update public.bookings set return_at = now() + interval '2 hours' where id = $1`, [rental]);
  expect(await due()).toBe(2);

  // Morning returns are reminded the evening before, others 3 hours before.
  const [when] = await s.sql(`select private.return_reminder_at('2027-01-10T08:00Z') as early, private.return_reminder_at('2027-01-10T16:00Z') as late`);
  expect([when.early, when.late]).toEqual([new Date('2027-01-09T18:00Z'), new Date('2027-01-10T13:00Z')]);
}));

test('pickup reminders go the day before, in the daytime, and not straight after another message', run(async (s) => {
  const staff = await s.person('admin');
  const { id } = await s.staffBooking(staff, await s.car(), at(1), at(3));
  const reminders = async () => {
    await s.sql('select public.queue_due_messages()');
    return (await list(s, id)).filter((m) => m.event === 'pickup_reminder').length;
  };
  expect(await reminders()).toBe(0);
  await s.sql(`update public.messages set created_at = now() - interval '4 hours' where booking_id = $1`, [id]);
  const [{ daytime }] = await s.sql(`select (now() at time zone 'Africa/Accra')::time between '09:00' and '20:00' as daytime`);
  expect(await reminders()).toBe(daytime ? 1 : 0);
  await s.sql(`update public.messages set created_at = now() - interval '4 hours' where booking_id = $1`, [id]);
  expect(await reminders()).toBe(daytime ? 1 : 0);
}));

test('a failed SMS is tried three times, then becomes an email, and the booking is untouched', run(async (s) => {
  const user = await s.person();
  await prefer(s, user, 'sms');
  const { id } = await s.request(user, await s.car());
  for (let i = 0; i < 3; i++) expect(await deliver(s, id, 'No signal')).toBe(1);
  expect((await sent(s, id)).sort()).toEqual(['received email queued', 'received sms failed']);
  expect(await deliver(s, id, null)).toBe(1);
  expect(await deliver(s, id, null)).toBe(0);
  expect((await sent(s, id)).sort()).toEqual(['received email sent', 'received sms failed']);
  expect((await s.sql('select status from public.bookings where id = $1', [id]))[0].status).toBe('pending');
}));

test('a failed SMS without an email address stays failed for staff to see', run(async (s) => {
  const staff = await s.person('admin');
  const { id } = await s.staffBooking(staff, await s.car());
  for (let i = 0; i < 4; i++) await deliver(s, id, 'No signal');
  expect(await sent(s, id)).toEqual(['confirmed sms failed']);
  expect(await s.as(staff, `select id from public.messages where booking_id = $1 and status = 'failed'`, [id])).toHaveLength(1);
}));

test('an interrupted message is not sent again', run(async (s) => {
  const { id } = await s.request(await s.person(), await s.car());
  await s.sql('select public.claim_messages(1000)');
  expect(await sent(s, id)).toEqual(['received email sending']);
  await s.sql(`update public.messages set claimed_at = now() - interval '11 minutes' where booking_id = $1`, [id]);
  await s.sql('select public.claim_messages(1000)');
  expect(await sent(s, id)).toEqual(['received email failed']);
}));

test('a message that cannot be queued never stops the booking', run(async (s) => {
  // Breaks the message step for this transaction only. Changing the table would make every other booking wait.
  await s.sql(`create or replace function private.message_details(b public.bookings) returns jsonb
    language plpgsql stable security definer set search_path = '' as $$ begin raise exception 'Test'; end $$`);
  const booking = await s.request(await s.person(), await s.car());
  expect(booking.status).toBe('pending');
  expect(await sent(s, booking.id)).toEqual([]);
}));

test('a new contact choice also applies to open bookings', run(async (s) => {
  const [user, staff] = [await s.person(), await s.person('admin')];
  const { id } = await s.request(user, await s.car());
  await prefer(s, user, 'sms');
  await s.confirm(staff, id);
  expect((await sent(s, id)).sort()).toEqual(['confirmed sms queued', 'received email queued']);
}));

test('customers cannot read messages, and nobody but the server can use the message functions', run(async (s) => {
  const user = await s.person();
  await s.request(user, await s.car());
  expect(await s.as(user, 'select id from public.messages')).toEqual([]);
  for (const who of [null, user, await s.person('superadmin')]) {
    for (const call of ['claim_messages(1)', 'queue_due_messages()', `account_state('a@example.com')`,
      `take_attempt('x', 1, 1)`, `clear_attempts('x')`, `code_expired('x', 'signup', 300)`, `finish_message('${randomUUID()}')`]) {
      await s.refused('42501', () => s.as(who, `select * from public.${call}`));
    }
  }
}));

test('tries are limited, and codes need a wait between them', run(async (s) => {
  const take = async (key: string, max: number, gap = 0) =>
    (await s.sql('select public.take_attempt($1, $2, 900, $3) as wait', [key, max, gap]))[0].wait as number;
  expect([await take('a', 2), await take('a', 2)]).toEqual([0, 0]);
  expect(await take('a', 2)).toBeGreaterThan(800);
  await s.sql(`select public.clear_attempts('a')`);
  expect(await take('a', 2)).toBe(0);
  expect(await take('b', 5, 60)).toBe(0);
  expect(await take('b', 5, 60)).toBeGreaterThan(50);
  await s.sql(`update private.attempts set started_at = now() - interval '1 hour', last_at = now() - interval '1 hour'`);
  expect(await take('b', 1, 60)).toBe(0);
}));
