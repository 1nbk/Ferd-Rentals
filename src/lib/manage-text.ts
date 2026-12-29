// Plain words for the activity log, and the business settings form. No database here, so tests can use it.
import type { BookingStatus } from './bookings.ts';
import { formatMoney, toPesewas, typedMoney } from './money.ts';
import { toInternationalPhone } from './phone.ts';
import { methodText, staffStatus, when } from './staff-text.ts';
import { clock } from './trip.ts';

export const roleText = { customer: 'Customer', admin: 'Admin', superadmin: 'Superadmin' };
export const refundText = { goodwill: 'Goodwill', due_back: 'Money due back' };

export type AllSettings = {
  phone: string | null; whatsapp: string | null; pickup_opens: string; pickup_closes: string; return_opens: string; return_closes: string;
  min_notice_minutes: number; pending_expiry_minutes: number; preparation_gap_minutes: number; max_pending_requests: number;
  late_return_charge_pesewas: number | null;
};
const hours = (minutes: number) => `${minutes / 60} ${minutes === 60 ? 'hour' : 'hours'}`;
const time = (value: string) => clock(value.slice(0, 5));
const settingText: { [K in keyof AllSettings]: [string, (value: never) => string] } = {
  phone: ['Phone', String], whatsapp: ['WhatsApp', String],
  pickup_opens: ['Pickups from', time], pickup_closes: ['Pickups until', time], return_opens: ['Returns from', time], return_closes: ['Returns until', time],
  min_notice_minutes: ['Notice for online requests', hours], pending_expiry_minutes: ['Requests expire after', hours],
  preparation_gap_minutes: ['Preparation gap', hours], max_pending_requests: ['Requests waiting at once', String],
  late_return_charge_pesewas: ['Late return charge', formatMoney],
};

/** The settings as the form shows them. */
export const settingFields = (s: AllSettings): Record<string, string> => ({
  phone: s.phone ?? '', whatsapp: s.whatsapp ?? '',
  ...Object.fromEntries((['pickup_opens', 'pickup_closes', 'return_opens', 'return_closes'] as const).map((name) => [name, s[name].slice(0, 5)])),
  notice: String(s.min_notice_minutes / 60), expiry: String(s.pending_expiry_minutes / 60), gap: String(s.preparation_gap_minutes / 60),
  max_pending: String(s.max_pending_requests), late_charge: s.late_return_charge_pesewas ? typedMoney(s.late_return_charge_pesewas) : '',
});

/** Checks the settings form. Problems go into `errors`. */
export function readSettings(values: Record<string, string>, errors: Record<string, string>): AllSettings {
  const phone = (name: string) => {
    if (!values[name]) return null;
    const number = toInternationalPhone(values[name]);
    if (!number) errors[name] = 'Enter a number, such as 024 123 4567, or leave it empty.';
    return number;
  };
  const minutes = (name: string, low: number, high: number) => {
    const amount = /^\d{1,3}(\.\d{1,2})?$/.test(values[name]) ? Math.round(Number(values[name]) * 60) : -1;
    if (amount < low * 60 || amount > high * 60) errors[name] = `Enter hours from ${low} to ${high}, such as ${Math.max(low, 2)} or 2.5.`;
    return amount;
  };
  for (const kind of ['pickup', 'return'] as const) {
    const [opens, closes] = [values[`${kind}_opens`], values[`${kind}_closes`]].map((one) => (/^\d{2}:\d{2}/.test(one) ? one.slice(0, 5) : ''));
    if (!opens) errors[`${kind}_opens`] = 'Enter a time.';
    if (!closes) errors[`${kind}_closes`] = 'Enter a time.';
    else if (opens >= closes) errors[`${kind}_closes`] = 'This must be later than the first time.';
  }
  const max = /^\d{1,2}$/.test(values.max_pending) ? Number(values.max_pending) : 0;
  if (!max) errors.max_pending = 'Enter a number from 1 to 99.';
  const late = values.late_charge ? toPesewas(values.late_charge) : null;
  if (values.late_charge && !late) errors.late_charge = 'Enter an amount in cedis, such as 250, or leave it empty.';
  return {
    phone: phone('phone'), whatsapp: phone('whatsapp'), pickup_opens: values.pickup_opens, pickup_closes: values.pickup_closes,
    return_opens: values.return_opens, return_closes: values.return_closes, min_notice_minutes: minutes('notice', 0, 168),
    pending_expiry_minutes: minutes('expiry', 1, 168), preparation_gap_minutes: minutes('gap', 0, 72), max_pending_requests: max, late_return_charge_pesewas: late,
  };
}

