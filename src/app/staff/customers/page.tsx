import type { Metadata } from 'next';
import Form from 'next/form';
import Link from 'next/link';
import { smallButton, StaffPage } from '@/components/staff';
import { showPhone } from '@/lib/phone';
import { requireStaff, searchCustomers } from '@/lib/staff';
import { readSearch, searchQuery } from '@/lib/staff-text';

export const metadata: Metadata = { title: 'Customers' };

export default async function Customers({ searchParams }: PageProps<'/staff/customers'>) {
  await requireStaff('/staff/customers');
  const { q, page } = readSearch(await searchParams);
  const { customers, more } = await searchCustomers(q, page);
  const go = (to: number) => `/staff/customers${searchQuery({ q, page, status: '', date: '', car: '' }, to)}`;
  return (
    <StaffPage title="Customers" tab="Customers">
      <Form key={q} action="/staff/customers" className="glass flex flex-wrap gap-3 rounded-[28px] p-4">
        <label className="w-full text-sm text-soft">Name, phone or email
          <input type="search" name="q" defaultValue={q} maxLength={80} className="field mt-1" /></label>
        <button type="submit" className="pill flex-1">Search</button>
        {q && <Link href="/staff/customers" className={smallButton}>Clear</Link>}
      </Form>
      <p className="px-2 text-soft">People with an account. To find a walk-in or phone customer, search in Bookings.</p>
      {customers.length === 0 && <p role="status" className="px-2 text-lg">{q ? 'No customers match.' : 'There are no customers yet.'}</p>}
      {customers.map((customer) => (
        <Link key={customer.id} href={`/staff/customers/${customer.id}`} prefetch={false} className="glass block rounded-[28px] px-4 py-3.5">
          <span className="block break-words text-lg font-semibold underline underline-offset-4">{customer.full_name}</span>
          <span className="block">{showPhone(customer.phone)}</span>
          <span className="block break-words text-soft">{customer.email}</span>
          {customer.is_blocked && <span className="block font-semibold text-problem">Blocked from booking</span>}
        </Link>
      ))}
      {(more || page > 1) && (
        <nav aria-label="Pages" className="flex gap-3">
          {page > 1 && <Link href={go(page - 1)} className={smallButton}>Previous</Link>}
          {more && <Link href={go(page + 1)} className={smallButton}>Next</Link>}
        </nav>
      )}
    </StaffPage>
  );
}
