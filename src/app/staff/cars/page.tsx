import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { StaffPage } from '@/components/staff';
import { formatMoney } from '@/lib/money';
import { loadStaffCars, requireStaff } from '@/lib/staff';

export const metadata: Metadata = { title: 'Cars' };

export default async function Cars() {
  await requireStaff('/staff/cars');
  const cars = await loadStaffCars();
  return (
    <StaffPage title="Cars" tab="Cars">
      <Link href="/staff/cars/new" className="pill w-full">Add a car</Link>
      {cars.length === 0 && <p className="px-2 text-lg">There are no cars yet.</p>}
      {cars.map((car) => {
        const photo = car.photos[0];
        const notes = [car.is_hidden && 'Hidden from customers', car.has_sample_details && 'Sample details',
          !photo ? 'No photo' : car.photos.some((one) => one.is_sample) && 'Sample photo'].filter(Boolean);
        return (
          <Link key={car.id} href={`/staff/cars/${car.id}`} prefetch={false} className="glass flex items-center gap-4 rounded-[28px] p-3.5">
            {photo ? <Image src={photo.src} alt="" width={96} height={72} sizes="96px" className="h-18 w-24 flex-none rounded-2xl object-cover" />
              : <span aria-hidden="true" className="h-18 w-24 flex-none rounded-2xl border border-line" />}
            <span className="min-w-0 break-words">
              <span className="block text-lg font-semibold underline underline-offset-4">{car.make} {car.model}</span>
              {car.car_private?.number_plate && <span className="block">{car.car_private.number_plate}</span>}
              <span className="block">{car.daily_price_pesewas ? `${formatMoney(car.daily_price_pesewas)} a day` : 'No price yet'}</span>
              {notes.length > 0 && <span className="block text-[15px] text-soft">{notes.join('. ')}</span>}
            </span>
          </Link>
        );
      })}
    </StaffPage>
  );
}
