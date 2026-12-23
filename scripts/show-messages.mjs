// Shows the newest test messages, such as sign-up codes. Run: npm run messages
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const folder = fileURLToPath(new URL('../test-messages/', import.meta.url));
const files = existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith('.txt')).sort().slice(-5) : [];
if (files.length === 0) console.log('No test messages yet.');
for (const file of files) console.log(`${'-'.repeat(60)}\n${file.slice(0, 10)} ${file.slice(11, 16).replace('-', ':')}\n${readFileSync(folder + file, 'utf8')}`);
