import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { at, sandboxRunner, type Sandbox } from './helpers.ts';

const { open, close, run } = sandboxRunner();
beforeAll(open);
afterAll(close);

const failures = async (s: Sandbox, who: string, booking: string) =>
  (await s.as(who, 'select * from public.failures_to_handle()')).filter((m) => m.booking_id === booking);
const whatsappUser = async (s: Sandbox) => {
  const user = await s.person();
  await s.sql(`update public.profiles set contact_method = 'whatsapp', whatsapp = '+233200000009' where id = $1`, [user]);
  return user;
};

test('customers and visitors can do nothing that belongs to staff', run(async (s) => {
  const [me, admin] = [await s.person(), await s.person('admin')];
  const { id } = await s.request(me, await s.car());
  await s.call(admin, 'log_contact_call', { p_booking: id, p_channel: 'phone', p_reached: true, p_notes: 'Private note' });
  const staffOnly: [string, Record<string, unknown>][] = [
    ['log_contact_call', { p_booking: id, p_channel: 'phone', p_reached: true }],
    ['confirm_booking', { p_booking: id, p_pickup_place: 'x' }], ['change_booking', { p_booking: id, p_pickup_place: 'x' }],
    ['decline_booking', { p_booking: id, p_reason: 'x' }], ['mark_no_show', { p_booking: id }],
    ['staff_quote', { p_pickup: at(5), p_return: at(7) }],
    ['mark_whatsapp_sent', { p_message: randomUUID() }], ['mark_failure_handled', { p_message: randomUUID() }],
  ];
  for (const [name, args] of staffOnly) {
    await s.refused('not_allowed', () => s.call(me, name, args));
    await s.refused('42501', () => s.call(null, name, args));
  }
  for (const table of ['messages', 'contact_calls', 'rental_records', 'car_private']) {
    expect(await s.as(me, `select * from public.${table}`), table).toEqual([]);
  }
  expect(await s.as(me, 'select * from public.failures_to_handle()')).toEqual([]);
  expect(await s.as(me, 'select * from public.staff_booking_summary()')).toEqual([]);
  // Staff see the call and who made it.
  expect(await s.as(admin, `select c.notes, p.id from public.contact_calls c join public.profiles p on p.id = c.called_by where booking_id = $1`, [id]))
    .toEqual([{ notes: 'Private note', id: admin }]);
}));

test('a WhatsApp task is marked as sent once, with the name of who sent it', run(async (s) => {
  const [first, second] = [await s.person('admin'), await s.person('admin')];
  const { id } = await s.request(await whatsappUser(s), await s.car());
  const rows = () => s.as(first, `select id, channel, status, sent_by, sent_at from public.messages where booking_id = $1 order by channel`, [id]);
  const [email, task] = await rows();
  expect(task).toMatchObject({ channel: 'whatsapp', status: 'staff_task', sent_by: null });
  // Staff can't mark automatic messages, or change the table directly.
  await s.refused('already_done', () => s.call(first, 'mark_whatsapp_sent', { p_message: email.id }));
  await s.refused('42501', () => s.as(first, `update public.messages set status = 'sent' where id = $1`, [task.id]));
  await s.call(first, 'mark_whatsapp_sent', { p_message: task.id });
  await s.refused('already_done', () => s.call(second, 'mark_whatsapp_sent', { p_message: task.id }));
  const [stillEmail, sent] = await rows();
  expect(stillEmail.status).toBe('queued');
  expect(sent).toMatchObject({ status: 'sent', sent_by: first });
  expect(sent.sent_at).not.toBeNull();
}));

test('a failed message is listed until staff deal with it, and stays on record', run(async (s) => {
  const [admin, me] = [await s.person('admin'), await s.person()];
  const { id } = await s.request(me, await s.car());
  const [message] = await s.sql(`update public.messages set status = 'failed', last_error = 'Test' where booking_id = $1 returning id`, [id]);
  expect(await failures(s, admin, id)).toMatchObject([{ id: message.id, last_error: 'Test' }]);
  await s.call(admin, 'mark_failure_handled', { p_message: message.id });
  expect(await failures(s, admin, id)).toEqual([]);
  await s.refused('already_done', () => s.call(admin, 'mark_failure_handled', { p_message: message.id }));
  expect(await s.sql('select id, status, handled_by from public.messages where booking_id = $1', [id]))
    .toEqual([{ id: message.id, status: 'failed', handled_by: admin }]);
}));

test('a failed SMS is a problem for staff only when no email took its place', run(async (s) => {
  const admin = await s.person('admin');
  const add = (booking: string, channel: string, status: string) => s.sql(`insert into public.messages
    (booking_id, event, event_key, channel, status, recipient, details) values ($1, 'confirmed', 'test', $2, $3, 'x', '{}') returning id`, [booking, channel, status]);
  const { id } = await s.staffBooking(admin, await s.car());
  await add(id, 'sms', 'failed');
  expect(await failures(s, admin, id)).toHaveLength(1);
  const [email] = await add(id, 'email', 'queued');
  expect(await failures(s, admin, id)).toHaveLength(0);
  await s.sql(`update public.messages set status = 'failed' where id = $1`, [email.id]);
  expect(await failures(s, admin, id)).toMatchObject([{ channel: 'email' }]);
}));
