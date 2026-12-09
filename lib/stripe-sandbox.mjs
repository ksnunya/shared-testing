import { campaignFunding } from './policy.mjs';
import { flagPaymentException } from './payment-exceptions.mjs';

const checkoutEvents = new Set(['checkout.session.completed', 'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed', 'checkout.session.expired']);

export function isSandboxKey(key) {
  return typeof key === 'string' && /^(rk|sk)_test_\S+$/.test(key);
}

async function stripeClient() {
  const key = process.env.STRIPE_SANDBOX_KEY;
  const signingSecret = process.env.STRIPE_SANDBOX_WEBHOOK_SECRET;
  if (process.env.STRIPE_SANDBOX_ENABLED !== 'true' ||
      !isSandboxKey(key) || !signingSecret?.startsWith('whsec_')) {
    throw Object.assign(new Error('Stripe sandbox is disabled'), { status: 503 });
  }
  const { default: Stripe } = await import('stripe');
  return { client: new Stripe(key), signingSecret };
}

export async function createSandboxCheckout(database, account, campaignId, origin, retry = false) {
  if (account.role !== (retry ? 'administrator' : 'developer')) {
    throw Object.assign(new Error('This role cannot start this checkout'), { status: 403 });
  }
  if (typeof campaignId !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(campaignId)) {
    throw Object.assign(new Error('Invalid campaign identifier'), { status: 400 });
  }
  const { client } = await stripeClient();
  const result = await database.query(`SELECT c.id, c.capacity, c.compensation_cents FROM campaign c
    JOIN application a ON a.id = c.application_id
    WHERE c.id = $1 AND (a.developer_id = $2 OR $3::boolean)`, [campaignId, account.id, retry]);
  const campaign = result.rows[0];
  if (!campaign) throw Object.assign(new Error('Campaign unavailable'), { status: 404 });
  const quote = campaignFunding(campaign.capacity, campaign.compensation_cents);
  const { transaction } = await import('../db/database.mjs');
  const attempt = await transaction(database, async db => {
    await db.query('SELECT id FROM campaign WHERE id = $1 FOR UPDATE', [campaignId]);
    const active = (await db.query(`SELECT a.*, s.outcome, s.reconciled_at FROM stripe_sandbox_attempt a
      LEFT JOIN stripe_sandbox_checkout s ON s.session_id = a.session_id
      WHERE a.campaign_id = $1 AND a.replaced_at IS NULL`, [campaignId])).rows[0];
    if (active && retry && active.outcome === 'expired' && !active.reconciled_at) {
      await db.query('UPDATE stripe_sandbox_attempt SET replaced_at = now() WHERE id = $1', [active.id]);
    } else if (active) {
      return active;
    }
    const unresolved = (await db.query(`SELECT 1 FROM stripe_sandbox_checkout
      WHERE campaign_id = $1 AND (outcome IS DISTINCT FROM 'expired' OR reconciled_at IS NOT NULL) LIMIT 1`, [campaignId])).rowCount;
    if (unresolved) return null;
    return (await db.query('INSERT INTO stripe_sandbox_attempt (campaign_id) VALUES ($1) RETURNING *', [campaignId])).rows[0];
  });
  if (!attempt) {
    await flagPaymentException(database, { kind: 'duplicate-attempt', sourceId: campaignId, campaignId,
      reason: 'A duplicate sandbox checkout attempt was blocked. Reconcile the existing session.' });
    throw Object.assign(new Error('Reconcile the existing sandbox checkout first.'), { status: 409 });
  }
  if (attempt.session_id) {
    const existing = await client.checkout.sessions.retrieve(attempt.session_id);
    if (existing.livemode === false && existing.status === 'open' && existing.url) {
      return { checkoutUrl: existing.url, fundingAuthorized: false };
    }
    throw Object.assign(new Error('The existing sandbox checkout requires reconciliation.'), { status: 409 });
  }
  if (Date.now() - new Date(attempt.created_at).getTime() >= 20 * 3_600_000) {
    throw Object.assign(new Error('The sandbox retry window has expired. Reconcile the attempt in Stripe.'), { status: 409 });
  }
  const suffix = Array.from(attempt.id.replaceAll('-', '').slice(0, 8),
    character => String.fromCharCode(97 + Number.parseInt(character, 16))).join('');
  let session;
  try {
    session = await client.checkout.sessions.create({
    mode: 'payment',
    integration_identifier: `shared-testing-sandbox-${suffix}`,
    success_url: `${origin}/staging.html`,
    cancel_url: `${origin}/staging.html`,
    client_reference_id: campaign.id,
    line_items: [
      ['Synthetic tester compensation', quote.compensationBudgetCents],
      ['Synthetic platform fee', quote.platformFeeCents],
    ].filter(([, amount]) => amount > 0).map(([name, amount]) => ({
      price_data: { currency: 'usd', product_data: { name }, unit_amount: amount }, quantity: 1,
    })),
    }, { idempotencyKey: `shared-testing-${attempt.id}` });
  } catch {
    await database.query('UPDATE stripe_sandbox_attempt SET creation_failed = true WHERE id = $1 AND session_id IS NULL', [attempt.id]);
    await flagPaymentException(database, { kind: 'checkout-create-failed', sourceId: attempt.id, campaignId,
      reason: 'Stripe sandbox Checkout creation failed. An administrator can retry the same attempt.' });
    throw Object.assign(new Error('Stripe sandbox checkout could not be created.'), { status: 502 });
  }
  if (session.livemode !== false || !session.id.startsWith('cs_test_')) throw new Error('Expected sandbox session');
  await transaction(database, async db => {
    await db.query(`INSERT INTO stripe_sandbox_checkout (session_id, campaign_id, amount_cents, currency, created_at)
      VALUES ($1, $2, $3, 'usd', now()) ON CONFLICT (session_id) DO NOTHING`, [session.id, campaign.id, quote.totalCents]);
    await db.query('UPDATE stripe_sandbox_attempt SET session_id = $2 WHERE id = $1', [attempt.id, session.id]);
  });
  return { checkoutUrl: session.url, fundingAuthorized: false };
}

