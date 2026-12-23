import { expect, test } from 'vitest';
import { formatWhen, halfHours, matches, readFilters, readTrip, suggestTrip } from '../src/lib/trip.ts';

const settings = { opens: '07:00', closes: '20:00', returnOpens: '07:00', returnCloses: '20:00', noticeMinutes: 240 };

test('reads dates from the page address and refuses broken ones', () => {
  expect(readTrip({})).toBeNull();
  const good = { from: '2027-01-05', from_time: '10:00', to: '2027-01-07', to_time: '13:30' };
  expect(readTrip(good)).toMatchObject({ pickup: '2027-01-05T10:00:00.000Z', back: '2027-01-07T13:30:00.000Z' });
  for (const bad of [{ to: '' }, { from: '2027-02-31' }, { from_time: '25:00' }, { to: 'soon' }, { to_time: undefined }]) {
    expect(readTrip({ ...good, ...bad })).toBe('bad');
  }
});

test('suggests dates that respect the notice period and pickup hours', () => {
  const now = Date.parse('2026-12-31T23:50:00Z');
  expect(suggestTrip(settings, now)).toEqual({ from: '2027-01-01', from_time: '10:00', to: '2027-01-03', to_time: '10:00' });
  expect(suggestTrip({ ...settings, noticeMinutes: 2880 }, now).from).toBe('2027-01-03');
  expect(suggestTrip({ ...settings, opens: '12:00' }, now).from_time).toBe('12:00');
  expect(suggestTrip({ ...settings, returnOpens: '11:00' }, now).to_time).toBe('11:00');
  expect(suggestTrip({ ...settings, returnCloses: '09:00' }, now).to_time).toBe('09:00');
});

test('lists pickup times including both ends, and shows times plainly', () => {
  const times = halfHours('07:00', '20:00');
  expect([times[0], times[1], times.at(-1)]).toEqual(['07:00', '07:30', '20:00']);
  expect(formatWhen('2027-01-05T00:30:00.000Z')).toMatch(/^Tue,?\s5\sJan,\s12:30\sAM$/);
});

test('filters by type, gearbox, seats and price', () => {
  const car = { car_type: 'Saloon', transmission: 'automatic', seats: 5, daily_price_pesewas: 100000 };
  const ok = (params: Record<string, string>) => matches(car, readFilters(params));
  expect(ok({})).toBe(true);
  expect(ok({ type: 'Saloon', gearbox: 'automatic', seats: '5', max: '1000' })).toBe(true);
  for (const [key, value] of [['type', 'Pickup'], ['gearbox', 'manual'], ['seats', '7'], ['max', '999']]) {
    expect(ok({ [key]: value })).toBe(false);
  }
  expect(ok({ seats: 'abc', max: '-1' })).toBe(true);
});
