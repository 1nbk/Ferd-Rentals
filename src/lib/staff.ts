import 'server-only';
import { notFound } from 'next/navigation';
import { requireProfile, type Profile } from './account';
import type { BookingStatus } from './bookings';
import { readRange, type RentalRecord } from './rental';
import type { MessageDetails, MessageEvent } from './messages/text';
import { likePattern, type BookingSearch } from './staff-text';
import { createUserClient } from './supabase/server';

/** Every staff page and action starts here. The database checks the role again on its own. */
export async function requireStaff(returnTo = '/staff'): Promise<Profile> {
  const profile = await requireProfile(returnTo);
  if (profile.role !== 'admin' && profile.role !== 'superadmin') notFound();
  return profile;
}

export type StaffBooking = {
  id: string; reference: string; source: 'online' | 'staff'; status: BookingStatus; created_at: string; expires_at: string | null;
  customer_id: string | null; customer_name: string; customer_phone: string; customer_whatsapp: string | null; customer_email: string | null;
  contact_method: 'email' | 'sms' | 'whatsapp'; pickup_at: string; return_at: string; daily_price_pesewas: number;
  rental_days: number; rental_total_pesewas: number; pickup_place: string | null; pickup_landmark: string | null;
  pickup_map_url: string | null; return_place: string | null; closed_reason: string | null; car_id: string; terms_version_id: string | null;
  cars: { make: string; model: string; car_private: { number_plate: string | null } | null };
  contact_calls: { customer_reached: boolean }[];
};
const COLUMNS = `id, reference, source, status, created_at, expires_at, customer_id, customer_name, customer_phone, customer_whatsapp,
  customer_email, contact_method, pickup_at, return_at, daily_price_pesewas, rental_days, rental_total_pesewas, pickup_place,
  pickup_landmark, pickup_map_url, return_place, closed_reason, car_id, terms_version_id, cars!inner (make, model, car_private (number_plate)), contact_calls (customer_reached)`;

export type StaffMessage = {
  id: string; booking_id: string; event: MessageEvent; channel: 'email' | 'sms' | 'whatsapp';
  status: 'queued' | 'sending' | 'sent' | 'failed' | 'staff_task'; recipient: string; details: MessageDetails; created_at: string;
  sent_at: string | null; handled_at: string | null; last_error: string | null; bookings: { status: BookingStatus };
};
const MESSAGE = 'id, booking_id, event, channel, status, recipient, details, created_at, sent_at, handled_at, last_error, bookings (status)';

const iso = (value: string) => new Date(value).toISOString();
/** The website writes dates from UTC text, and shows a request that ran out as expired straight away. */
const tidy = (rows: StaffBooking[]): StaffBooking[] => rows.map((row) => ({
  ...row, pickup_at: iso(row.pickup_at), return_at: iso(row.return_at), created_at: iso(row.created_at), expires_at: row.expires_at && iso(row.expires_at),
  status: row.status === 'pending' && row.expires_at && iso(row.expires_at) <= new Date().toISOString() ? 'expired' : row.status,
}));

type Answer<T> = { data: T | null; error: { message: string } | null };
export async function must<T>(what: string, call: PromiseLike<Answer<unknown>>): Promise<T> {
  const { data, error } = await call;
  if (error) throw new Error(`Could not load ${what}: ${error.message}`);
  return data as T;
}

/** Everything that needs doing now, oldest or most urgent first. */
export async function loadToday(now: number) {
  const supabase = await createUserClient();
  const time = new Date(now).toISOString();
  const tomorrow = new Date(Date.parse(`${time.slice(0, 10)}T00:00:00Z`) + 86_400_000).toISOString();
  const bookings = () => supabase.from('bookings').select(COLUMNS);
  const [calls, tasks, failed, pickups, out] = await Promise.all([
    must<StaffBooking[]>('calls', bookings().eq('status', 'pending').gt('expires_at', time).order('created_at')),
    must<StaffMessage[]>('WhatsApp messages', supabase.from('messages').select(MESSAGE).eq('status', 'staff_task').order('created_at')),
    must<StaffMessage[]>('failed messages', supabase.rpc('failures_to_handle').select(MESSAGE)),
    must<StaffBooking[]>('pickups', bookings().eq('status', 'confirmed').lt('pickup_at', tomorrow).order('pickup_at')),
    must<StaffBooking[]>('returns', bookings().eq('status', 'active').lt('return_at', tomorrow).order('return_at')),
  ]);
  const returns = tidy(out);
  const overdue = await Promise.all(returns.filter((one) => one.return_at < time).map(async (booking) => ({
    booking, nextAffected: (await loadMoney(booking.id)).next_booking_affected })));
  return { calls: tidy(calls), tasks, failed, pickups: tidy(pickups), returns: returns.filter((one) => one.return_at >= time), overdue };
}

