import { openDatabase, transaction } from './database.mjs';
import { migrationFiles } from './migration-files.mjs';

const files = await migrationFiles();
const database = openDatabase();
try {
  await transaction(database, async client => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('shared-testing migrations'))");
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migration (
      name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    for (const { name: file, source, checksum } of files) {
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
