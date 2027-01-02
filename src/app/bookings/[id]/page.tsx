import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cancelBooking } from '@/actions/booking';
import { days } from '@/components/car-list';
import { ActionForm } from '@/components/form';
import { Message } from '@/components/message';
import { CarPhoto, Panel, Progress, Rows, SimplePage } from '@/components/simple-page';
import { Keep } from '@/components/trip-form';
import { requireProfile } from '@/lib/account';
import { businessNumbers, loadBookings, statusText } from '@/lib/bookings';
import { formatMoney } from '@/lib/money';
import { showPhone } from '@/lib/phone';
import { formatWhen } from '@/lib/trip';

export const metadata: Metadata = { title: 'Your booking' };

export default async function BookingPage({ params, searchParams }: PageProps<'/bookings/[id]'>) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  const profile = await requireProfile(`/bookings/${id}`);
  const [[booking], business] = await Promise.all([loadBookings(profile.id, id), businessNumbers()]);
  if (!booking) notFound();
  const { status } = booking;
  const waiting = status === 'pending';
  const coming = waiting || status === 'confirmed';
  const sent = waiting && (await searchParams).sent === '1';
  const placed = booking.pickup_place && ['confirmed', 'active', 'completed'].includes(status);
  const reason = ['declined', 'cancelled'].includes(status) ? booking.closed_reason : null;

  return (
    <SimplePage title={sent ? 'Request sent' : 'Your booking'} back={{ href: '/bookings', label: 'Back to my bookings' }}>
      <Message title={statusText[status]}>
        {waiting && <p>We will call you on <span className="whitespace-nowrap">{showPhone(profile.phone)}</span> to check your details and agree a pickup place. Then we confirm your booking.</p>}
        {status === 'expired' && <p>We didn&apos;t confirm this in time, so we no longer hold the car. Please send a new request.</p>}
        {reason && <p>{reason === 'Cancelled by customer' ? 'You cancelled this booking.' : reason}</p>}
      </Message>
      {coming && <Progress done={waiting ? 1 : 3} />}
      <CarPhoto photo={booking.photo} />
      <Rows rows={[
        ['Reference', booking.reference],
        ['Car', booking.cars ? `${booking.cars.make} ${booking.cars.model}` : 'Car'],
        ['Pickup', formatWhen(booking.pickup_at)],
        ['Return', formatWhen(booking.return_at)],
        ...(placed ? [['Pickup place', booking.pickup_place], ['Return place', booking.return_place ?? booking.pickup_place]] as [string, string][] : []),
        ...(placed && booking.pickup_landmark ? [['Landmark', booking.pickup_landmark]] as [string, string][] : []),
        [coming ? 'Pay at pickup' : 'Rental total', `${formatMoney(booking.rental_total_pesewas)} for ${days(booking.rental_days)}`],
      ]} />
      {placed && booking.pickup_map_url && <a href={booking.pickup_map_url} target="_blank" rel="noreferrer" className="pill w-full">Open the map</a>}
      {coming && (
        <Panel>
          <h2 className="text-[23px] font-semibold tracking-[-0.02em]">What to bring</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>Your ID</li>
            <li>Your driver&apos;s licence, valid until the return date</li>
            <li>Your payment: cash, mobile money, bank transfer or card</li>
          </ul>
        </Panel>
      )}
      {(business.phone || business.whatsapp) && (
        <div className="flex flex-wrap gap-3">
          {business.phone && <a href={`tel:${business.phone}`} className="pill flex-1">Call us</a>}
          {business.whatsapp && (
            <a href={`https://wa.me/${business.whatsapp.slice(1)}?text=${encodeURIComponent(`Hello, my booking reference is ${booking.reference}.`)}`}
              target="_blank" rel="noreferrer" className="pill flex-1">WhatsApp us</a>
          )}
        </div>
      )}
      {coming && booking.pickup_at > new Date().toISOString() && (
        <details>
          <summary className="glass flex min-h-12 cursor-pointer items-center justify-between rounded-3xl px-5 font-semibold">
            Cancel this booking<span aria-hidden="true">+</span>
          </summary>
          <div className="mt-3 space-y-3">
            <p className="px-2">Other people will be able to book the car. You can&apos;t undo this.</p>
            <ActionForm action={cancelBooking} button="Yes, cancel it" bar={false}><Keep values={{ booking: booking.id }} /></ActionForm>
          </div>
        </details>
      )}
      <div className="bottom-bar glass-float pl-2.5">
        <Link href={sent || coming ? '/bookings' : '/cars'} className="pill w-full">{coming ? 'My bookings' : 'Find a car'}</Link>
      </div>
    </SimplePage>
  );
}
