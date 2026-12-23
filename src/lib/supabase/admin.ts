import 'server-only';
import { createClient } from '@supabase/supabase-js';

/** Uses the secret key. Only for email codes, tries and messages, never for a customer's own data. */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('The Supabase settings are missing from .env.local');
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) },
  });
}
