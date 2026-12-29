import Image from 'next/image';
import { recordPayment } from '@/actions/staff-rental';
import { formatMoney, typedMoney } from '@/lib/money';
import { fuelLevels } from '@/lib/rental';
import { refundText } from '@/lib/manage-text';
import type { ExtraCharge, Payment, PrivatePhoto, Refund } from '@/lib/staff';
import { chargeText, dayText, methodText, when } from '@/lib/staff-text';
import { ActionForm, Choices, Field, Pick } from './form';
import { Panel } from './simple-page';
import { Section } from './staff';
import { Keep } from './trip-form';

export const PaymentForm = ({ booking, balance }: { booking: string; balance: number }) => (
  <ActionForm action={recordPayment} button="Save payment" bar={false} main>
    <Keep values={{ booking }} />
    <Panel>
      <Field name="amount" label="Amount in GH₵" hint={`Still to pay: ${formatMoney(balance)}`} value={typedMoney(balance)} inputMode="decimal" autoComplete="off" maxLength={14} required />
      <Choices name="method" label="How did they pay?" options={Object.entries(methodText)} />
      <Field name="reference" label="Reference (optional)" hint="Such as the mobile money number for this payment." autoComplete="off" maxLength={120} />
    </Panel>
  </ActionForm>
);

/** The dashboard numbers, asked at handover and again at return. */
export const DashboardFields = ({ hint }: { hint?: string }) => (
  <>
    <Field name="mileage" label="Mileage in km" hint={hint} inputMode="numeric" autoComplete="off" maxLength={11} required />
    <Pick name="fuel" label="Fuel level" empty="Choose" options={fuelLevels} required />
  </>
);

const Voided = ({ reason }: { reason: string | null }) => <span className="block break-words">Void: {reason}</span>;
export const PaymentLine = ({ payment }: { payment: Payment }) => (
  <p>
    <strong className={payment.voided_at ? 'line-through' : ''}>{formatMoney(payment.amount_pesewas)}</strong> by {methodText[payment.method].toLowerCase()}
    <span className="block text-soft">{when(payment.recorded_at)}, {payment.profiles?.full_name ?? 'Staff'}</span>
    {payment.reference && <span className="block break-words">{payment.reference}</span>}
    {payment.voided_at && <Voided reason={payment.void_reason} />}
  </p>
);
export const RefundLine = ({ refund }: { refund: Refund }) => (
  <p>
    <strong className={refund.voided_at ? 'line-through' : ''}>{formatMoney(refund.amount_pesewas)}</strong> by {methodText[refund.method].toLowerCase()}, {refundText[refund.kind].toLowerCase()}
    <span className="block text-soft">{dayText(refund.refunded_on)}, {refund.profiles?.full_name ?? 'Staff'}</span>
    <span className="block break-words">{refund.reason}</span>
    {refund.voided_at && <Voided reason={refund.void_reason} />}
  </p>
);

export function MoneyLists({ payments, refunds = [], charges }: { payments: Payment[]; refunds?: Refund[]; charges: ExtraCharge[] }) {
  const list = 'glass divide-y divide-line rounded-[28px] px-5 py-1';
  return (
    <>
      {payments.length > 0 && (
        <Section title="Payments">
          <ul className={list}>
            {payments.map((payment) => <li key={payment.id} className="py-3"><PaymentLine payment={payment} /></li>)}
          </ul>
        </Section>
      )}
      {refunds.length > 0 && (
        <Section title="Refunds"><ul className={list}>{refunds.map((refund) => <li key={refund.id} className="py-3"><RefundLine refund={refund} /></li>)}</ul></Section>
      )}
      {charges.length > 0 && (
        <Section title="Extra charges">
          <ul className={list}>
            {charges.map((charge) => (
              <li key={charge.id} className="py-3">
                <strong>{formatMoney(charge.amount_pesewas)}</strong> {chargeText(charge)}
                <span className="block text-soft">{when(charge.created_at)}</span>
                {charge.note && <span className="block break-words">{charge.note}</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}

const stages = { document: 'Signed documents', handover: 'At handover', return: 'At return' };
/** Private photos. They load only when this part of the page is opened. */
export const PrivatePhotos = ({ photos }: { photos: PrivatePhoto[] }) => (['document', 'handover', 'return'] as const).map((stage) => {
  const some = photos.filter((photo) => photo.stage === stage);
  return some.length > 0 && (
    <div key={stage}>
      <p className="px-2 font-semibold">{stages[stage]}</p>
      <ul className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {some.map((photo, index) => (
          <li key={photo.url}>
            <a href={photo.url} target="_blank" rel="noreferrer" className="block rounded-3xl">
              <Image src={photo.url} alt={`${stages[stage]}, photo ${index + 1}. Opens larger.`} width={400} height={400} unoptimized className="aspect-square w-full rounded-3xl object-cover" />
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
});
