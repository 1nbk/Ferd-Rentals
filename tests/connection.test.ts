import pg from 'pg';
import { expect, test } from 'vitest';
import { fillPassword } from '../scripts/lib/db.mjs';

const url = 'postgresql://postgres.example:[YOUR-DATABASE-PASSWORD]@db.example.com:5432/postgres';

test('the database password is percent-encoded and arrives unchanged', () => {
  expect(fillPassword(url, 'a@b:c/d')).toBe('postgresql://postgres.example:a%40b%3Ac%2Fd@db.example.com:5432/postgres');
  for (const password of ['plain', 'a@b:c/d#e?f', '50%25 $& [x] +=', "it's!(*)", 'GH₵é']) {
    const client = new pg.Client({ connectionString: fillPassword(url, password) });
    expect(client).toMatchObject({ password, host: 'db.example.com', port: 5432, user: 'postgres.example' });
  }
});

test('a connection string without the placeholder is refused without showing it', () => {
  expect(() => fillPassword('postgresql://u:hunter2@h:5432/postgres', 'x')).toThrow(/^SUPABASE_DB_URL must contain/);
});
