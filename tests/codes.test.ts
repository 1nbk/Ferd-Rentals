// The real sign-up and reset codes, with throwaway accounts online. No email is sent:
// the codes are caught here instead. Everything is removed at the end.
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import type { Client } from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { adminClient } from '../scripts/lib/admin-client.mjs';
import { connect } from '../scripts/lib/db.mjs';
import { needEnv } from '../scripts/lib/env.mjs';
import * as codes from '../src/lib/codes.ts';
import type { Outgoing } from '../src/lib/messages/send.ts';
import type { SignUp } from '../src/lib/sign-up.ts';

const runId = randomUUID().slice(0, 8);
const admin = adminClient();
const visitor = () => createClient(needEnv('NEXT_PUBLIC_SUPABASE_URL'), needEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'),
  { auth: { persistSession: false, autoRefreshToken: false } });
let db: Client;

/** One person's inbox and details. */
function person(name: string) {
  const inbox: Outgoing[] = [];
  const signUp = (password = 'first password', full_name = `Test ${name}`): SignUp => ({ email: `ferds-test-${runId}-${name}@example.com`, password,
    details: { full_name, date_of_birth: '1990-01-01', phone: '+233200000000', whatsapp: null, contact_method: 'email' } });
  return { inbox, signUp, email: signUp().email, send: async (message: Outgoing) => { inbox.push(message); },
    code: () => /code is (\d{6,10})/.exec(inbox.at(-1)!.text)![1] };
}
const signInError = async (email: string, password: string) => (await visitor().auth.signInWithPassword({ email, password })).error?.code;
const profiles = async (email: string) => (await db.query('select full_name, role from public.profiles where email = $1', [email])).rows;

async function joined(name: string) {
  const who = person(name);
  const id = randomUUID();
  await codes.sendSignUpCode(admin, who.send, id, who.signUp());
  const client = visitor();
  expect(await codes.finishSignUp(admin, client, who.email, id, who.code())).toBe('ok');
  return { ...who, client };
}

beforeAll(async () => { db = await connect(); });
afterAll(async () => {
  await db.query('delete from auth.users where email like $1', [`ferds-test-${runId}-%@example.com`]);
  await db.end();
});

test('the account works only after the right code', async () => {
  const who = person('new');
  const id = randomUUID();
  await codes.sendSignUpCode(admin, who.send, id, who.signUp());
  expect(who.inbox).toHaveLength(1);
  expect(await profiles(who.email)).toEqual([]);
  expect(await signInError(who.email, 'first password')).toBe('email_not_confirmed');
  const wrong = who.code().replace(/\d$/, (last) => String((Number(last) + 1) % 10));
  expect(await codes.finishSignUp(admin, visitor(), who.email, id, wrong)).toBe('wrong');
  expect(await codes.finishSignUp(admin, visitor(), who.email, id, who.code())).toBe('ok');
  expect(await profiles(who.email)).toEqual([{ full_name: 'Test new', role: 'customer' }]);
  expect(await signInError(who.email, 'first password')).toBeUndefined();
});

test('a new code replaces the old one and keeps the details', async () => {
  const who = person('resend');
  const id = randomUUID();
  await codes.sendSignUpCode(admin, who.send, id, who.signUp());
  const old = who.code();
  await codes.resendSignUpCode(admin, who.send, who.email, randomUUID());
  expect(who.inbox).toHaveLength(1);
  await codes.resendSignUpCode(admin, who.send, who.email, id);
  expect(who.inbox).toHaveLength(2);
  expect(await codes.finishSignUp(admin, visitor(), who.email, id, old)).toBe('wrong');
  expect(await codes.finishSignUp(admin, visitor(), who.email, id, who.code())).toBe('ok');
  expect(await profiles(who.email)).toMatchObject([{ full_name: 'Test resend' }]);
  expect(await signInError(who.email, 'first password')).toBeUndefined();
});

test("a stranger can't plant their password on someone else's address", async () => {
  const who = person('trap');
  const [stranger, owner] = [randomUUID(), randomUUID()];
  await codes.sendSignUpCode(admin, who.send, stranger, who.signUp('stranger password', 'Stranger'));
  await codes.sendSignUpCode(admin, who.send, owner, who.signUp('owner password', 'Owner'));
  expect(await codes.finishSignUp(admin, visitor(), who.email, stranger, who.code())).toBe('start_again');
  expect(await codes.finishSignUp(admin, visitor(), who.email, owner, who.code())).toBe('ok');
  expect(await signInError(who.email, 'stranger password')).toBe('invalid_credentials');
  expect(await signInError(who.email, 'owner password')).toBeUndefined();
  expect(await profiles(who.email)).toMatchObject([{ full_name: 'Owner' }]);
});

test('if the stranger signs up last, the owner is asked to start again', async () => {
  const who = person('last');
  const [stranger, owner] = [randomUUID(), randomUUID()];
  await codes.sendSignUpCode(admin, who.send, owner, who.signUp('owner password', 'Owner'));
  await codes.sendSignUpCode(admin, who.send, stranger, who.signUp('stranger password', 'Stranger'));
  expect(await codes.finishSignUp(admin, visitor(), who.email, owner, who.code())).toBe('start_again');
  expect(await profiles(who.email)).toEqual([]);
  // Signing in with the right password moves the unfinished sign-up to that browser.
  const browser = randomUUID();
  await codes.moveSignUp(admin, who.email, browser);
  expect(await codes.finishSignUp(admin, visitor(), who.email, browser, who.code())).toBe('ok');
});

