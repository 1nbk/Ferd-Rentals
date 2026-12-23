import type { Metadata } from 'next';
import { forgotPassword } from '@/actions/account';
import { ActionForm, Field } from '@/components/form';
import { Panel, SimplePage } from '@/components/simple-page';
import { Keep } from '@/components/trip-form';
import { safeNext } from '@/lib/forms';

export const metadata: Metadata = { title: 'Forgot your password?' };

export default async function ForgotPassword({ searchParams }: PageProps<'/forgot-password'>) {
  const next = safeNext((await searchParams).next);
  return (
    <SimplePage title="Forgot your password?" back={{ href: `/sign-in?next=${encodeURIComponent(next)}`, label: 'Back to sign in' }} bar>
      <p className="px-2 text-lg">Enter your email address and we&apos;ll send you a code.</p>
      <ActionForm action={forgotPassword} button="Send code">
        <Keep values={{ next }} />
        <Panel><Field name="email" label="Email address" type="email" autoComplete="email" required /></Panel>
      </ActionForm>
    </SimplePage>
  );
}
