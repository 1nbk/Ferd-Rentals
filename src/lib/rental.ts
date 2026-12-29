// Small rules for handover, returns, photos and the calendar. No database here, so tests can use them.
import { toPesewas } from './money.ts';

export type RentalRecord = {
  staff_notes: string | null; licence_expires_on: string | null; licence_checked_at: string | null; documents_signed_at: string | null;
  document_photo_path: string | null; handed_over_at: string | null; mileage_out: number | null; fuel_out_percent: number | null;
  returned_at: string | null; mileage_in: number | null; fuel_in_percent: number | null; damage_notes: string | null; gap_was_shortened: boolean;
};

/** The step to do now: 1 licence, 2 documents, 3 payment, 4 keys. The database enforces the same order. */
export function handoverStep(record: Pick<RentalRecord, 'licence_expires_on' | 'licence_checked_at' | 'documents_signed_at'> | null, returnAt: string, balance: number): 1 | 2 | 3 | 4 {
  // A later return date can outlast the licence, and then it has to be checked again.
  if (!record?.licence_checked_at || !record.licence_expires_on || record.licence_expires_on < new Date(returnAt).toISOString().slice(0, 10)) return 1;
  if (!record.documents_signed_at) return 2;
  return balance > 0 ? 3 : 4;
}

export const fuelLevels: [string, string][] = [['100', 'Full'], ['88', '7/8'], ['75', '3/4'], ['63', '5/8'], ['50', '1/2'], ['38', '3/8'], ['25', '1/4'], ['13', '1/8'], ['0', 'Empty']];
export const fuelText = (percent: number) =>
  fuelLevels.reduce((best, level) => (Math.abs(Number(level[0]) - percent) < Math.abs(Number(best[0]) - percent) ? level : best))[1];
export const mileageText = (km: number) => `${km.toLocaleString('en-GB')} km`;

/** Whole kilometres, or null. */
export function readMileage(text: string): number | null {
  const digits = text.replace(/[\s,]/g, '');
  return /^\d{1,7}$/.test(digits) ? Number(digits) : null;
}

export type Charge = { kind: 'damage' | 'late' | 'other'; amount_pesewas: number; note: string | null };
/** The extra charges typed on the return form. Empty amounts mean no charge. */
export function readCharges(values: Record<string, string>, errors: Record<string, string>): Charge[] {
  const charges: Charge[] = [];
  for (const kind of ['damage', 'late', 'other'] as const) {
    const typed = values[`${kind}_charge`];
    if (!typed || /^0+([.,]0+)?$/.test(typed)) continue;
    const amount_pesewas = toPesewas(typed);
    if (!amount_pesewas) errors[`${kind}_charge`] = 'Enter an amount in cedis, such as 250 or 250.50.';
    else charges.push({ kind, amount_pesewas, note: (kind === 'other' ? values.other_note : kind === 'damage' ? values.damage_notes : '') || null });
  }
  if (charges.some((charge) => charge.kind === 'other') && !values.other_note) errors.other_note = 'Say what this charge is for.';
  return charges;
}

/** Looks at the file itself, because its name and type can be wrong. */
export function imageType(bytes: Uint8Array): 'jpg' | 'png' | 'webp' | null {
  const starts = (at: number, ...wanted: number[]) => wanted.every((value, index) => bytes[at + index] === value);
  if (starts(0, 0xff, 0xd8, 0xff)) return 'jpg';
  if (starts(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'png';
  return starts(0, 0x52, 0x49, 0x46, 0x46) && starts(8, 0x57, 0x45, 0x42, 0x50) ? 'webp' : null;
}
/** Only photos that were uploaded for this booking or car. */
export const ownPhotos = (paths: unknown[], id: string): string[] | null => {
  const shape = /^[0-9a-f-]{36}\.(jpg|png|webp)$/;
  return paths.every((path) => typeof path === 'string' && path.startsWith(`${id}/`) && shape.test(path.slice(id.length + 1))) ? [...new Set(paths as string[])] : null;
};

const DAY = 86_400_000;
export const daysFrom = (from: string, count: number) =>
  Array.from({ length: count }, (_, index) => new Date(Date.parse(`${from}T00:00:00Z`) + index * DAY).toISOString().slice(0, 10));
/** Whether something from `start` to `end` touches this Ghana day. */
export const touches = (day: string, start: string, end: string) =>
  Date.parse(start) < Date.parse(`${day}T00:00:00Z`) + DAY && Date.parse(end) > Date.parse(`${day}T00:00:00Z`);
/** Postgres writes a time range as ["2027-01-08 10:00:00+00","2027-01-11 12:00:00+00"). */
export function readRange(range: string): { start: string; end: string } {
  const [start, end] = range.slice(1, -1).split(',').map((value) => new Date(value.replaceAll('"', '').replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')).toISOString());
  return { start, end };
}
