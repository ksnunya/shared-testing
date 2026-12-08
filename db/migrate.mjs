import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { openDatabase, transaction } from './database.mjs';

const directory = new URL('./migrations/', import.meta.url);
const files = (await readdir(directory)).filter(file => /^\d+_[\w]+\.sql$/.test(file)).sort();
const database = openDatabase();
try {
  await transaction(database, async client => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('shared-testing migrations'))");
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migration (
      name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    for (const file of files) {
      const source = await readFile(new URL(file, directory), 'utf8');
      const checksum = createHash('sha256').update(source).digest('hex');
      const previous = await client.query('SELECT checksum FROM schema_migration WHERE name = $1', [file]);
      if (previous.rowCount) {
        if (previous.rows[0].checksum !== checksum) throw new Error(`Applied migration changed: ${file}`);
        continue;
      }
      await client.query(source);
      await client.query('INSERT INTO schema_migration (name, checksum) VALUES ($1, $2)', [file, checksum]);
      console.log(`Applied ${file}`);
    }
  });
} finally {
  await database.end();
}