export const PAGE_SIZE = 25;
export async function searchBookings(search: BookingSearch, customer?: string): Promise<{ bookings: StaffBooking[]; more: boolean }> {
  const supabase = await createUserClient();
  let query = supabase.from('bookings').select(COLUMNS);
  const time = new Date().toISOString();
  if (search.status === 'pending') query = query.eq('status', 'pending').gt('expires_at', time);
  else if (search.status === 'expired') query = query.or(`status.eq.expired,and(status.eq.pending,expires_at.lte.${time})`);
  else if (search.status) query = query.eq('status', search.status);
  if (customer) query = query.eq('customer_id', customer);
  if (search.car) query = query.eq('car_id', search.car);
  if (search.date) {
    // Any booking that includes some part of this day.
    query = query.lt('pickup_at', new Date(Date.parse(`${search.date}T00:00:00Z`) + 86_400_000).toISOString()).gte('return_at', `${search.date}T00:00:00Z`);
  }
  const like = likePattern(search.q);
  if (like) query = query.or(['customer_name', 'customer_phone', 'customer_email', 'reference'].map((column) => `${column}.ilike."${like}"`).join());
  const from = (search.page - 1) * PAGE_SIZE;
  const rows = await must<StaffBooking[]>('bookings', query.order('pickup_at', { ascending: false }).order('id').range(from, from + PAGE_SIZE));
  return { bookings: tidy(rows.slice(0, PAGE_SIZE)), more: rows.length > PAGE_SIZE };
}

export type CarName = { id: string; archived_at: string | null; make: string; model: string; car_private: { number_plate: string | null } | null };
export const loadCarNames = async () => must<CarName[]>('cars', (await createUserClient()).from('cars')
  .select('id, make, model, archived_at, car_private (number_plate)').order('make').order('model').order('id'));

export async function loadStaffBooking(id: string): Promise<StaffBooking> {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  const [booking] = tidy(await must<StaffBooking[]>('the booking', (await createUserClient()).from('bookings').select(COLUMNS).eq('id', id)));
  return booking ?? notFound();
}

export type Money = { paid_pesewas: number; refunded_pesewas: number; balance_pesewas: number; refund_due_pesewas: number; next_booking_affected: boolean };
export const loadMoney = async (id: string) =>
  (await must<Money[]>('payments', (await createUserClient()).rpc('staff_booking_summary', { p_booking: id })))[0];

const RECORD = `staff_notes, licence_expires_on, licence_checked_at, documents_signed_at, document_photo_path, handed_over_at, mileage_out,
  fuel_out_percent, returned_at, mileage_in, fuel_in_percent, damage_notes, gap_was_shortened`;

