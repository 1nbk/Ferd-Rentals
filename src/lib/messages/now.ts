import 'server-only';
import { after } from 'next/server';
import { createAdminClient } from '../supabase/admin';
import { sendWaiting } from './run';
import { senders } from './send';

/** Sends new messages after the customer has their answer. Problems never reach the customer. */
export const sendMessagesSoon = () => after(() => sendWaiting(createAdminClient(), senders())
  .catch((error) => console.error('Messages will be tried again soon:', error.message)));
