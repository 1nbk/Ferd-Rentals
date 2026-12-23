import 'server-only';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { createUserClient } from './supabase/server';

export type Profile = {
  id: string; full_name: string; email: string; phone: string; whatsapp: string | null;
  contact_method: 'email' | 'sms' | 'whatsapp'; role: 'customer' | 'admin' | 'superadmin'; is_blocked: boolean;
};

/** The signed-in person, or null. The database checks the sign-in again on every request. */
export const currentProfile = cache(async (): Promise<Profile | null> => {
  const supabase = await createUserClient();
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims.sub;
  if (!id) return null;
  const { data: profile, error } = await supabase.from('profiles')
    .select('id, full_name, email, phone, whatsapp, contact_method, role, is_blocked').eq('id', id).maybeSingle();
  if (error) throw new Error(`Could not load the account: ${error.message}`);
  if (profile) return profile;
  // The connection dropped right after the code was accepted, so finish now.
  const finished = await supabase.rpc('complete_sign_up');
  if (finished.error) console.error('Could not finish a sign-up:', finished.error.message);
  return finished.data;
});

export async function requireProfile(returnTo: string): Promise<Profile> {
  return await currentProfile() ?? redirect(`/sign-in?next=${encodeURIComponent(returnTo)}`);
}
