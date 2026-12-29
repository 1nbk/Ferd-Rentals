import { setPrice } from '@/actions/superadmin';
import { typedMoney } from '@/lib/money';
import { ActionForm, Field } from './form';
import { Keep } from './trip-form';

/** For superadmins only. The first price also shows the car to customers. */
export const PriceForm = ({ car, price }: { car: string; price: number | null }) => (
  <ActionForm action={setPrice} button="Save price" bar={false}>
    <Keep values={{ car }} />
    <Field name="price" label="Price a day in GH₵" hint={price ? undefined : 'Saving the first price also shows this car to customers.'}
      value={price ? typedMoney(price) : ''} inputMode="decimal" autoComplete="off" maxLength={14} required />
  </ActionForm>
);
