// Uses real test accounts over the internet, exactly as an attacker or two
// simultaneous customers would. Everything it creates is removed at the end.
import { randomBytes, randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Client } from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { adminClient } from '../scripts/lib/admin-client.mjs';
import { connect } from '../scripts/lib/db.mjs';
import { needEnv } from '../scripts/lib/env.mjs';
import { at } from './helpers.ts';

const runId = randomUUID().slice(0, 8);
const password = randomBytes(24).toString('base64url');
const userIds: string[] = [];
let db: Client;
let carId: string;
let termsId: string;
let ama: SupabaseClient;
let kofi: SupabaseClient;
let staff: SupabaseClient;

const visitor = () => createClient(needEnv('NEXT_PUBLIC_SUPABASE_URL'), needEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'),
  { auth: { persistSession: false, autoRefreshToken: false } });
const emailFor = (name: string) => `ferds-test-${runId}-${name}@example.com`;

async function account(name: string, verified = true) {
  const { data, error } = await adminClient().auth.admin.createUser({
    email: emailFor(name), password, email_confirm: verified,
    user_metadata: { full_name: `Test ${name}`, date_of_birth: '1990-01-01', phone: '+233200000000' },
  });
  if (error) throw error;
  userIds.push(data.user.id);
}

async function signIn(name: string) {
  await account(name);
  const client = visitor();
  const { error } = await client.auth.signInWithPassword({ email: emailFor(name), password });
  if (error) throw error;
  const profile = await client.rpc('complete_sign_up');
  if (profile.error) throw profile.error;
  return client;
}

const request = (client: SupabaseClient, pickup: string, back: string) => client.rpc('request_booking', {
  p_car: carId, p_pickup: pickup, p_return: back, p_terms_version: termsId, p_accept_terms: true, p_has_valid_licence: true,
});

beforeAll(async () => {
  db = await connect();
  const car = await db.query(`insert into public.cars (make, model, daily_price_pesewas, is_hidden, has_sample_details)
    values ('TEST', $1, 10000, false, true) returning id`, [`TEST ${runId}`]);
  carId = car.rows[0].id;
  await db.query('insert into public.car_private (car_id, number_plate) values ($1, $2)', [carId, `TEST-${runId}`]);
  termsId = (await db.query('select id from public.terms_versions order by version desc limit 1')).rows[0].id;
  [ama, kofi, staff] = await Promise.all([signIn('ama'), signIn('kofi'), signIn('staff')]);
  const { data } = await staff.auth.getUser();
  await db.query(`update public.profiles set role = 'admin' where id = $1`, [data.user!.id]);
});

afterAll(async () => {
  if (!db) return;
  try {
    await db.query('begin');
    // Only rows made by this run's own test accounts and test car.
    const bookings = (await db.query('select id from public.bookings where car_id = $1', [carId])).rows.map((r) => r.id);
    // Lets only this transaction past the read-only rules, without locking the tables.
    await db.query("set local session_replication_role = 'replica'");
    await db.query(`delete from public.activity_log where actor_id = any($1::uuid[]) or entity_id = any($2::text[])
      or details ->> 'booking_id' = any($2::text[])`, [userIds, [...userIds, ...bookings, carId]]);
    await db.query('delete from public.refunds where booking_id = any($1::uuid[])', [bookings]);
    await db.query("set local session_replication_role = 'origin'");
    await db.query('delete from public.payments where booking_id = any($1::uuid[])', [bookings]);
    await db.query('delete from public.reservations where car_id = $1', [carId]);
    await db.query('delete from public.contact_calls where booking_id = any($1::uuid[])', [bookings]);
    await db.query('delete from public.rental_records where booking_id = any($1::uuid[])', [bookings]);
    await db.query('delete from public.bookings where car_id = $1', [carId]);
    await db.query('delete from public.cars where id = $1', [carId]);
    await db.query('delete from auth.users where id = any($1::uuid[]) and email like $2', [userIds, `ferds-test-${runId}-%`]);
    await db.query('commit');
    const left = await db.query(`select
      (select count(*) from auth.users where email like 'ferds-test-' || $3 || '-%')::int as users,
      (select count(*) from public.cars where id = $4)::int as cars,
      (select count(*) from public.activity_log where actor_id = any($1::uuid[])
        or details ->> 'booking_id' = any($2::text[]))::int as log,
      (select count(*) from pg_trigger where tgname in ('activity_log_read_only', 'refunds_read_only')
        and tgenabled = 'O')::int as guards`, [userIds, bookings, runId, carId]);
    expect(left.rows[0]).toEqual({ users: 0, cars: 0, log: 0, guards: 2 });
  } finally {
    await db.end();
  }
});

test('two people booking at the same moment: exactly one succeeds, every time', async () => {
  for (let round = 0; round < 5; round++) {
    const [pickup, back] = [at(10 + round * 5), at(12 + round * 5)];
    const results = await Promise.all([request(ama, pickup, back), request(kofi, pickup, back)]);
    const won = results.filter((r) => !r.error);
    const lost = results.filter((r) => r.error);
    expect(won, JSON.stringify(results.map((r) => r.error))).toHaveLength(1);
    expect(lost[0].error).toMatchObject({ hint: 'just_booked', message: 'This car was just booked' });
    const held = await db.query(`select count(*)::int as n from public.reservations
      where car_id = $1 and released_at is null and during && tstzrange($2, $3)`, [carId, pickup, back]);
    expect(held.rows[0].n).toBe(1);
    const winner = results[0].error ? kofi : ama;
    const cancelled = await winner.rpc('cancel_booking', { p_booking: won[0].data.id });
    expect(cancelled.error).toBeNull();
  }
});

