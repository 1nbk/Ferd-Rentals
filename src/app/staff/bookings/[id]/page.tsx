import type { Metadata } from 'next';
import Link from 'next/link';
import { cancelForCustomer, declineBooking, logCall, markNoShow } from '@/actions/staff';
import { addCharge, extendRental } from '@/actions/staff-rental';
import { days } from '@/components/car-list';
import { ActionForm, Choices, Field, Pick } from '@/components/form';
import { Message } from '@/components/message';
import { Panel, Rows, textLink } from '@/components/simple-page';
import { carName, ContactButtons, FailedMessage, Fold, Section, smallButton, StaffPage, Status, WhatsAppTask } from '@/components/staff';
import { MoneyLists, PaymentForm, PrivatePhotos } from '@/components/staff-rental';
import { Keep } from '@/components/trip-form';
import { loadSettings } from '@/lib/cars';
import { formatMoney } from '@/lib/money';
import { showPhone } from '@/lib/phone';
import { fuelText, mileageText } from '@/lib/rental';
import { loadHistory, loadMoney, loadRental, loadStaffBooking, requireStaff, type StaffMessage } from '@/lib/staff';
import { channelText, eventText, tripFields, when } from '@/lib/staff-text';
import { clock, halfHours } from '@/lib/trip';

export const metadata: Metadata = { title: 'Booking' };

function messageStatus(message: StaffMessage): string {
  if (message.status === 'failed') return message.handled_at ? 'Failed. Staff told the customer.' : 'Failed';
  if (message.status === 'staff_task') return 'Waiting for staff to send it';
  return message.status === 'sent' && message.sent_at ? `Sent ${when(message.sent_at)}` : 'Sending soon';
}

