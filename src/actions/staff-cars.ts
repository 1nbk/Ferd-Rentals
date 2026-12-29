'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { text, type FormState } from '@/lib/forms';
import { ownPhotos } from '@/lib/rental';
import { requireStaff } from '@/lib/staff';
import { CHECK, isId, run, valuesOf } from '@/lib/staff-action';
import { createUserClient } from '@/lib/supabase/server';

const FAILED = 'That was not saved. Please try again in a moment.';
function failed(what: string, error: { message: string }): string {
  console.error(`${what}:`, error.message);
  return FAILED;
}

/** Adds a car or saves its details. Prices are for a superadmin only, so they aren't here. */
export async function saveCar(_: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const id = text(form, 'car');
  const values = valuesOf(form, ['make', 'model', 'year', 'car_type', 'transmission', 'seats', 'features', 'description', 'number_plate', 'staff_notes', 'confirmed', 'shown']);
  const errors: Record<string, string> = {};
  const whole = (name: 'year' | 'seats', low: number, high: number, message: string) => {
    if (!values[name]) return null;
    const number = /^\d{1,4}$/.test(values[name]) ? Number(values[name]) : 0;
    if (number < low || number > high) errors[name] = message;
    return number;
  };
  for (const name of ['make', 'model']) if (!values[name]) errors[name] = `Enter the ${name}.`;
  const year = whole('year', 1980, new Date().getUTCFullYear() + 1, 'Enter the year the car was made, such as 2021.');
  const seats = whole('seats', 1, 60, 'Enter the number of seats, such as 5.');
  const features = [...new Set(values.features.split(/[\n,]/).map((one) => one.trim()).filter(Boolean))];
  if (values.confirmed && /sample/i.test(values.features)) errors.features = 'Remove the sample text first.';
  if (values.confirmed && /sample/i.test(values.description)) errors.description = 'Remove the sample text first.';
  const number_plate = values.number_plate.toUpperCase().replace(/\s+/g, ' ') || null;
  const supabase = await createUserClient();
  if (number_plate) {
    const { data } = await supabase.from('car_private').select('car_id').eq('number_plate', number_plate);
    if (data?.some((other) => other.car_id !== id)) errors.number_plate = 'Another car already has this number plate.';
  }
  if (Object.keys(errors).length) return { errors, values, message: CHECK };

  const details = { make: values.make, model: values.model, year, seats, car_type: values.car_type || null,
    transmission: ['automatic', 'manual'].includes(values.transmission) ? values.transmission : null,
    features, description: values.description || null, has_sample_details: !values.confirmed };
  let saved = id;
  if (id) {
    const change = supabase.from('cars').update(form.has('can_show') ? { ...details, is_hidden: !values.shown } : details).eq('id', id).select('id');
    const { data, error } = await change;
    if (error) return { values, message: failed('Saving a car', error) };
    if (!data.length) return { values, message: 'This car can no longer be changed.' };
  } else {
    const { data, error } = await supabase.from('cars').insert(details).select('id').single();
    if (error) return { values, message: failed('Adding a car', error) };
    saved = data.id;
  }
  const { error } = await supabase.from('car_private').upsert({ car_id: saved, number_plate, staff_notes: values.staff_notes || null });
  revalidatePath('/', 'layout');
  if (error && id) return { values, message: failed('Number plate', error) };
  if (!id) redirect(`/staff/cars/${saved}?added=1`);
  return { done: true, values: { ...values, number_plate: number_plate ?? '' }, message: 'Saved.' };
}

/** Real photos take the place of the sample ones. */
export async function addCarPhotos(_: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const id = text(form, 'car');
  const paths = isId(id) && ownPhotos(form.getAll('photos'), id);
  if (!paths || !paths.length) return { message: 'Add at least one photo.' };
  const supabase = await createUserClient();
  const { data: car } = await supabase.from('cars').select('make, model, car_photos (id, sort_order, is_sample, storage_path)').eq('id', id).single();
  if (!car) return { message: 'Car not found.' };
  const last = Math.max(-1, ...car.car_photos.map((photo) => photo.sort_order));
  const alt_text = text(form, 'alt').slice(0, 200) || `${car.make} ${car.model}`;
  const { error } = await supabase.from('car_photos').insert(paths.map((storage_path, index) => ({ car_id: id, storage_path, alt_text, sort_order: last + 1 + index, is_sample: false })));
  if (error) return { message: failed('Car photos', error) };
  const samples = car.car_photos.filter((photo) => photo.is_sample);
  if (samples.length) {
    const gone = await supabase.from('car_photos').delete().in('id', samples.map((photo) => photo.id));
    if (!gone.error) await supabase.storage.from('car-photos').remove(samples.map((photo) => photo.storage_path));
  }
  revalidatePath('/', 'layout');
  return { done: true, message: 'Photos saved.' };
}

export async function removeCarPhoto(_: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const supabase = await createUserClient();
  const { data, error } = await supabase.from('car_photos').delete().eq('id', text(form, 'photo')).select('storage_path');
  if (error) return { message: failed('Removing a photo', error) };
  if (data.length) await supabase.storage.from('car-photos').remove(data.map((photo) => photo.storage_path));
  revalidatePath('/', 'layout');
  return { done: true };
}

export async function showPhotoFirst(_: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const supabase = await createUserClient();
  const { data } = await supabase.from('car_photos').select('sort_order').eq('car_id', text(form, 'car')).order('sort_order').limit(1).single();
  const { error } = await supabase.from('car_photos').update({ sort_order: (data?.sort_order ?? 0) - 1 }).eq('id', text(form, 'photo'));
  if (error) return { message: failed('Photo order', error) };
  revalidatePath('/', 'layout');
  return { done: true };
}

export async function blockDates(_: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const values = valuesOf(form, ['car', 'from', 'from_time', 'to', 'to_time', 'note']);
  const errors: Record<string, string> = {};
  const [start, end] = [new Date(`${values.from}T${values.from_time.slice(0, 5)}:00Z`), new Date(`${values.to}T${values.to_time.slice(0, 5)}:00Z`)];
  if (!isId(values.car)) errors.car = 'Choose a car.';
  if (Number.isNaN(start.getTime())) errors.from = 'Enter when it starts.';
  if (Number.isNaN(end.getTime())) errors.to = 'Enter when it ends.';
  if (Object.keys(errors).length) return { errors, values, message: CHECK };
  const { problem } = await run('block_car_for_servicing', { p_car: values.car, p_from: start.toISOString(), p_to: end.toISOString(), p_note: values.note || null });
  return problem ? { values, message: problem } : { done: true, message: 'Dates blocked. Customers can\'t book this car then.' };
}

export async function removeBlock(_: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const { problem } = await run('remove_servicing_block', { p_reservation: text(form, 'reservation') });
  return problem ? { message: problem } : { done: true };
}

export async function setBlocked(_: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const block = text(form, 'block') === 'yes';
  const values = valuesOf(form, ['reason']);
  if (block && !values.reason) return { values, errors: { reason: 'Give a reason.' } };
  const { problem } = await run('set_customer_blocked', { p_user: text(form, 'customer'), p_blocked: block, p_reason: values.reason || null });
  return problem ? { values, message: problem } : { done: true };
}
