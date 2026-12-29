import { Field } from './form';

type Values = { pickup_place?: string | null; pickup_landmark?: string | null; pickup_map_url?: string | null; return_place?: string | null };

/** Where the car changes hands, as agreed on the call. */
export const PlaceFields = ({ values = {}, notes }: { values?: Values; notes?: string | null }) => (
  <>
    <Field name="pickup_place" label="Pickup place" hint="As agreed with the customer. They will see it." value={values.pickup_place ?? ''} maxLength={200} required />
    <Field name="landmark" label="Landmark (optional)" value={values.pickup_landmark ?? ''} maxLength={200} />
    <Field name="map_url" label="Map link (optional)" hint="Starts with https://" type="url" value={values.pickup_map_url ?? ''} maxLength={500} />
    <Field name="return_place" label="Return place (optional)" hint="Leave empty if it is the pickup place."
      value={values.return_place && values.return_place !== values.pickup_place ? values.return_place : ''} maxLength={200} />
    <Field name="staff_notes" label="Staff notes (optional)" hint="Only staff see these." value={notes ?? ''} maxLength={1000} />
  </>
);