test('two refunds at the same moment can never exceed what was paid', async () => {
  const staffId = (await staff.auth.getUser()).data.user!.id;
  const booked = await staff.rpc('create_staff_booking', { p_car: carId, p_pickup: at(80), p_return: at(82),
    p_pickup_place: 'Test place', p_name: 'Walk-in', p_phone: '+233200000001', p_contact_method: 'sms' });
  expect(booked.error).toBeNull();
  const p_booking = booked.data.id;
  for (const [step, args] of [
    ['record_licence_check', { p_licence_expires_on: '2099-01-01', p_id_checked: true, p_licence_checked: true, p_is_adult: true }],
    ['record_documents_signed', { p_customer_accepted_terms: true }],
    ['record_payment', { p_amount_pesewas: 20000, p_method: 'cash' }],
  ] as const) expect((await staff.rpc(step, { p_booking, ...args })).error).toBeNull();
  expect((await staff.rpc('record_refund', { p_booking, p_kind: 'goodwill', p_amount_pesewas: 1, p_method: 'cash',
    p_refunded_on: at(0).slice(0, 10), p_reason: 'Test' })).error?.hint).toBe('not_allowed');

  // Straight into the table on two connections, so only the database rule can stop it.
  const other = await connect();
  try {
    const refund = (on: Client) => on.query(`insert into public.refunds
      (booking_id, kind, amount_pesewas, method, refunded_on, reason, recorded_by)
      values ($1, 'goodwill', 15000, 'cash', current_date, 'Test', $2)`, [p_booking, staffId]);
    // The first is still unsaved when the second arrives.
    await db.query('begin');
    await refund(db);
    const second = refund(other).then(() => null, (error) => error);
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await db.query('commit');
    expect((await second)?.hint).toBe('too_much');
  } finally {
    await other.end();
  }
});

test("a customer can't read or change another customer's booking", async () => {
  const { data: booking, error } = await request(ama, at(60), at(62));
  expect(error).toBeNull();
  expect((await ama.from('bookings').select('id').eq('id', booking.id)).data).toHaveLength(1);
  expect((await kofi.from('bookings').select('id').eq('id', booking.id)).data).toEqual([]);
  expect((await kofi.rpc('cancel_booking', { p_booking: booking.id })).error?.hint).toBe('not_found');
  expect((await kofi.rpc('confirm_booking', { p_booking: booking.id, p_pickup_place: 'x' })).error?.hint).toBe('not_allowed');
  for (const client of [ama, kofi, staff]) {
    expect((await client.from('bookings').update({ status: 'confirmed' }).eq('id', booking.id)).error?.code).toBe('42501');
    expect((await client.from('bookings').delete().eq('id', booking.id)).error?.code).toBe('42501');
  }
  expect((await visitor().from('bookings').select('id')).error?.code).toBe('42501');
  const { data: profiles } = await kofi.from('profiles').select('full_name');
  expect(profiles).toEqual([{ full_name: 'Test kofi' }]);
});

test("customers and admins can't raise their own access", async () => {
  for (const client of [ama, staff]) {
    const id = (await client.auth.getUser()).data.user!.id;
    expect((await client.from('profiles').update({ role: 'superadmin' }).eq('id', id)).error?.code).toBe('42501');
    expect((await client.rpc('set_user_role', { p_user: id, p_role: 'superadmin' })).error?.hint).toBe('not_allowed');
    expect((await client.from('cars').update({ daily_price_pesewas: 1 }).eq('id', carId)).error?.code).toBe('42501');
    expect((await client.rpc('set_car_price', { p_car: carId, p_daily_price_pesewas: 1 })).error?.hint).toBe('not_allowed');
    expect((await client.from('business_settings').update({ min_notice_minutes: 0 }).eq('id', true).select('id')).data).toEqual([]);
  }
});

test('customers get nothing from the staff area, even by calling the database directly', async () => {
  const times = { p_pickup: at(90), p_return: at(92) };
  expect((await ama.rpc('staff_quote', times)).error?.hint).toBe('not_allowed');
  expect((await visitor().rpc('staff_quote', times)).error?.code).toBe('42501');
  expect((await staff.rpc('staff_quote', times)).data.some((row: { car_id: string }) => row.car_id === carId)).toBe(true);
  for (const table of ['messages', 'contact_calls', 'rental_records']) expect((await ama.from(table).select('*')).data, table).toEqual([]);
  expect((await ama.rpc('mark_whatsapp_sent', { p_message: randomUUID() })).error?.hint).toBe('not_allowed');
});

test('number plates and private files are staff only', async () => {
  expect((await ama.from('car_private').select('number_plate').eq('car_id', carId)).data).toEqual([]);
  expect((await visitor().from('car_private').select('number_plate')).error).not.toBeNull();
  expect((await staff.from('car_private').select('number_plate').eq('car_id', carId)).data).toHaveLength(1);
  const file = new Blob([new Uint8Array([1])], { type: 'image/webp' });
  for (const bucket of ['car-photos', 'rental-documents', 'condition-photos']) {
    expect((await ama.storage.from(bucket).upload(`test-${runId}.webp`, file)).error).not.toBeNull();
  }
});

test('an unverified account cannot sign in', async () => {
  await account('unverified', false);
  const { data, error } = await visitor().auth.signInWithPassword({ email: emailFor('unverified'), password });
  expect(error?.code).toBe('email_not_confirmed');
  expect(data.session).toBeNull();
});
