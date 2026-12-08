import assert from 'node:assert/strict';
import test from 'node:test';
import { isSandboxKey } from '../lib/stripe-sandbox.mjs';

test('sandbox payment adapter rejects live keys and publishable keys', () => {
  for (const key of ['rk_live_fixture', 'sk_live_fixture', 'pk_test_fixture', '', undefined]) {
    assert.equal(isSandboxKey(key), false);
  }
  assert.equal(isSandboxKey('rk_test_fixture'), true);
  assert.equal(isSandboxKey('sk_test_fixture'), true);
});
