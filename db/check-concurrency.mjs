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
      FROM generate_series(1, 7) AS n RETURNING id`, [app.id])).rows;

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
      assert.match(result.reason.message, /Official weekly campaign join limit/);
    }
    const winnerRows = await setup.query('SELECT state FROM enrollment WHERE tester_id = $1', [winner.id]);
    assert.equal(winnerRows.rowCount, 3);
    assert.equal(winnerRows.rows.filter(row => row.state === 'active').length, 2);
    const boundary = await setup.query(`SELECT
      official_enrollment_week_start('2026-03-08T05:59:59.999Z') AS before,
      official_enrollment_week_start('2026-03-08T06:00:00Z') AS after,
      official_enrollment_week_start('2026-03-15T05:00:00Z') AS next`);
    assert.equal(boundary.rows[0].before.toISOString(), '2026-03-01T06:00:00.000Z');
    assert.equal(boundary.rows[0].after.toISOString(), '2026-03-08T06:00:00.000Z');
    assert.equal(boundary.rows[0].next.toISOString(), '2026-03-15T05:00:00.000Z');
    // Keep older campaigns active when the official week resets.
    await setup.query(`UPDATE enrollment SET joined_at =
      official_enrollment_week_start(clock_timestamp()) - interval '1 millisecond' WHERE tester_id = $1`, [winner.id]);
    const available = await setup.query(`SELECT id FROM campaign c WHERE NOT EXISTS (
      SELECT 1 FROM enrollment e WHERE e.campaign_id = c.id
    ) ORDER BY id`);
    assert.equal(available.rowCount, 4);
    const afterWindow = await Promise.allSettled(available.rows.map(campaign => join(winner.id, campaign.id)));
    assert.equal(afterWindow.filter(result => result.status === 'fulfilled').length, 3);
    assert.match(afterWindow.find(result => result.status === 'rejected').reason.message, /Official weekly campaign join limit/);
    const active = await setup.query("SELECT id FROM enrollment WHERE tester_id = $1 AND state = 'active'", [winner.id]);
    assert.equal(active.rowCount, 5);
    const reviewed = (await setup.query(`UPDATE enrollment SET state = 'complete', completed_at = now()
      WHERE id = $1 RETURNING campaign_id`, [active.rows[0].id])).rows[0];
    const survey = (await setup.query(`INSERT INTO survey (campaign_id, title, position, questions)
      VALUES ($1, 'Rating fixture', 1, '[]') RETURNING id`, [reviewed.campaign_id])).rows[0];
    await setup.query(`INSERT INTO survey_response (enrollment_id, survey_id, answers, submitted_at)
      VALUES ($1, $2, '[]', now())`, [active.rows[0].id, survey.id]);
    await setup.query(`INSERT INTO testing_review (enrollment_id, survey_id, reviewer_id, criteria, score)
      VALUES ($1, $2, $3, '{}', 4.0)`, [active.rows[0].id, survey.id, developer.id]);
    const rejectedIndex = afterWindow.findIndex(result => result.status === 'rejected');
    const extraJoin = await join(winner.id, available.rows[rejectedIndex].id);
    assert.equal(extraJoin.rowCount, 1);
    console.log('PostgreSQL concurrent capacity, Central week rollover, DST, and five simultaneous campaigns verified.');
    console.log('PostgreSQL rating eligibility verified at exactly 4.0.');
  } finally {
    try {
      await setup.query('RESET search_path');
      await setup.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    } finally {
      setup.release();
    }
  }
}
