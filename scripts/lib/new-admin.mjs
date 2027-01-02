// Makes a new account and gives it the admin role. Used by create-admin.mjs and its test.
/** Refuses an address that already has an account, so it can never change anyone's role or password. */
export async function createAdmin(supabase, db, { email, password, fullName, dateOfBirth, phone }) {
  const { data, error } = await supabase.auth.admin.createUser({ email, password, email_confirm: true,
    user_metadata: { full_name: fullName, date_of_birth: dateOfBirth, phone, whatsapp: null, contact_method: 'email' } });
  if (error?.code === 'email_exists') throw new Error('This email address already has an account. Sign in as superadmin and use Manage, then Staff');
  if (error) throw error;
  const id = data.user.id;
  try {
    await db.query('begin');
    // The same checks as for everyone who signs up, such as the age.
    await db.query(`select set_config('role', 'authenticated', true), set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: id, role: 'authenticated' })]);
    await db.query('select public.complete_sign_up()');
    await db.query(`select set_config('role', 'none', true), set_config('request.jwt.claims', '', true)`);
    const changed = await db.query(`update public.profiles set role = 'admin' where id = $1 and role = 'customer'`, [id]);
    if (changed.rowCount !== 1) throw new Error('The role was not saved');
    await db.query('commit');
  } catch (problem) {
    await db.query('rollback');
    // Don't leave behind the account this just made.
    await supabase.auth.admin.deleteUser(id);
    throw problem;
  }
  return id;
}
