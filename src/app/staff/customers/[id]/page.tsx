import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { setBlocked } from '@/actions/staff-cars';
import { ActionForm, Field } from '@/components/form';
import { Message } from '@/components/message';
import { Panel, Rows } from '@/components/simple-page';
import { BookingCard, Fold, Section, smallButton, StaffPage } from '@/components/staff';
import { Keep } from '@/components/trip-form';
import { showPhone } from '@/lib/phone';
import { loadCustomer, requireStaff, searchBookings } from '@/lib/staff';
import { channelText, dayText, readSearch, when, whatsappLink } from '@/lib/staff-text';

export const metadata: Metadata = { title: 'Customer' };

export default async function CustomerPage({ params, searchParams }: PageProps<'/staff/customers/[id]'>) {
  const { id } = await params;
  await requireStaff(`/staff/customers/${encodeURIComponent(id)}`);
  const customer = await loadCustomer(id);
  if (!customer) notFound();
  const { page } = readSearch({ page: (await searchParams).page });
  const { bookings, more } = await searchBookings({ q: '', status: '', date: '', car: '', page }, customer.id);
  const row = (label: string, value: string | null): [string, string][] => (value ? [[label, value]] : []);
  return (
    <StaffPage title={customer.full_name} tab="Customers" back={{ href: '/staff/customers', label: 'Back to customers' }}>
      {customer.is_blocked && <Message title="Blocked from booking"><p>{customer.blocked_reason}</p></Message>}
      <Rows rows={[
        ['Phone', showPhone(customer.phone)], ...row('WhatsApp', customer.whatsapp && showPhone(customer.whatsapp)), ['Email', customer.email],
        ['Send updates by', channelText[customer.contact_method]], ['Date of birth', dayText(customer.date_of_birth)], ['Joined', dayText(customer.created_at)],
      ]} />
      <div className="flex gap-2.5">
        <a href={`tel:${customer.phone}`} className={smallButton}>Call</a>
        {customer.whatsapp && <a href={whatsappLink(customer.whatsapp, `Hello ${customer.full_name}, this is FerdsRental.`)} target="_blank" rel="noreferrer" className={smallButton}>WhatsApp</a>}
      </div>
      {!customer.is_blocked && <Link href={`/staff/bookings/new?customer=${customer.id}`} className="pill w-full">Make a booking for them</Link>}
      <Section title="Bookings" count={page > 1 ? undefined : bookings.length} empty="No bookings yet.">
        {bookings.map((booking) => (
          <BookingCard key={booking.id} booking={booking} status
            line={<>{when(booking.pickup_at)} to {when(booking.return_at)}</>} />
        ))}
      </Section>
      {(more || page > 1) && (
        <nav aria-label="Pages" className="flex gap-3">
          {page > 1 && <Link href={`/staff/customers/${id}?page=${page - 1}`} className={smallButton}>Previous</Link>}
          {more && <Link href={`/staff/customers/${id}?page=${page + 1}`} className={smallButton}>Next</Link>}
        </nav>
      )}
      {customer.is_blocked ? (
        <Fold key="unblock" title="Unblock this customer">
          <ActionForm action={setBlocked} button="Yes, let them book again" bar={false}><Keep values={{ customer: id, block: 'no' }} /></ActionForm>
        </Fold>
      ) : (
        <Fold key="block" title="Block this customer">
          <p className="px-2">They can still sign in and see their bookings, but can&apos;t make new ones. Bookings they already have stay.</p>
          <ActionForm action={setBlocked} button="Block customer" bar={false}>
            <Keep values={{ customer: id, block: 'yes' }} />
            <Panel><Field name="reason" label="Reason" hint="Only staff see this." maxLength={300} required /></Panel>
          </ActionForm>
        </Fold>
      )}
    </StaffPage>
  );
}
