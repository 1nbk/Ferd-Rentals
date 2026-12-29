import type { Metadata } from 'next';
import { currentProfile } from '@/lib/account';
import { requireStaff } from '@/lib/staff';

export const metadata: Metadata = { title: 'Staff', robots: { index: false } };

/**
 * Stops customers before anything loads. Each page checks again, because layouts don't run on every visit.
 * Visitors go on to the page, which knows where to send them back to after they sign in.
 */
export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  if (await currentProfile()) await requireStaff();
  return children;
}
