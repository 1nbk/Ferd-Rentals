import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { signUp } from '@/actions/account';
import { ActionForm, BirthField, ContactFields, Field } from '@/components/form';
import { Panel, SimplePage, textLink } from '@/components/simple-page';
import { Keep } from '@/components/trip-form';
import { currentProfile } from '@/lib/account';
import { safeNext } from '@/lib/forms';

export const metadata: Metadata = { title: 'Create an account' };

export default async function SignUp({ searchParams }: PageProps<'/sign-up'>) {
  const next = safeNext((await searchParams).next);
  if (await currentProfile()) redirect(next);
  const signIn = `/sign-in?next=${encodeURIComponent(next)}`;
  return (
    <SimplePage title="Create an account" back={{ href: signIn, label: 'Back to sign in' }} bar>
      <p className="px-2">Already have an account? <Link href={signIn} className={textLink}>Sign in</Link></p>
      <ActionForm action={signUp} button="Continue">
        <Keep values={{ next }} />
        <Panel>
          <Field name="full_name" label="Full name" hint="As it appears on your driver's licence." autoComplete="name" minLength={2} maxLength={120} required />
          <BirthField />
        </Panel>
        <Panel>
          <Field name="email" label="Email address" hint="We will send a code to this address." type="email" autoComplete="email" required />
          <ContactFields />
        </Panel>
        <Panel>
          <Field name="password" label="Choose a password" hint="At least 8 characters." type="password" autoComplete="new-password" minLength={8} required />
        </Panel>
      </ActionForm>
    </SimplePage>
  );
}
