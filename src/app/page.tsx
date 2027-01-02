import { getImageProps } from 'next/image';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { CarList, CarListLoading } from '@/components/car-list';
import { Message } from '@/components/message';
import { HomeSlides } from '@/components/slides';
import { SiteHeader } from '@/components/site-header';
import { TripForm } from '@/components/trip-form';
import { browseCars, loadSettings } from '@/lib/cars';
import { suggestTrip, type Settings } from '@/lib/trip';
import laptopSecond from '@/pictures/home-2-laptop.webp';
import phoneSecond from '@/pictures/home-2-phone.webp';
import laptopPicture from '@/pictures/home-laptop.webp';
import phonePicture from '@/pictures/home-phone.webp';

async function OurCars({ settings }: { settings: Settings }) {
  const { cars, problem } = await browseCars(settings, null);
  if (!cars || cars.length === 0) {
    return <div className="mx-auto max-w-[1440px] px-3 pt-14 md:px-[5vw]"><Message alert={!cars} title={problem ?? 'No cars are listed yet.'} /></div>;
  }
  return (
    <CarList cars={cars} trip={null} header={(
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-2 px-2 pt-2 md:px-0 md:pt-6">
        <h2 className="title text-4xl md:text-[clamp(36px,4.2vw,58px)]">Our cars</h2>
        <p className="md:text-lg">Daily prices. No deposit.</p>
      </div>
    )} />
  );
}

/** Phones get a tall cut of the photo and laptops get all of it. Only one is downloaded. */
function HomePicture() {
  // The picture fills the height of the screen, so on phones it is wider than the screen.
  const phoneSizes = 'max(100vw, 80vh)';
  const { props: { srcSet: wide } } = getImageProps({ src: laptopPicture, alt: '', quality: 85, sizes: '100vw' });
  const { props: { srcSet: tall, ...image } } = getImageProps({
    src: phonePicture, alt: '', quality: 85, sizes: phoneSizes, loading: 'eager', fetchPriority: 'high',
  });
  return (
    <picture>
      <source media="(min-aspect-ratio: 1/1)" srcSet={wide} sizes="100vw" />
      {/* These positions keep the car in view. On phones the picture also starts above the screen, because the dates take more room. */}
      <img {...image} alt="" srcSet={tall}
        className="absolute inset-x-0 -top-36 -z-20 h-[calc(100%+9rem)] w-full object-cover [object-position:90%_50%] [@media(min-aspect-ratio:1/1)]:top-0 [@media(min-aspect-ratio:1/1)]:h-full [@media(min-aspect-ratio:1/1)]:[object-position:50%_62%]" />
    </picture>
  );
}

function SecondHomePicture() {
  const { props: { srcSet: wide } } = getImageProps({ src: laptopSecond, alt: '', quality: 85, sizes: '100vw' });
  const { props: { srcSet: tall, ...image } } = getImageProps({ src: phoneSecond, alt: '', quality: 85, sizes: 'max(100vw, 57vh)', loading: 'eager' });
  return (
    <picture>
      <source media="(min-aspect-ratio: 1/1)" srcSet={wide} sizes="100vw" />
      <img {...image} alt="" srcSet={tall} className="absolute inset-0 size-full object-cover [@media(min-aspect-ratio:1/1)]:[object-position:50%_35%]" />
    </picture>
  );
}

const steps = [
  ['Send a request', 'Choose your dates and a car. The site shows only cars that are free.'],
  ['Take our call', 'We check your details and agree a pickup place with you.'],
  ['Collect and pay', 'Show your licence, sign the documents, pay in full and drive.'],
];

export default async function Home() {
  await connection();
  const settings = await loadSettings();
  const now = new Date().getTime();

  return (
    <>
      <section className="full-screen relative isolate overflow-hidden">
        <HomeSlides first={<HomePicture />} second={<SecondHomePicture />} />
        {/* Shade behind the text keeps it readable over any picture. */}
        <div className="absolute inset-x-0 top-0 -z-10 h-[48%] bg-linear-to-b from-page/75 via-page/65 via-82% to-transparent md:h-[52%] md:via-85%" />
        <div className="full-screen mx-auto flex max-w-[1440px] flex-col gap-7 tiny:gap-3 px-3 pb-[calc(12px+var(--bar))] pt-4 md:px-[5vw] md:pb-[calc(36px+var(--bar))] md:pt-6">
          <SiteHeader />
          <div className="flex-1 px-2 md:px-0 md:pt-6">
            <h1 className="title text-[44px] max-[379px]:text-[40px] tiny:text-[30px] md:text-[clamp(44px,5vw,72px)]">Book online.<br />Pay when you collect the car.</h1>
            <p className="mt-3.5 max-w-80 tiny:hidden text-[17px] leading-snug md:text-xl">We call you to agree the pickup place.</p>
          </div>
          <TripForm action="/cars" fields={suggestTrip(settings, now)} settings={settings} now={now} button="See available cars"
            className="glass-float home-gap flex flex-col gap-2 rounded-[38px] p-2.5 lg:max-w-[1000px] lg:flex-row lg:items-end lg:gap-6 lg:py-3.5 lg:pl-8 lg:pr-3.5" />
        </div>
      </section>

      {/* Reached by scrolling, when the browser's bar is already small, so it needs no space for it. */}
      <section id="cars" aria-label="Our cars" className="[--bar:0px]">
        <Suspense fallback={<CarListLoading />}><OurCars settings={settings} /></Suspense>
      </section>

      <div className="mx-auto max-w-[1440px] px-3 pt-3 md:px-[5vw] md:pt-16">
        <section className="glass flex flex-col gap-8 rounded-[32px] px-5 py-8 md:rounded-[40px] md:px-10 md:py-12 lg:flex-row lg:gap-14">
          <h2 className="title text-[34px] md:text-[clamp(34px,3.6vw,50px)] lg:w-1/4 lg:flex-none">You pay nothing online</h2>
          <ol className="grid flex-1 gap-6 md:grid-cols-3 md:gap-8">
            {steps.map(([title, text], index) => (
              <li key={title} className="flex gap-4 md:block">
                <span aria-hidden="true" className="flex size-10 flex-none items-center md:mb-3 justify-center rounded-full bg-button text-lg font-semibold text-on-button">{index + 1}</span>
                <div>
                  <h3 className="mb-2 pt-0.5 text-[23px] font-semibold tracking-[-0.02em]">{title}</h3>
                  <p className="md:text-[17px]">{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}