test('a sign-up code stops working after five minutes, and a new one works', async () => {
  const who = person('slow');
  const id = randomUUID();
  const age = (time: string) => db.query('update auth.users set confirmation_sent_at = now() - $2::interval where email = $1 and confirmation_sent_at is not null', [who.email, time]);
  await codes.sendSignUpCode(admin, who.send, id, who.signUp());
  expect(who.inbox[0].text).toContain('5 minutes');
  expect((await age('5 minutes 5 seconds')).rowCount).toBe(1);
  expect(await codes.finishSignUp(admin, visitor(), who.email, id, who.code())).toBe('wrong');
  expect(await profiles(who.email)).toEqual([]);
  await codes.resendSignUpCode(admin, who.send, who.email, id);
  await age('4 minutes 30 seconds');
  expect(await codes.finishSignUp(admin, visitor(), who.email, id, who.code())).toBe('ok');
});

test('a reset code stops working after five minutes, and a new one works', async () => {
  const who = await joined('slow-reset');
  await codes.sendResetCode(admin, who.send, who.email);
  const aged = await db.query("update auth.users set recovery_sent_at = now() - interval '5 minutes 5 seconds' where email = $1 and recovery_sent_at is not null", [who.email]);
  expect(aged.rowCount).toBe(1);
  expect(await codes.finishReset(admin, visitor(), who.email, who.code(), 'second password')).toBe('wrong');
  expect(await signInError(who.email, 'first password')).toBeUndefined();
  await codes.sendResetCode(admin, who.send, who.email);
  expect(await codes.finishReset(admin, visitor(), who.email, who.code(), 'second password')).toBe('ok');
});

test('five wrong codes stop further tries until a new code is sent', async () => {
  const who = person('limit');
  const id = randomUUID();
  await codes.sendSignUpCode(admin, who.send, id, who.signUp());
  for (let i = 0; i < 5; i++) expect(await codes.finishSignUp(admin, visitor(), who.email, id, 'abc')).toBe('wrong');
  expect(await codes.finishSignUp(admin, visitor(), who.email, id, who.code())).toBe('too_many');
  await codes.resendSignUpCode(admin, who.send, who.email, id);
  expect(await codes.finishSignUp(admin, visitor(), who.email, id, who.code())).toBe('ok');
});

test('signing up again with a used address changes nothing and tells only its owner', async () => {
  const who = await joined('used');
  const id = randomUUID();
  await codes.sendSignUpCode(admin, who.send, id, who.signUp('other password', 'Other'));
  expect(who.inbox.at(-1)!.subject).toMatch(/already have/);
  expect(who.inbox.at(-1)!.text).not.toMatch(/\d{6}/);
  // Same answers as an address that isn't registered.
  for (let i = 0; i < 5; i++) expect(await codes.finishSignUp(admin, visitor(), who.email, id, '123456')).toBe('wrong');
  expect(await codes.finishSignUp(admin, visitor(), who.email, id, '123456')).toBe('too_many');
  await codes.resendSignUpCode(admin, who.send, who.email, id);
  expect(await codes.finishSignUp(admin, visitor(), who.email, id, '123456')).toBe('wrong');
  expect(await signInError(who.email, 'first password')).toBeUndefined();
  expect(await profiles(who.email)).toMatchObject([{ full_name: 'Test used' }]);
});

test('a password reset works once and signs out everyone else', async () => {
  const who = await joined('reset');
  await codes.sendResetCode(admin, who.send, who.email);
  const code = who.code();
  const client = visitor();
  expect(await codes.finishReset(admin, client, who.email, code, 'second password')).toBe('ok');
  expect((await client.auth.getUser()).data.user?.email).toBe(who.email);
  expect((await who.client.auth.refreshSession()).error).not.toBeNull();
  expect(await signInError(who.email, 'first password')).toBe('invalid_credentials');
  expect(await signInError(who.email, 'second password')).toBeUndefined();
  expect(await codes.finishReset(admin, visitor(), who.email, code, 'third password')).toBe('wrong');
});

test('a reset for an unknown or unfinished address gives no code', async () => {
  const unknown = person('unknown');
  await codes.sendResetCode(admin, unknown.send, unknown.email);
  expect(unknown.inbox).toEqual([]);
  const unfinished = person('unfinished');
  await codes.sendSignUpCode(admin, unfinished.send, randomUUID(), unfinished.signUp());
  await codes.sendResetCode(admin, unfinished.send, unfinished.email);
  expect(unfinished.inbox.at(-1)!.text).toMatch(/sign up again/);
});

test('someone under 18 is refused by the database too', async () => {
  const who = person('young');
  const id = randomUUID();
  const young = who.signUp();
  young.details.date_of_birth = `${new Date().getUTCFullYear() - 17}-01-01`;
  await codes.sendSignUpCode(admin, who.send, id, young);
  await expect(codes.finishSignUp(admin, visitor(), who.email, id, who.code())).rejects.toMatchObject({ hint: 'under_18' });
  expect(await profiles(who.email)).toEqual([]);
});

test('codes and sign-ins have a waiting time', async () => {
  const { email } = person('wait');
  expect(await codes.waitForCode(admin, email)).toBe(0);
  expect(await codes.waitForCode(admin, email)).toBeGreaterThan(0);
  const tries = [];
  for (let i = 0; i < 11; i++) tries.push(await codes.waitForSignIn(admin, email));
  expect(tries.slice(0, 10)).toEqual(Array(10).fill(0));
  expect(tries[10]).toBeGreaterThan(0);
  await codes.signedIn(admin, email);
  expect(await codes.waitForSignIn(admin, email)).toBe(0);
});
