import type { Metadata } from 'next';
import { PriceForm } from '@/components/price-form';
import { StaffPage } from '@/components/staff';
import { requireSuperadmin } from '@/lib/manage';
import { loadStaffCars } from '@/lib/staff';
import { carNames } from '@/lib/staff-text';

export const metadata: Metadata = { title: 'Prices' };

export default async function Prices() {
  await requireSuperadmin('/staff/manage/prices');
  const cars = await loadStaffCars();
  const names = new Map(carNames(cars));
  return (
    <StaffPage title="Prices" tab="Manage" back={{ href: '/staff/manage', label: 'Back to Manage' }}>
      <p className="px-2">A new price counts for new bookings. Bookings already made keep their price.</p>
      {cars.length === 0 && <p className="px-2 text-lg">There are no cars yet.</p>}
      {/* Cars without a price come first, because customers can't see them yet. */}
      {cars.toSorted((a, b) => Number(!!a.daily_price_pesewas) - Number(!!b.daily_price_pesewas)).map((car) => (
        <section key={car.id} className="glass space-y-3 rounded-[28px] px-4 py-4">
          <h2 className="text-lg font-semibold">{names.get(car.id)}{car.is_hidden && <span className="block text-[15px] font-normal text-soft">Hidden from customers</span>}</h2>
          <PriceForm car={car.id} price={car.daily_price_pesewas} />
        </section>
      ))}
    </StaffPage>
  );
}
