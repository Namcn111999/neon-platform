// Minimal SQL migration runner (M0).
// Baseline = db/schema.sql (the reviewed design schema). Later changes go in db/migrations/NNNN_name.sql,
// must be backward compatible (expand/contract) and keep db/tests/invariants.sql passing.
// The ORM / query layer for application code is still an open decision (see docs/DECISIONS.md).
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const here = dirname(fileURLToPath(import.meta.url));
const url = process.env.DATABASE_MIGRATION_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_MIGRATION_URL or DATABASE_URL is required');
  process.exit(1);
}

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`);
  const { rows } = await client.query('SELECT version FROM schema_migrations');
  const applied = new Set(rows.map((r) => r.version));

  const files = [{ version: '0000_baseline', path: join(here, 'schema.sql') }];
  for (const name of (await readdir(join(here, 'migrations'))).sort()) {
    if (name.endsWith('.sql')) files.push({ version: name.replace(/\.sql$/, ''), path: join(here, 'migrations', name) });
  }

  for (const { version, path } of files) {
    if (applied.has(version)) continue;
    const sql = await readFile(path, 'utf8');
    console.log(`applying ${version}`);
    // schema.sql manages its own BEGIN/COMMIT; migrations are expected to do the same.
    await client.query(sql);
    await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [version]);
  }
  console.log('migrations up to date');
} finally {
  await client.end();
}
