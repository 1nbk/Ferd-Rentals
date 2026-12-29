import type { Metadata } from 'next';
import Form from 'next/form';
import Link from 'next/link';
import { BookingCard, smallButton, StaffPage } from '@/components/staff';
import { loadCarNames, requireStaff, searchBookings } from '@/lib/staff';
import { carNames, readSearch, searchQuery, staffStatus, when } from '@/lib/staff-text';

export const metadata: Metadata = { title: 'Bookings' };

export default async function Bookings({ searchParams }: PageProps<'/staff/bookings'>) {
  await requireStaff('/staff/bookings');
  const search = readSearch(await searchParams);
  const [{ bookings, more }, cars] = await Promise.all([searchBookings(search), loadCarNames()]);
  const filtered = !!searchQuery(search, 1);
  const label = 'min-w-0 text-sm text-soft';
  return (
    <StaffPage title="Bookings" tab="Bookings">
      <Form key={searchQuery(search, 1)} action="/staff/bookings" className="glass grid grid-cols-2 gap-3 rounded-[28px] p-4">
        <label className={`${label} col-span-2`}>Name, phone, email or reference
          <input type="search" name="q" defaultValue={search.q} maxLength={80} className="field mt-1" /></label>
        <label className={label}>Status
          <select name="status" defaultValue={search.status} className="field mt-1">
            <option value="">Any status</option>
            {Object.entries(staffStatus).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
          </select></label>
        <label className={label}>Date
          <input type="date" name="date" defaultValue={search.date} className="field mt-1" /></label>
        <label className={`${label} col-span-2`}>Car
          <select name="car" defaultValue={search.car} className="field mt-1">
            <option value="">Any car</option>
            {carNames(cars).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select></label>
        <button type="submit" className={`pill ${filtered ? '' : 'col-span-2'}`}>Search</button>
        {filtered && <Link href="/staff/bookings" className={smallButton}>Clear</Link>}
      </Form>
      {bookings.length === 0 && <p role="status" className="px-2 text-lg">{filtered ? 'No bookings match.' : 'There are no bookings yet.'}</p>}
      {bookings.map((booking) => (
        <BookingCard key={booking.id} booking={booking}
          line={<><strong className="text-ink">{staffStatus[booking.status]}</strong><br />{when(booking.pickup_at)} to {when(booking.return_at)}</>} />
      ))}
      {(more || search.page > 1) && (
        <nav aria-label="Pages" className="flex gap-3">
          {search.page > 1 && <Link href={`/staff/bookings${searchQuery(search, search.page - 1)}`} className={smallButton}>Previous</Link>}
          {more && <Link href={`/staff/bookings${searchQuery(search, search.page + 1)}`} className={smallButton}>Next</Link>}
        </nav>
      )}
    </StaffPage>
  );
}
