// What the code pages say when Supabase can't check a code. Nothing here goes online.
import type { SupabaseClient } from '@supabase/supabase-js';
import { expect, test } from 'vitest';
import { finishReset, finishSignUp } from '../src/lib/codes.ts';

const answers: Record<string, unknown> = { account_state: [], take_attempt: 0, code_expired: false };
const admin = { rpc: async (name: string) => ({ data: answers[name], error: null }) } as unknown as SupabaseClient;
const client = (status: number) => ({ auth: { verifyOtp: async () => ({ data: { user: null }, error: { status, message: 'Test' } }) } }) as unknown as SupabaseClient;
const checks = [
  (status: number) => finishSignUp(admin, client(status), 'a@example.com', 'id', '123456'),
  (status: number) => finishReset(admin, client(status), 'a@example.com', '123456', 'new password'),
];

test('a right code is never called wrong because Supabase is busy or down', async () => {
  for (const check of checks) {
    expect(await check(403)).toBe('wrong');
    expect(await check(429)).toBe('busy');
    await expect(check(503)).rejects.toMatchObject({ status: 503 });
    await expect(check(0)).rejects.toMatchObject({ status: 0 });
  }
});
