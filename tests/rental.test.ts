import { expect, test } from 'vitest';
import { toPesewas, typedMoney } from '../src/lib/money.ts';
import { daysFrom, fuelText, handoverStep, imageType, ownPhotos, readCharges, readMileage, readRange, touches } from '../src/lib/rental.ts';
import { carNames } from '../src/lib/staff-text.ts';

test('amounts typed in cedis become exact pesewas', () => {
  for (const [typed, pesewas] of [['2500', 250000], ['2,500', 250000], ['GH₵ 1,234.5', 123450], ['0.29', 29], ['1.15', 115]] as const) expect(toPesewas(typed), typed).toBe(pesewas);
  for (const typed of ['', '0', '0.00', '-5', '1.234', '2,50', '1e3', 'abc', '123456789']) expect(toPesewas(typed), typed).toBeNull();
  for (const pesewas of [250000, 25050, 29]) expect(toPesewas(typedMoney(pesewas))).toBe(pesewas);
});

test('the handover steps come in order, and a longer rental asks for the licence again', () => {
  const back = '2027-01-10T10:00:00.000Z';
  const licence = { licence_expires_on: '2027-01-10', licence_checked_at: 'x', documents_signed_at: null };
  expect(handoverStep(null, back, 100)).toBe(1);
  expect(handoverStep(licence, back, 100)).toBe(2);
  expect(handoverStep({ ...licence, documents_signed_at: 'x' }, back, 100)).toBe(3);
  expect(handoverStep({ ...licence, documents_signed_at: 'x' }, back, 0)).toBe(4);
  expect(handoverStep({ ...licence, documents_signed_at: 'x' }, '2027-01-11T10:00:00.000Z', 0)).toBe(1);
});

test('mileage and fuel are read and shown plainly', () => {
  expect([readMileage('45 200'), readMileage('45,200'), readMileage('0')]).toEqual([45200, 45200, 0]);
  expect([readMileage(''), readMileage('-1'), readMileage('12.5')]).toEqual([null, null, null]);
  expect([fuelText(100), fuelText(50), fuelText(80), fuelText(0)]).toEqual(['Full', '1/2', '3/4', 'Empty']);
});

test('extra charges at return: empty ones are left out, and "other" needs a reason', () => {
  const errors: Record<string, string> = {};
  expect(readCharges({ damage_charge: '250', damage_notes: 'Scratch', late_charge: '', other_charge: '0' }, errors))
    .toEqual([{ kind: 'damage', amount_pesewas: 25000, note: 'Scratch' }]);
  expect(errors).toEqual({});
  readCharges({ late_charge: 'lots', other_charge: '20' }, errors);
  expect(Object.keys(errors).sort()).toEqual(['late_charge', 'other_note']);
});

test('only real photos, uploaded for this booking or car, are accepted', () => {
  expect(imageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpg');
  expect(imageType(new TextEncoder().encode('RIFF1234WEBPVP8 '))).toBe('webp');
  expect(imageType(new TextEncoder().encode('<svg onload=alert(1)>'))).toBeNull();
  const [mine, other, file] = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333.jpg'];
  expect(ownPhotos([`${mine}/${file}`, `${mine}/${file}`], mine)).toEqual([`${mine}/${file}`]);
  for (const bad of [`${other}/${file}`, `${mine}/../${other}/${file}`, `${mine}/x.svg`]) expect(ownPhotos([bad], mine), bad).toBeNull();
});

test('the calendar marks every day a car is held, across months', () => {
  expect(daysFrom('2027-02-27', 3)).toEqual(['2027-02-27', '2027-02-28', '2027-03-01']);
  const { start, end } = readRange('["2027-02-28 10:00:00+00","2027-03-02 00:00:00+00")');
  expect(start).toBe('2027-02-28T10:00:00.000Z');
  expect(daysFrom('2027-02-27', 5).filter((day) => touches(day, start, end))).toEqual(['2027-02-28', '2027-03-01']);
});

test('two cars of the same model without number plates get different names', () => {
  const car = (id: string, number_plate: string | null = null) => ({ id, make: 'Toyota', model: 'Corolla', car_private: { number_plate } });
  expect(carNames([car('a'), car('b'), car('c', 'GR 1')]).map(([, name]) => name)).toEqual(['Toyota Corolla (1)', 'Toyota Corolla (2)', 'Toyota Corolla (GR 1)']);
});
