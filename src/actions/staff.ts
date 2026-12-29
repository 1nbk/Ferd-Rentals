'use server';

import { redirect } from 'next/navigation';
import { text, type FormState } from '@/lib/forms';
import { sendMessagesSoon } from '@/lib/messages/now';
import { isEmail, readContact } from '@/lib/sign-up';
import { requireStaff } from '@/lib/staff';
import { CHECK, isId, run, valuesOf } from '@/lib/staff-action';
import { readTrip } from '@/lib/trip';

export async function logCall(_: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const values = valuesOf(form, ['channel', 'reached', 'notes']);
  const errors: Record<string, string> = {};
  if (!['phone', 'whatsapp'].includes(values.channel)) errors.channel = 'Choose how you called.';
  if (!['yes', 'no'].includes(values.reached)) errors.reached = 'Choose yes or no.';
  if (Object.keys(errors).length) return { errors, values };
  const { problem } = await run('log_contact_call', {
    p_booking: text(form, 'booking'), p_channel: values.channel, p_reached: values.reached === 'yes', p_notes: values.notes || null });
  return problem ? { values, message: problem } : { done: true, message: 'Call saved.' };
}

const placeFields = ['pickup_place', 'landmark', 'map_url', 'return_place', 'staff_notes'];
function readPlace(form: FormData, errors: Record<string, string>) {
  const values = valuesOf(form, placeFields);
  if (!values.pickup_place) errors.pickup_place = 'Enter the pickup place agreed with the customer.';
  if (values.map_url && !(/^https:\/\/\S+$/.test(values.map_url) && URL.canParse(values.map_url))) errors.map_url = 'Paste a link that starts with https://';
  return { values, args: { p_pickup_place: values.pickup_place, p_landmark: values.landmark || null, p_map_url: values.map_url || null,
    p_return_place: values.return_place || null, p_staff_notes: values.staff_notes || null } };
}
const tripOf = (form: FormData) => {
  const trip = readTrip(valuesOf(form, ['from', 'from_time', 'to', 'to_time']));
  return trip === 'bad' ? null : trip;
};

/** Confirms a request, or changes a booking that is already confirmed. */
export async function saveBooking(_: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const errors: Record<string, string> = {};
  const { values, args } = readPlace(form, errors);
  if (Object.keys(errors).length) return { errors, values, message: CHECK };
  const id = text(form, 'booking');
  // Times are sent only when staff changed them.
  const trip = tripOf(form);
  const { problem } = await run(text(form, 'status') === 'pending' ? 'confirm_booking' : 'change_booking',
    { p_booking: id, ...args, p_pickup: trip?.pickup ?? null, p_return: trip?.back ?? null });
  if (problem) return { values, message: problem };
  sendMessagesSoon();
  redirect(`/staff/bookings/${id}`);
}

export async function createBooking(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireStaff();
  const errors: Record<string, string> = {};
  const { values: place, args } = readPlace(form, errors);
  const trip = tripOf(form);
  if (!trip) redirect('/staff/bookings/new');
  const self = text(form, 'for') === 'me';
  let values: Record<string, string> = place;
  // Someone with an account: the database copies their details, and they see it in My bookings.
  const account = text(form, 'customer');
  let customer: Record<string, unknown> = { p_customer: self ? me.id : account };
  if (!self && !isId(account)) {
    values = { ...place, ...valuesOf(form, ['name', 'email', 'phone', 'whatsapp', 'same_whatsapp', 'contact_method']) };
    if (values.name.length < 2) errors.name = "Enter the customer's full name.";
    const contact = readContact(form, errors);
    if (errors.phone) errors.phone = "Enter the customer's phone number, such as 024 123 4567.";
    if (errors.contact_method) errors.contact_method = 'Ask how the customer wants to get updates.';
    if (values.email ? !isEmail(values.email) : ['email', 'whatsapp'].includes(contact.contact_method)) {
      errors.email = values.email ? 'Enter an email address, such as name@example.com.' : 'Email and WhatsApp updates both need an email address.';
    }
    customer = { p_name: values.name, p_phone: contact.phone, p_whatsapp: contact.whatsapp, p_email: values.email.toLowerCase() || null, p_contact_method: contact.contact_method };
  }
  if (Object.keys(errors).length) return { errors, values, message: CHECK };
  const { data, problem } = await run('create_staff_booking',
    { p_car: text(form, 'car'), p_pickup: trip.pickup, p_return: trip.back, ...args, ...customer });
  if (problem || !data) return { values, message: problem };
  sendMessagesSoon();
  redirect(`/staff/bookings/${data.id}`);
}

/** Declining and cancelling both need a reason, which the customer sees. */
async function close(name: 'decline_booking' | 'cancel_booking', form: FormData): Promise<FormState> {
  await requireStaff();
  const values = valuesOf(form, ['reason']);
  if (!values.reason) return { values, errors: { reason: 'Give a reason. The customer will see it.' } };
  const { problem } = await run(name, { p_booking: text(form, 'booking'), p_reason: values.reason });
  if (problem) return { values, message: problem };
  sendMessagesSoon();
  redirect(`/staff/bookings/${text(form, 'booking')}`);
}
export const declineBooking = async (_: FormState, form: FormData): Promise<FormState> => close('decline_booking', form);
export const cancelForCustomer = async (_: FormState, form: FormData): Promise<FormState> => close('cancel_booking', form);

export async function markNoShow(_: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const { problem } = await run('mark_no_show', { p_booking: text(form, 'booking') });
  return problem ? { message: problem } : { done: true };
}

export async function markSent(_: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const { problem } = await run('mark_whatsapp_sent', { p_message: text(form, 'message') });
  return problem ? { message: problem } : { done: true };
}

export async function markHandled(_: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const { problem } = await run('mark_failure_handled', { p_message: text(form, 'message') });
  return problem ? { message: problem } : { done: true };
}
