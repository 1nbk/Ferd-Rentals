import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { recordReturn } from '@/actions/staff-rental';
import { ActionForm, Area, Field } from '@/components/form';
import { Message } from '@/components/message';
import { PhotoPicker } from '@/components/photo-picker';
import { Panel, Rows } from '@/components/simple-page';
import { carName, StaffPage } from '@/components/staff';
import { DashboardFields } from '@/components/staff-rental';
import { Keep } from '@/components/trip-form';
import { formatMoney } from '@/lib/money';
import { fuelText, mileageText } from '@/lib/rental';
import { loadHistory, loadLateCharge, loadMoney, loadStaffBooking, requireStaff } from '@/lib/staff';
import { when } from '@/lib/staff-text';

export const metadata: Metadata = { title: 'Return' };

export default async function ReturnPage({ params }: PageProps<'/staff/bookings/[id]/return'>) {
  const { id } = await params;
  await requireStaff(`/staff/bookings/${encodeURIComponent(id)}/return`);
  const booking = await loadStaffBooking(id);
  if (booking.status !== 'active') redirect(`/staff/bookings/${id}`);
  const [{ record }, money, lateCharge] = await Promise.all([loadHistory(id), loadMoney(id), loadLateCharge()]);
  const now = new Date().toISOString();
  const late = booking.return_at < now;
  const amount = { inputMode: 'decimal', autoComplete: 'off', maxLength: 14 } as const;
  return (
    <StaffPage title="Return" back={{ href: `/staff/bookings/${id}`, label: 'Back to the booking' }}>
      {late && <Message title={`Late. It was due ${when(booking.return_at)}.`}>{money.next_booking_affected && <p>This affects the next booking for this car.</p>}</Message>}
      <Rows rows={[
        ['Customer', booking.customer_name], ['Car', carName(booking)],
        ...(record?.handed_over_at ? [['Handed over', when(record.handed_over_at)]] as [string, string][] : []),
        ...(record?.mileage_out != null && record.fuel_out_percent != null ? [['Left with', `${mileageText(record.mileage_out)}, fuel ${fuelText(record.fuel_out_percent)}`]] as [string, string][] : []),
        ...(money.balance_pesewas > 0 ? [['Not paid yet', formatMoney(money.balance_pesewas)]] as [string, string][] : []),
      ]} />
      <ActionForm action={recordReturn} button="Save the return" bar={false} main>
        <Keep values={{ booking: id }} />
        <Panel>
          <fieldset className="grid min-w-0 grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] gap-3">
            <legend className="mb-1.5 font-semibold">When did the car come back?</legend>
            <Field name="date" label="Date" type="date" value={now.slice(0, 10)} max={now.slice(0, 10)} required />
            <Field name="time" label="Time" type="time" value={now.slice(11, 16)} required />
          </fieldset>
          <DashboardFields hint={record?.mileage_out != null ? `It was ${mileageText(record.mileage_out)} at handover.` : undefined} />
          <PhotoPicker name="photos" kind="condition" id={id} label="Photos of the car (optional)" hint="Only staff can see them." />
        </Panel>
        <Panel>
          <Area name="damage_notes" label="Damage (optional)" hint="Leave empty if there is none." />
          <Field name="damage_charge" label="Damage charge in GH₵ (optional)" {...amount} />
          <Field name="late_charge" label="Late charge in GH₵ (optional)" {...amount}
            hint={lateCharge ? `The late charge in the settings is ${formatMoney(lateCharge)}.` : 'No standard late charge is set yet.'} />
          <Field name="other_charge" label="Other charge in GH₵ (optional)" {...amount} />
          <Field name="other_note" label="What is the other charge for?" maxLength={300} />
        </Panel>
        <p className="px-2">This ends the rental. You can&apos;t undo it. You can still add charges and payments afterwards.</p>
      </ActionForm>
    </StaffPage>
  );
}
