import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';

export async function migrationFiles() {
  const directory = new URL('./migrations/', import.meta.url);
  const names = (await readdir(directory)).filter(name => /^\d+_\w+\.sql$/.test(name)).sort();
  if (!names.length) throw new Error('No database migrations found');
  return Promise.all(names.map(async name => {
    const source = await readFile(new URL(name, directory), 'utf8');
    return { name, source, checksum: createHash('sha256').update(source).digest('hex') };
  }));
}

export function verifyMigrationHistory(expected, applied) {
  const recorded = new Map(applied.map(({ name, checksum }) => [name, checksum]));
  for (const { name, checksum } of expected) {
    if (!recorded.has(name)) throw new Error(`Missing migration: ${name}`);
    if (recorded.get(name) !== checksum) throw new Error(`Migration checksum mismatch: ${name}`);
  }
}
