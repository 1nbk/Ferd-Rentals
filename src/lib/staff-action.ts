import 'server-only';
import { revalidatePath } from 'next/cache';
import { explain, text } from './forms';
import { createUserClient } from './supabase/server';

/** Runs one database action as the signed-in person. The database checks what they may do. */
export async function run(name: string, args: Record<string, unknown>): Promise<{ data?: { id: string } | null; problem?: string }> {
  const { data, error } = await (await createUserClient()).rpc(name, args);
  revalidatePath('/staff', 'layout');
  return error ? { problem: explain(name, error) } : { data };
}

export const valuesOf = (form: FormData, names: string[]) => Object.fromEntries(names.map((name) => [name, text(form, name)]));
export const CHECK = 'Please check the marked answers.';
export const isId = (value: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
