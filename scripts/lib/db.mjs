import pg from 'pg';
import { needEnv } from './env.mjs';

const PLACEHOLDER = '[YOUR-DATABASE-PASSWORD]';

// Puts the password into the copied connection string, percent-encoded so that
// characters such as @ : / # can't break it. The result must never be printed.
export function fillPassword(connectionString, password) {
  if (connectionString.split(PLACEHOLDER).length !== 2) {
    throw new Error(`SUPABASE_DB_URL must contain ${PLACEHOLDER} exactly once`);
  }
  return connectionString.replace(PLACEHOLDER, () => encodeURIComponent(password));
}

export async function connect() {
  const client = new pg.Client({
    connectionString: fillPassword(needEnv('SUPABASE_DB_URL'), needEnv('SUPABASE_DB_PASSWORD')),
    // Encrypted. Supabase signs this certificate itself, so Node can't verify the issuer.
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 15000,
    query_timeout: 45000,
  });
  await client.connect();
  return client;
}
