'use server';

import { randomUUID } from 'node:crypto';
import { redirect } from 'next/navigation';
import { text, type FormState } from '@/lib/forms';
import { sendMessagesSoon } from '@/lib/messages/now';
import { toPesewas } from '@/lib/money';
import { imageType, ownPhotos, readCharges, readMileage } from '@/lib/rental';
import { requireStaff } from '@/lib/staff';
import { CHECK, isId, run, valuesOf } from '@/lib/staff-action';
import { createUserClient } from '@/lib/supabase/server';

const buckets = { document: 'rental-documents', condition: 'condition-photos', car: 'car-photos' } as const;
const types = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

/** Saves one photo. The form that is sent afterwards says what it belongs to. */
export async function uploadPhoto(form: FormData): Promise<{ path: string } | { problem: string }> {
  await requireStaff();
  const [kind, id, file] = [text(form, 'kind'), text(form, 'id'), form.get('photo')];
  if (!Object.hasOwn(buckets, kind) || !isId(id) || !(file instanceof File) || file.size > 5_000_000) return { problem: 'This photo is too large. Try another one.' };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = imageType(bytes);
  if (!type) return { problem: 'This file is not a photo we can use.' };
  const path = `${id}/${randomUUID()}.${type}`;
  const { error } = await (await createUserClient()).storage.from(buckets[kind as keyof typeof buckets])
    .upload(path, bytes, { contentType: types[type], cacheControl: kind === 'car' ? '31536000' : '0' });
  if (!error) return { path };
  console.error('Photo upload:', error.message);
  return { problem: 'The photo was not saved. Check your connection and try again.' };
}

export async function checkLicence(_: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const values = valuesOf(form, ['licence_expires_on', 'id_checked', 'licence_checked', 'is_adult']);
  const errors: Record<string, string> = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(values.licence_expires_on)) errors.licence_expires_on = 'Enter the expiry date on the licence.';
  for (const name of ['id_checked', 'licence_checked', 'is_adult']) if (!values[name]) errors[name] = 'Check this before you continue.';
  if (Object.keys(errors).length) return { errors, values, message: CHECK };
  const { problem } = await run('record_licence_check', { p_booking: text(form, 'booking'), p_licence_expires_on: values.licence_expires_on,
    p_id_checked: true, p_licence_checked: true, p_is_adult: true });
  return problem ? { values, message: problem } : { done: true };
}

export async function signDocuments(_: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const values = valuesOf(form, ['signed', 'accepted_terms']);
  const id = text(form, 'booking');
  if (!values.signed) return { values, errors: { signed: 'The customer must sign before you continue.' } };
  const photos = ownPhotos(form.getAll('document_photo'), id);
  if (!photos) return { values, message: 'Please add the photo again.' };
  const { problem } = await run('record_documents_signed', { p_booking: id, p_customer_accepted_terms: !!values.accepted_terms, p_photo_path: photos[0] ?? null });
  return problem ? { values, message: problem } : { done: true };
}

export async function recordPayment(_: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const values = valuesOf(form, ['amount', 'method', 'reference']);
  const errors: Record<string, string> = {};
  const amount = toPesewas(values.amount);
  if (!amount) errors.amount = 'Enter an amount in cedis, such as 2,500 or 250.50.';
  if (!['cash', 'mobile_money', 'bank_transfer', 'card'].includes(values.method)) errors.method = 'Choose how the customer paid.';
  if (Object.keys(errors).length) return { errors, values, message: CHECK };
  const { problem } = await run('record_payment', { p_booking: text(form, 'booking'), p_amount_pesewas: amount, p_method: values.method, p_reference: values.reference || null });
  return problem ? { values, message: problem } : { done: true };
}

export async function handOver(_: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const values = valuesOf(form, ['mileage', 'fuel']);
  const errors: Record<string, string> = {};
  const id = text(form, 'booking');
  const mileage = readMileage(values.mileage);
  if (mileage === null) errors.mileage = 'Enter the number on the dashboard, such as 45200.';
  if (!/^\d{1,3}$/.test(values.fuel)) errors.fuel = 'Choose the fuel level.';
  if (Object.keys(errors).length) return { errors, values, message: CHECK };
  const photos = ownPhotos(form.getAll('photos'), id);
  if (!photos?.length) return { values, message: 'Add at least one photo of the car.' };
  const { problem } = await run('complete_handover', { p_booking: id, p_mileage: mileage, p_fuel_percent: Number(values.fuel), p_photo_paths: photos });
  if (problem) return { values, message: problem };
  redirect(`/staff/bookings/${id}`);
}

export async function recordReturn(_: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const values = valuesOf(form, ['date', 'time', 'mileage', 'fuel', 'damage_notes', 'damage_charge', 'late_charge', 'other_charge', 'other_note']);
  const errors: Record<string, string> = {};
  const id = text(form, 'booking');
  const returned = new Date(`${values.date}T${values.time.slice(0, 5)}:00Z`);
  if (Number.isNaN(returned.getTime())) errors.date = 'Enter the date and time the car came back.';
  const mileage = readMileage(values.mileage);
  if (mileage === null) errors.mileage = 'Enter the number on the dashboard, such as 45200.';
  if (!/^\d{1,3}$/.test(values.fuel)) errors.fuel = 'Choose the fuel level.';
  const charges = readCharges(values, errors);
  if (Object.keys(errors).length) return { errors, values, message: CHECK };
  const photos = ownPhotos(form.getAll('photos'), id);
  if (!photos) return { values, message: 'Please add the photos again.' };
  const { problem } = await run('record_return', { p_booking: id, p_returned_at: returned.toISOString(), p_mileage: mileage,
    p_fuel_percent: Number(values.fuel), p_damage_notes: values.damage_notes || null, p_charges: charges, p_photo_paths: photos });
  if (problem) return { values, message: problem };
  sendMessagesSoon();
  redirect(`/staff/bookings/${id}`);
}

export async function extendRental(_: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const values = valuesOf(form, ['date', 'time']);
  const back = new Date(`${values.date}T${values.time.slice(0, 5)}:00Z`);
  if (Number.isNaN(back.getTime())) return { values, errors: { date: 'Enter the new return date and time.' } };
  const { problem } = await run('extend_rental', { p_booking: text(form, 'booking'), p_new_return: back.toISOString() });
  if (problem) return { values, message: problem };
  sendMessagesSoon();
  return { done: true };
}

export async function addCharge(_: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const values = valuesOf(form, ['kind', 'amount', 'note']);
  const errors: Record<string, string> = {};
  const amount = toPesewas(values.amount);
  if (!['damage', 'late', 'other'].includes(values.kind)) errors.kind = 'Choose what the charge is for.';
  if (!amount) errors.amount = 'Enter an amount in cedis, such as 250 or 250.50.';
  if (values.kind === 'other' && !values.note) errors.note = 'Say what this charge is for.';
  if (Object.keys(errors).length) return { errors, values, message: CHECK };
  const { problem } = await run('add_charge', { p_booking: text(form, 'booking'), p_kind: values.kind, p_amount_pesewas: amount, p_note: values.note || null });
  return problem ? { values, message: problem } : { done: true };
}
