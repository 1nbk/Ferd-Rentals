// Small pieces of text and page addresses for the staff area. No database here, so tests can use them.
import type { BookingStatus } from './bookings.ts';
import { writeMessage, type MessageDetails, type MessageEvent } from './messages/text.ts';
import { toInternationalPhone } from './phone.ts';
import { formatWhen, type Params, type TripFields } from './trip.ts';

export const staffStatus: Record<BookingStatus, string> = {
  pending: 'Needs a call', confirmed: 'Confirmed', active: 'Customer has the car', completed: 'Completed',
  declined: 'Declined', cancelled: 'Cancelled', expired: 'Expired', no_show: 'No-show',
};
export const eventText: Record<MessageEvent, string> = {
  received: 'Request received', confirmed: 'Booking confirmed', changed: 'Booking changed', declined: 'Request declined',
  cancelled: 'Booking cancelled', expired: 'Request expired', pickup_reminder: 'Pickup reminder', return_reminder: 'Return reminder',
  completed: 'Rental completed',
};
export const channelText = { email: 'Email', sms: 'SMS', whatsapp: 'WhatsApp' };

export const methodText: Record<string, string> = { cash: 'Cash', mobile_money: 'Mobile money', bank_transfer: 'Bank transfer', card: 'Card' };
export function chargeText(charge: { kind: string; extra_days: number | null }): string {
  if (charge.kind === 'extension') return `for ${charge.extra_days} extra ${charge.extra_days === 1 ? 'day' : 'days'}`;
  return { damage: 'for damage', late: 'for a late return' }[charge.kind] ?? 'other';
}

/** "8 Jan 2027" */
export const dayText = (date: string) => new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).replaceAll(' ', '\u00a0');
export const when = (value: string) => formatWhen(new Date(value).toISOString());

export const whatsappLink = (number: string, text: string) => `https://wa.me/${number.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
export const messageLink = (message: { recipient: string; event: MessageEvent; details: MessageDetails }) =>
  whatsappLink(message.recipient, writeMessage(message.event, 'whatsapp', message.details).text);
/** Opens a chat to arrange the call or ask a question. */
export const contactLink = (b: { customer_whatsapp: string; customer_name: string; reference: string; cars: { make: string; model: string } }) =>
  whatsappLink(b.customer_whatsapp, `Hello ${b.customer_name}, this is Ferds Rentals about your booking ${b.reference} for the ${b.cars.make} ${b.cars.model}. When is a good time to call you?`);

/** Two cars of the same model without number plates still need different names. */
export function carNames(cars: { id: string; make: string; model: string; car_private: { number_plate: string | null } | null }[]): [string, string][] {
  return cars.map((car, index) => {
    const name = `${car.make} ${car.model}`;
    const same = cars.filter((other) => `${other.make} ${other.model}` === name);
    const plate = car.car_private?.number_plate;
    return [car.id, plate ? `${name} (${plate})` : same.length > 1 ? `${name} (${cars.slice(0, index + 1).filter((other) => same.includes(other)).length})` : name];
  });
}

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? '';
export type BookingSearch = { q: string; status: BookingStatus | ''; date: string; car: string; page: number };
export function readSearch(params: Params): BookingSearch {
  const [status, date, car, page] = [one(params.status), one(params.date), one(params.car), one(params.page)];
  const realDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(`${date}T00:00:00Z`));
  return {
    q: one(params.q).trim().slice(0, 80), status: Object.hasOwn(staffStatus, status) ? status as BookingStatus : '',
    date: realDate ? date : '', car: /^[0-9a-f-]{36}$/i.test(car) ? car : '', page: /^[1-9]\d{0,3}$/.test(page) ? Number(page) : 1,
  };
}
export function searchQuery(search: BookingSearch, page: number): string {
  const { q, status, date, car } = search;
  const kept = Object.entries({ q, status, date, car, page: page > 1 ? String(page) : '' }).filter(([, value]) => value);
  return kept.length ? `?${new URLSearchParams(kept)}` : '';
}

/** Only letters, digits and a few signs reach the database search. Ghana numbers match however they are typed. */
export function likePattern(q: string): string {
  const digits = q.replace(/[\s()-]/g, '');
  const text = toInternationalPhone(q) ?? (/^0\d{2,8}$/.test(digits) ? digits.slice(1) : /^\+?\d{3,}$/.test(digits) ? digits : q);
  const safe = text.replace(/[^\p{L}\p{M}\p{N}@.+' -]/gu, '').trim();
  return safe && `%${safe}%`;
}

/** A booking's own times, as the date fields hold them. Ghana is on UTC. */
export function tripFields(pickup: string, back: string): TripFields {
  const [from, to] = [new Date(pickup).toISOString(), new Date(back).toISOString()];
  return { from: from.slice(0, 10), from_time: from.slice(11, 16), to: to.slice(0, 10), to_time: to.slice(11, 16) };
}
