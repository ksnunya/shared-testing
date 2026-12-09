import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openDatabase } from './database.mjs';
import { migrationFiles, verifyMigrationHistory } from './migration-files.mjs';
import { checkConcurrency } from './check-concurrency.mjs';
import { dispatch } from '../lib/workflows.mjs';
import { starterQuestions } from '../survey-template.mjs';
import { createHealthReporter, diagnostic } from '../lib/application-health.mjs';
import { scanPaymentExceptions } from '../lib/payment-exceptions.mjs';

function rollbackFixtureDatabase(client) {
  return {
    query: client.query.bind(client),
    async connect() {
      return {
        query(sql, values) {
          const transactionCommands = {
            BEGIN: 'SAVEPOINT application_fixture',
            COMMIT: 'RELEASE SAVEPOINT application_fixture',
            ROLLBACK: 'ROLLBACK TO SAVEPOINT application_fixture; RELEASE SAVEPOINT application_fixture',
          };
          return client.query(transactionCommands[sql] ?? sql, values);
        },
        release() {},
      };
    },
  };
}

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
  const database = rollbackFixtureDatabase(client);
  const developer = { id: developerId, role: 'developer' };
  const participant = { id: testerId, role: 'tester' };
  const adminId = randomUUID();
  const administrator = { id: adminId, role: 'administrator' };
  await client.query(`INSERT INTO account (id, role, email, password_hash, verified_at)
    VALUES ($1, 'administrator', $2, 'integration-fixture', now())`, [adminId, `${adminId}@example.test`]);
  const campaignId = campaign.rows[0].id;
  const enrollmentId = enrollment.rows[0].id;
  const { rows: [survey] } = await client.query(`INSERT INTO survey (campaign_id, title, position, questions, template_revision)
    VALUES ($1, 'Synthetic survey check', 1, $2, 1) RETURNING id`, [campaignId, JSON.stringify(starterQuestions)]);
  const identifiers = { surveyId: survey.id, enrollmentId };
  const draft = { ...identifiers, answers: [false, 'HTTP 503'], submit: false };
  const data = { ...identifiers, answers: [false, 'Export fails with HTTP 503', 2, 'None', 'Fix export'],
    submit: true, developerRating: { clarity: 4, communication: 4, professionalism: 4, management: 4 } };
  await dispatch(database, participant, '/api/survey-response', 'POST', draft);
  await assert.rejects(dispatch(database, participant, '/api/survey-response', 'POST', data), /Survey is locked/);
  await client.query("UPDATE enrollment SET joined_at = now() - interval '49 hours' WHERE id = $1", [enrollmentId]);
  await assert.rejects(dispatch(database, participant, '/api/survey-response', 'POST',
    { ...data, answers: data.answers.with(1, 'asdf') }), /placeholder/);
  const assignment = await dispatch(database, participant, '/api/assignments', 'GET', {});
  assert.deepEqual(assignment[0].answers, draft.answers);
  assert.equal((await dispatch(database, developer, '/api/survey-records', 'GET', { campaignId })).length, 0);
  assert.ok((await dispatch(database, participant, '/api/survey-response', 'POST', data)).submittedAt);
  await assert.rejects(dispatch(database, participant, '/api/survey-response', 'POST', data), /submitted response is locked/);
  for (const account of [participant, developer, administrator]) {
    const list = await dispatch(database, account, '/api/survey-records', 'GET', { campaignId, search: 'HTTP 503' });
    assert.equal(list.length, 1);
    const record = await dispatch(database, account, '/api/survey-record', 'GET', identifiers);
    assert.deepEqual(record.answers, data.answers);
    assert.equal(record.developer_id, developerId);
    assert.equal(record.survey_version, survey.id);
  }
  for (const role of ['developer', 'tester']) {
    const outsider = { role, id: randomUUID() };
    assert.deepEqual(await dispatch(database, outsider, '/api/survey-records', 'GET', { campaignId }), []);
    await assert.rejects(dispatch(database, outsider, '/api/survey-record', 'GET', identifiers), { status: 404 });
  }
  const record = await dispatch(database, administrator, '/api/survey-correction', 'POST',
    { ...identifiers, questionIndex: 1, answer: 'Export failed with HTTP 503', reason: 'Tester clarified wording' });
  assert.ok(record.id);
  const corrected = await dispatch(database, participant, '/api/survey-record', 'GET', identifiers);
  assert.deepEqual(corrected.answers, data.answers);
  assert.equal(corrected.corrections[0].answer, 'Export failed with HTTP 503');
  const monitor = createHealthReporter(database);
  const report = diagnostic({ kind: 'database', page: 'server', workflow: 'health', detail: 'connectivity' }, 'system', '', true);
  const before = await client.query('SELECT occurrences FROM application_error WHERE id = $1', [report.id]);
  await monitor.record(report);
  await monitor.record(report);
  const errors = await dispatch(database, administrator, '/api/application-health', 'GET', { search: report.id });
  assert.equal(errors[0].occurrences, (before.rows[0]?.occurrences ?? 0) + 2);
  await client.query("UPDATE enrollment SET completed_at = now() - interval '21 days' WHERE id = $1", [enrollmentId]);
  await scanPaymentExceptions(database);
  await scanPaymentExceptions(database);
  const exceptions = await client.query('SELECT kind FROM payment_exception WHERE enrollment_id = $1 ORDER BY kind', [enrollmentId]);
  assert.deepEqual(exceptions.rows.map(row => row.kind), ['missed-payment-deadline', 'overdue-review']);
  const completion = await client.query(`SELECT state FROM compensation WHERE enrollment_id = $1`, [enrollment.rows[0].id]);
  assert.deepEqual(completion.rows, [{ state: 'under review' }]);
  await client.query('ROLLBACK');
  const persisted = await client.query('SELECT id FROM account WHERE id IN ($1, $2)', [testerId, developerId]);
  assert.equal(persisted.rowCount, 0);
  console.log('PostgreSQL survey submission, draft retention, role isolation, duplicate protection, error grouping and payment exception scans passed; rollback verified.');
  await checkConcurrency(pool);
} finally {
  try { await client.query('ROLLBACK'); } finally {
    client.release();
    await pool.end();
  }
}