export function classifySandboxEvent(event, checkout) {
  const object = event.data?.object;
  if (event.livemode !== false || object?.livemode !== false || typeof object?.id !== 'string') return 'ignore';
  if (event.type === 'payout.failed' && /^po_[a-zA-Z0-9]+$/.test(object.id)) return 'payout-failed';
  if (!checkoutEvents.has(event.type) || !/^cs_test_[a-zA-Z0-9]+$/.test(object.id) || !checkout) return 'ignore';
  if (checkout.campaign_id !== object.client_reference_id ||
      Number(checkout.amount_cents) !== object.amount_total || checkout.currency !== object.currency) return 'incorrect-amount';
  if (object.payment_status === 'paid' && ['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type)) {
    return 'confirmed';
  }
  if (event.type === 'checkout.session.expired') return 'expired';
  if (event.type === 'checkout.session.async_payment_failed') return 'failed';
  return 'unconfirmed';
}

export async function inspectSandboxCheckout(database, sessionId) {
  const { rows: [checkout] } = await database.query('SELECT * FROM stripe_sandbox_checkout WHERE session_id = $1', [sessionId]);
  if (!checkout) throw Object.assign(new Error('No matching sandbox checkout record.'), { status: 404 });
  const { client } = await stripeClient();
  let session;
  try { session = await client.checkout.sessions.retrieve(sessionId); }
  catch { throw Object.assign(new Error('Stripe sandbox checkout could not be verified.'), { status: 502 }); }
  const type = session.status === 'expired' ? 'checkout.session.expired' : 'checkout.session.completed';
  return classifySandboxEvent({ type, livemode: session.livemode, data: { object: session } }, checkout);
}

export async function reconcileSandboxEvent(database, rawBody, signature) {
  const { client, signingSecret } = await stripeClient();
  let event;
  try { event = client.webhooks.constructEvent(rawBody, signature, signingSecret); }
  catch { throw Object.assign(new Error('Invalid Stripe webhook signature'), { status: 400 }); }
  if (event.livemode !== false) throw Object.assign(new Error('Live Stripe events are disabled'), { status: 400 });
  const { transaction } = await import('../db/database.mjs');
  return transaction(database, async db => {
    if (!checkoutEvents.has(event.type) && event.type !== 'payout.failed') return { received: true };
    const objectId = event.data?.object?.id;
    const checkout = (await db.query('SELECT * FROM stripe_sandbox_checkout WHERE session_id = $1 FOR UPDATE', [objectId])).rows[0];
    const outcome = classifySandboxEvent(event, checkout);
    if (outcome === 'ignore') {
      if (checkoutEvents.has(event.type) && !checkout &&
          event.data?.object?.livemode === false && /^cs_test_[a-zA-Z0-9]+$/.test(objectId ?? '')) {
        throw Object.assign(new Error('Sandbox checkout confirmation has no matching local record yet.'), { status: 409 });
      }
      return { received: true };
    }
    const recorded = await db.query(`INSERT INTO stripe_sandbox_payment_event (event_id, object_id, event_type, outcome)
      VALUES ($1, $2, $3, $4) ON CONFLICT (event_id) DO NOTHING RETURNING event_id`,
    [event.id, objectId, event.type, outcome]);
    if (!recorded.rowCount) return { received: true };
    if (outcome === 'confirmed') {
      await db.query(`UPDATE stripe_sandbox_checkout SET reconciled_at = coalesce(reconciled_at, now()),
        outcome = NULL, outcome_at = NULL WHERE session_id = $1`, [objectId]);
      await db.query(`INSERT INTO stripe_sandbox_event (event_id, session_id)
        VALUES ($1, $2) ON CONFLICT (event_id) DO NOTHING`, [event.id, objectId]);
    }
    if (!checkout?.reconciled_at && ['failed', 'expired'].includes(outcome)) {
      await db.query('UPDATE stripe_sandbox_checkout SET outcome = $2, outcome_at = now() WHERE session_id = $1',
        [objectId, outcome]);
    }
    const reasons = {
      'incorrect-amount': 'Stripe sandbox checkout confirmation did not match the expected campaign, amount or currency.',
      failed: 'Stripe reported a failed sandbox checkout. Inspect the session before any retry.',
      expired: 'Stripe reported an expired sandbox checkout. An administrator can open a replacement.',
      'payout-failed': 'Stripe reported a sandbox payout failure. Verify its relationship to any compensation record in Stripe.',
    };
    if (reasons[outcome] && (!checkout?.reconciled_at || outcome === 'incorrect-amount')) {
      await flagPaymentException(db, { kind: `stripe-${outcome}`, sourceId: objectId,
        campaignId: checkout?.campaign_id, reason: reasons[outcome], critical: outcome !== 'expired' });
    }
    return { received: true, fundingAuthorized: false };
  });
}