export const logKinds = {
  bookings: ['Bookings', ['booking_created', 'booking_status_changed', 'booking_details_changed']],
  money: ['Payments and refunds', ['payment_recorded', 'payment_voided', 'charge_added', 'refund_recorded', 'refund_voided']],
  cars: ['Prices and cars', ['price_changed', 'car_archived']],
  people: ['People', ['role_changed', 'customer_blocked', 'customer_unblocked', 'first_superadmin_created']],
  settings: ['Settings and terms', ['settings_changed', 'terms_published']],
} as const satisfies Record<string, readonly [string, readonly string[]]>;
export type LogKind = keyof typeof logKinds;

export type LogEntry = { id: number; happened_at: string; actor_id: string | null; action: string; entity: string; entity_id: string | null; details: Record<string, unknown> };
const titles: Record<string, string> = {
  booking_created: 'Booking made', booking_status_changed: 'Booking status changed', booking_details_changed: 'Booking changed',
  payment_recorded: 'Payment recorded', payment_voided: 'Payment voided', charge_added: 'Extra charge added', refund_recorded: 'Refund recorded', refund_voided: 'Refund voided',
  price_changed: 'Price changed', car_archived: 'Car archived', role_changed: 'Role changed', customer_blocked: 'Customer blocked', customer_unblocked: 'Customer unblocked',
  first_superadmin_created: 'First superadmin created', settings_changed: 'Settings changed', terms_published: 'Terms published',
};
const bookingFields: Record<string, string> = { pickup_at: 'Pickup', return_at: 'Return', pickup_place: 'Pickup place', pickup_landmark: 'Landmark',
  pickup_map_url: 'Map link', return_place: 'Return place', rental_total_pesewas: 'Rental total' };
const chargeKinds: Record<string, string> = { extension: 'Extra days', damage: 'Damage', late: 'Late return', other: 'Other' };

/** What happened, as a title and short lines. */
export function logText({ action, details }: Pick<LogEntry, 'action' | 'details'>): { title: string; lines: string[] } {
  const title = titles[action] ?? action.replaceAll('_', ' ');
  const { from, to } = details as { from?: unknown; to?: unknown };
  const reason = typeof details.reason === 'string' && details.reason ? [`Reason: ${details.reason}`] : [];
  const change = (before: string, after: string) => `${before} to ${after}`;
  const money = (value: unknown) => (typeof value === 'number' ? formatMoney(value) : 'not set');
  switch (action) {
    case 'booking_created': return { title, lines: [details.source === 'online' ? 'Requested online' : 'Made by staff'] };
    case 'booking_status_changed': return { title, lines: [change(staffStatus[from as BookingStatus], staffStatus[to as BookingStatus]), ...reason] };
    case 'booking_details_changed': case 'settings_changed': {
      const [before, after] = [from ?? {}, to ?? {}] as Record<string, unknown>[];
      const lines = Object.keys(after).filter((key) => before[key] !== after[key]).flatMap((key) => {
        const setting = action === 'settings_changed' ? settingText[key as keyof AllSettings] : undefined;
        const label = setting?.[0] ?? bookingFields[key];
        if (!label) return [];
        const show = (value: unknown) => (value == null || value === '' ? 'empty' : setting ? setting[1](value as never)
          : key.endsWith('_at') ? when(String(value)) : key.endsWith('_pesewas') ? money(value) : String(value));
        return [`${label}: ${change(show(before[key]), show(after[key]))}`];
      });
      return { title, lines };
    }
    case 'price_changed': return { title, lines: [change(money(from), money(to))] };
    case 'role_changed': return { title, lines: [change(roleText[from as keyof typeof roleText], roleText[to as keyof typeof roleText])] };
    case 'terms_published': return { title, lines: [`Version ${details.version}`] };
    case 'charge_added': return { title, lines: [`${money(details.amount_pesewas)}, ${(chargeKinds[String(details.kind)] ?? 'Other').toLowerCase()}`] };
    case 'payment_recorded': case 'payment_voided': case 'refund_recorded': case 'refund_voided': {
      const kind = refundText[details.kind as keyof typeof refundText];
      return { title, lines: [`${money(details.amount_pesewas)}, ${(methodText[String(details.method)] ?? '').toLowerCase()}${kind ? `, ${kind.toLowerCase()}` : ''}`, ...reason] };
    }
    default: return { title, lines: reason };
  }
}

const isDay = (value: unknown): value is string => typeof value === 'string' && /^20\d\d-\d\d-\d\d$/.test(value)
  && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
/** The first and last day of the report. Starts with this month. */
export function readPeriod(params: { from?: unknown; to?: unknown }, today: string): { from: string; to: string } {
  const from = isDay(params.from) ? params.from : `${today.slice(0, 7)}-01`;
  return { from, to: isDay(params.to) ? params.to : from > today ? from : today };
}
export function lastMonth(today: string): { from: string; to: string } {
  const end = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  end.setUTCDate(0);
  const to = end.toISOString().slice(0, 10);
  return { from: `${to.slice(0, 7)}-01`, to };
}
