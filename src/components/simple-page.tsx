import Image from 'next/image';
import { CheckIcon } from './icons';
import { BackLink, Page } from './site-header';

/** One narrow column with a title. Used for accounts and bookings. */
export function SimplePage({ title, back, children }: {
  title: string; back: { href: string; label: string }; children: React.ReactNode;
}) {
  return (
    <Page>
      <div className="mx-auto max-w-xl">
        <BackLink {...back} />
        <h1 className="title mb-5 mt-5 px-2 text-[40px]">{title}</h1>
        <div className="space-y-4">{children}</div>
      </div>
    </Page>
  );
}

export const Panel = ({ children }: { children: React.ReactNode }) => <div className="glass space-y-5 rounded-[32px] px-5 py-5">{children}</div>;

export function Rows({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="glass rounded-[32px] px-5 py-2">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4 border-t border-line py-3 first:border-t-0">
          <dt className="flex-none text-soft">{label}</dt>
          <dd className="min-w-0 break-words text-right font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The car of a booking, above its details. */
export const CarPhoto = ({ photo }: { photo?: { src: string; alt: string; is_sample: boolean } }) => photo && (
  <figure className="glass rounded-[32px] p-2">
    <Image src={photo.src} alt={photo.alt} width={1120} height={700} quality={85} preload sizes="(min-width: 640px) 560px, 100vw"
      className="aspect-[16/9] w-full rounded-3xl object-cover object-[50%_62%]" />
    {photo.is_sample && <figcaption className="px-3 pb-1 pt-2 text-sm text-soft">Sample picture</figcaption>}
  </figure>
);

const steps = ['Request sent', 'We call you', 'Confirmed', 'Collect the car'];
/** How far a booking is. `done` steps are finished, and the next one is now. */
export const Progress = ({ done }: { done: number }) => (
  <ol aria-label="Progress" className="glass grid grid-cols-4 rounded-[32px] px-2 py-4 text-center text-[13px] leading-tight sm:text-[15px]">
    {steps.map((step, index) => (
      <li key={step} aria-current={index === done ? 'step' : undefined} className={`relative px-1 ${index <= done ? 'font-semibold' : 'text-soft'}`}>
        {index > 0 && <span aria-hidden="true" className={`absolute right-1/2 top-[13px] mr-[18px] h-0.5 w-[calc(100%-36px)] ${index <= done ? 'bg-ink' : 'bg-line'}`} />}
        <span aria-hidden="true" className={`mx-auto mb-2 flex size-7 items-center justify-center rounded-full text-sm ${index < done ? 'bg-button text-on-button' : index === done ? 'border-2 border-ink' : 'border border-soft/60'}`}>
          {index < done ? <CheckIcon /> : index + 1}
        </span>
        {step}{index < done && <span className="sr-only"> (done)</span>}
      </li>
    ))}
  </ol>
);

export function LoadingPage() {
  return <Page><p role="status" className="mx-auto max-w-xl px-2 pt-20 text-xl font-semibold motion-safe:animate-pulse">Loading</p></Page>;
}

export const textLink = 'inline-flex min-h-11 items-center underline underline-offset-4';
