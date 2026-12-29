'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { text, type FormState } from '@/lib/forms';
import { requireSuperadmin } from '@/lib/manage';
import { readSettings } from '@/lib/manage-text';
import { toPesewas } from '@/lib/money';
import { CHECK, run, valuesOf } from '@/lib/staff-action';
import { createUserClient } from '@/lib/supabase/server';

const AMOUNT = 'Enter an amount in cedis, such as 2,500 or 250.50.';
const REASON = 'Give a reason.';
const methods = ['cash', 'mobile_money', 'bank_transfer', 'card'];

export async function setPrice(_: FormState, form: FormData): Promise<FormState> {
  await requireSuperadmin();
  const values = valuesOf(form, ['price']);
  const price = toPesewas(values.price);
  if (!price) return { values, errors: { price: AMOUNT } };
  const { problem } = await run('set_car_price', { p_car: text(form, 'car'), p_daily_price_pesewas: price });
  if (problem) return { values, message: problem };
  revalidatePath('/', 'layout');
  return { done: true, values, message: 'Price saved.' };
}

export async function archiveCar(_: FormState, form: FormData): Promise<FormState> {
  await requireSuperadmin();
  const { problem } = await run('archive_car', { p_car: text(form, 'car') });
  if (problem) return { message: problem };
  revalidatePath('/', 'layout');
  redirect('/staff/cars');
}

export async function addStaff(_: FormState, form: FormData): Promise<FormState> {
  await requireSuperadmin();
  const values = valuesOf(form, ['email', 'role']);
  const errors: Record<string, string> = {};
  if (!values.email) errors.email = 'Enter their email address.';
  if (!['admin', 'superadmin'].includes(values.role)) errors.role = 'Choose a role.';
  if (Object.keys(errors).length) return { values, errors };
  const { data, error } = await (await createUserClient()).from('profiles').select('id, full_name, role, is_blocked').eq('email', values.email.toLowerCase()).maybeSingle();
  if (error) {
    console.error('Finding an account:', error.message);
    return { values, message: 'Something went wrong. Please try again in a moment.' };
  }
  if (!data) return { values, errors: { email: 'No account uses this address. Ask them to sign up on the website first.' } };
  if (data.role !== 'customer') return { values, errors: { email: `${data.full_name} is already staff. Change their role in the list above.` } };
  if (data.is_blocked) return { values, errors: { email: 'This customer is blocked. Unblock them first.' } };
  const { problem } = await run('set_user_role', { p_user: data.id, p_role: values.role });
  return problem ? { values, message: problem } : { done: true, message: `${data.full_name} is now staff.` };
}

export async function changeRole(_: FormState, form: FormData): Promise<FormState> {
  await requireSuperadmin();
  const values = valuesOf(form, ['role']);
  if (!['customer', 'admin', 'superadmin'].includes(values.role)) return { values, errors: { role: 'Choose a role.' } };
  const { problem } = await run('set_user_role', { p_user: text(form, 'user'), p_role: values.role });
  return problem ? { values, message: problem } : { done: true };
}

export async function saveSettings(_: FormState, form: FormData): Promise<FormState> {
  await requireSuperadmin();
  const values = valuesOf(form, ['phone', 'whatsapp', 'pickup_opens', 'pickup_closes', 'return_opens', 'return_closes', 'notice', 'expiry', 'gap', 'max_pending', 'late_charge']);
  const errors: Record<string, string> = {};
  const settings = readSettings(values, errors);
  if (Object.keys(errors).length) return { errors, values, message: CHECK };
  const { data, error } = await (await createUserClient()).from('business_settings').update(settings).eq('id', true).select('id');
  if (error || !data.length) {
    console.error('Settings:', error?.message ?? 'nothing changed');
    return { values, message: 'The settings were not saved. Please try again in a moment.' };
  }
  revalidatePath('/', 'layout');
  return { done: true, values, message: 'Settings saved.' };
}

export async function publishTerms(_: FormState, form: FormData): Promise<FormState> {
  await requireSuperadmin();
  const values: Record<string, string> = { ...valuesOf(form, ['placeholder']), body: text(form, 'body').replaceAll('\r\n', '\n') };
  if (!values.body) return { values, errors: { body: 'Enter the terms.' } };
  const { data } = await (await createUserClient()).from('terms_versions').select('body, is_placeholder').order('version', { ascending: false }).limit(1).single();
  if (data?.body === values.body && data.is_placeholder === !!values.placeholder) return { values, message: 'Nothing has changed, so there is nothing to publish.' };
  const { problem } = await run('publish_terms', { p_body: values.body, p_is_placeholder: !!values.placeholder });
  if (problem) return { values, message: problem };
  revalidatePath('/', 'layout');
  return { done: true, values, message: 'Published. New bookings use this version.' };
}

export async function voidPayment(_: FormState, form: FormData): Promise<FormState> {
  await requireSuperadmin();
  const values = valuesOf(form, ['reason']);
  if (!values.reason) return { values, errors: { reason: REASON } };
  const { problem } = await run('void_payment', { p_payment: text(form, 'payment'), p_reason: values.reason });
  return problem ? { values, message: problem } : { done: true };
}

export async function correctPayment(_: FormState, form: FormData): Promise<FormState> {
  await requireSuperadmin();
  const values = valuesOf(form, ['amount', 'method', 'reference', 'reason']);
  const errors: Record<string, string> = {};
  const amount = toPesewas(values.amount);
  if (!amount) errors.amount = AMOUNT;
  if (!methods.includes(values.method)) errors.method = 'Choose how the customer paid.';
  if (!values.reason) errors.reason = REASON;
  if (Object.keys(errors).length) return { errors, values, message: CHECK };
  const { problem } = await run('correct_payment', { p_payment: text(form, 'payment'), p_amount_pesewas: amount, p_method: values.method,
    p_reference: values.reference || null, p_reason: values.reason });
  return problem ? { values, message: problem } : { done: true };
}

export async function recordRefund(_: FormState, form: FormData): Promise<FormState> {
  await requireSuperadmin();
  const values = valuesOf(form, ['kind', 'amount', 'method', 'date', 'reason']);
  const errors: Record<string, string> = {};
  const amount = toPesewas(values.amount);
  if (!['goodwill', 'due_back'].includes(values.kind)) errors.kind = 'Choose the type of refund.';
  if (!amount) errors.amount = AMOUNT;
  if (!methods.includes(values.method)) errors.method = 'Choose how you paid it back.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(values.date)) errors.date = 'Enter the day you paid it back.';
  if (!values.reason) errors.reason = REASON;
  if (Object.keys(errors).length) return { errors, values, message: CHECK };
  const { problem } = await run('record_refund', { p_booking: text(form, 'booking'), p_kind: values.kind, p_amount_pesewas: amount,
    p_method: values.method, p_refunded_on: values.date, p_reason: values.reason });
  return problem ? { values, message: problem } : { done: true };
}

export async function voidRefund(_: FormState, form: FormData): Promise<FormState> {
  await requireSuperadmin();
  const values = valuesOf(form, ['reason']);
  if (!values.reason) return { values, errors: { reason: REASON } };
  const { problem } = await run('void_refund', { p_refund: text(form, 'refund'), p_reason: values.reason });
  return problem ? { values, message: problem } : { done: true };
}
