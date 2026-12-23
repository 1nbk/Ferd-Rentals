// The chosen dates and filters, as they appear in the page address.
// Ghana is on UTC all year, so Ghana times are written with a Z.

export type Params = Record<string, string | string[] | undefined>;
export type TripFields = { from: string; from_time: string; to: string; to_time: string };
export type Trip = { fields: TripFields; pickup: string; back: string };
export type Settings = { opens: string; closes: string; returnOpens: string; returnCloses: string; noticeMinutes: number };

const DAY = 86_400_000;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? '';

export const ghanaDate = (time: number) => new Date(time).toISOString().slice(0, 10);

function toIso(date: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const value = new Date(`${date}T${time}:00Z`);
  // Refuses dates that don't exist, such as 31 February.
  return !Number.isNaN(value.getTime()) && value.toISOString().startsWith(`${date}T${time}`) ? value.toISOString() : null;
}

/** null when no dates were chosen, 'bad' when they can't be understood. */
export function readTrip(params: Params): Trip | null | 'bad' {
  const fields = { from: one(params.from), from_time: one(params.from_time), to: one(params.to), to_time: one(params.to_time) };
  if (!fields.from && !fields.to) return null;
  const pickup = toIso(fields.from, fields.from_time);
  const back = toIso(fields.to, fields.to_time);
  return pickup && back ? { fields, pickup, back } : 'bad';
}

/** Two days from the first 10 AM that gives enough notice. */
export function suggestTrip(settings: Settings, now: number): TripFields {
  const time = settings.opens <= '10:00' && settings.closes >= '10:00' ? '10:00' : settings.opens;
  let day = now + DAY;
  while (Date.parse(`${ghanaDate(day)}T${time}:00Z`) < now + settings.noticeMinutes * 60_000) day += DAY;
  const back = time < settings.returnOpens ? settings.returnOpens : time > settings.returnCloses ? settings.returnCloses : time;
  return { from: ghanaDate(day), from_time: time, to: ghanaDate(day + 2 * DAY), to_time: back };
}

/** Every half hour between two times, including both ends. */
export function halfHours(first: string, last: string): string[] {
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  const times: string[] = [];
  for (let at = minutes(first); at <= minutes(last); at += 30) {
    times.push(`${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`);
  }
  return times;
}

export function clock(time: string): string {
  const hour = Number(time.slice(0, 2));
  return `${hour % 12 || 12}:${time.slice(3, 5)} ${hour < 12 ? 'AM' : 'PM'}`;
}

export function formatWhen(iso: string): string {
  const day = new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Africa/Accra' });
  // Non-breaking spaces, so a date is never split across two lines.
  return `${day}, ${clock(iso.slice(11, 16))}`.replaceAll(' ', '\u00a0');
}

/** "8 Jan to 11 Jan" */
export function shortDates(trip: Trip): string {
  const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Accra' });
  return `${day(trip.pickup)} to ${day(trip.back)}`;
}

export const formatTimes = (trip: Trip) => `${clock(trip.fields.from_time)} to ${clock(trip.fields.to_time)}`;

export const tripQuery = (trip: Trip | null) => (trip ? `?${new URLSearchParams(trip.fields)}` : '');

export type Filters = { type: string; gearbox: string; seats: number; max: number };
type Filterable = { car_type: string | null; transmission: string | null; seats: number | null; daily_price_pesewas: number };

export function readFilters(params: Params): Filters {
  const number = (value: string) => (/^\d{1,7}$/.test(value) ? Number(value) : 0);
  return { type: one(params.type), gearbox: one(params.gearbox), seats: number(one(params.seats)), max: number(one(params.max)) };
}

/** Seats means at least this many. Max is the highest daily price in cedis. */
export const matches = (car: Filterable, f: Filters) =>
  (!f.type || car.car_type === f.type) && (!f.gearbox || car.transmission === f.gearbox)
  && (!f.seats || (car.seats ?? 0) >= f.seats) && (!f.max || car.daily_price_pesewas <= f.max * 100);
