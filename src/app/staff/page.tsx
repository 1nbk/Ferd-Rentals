import type { Metadata } from 'next';
import { BookingCard, FailedMessage, Section, StaffPage, WhatsAppTask } from '@/components/staff';
import { loadToday, requireStaff, type StaffBooking } from '@/lib/staff';
import { when } from '@/lib/staff-text';

export const metadata: Metadata = { title: 'Today' };

function callLine(booking: StaffBooking): string {
  const tries = booking.contact_calls.length;
  if (booking.contact_calls.some((call) => call.customer_reached)) return 'Reached. Ready to confirm.';
  return tries ? `Called ${tries} ${tries === 1 ? 'time' : 'times'}, not reached yet.` : 'Not called yet.';
}

export default async function Today() {
  await requireStaff();
  const now = new Date();
  const { calls, tasks, failed, pickups, returns, overdue } = await loadToday(now.getTime());
  const time = now.toISOString();
  return (
    <StaffPage title="Today" tab="Today" wide>
      <div className="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-8 lg:space-y-0">
      <div className="space-y-4">
      {overdue.length > 0 && (
        <Section title="Overdue cars" count={overdue.length}>
          {overdue.map(({ booking, nextAffected }) => (
            <BookingCard key={booking.id} booking={booking} buttons go={{ href: 'return', label: 'Record the return' }} line={`Due back ${when(booking.return_at)}`}
              warning={nextAffected ? 'Late. This affects the next booking for this car.' : 'Late. No new bookings until it is back.'} />
          ))}
        </Section>
      )}
      {failed.length > 0 && (
        <Section title="Failed messages" count={failed.length}>{failed.map((message) => <FailedMessage key={message.id} message={message} />)}</Section>
      )}
      <Section title="Calls to make" count={calls.length} empty="No requests are waiting.">
        {calls.map((booking) => (
          <BookingCard key={booking.id} booking={booking} buttons
            line={<>{callLine(booking)}<br />Pickup {when(booking.pickup_at)}<br />Confirm by {when(booking.expires_at!)}</>} />
        ))}
      </Section>
      </div>
      <div className="space-y-4">
      <Section title="WhatsApp messages to send" count={tasks.length} empty="Nothing to send.">
        {tasks.map((message) => <WhatsAppTask key={message.id} message={message} />)}
      </Section>
      <Section title="Pickups" count={pickups.length} empty="No pickups today.">
        {pickups.map((booking) => (
          <BookingCard key={booking.id} booking={booking} buttons go={{ href: 'handover', label: 'Hand over the car' }} line={<>{when(booking.pickup_at)}<br />{booking.pickup_place}</>}
            warning={booking.pickup_at < time ? 'The pickup time has passed.' : undefined} />
        ))}
      </Section>
      <Section title="Returns" count={returns.length} empty="No more returns today.">
        {returns.map((booking) => (
          <BookingCard key={booking.id} booking={booking} buttons go={{ href: 'return', label: 'Record the return' }} line={<>{when(booking.return_at)}<br />{booking.return_place ?? booking.pickup_place}</>} />
        ))}
      </Section>
      </div>
      </div>
    </StaffPage>
  );
}
