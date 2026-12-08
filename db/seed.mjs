import { provisionTestAccount } from '../lib/accounts.mjs';
import { openDatabase, transaction } from './database.mjs';

const entries = [
  ['tester', 'tester@example.test', process.env.DEMO_TESTER_PASSWORD],
  ['developer', 'developer@example.test', process.env.DEMO_DEVELOPER_PASSWORD],
  ['administrator', 'admin@example.test', process.env.DEMO_ADMIN_PASSWORD],
];
const database = openDatabase();
try {
  const counts = await transaction(database, async client => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('shared-testing seed'))");
    let existingCount = 0;
    for (const [role, email, password] of entries) {
      const existing = await client.query(`SELECT role, verified_at IS NOT NULL AS verified, disabled_at IS NULL AS enabled
        FROM account WHERE email = $1`, [email]);
      if (!existing.rowCount) {
        await provisionTestAccount(client, { role, email, password });
        continue;
      }
      const account = existing.rows[0];
      if (account.role !== role || !account.verified || !account.enabled) {
        throw new Error('A previously seeded account is not in its expected state');
      }
      existingCount++;
    }
    return { existing: existingCount, created: entries.length - existingCount };
  });
  console.log(`Synthetic account verification: ${counts.existing} persisted, ${counts.created} created.`);
} finally {
  await database.end();
}