export default async function BookingPage({ params }: PageProps<'/staff/bookings/[id]'>) {
  const { id } = await params;
  const me = await requireStaff(`/staff/bookings/${encodeURIComponent(id)}`);
  const booking = await loadStaffBooking(id);
  const [{ calls, messages, notes, record }, money, settings] = await Promise.all([loadHistory(id), loadMoney(id), loadSettings()]);
  const { payments, refunds, charges, photos } = await loadRental(id, record);
  const { status } = booking;
  const pending = status === 'pending';
  const reached = calls.some((call) => call.customer_reached);
  const open = pending || status === 'confirmed' || status === 'active';
  const missed = status === 'confirmed' && booking.pickup_at <= new Date().toISOString();
  const tasks = messages.filter((message) => message.status === 'staff_task');
  // A failed SMS that went on as an email isn't a problem, unless the email failed too.
  const failed = messages.filter((one) => one.status === 'failed' && !one.handled_at && !(one.channel === 'sms'
    && messages.some((other) => other.channel === 'email' && other.event === one.event && other.created_at >= one.created_at)));
  const active = status === 'active';
  const rented = active || status === 'completed';
  const back = tripFields(booking.pickup_at, booking.return_at);
  const offered = halfHours(settings.returnOpens, settings.returnCloses);
  const times = offered.includes(back.to_time) ? offered : [...offered, back.to_time].sort();
  const dashboard = (km: number | null | undefined, fuel: number | null | undefined) => (km != null && fuel != null ? `${mileageText(km)}, fuel ${fuelText(fuel)}` : null);
  const row = (label: string, value: string | null | undefined): [string, string][] => (value ? [[label, value]] : []);
  const reason = <Field name="reason" label="Reason" hint="The customer will see this." maxLength={300} required />;

  return (
    <StaffPage title={booking.customer_name} tab="Bookings" wide back={{ href: '/staff/bookings', label: 'Back to bookings' }}>
      {/* On laptops: what to do on the left, the details on the right. On phones the details come after the next step. */}
      <div className="space-y-4 lg:grid lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:gap-x-8 lg:space-y-0">
      <div className="space-y-4">
      <Message title={<span className="flex flex-wrap items-center justify-between gap-2"><Status booking={booking} /><span className="text-base font-normal text-soft">{booking.reference}</span></span>}>
        {pending && <p>{reached ? 'You reached the customer, so you can confirm it.' : 'Call the customer and save the call. Then you can confirm.'} It expires {when(booking.expires_at!)}.</p>}
        {missed && <p>The pickup time has passed.</p>}
        {active && booking.return_at < new Date().toISOString() && <p>It was due back {when(booking.return_at)}.{money.next_booking_affected && ' This affects the next booking for this car.'}</p>}
        {record?.gap_was_shortened && <p>It came back late, so there is less time than usual before this car&apos;s next booking.</p>}
        {booking.closed_reason && <p>{booking.closed_reason}</p>}
      </Message>

      {pending && reached && <Link href={`/staff/bookings/${id}/edit`} className="pill w-full">Confirm this booking</Link>}

      {status === 'confirmed' && <Link href={`/staff/bookings/${id}/handover`} className="pill w-full">Hand over the car</Link>}
      {active && <Link href={`/staff/bookings/${id}/return`} className="pill w-full">Record the return</Link>}

      <ContactButtons booking={booking} />
      {open && (
        <Fold key={calls.length} title="Save a call" open={pending && !reached}>
          <ActionForm action={logCall} button="Save call" bar={false}>
            <Keep values={{ booking: id }} />
            <Panel>
              <Choices name="channel" label="How did you call?" value="phone" options={[['phone', 'Phone'], ['whatsapp', 'WhatsApp']]} />
              <Choices name="reached" label="Did you speak to the customer?" options={[['yes', 'Yes'], ['no', 'No']]} />
              <Field name="notes" label="Notes (optional)" hint="Only staff see these." maxLength={1000} />
            </Panel>
          </ActionForm>
        </Fold>
      )}
      {tasks.length > 0 && <Section title="WhatsApp messages to send">{tasks.map((message) => <WhatsAppTask key={message.id} message={message} />)}</Section>}
      {failed.length > 0 && <Section title="Failed messages">{failed.map((message) => <FailedMessage key={message.id} message={message} />)}</Section>}
      </div>

      <div className="space-y-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
      <Rows rows={[
        ['Phone', showPhone(booking.customer_phone)],
        ...row('WhatsApp', booking.customer_whatsapp && showPhone(booking.customer_whatsapp)),
        ...row('Email', booking.customer_email),
        ['Send updates by', channelText[booking.contact_method]],
      ]} />
      {booking.customer_id && <Link href={`/staff/customers/${booking.customer_id}`} prefetch={false} className={`${textLink} px-2`}>See this customer</Link>}

      <Rows rows={[
        ['Car', carName(booking)],
        ['Pickup', when(booking.pickup_at)],
        ['Return', when(booking.return_at)],
        ...row('Pickup place', booking.pickup_place),
        ...row('Landmark', booking.pickup_landmark),
        ...(booking.pickup_map_url ? [['Map', <a key="map" href={booking.pickup_map_url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline underline-offset-4">Open the map</a>]] as [string, React.ReactNode][] : []),
        ...row('Return place', booking.return_place),
        ['Price', `${formatMoney(booking.daily_price_pesewas)} a day`],
        ['Rental total', `${formatMoney(booking.rental_total_pesewas)} for ${days(booking.rental_days)}`],
        ...(money.paid_pesewas > 0 ? row('Paid', formatMoney(money.paid_pesewas)) : []),
        ...((open || rented) && money.balance_pesewas > 0 ? row('Still to pay', formatMoney(money.balance_pesewas)) : []),
        ...(money.refund_due_pesewas > 0 ? row('Due back to customer', formatMoney(money.refund_due_pesewas)) : []),
        ...(record?.handed_over_at ? row('Handed over', when(record.handed_over_at)) : []),
        ...row('Left with', dashboard(record?.mileage_out, record?.fuel_out_percent)),
        ...(record?.returned_at ? row('Came back', when(record.returned_at)) : []),
        ...row('Came back with', dashboard(record?.mileage_in, record?.fuel_in_percent)),
        ...row('Damage', record?.damage_notes),
        ['Booked', `${when(booking.created_at)}, ${booking.source === 'online' ? 'online' : 'by staff'}`],
        ...row('Staff notes', notes),
      ]} />
      <MoneyLists payments={payments} refunds={refunds} charges={charges} />
      {me.role === 'superadmin' && payments.length > 0 && <Link href={`/staff/bookings/${id}/money`} className={`${smallButton} w-full`}>Refunds and corrections</Link>}
      {photos.length > 0 && <Fold title={`Photos (${photos.length})`}><PrivatePhotos photos={photos} /></Fold>}
      </div>

      <div className="space-y-4 lg:pt-4">
      {status === 'confirmed' && <Link href={`/staff/bookings/${id}/edit`} className={`${smallButton} w-full`}>Change times or place</Link>}

      {rented && money.balance_pesewas > 0 && <Fold key={payments.length} title="Record a payment"><PaymentForm booking={id} balance={money.balance_pesewas} /></Fold>}
      {active && (
        <Fold key={booking.return_at} title="Extend the rental">
          <p className="px-2">Extra days cost {formatMoney(booking.daily_price_pesewas)} each, and we tell the customer the new time.</p>
          <ActionForm action={extendRental} button="Extend the rental" bar={false}>
            <Keep values={{ booking: id }} />
            <Panel>
              <Field name="date" label="New return date" type="date" value={back.to} min={back.to} required />
              <Pick name="time" label="New return time" value={back.to_time} empty="Choose" options={times.map((time) => [time, clock(time)])} required />
            </Panel>
          </ActionForm>
        </Fold>
      )}
      {rented && (
        <Fold key={`charges${charges.length}`} title="Add an extra charge">
          <ActionForm action={addCharge} button="Add charge" bar={false}>
            <Keep values={{ booking: id }} />
            <Panel>
              <Choices name="kind" label="What is it for?" options={[['damage', 'Damage'], ['late', 'Late return'], ['other', 'Something else']]} />
              <Field name="amount" label="Amount in GH₵" inputMode="decimal" autoComplete="off" maxLength={14} required />
              <Field name="note" label="Note" hint="Needed for something else." maxLength={300} />
            </Panel>
          </ActionForm>
        </Fold>
      )}
      {missed && (
        <Fold title="Mark as a no-show">
          <p className="px-2">Use this if the customer didn&apos;t come. The dates become free. You can&apos;t undo this.</p>
          <ActionForm action={markNoShow} button="Yes, mark as a no-show" bar={false}><Keep values={{ booking: id }} /></ActionForm>
        </Fold>
      )}
      {pending && (
        <Fold title="Decline this request">
          <ActionForm action={declineBooking} button="Decline request" bar={false}><Keep values={{ booking: id }} /><Panel>{reason}</Panel></ActionForm>
        </Fold>
      )}
      {(pending || status === 'confirmed') && (
        <Fold title="Cancel this booking">
          <p className="px-2">Use this if the customer asks to cancel. You can&apos;t undo this.</p>
          <ActionForm action={cancelForCustomer} button="Cancel booking" bar={false}><Keep values={{ booking: id }} /><Panel>{reason}</Panel></ActionForm>
        </Fold>
      )}

      <Section title="Calls" count={calls.length} empty="No calls saved.">
        <ul className="glass divide-y divide-line rounded-[28px] px-5 py-1">
          {calls.map((call) => (
            <li key={call.id} className="py-3">
              <strong>{call.customer_reached ? 'Reached' : 'Not reached'}</strong> by {call.channel === 'phone' ? 'phone' : 'WhatsApp'}
              <span className="block text-soft">{when(call.called_at)}, {call.profiles?.full_name ?? 'Staff'}</span>
              {call.notes && <span className="block break-words">{call.notes}</span>}
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Messages" count={messages.length} empty="No messages.">
        <ul className="glass divide-y divide-line rounded-[28px] px-5 py-1">
          {messages.map((message) => (
            <li key={message.id} className="py-3">
              <strong>{eventText[message.event]}</strong> by {channelText[message.channel]}
              <span className="block text-soft">{messageStatus(message)}</span>
            </li>
          ))}
        </ul>
      </Section>
      </div>
      </div>
    </StaffPage>
  );
}
