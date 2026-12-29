import 'server-only';
import { notFound } from 'next/navigation';
import type { Profile } from './account';
import type { BookingStatus } from './bookings';
import { logKinds, type AllSettings, type LogEntry, type LogKind } from './manage-text';
import { must, requireStaff } from './staff';
import { createUserClient } from './supabase/server';

/** Every superadmin page and action starts here. The database checks the role again on its own. */
export async function requireSuperadmin(returnTo = '/staff/manage'): Promise<Profile> {
  const profile = await requireStaff(returnTo);
  if (profile.role !== 'superadmin') notFound();
  return profile;
}

export const loadAllSettings = async () => must<AllSettings>('settings', (await createUserClient()).rpc('get_all_settings'));

export type StaffMember = { id: string; full_name: string; email: string; phone: string; role: 'admin' | 'superadmin' };
export const loadStaffMembers = async () => must<StaffMember[]>('staff', (await createUserClient()).from('profiles')
  .select('id, full_name, email, phone, role').neq('role', 'customer').order('role', { ascending: false }).order('full_name').order('id'));

export type TermsVersion = { id: string; version: number; body: string; is_placeholder: boolean; published_at: string; profiles: { full_name: string } | null };
export const loadTerms = async () => must<TermsVersion[]>('the terms', (await createUserClient()).from('terms_versions')
  .select('id, version, body, is_placeholder, published_at, profiles (full_name)').order('version', { ascending: false }));

export type Report = {
  received: number; refunded: number; goodwill: number; rentals: number;
  methods: { method: string; received: number; refunded: number }[];
  cars: { id: string; make: string; model: string; number_plate: string | null; received: number; refunded: number; rentals: number }[];
  open: { id: string; reference: string; customer_name: string; status: BookingStatus; balance: number; due_back: number }[];
};
/** `problem` is safe to show. */
export async function loadReport(from: string, to: string): Promise<{ report: Report; problem?: undefined } | { report: null; problem: string }> {
  const { data, error } = await (await createUserClient()).rpc('income_report', { p_from: from, p_to: to });
  if (!error) return { report: data };
  if (!error.hint) throw new Error(`Could not load the report: ${error.message}`);
  return { report: null, problem: `${error.message}.` };
}

const PAGE = 40;
export type LogRow = LogEntry & { who: string; about: { text: string; href?: string } | null };
export async function loadLog(kind: LogKind | '', date: string, page: number): Promise<{ rows: LogRow[]; more: boolean }> {
  const supabase = await createUserClient();
  let query = supabase.from('activity_log').select('id, happened_at, actor_id, action, entity, entity_id, details');
  if (kind) query = query.in('action', [...logKinds[kind][1]]);
  if (date) query = query.gte('happened_at', `${date}T00:00:00Z`).lt('happened_at', new Date(Date.parse(date) + 86_400_000).toISOString());
  const from = (page - 1) * PAGE;
  const found = await must<LogEntry[]>('the activity log', query.order('id', { ascending: false }).range(from, from + PAGE));
  const entries = found.slice(0, PAGE);
  const booking = (entry: LogEntry) => (entry.entity === 'booking' ? entry.entity_id : typeof entry.details.booking_id === 'string' ? entry.details.booking_id : null);
  const ids = (list: (string | null)[]) => [...new Set(list.filter((id) => id !== null))];
  const [people, bookings, cars] = await Promise.all([
    must<{ id: string; full_name: string }[]>('people', supabase.from('profiles').select('id, full_name')
      .in('id', ids(entries.flatMap((entry) => [entry.actor_id, entry.entity === 'profile' ? entry.entity_id : null])))),
    must<{ id: string; reference: string }[]>('bookings', supabase.from('bookings').select('id, reference').in('id', ids(entries.map(booking)))),
    must<{ id: string; make: string; model: string }[]>('cars', supabase.from('cars').select('id, make, model').in('id', ids(entries.map((entry) => (entry.entity === 'car' ? entry.entity_id : null))))),
  ]);
  // The log outlives what it is about, so some names are gone.
  const name = (id: string | null) => people.find((one) => one.id === id)?.full_name ?? 'A removed account';
  const about = (entry: LogEntry): LogRow['about'] => {
    const [id, car] = [booking(entry), cars.find((one) => one.id === entry.entity_id)];
    const found = bookings.find((one) => one.id === id);
    if (id) return found ? { text: found.reference, href: `/staff/bookings/${id}` } : { text: 'A removed booking' };
    if (entry.entity === 'car') return car ? { text: `${car.make} ${car.model}`, href: `/staff/cars/${car.id}` } : { text: 'A removed car' };
    return entry.entity === 'profile' ? { text: name(entry.entity_id) } : null;
  };
  return { rows: entries.map((entry) => ({ ...entry, who: entry.actor_id ? name(entry.actor_id) : 'The website', about: about(entry) })), more: found.length > PAGE };
}
