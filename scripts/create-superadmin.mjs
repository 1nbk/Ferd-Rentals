// One-time setup of the first superadmin. The email address comes from
// FIRST_SUPERADMIN_EMAIL. Everything else is typed here and never saved in a file.
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { adminClient } from './lib/admin-client.mjs';
import { needEnv } from './lib/env.mjs';
import { toInternationalPhone } from '../src/lib/phone.ts';

let hidden = false;
const output = new Writable({
  write(chunk, encoding, done) { if (!hidden) process.stdout.write(chunk, encoding); done(); },
});
const prompt = createInterface({ input: process.stdin, output, terminal: true });
async function askHidden(question) {
  process.stdout.write(question);
  hidden = true;
  const answer = await prompt.question('');
  hidden = false;
  process.stdout.write('\n');
  return answer;
}

try {
  const email = needEnv('FIRST_SUPERADMIN_EMAIL');
  const fullName = (await prompt.question('Full name: ')).trim();
  const dateOfBirth = (await prompt.question('Date of birth (YYYY-MM-DD): ')).trim();
  const phone = toInternationalPhone(await prompt.question('Phone number: '));
  if (fullName.length < 2) throw new Error('Enter a full name');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) throw new Error('Enter the date as YYYY-MM-DD');
  if (!phone) throw new Error('Enter a valid phone number');
  const password = await askHidden('New password (12 or more characters, not shown): ');
  if (password.length < 12) throw new Error('Use at least 12 characters');
  if (password !== await askHidden('Type it again: ')) throw new Error('The passwords do not match');

  const supabase = adminClient();
  const { data, error } = await supabase.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const result = await supabase.rpc('create_first_superadmin', {
    p_user: data.user.id, p_full_name: fullName, p_date_of_birth: dateOfBirth, p_phone: phone,
  });
  if (result.error) {
    // Don't leave behind the account this script just made.
    await supabase.auth.admin.deleteUser(data.user.id);
    throw result.error;
  }
  console.log('Done. The first superadmin is ready.');
} catch (error) {
  hidden = false;
  console.error(`Not created: ${error.message}`);
  process.exitCode = 1;
} finally {
  prompt.close();
}
