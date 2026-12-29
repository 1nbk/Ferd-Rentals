// Sends what is waiting. The database hands each message to one sender only.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Senders } from './send.ts';
import { Uncertain } from './services.ts';
import { writeMessage, type MessageDetails, type MessageEvent } from './text.ts';

type Waiting = { id: string; event: MessageEvent; channel: 'email' | 'sms'; recipient: string; details: MessageDetails };

export async function sendWaiting(admin: SupabaseClient, senders: Senders): Promise<void> {
  const { data, error } = await admin.rpc('claim_messages');
  if (error) throw error;
  for (const message of data as Waiting[]) {
    let problem: string | null = null;
    let retry = true;
    try {
      await senders[message.channel]({ id: message.id, to: message.recipient, ...writeMessage(message.event, message.channel, message.details) });
    } catch (caught) {
      problem = caught instanceof Error ? caught.message : 'Unknown problem';
      retry = !(caught instanceof Uncertain);
    }
    const done = await admin.rpc('finish_message', { p_message: message.id, p_error: problem, p_test_mode: senders.testMode, p_retry: retry });
    if (done.error) throw done.error;
  }
}

/** One full round: close old requests, queue reminders, then send. */
export async function messageRound(admin: SupabaseClient, senders: Senders): Promise<void> {
  const { error } = await admin.rpc('queue_due_messages');
  if (error) throw error;
  await sendWaiting(admin, senders);
}
