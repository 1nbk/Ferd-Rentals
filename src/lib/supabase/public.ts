import 'server-only';
import { createClient } from '@supabase/supabase-js';

/** Reads what any visitor may see. It has no user and no secret key. */
export function createPublicClient(keepSeconds = 0) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('The Supabase settings are missing from .env.local');
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => fetch(input, keepSeconds
        ? { ...init, next: { revalidate: keepSeconds } } : { ...init, cache: 'no-store' }),
    },
  });
}
