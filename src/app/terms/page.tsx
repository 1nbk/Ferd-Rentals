import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Message } from '@/components/message';
import { Panel, SimplePage } from '@/components/simple-page';
import { currentTerms } from '@/lib/bookings';

export const metadata: Metadata = { title: 'Terms and conditions' };

export default async function TermsPage() {
  await connection();
  const terms = await currentTerms();
  return (
    <SimplePage title="Terms and conditions" back={{ href: '/', label: 'Back to home' }}>
      {terms.is_placeholder && <Message title="Placeholder only">The real terms will be added before the website opens.</Message>}
      <Panel><p className="whitespace-pre-line">{terms.body}</p></Panel>
      <p className="px-2 text-soft">Version {terms.version}</p>
    </SimplePage>
  );
}
