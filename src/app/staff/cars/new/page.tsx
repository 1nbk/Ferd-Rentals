import type { Metadata } from 'next';
import { CarForm } from '@/components/car-form';
import { StaffPage } from '@/components/staff';
import { requireStaff } from '@/lib/staff';

export const metadata: Metadata = { title: 'Add a car' };

export default async function NewCar() {
  await requireStaff('/staff/cars/new');
  return (
    <StaffPage title="Add a car" tab="Cars" back={{ href: '/staff/cars', label: 'Back to cars' }}>
      <p className="px-2">Add one entry for each real car. It stays hidden until a superadmin sets its price. You add photos next.</p>
      <CarForm />
    </StaffPage>
  );
}
