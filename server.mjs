import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { openDatabase } from './db/database.mjs';
import { getSession, login, revokeSession } from './lib/accounts.mjs';
import { tokenDigest } from './lib/credentials.mjs';
import { dispatch, uploadMedia } from './lib/workflows.mjs';
import { createSandboxCheckout, inspectSandboxCheckout, reconcileSandboxEvent } from './lib/stripe-sandbox.mjs';
import { clientReporterLimit, createHealthReporter, diagnostic } from './lib/application-health.mjs';
import { paymentNote, scanPaymentExceptions } from './lib/payment-exceptions.mjs';

const database = openDatabase();
const monitor = createHealthReporter(database);
const allowReport = clientReporterLimit();
const connectionCodes = new Set(['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', '57P01', '57P02', '57P03']);
function monitorServer(error, workflow, role = 'system') {
  const isDatabase = workflow === 'health' || connectionCodes.has(error.code) || /^08/.test(error.code ?? '');
  return monitor.record(diagnostic({ kind: isDatabase ? 'database' : 'server', page: 'server',
    workflow, detail: isDatabase ? 'connectivity' : 'request' }, role, '', true));
}
database.on('error', error => { void monitorServer(error, 'health'); });
let scanningPayments = false;
async function scanPayments() {
  if (scanningPayments) return;
  scanningPayments = true;
  try { await scanPaymentExceptions(database); }
  catch (error) { void monitorServer(error, 'payments'); }
  finally { scanningPayments = false; }
}
setInterval(scanPayments, 60_000).unref();
const port = Number(process.env.PORT || 3000);
const origin = new URL(process.env.APP_ORIGIN || process.env.RENDER_EXTERNAL_URL || `http://localhost:${port}`).origin;
const secure = origin.startsWith('https:');
if (!secure && !['localhost', '127.0.0.1'].includes(new URL(origin).hostname)) {
  throw new Error('HTTPS is required outside local development');
}
const cookieName = secure ? '__Host-st_session' : 'st_session';
const publicFiles = new Set([
  'index.html', 'developers.html', 'testers.html', 'privacy-policy.html',
  'developer-demo.html', 'tester-demo.html', 'staging.html', 'staging.js',
  'survey-template.mjs',
  'error-reporting.js',
]);
publicFiles.add('accessibility.css');
let loginAttempts = 0;
let windowEnds = 0;

function json(response, status, data) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(data));
}

async function readBytes(request, limit) {
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > limit) throw Object.assign(new Error('Request too large'), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function body(request, limit = 256 * 1024) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
    throw Object.assign(new Error('Expected a JSON request'), { status: 415 });
  }
  const bytes = await readBytes(request, limit);
  try {
    const value = JSON.parse(bytes.toString('utf8'));
    if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error();
    return value;
  } catch {
    throw Object.assign(new Error('Invalid JSON object'), { status: 400 });
  }
}

function sessionCookie(value, age) {
  return `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure ? '; Secure' : ''}`;
}

