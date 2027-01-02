import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requestBooking } from '@/actions/booking';
import { days } from '@/components/car-list';
import { ActionForm, Tick } from '@/components/form';
import { Message } from '@/components/message';
import { CarPhoto, Panel, Rows, SimplePage, textLink } from '@/components/simple-page';
import { Keep } from '@/components/trip-form';
import { requireProfile } from '@/lib/account';
import { currentTerms } from '@/lib/bookings';
import { browseCars, loadSettings } from '@/lib/cars';
import { formatMoney } from '@/lib/money';
import { showPhone } from '@/lib/phone';
import { formatWhen, readTrip, tripQuery } from '@/lib/trip';

export const metadata: Metadata = { title: 'Review your booking' };

const contact = { email: 'email', sms: 'SMS', whatsapp: 'WhatsApp' };

export default async function Book({ searchParams }: PageProps<'/book'>) {
  const params = await searchParams;
  const trip = readTrip(params);
  const id = params.car;
  if (!trip || trip === 'bad' || typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) redirect('/cars');
  const here = `/book${tripQuery(trip)}&car=${id}`;
  const back = { href: `/cars/${id}${tripQuery(trip)}`, label: 'Back to the car' };
  const profile = await requireProfile(here);

  if (profile.is_blocked || profile.role !== 'customer') {
    return (
      <SimplePage title="Review your booking" back={back}>
        <Message title={profile.is_blocked ? "You can't make new bookings." : 'Staff make bookings in the admin area.'}>
          {!profile.is_blocked && <Link href={`/staff/bookings/new${tripQuery(trip)}`} className={textLink}>Make this booking in the staff area</Link>}
          {profile.is_blocked && <p>Please contact us. You can still see <Link href="/bookings" className={textLink}>your bookings</Link>.</p>}
        </Message>
      </SimplePage>
    );
  }

  const [settings, terms] = await Promise.all([loadSettings(), currentTerms()]);
  const all = await browseCars(settings, trip);
  if (!all.cars) {
    return (
      <SimplePage title="Review your booking" back={back}>
        <Message alert title={all.problem} />
        {all.datesProblem && <Link href={back.href} className="pill w-full">Change dates</Link>}
      </SimplePage>
    );
  }
  // Identical cars share one row, so ask for this exact car if it isn't the one listed.
  const car = all.cars.find((one) => one.car_id === id) ?? (await browseCars(settings, trip, id)).cars?.[0];
  if (!car?.available || car.rental_total_pesewas === null || car.rental_days === null) {
    const others = all.cars.filter((one) => one.available > 0 && one.car_id !== id);
    return (
      <SimplePage title="This car was just booked" back={back}>
        <p role="alert" className="px-2 text-lg">It is no longer free from {formatWhen(trip.pickup)} to {formatWhen(trip.back)}.</p>
        {others.length > 0 ? (
          <>
            <h2 className="px-2 pt-2 text-[23px] font-semibold tracking-[-0.02em]">Free on your dates</h2>
            <ul className="space-y-3">
              {others.map((one) => (
                <li key={one.car_id}>
                  <Link href={`/cars/${one.car_id}${tripQuery(trip)}`} className="glass flex min-h-16 items-center justify-between gap-4 rounded-[28px] px-5 py-3">
                    <span className="text-lg font-semibold">{one.make} {one.model}</span>
                    <span className="flex-none">{formatMoney(one.rental_total_pesewas ?? one.daily_price_pesewas)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : <p className="px-2">No other cars are free on these dates.</p>}
        <Link href={back.href} className="pill w-full">Try other dates</Link>
        <p className="px-2">Did you just book it? <Link href="/bookings" className={textLink}>See my bookings</Link></p>
      </SimplePage>
    );
  }

  return (
    <SimplePage title="Review your booking" back={back}>
      <CarPhoto photo={car.photos[0]} />
      <Rows rows={[
        ['Car', `${car.make} ${car.model}`],
        ['Pickup', formatWhen(trip.pickup)],
        ['Return', formatWhen(trip.back)],
        ['Price', `${formatMoney(car.daily_price_pesewas)} a day`],
        ['Total', `${formatMoney(car.rental_total_pesewas)} for ${days(car.rental_days)}`],
      ]} />
      <Panel>
        <p className="text-lg font-semibold">You pay nothing now. When you collect the car, you will show your driver&apos;s licence, sign the rental documents, and then pay.</p>
        <p>We will call you to check your details and agree a pickup place before we confirm your booking. We will send updates by {contact[profile.contact_method]}.</p>
        <p>Your phone number: <strong className="whitespace-nowrap">{showPhone(profile.phone)}</strong>. <Link href={`/account?next=${encodeURIComponent(here)}`} className={textLink}>Change how we contact you</Link></p>
      </Panel>
      <ActionForm action={requestBooking} button="Send request" beside={
        <p><span className="block text-[21px] font-semibold leading-tight">{formatMoney(car.rental_total_pesewas)}</span>
          <span className="block text-sm text-soft">Pay at pickup</span></p>}>
        <Keep values={{ ...trip.fields, car: id, total: car.rental_total_pesewas, terms_version: terms.id }} />
        <Panel>
          <Tick name="licence" required>I have a driver&apos;s licence that is valid until {formatWhen(trip.back).split(',')[0]}.</Tick>
          <div>
            <Tick name="terms" required>I accept the terms and conditions.</Tick>
            <a href="/terms" target="_blank" className={`${textLink} ml-9`}>Read the terms and conditions<span className="sr-only"> (opens a new tab)</span></a>
          </div>
        </Panel>
      </ActionForm>
    </SimplePage>
  );
}
