import type { Metadata } from 'next';
import { correctPayment, recordRefund, voidPayment, voidRefund } from '@/actions/superadmin';
import { ActionForm, Choices, Field } from '@/components/form';
import { Panel, Rows } from '@/components/simple-page';
import { Fold, Section, StaffPage } from '@/components/staff';
import { PaymentLine, RefundLine } from '@/components/staff-rental';
import { Keep } from '@/components/trip-form';
import { requireSuperadmin } from '@/lib/manage';
import { formatMoney, typedMoney } from '@/lib/money';
import { loadMoney, loadRental, loadStaffBooking } from '@/lib/staff';
import { methodText, staffStatus } from '@/lib/staff-text';

export const metadata: Metadata = { title: 'Refunds and corrections' };

export default async function MoneyPage({ params }: PageProps<'/staff/bookings/[id]/money'>) {
  const { id } = await params;
  await requireSuperadmin(`/staff/bookings/${encodeURIComponent(id)}/money`);
  const booking = await loadStaffBooking(id);
  const [money, { payments, refunds }] = await Promise.all([loadMoney(id), loadRental(id, null)]);
  const left = money.paid_pesewas - money.refunded_pesewas;
  const due = money.refund_due_pesewas;
  const reason = <Field name="reason" label="Reason" hint="Only staff see this." maxLength={300} required />;
  const amount = (value: number) => <Field name="amount" label="Amount in GH₵" value={value ? typedMoney(value) : ''} inputMode="decimal" autoComplete="off" maxLength={14} required />;
  const methods = Object.entries(methodText);
  return (
    <StaffPage title="Refunds and corrections" back={{ href: `/staff/bookings/${id}`, label: 'Back to the booking' }}>
      <Rows rows={[
        ['Booking', booking.reference], ['Customer', booking.customer_name], ['Status', staffStatus[booking.status]],
        ['Paid', formatMoney(money.paid_pesewas)], ['Refunded', formatMoney(money.refunded_pesewas)], ['Due back to customer', formatMoney(due)],
      ]} />
      <Section title="Payments" count={payments.length} empty="No payments yet.">
        {payments.map((payment) => (
          <div key={payment.id} className="glass space-y-3 rounded-[28px] px-4 py-3.5">
            <PaymentLine payment={payment} />
            {!payment.voided_at && (
              <>
                <Fold title="Correct it">
                  <p className="px-2">Use this if it was typed wrong. The old entry stays on record as void.</p>
                  <ActionForm action={correctPayment} button="Save the correction" bar={false}>
                    <Keep values={{ payment: payment.id }} />
                    {amount(payment.amount_pesewas)}
                    <Choices name="method" label="How did they pay?" value={payment.method} options={methods} />
                    <Field name="reference" label="Reference (optional)" value={payment.reference ?? ''} autoComplete="off" maxLength={120} />
                    {reason}
                  </ActionForm>
                </Fold>
                <Fold title="Void it">
                  <p className="px-2">Use this if the payment never happened. If you gave money back, record a refund instead.</p>
                  <ActionForm action={voidPayment} button="Void this payment" bar={false}><Keep values={{ payment: payment.id }} />{reason}</ActionForm>
                </Fold>
              </>
            )}
          </div>
        ))}
      </Section>
      {payments.length > 0 && (
        <Section title="Refunds" count={refunds.length} empty="No refunds yet.">
          {refunds.map((refund) => (
            <div key={refund.id} className="glass space-y-3 rounded-[28px] px-4 py-3.5">
              <RefundLine refund={refund} />
              {!refund.voided_at && (
                <Fold title="Void it">
                  <p className="px-2">Use this if the refund never happened. It stays on record as void.</p>
                  <ActionForm action={voidRefund} button="Void this refund" bar={false}><Keep values={{ refund: refund.id }} />{reason}</ActionForm>
                </Fold>
              )}
            </div>
          ))}
        </Section>
      )}
      {left > 0 && (
        <>
          <h2 className="px-2 pt-3 text-[21px] font-semibold tracking-[-0.02em]">Record a refund</h2>
          <p className="px-2">This doesn&apos;t send money. Pay the customer first, then record it here.</p>
          <ActionForm key={`${refunds.length}/${left}`} action={recordRefund} button="Save refund" bar={false} main>
            <Keep values={{ booking: id }} />
            <Panel>
              <Choices name="kind" label="Type of refund" value={due > 0 ? 'due_back' : undefined}
                options={[...(due > 0 ? [['due_back', `Money due back (up to ${formatMoney(due)})`] as [string, string]] : []), ['goodwill', `Goodwill (up to ${formatMoney(left)})`]]} />
              <p className="text-[15px] text-soft">Goodwill is a gift. The customer still counts as having paid in full.</p>
              {amount(due)}
              <Choices name="method" label="How did you pay it back?" options={methods} />
              <Field name="date" label="Day you paid it back" type="date" value={new Date().toISOString().slice(0, 10)} max={new Date().toISOString().slice(0, 10)} required />
              {reason}
            </Panel>
          </ActionForm>
        </>
      )}
    </StaffPage>
  );
}
