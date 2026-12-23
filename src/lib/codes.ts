// Sign-up and password-reset codes. Supabase makes and checks the codes, and our
// own email module sends them. Nothing here tells a visitor whether an address
// already has an account.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { SignUp } from './sign-up.ts';
import type { Send } from './messages/send.ts';

const hash = (kind: string, email: string) => createHash('sha256').update(`${kind}:${email.toLowerCase()}`).digest('hex');
type State = { user_id: string; verified: boolean; details: Record<string, unknown> } | null;

type Answer = { data: unknown; error: { message: string } | null };
async function must<R extends Answer>(call: PromiseLike<R>): Promise<Extract<R, { error: null }>['data']> {
  const { data, error } = await call;
  if (error) throw error;
  return data;
}

const accountState = async (admin: SupabaseClient, email: string): Promise<State> =>
  (await must(admin.rpc('account_state', { p_email: email })) as NonNullable<State>[])[0] ?? null;

const take = (admin: SupabaseClient, kind: string, email: string, max: number, window: number, gap = 0): Promise<number> =>
  must(admin.rpc('take_attempt', { p_key: hash(kind, email), p_max: max, p_window_seconds: window, p_gap_seconds: gap }));
const clear = (admin: SupabaseClient, kind: string, email: string) => must(admin.rpc('clear_attempts', { p_key: hash(kind, email) }));

/** 0, or the seconds to wait: one code a minute, five an hour. */
export const waitForCode = (admin: SupabaseClient, email: string) => take(admin, 'send', email, 5, 3600, 60);
/** 0, or the seconds to wait: ten tries in 15 minutes. */
export const waitForSignIn = (admin: SupabaseClient, email: string) => take(admin, 'sign-in', email, 10, 900);
export const signedIn = (admin: SupabaseClient, email: string) => clear(admin, 'sign-in', email);

const codeText = (code: string, use: string) => `Your Ferds Rentals code is ${code}

${use} It works for one hour. Never share it with anyone, not even our staff.

If you didn't ask for this, you can ignore this email.`;

/** Starts or restarts a sign-up. `signUpId` ties it to one browser: see finishSignUp. */
export async function sendSignUpCode(admin: SupabaseClient, sendEmail: Send, signUpId: string, signUp: SignUp): Promise<void> {
  const { email, password } = signUp;
  await clear(admin, 'code-signup', email);
  if ((await accountState(admin, email))?.verified) {
    await sendEmail({ id: randomUUID(), to: email, subject: 'You already have a Ferds Rentals account',
      text: `Someone tried to sign up with this email address, but it already has an account.

If it was you, sign in instead. If you forgot your password, choose "Forgot your password?" on the sign-in page.

If it wasn't you, you can ignore this email.` });
    return;
  }
  const link = { type: 'signup', email, password, options: { data: { ...signUp.details, sign_up_id: signUpId } } } as const;
  // For an unfinished sign-up, Supabase would keep the password from the first
  // try, which may be someone else's. So set it, then ask for a fresh code.
  const first = await must(admin.auth.admin.generateLink(link));
  await must(admin.auth.admin.updateUserById(first.user!.id, { password }));
  await sendFreshCode(admin, sendEmail, link);
}

async function sendFreshCode(admin: SupabaseClient, sendEmail: Send,
  link: Parameters<SupabaseClient['auth']['admin']['generateLink']>[0]): Promise<void> {
  const { properties } = await must(admin.auth.admin.generateLink(link));
  const reset = link.type === 'recovery';
  await sendEmail({ id: randomUUID(), to: link.email, subject: reset ? 'Your password reset code' : 'Your sign-up code',
    text: codeText(properties!.email_otp, reset ? 'Enter it to choose a new password.' : 'Enter it to finish creating your account.') });
}

/** After a correct password, an unfinished sign-up moves to this browser. */
export async function moveSignUp(admin: SupabaseClient, email: string, signUpId: string): Promise<void> {
  const account = await accountState(admin, email);
  if (!account || account.verified) return;
  await must(admin.auth.admin.updateUserById(account.user_id, { user_metadata: { ...account.details, sign_up_id: signUpId } }));
}

/** A new code for the same sign-up. */
export async function resendSignUpCode(admin: SupabaseClient, sendEmail: Send, email: string, signUpId: string): Promise<void> {
  const account = await accountState(admin, email);
  await clear(admin, 'code-signup', email);
  if (!account || account.verified || account.details.sign_up_id !== signUpId) return;
  // Supabase ignores this password, because the sign-up already has one.
  await sendFreshCode(admin, sendEmail, { type: 'signup', email, password: randomBytes(24).toString('base64url'),
    options: { data: account.details } });
}

export async function sendResetCode(admin: SupabaseClient, sendEmail: Send, email: string): Promise<void> {
  const account = await accountState(admin, email);
  // The same for every address, so the limit on tries gives nothing away.
  await clear(admin, 'code-recovery', email);
  if (!account) return;
  if (account.verified) return sendFreshCode(admin, sendEmail, { type: 'recovery', email });
  await sendEmail({ id: randomUUID(), to: email, subject: 'Finish signing up to Ferds Rentals',
    text: `You asked to reset your password, but this email address hasn't finished signing up yet. Please sign up again.

If you didn't ask for this, you can ignore this email.` });
}

export type CodeResult = 'ok' | 'wrong' | 'too_many' | 'start_again';
const isCode = (code: string) => /^\d{6,10}$/.test(code);
const mayTry = async (admin: SupabaseClient, kind: 'signup' | 'recovery', email: string) => (await take(admin, `code-${kind}`, email, 5, 3600)) === 0;

/**
 * Checks the code and signs the person in through `client`. If the sign-up was
 * restarted somewhere else, the code is refused: otherwise entering it would
 * approve an account with another person's password.
 */
export async function finishSignUp(admin: SupabaseClient, client: SupabaseClient, email: string, signUpId: string, code: string): Promise<CodeResult> {
  const account = await accountState(admin, email);
  if (account?.verified === false && account.details.sign_up_id !== signUpId) return 'start_again';
  if (!await mayTry(admin, 'signup', email)) return 'too_many';
  if (!isCode(code)) return 'wrong';
  const { data, error } = await client.auth.verifyOtp({ email, token: code, type: 'signup' });
  if (error || !data.user) return 'wrong';
  if (data.user.user_metadata.sign_up_id !== signUpId) {
    await must(admin.auth.admin.updateUserById(data.user.id, { password: randomBytes(24).toString('base64url') }));
    await client.auth.signOut();
    return 'start_again';
  }
  await must(client.rpc('complete_sign_up'));
  await clear(admin, 'code-signup', email);
  return 'ok';
}

export async function finishReset(admin: SupabaseClient, client: SupabaseClient, email: string, code: string, password: string): Promise<CodeResult> {
  if (!await mayTry(admin, 'recovery', email)) return 'too_many';
  if (!isCode(code)) return 'wrong';
  const { data, error } = await client.auth.verifyOtp({ email, token: code, type: 'recovery' });
  if (error || !data.user) return 'wrong';
  // Not with the secret key: that would sign this person out as well.
  const changed = await client.auth.updateUser({ password });
  if (changed.error && changed.error.code !== 'same_password') throw changed.error;
  // Anyone else who was signed in to this account is signed out.
  await client.auth.signOut({ scope: 'others' });
  await Promise.all([clear(admin, 'code-recovery', email), clear(admin, 'sign-in', email)]);
  return 'ok';
}
