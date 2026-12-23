import { sendNewCode } from '@/actions/account';
import { ActionForm, Field } from './form';
import { Keep } from './trip-form';

export const CodeField = () => (
  <Field name="code" label="Code" hint="It can take a minute to arrive. Check your spam folder too." inputMode="numeric"
    autoComplete="one-time-code" maxLength={14} required />
);

export const NewCode = ({ purpose }: { purpose: 'signup' | 'recovery' }) => (
  <ActionForm action={sendNewCode} button="Send a new code" bar={false}><Keep values={{ purpose }} /></ActionForm>
);
