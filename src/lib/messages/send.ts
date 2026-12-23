// The only file that knows how messages leave the website. To use a real service,
// write a Send for it and return it from senders(). Nothing else has to change.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export type Outgoing = { id: string; to: string; subject?: string; text: string };
/** Resolves once the service has accepted the message, and throws if it hasn't. */
export type Send = (message: Outgoing) => Promise<void>;
export type Senders = { email: Send; sms: Send; testMode: boolean };

/** Test mode: writes a file in test-messages/ and sends nothing. */
const save = (kind: string): Send => async ({ id, to, subject, text }) => {
  const folder = join(/* turbopackIgnore: true */ process.cwd(), 'test-messages');
  await mkdir(folder, { recursive: true });
  const time = new Date().toISOString().replace(/[:.]/g, '-');
  await writeFile(join(folder, `${time}-${kind}-${id.slice(0, 8)}.txt`),
    `TEST ONLY. Nothing was sent.\n${kind.toUpperCase()} to: ${to}\n${subject ? `Subject: ${subject}\n` : ''}\n${text}\n`);
};

export const senders = (): Senders => ({ email: save('email'), sms: save('sms'), testMode: true });
