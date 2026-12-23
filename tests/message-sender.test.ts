import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { messageRound, sendWaiting } from '../src/lib/messages/run.ts';
import type { Outgoing, Senders } from '../src/lib/messages/send.ts';
import { writeMessage, type MessageDetails, type MessageEvent } from '../src/lib/messages/text.ts';
import { sandboxRunner, type Sandbox } from './helpers.ts';

const { open, close, run } = sandboxRunner();
beforeAll(open);
afterAll(close);

/** The real queue in the database, inside a transaction that is undone. */
const queue = (s: Sandbox) => ({
  rpc: async (name: string, args: Record<string, unknown> = {}) => {
    const keys = Object.keys(args);
    const data = await s.sql(`select * from public.${name}(${keys.map((key, i) => `${key} => $${i + 1}`).join(', ')})`, Object.values(args));
    return { data, error: null };
  },
}) as unknown as SupabaseClient;

function fake(fail: () => boolean = () => false) {
  const sent: Outgoing[] = [];
  const send = async (message: Outgoing) => { if (fail()) throw new Error('Service is down'); sent.push(message); };
  return { sent, senders: { email: send, sms: send, testMode: true } satisfies Senders };
}
const rows = (s: Sandbox, booking: string) => s.sql('select * from public.messages where booking_id = $1 order by created_at', [booking]);

test('a request is sent once, even when two senders run', run(async (s) => {
  const booking = await s.request(await s.person(), await s.car());
  const { sent, senders } = fake();
  await sendWaiting(queue(s), senders);
  await messageRound(queue(s), senders);
  const mine = sent.filter(({ text }) => text.includes(booking.reference as string));
  expect(mine).toHaveLength(1);
  expect(mine[0].to).toContain('@example.com');
  expect(mine[0].text).toContain('We will call you');
  expect(await rows(s, booking.id)).toMatchObject([{ status: 'sent', test_mode: true }]);
}));

test('when a service is down the message waits, then goes out once', run(async (s) => {
  const booking = await s.request(await s.person(), await s.car());
  let down = true;
  const { sent, senders } = fake(() => down);
  await sendWaiting(queue(s), senders);
  expect(await rows(s, booking.id)).toMatchObject([{ status: 'queued', attempts: 1, last_error: 'Service is down' }]);
  expect((await s.sql('select status from public.bookings where id = $1', [booking.id]))[0].status).toBe('pending');
  down = false;
  await sendWaiting(queue(s), senders);
  expect(sent.filter(({ text }) => text.includes(booking.reference as string))).toHaveLength(0);
  await s.sql('update public.messages set next_attempt_at = now() where booking_id = $1', [booking.id]);
  await sendWaiting(queue(s), senders);
  await sendWaiting(queue(s), senders);
  expect(sent.filter(({ text }) => text.includes(booking.reference as string))).toHaveLength(1);
}));

const details: MessageDetails = { reference: 'FR-1234ABCD', name: 'Test Person', car: 'Mercedes-Benz C300', pickup_at: '2027-01-08T10:00:00+00:00',
  return_at: '2027-01-11T10:00:00+00:00', pickup_place: 'Test Hotel, main entrance', pickup_landmark: 'Blue gate', pickup_map_url: 'https://maps.example/1',
  return_place: null, reason: null, to_pay_pesewas: 600000 };
const events: MessageEvent[] = ['received', 'confirmed', 'changed', 'declined', 'cancelled', 'expired', 'pickup_reminder', 'return_reminder', 'completed'];

test('every message has the reference, no gaps, and SMS stays short and plain', () => {
  for (const event of events) {
    const email = writeMessage(event, 'email', details);
    const sms = writeMessage(event, 'sms', details).text;
    for (const text of [email.subject, email.text, sms]) {
      expect(text).toContain('FR-1234ABCD');
      expect(text).not.toMatch(/null|undefined|NaN/);
    }
    // Two SMS parts at most. Letters outside the basic set would make each part shorter.
    expect(sms.length).toBeLessThanOrEqual(306);
    expect(sms).toMatch(/^[\x20-\x7e]+$/);
  }
});

test('the confirmation says where, when, how much and what to bring', () => {
  const { text } = writeMessage('confirmed', 'email', details);
  for (const part of ['Test Hotel, main entrance', 'Blue gate', 'https://maps.example/1', 'Fri 8 Jan, 10:00 AM', 'GH₵6,000', 'your ID', "driver's licence"]) {
    expect(text).toContain(part);
  }
  expect(writeMessage('declined', 'email', { ...details, reason: 'Car needs repair' }).text).toContain('Reason: Car needs repair');
});
