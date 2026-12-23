// Uses the secret key. Only for scripts and tests on this computer.
import { createClient } from '@supabase/supabase-js';
import { needEnv } from './env.mjs';

export const adminClient = () =>
  createClient(needEnv('NEXT_PUBLIC_SUPABASE_URL'), needEnv('SUPABASE_SECRET_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
