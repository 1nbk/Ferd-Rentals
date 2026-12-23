// Checks the sign-up form. The database checks the age and phone numbers again.
import { text, type FormState } from './forms.ts';
import { toInternationalPhone } from './phone.ts';

export type ContactMethod = 'email' | 'sms' | 'whatsapp';
export type SignUp = {
  email: string; password: string;
  details: { full_name: string; date_of_birth: string; phone: string; whatsapp: string | null; contact_method: ContactMethod };
};
type Errors = Record<string, string>;

export const isEmail = (value: string) => value.length <= 254 && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>".]{2,}$/.test(value);
export const passwordProblem = (value: string) =>
  (value.length < 8 ? 'Use at least 8 characters.' : new TextEncoder().encode(value).length > 72 ? 'Use a shorter password.' : null);

function dateOfBirth(form: FormData, today: string, errors: Errors): string {
  const [day, month, year] = ['birth_day', 'birth_month', 'birth_year'].map((name) => text(form, name));
  const date = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const real = /^\d{4}-\d{2}-\d{2}$/.test(date) && new Date(`${date}T00:00:00Z`);
  if (!real || Number.isNaN(real.getTime()) || real.toISOString().slice(0, 10) !== date || date < '1900-01-01' || date > today) {
    errors.birth = 'Enter your date of birth, such as 27 3 1990.';
  } else if (date > `${Number(today.slice(0, 4)) - 18}${today.slice(4)}`) {
    errors.birth = 'You must be at least 18 to rent a car.';
  }
  return date;
}

/** Phone, WhatsApp and contact choice. Used at sign-up and on the account page. */
export function readContact(form: FormData, errors: Errors) {
  const phone = toInternationalPhone(text(form, 'phone'));
  if (!phone) errors.phone = 'Enter a phone number, such as 024 123 4567.';
  const typed = text(form, 'whatsapp');
  const whatsapp = form.get('same_whatsapp') ? phone : typed ? toInternationalPhone(typed) : null;
  const method = text(form, 'contact_method') as ContactMethod;
  if (!['email', 'sms', 'whatsapp'].includes(method)) errors.contact_method = 'Choose how we should contact you.';
  if (typed && !form.get('same_whatsapp') && !whatsapp) errors.whatsapp = 'Enter a WhatsApp number, such as 024 123 4567.';
  else if (method === 'whatsapp' && !whatsapp && phone) errors.whatsapp = 'Enter your WhatsApp number, or choose another way to contact you.';
  return { phone: phone ?? '', whatsapp, contact_method: method };
}

export function readSignUp(form: FormData, today: string): { signUp?: SignUp; state: FormState } {
  const errors: Errors = {};
  const full_name = text(form, 'full_name').replace(/\s+/g, ' ');
  if (full_name.length < 2 || full_name.length > 120) errors.full_name = 'Enter your full name.';
  const date_of_birth = dateOfBirth(form, today, errors);
  const email = text(form, 'email').toLowerCase();
  if (!isEmail(email)) errors.email = 'Enter an email address, such as name@example.com.';
  const contact = readContact(form, errors);
  const password = String(form.get('password') ?? '');
  const weak = passwordProblem(password);
  if (weak) errors.password = weak;
  const values = Object.fromEntries(['full_name', 'birth_day', 'birth_month', 'birth_year', 'email', 'phone', 'whatsapp',
    'same_whatsapp', 'contact_method'].map((name) => [name, text(form, name)]));
  if (Object.keys(errors).length) return { state: { errors, values, message: 'Please check the marked answers.' } };
  return { signUp: { email, password, details: { full_name, date_of_birth, ...contact } }, state: { values } };
}