export type Payment = { id: string; amount_pesewas: number; method: string; reference: string | null; recorded_at: string; voided_at: string | null; void_reason: string | null; profiles: { full_name: string } | null };
export type Refund = { id: string; kind: 'goodwill' | 'due_back'; amount_pesewas: number; method: string; refunded_on: string; reason: string; voided_at: string | null; void_reason: string | null; profiles: { full_name: string } | null };
export type ExtraCharge = { id: string; kind: 'extension' | 'damage' | 'late' | 'other'; amount_pesewas: number; extra_days: number | null; note: string | null; created_at: string };
export type PrivatePhoto = { stage: 'handover' | 'return' | 'document'; url: string };
/** Payments, refunds, extra charges and private photos. The photo links stop working after half an hour. */
export async function loadRental(id: string, record: RentalRecord | null) {
  const supabase = await createUserClient();
  const [payments, refunds, charges, photos] = await Promise.all([
    must<Payment[]>('payments', supabase.from('payments').select('id, amount_pesewas, method, reference, recorded_at, voided_at, void_reason, profiles!payments_recorded_by_fkey (full_name)').eq('booking_id', id).order('recorded_at')),
    must<Refund[]>('refunds', supabase.from('refunds').select('id, kind, amount_pesewas, method, refunded_on, reason, voided_at, void_reason, profiles!refunds_recorded_by_fkey (full_name)').eq('booking_id', id).order('recorded_at')),
    must<ExtraCharge[]>('charges', supabase.from('charges').select('id, kind, amount_pesewas, extra_days, note, created_at').eq('booking_id', id).order('created_at')),
    must<{ stage: 'handover' | 'return'; storage_path: string }[]>('photos', supabase.from('condition_photos').select('stage, storage_path').eq('booking_id', id).order('created_at').order('id')),
  ]);
  const sign = async (bucket: string, items: { stage: PrivatePhoto['stage']; storage_path: string }[]): Promise<PrivatePhoto[]> => {
    if (!items.length) return [];
    const { data } = await supabase.storage.from(bucket).createSignedUrls(items.map((item) => item.storage_path), 1800);
    return (data ?? []).flatMap((link, index) => (link.signedUrl ? [{ stage: items[index].stage, url: link.signedUrl }] : []));
  };
  const document = record?.document_photo_path ? [{ stage: 'document' as const, storage_path: record.document_photo_path }] : [];
  const links = await Promise.all([sign('rental-documents', document), sign('condition-photos', photos)]);
  return { payments, refunds, charges, photos: links.flat() };
}

/** Empty until a superadmin decides it. */
export const loadLateCharge = async () =>
  (await must<{ late_return_charge_pesewas: number | null }>('settings', (await createUserClient()).rpc('get_all_settings'))).late_return_charge_pesewas;

export type StaffCar = {
  id: string; make: string; model: string; year: number | null; car_type: string | null; transmission: 'automatic' | 'manual' | null; seats: number | null;
  features: string[]; description: string | null; daily_price_pesewas: number | null; is_hidden: boolean; archived_at: string | null; has_sample_details: boolean;
  car_private: { number_plate: string | null; staff_notes: string | null } | null;
  car_photos: { id: string; storage_path: string; alt_text: string; sort_order: number; is_sample: boolean }[];
};
export async function loadStaffCars(id?: string): Promise<(StaffCar & { photos: (StaffCar['car_photos'][number] & { src: string })[] })[]> {
  const supabase = await createUserClient();
  let query = supabase.from('cars').select(`id, make, model, year, car_type, transmission, seats, features, description, daily_price_pesewas, is_hidden,
    archived_at, has_sample_details, car_private (number_plate, staff_notes), car_photos (id, storage_path, alt_text, sort_order, is_sample)`).order('make').order('model').order('id');
  query = id ? query.eq('id', id) : query.is('archived_at', null);
  const cars = await must<StaffCar[]>('cars', query);
  return cars.map((car) => ({ ...car, photos: car.car_photos.sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id))
    .map((photo) => ({ ...photo, src: supabase.storage.from('car-photos').getPublicUrl(photo.storage_path).data.publicUrl })) }));
}

type Held = { id: string; car_id: string; kind: 'booking' | 'servicing'; during: string; note: string | null;
  bookings: { id: string; reference: string; status: BookingStatus; customer_name: string; pickup_at: string; return_at: string; expires_at: string | null } | null };
