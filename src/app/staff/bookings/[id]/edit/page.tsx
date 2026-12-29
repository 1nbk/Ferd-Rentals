import type { Metadata } from 'next';
import Link from 'next/link';
import { saveBooking } from '@/actions/staff';
import { days } from '@/components/car-list';
import { ActionForm } from '@/components/form';
import { Message } from '@/components/message';
import { PlaceFields } from '@/components/place-fields';
import { Panel, Rows } from '@/components/simple-page';
import { carName, Fold, StaffPage } from '@/components/staff';
import { Keep, TripForm } from '@/components/trip-form';
import { loadSettings } from '@/lib/cars';
import { formatMoney } from '@/lib/money';
import { loadHistory, loadStaffBooking, requireStaff, staffQuote } from '@/lib/staff';
import { channelText, tripFields, when } from '@/lib/staff-text';
import { readTrip } from '@/lib/trip';

export const metadata: Metadata = { title: 'Confirm or change a booking' };

export default async function EditBooking({ params, searchParams }: PageProps<'/staff/bookings/[id]/edit'>) {
  const { id } = await params;
  const here = `/staff/bookings/${encodeURIComponent(id)}`;
  await requireStaff(`${here}/edit`);
  const booking = await loadStaffBooking(id);
  const pending = booking.status === 'pending';
  const title = pending ? 'Confirm booking' : 'Change booking';
  const back = { href: here, label: 'Back to the booking' };
  if (!pending && booking.status !== 'confirmed') {
    return <StaffPage title={title} back={back}><Message title="This booking can't be changed any more." /></StaffPage>;
  }
  if (pending && !booking.contact_calls.some((call) => call.customer_reached)) {
    return (
      <StaffPage title={title} back={back}>
        <Message title="Call the customer first."><p>Save a call where you spoke to them. Then you can confirm.</p></Message>
        <Link href={here} className="pill w-full">Back to the booking</Link>
      </StaffPage>
    );
  }

  const read = readTrip(await searchParams);
  const saved = tripFields(booking.pickup_at, booking.return_at);
  const trip = read === 'bad' || (read && JSON.stringify(read.fields) === JSON.stringify(saved)) ? null : read;
  const [settings, { notes }, checked] = await Promise.all([loadSettings(), loadHistory(id), trip && staffQuote(trip.pickup, trip.back, id)]);
  const quote = checked?.quotes?.[0];
  const problem = checked?.problem ?? (quote && !quote.is_free ? 'The car is not free for these times.' : null)
    ?? (read === 'bad' ? 'Please choose the times again.' : null);
  const total = quote?.rental_total_pesewas ?? booking.rental_total_pesewas;
  return (
    <StaffPage title={title} back={back}>
      <Rows rows={[
        ['Customer', booking.customer_name],
        ['Car', carName(booking)],
        ['Pickup', when(trip?.pickup ?? booking.pickup_at)],
        ['Return', when(trip?.back ?? booking.return_at)],
        ['Price', `${formatMoney(booking.daily_price_pesewas)} a day`],
        ...(problem ? [] : [['Total', `${formatMoney(total)} for ${days(quote?.rental_days ?? booking.rental_days)}`]] as [string, string][]),
      ]} />
      {trip && !problem && <Message title="New times. The car is free."><p>It was {when(booking.pickup_at)} to {when(booking.return_at)}, for {formatMoney(booking.rental_total_pesewas)}. Nothing is saved yet.</p></Message>}
      {problem && <Message alert title={problem}><p>Choose other times, or <Link href={`${here}/edit`} className="inline-flex min-h-11 items-center underline underline-offset-4">keep the saved times</Link>.</p></Message>}
      <Fold key={JSON.stringify(trip)} title="Change the times" open={!!problem}>
        <TripForm action={`${here}/edit`} fields={trip?.fields ?? saved} settings={settings} now={new Date().getTime()} exact button="Check these times"
          className="glass flex flex-col gap-2 rounded-[32px] p-2.5" />
      </Fold>
      {!problem && (
        <ActionForm key="save" action={saveBooking} button={pending ? 'Confirm booking' : 'Save changes'} bar={false} main>
          <Keep values={{ booking: id, status: booking.status, ...trip?.fields }} />
          <Panel><PlaceFields values={booking} notes={notes} /></Panel>
          <p className="px-2">We will tell the customer by {channelText[booking.contact_method]}{booking.contact_method === 'whatsapp' && ' and email. The WhatsApp message is for you to send'}.</p>
        </ActionForm>
      )}
    </StaffPage>
  );
}
