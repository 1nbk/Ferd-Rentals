import type { Metadata } from 'next';
import { saveSettings } from '@/actions/superadmin';
import { ActionForm, Field } from '@/components/form';
import { Panel } from '@/components/simple-page';
import { StaffPage } from '@/components/staff';
import { loadAllSettings, requireSuperadmin } from '@/lib/manage';
import { settingFields } from '@/lib/manage-text';

export const metadata: Metadata = { title: 'Settings' };

export default async function SettingsPage() {
  await requireSuperadmin('/staff/manage/settings');
  const now = settingFields(await loadAllSettings());
  const field = (name: string, label: string, hint?: string, input: Partial<React.ComponentProps<typeof Field>> = {}) =>
    <Field name={name} label={label} hint={hint} value={now[name]} autoComplete="off" maxLength={20} {...input} />;
  const number = { inputMode: 'decimal', required: true } as const;
  const clock = { type: 'time', required: true } as const;
  return (
    <StaffPage title="Settings" tab="Manage" back={{ href: '/staff/manage', label: 'Back to Manage' }}>
      <ActionForm action={saveSettings} button="Save settings" bar={false} main>
        <Panel>
          {field('phone', 'Business phone', 'Customers call this. While it is empty, they see no call button.', { type: 'tel' })}
          {field('whatsapp', 'Business WhatsApp', 'While it is empty, customers see no WhatsApp button.', { type: 'tel' })}
        </Panel>
        <Panel>
          {([['pickup', 'Pickups'], ['return', 'Planned returns']] as const).map(([kind, label]) => (
            <fieldset key={kind} className="grid min-w-0 grid-cols-2 gap-3">
              <legend className="mb-1.5 font-semibold">{label}</legend>
              {field(`${kind}_opens`, 'From', undefined, clock)}
              {field(`${kind}_closes`, 'Until', undefined, clock)}
            </fieldset>
          ))}
        </Panel>
        <Panel>
          {field('notice', 'Notice for online requests, in hours', "Staff bookings don't need notice.", number)}
          {field('expiry', 'Hours before a request expires', 'If nobody confirms it. It also expires at pickup time.', number)}
          {field('gap', 'Hours between two rentals of a car', 'Time to clean and check it. Bookings already made keep their gap.', number)}
          {field('max_pending', 'Requests a customer can have waiting', undefined, { inputMode: 'numeric', required: true })}
          {field('late_charge', 'Late return charge in GH₵ (optional)', 'Staff see it when a car comes back, and add it themselves. Customers never see it here.', { inputMode: 'decimal' })}
        </Panel>
      </ActionForm>
    </StaffPage>
  );
}
