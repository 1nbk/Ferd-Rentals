// One-time setup of the first superadmin. The email address comes from
// FIRST_SUPERADMIN_EMAIL. Everything else is typed here and never saved in a file.
import { adminClient } from './lib/admin-client.mjs';
import { asker } from './lib/ask.mjs';
import { needEnv } from './lib/env.mjs';
import { toInternationalPhone } from '../src/lib/phone.ts';

const { ask, askHidden, close } = asker();

try {
  const email = needEnv('FIRST_SUPERADMIN_EMAIL');
  const fullName = await ask('Full name: ');
  const dateOfBirth = await ask('Date of birth (YYYY-MM-DD): ');
  const phone = toInternationalPhone(await ask('Phone number: '));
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
  console.error(`Not created: ${error.message}`);
  process.exitCode = 1;
} finally {
  close();
}
