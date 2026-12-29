import type { Metadata } from 'next';
import Link from 'next/link';
import { StaffPage } from '@/components/staff';
import { requireSuperadmin } from '@/lib/manage';

export const metadata: Metadata = { title: 'Manage' };

const places = [
  ['prices', 'Prices', 'The daily price of each car'],
  ['income', 'Income', 'Money taken, refunds, and what is still to settle'],
  ['people', 'Staff', 'Add or remove admins and superadmins'],
  ['settings', 'Settings', 'Phone numbers, opening hours and booking rules'],
  ['terms', 'Terms and conditions', 'Publish a new version, and see old ones'],
  ['activity', 'Activity log', 'Who did what, and when'],
];

export default async function Manage() {
  await requireSuperadmin();
  return (
    <StaffPage title="Manage" tab="Manage">
      <p className="px-2 text-soft">Only superadmins see this. To record a refund or correct a payment, open the booking.</p>
      <ul className="space-y-3">
        {places.map(([path, name, about]) => (
          <li key={path}>
            <Link href={`/staff/manage/${path}`} prefetch={false} className="glass block rounded-[28px] px-5 py-3.5">
              <span className="block text-lg font-semibold underline underline-offset-4">{name}</span>
              <span className="block text-soft">{about}</span>
            </Link>
          </li>
        ))}
      </ul>
    </StaffPage>
  );
}
