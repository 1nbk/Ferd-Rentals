import type { Metadata } from 'next';
import Form from 'next/form';
import Link from 'next/link';
import { CarList } from '@/components/car-list';
import { Message } from '@/components/message';
import { BackLink, Page, SiteHeader } from '@/components/site-header';
import { Keep, TripForm } from '@/components/trip-form';
import { browseCars, loadSettings, type Car } from '@/lib/cars';
import { formatMoney } from '@/lib/money';
import { formatTimes, matches, readFilters, readTrip, shortDates, suggestTrip, tripQuery, type Filters } from '@/lib/trip';

export const metadata: Metadata = { title: 'Our cars' };

const unique = <T,>(values: (T | null)[]) => [...new Set(values.filter((value) => value !== null))] as T[];

function Choice({ name, label, any, value, options }: {
  name: string; label: string; any: string; value: string | number; options: [string | number, string][];
}) {
  return (
    <label className="min-w-0 text-sm text-soft">
      {label}
      <select name={name} defaultValue={value || ''} className="field mt-1.5">
        <option value="">{any}</option>
        {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
    </label>
  );
}

function FilterFields({ cars, filters }: { cars: Car[]; filters: Filters }) {
  const types = unique([...cars.map((car) => car.car_type), filters.type || null]).sort();
  const seats = unique([...cars.map((car) => car.seats), filters.seats || null]).sort((a, b) => a - b);
  const prices = unique([...cars.map((car) => Math.ceil(car.daily_price_pesewas / 100)), filters.max || null]).sort((a, b) => a - b);
  return (
    <div key={JSON.stringify(filters)} className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Choice name="type" label="Type" any="Any type" value={filters.type} options={types.map((type) => [type, type])} />
      <Choice name="gearbox" label="Gearbox" any="Any gearbox" value={filters.gearbox} options={[['automatic', 'Automatic'], ['manual', 'Manual']]} />
      <Choice name="seats" label="Seats" any="Any number" value={filters.seats} options={seats.map((n) => [n, `${n} or more`])} />
      <Choice name="max" label="Highest daily price" any="Any price" value={filters.max} options={prices.map((n) => [n, formatMoney(n * 100)])} />
    </div>
  );
}

export default async function Cars({ searchParams }: PageProps<'/cars'>) {
  const params = await searchParams;
  const settings = await loadSettings();
  const read = readTrip(params);
  const trip = read === 'bad' ? null : read;
  const filters = readFilters(params);
  const now = new Date().getTime();
  const result = await browseCars(settings, trip);
  const cars = result.cars?.filter((car) => matches(car, filters)) ?? [];
  const needsDates = read === 'bad' || (result.cars === null && result.datesProblem);
  const searched = trip && !needsDates;
  const filterCount = Object.values(filters).filter(Boolean).length;
  const free = cars.reduce((total, car) => total + car.available, 0);
  const problem = result.problem ?? (read === 'bad' ? 'Please choose your pickup and return again.' : null);
  // Closes an open panel again after a new search.
  const search = JSON.stringify(params);

  const top = (
    <>
      <div className="relative">
        <div className="absolute left-0 top-0"><BackLink href="/" label="Back to home" /></div>
        <details key={search} open={needsDates}>
          <summary className="glass ml-[58px] flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-3xl px-5 py-1 md:max-w-md">
            <span className="leading-tight">
              <span className="block font-semibold">{searched ? shortDates(trip) : 'Any dates'}</span>
              {searched && <span className="block text-sm text-soft">{formatTimes(trip)}</span>}
            </span>
            <span className="text-[15px] underline underline-offset-2">{searched ? 'Change' : 'Choose'}<span className="sr-only"> dates</span></span>
          </summary>
          <TripForm action="/cars" fields={trip?.fields ?? suggestTrip(settings, now)} settings={settings} now={now} button="Show cars" keep={filters}
            className="glass mt-3 flex flex-col gap-2 rounded-[32px] p-2.5 lg:flex-row lg:items-end lg:gap-6 lg:py-3.5 lg:pl-8 lg:pr-3.5" />
        </details>
      </div>

      <div className="relative mt-4 md:mt-8">
        <h1 role="status" className="title flex min-h-11 items-center pl-2 pr-28 text-[34px] md:pl-0 md:text-[clamp(36px,4.2vw,58px)]">
          {!searched ? 'Our cars' : free === 1 ? '1 car is free' : free > 1 ? `${free} cars are free` : result.cars?.length ? 'No match' : 'No free cars'}
        </h1>
        {result.cars && result.cars.length > 0 && (
          <details key={search}>
            <summary className="glass absolute right-0 top-0 flex min-h-11 cursor-pointer items-center rounded-[22px] px-[22px] font-semibold">
              Filter{filterCount > 0 && ` (${filterCount})`}
            </summary>
            <Form action="/cars" className="glass mt-3 flex flex-col gap-4 rounded-[32px] p-5">
              <Keep values={trip?.fields ?? {}} />
              <FilterFields cars={result.cars} filters={filters} />
              <button type="submit" className="pill md:self-start">Show cars</button>
            </Form>
          </details>
        )}
      </div>

      {problem && <div className="mt-3 md:mt-7"><Message alert title={problem} /></div>}
    </>
  );

  if (cars.length > 0) {
    return (
      <section aria-label="Cars">
        <CarList cars={cars} trip={trip} preloadFirst header={<><SiteHeader /><div className="pt-3 md:pt-6">{top}</div></>} />
      </section>
    );
  }
  return (
    <Page>
      {top}
      <section aria-label="Cars" className="mt-3 md:mt-7">
        {result.cars && (result.cars.length > 0 ? (
          <Message title="No cars match your filters.">
            <Link href={`/cars${tripQuery(trip)}`} className="inline-flex min-h-11 items-center text-ink underline underline-offset-4">Clear the filters</Link>
          </Message>
        ) : (
          <Message title={trip ? 'No cars are free for these dates.' : 'No cars are listed yet.'}>
            {trip && <p>Try different dates.</p>}
          </Message>
        ))}
      </section>
    </Page>
  );
}
