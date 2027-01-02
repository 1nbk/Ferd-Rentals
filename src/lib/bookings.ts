import 'server-only';
import { createPublicClient } from './supabase/public';
import { createUserClient } from './supabase/server';

export type BookingStatus = 'pending' | 'confirmed' | 'active' | 'completed' | 'declined' | 'cancelled' | 'expired' | 'no_show';
export type Booking = {
  id: string; reference: string; status: BookingStatus; pickup_at: string; return_at: string; rental_days: number;
  rental_total_pesewas: number; pickup_place: string | null; pickup_landmark: string | null; pickup_map_url: string | null;
  return_place: string | null; closed_reason: string | null; expires_at: string | null; cars: { make: string; model: string } | null;
  photo?: { src: string; alt: string; is_sample: boolean };
};
type Row = Booking & { cars: { make: string; model: string; car_photos: { storage_path: string; alt_text: string; sort_order: number; is_sample: boolean }[] } | null };

export const statusText: Record<BookingStatus, string> = {
  pending: 'Waiting for our call', confirmed: 'Confirmed', active: 'You have the car', completed: 'Completed',
  declined: 'Declined', cancelled: 'Cancelled', expired: 'Expired', no_show: 'Not collected',
};
export const isCurrent = (booking: Booking) => ['pending', 'confirmed', 'active'].includes(booking.status);

/** This customer's own bookings, newest pickup first. */
export async function loadBookings(customer: string, id?: string): Promise<Booking[]> {
  const supabase = await createUserClient();
  let query = supabase.from('bookings').select(`id, reference, status, pickup_at, return_at, rental_days,
    rental_total_pesewas, pickup_place, pickup_landmark, pickup_map_url, return_place, closed_reason, expires_at, cars (make, model, car_photos (storage_path, alt_text, sort_order, is_sample))`)
    .eq('customer_id', customer).order('pickup_at', { ascending: false });
  if (id) query = query.eq('id', id);
  const { data, error } = await query.overrideTypes<Row[], { merge: false }>();
  if (error) throw new Error(`Could not load bookings: ${error.message}`);
  const now = new Date().toISOString();
  const files = supabase.storage.from('car-photos');
  const firstPhoto = ({ cars }: Row): Booking['photo'] => {
    const photo = cars?.car_photos.toSorted((a, b) => a.sort_order - b.sort_order)[0];
    return photo && { src: files.getPublicUrl(photo.storage_path).data.publicUrl, alt: photo.alt_text, is_sample: photo.is_sample };
  };
  return data.map((booking) => ({
    ...booking, photo: firstPhoto(booking), pickup_at: new Date(booking.pickup_at).toISOString(), return_at: new Date(booking.return_at).toISOString(),
    // A request that ran out is closed within a minute. Until then, show it correctly.
    status: booking.status === 'pending' && booking.expires_at && new Date(booking.expires_at).toISOString() <= now ? 'expired' : booking.status,
  }));
}

/** Empty until a superadmin adds the numbers, and then the buttons appear. */
export async function businessNumbers(): Promise<{ phone: string | null; whatsapp: string | null }> {
  const { data } = await createPublicClient(60).from('business_settings').select('phone, whatsapp').single();
  return data ?? { phone: null, whatsapp: null };
}

export type Terms = { id: string; version: number; body: string; is_placeholder: boolean; published_at: string };
export async function currentTerms(): Promise<Terms> {
  const { data, error } = await createPublicClient().from('terms_versions')
    .select('id, version, body, is_placeholder, published_at').order('version', { ascending: false }).limit(1).single();
  if (error) throw new Error(`Could not load the terms: ${error.message}`);
  return data;
}
