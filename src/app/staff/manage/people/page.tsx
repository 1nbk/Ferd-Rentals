import type { Metadata } from 'next';
import { addStaff, changeRole } from '@/actions/superadmin';
import { ActionForm, Choices, Field } from '@/components/form';
import { Panel } from '@/components/simple-page';
import { Fold, StaffPage } from '@/components/staff';
import { Keep } from '@/components/trip-form';
import { loadStaffMembers, requireSuperadmin } from '@/lib/manage';
import { showPhone } from '@/lib/phone';
import { roleText } from '@/lib/manage-text';

export const metadata: Metadata = { title: 'Staff' };

export default async function People() {
  const me = await requireSuperadmin('/staff/manage/people');
  const people = await loadStaffMembers();
  return (
    <StaffPage title="Staff" tab="Manage" back={{ href: '/staff/manage', label: 'Back to Manage' }}>
      <p className="px-2">Admins run bookings and cars. Superadmins can also change prices, refunds, settings and staff.</p>
      {people.map((person) => (
        <section key={person.id} className="glass rounded-[28px] px-4 py-3.5">
          <h2 className="break-words text-lg font-semibold">{person.full_name}</h2>
          <p>{roleText[person.role]}{person.id === me.id && ' (you)'}</p>
          <p className="break-words text-soft">{person.email}<br />{showPhone(person.phone)}</p>
          {person.id === me.id ? <p className="mt-1 text-[15px] text-soft">Only another superadmin can change your role.</p> : (
            <div className="mt-3">
              <Fold key={person.role} title="Change role">
                <ActionForm action={changeRole} button="Save role" bar={false}>
                  <Keep values={{ user: person.id }} />
                  <Choices name="role" label="Role" value={person.role} options={[['admin', 'Admin'], ['superadmin', 'Superadmin'], ['customer', 'Customer (remove from staff)']]} />
                </ActionForm>
              </Fold>
            </div>
          )}
        </section>
      ))}
      <h2 className="px-2 pt-3 text-[21px] font-semibold tracking-[-0.02em]">Add someone</h2>
      <p className="px-2">They need an account first. Ask them to sign up on the website, then enter their email address here.</p>
      <ActionForm key={people.length} action={addStaff} button="Add to staff" bar={false} main>
        <Panel>
          <Field name="email" label="Their email address" type="email" autoComplete="off" required />
          <Choices name="role" label="Role" options={[['admin', 'Admin'], ['superadmin', 'Superadmin']]} />
        </Panel>
      </ActionForm>
    </StaffPage>
  );
}
