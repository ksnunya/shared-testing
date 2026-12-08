import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { migrationFiles } from './migration-files.mjs';

export async function checkConcurrency(pool) {
  const schema = `st_check_${randomUUID().replaceAll('-', '')}`;
  const setup = await pool.connect();
  try {
    await setup.query(`CREATE SCHEMA ${schema}`);
    await setup.query(`SET search_path TO ${schema}, pg_catalog`);
    for (const { source } of await migrationFiles()) await setup.query(source);
    const developer = (await setup.query(`INSERT INTO account (role, email, password_hash, verified_at)
      VALUES ('developer', 'concurrency-developer@example.test', 'fixture', now()) RETURNING id`)).rows[0];
    const testers = (await setup.query(`INSERT INTO account (role, email, password_hash, verified_at, tester_display_id)
      VALUES ('tester', 'concurrency-one@example.test', 'fixture', now(), 1010),
        ('tester', 'concurrency-two@example.test', 'fixture', now(), 1011) RETURNING id`)).rows;
    const app = (await setup.query(`INSERT INTO application (developer_id, name) VALUES ($1, 'Fixture') RETURNING id`,
      [developer.id])).rows[0];
    const campaigns = (await setup.query(`INSERT INTO campaign
      (application_id, title, platform, build_version, app_access, device_requirements, testing_instructions,
        estimated_minutes, capacity, compensation_cents, deadline, state, test_funding_reference)
      SELECT $1, 'Fixture ' || n, 'Web', '1', 'Fixture', 'Browser', 'Fixture',
        10, 1, 100, now() + interval '5 days', 'published', 'fixture-' || n
      FROM generate_series(1, 5) AS n RETURNING id`, [app.id])).rows;

    async function join(testerId, campaignId) {
      const client = await pool.connect();
      try {
        await client.query(`SET search_path TO ${schema}, pg_catalog`);
        return await client.query('SELECT id FROM join_campaign($1, $2)', [testerId, campaignId]);
      } finally {
        try { await client.query('RESET search_path'); } finally { client.release(); }
      }
    }

    const capacity = await Promise.allSettled(testers.map(tester => join(tester.id, campaigns[0].id)));
    assert.equal(capacity.filter(result => result.status === 'fulfilled').length, 1);
    assert.match(capacity.find(result => result.status === 'rejected').reason.message, /No active testing slots/);

    const winner = testers[capacity.findIndex(result => result.status === 'fulfilled')];
    await setup.query("UPDATE enrollment SET state = 'withdrawn' WHERE tester_id = $1", [winner.id]);
    const weekly = await Promise.allSettled(campaigns.slice(1).map(campaign => join(winner.id, campaign.id)));
    assert.equal(weekly.filter(result => result.status === 'fulfilled').length, 2);
    for (const result of weekly.filter(result => result.status === 'rejected')) {
      assert.match(result.reason.message, /Weekly campaign join limit/);
    }
    const winnerRows = await setup.query('SELECT state FROM enrollment WHERE tester_id = $1', [winner.id]);
    assert.equal(winnerRows.rowCount, 3);
    assert.equal(winnerRows.rows.filter(row => row.state === 'active').length, 2);
    console.log('PostgreSQL concurrent capacity and weekly quota checks passed.');
  } finally {
    try {
      await setup.query('RESET search_path');
      await setup.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    } finally {
      setup.release();
    }
  }
}
