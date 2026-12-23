// Checks every connection value without showing any of them.
import { createClient } from '@supabase/supabase-js';
import { adminClient } from './lib/admin-client.mjs';
import { connect } from './lib/db.mjs';
import { needEnv } from './lib/env.mjs';

async function check(name, run) {
  try {
    console.log(`OK    ${name}${(await run()) ?? ''}`);
  } catch (error) {
    process.exitCode = 1;
    console.log(`FAIL  ${name}: ${error.message}`);
  }
}

await Promise.all([
  check('Database', async () => {
    const db = await connect();
    try {
      const { rows } = await db.query(`select current_setting('server_version') as version,
        (select count(*)::int from pg_tables where schemaname = 'public') as tables,
        (select count(*)::int from auth.users) as users`);
      return ` (Postgres ${rows[0].version}, ${rows[0].tables} tables, ${rows[0].users} users)`;
    } finally {
      await db.end();
    }
  }),
  check('Publishable key', async () => {
    const key = needEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
    if (!key.startsWith('sb_publishable_')) throw new Error('this is not a publishable key');
    const url = needEnv('NEXT_PUBLIC_SUPABASE_URL');
    const response = await fetch(new URL('/auth/v1/settings', url), { headers: { apikey: key } });
    if (!response.ok) throw new Error(`Supabase answered ${response.status}`);
    const settings = await response.json();
    createClient(url, key);
    return ` (email sign-up ${settings.external?.email ? 'on' : 'OFF'}, email confirmation ${settings.mailer_autoconfirm ? 'OFF' : 'on'})`;
  }),
  check('Secret key', async () => {
    const { error } = await adminClient().auth.admin.listUsers({ perPage: 1 });
    if (error) throw error;
  }),
]);
