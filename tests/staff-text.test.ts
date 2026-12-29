import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { contactLink, likePattern, messageLink, readSearch, searchQuery, tripFields } from '../src/lib/staff-text.ts';

test('the WhatsApp button opens the right chat with the message written', () => {
  const link = new URL(messageLink({ recipient: '+233241234567', event: 'confirmed', details: { reference: 'FR-1234ABCD', name: 'Ama & Kofi',
    car: 'Toyota Corolla', pickup_at: '2027-01-08T10:00:00+00:00', return_at: '2027-01-11T10:00:00+00:00', pickup_place: 'Test Hotel #2',
    pickup_landmark: null, pickup_map_url: null, return_place: null, reason: null, to_pay_pesewas: 300000 } }));
  expect(link.origin + link.pathname).toBe('https://wa.me/233241234567');
  const text = link.searchParams.get('text')!;
  for (const part of ['Hello Ama & Kofi', 'Your booking is confirmed', 'Test Hotel #2', 'GH₵3,000', 'FR-1234ABCD']) expect(text).toContain(part);
  const contact = new URL(contactLink({ customer_whatsapp: '+447700900123', customer_name: 'Ama', reference: 'FR-1', cars: { make: 'Ford', model: 'F-150' } }));
  expect(contact.pathname).toBe('/447700900123');
  expect(contact.searchParams.get('text')).toContain('FR-1');
});

test('a phone number is found however it is typed', () => {
  for (const typed of ['024 123 4567', '0241234567', '+233 24 123 4567', '00233241234567']) expect(likePattern(typed)).toBe('%+233241234567%');
  expect(likePattern('0241')).toBe('%241%');
  expect(likePattern('Kwabená Ofori-Atta')).toBe('%Kwabená Ofori-Atta%');
  expect(likePattern('ama@example.com')).toBe('%ama@example.com%');
});

test('signs that mean something to the database never reach it', () => {
  expect(likePattern('x",status.eq.(pending)\\%_*')).toBe('%xstatus.eq.pending%');
  expect(likePattern('  ')).toBe('');
  expect(likePattern('"%,()')).toBe('');
});

test('bad filters in the page address are ignored, and good ones are kept between pages', () => {
  expect(readSearch({ status: 'constructor', date: '2027-13-45', car: "x'", page: '-1' })).toEqual({ q: '', status: '', date: '', car: '', page: 1 });
  const search = readSearch({ q: ' Ama ', status: 'pending', date: '2027-01-08', page: '2' });
  expect(searchQuery(search, 3)).toBe('?q=Ama&status=pending&date=2027-01-08&page=3');
  expect(searchQuery(readSearch({}), 1)).toBe('');
});

test("a booking's own times fill the form unchanged", () => {
  expect(tripFields('2027-01-08T10:15:00+00:00', '2027-01-11T18:00:00+00:00')).toEqual({ from: '2027-01-08', from_time: '10:15', to: '2027-01-11', to_time: '18:00' });
});

test('every staff page and every staff action checks the role itself', () => {
  const pages = readdirSync('src/app/staff', { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('page.tsx'));
  expect(pages.length).toBeGreaterThanOrEqual(21);
  for (const page of pages) {
    const boss = /^manage|money.page/.test(page);
    expect(readFileSync(`src/app/staff/${page}`, 'utf8'), page).toContain(`await ${boss ? 'requireSuperadmin' : 'requireStaff'}(`);
  }
  const actions = ['staff', 'staff-rental', 'staff-cars'].flatMap((name) => readFileSync(`src/actions/${name}.ts`, 'utf8').split('export ').slice(1));
  expect(actions.length).toBeGreaterThanOrEqual(23);
  for (const action of actions) expect(action, action.slice(0, 60)).toMatch(/await requireStaff\(\)|=> close\(/);
  const boss = readFileSync('src/actions/superadmin.ts', 'utf8').split('export ').slice(1);
  expect(boss).toHaveLength(10);
  for (const action of boss) expect(action, action.slice(0, 60)).toContain('await requireSuperadmin()');
});
