const LIMITED = /\/auth\/v1\/(verify|token)$/;
type Settings = { address: string | null; secret?: string; trusted: boolean };

/**
 * Supabase limits sign-ins and code checks by internet address, and would otherwise see only
 * the website's own. This passes on the visitor's, which needs the secret key, for those two
 * requests only. Everything else still goes out as the signed-in person.
 */
export function visitorFetch({ address, secret, trusted }: Settings, send: typeof fetch = fetch): typeof fetch {
  const visitor = address?.split(',')[0].trim();
  if (!trusted || !visitor || !secret?.startsWith('sb_secret_')) return send;
  return (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!LIMITED.test(new URL(url).pathname)) return send(input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set('apikey', secret);
    headers.delete('authorization');
    headers.set('sb-forwarded-for', visitor);
    return send(input, { ...init, headers });
  };
}

/** Only Vercel's own servers set this address reliably. Anywhere else a visitor could make one up. */
export const fetchForVisitor = (headers: Headers) => visitorFetch({
  address: headers.get('x-forwarded-for'), secret: process.env.SUPABASE_SECRET_KEY, trusted: process.env.VERCEL === '1' });
