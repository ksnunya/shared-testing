import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openDatabase } from './database.mjs';
import { migrationFiles, verifyMigrationHistory } from './migration-files.mjs';
import { checkConcurrency } from './check-concurrency.mjs';

const pool = openDatabase();
const client = await pool.connect();
try {
  await client.query('BEGIN');
  const version = await client.query('SELECT name, checksum FROM schema_migration');
  const migrations = await migrationFiles();
  verifyMigrationHistory(migrations, version.rows);
  console.log(`Verified ${migrations.length} applied migration checksums.`);

  const developerId = randomUUID();
  const testerId = randomUUID();
  await client.query(`INSERT INTO account (id, role, email, password_hash, verified_at)
    VALUES ($1, 'developer', $2, 'integration-fixture', now())`,
  [developerId, `${developerId}@example.test`]);
  const tester = await client.query(`INSERT INTO account (id, role, email, password_hash, verified_at, tester_display_id)
    SELECT $1, 'tester', $2, 'integration-fixture', now(), n
    FROM generate_series(9999, 1010, -1) AS n
    WHERE NOT EXISTS (SELECT 1 FROM account WHERE tester_display_id = n) LIMIT 1
    RETURNING id`, [testerId, `${testerId}@example.test`]);
  assert.equal(tester.rowCount, 1);
  const application = await client.query(`INSERT INTO application (developer_id, name)
    VALUES ($1, 'Synthetic migration check') RETURNING id`, [developerId]);
  const campaign = await client.query(`INSERT INTO campaign
    (application_id, title, platform, build_version, app_access, device_requirements, testing_instructions,
     estimated_minutes, capacity, compensation_cents, deadline, state, test_funding_reference)
    VALUES ($1, 'Synthetic SQL check', 'Web', '0.0.1', 'Fixture only', 'Browser', 'Fixture only',
      10, 1, 2500, now() + interval '4 days', 'published', $2) RETURNING id`,
  [application.rows[0].id, `integration-${randomUUID()}`]);
  const enrollment = await client.query('SELECT * FROM join_campaign($1, $2)', [testerId, campaign.rows[0].id]);
  assert.equal(enrollment.rows[0].contracted_cents, 2500);
  await client.query('SAVEPOINT verify_constraints');
  await assert.rejects(client.query('UPDATE enrollment SET contracted_cents = 0 WHERE id = $1',
    [enrollment.rows[0].id]), { code: '23514' });
  await client.query('ROLLBACK TO SAVEPOINT verify_constraints');
  await assert.rejects(client.query('INSERT INTO bookmark (tester_id, campaign_id) VALUES ($1, $2)',
    [testerId, randomUUID()]), { code: '23503' });
  await client.query('ROLLBACK TO SAVEPOINT verify_constraints');
  await client.query('RELEASE SAVEPOINT verify_constraints');
  console.log('PostgreSQL check and foreign key constraints verified.');
  await client.query('UPDATE reward_setting SET completion_points = 10 WHERE singleton');
  await client.query("UPDATE enrollment SET state = 'complete', completed_at = now() WHERE id = $1",
    [enrollment.rows[0].id]);
  const completion = await client.query(`SELECT c.state, r.points FROM compensation c JOIN reward_entry r
    ON r.enrollment_id = c.enrollment_id WHERE c.enrollment_id = $1`, [enrollment.rows[0].id]);
  assert.deepEqual(completion.rows, [{ state: 'under review', points: 10 }]);
  await client.query('ROLLBACK');
  const persisted = await client.query('SELECT id FROM account WHERE id IN ($1, $2)', [testerId, developerId]);
  assert.equal(persisted.rowCount, 0);
  console.log('PostgreSQL integration check passed; rollback verified.');
  await checkConcurrency(pool);
} finally {
  try { await client.query('ROLLBACK'); } finally {
    client.release();
    await pool.end();
  }
}
