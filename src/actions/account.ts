'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { requireProfile } from '@/lib/account';
import { forgetCode, rememberCode, waitingCode, type WaitingCode } from '@/lib/code-cookie';
import * as codes from '@/lib/codes';
import { safeNext, text, waitText, type FormState } from '@/lib/forms';
import { senders } from '@/lib/messages/send';
import { isEmail, passwordProblem, readContact, readSignUp } from '@/lib/sign-up';
import { createAdminClient } from '@/lib/supabase/admin';
import { createUserClient } from '@/lib/supabase/server';
import { ghanaDate } from '@/lib/trip';

const FAILED = 'Something went wrong. Please try again in a moment.';
const codeProblems = {
  wrong: 'That code is not right, or it has expired. Check the newest email from us.',
  too_many: 'Too many wrong codes. Please ask for a new one.',
  busy: 'We are very busy right now. Wait a minute, then enter the same code again.',
  start_again: 'This sign-up was started again somewhere else. Please sign up again.',
};
/** Goes by when this browser asked, so it says the same for an address without an account. */
const codeProblem = (result: Exclude<codes.CodeResult, 'ok'>, { askedAt }: WaitingCode) =>
  (result === 'wrong' && askedAt && Date.now() - askedAt > codes.CODE_MINUTES * 60_000
    ? 'That code has expired. Tap "Send a new code" to get another.' : codeProblems[result]);

function failed(what: string, error: unknown): FormState {
  console.error(`${what}:`, error instanceof Error ? error.message : error);
  return { message: FAILED };
}

/** The slow part runs after the answer, so its timing can't reveal who has an account. */
const later = (work: () => Promise<void>) => after(() => work().catch((error) => failed('Could not send a code', error)));

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const { signUp, state } = readSignUp(form, ghanaDate(Date.now()));
  if (!signUp) return state;
  const signUpId = randomUUID();
  try {
    const admin = createAdminClient();
    const wait = await codes.waitForCode(admin, signUp.email);
    if (wait) return { ...state, message: `We sent a code to this address a short time ago. ${waitText(wait)}` };
    later(() => codes.sendSignUpCode(admin, senders().email, signUpId, signUp));
  } catch (error) { return { ...state, ...failed('Sign-up', error) }; }
  await rememberCode({ purpose: 'signup', email: signUp.email, signUpId, next: safeNext(text(form, 'next')) });
  redirect('/sign-up/code');
}

export async function checkSignUpCode(_: FormState, form: FormData): Promise<FormState> {
  const waiting = await waitingCode('signup');
  if (!waiting) redirect('/sign-up');
  try {
    const result = await codes.finishSignUp(createAdminClient(), await createUserClient(), waiting.email, waiting.signUpId,
      text(form, 'code').replace(/\s/g, ''));
    if (result !== 'ok') return { errors: { code: codeProblem(result, waiting) } };
  } catch (error) { return failed('Sign-up code', error); }
  await forgetCode();
  redirect(safeNext(waiting.next));
}

export async function sendNewCode(_: FormState, form: FormData): Promise<FormState> {
  const purpose = text(form, 'purpose') === 'recovery' ? 'recovery' : 'signup';
  const waiting = await waitingCode(purpose);
  if (!waiting) redirect(purpose === 'signup' ? '/sign-up' : '/forgot-password');
  try {
    const admin = createAdminClient();
    const wait = await codes.waitForCode(admin, waiting.email);
    if (wait) return { message: waitText(wait) };
    const email = senders().email;
    later(() => (purpose === 'signup'
      ? codes.resendSignUpCode(admin, email, waiting.email, waiting.signUpId)
      : codes.sendResetCode(admin, email, waiting.email)));
  } catch (error) { return failed('New code', error); }
  await rememberCode(waiting);
  return { done: true, message: 'We sent a new code. Older codes no longer work.' };
}

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const email = text(form, 'email').toLowerCase();
  const password = String(form.get('password') ?? '');
  const next = safeNext(text(form, 'next'));
  const wrong = { values: { email }, message: 'The email address or password is not right.' };
  if (!isEmail(email) || !password) return wrong;
  let unfinished = false;
  let home = next;
  try {
    const admin = createAdminClient();
    const wait = await codes.waitForSignIn(admin, email);
    if (wait) return { values: { email }, message: `Too many tries. ${waitText(wait)}` };
    const supabase = await createUserClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error?.code === 'invalid_credentials') return wrong;
    if (error && error.code !== 'email_not_confirmed') throw error;
    unfinished = !!error;
    await codes.signedIn(admin, email);
    if (data.user && next === '/bookings') {
      const { data: profile } = await supabase.from('profiles').select('role').eq('id', data.user.id).maybeSingle();
      if (profile && profile.role !== 'customer') home = '/staff';
    }
    if (unfinished) {
      const signUpId = randomUUID();
      await codes.moveSignUp(admin, email, signUpId);
      await rememberCode({ purpose: 'signup', email, signUpId, next });
      if (!await codes.waitForCode(admin, email)) later(() => codes.resendSignUpCode(admin, senders().email, email, signUpId));
    }
  } catch (error) { return { values: { email }, ...failed('Sign-in', error) }; }
  redirect(unfinished ? '/sign-up/code' : home);
}

export async function forgotPassword(_: FormState, form: FormData): Promise<FormState> {
  const email = text(form, 'email').toLowerCase();
  if (!isEmail(email)) return { values: { email }, errors: { email: 'Enter an email address, such as name@example.com.' } };
  try {
    const admin = createAdminClient();
    const wait = await codes.waitForCode(admin, email);
    if (wait) return { values: { email }, message: `We sent a code to this address a short time ago. ${waitText(wait)}` };
    later(() => codes.sendResetCode(admin, senders().email, email));
  } catch (error) { return { values: { email }, ...failed('Password reset', error) }; }
  await rememberCode({ purpose: 'recovery', email, signUpId: '', next: safeNext(text(form, 'next')) });
  redirect('/reset-password');
}

export async function resetPassword(_: FormState, form: FormData): Promise<FormState> {
  const waiting = await waitingCode('recovery');
  if (!waiting) redirect('/forgot-password');
  const password = String(form.get('password') ?? '');
  const weak = passwordProblem(password);
  if (weak) return { errors: { password: weak } };
  try {
    const result = await codes.finishReset(createAdminClient(), await createUserClient(), waiting.email,
      text(form, 'code').replace(/\s/g, ''), password);
    if (result !== 'ok') return { errors: { code: codeProblem(result, waiting) } };
  } catch (error) { return failed('Password reset', error); }
  await forgetCode();
  redirect(safeNext(waiting.next));
}

export async function saveContact(_: FormState, form: FormData): Promise<FormState> {
  const profile = await requireProfile('/account');
  const errors: Record<string, string> = {};
  const contact = readContact(form, errors);
  const values = Object.fromEntries(['phone', 'whatsapp', 'same_whatsapp', 'contact_method'].map((name) => [name, text(form, name)]));
  if (Object.keys(errors).length) return { errors, values, message: 'Please check the marked answers.' };
  const { error } = await (await createUserClient()).from('profiles').update(contact).eq('id', profile.id);
  if (error) return { values, ...failed('Contact details', error) };
  if (text(form, 'next')) redirect(safeNext(text(form, 'next')));
  revalidatePath('/account');
  return { done: true, values, message: 'Saved. We will use these details for your current bookings too.' };
}

export async function signOut(): Promise<void> {
  await (await createUserClient()).auth.signOut({ scope: 'local' });
  redirect('/');
}
