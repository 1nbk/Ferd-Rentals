import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { archiveCar } from '@/actions/superadmin';
import { addCarPhotos, removeCarPhoto, showPhotoFirst } from '@/actions/staff-cars';
import { CarForm } from '@/components/car-form';
import { ActionForm, Field } from '@/components/form';
import { Message } from '@/components/message';
import { PhotoPicker } from '@/components/photo-picker';
import { PriceForm } from '@/components/price-form';
import { Panel, Rows } from '@/components/simple-page';
import { Fold, Section, smallButton, StaffPage } from '@/components/staff';
import { Keep } from '@/components/trip-form';
import { formatMoney } from '@/lib/money';
import { loadStaffCars, requireStaff } from '@/lib/staff';

export const metadata: Metadata = { title: 'Car' };

export default async function CarPage({ params, searchParams }: PageProps<'/staff/cars/[id]'>) {
  const { id } = await params;
  const boss = (await requireStaff(`/staff/cars/${encodeURIComponent(id)}`)).role === 'superadmin';
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  const [car] = await loadStaffCars(id);
  if (!car) notFound();
  const { added } = await searchParams;
  const sample = car.photos.some((photo) => photo.is_sample);
  return (
    <StaffPage title={`${car.make} ${car.model}`} tab="Cars" back={{ href: '/staff/cars', label: 'Back to cars' }}>
      {added && <Message title="Car added. Now add its photos." />}
      {car.archived_at && <Message title="This car is archived. It can't be booked or changed." />}
      <Rows rows={[
        ['Price', car.daily_price_pesewas ? `${formatMoney(car.daily_price_pesewas)} a day` : boss ? 'Not set yet' : 'Not set. A superadmin sets it.'],
        ['Customers', car.is_hidden || car.archived_at ? "Can't see this car" : 'Can see this car'],
      ]} />
      <div className="flex gap-2.5">
        <Link href={`/staff/calendar?car=${id}`} className={smallButton}>Calendar</Link>
        <Link href={`/staff/bookings?car=${id}`} className={smallButton}>Bookings</Link>
      </div>
      {!car.archived_at && (
        <>
          {boss && <Fold title={car.daily_price_pesewas ? 'Change the price' : 'Set the price'} open={!car.daily_price_pesewas}><Panel><PriceForm car={id} price={car.daily_price_pesewas} /></Panel></Fold>}
          <Section title="Photos" count={car.photos.length} empty="No photos yet.">
            <ul className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2">
              {car.photos.map((photo, index) => (
                <li key={photo.id} className="glass space-y-2 rounded-[28px] p-2.5">
                  <Image src={photo.src} alt={photo.alt_text} width={640} height={400} sizes="(min-width: 480px) 340px, 92vw" className="aspect-[16/10] w-full rounded-[20px] object-cover" />
                  <p className="px-2 font-semibold">{photo.is_sample ? 'Sample photo, not this car' : 'Real photo'}{index === 0 && car.photos.length > 1 && <span className="block font-normal text-soft">Shown first</span>}</p>
                  {index > 0 && <ActionForm action={showPhotoFirst} button="Show first" bar={false}><Keep values={{ car: id, photo: photo.id }} /></ActionForm>}
                  <Fold title="Delete photo"><ActionForm action={removeCarPhoto} button="Yes, delete it" bar={false}><Keep values={{ photo: photo.id }} /></ActionForm></Fold>
                </li>
              ))}
            </ul>
          </Section>
          <ActionForm key={car.photos.map((photo) => photo.id).join()} action={addCarPhotos} button="Save photos" bar={false}>
            <Keep values={{ car: id }} />
            <Panel>
              <PhotoPicker name="photos" kind="car" id={id} max={10} label={sample ? 'Replace the sample photos' : 'Add photos'}
                hint="Use your own photos of this exact car. Hold the phone sideways and use bright daylight. Customers see these." />
              <Field name="alt" label="What do they show? (optional)" hint="For people who can't see the photo, such as: silver Toyota Corolla, front." maxLength={200} />
            </Panel>
          </ActionForm>
          <h2 className="px-2 pt-3 text-[21px] font-semibold tracking-[-0.02em]">Details</h2>
          <CarForm car={car} />
          {boss && (
            <Fold title="Archive this car">
              <p className="px-2">Use this when you no longer own it. Past bookings stay. You can&apos;t undo this. To take it off the website for a while, hide it instead.</p>
              <ActionForm action={archiveCar} button="Yes, archive this car" bar={false}><Keep values={{ car: id }} /></ActionForm>
            </Fold>
          )}
        </>
      )}
    </StaffPage>
  );
}
