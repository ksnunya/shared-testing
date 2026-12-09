import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { diagnostic, clientReporterLimit, createHealthReporter } from '../lib/application-health.mjs';
import { dispatch, surveyQuestions, validateAnswers } from '../lib/workflows.mjs';
import { validateText, surveyTextFlags } from '../lib/text-quality.mjs';
import { googleQuestions, starterQuestions } from '../survey-template.mjs';

test('backend constructs the approved survey order and protects the four Google Play prompts', () => {
  const extras = [{ ...starterQuestions[1], prompt: 'Which browser did you use?' },
    { ...starterQuestions[4], prompt: 'Which OS did you use?' }];
  const editable = [...starterQuestions, ...extras];
  assert.deepEqual(surveyQuestions(editable, false), editable);
  assert.deepEqual(surveyQuestions(editable, true), [...editable, ...googleQuestions]);
  assert.throws(() => surveyQuestions([...editable, googleQuestions[0]], true), { status: 400 });
  assert.throws(() => surveyQuestions([...starterQuestions.slice(0, 4), googleQuestions[0]], true), { status: 400 });
  assert.throws(() => surveyQuestions(starterQuestions.slice(0, 4), false), { status: 400 });
});

test('draft permits incomplete answers, while submit requires valid text, evidence and opt-in explanations', () => {
  const editable = starterQuestions.map((question, index) => index === 1 ? { ...question, evidence: 'required' } : question);
  const questions = surveyQuestions(editable, true);
  const answers = [false, 'HTTP 503', 1, 'None', 'No', true, false, 'Export', 'None'];
  assert.doesNotThrow(() => validateAnswers(questions, [false, '   '], new Map(), {}, false));
  assert.throws(() => validateAnswers(questions, answers, new Map(), {}, true), /Attach screenshot/);
  const evidence = new Map([[1, new Set(['image'])]]);
  assert.throws(() => validateAnswers(questions, answers, evidence, {}, true), /Interrupted opt-in explanation/);
  assert.doesNotThrow(() => validateAnswers(questions, answers, evidence, { interruption: 'Changed phones' }, true));
  const blocked = answers.with(1, null);
  assert.doesNotThrow(() => validateAnswers(questions, blocked, evidence,
    { interruption: 'Changed phones', inaccessible: { 1: 'Export button froze' } }, true));
  assert.throws(() => validateAnswers(questions, answers.with(1, '   '), evidence, {}, true), /cannot be blank/);
  assert.throws(() => validateAnswers(questions, answers, evidence, { inaccessible: { 5: 'Unknown' } }, true), /Invalid inaccessible/);
});

test('text screening preserves short, technical and negative feedback without automatic rating penalties', () => {
  for (const text of ['No', 'N/A', '404', 'ERR_CONNECTION_RESET', 'The app is unusable.', 'The log says shit happened.']) {
    assert.equal(validateText(text, 'Answer', 4000), text);
  }
  for (const spam of ['\u200b ', 'asdf', 'spam spam', 'aaaaaaaaaaaaaaaa', 'abcabcabcabcabc', 'You are an asshole']) {
    assert.throws(() => validateText(spam, 'Answer', 4000), { status: 400 });
  }
  assert.deepEqual(surveyTextFlags(['Export fails with HTTP 503', 'Export fails with HTTP 503']), ['Identical text across questions']);
});

test('health capture groups allowlisted details, rejects private input and recovers buffered reports', async () => {
  const sample = { kind: 'database', page: 'server', detail: 'connectivity', workflow: 'health' };
  const report = diagnostic(sample, 'system', 'ignored private UA', true);
  assert.deepEqual(report, diagnostic(sample, 'system', '', true));
  assert.throws(() => diagnostic({ ...sample, password: 'private answer' }, 'system', '', true), { status: 400 });
  assert.throws(() => diagnostic(sample, 'public'), { status: 400 });
  const allow = clientReporterLimit();
  for (let i = 0; i < 15; i++) assert.equal(allow('browser', 1), true);
  assert.equal(allow('browser', 1), false);
  assert.equal(allow('browser', 60_001), true);
  let down = true;
  const saved = [];
  const logs = [];
  const monitor = createHealthReporter({ query: async (_sql, values) => {
    if (down) throw new Error('private connection string');
    saved.push(values);
  } }, event => logs.push(event));
  await monitor.record(report);
  await monitor.record(report);
  assert.equal(logs.length, 1);
  assert.doesNotMatch(JSON.stringify(logs), /private/);
  down = false;
  await monitor.flush();
  assert.equal(saved[0].at(-1), 2);
  await monitor.flush();
  assert.equal(saved.length, 1);
});

test('browser runtime, rejected promise and failed submission send safe diagnostic categories', async () => {
  const listeners = new Map();
  const reports = [];
  const window = { addEventListener: (name, fn) => listeners.set(name, fn),
    fetch: async (path, options) => {
      if (path === '/api/application-error') reports.push(JSON.parse(options.body));
      return { status: 503 };
    } };
  const script = await readFile(new URL('../error-reporting.js', import.meta.url), 'utf8');
  class ErrorEvent { error = new TypeError('private password and survey answer'); }
  vm.runInNewContext(script, { window, location: new URL('https://example.test/staging.html?secret=hidden'),
    ErrorEvent, URL, Request, TypeError, ReferenceError, SyntaxError, RangeError });
  listeners.get('error')(new ErrorEvent());
  listeners.get('unhandledrejection')({ reason: new ReferenceError('private answer') });
  await window.fetch('/api/survey-response?secret=hidden', { method: 'POST', body: 'private answer' });
  assert.deepEqual(reports.map(({ kind, detail, workflow }) => [kind, detail, workflow]),
    [['runtime', 'type', 'page'], ['rejection', 'reference', 'page'], ['submission', 'server', 'surveys']]);
  assert.doesNotMatch(JSON.stringify(reports), /secret|private|hidden/);
});

test('server restricts health and payment exception routes to administrators', async () => {
  const database = { query: async () => { throw new Error('Unauthorized request reached the database'); } };
  for (const role of ['tester', 'developer']) {
    for (const path of ['/api/application-health', '/api/payment-exceptions', '/api/payment-exception']) {
      await assert.rejects(dispatch(database, { role }, path, 'GET', {}), { status: 403 });
    }
  }
  await assert.rejects(dispatch(database, { role: 'administrator' }, '/api/payments/simulate', 'POST',
    { action: 'settle' }), /Verified payout settlement/);
});
