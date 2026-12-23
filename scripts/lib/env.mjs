// Reads .env.local without ever printing a value.
import { parseEnv } from 'node:util';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const file = fileURLToPath(new URL('../../.env.local', import.meta.url));
const saved = existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {};

export function readEnv(name) {
  return (process.env[name] || saved[name] || '').trim();
}

export function needEnv(name) {
  const value = readEnv(name);
  if (!value) throw new Error(`${name} is empty in .env.local`);
  return value;
}
