import { saveCar } from '@/actions/staff-cars';
import type { StaffCar } from '@/lib/staff';
import { ActionForm, Area, Field, Pick, Tick } from './form';
import { Panel } from './simple-page';
import { Keep } from './trip-form';

/** Adds a car, or edits one. There is no price here, because only a superadmin sets it. */
export function CarForm({ car }: { car?: StaffCar }) {
  const text = { autoComplete: 'off', maxLength: 60 } as const;
  return (
    <ActionForm action={saveCar} button={car ? 'Save changes' : 'Add this car'} bar={false} main>
      <Keep values={{ car: car?.id ?? '', can_show: car?.daily_price_pesewas ? 'yes' : '' }} />
      <Panel>
        <Field name="make" label="Make" hint="Such as Toyota" value={car?.make} required {...text} />
        <Field name="model" label="Model" hint="Such as Corolla" value={car?.model} required {...text} />
        <div className="grid grid-cols-2 gap-3">
          <Field name="year" label="Year" value={car?.year ? String(car.year) : ''} inputMode="numeric" {...text} maxLength={4} />
          <Field name="seats" label="Seats" value={car?.seats ? String(car.seats) : ''} inputMode="numeric" {...text} maxLength={2} />
        </div>
        <Field name="car_type" label="Type" hint="Such as Saloon, SUV or Pickup" value={car?.car_type ?? ''} {...text} />
        <Pick name="transmission" label="Gearbox" value={car?.transmission ?? ''} empty="Not known yet" options={[['automatic', 'Automatic'], ['manual', 'Manual']]} />
        <Area name="features" label="Features" hint="One on each line, such as Air conditioning." value={car?.features.join('\n')} rows={4} />
        <Area name="description" label="Description (optional)" value={car?.description ?? ''} />
      </Panel>
      <Panel>
        <Field name="number_plate" label="Number plate" hint="Only staff see this." value={car?.car_private?.number_plate ?? ''} {...text} maxLength={20} />
        <Area name="staff_notes" label="Staff notes (optional)" hint="Only staff see these." value={car?.car_private?.staff_notes ?? ''} />
      </Panel>
      <Panel>
        <Tick name="confirmed" ticked={!!car && !car.has_sample_details}>These details are correct for this car. Until you tick this, customers see them labelled as samples.</Tick>
        {car?.daily_price_pesewas && <Tick name="shown" ticked={!car.is_hidden}>Show this car to customers</Tick>}
      </Panel>
    </ActionForm>
  );
}
