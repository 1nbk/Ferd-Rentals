import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies, headers } from 'next/headers';
import { cookieRules } from './cookies';
import { fetchForVisitor } from './visitor';

/** Acts as the signed-in person, so the database rules decide what they can see and do. */
export async function createUserClient() {
  const [jar, sent] = [await cookies(), await headers()];
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    global: { fetch: fetchForVisitor(sent) },
    cookieOptions: cookieRules(sent.get('x-forwarded-proto')),
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => {
        // Pages can't set cookies while they render. src/proxy.ts keeps the sign-in fresh.
        try { for (const { name, value, options } of list) jar.set(name, value, options); } catch {}
      },
    },
  });
}
