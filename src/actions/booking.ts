'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireProfile } from '@/lib/account';
import { browseCars, loadSettings } from '@/lib/cars';
import { text, type FormState } from '@/lib/forms';
import { sendMessagesSoon } from '@/lib/messages/now';
import { formatMoney } from '@/lib/money';
import { createUserClient } from '@/lib/supabase/server';
import { readTrip, tripQuery } from '@/lib/trip';

/** Our own database refusals carry a key and a message that is safe to show. */
function explain(what: string, error: { hint?: string | null; message: string }): string {
  if (error.hint && /^[a-z_]+$/.test(error.hint)) return `${error.message.replace(/\.$/, '')}.`;
  console.error(`${what}:`, error.message);
  return 'Something went wrong. Please try again in a moment.';
}

export async function requestBooking(_: FormState, form: FormData): Promise<FormState> {
  const trip = readTrip(Object.fromEntries(['from', 'from_time', 'to', 'to_time'].map((name) => [name, text(form, name)])));
  const car = text(form, 'car');
  if (!trip || trip === 'bad') redirect('/cars');
  const page = `/book${tripQuery(trip)}&car=${encodeURIComponent(car)}`;
  await requireProfile(page);
  const values = { licence: text(form, 'licence'), terms: text(form, 'terms') };
  const errors: Record<string, string> = {};
  if (!values.licence) errors.licence = 'Please confirm this to continue.';
  if (!values.terms) errors.terms = 'Please accept the terms and conditions to continue.';
  if (Object.keys(errors).length) return { errors, values };

  // Never book at a price the customer hasn't seen.
  const offer = (await browseCars(await loadSettings(), trip, car)).cars?.[0];
  if (offer?.available && String(offer.rental_total_pesewas) !== text(form, 'total')) {
    revalidatePath('/book');
    return { values, message: `The price is now ${formatMoney(offer.rental_total_pesewas!)}. Send your request again if you agree.` };
  }
  const supabase = await createUserClient();
  const { data, error } = await supabase.rpc('request_booking', {
    p_car: car, p_pickup: trip.pickup, p_return: trip.back, p_terms_version: text(form, 'terms_version') || null,
    p_accept_terms: true, p_has_valid_licence: true,
  });
  if (error) {
    // The page then says the car was just booked, or shows the newest terms.
    revalidatePath('/book');
    return error.hint === 'just_booked' ? { values } : { values, message: explain('Booking request', error) };
  }
  sendMessagesSoon();
  redirect(`/bookings/${data.id}?sent=1`);
}

export async function cancelBooking(_: FormState, form: FormData): Promise<FormState> {
  await requireProfile('/bookings');
  const id = text(form, 'booking');
  const { error } = await (await createUserClient()).rpc('cancel_booking', { p_booking: id });
  if (error) return { message: explain('Cancelling', error) };
  sendMessagesSoon();
  redirect(`/bookings/${id}`);
}
