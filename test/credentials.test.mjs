import assert from 'node:assert/strict';
import test from 'node:test';
import { hashPassword, newSessionTokens, tokenDigest, verifyPassword } from '../lib/credentials.mjs';

test('passwords use distinct salts and only match the correct hash', async () => {
  const password = 'fictional-password-only';
  const first = await hashPassword(password);
  const second = await hashPassword(password);
  assert.notEqual(first, second);
  assert.equal(await verifyPassword(password, first), true);
  assert.equal(await verifyPassword('fictional-wrong-password', first), false);
  assert.equal(await verifyPassword(password, 'malformed'), false);
  await assert.rejects(hashPassword('short'), RangeError);
});

test('session and CSRF credentials have independent opaque tokens', () => {
  const tokens = newSessionTokens();
  assert.notEqual(tokens.sessionToken, tokens.csrfToken);
  assert.deepEqual(tokenDigest(tokens.sessionToken), tokens.sessionHash);
  assert.deepEqual(tokenDigest(tokens.csrfToken), tokens.csrfHash);
});
