import type { Metadata } from 'next';
import Link from 'next/link';
import { saveContact, signOut } from '@/actions/account';
import { ActionForm, ContactFields } from '@/components/form';
import { Panel, Rows, SimplePage, textLink } from '@/components/simple-page';
import { Keep } from '@/components/trip-form';
import { requireProfile } from '@/lib/account';
import { safeNext } from '@/lib/forms';

export const metadata: Metadata = { title: 'Your account' };

export default async function Account({ searchParams }: PageProps<'/account'>) {
  const { next: asked } = await searchParams;
  const next = asked ? safeNext(asked) : '';
  const profile = await requireProfile(`/account${next && `?next=${encodeURIComponent(next)}`}`);
  return (
    <SimplePage title="Your account" back={next ? { href: next, label: 'Back' } : { href: '/', label: 'Back to home' }} bar>
      <Rows rows={[['Name', profile.full_name], ['Email', profile.email]]} />
      <ActionForm action={saveContact} button="Save changes">
        <Keep values={{ next }} />
        <Panel><ContactFields phone={profile.phone} whatsapp={profile.whatsapp} method={profile.contact_method} /></Panel>
      </ActionForm>
      <div className="flex flex-wrap items-center justify-between gap-x-6 px-2">
        {profile.role !== 'customer' && <Link href="/staff" className={textLink}>Staff area</Link>}
        <Link href="/bookings" className={textLink}>My bookings</Link>
        <form action={signOut}><button type="submit" className={`${textLink} cursor-pointer`}>Sign out</button></form>
      </div>
    </SimplePage>
  );
}
