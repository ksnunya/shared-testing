import { hashPassword, newSessionTokens, tokenDigest, verifyPassword } from './credentials.mjs';

const sessionHours = 12;
const demoEmail = /^[a-z0-9][a-z0-9._+-]{0,63}@example\.test$/;
const testRoles = new Set(['tester', 'developer', 'administrator']);

export async function provisionTestAccount(database, { role, email, password }) {
  if (!testRoles.has(role) || !demoEmail.test(email)) throw new Error('Invalid test account');
  const passwordHash = await hashPassword(password);
  const result = await database.query(
    `INSERT INTO account (role, email, password_hash, verified_at, tester_display_id)
     VALUES ($1, $2, $3, now(), CASE WHEN $1 = 'tester' THEN nextval('tester_display_id') END)
     RETURNING id, role, email, tester_display_id`,
    [role, email, passwordHash],
  );
  return result.rows[0];
}

export async function login(database, email, password) {
  if (typeof email !== 'string' || !demoEmail.test(email)) return null;
  const result = await database.query(
    `SELECT id, password_hash FROM account
     WHERE email = $1 AND verified_at IS NOT NULL AND disabled_at IS NULL`,
    [email],
  );
  const account = result.rows[0];
  if (!account || !await verifyPassword(password, account.password_hash)) return null;

  const tokens = newSessionTokens();
  await database.query(
    `INSERT INTO session (token_hash, account_id, csrf_hash, expires_at)
     VALUES ($1, $2, $3, now() + make_interval(hours => $4))`,
    [tokens.sessionHash, account.id, tokens.csrfHash, sessionHours],
  );
  return { sessionToken: tokens.sessionToken, csrfToken: tokens.csrfToken, maxAge: sessionHours * 3600 };
}

const opaqueToken = /^[\w-]{43}$/;

export async function getSession(database, sessionToken) {
  if (typeof sessionToken !== 'string' || !opaqueToken.test(sessionToken)) return null;
  const result = await database.query(
    `SELECT a.id, a.role, a.email, a.tester_display_id, a.time_zone, s.csrf_hash
     FROM session s JOIN account a ON a.id = s.account_id
     WHERE s.token_hash = $1 AND s.expires_at > now()
       AND a.verified_at IS NOT NULL AND a.disabled_at IS NULL`,
    [tokenDigest(sessionToken)],
  );
  return result.rows[0] ?? null;
}

export async function revokeSession(database, sessionToken) {
  if (typeof sessionToken === 'string' && opaqueToken.test(sessionToken)) {
    await database.query('DELETE FROM session WHERE token_hash = $1', [tokenDigest(sessionToken)]);
  }
}
