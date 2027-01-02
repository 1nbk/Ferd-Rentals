import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { SimplePage } from '@/components/simple-page';
import { requireProfile } from '@/lib/account';
import { isCurrent, loadBookings, statusText, type Booking } from '@/lib/bookings';
import { formatWhen } from '@/lib/trip';

export const metadata: Metadata = { title: 'My bookings' };

function List({ title, bookings }: { title: string; bookings: Booking[] }) {
  if (bookings.length === 0) return null;
  return (
    <section aria-label={title}>
      <h2 className="px-2 pb-3 pt-2 text-[23px] font-semibold tracking-[-0.02em]">{title}</h2>
      <ul className="space-y-3">
        {bookings.map((booking) => (
          <li key={booking.id}>
            <Link href={`/bookings/${booking.id}`} prefetch={false} className="glass flex items-center gap-4 rounded-[28px] p-3.5">
              {booking.photo && <Image src={booking.photo.src} alt="" width={112} height={84} sizes="112px" className="h-21 w-24 flex-none rounded-2xl object-cover object-[50%_62%] sm:w-28" />}
              <span className="min-w-0 flex-1 px-1">
              <span className="block text-xl font-semibold leading-tight">{booking.cars ? `${booking.cars.make} ${booking.cars.model}` : 'Car'}</span>
              <span className="block text-soft">{formatWhen(booking.pickup_at)} to {formatWhen(booking.return_at)}</span>
              <span className="mt-1.5 flex flex-wrap justify-between gap-x-4"><strong>{statusText[booking.status]}</strong><span className="text-soft">{booking.reference}</span></span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default async function Bookings() {
  const profile = await requireProfile('/bookings');
  const bookings = await loadBookings(profile.id);
  return (
    <SimplePage title="My bookings" back={{ href: '/', label: 'Back to home' }}>
      {bookings.length === 0 && <p className="px-2 text-lg">You have no bookings yet.</p>}
      <List title="Current" bookings={bookings.filter(isCurrent).reverse()} />
      <List title="Past" bookings={bookings.filter((booking) => !isCurrent(booking))} />
      <div className="bottom-bar glass-float pl-2.5"><Link href="/cars" className="pill w-full">Find a car</Link></div>
    </SimplePage>
  );
}
