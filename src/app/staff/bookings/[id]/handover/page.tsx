import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { checkLicence, handOver, signDocuments } from '@/actions/staff-rental';
import { ActionForm, Field, Tick } from '@/components/form';
import { Message } from '@/components/message';
import { PhotoPicker } from '@/components/photo-picker';
import { Panel, Rows, textLink } from '@/components/simple-page';
import { carName, Fold, StaffPage } from '@/components/staff';
import { DashboardFields, MoneyLists, PaymentForm } from '@/components/staff-rental';
import { Keep } from '@/components/trip-form';
import { formatMoney } from '@/lib/money';
import { handoverStep } from '@/lib/rental';
import { loadCustomer, loadHistory, loadMoney, loadRental, loadStaffBooking, requireStaff } from '@/lib/staff';
import { dayText, when } from '@/lib/staff-text';

export const metadata: Metadata = { title: 'Handover' };

/** Finished steps show what was recorded. Later steps show only their name. */
function Step({ number, title, step, done, children }: { number: number; title: string; step: number; done?: React.ReactNode; children: React.ReactNode }) {
  const state = number < step ? 'Done' : number === step ? 'Do this now' : 'Later';
  return (
    <li aria-current={number === step ? 'step' : undefined}>
      <h2 className={`flex items-baseline justify-between gap-3 px-2 pb-2 pt-3 text-[21px] font-semibold tracking-[-0.02em] ${number > step ? 'text-soft' : ''}`}>
        <span>{number}. {title}</span><span className="flex-none text-[15px] font-normal tracking-normal">{state}</span>
      </h2>
      {number < step && done && <div className="px-2 text-soft">{done}</div>}
      {number === step && <div className="space-y-3">{children}</div>}
    </li>
  );
}

export default async function Handover({ params }: PageProps<'/staff/bookings/[id]/handover'>) {
  const { id } = await params;
  await requireStaff(`/staff/bookings/${encodeURIComponent(id)}/handover`);
  const booking = await loadStaffBooking(id);
  if (booking.status !== 'confirmed') redirect(`/staff/bookings/${id}`);
  const [{ record }, money, customer] = await Promise.all([loadHistory(id), loadMoney(id), booking.customer_id ? loadCustomer(booking.customer_id) : null]);
  const { payments } = await loadRental(id, null);
  const step = handoverStep(record, booking.return_at, money.balance_pesewas);
  const licence = (button: string, main: boolean) => (
    <ActionForm action={checkLicence} button={button} bar={false} main={main}>
      <Keep values={{ booking: id }} />
      <Panel>
        <Tick name="id_checked">I checked their ID</Tick>
        <Tick name="is_adult">They are 18 or older</Tick>
        <Tick name="licence_checked">I checked their driver&apos;s licence, and it is active</Tick>
        <Field name="licence_expires_on" label="Licence expiry date" hint={`It must be valid until ${when(booking.return_at)}.`} type="date" value={record?.licence_expires_on ?? ''} required />
      </Panel>
    </ActionForm>
  );
  return (
    <StaffPage title="Handover" back={{ href: `/staff/bookings/${id}`, label: 'Back to the booking' }}>
      <Rows rows={[
        ['Customer', booking.customer_name],
        ...(customer ? [['Date of birth', dayText(customer.date_of_birth)]] as [string, string][] : []),
        ['Car', carName(booking)], ['Pickup', when(booking.pickup_at)], ['Return', when(booking.return_at)],
        ['Total', formatMoney(booking.rental_total_pesewas)],
      ]} />
      <ol className="space-y-2">
        <Step number={1} title="Check ID and licence" step={step} done={<>
          <p>Licence valid until {record?.licence_expires_on && dayText(record.licence_expires_on)}.</p>
          <div className="mt-2"><Fold key={record?.licence_expires_on} title="Correct the licence date">{licence('Save the licence again', false)}</Fold></div>
        </>}>
          <p className="px-2">Don&apos;t keep a copy or a photo of the ID or licence.</p>
          {licence('Save and continue', true)}
        </Step>
        <Step number={2} title="Sign the documents" step={step} done={record?.documents_signed_at && <p>Signed {when(record.documents_signed_at)}.</p>}>
          <ActionForm action={signDocuments} button="Save and continue" bar={false} main>
            <Keep values={{ booking: id }} />
            <Panel>
              {!booking.terms_version_id && (
                <div>
                  <Tick name="accepted_terms">The customer read and accepts the terms and conditions</Tick>
                  <Link href="/terms" target="_blank" className={textLink}>Open the terms</Link>
                </div>
              )}
              <Tick name="signed">The customer signed the paper rental documents</Tick>
              <PhotoPicker name="document_photo" kind="document" id={id} label="Photo of the signed documents (optional)" hint="Only staff can see it." max={1} />
            </Panel>
          </ActionForm>
        </Step>
        <Step number={3} title="Take the payment" step={step} done={<p>Paid {formatMoney(money.paid_pesewas)}.</p>}>
          <PaymentForm key={payments.length} booking={id} balance={money.balance_pesewas} />
          <MoneyLists payments={payments} charges={[]} />
        </Step>
        <Step number={4} title="Give the keys" step={step}>
          {money.refund_due_pesewas > 0 && <Message title={`${formatMoney(money.refund_due_pesewas)} is due back to the customer.`}><p>A superadmin records the refund.</p></Message>}
          <ActionForm action={handOver} button="Hand over the car" bar={false} main>
            <Keep values={{ booking: id }} />
            <Panel>
              <DashboardFields />
              <PhotoPicker name="photos" kind="condition" id={id} label="Photos of the car" hint="Take every side, the inside and any marks. At least one is needed. Only staff can see them." />
            </Panel>
            <p className="px-2">This starts the rental. You can&apos;t undo it.</p>
          </ActionForm>
        </Step>
      </ol>
    </StaffPage>
  );
}
