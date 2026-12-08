import { provisionTestAccount } from '../lib/accounts.mjs';
import { openDatabase, transaction } from './database.mjs';

const entries = [
  ['tester', 'tester@example.test', process.env.DEMO_TESTER_PASSWORD],
  ['developer', 'developer@example.test', process.env.DEMO_DEVELOPER_PASSWORD],
  ['administrator', 'admin@example.test', process.env.DEMO_ADMIN_PASSWORD],
];
const database = openDatabase();
try {
  await transaction(database, async client => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('shared-testing seed'))");
    for (const [role, email, password] of entries) {
      const existing = await client.query('SELECT 1 FROM account WHERE email = $1', [email]);
      if (!existing.rowCount) await provisionTestAccount(client, { role, email, password });
    }
  });
} finally {
  await database.end();
}