export type CalendarItem = { id: string; car_id: string; kind: Held['kind']; start: string; end: string; note: string | null; late: boolean; booking: Held['bookings'] };
/** Everything that holds a car between two dates, and cars that are still out late. */
export async function loadCalendar(from: string, to: string): Promise<CalendarItem[]> {
  const supabase = await createUserClient();
  const now = new Date().toISOString();
  const held = () => supabase.from('reservations').select('id, car_id, kind, during, note, bookings (id, reference, status, customer_name, pickup_at, return_at, expires_at)').is('released_at', null);
  const [inside, out] = await Promise.all([
    must<Held[]>('the calendar', held().overlaps('during', `[${from}T00:00:00Z,${to}T00:00:00Z)`)),
    must<{ id: string }[]>('late cars', supabase.from('bookings').select('id').eq('status', 'active').lt('return_at', now)),
  ]);
  const late = out.length ? await must<Held[]>('late cars', held().in('booking_id', out.map((one) => one.id))) : [];
  const all = new Map([...inside, ...late].map((one) => [one.id, one]));
  return [...all.values()].filter((one) => !(one.bookings?.status === 'pending' && one.bookings.expires_at && iso(one.bookings.expires_at) <= now)).map((one) => {
    const { start, end } = readRange(one.during);
    const back = one.bookings && iso(one.bookings.return_at);
    const isLate = one.bookings?.status === 'active' && back! < now;
    // The preparation gap isn't part of the rental, so it isn't shown.
    return { id: one.id, car_id: one.car_id, kind: one.kind, start, end: isLate ? now : back && back < end ? back : end, note: one.note, late: isLate, booking: one.bookings };
  }).filter((one) => one.late || (one.end > `${from}T00:00:00.000Z` && one.start < `${to}T00:00:00.000Z`)).sort((a, b) => a.start.localeCompare(b.start));
}

export type Customer = { id: string; full_name: string; date_of_birth: string; email: string; phone: string; whatsapp: string | null;
  contact_method: 'email' | 'sms' | 'whatsapp'; is_blocked: boolean; blocked_reason: string | null; created_at: string };
const CUSTOMER = 'id, full_name, date_of_birth, email, phone, whatsapp, contact_method, is_blocked, blocked_reason, created_at';
export async function searchCustomers(q: string, page: number): Promise<{ customers: Customer[]; more: boolean }> {
  let query = (await createUserClient()).from('profiles').select(CUSTOMER).eq('role', 'customer');
  const like = likePattern(q);
  if (like) query = query.or(['full_name', 'phone', 'whatsapp', 'email'].map((column) => `${column}.ilike."${like}"`).join());
  const from = (page - 1) * PAGE_SIZE;
  const rows = await must<Customer[]>('customers', query.order('full_name').order('id').range(from, from + PAGE_SIZE));
  return { customers: rows.slice(0, PAGE_SIZE), more: rows.length > PAGE_SIZE };
}
export async function loadCustomer(id: string): Promise<Customer | null> {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return null;
  return (await must<Customer[]>('the customer', (await createUserClient()).from('profiles').select(CUSTOMER).eq('id', id).eq('role', 'customer')))[0] ?? null;
}

export type Call = { id: string; called_at: string; channel: 'phone' | 'whatsapp'; customer_reached: boolean; notes: string | null; profiles: { full_name: string } | null };
export async function loadHistory(id: string) {
  const supabase = await createUserClient();
  const [calls, messages, records] = await Promise.all([
    must<Call[]>('calls', supabase.from('contact_calls').select('id, called_at, channel, customer_reached, notes, profiles (full_name)').eq('booking_id', id).order('called_at', { ascending: false })),
    must<StaffMessage[]>('messages', supabase.from('messages').select(MESSAGE).eq('booking_id', id).order('created_at', { ascending: false })),
    must<RentalRecord[]>('the rental', supabase.from('rental_records').select(RECORD).eq('booking_id', id)),
  ]);
  return { calls, messages, notes: records[0]?.staff_notes ?? null, record: records[0] ?? null };
}

export type Quote = { car_id: string; make: string; model: string; number_plate: string | null; daily_price_pesewas: number;
  rental_days: number; rental_total_pesewas: number; is_free: boolean };
/** Free cars and prices for staff. `problem` is safe to show. */
export async function staffQuote(pickup: string, back: string, booking?: string): Promise<{ quotes: Quote[]; problem?: undefined } | { quotes: null; problem: string }> {
  const { data, error } = await (await createUserClient()).rpc('staff_quote', { p_pickup: pickup, p_return: back, p_booking: booking ?? null });
  if (!error) return { quotes: data };
  if (!error.hint) throw new Error(`Could not load prices: ${error.message}`);
  return { quotes: null, problem: `${error.message}.` };
}
