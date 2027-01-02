// The command that makes an admin, with throwaway accounts online. Everything is removed at the end.
import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { adminClient } from '../scripts/lib/admin-client.mjs';
import { connect } from '../scripts/lib/db.mjs';
import { createAdmin } from '../scripts/lib/new-admin.mjs';

const runId = randomUUID().slice(0, 8);
const person = (name: string, dateOfBirth = '1990-01-01') => ({ email: `ferds-test-${runId}-${name}@example.com`, password: randomUUID(), fullName: `Test ${name}`, dateOfBirth, phone: '+233200000000' });
let db: Client;
beforeAll(async () => { db = await connect(); });
afterAll(async () => {
  await db.query('delete from auth.users where email like $1', [`ferds-test-${runId}-%@example.com`]);
  await db.end();
});

test('makes an admin, and never touches an account that exists', async () => {
  const one = person('admin');
  const id = await createAdmin(adminClient(), db, one);
  const role = async () => (await db.query('select role, full_name from public.profiles where id = $1', [id])).rows;
  expect(await role()).toEqual([{ role: 'admin', full_name: 'Test admin' }]);
  await expect(createAdmin(adminClient(), db, { ...one, fullName: 'Someone else' })).rejects.toThrow(/already has an account/);
  expect(await role()).toEqual([{ role: 'admin', full_name: 'Test admin' }]);
});

test('leaves nothing behind when a detail is refused', async () => {
  const young = person('young', `${new Date().getUTCFullYear() - 10}-01-01`);
  await expect(createAdmin(adminClient(), db, young)).rejects.toMatchObject({ hint: 'under_18' });
  expect((await db.query('select 1 from auth.users where email = $1', [young.email])).rowCount).toBe(0);
});
