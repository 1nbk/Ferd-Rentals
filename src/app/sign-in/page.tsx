import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { signIn } from '@/actions/account';
import { ActionForm, Field } from '@/components/form';
import { Panel, SimplePage, textLink } from '@/components/simple-page';
import { Keep } from '@/components/trip-form';
import { currentProfile } from '@/lib/account';
import { safeNext } from '@/lib/forms';

export const metadata: Metadata = { title: 'Sign in' };

export default async function SignIn({ searchParams }: PageProps<'/sign-in'>) {
  const next = safeNext((await searchParams).next);
  if (await currentProfile()) redirect(next);
  const query = `?next=${encodeURIComponent(next)}`;
  return (
    <SimplePage title="Sign in" back={{ href: '/', label: 'Back to home' }} bar>
      {next.startsWith('/book?') && <p className="px-2 text-lg">Sign in or create an account to book. We&apos;ll keep your car and dates.</p>}
      <Link href={`/sign-up${query}`} className="glass flex min-h-14 items-center justify-between rounded-[28px] px-5 text-lg font-semibold">
        New here? Create an account<span aria-hidden="true">&rarr;</span>
      </Link>
      <ActionForm action={signIn} button="Sign in">
        <Keep values={{ next }} />
        <Panel>
          <Field name="email" label="Email address" type="email" autoComplete="email" required />
          <Field name="password" label="Password" type="password" autoComplete="current-password" required />
          <Link href={`/forgot-password${query}`} className={textLink}>Forgot your password?</Link>
        </Panel>
      </ActionForm>
    </SimplePage>
  );
}
