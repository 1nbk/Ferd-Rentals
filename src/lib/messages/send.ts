// Decides how messages leave the website: test files, or the real services in services.ts.
// To change a service, write a Send for it there and return it from senders().
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gmail, mnotify } from './services.ts';

export type Outgoing = { id: string; to: string; subject?: string; text: string };
/** Resolves once the service has accepted the message, and throws if it hasn't. */
export type Send = (message: Outgoing) => Promise<void>;
export type Senders = { email: Send; sms: Send; testMode: boolean };

/** Writes a file in test-messages/ and sends nothing. */
const save = (kind: string): Send => async ({ id, to, subject, text }) => {
  const folder = join(/* turbopackIgnore: true */ process.cwd(), 'test-messages');
  await mkdir(folder, { recursive: true });
  const time = new Date().toISOString().replace(/[:.]/g, '-');
  await writeFile(join(folder, `${time}-${kind}-${id.slice(0, 8)}.txt`),
    `TEST ONLY. Nothing was sent.\n${kind.toUpperCase()} to: ${to}\n${subject ? `Subject: ${subject}\n` : ''}\n${text}\n`);
};

/** Test accounts never get real messages, not even when the website is live. */
export const isTestRecipient = (to: string) => /@(.+\.)?(example\.(com|net|org)|[^@]+\.test|test|invalid)$/i.test(to) || /^\+23320000000\d$/.test(to);
const real = (send: Send, kind: string): Send => (message) => (isTestRecipient(message.to) ? save(kind)(message) : send(message));

const test: Senders = { email: save('email'), sms: save('sms'), testMode: true };
let live: Senders | undefined;
/** Test mode, unless .env.local says MESSAGES=live and all four settings are filled in. */
export function senders(env: Record<string, string | undefined> = process.env): Senders {
  if (env.MESSAGES?.trim() !== 'live') return test;
  if (live) return live;
  const [address, password, key, name] = ['GMAIL_ADDRESS', 'GMAIL_APP_PASSWORD', 'MNOTIFY_API_KEY', 'SMS_SENDER_NAME'].map((one) => env[one]?.trim());
  if (!address || !password || !key || !name) {
    console.error('MESSAGES is live, but a Gmail or mNotify setting is empty in .env.local. Nothing is sent.');
    return test;
  }
  return live = { email: real(gmail(address, password), 'email'), sms: real(mnotify(key, name), 'sms'), testMode: false };
}
