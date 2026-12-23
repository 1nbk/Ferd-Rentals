import { expect, test } from 'vitest';
import { safeNext, waitText } from '../src/lib/forms.ts';
import { readSignUp } from '../src/lib/sign-up.ts';

const good = { full_name: 'Test Person', birth_day: '7', birth_month: '3', birth_year: '1990', email: 'Test@Example.com ',
  phone: '024 123 4567', same_whatsapp: 'on', whatsapp: '', contact_method: 'sms', password: 'long enough' };
const read = (changes: Record<string, string> = {}, today = '2026-12-22') => {
  const form = new FormData();
  for (const [name, value] of Object.entries({ ...good, ...changes })) form.set(name, value);
  if (changes.same_whatsapp === '') form.delete('same_whatsapp');
  return readSignUp(form, today);
};
const problems = (changes: Record<string, string>) => Object.keys(read(changes).state.errors ?? {});

test('a complete form is tidied and accepted', () => {
  expect(read().signUp).toEqual({ email: 'test@example.com', password: 'long enough', details: {
    full_name: 'Test Person', date_of_birth: '1990-03-07', phone: '+233241234567', whatsapp: '+233241234567', contact_method: 'sms' } });
});

test('someone must be 18 today, not tomorrow', () => {
  expect(read({ birth_day: '22', birth_month: '12', birth_year: '2008' }).signUp).toBeDefined();
  expect(read({ birth_day: '23', birth_month: '12', birth_year: '2008' }).state.errors?.birth).toMatch(/at least 18/);
  expect(read({ birth_day: '29', birth_month: '2', birth_year: '2008' }, '2026-02-28').signUp).toBeUndefined();
  expect(read({ birth_day: '29', birth_month: '2', birth_year: '2008' }, '2026-03-01').signUp).toBeDefined();
});

test('each wrong answer is marked, and passwords are never sent back', () => {
  expect(problems({ full_name: ' ' })).toEqual(['full_name']);
  expect(problems({ birth_day: '31', birth_month: '2' })).toEqual(['birth']);
  expect(problems({ birth_year: '2090' })).toEqual(['birth']);
  expect(problems({ email: 'no-at-sign' })).toEqual(['email']);
  expect(problems({ phone: '123' })).toEqual(['phone']);
  expect(problems({ password: 'short' })).toEqual(['password']);
  expect(problems({ contact_method: 'pigeon' })).toEqual(['contact_method']);
  expect(problems({ same_whatsapp: '', whatsapp: '12' })).toEqual(['whatsapp']);
  expect(problems({ same_whatsapp: '', contact_method: 'whatsapp' })).toEqual(['whatsapp']);
  expect(JSON.stringify(read({ phone: '123' }).state)).not.toContain('long enough');
});

test('after signing in, people only go to pages on this website', () => {
  expect(safeNext('/book?car=1&from=2')).toBe('/book?car=1&from=2');
  for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', '/\t/evil.example', 'javascript:alert(1)', '', undefined, ['/a']]) {
    expect(safeNext(bad)).toBe('/bookings');
  }
  expect(waitText(1)).toContain('1 second and');
  expect(waitText(200)).toContain('4 minutes');
});
