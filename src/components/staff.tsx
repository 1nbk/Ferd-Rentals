import Link from 'next/link';
import { markHandled, markSent } from '@/actions/staff';
import { channelText, contactLink, eventText, messageLink, staffStatus, when } from '@/lib/staff-text';
import { currentProfile } from '@/lib/account';
import type { StaffBooking, StaffMessage } from '@/lib/staff';
import { ActionForm } from './form';
import { BackLink } from './site-header';
import { Keep } from './trip-form';

const tabs = [['/staff', 'Today'], ['/staff/bookings', 'Bookings'], ['/staff/bookings/new', 'New booking'],
  ['/staff/calendar', 'Calendar'], ['/staff/cars', 'Cars'], ['/staff/customers', 'Customers']] as const;
const manage = ['/staff/manage', 'Manage'] as const;
export const smallButton = 'glass inline-flex min-h-11 flex-1 items-center justify-center rounded-[22px] px-4 py-2 text-center font-semibold';

/** Staff pages: the places to go, then one column. */
export async function StaffPage({ title, tab, back, children }: {
  title: string; tab?: (typeof tabs)[number][1] | 'Manage'; back?: { href: string; label: string }; children: React.ReactNode;
}) {
  const boss = (await currentProfile())?.role === 'superadmin';
  return (
    <div className="mx-auto w-full max-w-3xl px-3 pt-4">
      <nav aria-label="Staff" className="glass grid grid-cols-3 gap-1 rounded-[28px] p-1.5 sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none">
        {(boss ? [...tabs, manage] : tabs).map(([href, label]) => (
          <Link key={href} href={href} prefetch={false} aria-current={label === tab ? 'page' : undefined}
            className="flex min-h-11 items-center justify-center rounded-[22px] px-1 max-sm:nth-7:col-span-3 text-center font-semibold leading-tight aria-[current=page]:bg-button aria-[current=page]:text-on-button">{label}</Link>
        ))}
      </nav>
      <div className="mt-5 flex items-center gap-3">
        {back && <BackLink {...back} />}
        <h1 className="title min-w-0 break-words px-2 text-[34px]">{title}</h1>
      </div>
      <div className="mt-4 space-y-4">{children}</div>
    </div>
  );
}

export function Section({ title, count, empty, children }: { title: string; count?: number; empty?: string; children?: React.ReactNode }) {
  return (
    <section>
      <h2 className="px-2 pb-2 pt-3 text-[21px] font-semibold tracking-[-0.02em]">{title}{count ? ` (${count})` : ''}</h2>
      {count === 0 ? <p className="px-2 text-soft">{empty}</p> : <div className="space-y-3">{children}</div>}
    </section>
  );
}

export const carName = (booking: StaffBooking) => {
  const plate = booking.cars.car_private?.number_plate;
  return `${booking.cars.make} ${booking.cars.model}${plate ? ` (${plate})` : ''}`;
};

export const ContactButtons = ({ booking }: { booking: StaffBooking }) => (
  <div className="flex gap-2.5">
    <a href={`tel:${booking.customer_phone}`} className={smallButton}>Call</a>
    {booking.customer_whatsapp && (
      <a href={contactLink({ ...booking, customer_whatsapp: booking.customer_whatsapp })} target="_blank" rel="noreferrer" className={smallButton}>WhatsApp</a>
    )}
  </div>
);

/** One booking in a list. `line` says what matters in that list. */
export function BookingCard({ booking, line, warning, buttons = false, go }: {
  booking: StaffBooking; line: React.ReactNode; warning?: string; buttons?: boolean; go?: { href: 'handover' | 'return'; label: string };
}) {
  return (
    <div className="glass rounded-[28px] px-4 py-3.5">
      <Link href={`/staff/bookings/${booking.id}`} prefetch={false} className="block min-h-11 rounded-lg">
        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="min-w-0 break-words text-lg font-semibold underline underline-offset-4">{booking.customer_name}</span>
          <span className="text-[15px] text-soft">{booking.reference}</span>
        </span>
        <span className="block">{carName(booking)}</span>
        <span className="block text-soft">{line}</span>
        {warning && <span className="mt-1 block font-semibold text-problem">{warning}</span>}
      </Link>
      {go && <Link href={`/staff/bookings/${booking.id}/${go.href}`} prefetch={false} className="pill mt-3 w-full">{go.label}</Link>}
      {buttons && <div className="mt-3"><ContactButtons booking={booking} /></div>}
    </div>
  );
}

const About = ({ message }: { message: StaffMessage }) => (
  <Link href={`/staff/bookings/${message.booking_id}`} prefetch={false} className="block min-h-11 rounded-lg">
    <span className="block break-words text-lg font-semibold underline underline-offset-4">{message.details.name}</span>
    <span className="block">{eventText[message.event]}, {when(message.created_at)}</span>
    <span className="block text-soft">{message.details.reference}. Booking now: {staffStatus[message.bookings.status]}</span>
  </Link>
);

export const WhatsAppTask = ({ message }: { message: StaffMessage }) => (
  <div className="glass rounded-[28px] px-4 py-3.5">
    <About message={message} />
    <a href={messageLink(message)} target="_blank" rel="noreferrer" className="pill mb-2.5 mt-3 w-full">Open WhatsApp</a>
    <ActionForm action={markSent} button="Mark as sent" bar={false}><Keep values={{ message: message.id }} /></ActionForm>
  </div>
);

export const FailedMessage = ({ message, booking }: { message: StaffMessage; booking?: StaffBooking }) => (
  <div className="glass rounded-[28px] px-4 py-3.5">
    <About message={message} />
    <p className="mt-1 break-words font-semibold text-problem">{channelText[message.channel]} to {message.recipient} failed. Tell the customer another way.</p>
    {message.last_error && <p className="break-words text-[15px] text-soft">{message.last_error}</p>}
    {booking && <div className="mt-3"><ContactButtons booking={booking} /></div>}
    <div className="mt-2.5"><ActionForm action={markHandled} button="I told the customer" bar={false}><Keep values={{ message: message.id }} /></ActionForm></div>
  </div>
);

/** A closed part of the page that opens with a tap. */
export const Fold = ({ title, open, children }: { title: string; open?: boolean; children: React.ReactNode }) => (
  <details open={open}>
    <summary className="glass flex min-h-12 cursor-pointer items-center justify-between rounded-3xl px-5 font-semibold">{title}<span aria-hidden="true">+</span></summary>
    <div className="mt-3 space-y-3">{children}</div>
  </details>
);
