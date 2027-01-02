import { expect, test } from 'vitest';
import { formatMoney } from '../src/lib/money.ts';
import { showPhone, toInternationalPhone } from '../src/lib/phone.ts';

test('phone numbers are saved in international format', () => {
  expect(toInternationalPhone('020 000 0000')).toBe('+233200000000');
  expect(toInternationalPhone('+233 20 000 0000')).toBe('+233200000000');
  expect(toInternationalPhone('+44 20 7946 0000')).toBe('+442079460000');
  expect(toInternationalPhone('0044 20 7946 0000')).toBe('+442079460000');
  for (const bad of ['', '12345', '+233 020 000 0000', '020 000 000', '200000000', 'call me']) {
    expect(toInternationalPhone(bad)).toBeNull();
  }
});

test('phone numbers are easy to read, and still understood when sent back', () => {
  expect(showPhone('+233200000000')).toBe('+233 20 000 0000');
  expect(toInternationalPhone(showPhone('+233200000000'))).toBe('+233200000000');
  expect(showPhone('+442079460000')).toBe('+442079460000');
});

test('money is shown in cedis', () => {
  expect(formatMoney(250000)).toBe('GH₵2,500');
  expect(formatMoney(5)).toBe('GH₵0.05');
});
