// Checks Gmail and mNotify without sending anything. Run: npm run messages:check
import { createTransport } from 'nodemailer';
import { needEnv, readEnv } from './lib/env.mjs';

async function check(name, run) {
  try { console.log(`OK    ${name}: ${await run()}`); }
  catch (error) { process.exitCode = 1; console.log(`FAIL  ${name}: ${error.message}`); }
}
async function ask(path, body) {
  let response;
  try {
    response = await fetch(`https://api.mnotify.com/api${path}?key=${encodeURIComponent(needEnv('MNOTIFY_API_KEY'))}`, { signal: AbortSignal.timeout(20_000), redirect: 'error',
      ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
  } catch (error) {
    if (/is empty/.test(error.message)) throw error;
    throw new Error("mNotify's website isn't answering. Try again later");
  }
  if (response.status === 401 || response.status === 403) throw new Error('mNotify refused the key');
  const answer = await response.json().catch(() => null);
  if (!response.ok || !answer) throw new Error(`mNotify answered ${response.status}`);
  return answer;
}

console.log(readEnv('MESSAGES') === 'live' ? 'Live: real emails and SMS are sent.' : 'Test mode: nothing is sent. Messages are saved in test-messages/.');
await Promise.all([
  check('Gmail', async () => {
    const transport = createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, connectionTimeout: 15_000, greetingTimeout: 15_000,
      auth: { user: needEnv('GMAIL_ADDRESS'), pass: needEnv('GMAIL_APP_PASSWORD').replace(/\s/g, '') } });
    try { await transport.verify(); }
    catch (error) { throw new Error(error.code === 'EAUTH' ? 'Gmail refused the sign-in. Check the address and app password' : 'could not reach Gmail'); }
    return 'signed in';
  }),
  check('mNotify balance', async () => `${(await ask('/balance/sms')).balance ?? 'unknown'} SMS left`),
  check('SMS sender name', async () => {
    const name = needEnv('SMS_SENDER_NAME');
    if (!/^[A-Za-z0-9 ]{1,11}$/.test(name)) throw new Error('use 11 letters or numbers at most');
    const answer = await ask('/senderid/status', { sender_name: name });
    return String(answer.summary?.status ?? answer.data?.status ?? answer.message ?? answer.status).slice(0, 80);
  }),
]);
