// The real services: Gmail for email, mNotify for SMS. Errors here never contain a key,
// a password or the service's own text, because staff and logs can see them.
import { createTransport } from 'nodemailer';
import type { Send } from './send.ts';

/** The service may have taken the message, so it must not be sent again. */
export class Uncertain extends Error {}
const MAYBE = 'The connection stopped while sending. It may or may not have arrived';

export function gmail(address: string, appPassword: string): Send {
  const transport = createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: address, pass: appPassword.replace(/\s/g, '') },
    connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 30_000, disableFileAccess: true, disableUrlAccess: true });
  return async ({ to, subject, text }) => {
    // Signing in first tells a failed connection, which is safe to try again, from one that broke while sending.
    try { await transport.verify(); }
    catch (error) { throw emailProblem(error, true); }
    try {
      await transport.sendMail({ from: { name: 'Ferds Rentals', address }, to: { name: '', address: to }, subject, text });
    } catch (error) { throw emailProblem(error); }
  };
}

export function emailProblem(error: unknown, beforeSending = false): Error {
  const { code = '', command = '', responseCode } = (error ?? {}) as { code?: string; command?: string; responseCode?: number };
  if (code === 'EAUTH') return new Error('Gmail refused the sign-in. Check the address and app password');
  if (responseCode) return new Error(responseCode >= 500 ? `Gmail refused this email (${responseCode})` : `Gmail asked us to try later (${responseCode})`);
  // The mail package also says CONN when the line drops halfway, so CONN alone proves nothing.
  if (beforeSending || code === 'EENVELOPE' || code === 'EDNS' || ['EHLO', 'HELO', 'STARTTLS', 'MAIL FROM', 'RCPT TO'].includes(command)) return new Error('Could not reach Gmail');
  return new Uncertain(MAYBE);
}

const API = 'https://api.mnotify.com/api';
/** Ghana numbers the way mNotify writes them. */
export const localNumber = (phone: string) => phone.replace(/^\+233/, '0').replace(/^\+/, '');

export function mnotify(key: string, sender: string, call: typeof fetch = fetch): Send {
  return async ({ to, text }) => {
    let response: Response;
    try {
      response = await call(`${API}/sms/quick?key=${encodeURIComponent(key)}`, {
        method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, signal: AbortSignal.timeout(30_000), redirect: 'error', cache: 'no-store',
        body: JSON.stringify({ recipient: [localNumber(to)], sender, message: text, is_schedule: false, schedule_date: '' }),
      });
    } catch (error) {
      const code = (error as { cause?: { code?: string } }).cause?.code ?? '';
      throw ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT'].includes(code) ? new Error('Could not reach mNotify') : new Uncertain(MAYBE);
    }
    const answer = await response.json().catch(() => null) as { status?: string; code?: string | number; summary?: { total_sent?: number; total_rejected?: number; international_dropped?: number } } | null;
    if (response.status === 401 || response.status === 403) throw new Error('mNotify refused our key');
    if (response.status >= 400 && response.status < 500 && ![408, 429].includes(response.status)) throw new Error(`mNotify refused this SMS (${response.status})`);
    if (!response.ok || !answer) throw new Uncertain(MAYBE);
    const { summary } = answer;
    if (answer.status === 'success' && String(answer.code) === '2000') {
      if (summary?.total_sent === 0 && (summary.total_rejected || summary.international_dropped)) throw new Error('mNotify could not send to this number');
      return;
    }
    if (answer.status === 'error') throw new Error(`mNotify refused this SMS${/^\d{1,6}$/.test(String(answer.code)) ? ` (${answer.code})` : ''}. Check the balance and sender name`);
    throw new Uncertain(MAYBE);
  };
}
