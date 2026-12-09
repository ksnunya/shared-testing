import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export function openDatabase() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  const pg = require('pg');
  return new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
}

export async function transaction(pool, operation) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await operation(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
