import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { days, photoShape } from '@/components/car-list';
import { CalendarIcon, CarIcon, GearIcon, SeatIcon } from '@/components/icons';
import { Message } from '@/components/message';
import { BackLink, Page } from '@/components/site-header';
import { TripForm } from '@/components/trip-form';
import { browseCars, loadSettings, sampleLabel } from '@/lib/cars';
import { formatMoney } from '@/lib/money';
import { formatWhen, readTrip, suggestTrip, tripQuery } from '@/lib/trip';

const loadCar = cache(async (id: string) => {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  const settings = await loadSettings();
  return { settings, result: await browseCars(settings, null, id) };
});

export async function generateMetadata({ params }: PageProps<'/cars/[id]'>): Promise<Metadata> {
  const { result } = await loadCar((await params).id);
  const car = result.cars?.[0];
  return { title: car ? `${car.make} ${car.model}` : 'Car' };
}

function Row({ label, value }: { label: string; value: string | number | null }) {
  return (
    <div className="flex justify-between gap-4 border-t border-line py-3">
      <dt className="text-soft">{label}</dt>
      <dd className="text-right font-semibold">{value ?? 'To confirm'}</dd>
    </div>
  );
}

const Fact = ({ icon, label, value }: { icon: React.ReactNode; label: string; value: string | number | null }) => (
  <div className="flex min-w-0 items-center gap-2.5 rounded-2xl bg-field/45 px-3 py-2.5">
    <span className="flex-none text-soft">{icon}</span>
    <div className="min-w-0">
      <dt className="text-sm leading-tight text-soft">{label}</dt>
      <dd className="break-words font-semibold leading-tight">{value ?? 'To confirm'}</dd>
    </div>
  </div>
);

export default async function CarPage({ params, searchParams }: PageProps<'/cars/[id]'>) {
  const { id } = await params;
  const read = readTrip(await searchParams);
  const trip = read === 'bad' ? null : read;
  const { settings, result } = await loadCar(id);
  if (!result.cars) return <Page><Message alert title={result.problem} /></Page>;
  const [car] = result.cars;
  if (!car) notFound();

  const dated = trip && await browseCars(settings, trip, id);
  const offer = dated?.cars?.[0];
  const free = !!offer && offer.available > 0;
  const taken = !!dated?.cars && !free;
  const problem = dated?.problem ?? (read === 'bad' ? 'Please choose your pickup and return again.' : null);
  const now = new Date().getTime();
  const sample = sampleLabel(car);
  const price = `${formatMoney(car.daily_price_pesewas)} a day`;
  const form = (
    <TripForm id="dates" action={`/cars/${id}`} fields={trip?.fields ?? suggestTrip(settings, now)} settings={settings} now={now}
      button={offer ? 'Check dates' : undefined} className="glass flex flex-col gap-2 rounded-[32px] p-2.5 lg:p-5" />
  );

  return (
    <Page>
      <article className="lg:grid lg:grid-cols-2 lg:gap-x-12">
        <div>
          <BackLink href={`/cars${tripQuery(trip)}`} label="Back to cars" />
          <section aria-label="Car" className="glass my-4 rounded-[32px] p-2 pt-5 md:rounded-[40px] md:p-4 md:pt-7 lg:mb-0">
            <div className="px-3">
              <h1 className="title text-[40px] md:text-[clamp(40px,4vw,60px)]">{car.make} {car.model}</h1>
              <p className="mt-2.5 text-xl font-semibold tracking-[-0.02em]">{price}</p>
              {sample && <p className="mt-1 text-sm text-soft">{sample}</p>}
            </div>
            {car.photos.length > 0 && (
              <ul aria-label="Pictures" className="mt-4 flex snap-x snap-mandatory gap-2 overflow-x-auto rounded-3xl">
                {car.photos.map((photo, index) => (
                  <li key={photo.src} className="w-full shrink-0 snap-center">
                    <Image src={photo.src} alt={photo.alt} width={1120} height={700} quality={85} preload={index === 0}
                      sizes="(min-width: 1024px) 45vw, 100vw" className={photoShape} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="space-y-3.5 lg:pt-16">
          <p className="px-2 text-[17px] font-semibold md:px-0">No online payment. Pay in full when you receive the car</p>
          {problem && <Message alert title={problem} />}
          {trip && taken && (
            <Message title="This car is not free for these dates.">
              <p>{formatWhen(trip.pickup)} to {formatWhen(trip.back)}</p>
            </Message>
          )}
          {!offer && form}

          <section aria-label="Details" className="glass rounded-[32px] px-5 pb-5 pt-[18px]">
            <h2 className="pb-2.5 text-[23px] font-semibold tracking-[-0.02em]">{free ? <span role="status">Free on your dates</span> : 'Details'}</h2>
            {trip && free && <dl className="pb-1.5">
              <Row label="Pickup" value={formatWhen(trip.pickup)} />
              <Row label="Return" value={formatWhen(trip.back)} />
              {offer.available > 1 && <Row label="Available" value={`${offer.available} cars`} />}
            </dl>}
            <dl className="grid grid-cols-2 gap-2">
              <Fact icon={<CalendarIcon />} label="Year" value={car.year} />
              <Fact icon={<CarIcon />} label="Type" value={car.car_type} />
              <Fact icon={<GearIcon />} label="Gearbox" value={car.transmission && (car.transmission === 'automatic' ? 'Automatic' : 'Manual')} />
              <Fact icon={<SeatIcon />} label="Seats" value={car.seats} />
            </dl>
          </section>

          {offer && (
            <details key={JSON.stringify(trip)}>
              <summary className="glass flex min-h-12 cursor-pointer items-center justify-between rounded-3xl px-5 font-semibold">
                {taken ? 'Try other dates' : 'Change dates'}<span aria-hidden="true">+</span>
              </summary>
              <div className="mt-3">{form}</div>
            </details>
          )}

          {(car.features.length > 0 || car.description) && (
            <section className="px-2 pt-2 md:px-0">
              <h2 className="text-[23px] font-semibold tracking-[-0.02em]">Features</h2>
              <ul className="mt-2 list-disc space-y-1 pl-5">{car.features.map((feature) => <li key={feature}>{feature}</li>)}</ul>
              {car.description && <p className="mt-3">{car.description}</p>}
            </section>
          )}

          <div className="bottom-bar glass-float">
            {free && offer.rental_days !== null && offer.rental_total_pesewas !== null ? (
              <>
                <p><span className="block text-[21px] font-semibold leading-tight">{formatMoney(offer.rental_total_pesewas)}</span>
                  <span className="block text-sm text-soft">{days(offer.rental_days)}</span></p>
                <Link href={`/book${tripQuery(trip)}&car=${id}`} prefetch={false} className="pill">Book this car</Link>
              </>
            ) : (
              <>
                <p className="font-semibold leading-tight">{taken ? 'Not free' : price}</p>
                {taken
                  ? <Link href={`/cars${tripQuery(trip)}`} className="pill">See free cars</Link>
                  : <button type="submit" form="dates" className="pill">Check dates</button>}
              </>
            )}
          </div>
        </div>
      </article>
    </Page>
  );
}
