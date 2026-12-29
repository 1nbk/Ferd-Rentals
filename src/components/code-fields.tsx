import { sendNewCode } from '@/actions/account';
import { senders } from '@/lib/messages/send';
import { ActionForm, Field } from './form';
import { Message } from './message';
import { Keep } from './trip-form';

/** Shown until a real email service is connected, so nobody waits for an email that isn't coming. */
export const TestModeNote = () => senders().testMode && (
  <Message title="Test mode: no email is sent.">
    <p>The code is saved on the computer that runs this website. Run <strong className="text-ink">npm run messages</strong> there and use the newest code.</p>
  </Message>
);

export const CodeField = () => (
  <Field name="code" label="Code" hint="It can take a minute to arrive. Check your spam folder too." inputMode="numeric"
    autoComplete="one-time-code" maxLength={14} required />
);

export const NewCode = ({ purpose }: { purpose: 'signup' | 'recovery' }) => (
  <ActionForm action={sendNewCode} button="Send a new code" bar={false}><Keep values={{ purpose }} /></ActionForm>
);
