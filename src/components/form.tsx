'use client';

import { createContext, startTransition, useActionState, useContext, useEffect, useId, useRef, useState } from 'react';
import type { FormState } from '@/lib/forms';
import { showPhone } from '@/lib/phone';

const Answers = createContext<FormState>({});
export type FormAction = (state: FormState, form: FormData) => Promise<FormState>;

/** Shows problems beside the fields. Works without JavaScript too. Without the bar, `main` keeps the button white. */
export function ActionForm({ action, button, bar = true, main = bar, beside, children }: {
  action: FormAction; button: string; bar?: boolean; main?: boolean; beside?: React.ReactNode; children?: React.ReactNode;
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
    <button type="submit" aria-disabled={busy} className={`${main ? 'pill' : 'glass min-h-[54px] cursor-pointer rounded-[27px] px-6 text-[17px] font-semibold'} ${beside ? '' : 'w-full'} ${busy ? 'opacity-70' : ''}`}>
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
  const secret = input.type === 'password';
  const [shown, setShown] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="block font-semibold">{label}</label>
      {hint && <p id={`${id}-hint`} className="text-[15px] text-soft">{hint}</p>}
      <div className="relative mt-1.5">
        <input id={id} name={name} defaultValue={values?.[name] ?? value} aria-invalid={error ? true : undefined}
          aria-describedby={[hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined}
          {...input} {...(secret && { type: shown ? 'text' : 'password', autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false })}
          className={`field ${secret ? 'pr-[72px]' : ''}`} />
        {secret && (
          <button type="button" aria-label={shown ? 'Hide password' : 'Show password'} onClick={() => setShown(!shown)}
            className="absolute inset-y-0 right-0 min-w-16 cursor-pointer rounded-[14px] px-3 text-[15px] font-semibold underline underline-offset-4">{shown ? 'Hide' : 'Show'}</button>
        )}
      </div>
      <Problem id={`${id}-error`} text={error} />
    </div>
  );
}

/** Longer text. */
export function Area({ name, label, hint, value, rows = 3, maxLength = 2000 }: { name: string; label: string; hint?: string; value?: string; rows?: number; maxLength?: number }) {
  const { errors, values } = useContext(Answers);
  const id = useId();
  const error = errors?.[name];
  return (
    <div>
      <label htmlFor={id} className="block font-semibold">{label}</label>
      {hint && <p id={`${id}-hint`} className="text-[15px] text-soft">{hint}</p>}
      <textarea id={id} name={name} rows={rows} maxLength={maxLength} defaultValue={values?.[name] ?? value} aria-invalid={error ? true : undefined}
        aria-describedby={[hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined} className="field-area mt-1.5" />
      <Problem id={`${id}-error`} text={error} />
    </div>
  );
}

/** A list to choose from. */
export function Pick({ name, label, value, empty, options, required }: { name: string; label: string; value?: string; empty: string; options: [string, string][]; required?: boolean }) {
  const { errors, values } = useContext(Answers);
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block font-semibold">{label}</label>
      <select key={values?.[name]} id={id} name={name} required={required} defaultValue={values?.[name] ?? value ?? ''} aria-invalid={errors?.[name] ? true : undefined}
        aria-describedby={errors?.[name] ? `${id}-error` : undefined} className="field mt-1.5">
        <option value="">{empty}</option>
        {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
      <Problem id={`${id}-error`} text={errors?.[name]} />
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
    <fieldset className="min-w-0" aria-describedby={errors?.birth ? `${id}-error` : undefined}>
      <legend className="font-semibold">Date of birth</legend>
      <p className="text-[15px] text-soft">You must be at least 18.</p>
      <div className="mt-1.5 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.4fr)] gap-3">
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
export function ContactFields({ phone, whatsapp, method, staff = false }: { phone?: string; whatsapp?: string | null; method?: string; staff?: boolean }) {
  return (
    <>
      <Field name="phone" label="Phone number" hint={staff ? undefined : 'We will call you on this number.'} type="tel" autoComplete={staff ? 'off' : 'tel'} value={phone && showPhone(phone)} required />
      <div className="group">
        <Tick name="same_whatsapp" ticked={!phone || phone === whatsapp}>{staff ? 'Their WhatsApp number is the same' : 'My WhatsApp number is the same as my phone number'}</Tick>
        <div className="mt-2 group-has-[[name=same\_whatsapp]:checked]:hidden">
          <Field name="whatsapp" label="WhatsApp number" hint={staff ? "Leave this empty if they don't use WhatsApp." : "Leave this empty if you don't use WhatsApp."} type="tel"
            value={!whatsapp || phone === whatsapp ? '' : showPhone(whatsapp)} />
        </div>
      </div>
      <Choices name="contact_method" label={staff ? 'How should we send them updates?' : 'How should we send you updates?'} value={method}
        options={[['email', 'Email'], ['sms', 'SMS'], ['whatsapp', 'WhatsApp']]} />
    </>
  );
}

/** Choose one. */
export function Choices({ name, label, value, options }: { name: string; label: string; value?: string; options: [string, string][] }) {
  const { errors, values } = useContext(Answers);
  const id = useId();
  const chosen = values?.[name] ?? value;
  return (
    <fieldset className="min-w-0" aria-describedby={errors?.[name] ? `${id}-error` : undefined}>
      <legend className="font-semibold">{label}</legend>
      <div className="mt-1 flex flex-wrap gap-x-7">
        {options.map(([key, text]) => (
          <label key={key} className="flex min-h-11 cursor-pointer items-center gap-2.5">
            <input type="radio" name={name} value={key} required defaultChecked={chosen === key} className="tick rounded-full" />{text}
          </label>
        ))}
      </div>
      <Problem id={`${id}-error`} text={errors?.[name]} />
    </fieldset>
  );
}
