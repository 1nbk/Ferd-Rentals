import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { checkSignUpCode } from '@/actions/account';
import { CodeField, NewCode, TestModeNote } from '@/components/code-fields';
import { ActionForm } from '@/components/form';
import { Panel, SimplePage, textLink } from '@/components/simple-page';
import { waitingCode } from '@/lib/code-cookie';

export const metadata: Metadata = { title: 'Enter your code' };

export default async function SignUpCode() {
  const waiting = await waitingCode('signup');
  if (!waiting) redirect('/sign-up');
  return (
    <SimplePage title="Enter your code" back={{ href: '/sign-up', label: 'Back to sign up' }} bar>
      <p className="px-2 text-lg">Enter the code for <strong className="break-words">{waiting.email}</strong> to finish. We send it by email.</p>
      <TestModeNote />
      <ActionForm action={checkSignUpCode} button="Continue"><Panel><CodeField /></Panel></ActionForm>
      <NewCode purpose="signup" />
      <p className="px-2">Wrong address? <Link href="/sign-up" className={textLink}>Start again</Link></p>
    </SimplePage>
  );
}
