// Runs db/tests/invariants.sql against a migrated database and fails unless it reports "TẤT CẢ ĐẠT".
// The test script ends with ROLLBACK, so it leaves no data behind.
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const here = dirname(fileURLToPath(import.meta.url));
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const sql = await readFile(join(here, 'tests', 'invariants.sql'), 'utf8');
  const results = [].concat(await client.query(sql));
  const passed = results.some((r) => r.rows?.some((row) => Object.values(row).includes('TẤT CẢ ĐẠT')));
  if (!passed) {
    console.error('Invariant tests did not report TẤT CẢ ĐẠT');
    process.exit(1);
  }
  console.log('invariants: TẤT CẢ ĐẠT');
} finally {
  await client.end();
}
