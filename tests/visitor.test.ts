// The visitor's address goes to Supabase only for sign-ins and code checks. Nothing here goes online.
import { expect, test } from 'vitest';
import { visitorFetch } from '../src/lib/supabase/visitor.ts';

const secret = 'sb_secret_test';
async function sent(path: string, settings = {}) {
  let headers = new Headers();
  const send = (async (_: unknown, init?: RequestInit) => { headers = new Headers(init?.headers); return new Response(); }) as typeof fetch;
  await visitorFetch({ address: '203.0.113.5, 10.0.0.1', secret, trusted: true, ...settings }, send)(`https://x.supabase.co${path}`,
    { headers: { apikey: 'public', authorization: 'Bearer person' } });
  return [headers.get('apikey'), headers.get('authorization'), headers.get('sb-forwarded-for')];
}

test('sign-ins and code checks are counted for each visitor', async () => {
  for (const path of ['/auth/v1/verify', '/auth/v1/token?grant_type=password']) expect(await sent(path)).toEqual([secret, null, '203.0.113.5']);
});

test('the secret key never goes with any other request', async () => {
  for (const path of ['/rest/v1/bookings', '/rest/v1/rpc/verify', '/auth/v1/user', '/storage/v1/object/token']) expect(await sent(path)).toEqual(['public', 'Bearer person', null]);
});

test('an address we cannot trust is not passed on', async () => {
  for (const settings of [{ trusted: false }, { address: null }, { secret: undefined }, { secret: 'old-key' }]) {
    expect(await sent('/auth/v1/verify', settings)).toEqual(['public', 'Bearer person', null]);
  }
});
