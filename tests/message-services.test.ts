import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { sendWaiting } from '../src/lib/messages/run.ts';
import { isTestRecipient, senders } from '../src/lib/messages/send.ts';
import { emailProblem, localNumber, mnotify, Uncertain } from '../src/lib/messages/services.ts';
import { sandboxRunner } from './helpers.ts';

const { open, close, run } = sandboxRunner();
beforeAll(open);
afterAll(close);

const sms = { id: 'x', to: '+233241234567', text: 'Hello' };
/** What happens when mNotify gives this answer. */
async function outcome(answer: () => Response | Promise<Response>): Promise<string> {
  try { await mnotify('SECRET', 'Ferds', async () => answer())(sms); return 'sent'; }
  catch (error) {
    expect((error as Error).message).not.toContain('SECRET');
    return error instanceof Uncertain ? 'uncertain' : 'refused';
  }
}
const json = (body: unknown, status = 200) => () => Response.json(body, { status });
const summary = { _id: 'c', contacts: 1, total_sent: 1, total_rejected: 0 };

test('nothing is sent unless .env.local says live and every setting is there', () => {
  expect(senders({}).testMode).toBe(true);
  expect(senders({ MESSAGES: 'yes' }).testMode).toBe(true);
  expect(senders({ MESSAGES: 'live', GMAIL_ADDRESS: 'a@gmail.com' }).testMode).toBe(true);
  expect(senders({ MESSAGES: 'live', GMAIL_ADDRESS: 'a@gmail.com', GMAIL_APP_PASSWORD: 'x', MNOTIFY_API_KEY: 'x', SMS_SENDER_NAME: 'x' }).testMode).toBe(false);
});

test('test accounts never get real messages, and real people do', () => {
  for (const to of ['ferds-test-1-ama@example.com', 'x@mail.example.org', '+233200000001']) expect(isTestRecipient(to), to).toBe(true);
  for (const to of ['ama@gmail.com', 'ama@bestexample.com', '+233241234567', '+233200000012', '+447700900123']) expect(isTestRecipient(to), to).toBe(false);
});

test('an SMS goes to mNotify in the form it expects', async () => {
  const calls: [string, RequestInit][] = [];
  await mnotify('a&b', 'Ferds', async (url, init) => { calls.push([String(url), init!]); return Response.json({ status: 'success', code: '2000', summary }); })(sms);
  expect(calls).toHaveLength(1);
  expect(calls[0][0]).toBe('https://api.mnotify.com/api/sms/quick?key=a%26b');
  expect(JSON.parse(calls[0][1].body as string)).toEqual({ recipient: ['0241234567'], sender: 'Ferds', message: 'Hello', is_schedule: false, schedule_date: '' });
  expect(localNumber('+447700900123')).toBe('447700900123');
});

test('only a clear refusal is tried again, because an unclear answer could mean it was sent', async () => {
  expect(await outcome(json({ status: 'success', code: '2000', summary }))).toBe('sent');
  expect(await outcome(json({ status: 'success', code: '2000', summary: { ...summary, total_sent: 0, total_rejected: 1 } }))).toBe('refused');
  expect(await outcome(json({ status: 'error', code: '1006', message: 'x' }))).toBe('refused');
  for (const status of [400, 401, 422]) expect(await outcome(json({}, status))).toBe('refused');
  for (const status of [408, 429, 500, 502]) expect(await outcome(json({}, status))).toBe('uncertain');
  expect(await outcome(() => new Response('<html>'))).toBe('uncertain');
  expect(await outcome(() => { throw new TypeError('fetch failed', { cause: { code: 'UND_ERR_CONNECT_TIMEOUT' } }); })).toBe('refused');
  expect(await outcome(() => { throw new DOMException('x', 'TimeoutError'); })).toBe('uncertain');

  expect(emailProblem({ code: 'EAUTH', responseCode: 535 })).not.toBeInstanceOf(Uncertain);
  expect(emailProblem({ code: 'ETIMEDOUT', command: 'CONN' }, true)).not.toBeInstanceOf(Uncertain);
  expect(emailProblem({ code: 'ETIMEDOUT', command: 'CONN' })).toBeInstanceOf(Uncertain);
  expect(emailProblem({ code: 'EMESSAGE', command: 'DATA', responseCode: 550 })).not.toBeInstanceOf(Uncertain);
  expect(emailProblem({ code: 'ETIMEDOUT', command: 'DATA' })).toBeInstanceOf(Uncertain);
  expect(emailProblem({ code: 'ECONNECTION' })).toBeInstanceOf(Uncertain);
});

test('an unclear send is never repeated, and staff are told', run(async (s) => {
  const admin = await s.person('admin');
  const { id } = await s.staffBooking(admin, await s.car(), undefined, undefined, { p_email: 'ferds-test-x@example.com' });
  const queue = { rpc: async (name: string, args: Record<string, unknown> = {}) => {
    const keys = Object.keys(args);
    return { data: await s.sql(`select * from public.${name}(${keys.map((key, i) => `${key} => $${i + 1}`).join(', ')})`, Object.values(args)), error: null };
  } } as unknown as SupabaseClient;
  let tries = 0;
  const lost = async () => { tries++; throw new Uncertain('Test'); };
  const mine = () => s.sql('select id, channel, status, attempts from public.messages where booking_id = $1', [id]);
  await sendWaiting(queue, { email: lost, sms: lost, testMode: true });
  const before = tries;
  expect(before).toBeGreaterThanOrEqual(1);
  await sendWaiting(queue, { email: lost, sms: lost, testMode: true });
  expect(tries).toBe(before);
  // No email takes its place either, because the SMS may have arrived.
  expect(await mine()).toMatchObject([{ channel: 'sms', status: 'failed', attempts: 1 }]);
  expect((await s.as(admin, 'select * from public.failures_to_handle()')).filter((one) => one.booking_id === id)).toHaveLength(1);
}));
