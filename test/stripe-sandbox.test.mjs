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
import { classifySandboxEvent } from '../lib/stripe-sandbox.mjs';
import { paymentNote } from '../lib/payment-exceptions.mjs';

test('sandbox payment classifications distinguish verified checkout, failure, mismatch and payout failure', () => {
  const checkout = { campaign_id: 'campaign', amount_cents: '3000', currency: 'usd' };
  const object = { id: 'cs_test_fixture', livemode: false, client_reference_id: 'campaign',
    amount_total: 3000, currency: 'usd', payment_status: 'paid' };
  const event = (type, update = {}, live = false) => ({ type, livemode: live, data: { object: { ...object, ...update } } });
  assert.equal(classifySandboxEvent(event('checkout.session.completed'), checkout), 'confirmed');
  assert.equal(classifySandboxEvent(event('checkout.session.completed', { payment_status: 'unpaid' }), checkout), 'unconfirmed');
  assert.equal(classifySandboxEvent(event('checkout.session.async_payment_failed', { payment_status: 'unpaid' }), checkout), 'failed');
  assert.equal(classifySandboxEvent(event('checkout.session.expired', { payment_status: 'unpaid' }), checkout), 'expired');
  assert.equal(classifySandboxEvent(event('checkout.session.async_payment_succeeded', { amount_total: 2999 }), checkout), 'incorrect-amount');
  assert.equal(classifySandboxEvent(event('checkout.session.completed', {}, true), checkout), 'ignore');
  assert.equal(classifySandboxEvent(event('payout.failed', { id: 'po_fixture' }), undefined), 'payout-failed');
});

test('administrator payment notes reject card-shaped numbers and credentials', () => {
  assert.equal(paymentNote('Reviewed the sandbox Checkout status.'), 'Reviewed the sandbox Checkout status.');
  assert.throws(() => paymentNote('Account 1234 5678 9012'), { status: 400 });
  assert.throws(() => paymentNote('Header Bearer sample-credential'), { status: 400 });
});
