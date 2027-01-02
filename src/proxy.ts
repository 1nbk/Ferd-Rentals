import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { cookieRules } from './lib/supabase/cookies';
import { fetchForVisitor } from './lib/supabase/visitor';

/** Keeps people signed in. Visitors without a sign-in cookie pass straight through. */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  if (!request.cookies.getAll().some(({ name }) => name.startsWith('sb-'))) return response;
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    global: { fetch: fetchForVisitor(request.headers) },
    cookieOptions: cookieRules(request.headers.get('x-forwarded-proto')),
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list, noCache) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
        // Stops a shared cache from handing one person's sign-in to another.
        for (const [name, value] of Object.entries(noCache ?? {})) response.headers.set(name, value);
      },
    },
  });
  await supabase.auth.getClaims();
  return response;
}

export const config = { matcher: ['/((?!_next/|.*\\.[a-z0-9]+$).*)'] };
