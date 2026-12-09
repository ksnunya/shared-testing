import { createHash } from 'node:crypto';

const pages = new Set(['home', 'developers', 'testers', 'privacy-policy', 'developer-demo', 'tester-demo',
  'admin-demo', 'community-demo', 'developer-profile-demo', 'terms', 'staging', 'server']);
const roles = new Set(['public', 'tester', 'developer', 'administrator', 'system']);
const details = {
  runtime: ['type', 'reference', 'syntax', 'range', 'resource', 'other'],
  rejection: ['type', 'reference', 'syntax', 'range', 'other'],
  api: ['server', 'network', 'invalid-response', 'unexpected-status'],
  submission: ['server', 'network', 'invalid-response', 'unexpected-status'],
  database: ['connectivity'],
  server: ['request', 'listener'],
  manual: ['page broken', 'navigation', 'survey', 'evidence', 'payments', 'access', 'other'],
};
const workflows = new Set(['page', 'health', 'authentication', 'surveys', 'evidence', 'payments', 'campaigns', 'dashboard', 'other']);
const release = process.env.RENDER_GIT_COMMIT || process.env.APP_VERSION || '';
const version = /^(?:[a-f0-9]{7,40}|v?\d+\.\d+\.\d+)$/u.test(release) ? release : 'development';

export function diagnostic(input, actorRole, userAgent = '', server = false) {
  const { kind, page, workflow, detail } = input;
  if (!Object.hasOwn(details, kind) || !details[kind].includes(detail) ||
      !pages.has(page) || !workflows.has(workflow) || !roles.has(actorRole) ||
      (!server && (page === 'server' || ['database', 'server'].includes(kind))) ||
      Object.keys(input).some(key => !['kind', 'page', 'workflow', 'detail'].includes(key))) {
    throw Object.assign(new Error('Choose a valid error category.'), { status: 400 });
  }
  const browser = server ? 'Other' : [
    [/Edg\//, 'Edge'], [/Firefox\/|FxiOS\//, 'Firefox'], [/Chrome\/|CriOS\//, 'Chrome'], [/Safari\//, 'Safari'],
  ].find(([pattern]) => pattern.test(userAgent))?.[1] ?? 'Other';
  const os = server ? 'Other' : [
    [/Android/, 'Android'], [/iPhone|iPad|iPod/, 'iOS'], [/Windows/, 'Windows'], [/Mac OS/, 'macOS'], [/Linux/, 'Linux'],
  ].find(([pattern]) => pattern.test(userAgent))?.[1] ?? 'Other';
  const severity = ['database', 'server'].includes(kind) ? 'critical' : kind === 'manual' ? 'warning' : 'error';
  const fields = [kind, page, workflow, actorRole, browser, os, version, detail, severity];
  const id = createHash('sha256').update(JSON.stringify(fields)).digest('hex').slice(0, 24);
  return { id, fields };
}

export function createHealthReporter(database, log = event => console.error(JSON.stringify(event))) {
  const pending = new Map();
  const fallbackLogged = new Set();
  let flushing;
  let databaseUnavailable = false;

  async function write(report, count) {
    await database.query(`WITH grouped AS (
      INSERT INTO application_error AS a
        (id, kind, page, workflow, actor_role, browser, operating_system, version, detail, severity, occurrences)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      ON CONFLICT (id) DO UPDATE SET occurrences = a.occurrences + excluded.occurrences, last_seen = now()
      RETURNING id, severity, occurrences
    )
    INSERT INTO notification (recipient_id, subject)
    SELECT account.id, 'Critical application error ' || grouped.id FROM account CROSS JOIN grouped
    WHERE account.role = 'administrator' AND account.disabled_at IS NULL AND grouped.severity = 'critical'
      AND grouped.occurrences = $11`, [report.id, ...report.fields, count]);
  }

  async function flush() {
    if (flushing) return flushing;
    flushing = (async () => {
      for (const [id, entry] of pending) {
        const count = entry.count;
        try {
          await write(entry.report, count);
          databaseUnavailable = false;
          fallbackLogged.delete(id);
          entry.count -= count;
          if (!entry.count) pending.delete(id);
        } catch {
          return;
        }
      }
    })();
    try { await flushing; } finally { flushing = undefined; }
  }

  async function record(report) {
    try {
      await write(report, 1);
      if (databaseUnavailable) await flush();
    } catch {
      databaseUnavailable = true;
      const entry = pending.get(report.id) ?? { report, count: 0 };
      entry.count++;
      if (pending.size < 250 || pending.has(report.id)) pending.set(report.id, entry);
      if (!fallbackLogged.has(report.id) && fallbackLogged.size < 250) {
        fallbackLogged.add(report.id);
        log({ event: 'application-error-fallback', id: report.id, diagnostic: report.fields, at: new Date().toISOString() });
      }
    }
    return report.id;
  }

  return { record, flush };
}

export function clientReporterLimit() {
  const attempts = new Map();
  let expiry = 0;
  return (key, now = Date.now()) => {
    if (now >= expiry) {
      attempts.clear();
      expiry = now + 60_000;
    }
    if (attempts.size >= 2000 && !attempts.has(key)) return false;
    const count = (attempts.get(key) ?? 0) + 1;
    attempts.set(key, count);
    return count <= 15;
  };
}
