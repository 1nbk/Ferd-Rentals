import 'server-only';
import { cookies, headers } from 'next/headers';
import { cookieRules } from './supabase/cookies';

const NAME = 'ferds-code';
export type WaitingCode = { purpose: 'signup' | 'recovery'; email: string; signUpId: string; next: string };

/** Remembers, for an hour and in this browser only, which code we are waiting for. */
export async function rememberCode(waiting: WaitingCode): Promise<void> {
  const rules = cookieRules((await headers()).get('x-forwarded-proto'));
  (await cookies()).set(NAME, JSON.stringify(waiting), { ...rules, maxAge: 3600 });
}

export async function waitingCode(purpose: WaitingCode['purpose']): Promise<WaitingCode | null> {
  try {
    const waiting = JSON.parse((await cookies()).get(NAME)?.value ?? 'null');
    return waiting?.purpose === purpose && typeof waiting.email === 'string' && typeof waiting.signUpId === 'string' ? waiting : null;
  } catch { return null; }
}

export const forgetCode = async () => { (await cookies()).delete(NAME); };
