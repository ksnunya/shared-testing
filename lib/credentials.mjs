import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const deriveKey = promisify(scrypt);
const keyBytes = 64;
const parameters = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password) > 256) {
    throw new RangeError('Password must be at least 12 characters and at most 256 bytes');
  }
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt, keyBytes, parameters);
  return `scrypt-v1:${salt.toString('hex')}:${key.toString('hex')}`;
}

export async function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || Buffer.byteLength(password) > 256 ||
      typeof storedHash !== 'string') return false;

  const match = /^scrypt-v1:([a-f0-9]{32}):([a-f0-9]{128})$/.exec(storedHash);
  if (!match) return false;
  const [, encodedSalt, encodedKey] = match;
  const actual = await deriveKey(password, Buffer.from(encodedSalt, 'hex'), keyBytes, parameters);
  return timingSafeEqual(actual, Buffer.from(encodedKey, 'hex'));
}

export function tokenDigest(token) {
  return createHash('sha256').update(token, 'utf8').digest();
}

export function newSessionTokens() {
  const sessionToken = randomBytes(32).toString('base64url');
  const csrfToken = randomBytes(32).toString('base64url');
  return {
    sessionToken,
    csrfToken,
    sessionHash: tokenDigest(sessionToken),
    csrfHash: tokenDigest(csrfToken),
  };
}
