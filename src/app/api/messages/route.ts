import { createHash, timingSafeEqual } from 'node:crypto';
import { messageRound } from '@/lib/messages/run';
import { senders } from '@/lib/messages/send';
import { createAdminClient } from '@/lib/supabase/admin';

const hash = (value: string) => createHash('sha256').update(value).digest();

/** On Vercel, its timer (vercel.json) calls this every minute with CRON_SECRET. Elsewhere, instrumentation.ts does the work. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16 || !timingSafeEqual(hash(request.headers.get('authorization') ?? ''), hash(`Bearer ${secret}`))) {
    return new Response('Not allowed', { status: 401 });
  }
  try { await messageRound(createAdminClient(), senders()); }
  catch (error) {
    console.error('Messages will be tried again in a minute:', error instanceof Error ? error.message : error);
    return new Response('Failed', { status: 500 });
  }
  return new Response('Done');
}
