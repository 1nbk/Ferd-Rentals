import type { Metadata } from 'next';
import Link from 'next/link';
import { createBooking } from '@/actions/staff';
import { days } from '@/components/car-list';
import { ActionForm, ContactFields, Field } from '@/components/form';
import { Message } from '@/components/message';
import { PlaceFields } from '@/components/place-fields';
import { Panel, Rows } from '@/components/simple-page';
import { Section, StaffPage } from '@/components/staff';
import { Keep, TripForm } from '@/components/trip-form';
import { loadSettings } from '@/lib/cars';
import { formatMoney } from '@/lib/money';
import { showPhone } from '@/lib/phone';
import { loadCustomer, requireStaff, staffQuote, type Quote } from '@/lib/staff';
import { when } from '@/lib/staff-text';
import { readTrip, suggestTrip } from '@/lib/trip';

export const metadata: Metadata = { title: 'New booking' };

const name = (quote: Quote) => `${quote.make} ${quote.model}${quote.number_plate ? ` (${quote.number_plate})` : ''}`;
const textLink = 'inline-flex min-h-11 items-center underline underline-offset-4';

export default async function NewBooking({ searchParams }: PageProps<'/staff/bookings/new'>) {
  const params = await searchParams;
  const read = readTrip(params);
  const trip = read === 'bad' ? null : read;
  const query = new URLSearchParams({ ...trip?.fields, ...(typeof params.customer === 'string' && { customer: params.customer }) });
  const me = await requireStaff(`/staff/bookings/new?${query}`);
  const customer = typeof params.customer === 'string' ? await loadCustomer(params.customer) : null;
  if (!customer) query.delete('customer');
  const here = `/staff/bookings/new?${query}`;
  const [settings, result] = await Promise.all([loadSettings(), trip && staffQuote(trip.pickup, trip.back)]);
  const free = result?.quotes?.filter((quote) => quote.is_free) ?? [];
  const car = free.find((quote) => quote.car_id === params.car);
  // Only a superadmin may book for themselves. The database refuses it for admins.
  const self = !customer && params.for === 'me' && me.role === 'superadmin';

  if (trip && car) {
    const form = `${here}&car=${car.car_id}`;
    return (
      <StaffPage title="New booking" back={{ href: here, label: 'Back to the free cars' }}>
        <Rows rows={[['Car', name(car)], ['Pickup', when(trip.pickup)], ['Return', when(trip.back)],
          ['Price', `${formatMoney(car.daily_price_pesewas)} a day`], ['Total', `${formatMoney(car.rental_total_pesewas)} for ${days(car.rental_days)}`]]} />
        {self ? <Message title="This booking is for you."><Link href={form} className={textLink}>It&apos;s for a customer</Link></Message>
          : me.role === 'superadmin' && !customer && <Link href={`${form}&for=me`} className={`${textLink} px-2`}>This booking is for me</Link>}
        {customer && <Message title={`For ${customer.full_name}`}><p>{showPhone(customer.phone)}. They will see it in My bookings.</p></Message>}
        <ActionForm key={String(self)} action={createBooking} button="Make booking" bar={false} main>
          <Keep values={{ ...trip.fields, car: car.car_id, customer: customer?.id ?? '', for: self ? 'me' : '' }} />
          {!self && !customer && (
            <Panel>
              <Field name="name" label="Customer's full name" autoComplete="off" minLength={2} maxLength={120} required />
              <ContactFields staff />
              <Field name="email" label="Email address" hint="Needed for email and WhatsApp updates. Optional for SMS." type="email" autoComplete="off" />
            </Panel>
          )}
          <Panel><PlaceFields /></Panel>
          <p className="px-2">The booking starts as Confirmed, and we send a confirmation.</p>
        </ActionForm>
      </StaffPage>
    );
  }
  return (
    <StaffPage title="New booking" tab="New booking">
      {customer && <Message title={`For ${customer.full_name}`}><p>{customer.is_blocked ? 'This customer is blocked from booking.' : showPhone(customer.phone)}</p></Message>}
      <TripForm keep={{ customer: customer?.id ?? '' }} action="/staff/bookings/new" fields={trip?.fields ?? suggestTrip({ ...settings, noticeMinutes: 0 }, new Date().getTime())} settings={settings}
        now={new Date().getTime()} button="Show free cars" className="glass flex flex-col gap-2 rounded-[32px] p-2.5" />
      {(result?.problem || read === 'bad') && <Message alert title={result?.problem ?? 'Please choose the pickup and return again.'} />}
      {params.car && result?.quotes && <Message alert title="That car is no longer free for these times." />}
      {result?.quotes && trip && (
        <Section title="Free cars" count={free.length} empty="No cars are free for these times.">
          {free.map((quote) => (
            <Link key={quote.car_id} href={`${here}&car=${quote.car_id}`} prefetch={false} className="glass flex min-h-16 items-center justify-between gap-4 rounded-[28px] px-5 py-3">
              <span className="text-lg font-semibold">{name(quote)}<span className="block text-[15px] font-normal text-soft">{formatMoney(quote.daily_price_pesewas)} a day</span></span>
              <span className="flex-none text-right font-semibold">{formatMoney(quote.rental_total_pesewas)}<span className="block text-[15px] font-normal text-soft">{days(quote.rental_days)}</span></span>
            </Link>
          ))}
        </Section>
      )}
    </StaffPage>
  );
}
