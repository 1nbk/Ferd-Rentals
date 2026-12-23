'use client';

import { createContext, startTransition, useActionState, useContext, useEffect, useId, useRef } from 'react';
import type { FormState } from '@/lib/forms';

const Answers = createContext<FormState>({});
export type FormAction = (state: FormState, form: FormData) => Promise<FormState>;

/** Shows problems beside the fields. Works without JavaScript too. */
export function ActionForm({ action, button, bar = true, beside, children }: {
  action: FormAction; button: string; bar?: boolean; beside?: React.ReactNode; children?: React.ReactNode;
}) {
  const [state, send, busy] = useActionState(action, {});
  const form = useRef<HTMLFormElement>(null);
  const note = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const wrong = form.current?.querySelector<HTMLElement>('[aria-invalid=true]');
    if (wrong) wrong.focus();
    else if (state.message) note.current?.scrollIntoView({ block: 'nearest' });
  }, [state]);
  const submit = (
    <button type="submit" aria-disabled={busy} className={`${bar ? 'pill' : 'glass min-h-[54px] cursor-pointer rounded-[27px] px-6 text-[17px] font-semibold'} ${beside ? '' : 'w-full'} ${busy ? 'opacity-70' : ''}`}>
      {busy ? 'Please wait' : button}
    </button>
  );
  return (
    <form ref={form} action={send} className="space-y-4" onSubmit={(event) => {
      // Sending it this way keeps what was typed if there is a problem.
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      if (!busy) startTransition(() => send(data));
    }}>
      <Answers value={state}>{children}</Answers>
      <div ref={note} role={state.done ? 'status' : 'alert'}>
        {state.message && <p className="glass rounded-3xl px-5 py-3.5 text-lg font-semibold">{state.message}</p>}
      </div>
      {bar ? <div className={`bottom-bar glass-float ${beside ? '' : 'pl-2.5'}`}>{beside}{submit}</div> : submit}
    </form>
  );
}

function Problem({ id, text }: { id: string; text?: string }) {
  return text ? <p id={id} className="mt-1.5 font-semibold text-problem">{text}</p> : null;
}

export function Field({ name, label, hint, value, ...input }: {
  name: string; label: string; hint?: string; value?: string;
} & Omit<React.ComponentProps<'input'>, 'defaultValue' | 'className' | 'id'>) {
  const { errors, values } = useContext(Answers);
  const id = useId();
  const error = errors?.[name];
  return (
    <div>
      <label htmlFor={id} className="block font-semibold">{label}</label>
      {hint && <p id={`${id}-hint`} className="text-[15px] text-soft">{hint}</p>}
      <input id={id} name={name} defaultValue={values?.[name] ?? value} aria-invalid={error ? true : undefined}
        aria-describedby={[hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined}
        {...input} className="field mt-1.5" />
      <Problem id={`${id}-error`} text={error} />
    </div>
  );
}

/** A box to tick, never ticked in advance unless `ticked` is set. */
export function Tick({ name, ticked = false, required, children }: {
  name: string; ticked?: boolean; required?: boolean; children: React.ReactNode;
}) {
  const { errors, values } = useContext(Answers);
  const id = useId();
  return (
    <div>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 py-1">
        <input type="checkbox" name={name} required={required} defaultChecked={values ? values[name] === 'on' : ticked}
          aria-invalid={errors?.[name] ? true : undefined} aria-describedby={errors?.[name] ? id : undefined}
          className="tick rounded-md" />
        <span>{children}</span>
      </label>
      <Problem id={id} text={errors?.[name]} />
    </div>
  );
}

export function BirthField() {
  const { errors, values } = useContext(Answers);
  const id = useId();
  const parts = [['birth_day', 'Day', 2, 'bday-day'], ['birth_month', 'Month', 2, 'bday-month'], ['birth_year', 'Year', 4, 'bday-year']] as const;
  return (
    <fieldset aria-describedby={errors?.birth ? `${id}-error` : undefined}>
      <legend className="font-semibold">Date of birth</legend>
      <p className="text-[15px] text-soft">You must be at least 18.</p>
      <div className="mt-1.5 grid grid-cols-[1fr_1fr_1.4fr] gap-3">
        {parts.map(([name, label, length, fill]) => (
          <label key={name} className="text-sm text-soft">{label}
            <input name={name} inputMode="numeric" pattern="[0-9]*" maxLength={length} autoComplete={fill} required
              defaultValue={values?.[name]} aria-invalid={errors?.birth ? true : undefined} className="field mt-1" />
          </label>
        ))}
      </div>
      <Problem id={`${id}-error`} text={errors?.birth} />
    </fieldset>
  );
}

/** Phone, WhatsApp and how to send updates. */
export function ContactFields({ phone, whatsapp, method }: { phone?: string; whatsapp?: string | null; method?: string }) {
  const { errors, values } = useContext(Answers);
  const id = useId();
  const chosen = values?.contact_method ?? method;
  return (
    <>
      <Field name="phone" label="Phone number" hint="We will call you on this number." type="tel" autoComplete="tel" value={phone} required />
      <div className="group">
        <Tick name="same_whatsapp" ticked={!phone || phone === whatsapp}>My WhatsApp number is the same as my phone number</Tick>
        <div className="mt-2 group-has-[[name=same\_whatsapp]:checked]:hidden">
          <Field name="whatsapp" label="WhatsApp number" hint="Leave this empty if you don't use WhatsApp." type="tel"
            value={phone === whatsapp ? '' : whatsapp ?? ''} />
        </div>
      </div>
      <fieldset aria-describedby={errors?.contact_method ? `${id}-error` : undefined}>
        <legend className="font-semibold">How should we send you updates?</legend>
        <div className="mt-1 flex flex-wrap gap-x-7">
          {[['email', 'Email'], ['sms', 'SMS'], ['whatsapp', 'WhatsApp']].map(([key, label]) => (
            <label key={key} className="flex min-h-11 cursor-pointer items-center gap-2.5">
              <input type="radio" name="contact_method" value={key} required defaultChecked={chosen === key} className="tick rounded-full" />{label}
            </label>
          ))}
        </div>
        <Problem id={`${id}-error`} text={errors?.contact_method} />
      </fieldset>
    </>
  );
}
