// Applies new files from supabase/migrations, oldest first, each in its own
// transaction. Uses the same history table as the Supabase CLI. Needs no Docker.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { connect } from './lib/db.mjs';

const folder = fileURLToPath(new URL('../supabase/migrations/', import.meta.url));
const files = readdirSync(folder).filter((name) => /^\d{14}_.+\.sql$/.test(name)).sort();
const dryRun = process.argv.includes('--dry-run');

const db = await connect();
try {
  await db.query(`create schema if not exists supabase_migrations;
    create table if not exists supabase_migrations.schema_migrations
      (version text primary key, statements text[], name text);`);
  await db.query(`select pg_advisory_lock(hashtext('ferds:migrate'))`);
  const { rows } = await db.query('select version from supabase_migrations.schema_migrations');
  const done = new Set(rows.map((row) => row.version));
  const waiting = files.filter((file) => !done.has(file.slice(0, 14)));
  if (waiting.length === 0) console.log('Nothing to apply. The database is up to date.');
  for (const file of waiting) {
    if (dryRun) { console.log(`Would apply ${file}`); continue; }
    const sql = readFileSync(folder + file, 'utf8');
    await db.query('begin');
    try {
      await db.query(sql);
      await db.query('insert into supabase_migrations.schema_migrations (version, statements, name) values ($1, $2, $3)',
        [file.slice(0, 14), [sql], file.slice(15, -4)]);
      await db.query('commit');
      console.log(`Applied ${file}`);
    } catch (error) {
      await db.query('rollback');
      const line = error.position ? ` near line ${sql.slice(0, Number(error.position)).split('\n').length}` : '';
      throw new Error(`${file}${line}: ${error.message}. Nothing from this file was saved.`);
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
