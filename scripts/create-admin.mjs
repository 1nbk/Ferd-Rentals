// Creates an admin: someone who runs bookings and cars, but can't change prices, refunds,
// settings or staff. Everything is typed here and never saved in a file. Run: npm run setup:admin
import { adminClient } from './lib/admin-client.mjs';
import { asker } from './lib/ask.mjs';
import { connect } from './lib/db.mjs';
import { createAdmin } from './lib/new-admin.mjs';
import { toInternationalPhone } from '../src/lib/phone.ts';

const { ask, askHidden, close } = asker();
let db;
try {
  const email = (await ask('Email address: ')).toLowerCase();
  if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>".]{2,}$/.test(email)) throw new Error('Enter a valid email address');
  const fullName = await ask('Full name: ');
  if (fullName.length < 2) throw new Error('Enter a full name');
  const dateOfBirth = await ask('Date of birth (YYYY-MM-DD): ');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) throw new Error('Enter the date as YYYY-MM-DD');
  const phone = toInternationalPhone(await ask('Phone number: '));
  if (!phone) throw new Error('Enter a valid phone number');
  const password = await askHidden('New password (12 or more characters, not shown): ');
  if (password.length < 12) throw new Error('Use at least 12 characters');
  if (password !== await askHidden('Type it again: ')) throw new Error('The passwords do not match');
  db = await connect();
  await createAdmin(adminClient(), db, { email, password, fullName, dateOfBirth, phone });
  console.log('Done. The admin can sign in on the website now.');
} catch (error) {
  console.error(`Not created: ${error.message}`);
  process.exitCode = 1;
} finally {
  close();
  await db?.end();
}
