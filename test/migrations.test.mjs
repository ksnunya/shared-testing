import assert from 'node:assert/strict';
import test from 'node:test';
import { migrationFiles, verifyMigrationHistory } from '../db/migration-files.mjs';

test('migration verification checks every file and its checksum', async () => {
  const files = await migrationFiles();
  assert.ok(files.length >= 6);
  assert.doesNotThrow(() => verifyMigrationHistory(files, files));
  assert.throws(() => verifyMigrationHistory(files, files.slice(0, -1)), /Missing migration/);
  const changed = [...files.slice(0, -1), { ...files.at(-1), checksum: 'changed' }];
  assert.throws(() => verifyMigrationHistory(files, changed), /checksum mismatch/);
});