function cookie(request) {
  return request.headers.cookie?.split(/;\s*/).find(pair => pair.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
}

async function publicProfile(path) {
  const tester = /^\/tester\/(\d{4})$/.exec(path);
  const developer = /^\/developer\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.exec(path);
  if (!tester && !developer) return undefined;
  const result = await database.query(`SELECT a.role, a.tester_display_id AS tester_id,
    p.display_name, p.headline, p.bio, p.skills, p.platforms, p.accent_color,
    CASE WHEN a.role = 'tester' THEN (SELECT count(*) FROM enrollment
      WHERE tester_id = a.id AND state = 'complete') END AS completed_campaigns,
    CASE WHEN a.role = 'tester' THEN (SELECT avg(score)::float8 FROM finalized_enrollment_rating
      WHERE tester_id = a.id) END AS verified_rating
    FROM professional_profile p JOIN account a ON a.id = p.account_id
    WHERE p.visible AND a.disabled_at IS NULL AND
      (($1::int IS NOT NULL AND a.role = 'tester' AND a.tester_display_id = $1)
      OR ($2::uuid IS NOT NULL AND a.role = 'developer' AND p.public_slug = $2))`,
  [tester?.[1] ?? null, developer?.[1] ?? null]);
  return result.rows[0] || null;
}

const server = createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('X-Robots-Tag', 'noindex, nofollow');
  const url = new URL(request.url, origin);
  const path = url.pathname;
  let activeRole = 'system';
  try {
    if (request.method === 'GET' && path === '/health') {
      await database.query('SELECT 1 FROM schema_migration LIMIT 1');
      await monitor.flush();
      return json(response, 200, { status: 'ok', mode: 'synthetic-staging' });
    }
    const file = path === '/' ? 'index.html' : path.slice(1);
    if (request.method === 'GET' && publicFiles.has(file)) {
      const content = await readFile(new URL(file, import.meta.url));
      response.writeHead(200, {
        'content-type': file.endsWith('.css') ? 'text/css; charset=utf-8'
          : /\.m?js$/.test(file) ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8',
      });
      return response.end(content);
    }
    if (request.method === 'GET' && (path.startsWith('/tester/') || path.startsWith('/developer/'))) {
      const profile = await publicProfile(path);
      response.setHeader('Cache-Control', 'no-store');
      if (!profile) return json(response, 404, { error: 'Profile unavailable' });
      return json(response, 200, profile);
    }
    if (!path.startsWith('/api/')) return json(response, 404, { error: 'Not found' });
    response.setHeader('Cache-Control', 'no-store');
    if (path === '/api/stripe/sandbox-webhook' && request.method === 'POST') {
      const raw = await readBytes(request, 256 * 1024);
      return json(response, 200, await reconcileSandboxEvent(database, raw, request.headers['stripe-signature']));
    }
    if (!['GET', 'POST'].includes(request.method)) return json(response, 405, { error: 'Method unavailable' });
    if (request.method === 'POST' && request.headers.origin !== origin) {
      return json(response, 403, { error: 'Origin check failed' });
    }
    if (path === '/api/application-error' && request.method === 'POST') {
      const forwarded = process.env.RENDER ? request.headers['x-forwarded-for']?.split(',').at(-1)?.trim() : null;
      if (!allowReport(forwarded || request.socket.remoteAddress)) return json(response, 429, { error: 'Try again in one minute' });
      const report = await body(request, 1024);
      let actorRole = 'public';
      if (cookie(request)) {
        try { actorRole = (await getSession(database, cookie(request)))?.role ?? 'public'; } catch {}
      }
      return json(response, 202, { id: await monitor.record(diagnostic(report, actorRole, request.headers['user-agent'])) });
    }

    if (path === '/api/login' && request.method === 'POST') {
      if (Date.now() >= windowEnds) {
        loginAttempts = 0;
        windowEnds = Date.now() + 60_000;
      }
      if (++loginAttempts > 20) return json(response, 429, { error: 'Try again in one minute' });
      const { email, password } = await body(request);
      const session = await login(database, email, password);
      if (!session) return json(response, 401, { error: 'Invalid test credentials' });
      await revokeSession(database, cookie(request));
      response.setHeader('Set-Cookie', sessionCookie(session.sessionToken, session.maxAge));
      return json(response, 200, { csrfToken: session.csrfToken });
    }

    const sessionToken = cookie(request);
    const account = await getSession(database, sessionToken);
    if (!account) return json(response, 401, { error: 'Sign in with a test account' });
    activeRole = account.role;
    if (request.method === 'POST') {
      const csrf = request.headers['x-csrf-token'];
      if (typeof csrf !== 'string' || !timingSafeEqual(tokenDigest(csrf), account.csrf_hash)) {
        return json(response, 403, { error: 'CSRF check failed' });
      }
    }
    if (path === '/api/logout' && request.method === 'POST') {
      await revokeSession(database, sessionToken);
      response.setHeader('Set-Cookie', sessionCookie('', 0));
      return json(response, 200, { signedOut: true });
    }
    if (path === '/api/media' && request.method === 'POST') {
      const input = Object.fromEntries(url.searchParams);
      const limit = input.kind === 'icon' ? 1_500_000 : 10_000_000;
      const file = await readBytes(request, limit);
      return json(response, 201, await uploadMedia(database, account, input, request.headers['content-type'], file));
    }
    if (path === '/api/stripe/sandbox-checkout' && request.method === 'POST') {
      const data = await body(request);
      return json(response, 201, await createSandboxCheckout(database, account, data.campaignId, origin));
    }
    if (path === '/api/payment-exception/retry' && request.method === 'POST') {
      if (account.role !== 'administrator') return json(response, 403, { error: 'Administrator access required' });
      const data = await body(request);
      const reason = paymentNote(data.reason);
      if (typeof data.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(data.id)) {
        return json(response, 400, { error: 'Choose a valid payment exception.' });
      }
      const { rows: [exception] } = await database.query(`SELECT id, campaign_id FROM payment_exception
        WHERE id::text = $1 AND status <> 'resolved' AND kind IN ('checkout-create-failed', 'stripe-expired')`, [data.id]);
      if (!exception) return json(response, 409, { error: 'This exception is unavailable for sandbox retry.' });
      await database.query(`INSERT INTO audit_event (actor_id, action, subject_id, details)
        VALUES ($1, 'payment-exception-retry-requested', $2, $3)`, [account.id, exception.id, { reason }]);
      await createSandboxCheckout(database, account, exception.campaign_id, origin, true);
      await database.query(`WITH recorded AS (
        INSERT INTO audit_event (actor_id, action, subject_id)
        VALUES ($1, 'payment-exception-retry-available', $2) RETURNING id
      )
      INSERT INTO notification (recipient_id, subject)
      SELECT app.developer_id, 'Sandbox checkout is available. Open your campaign to continue.' FROM recorded
      CROSS JOIN campaign c JOIN application app ON app.id = c.application_id WHERE c.id = $3
      AND NOT EXISTS (SELECT 1 FROM notification WHERE recipient_id = app.developer_id
        AND subject = 'Sandbox checkout is available. Open your campaign to continue.'
        AND created_at >= now() - interval '1 minute')`, [account.id, exception.id, exception.campaign_id]);
      return json(response, 200, { retryAvailable: true });
    }
    if (path === '/api/payment-exception/recheck' && request.method === 'POST') {
      if (account.role !== 'administrator') return json(response, 403, { error: 'Administrator access required' });
      const data = await body(request);
      const { rows: [exception] } = await database.query(`SELECT id, source_id FROM payment_exception
        WHERE id::text = $1 AND source_id LIKE 'cs_test_%'`, [typeof data.id === 'string' ? data.id : '']);
      if (!exception) return json(response, 404, { error: 'Sandbox checkout exception unavailable.' });
      const outcome = await inspectSandboxCheckout(database, exception.source_id);
      await database.query(`INSERT INTO audit_event (actor_id, action, subject_id, details)
        VALUES ($1, 'payment-exception-stripe-rechecked', $2, $3)`, [account.id, exception.id, { outcome }]);
      return json(response, 200, { outcome });
    }
    const result = await dispatch(database, account, path, request.method,
      request.method === 'POST' ? await body(request) : Object.fromEntries(url.searchParams));
    return json(response, 200, result);
  } catch (error) {
    if (response.destroyed) return;
    const status = error.status || (error instanceof RangeError ? 400 : 500);
    if (status >= 500 && path !== '/api/application-error') {
      const workflow = path === '/health' ? 'health' : /^\/api\/(survey|assignment)/.test(path) ? 'surveys'
        : /^\/api\/media/.test(path) ? 'evidence' : /^\/api\/(stripe|payment)/.test(path) ? 'payments' : 'other';
      void monitorServer(error, workflow, activeRole);
    }
    return json(response, status, { error: status === 500 ? 'Request could not be completed' : error.message });
  }
});

server.listen(port, process.env.RENDER ? '0.0.0.0' : '127.0.0.1', () => { void scanPayments(); });
