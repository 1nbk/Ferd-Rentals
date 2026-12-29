import Image from 'next/image';
import Link from 'next/link';
import { sampleLabel, type Car } from '@/lib/cars';
import { formatMoney } from '@/lib/money';
import { tripQuery, type Trip } from '@/lib/trip';
import { CarSlides } from './slides';

export const days = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`;

/** Photos bring their own background, so they need no panel behind them. */
export const photoShape = 'aspect-[16/9.4] w-full rounded-3xl object-cover object-[50%_62%]';

function CarSlide({ car, trip, first }: { car: Car; trip: Trip | null; first: boolean }) {
  const [photo] = car.photos;
  const sample = sampleLabel(car);
  return (
    <Link href={`/cars/${car.car_id}${tripQuery(trip)}`} className="absolute inset-0 block -outline-offset-8">
      {photo && (
        <>
          {/* A tiny copy stretched over the screen looks blurred, so nothing has to be blurred live. */}
          <Image src={photo.src} alt="" width={32} height={20} className="absolute inset-0 size-full object-cover" />
          {/* Fills the screen on laptops. On phones the whole car stays in view and the edges fade out.
              When the dates or filter are open, it moves down to sit just above the name. */}
          <Image src={photo.src} alt={photo.alt} width={1120} height={700} preload={first} quality={85} sizes="100vw"
            className="absolute inset-x-0 w-full object-cover portrait:top-[41%] portrait:aspect-[16/10] portrait:-translate-y-1/2 portrait:group-has-[details[open]]/cars:top-auto portrait:group-has-[details[open]]/cars:bottom-[calc(219px+var(--bar))] portrait:group-has-[details[open]]/cars:translate-y-0 portrait:[mask-image:linear-gradient(transparent,#000_18%,#000_82%,transparent)] landscape:-top-[13%] landscape:h-full landscape:[mask-image:linear-gradient(#000_84%,transparent)]" />
        </>
      )}
      {/* Shade at the top and bottom keeps the text readable over any photo. */}
      <span className="absolute inset-x-0 top-0 h-80 bg-linear-to-b from-page/90 via-page/75 via-60% md:h-[420px] to-transparent" />
      <span className="absolute inset-x-0 bottom-0 h-[calc(360px+var(--bar))] bg-linear-to-t from-page via-page/85 via-65% to-transparent portrait:h-[50%] portrait:via-page portrait:via-75%" />
      <span className="absolute inset-x-0 bottom-0 mx-auto block w-full max-w-[1440px] px-5 pb-[calc(78px+var(--bar))] md:px-[5vw] md:pb-[calc(36px+var(--bar))]">
        <h3 className="title text-[38px] md:text-[clamp(44px,5vw,72px)]">{car.make} {car.model}</h3>
        {sample && <span className="mt-1.5 block text-sm text-soft">{sample}</span>}
        {car.available > 1 && <span className="mt-1 block text-sm font-semibold">{car.available} available</span>}
        <span className="mt-3 flex flex-wrap items-center justify-between gap-x-8 gap-y-3 md:justify-start">
          <span>
            <span className="block text-xl font-semibold leading-tight md:text-2xl">{formatMoney(car.daily_price_pesewas)} a day</span>
            {car.rental_days !== null && car.rental_total_pesewas !== null && (
              <span className="block text-soft">{formatMoney(car.rental_total_pesewas)} for {days(car.rental_days)}</span>
            )}
          </span>
          <span className="pill">See this car</span>
        </span>
      </span>
    </Link>
  );
}

/** Each car fills the screen, like the home picture. The header sits on top of the photos. */
export function CarList({ cars, trip, header, preloadFirst = false }: {
  cars: Car[]; trip: Trip | null; header: React.ReactNode; preloadFirst?: boolean;
}) {
  return (
    <CarSlides key={cars.map((car) => car.car_id).join()} count={cars.length} header={header}>
      {cars.map((car, index) => (
        <li key={car.car_id} className="relative w-full flex-none snap-center snap-always"><CarSlide car={car} trip={trip} first={preloadFirst && index === 0} /></li>
      ))}
    </CarSlides>
  );
}

export function CarListLoading() {
  return (
    <div role="status" className="full-screen flex items-end bg-white/5 px-5 pb-[calc(78px+var(--bar))] motion-safe:animate-pulse md:px-[5vw] md:pb-[calc(36px+var(--bar))]">
      <p className="text-xl font-semibold">Loading cars</p>
    </div>
  );
}
