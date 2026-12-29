import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { resetPassword } from '@/actions/account';
import { CodeField, NewCode, TestModeNote } from '@/components/code-fields';
import { ActionForm, Field } from '@/components/form';
import { Panel, SimplePage } from '@/components/simple-page';
import { waitingCode } from '@/lib/code-cookie';

export const metadata: Metadata = { title: 'Choose a new password' };

export default async function ResetPassword() {
  const waiting = await waitingCode('recovery');
  if (!waiting) redirect('/forgot-password');
  return (
    <SimplePage title="Choose a new password" back={{ href: '/forgot-password', label: 'Back' }} bar>
      <p className="px-2 text-lg">If <strong className="break-words">{waiting.email}</strong> has an account, we sent a code to it.</p>
      <TestModeNote />
      <ActionForm action={resetPassword} button="Save password">
        <Panel>
          <CodeField />
          <Field name="password" label="New password" hint="At least 8 characters." type="password" autoComplete="new-password" minLength={8} required />
        </Panel>
      </ActionForm>
      <NewCode purpose="recovery" />
    </SimplePage>
  );
}
