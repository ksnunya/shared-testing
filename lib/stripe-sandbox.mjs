import { randomBytes } from 'node:crypto';
import { campaignFunding } from './policy.mjs';

const checkoutEvents = new Set(['checkout.session.completed', 'checkout.session.async_payment_succeeded']);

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

export async function createSandboxCheckout(database, account, campaignId, origin) {
  if (account.role !== 'developer') throw Object.assign(new Error('Developer account required'), { status: 403 });
  if (typeof campaignId !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(campaignId)) {
    throw Object.assign(new Error('Invalid campaign identifier'), { status: 400 });
  }
  const { client } = await stripeClient();
  const result = await database.query(`SELECT c.id, c.capacity, c.compensation_cents FROM campaign c
    JOIN application a ON a.id = c.application_id WHERE c.id = $1 AND a.developer_id = $2`, [campaignId, account.id]);
  const campaign = result.rows[0];
  if (!campaign) throw Object.assign(new Error('Campaign unavailable'), { status: 404 });
  const quote = campaignFunding(campaign.capacity, campaign.compensation_cents);
  const suffix = Array.from(randomBytes(8), byte => String.fromCharCode(97 + byte % 26)).join('');
  const session = await client.checkout.sessions.create({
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
  });
  if (session.livemode !== false || !session.id.startsWith('cs_test_')) throw new Error('Expected sandbox session');
  await database.query(`INSERT INTO stripe_sandbox_checkout (session_id, campaign_id, amount_cents, currency)
    VALUES ($1, $2, $3, 'usd')`, [session.id, campaign.id, quote.totalCents]);
  return { checkoutUrl: session.url, fundingAuthorized: false };
}

export async function reconcileSandboxEvent(database, rawBody, signature) {
  const { client, signingSecret } = await stripeClient();
  let event;
  try { event = client.webhooks.constructEvent(rawBody, signature, signingSecret); }
  catch { throw Object.assign(new Error('Invalid Stripe webhook signature'), { status: 400 }); }
  if (event.livemode !== false) throw Object.assign(new Error('Live Stripe events are disabled'), { status: 400 });
  if (!checkoutEvents.has(event.type)) return { received: true };
  const session = event.data.object;
  if (session.livemode !== false || !session.id.startsWith('cs_test_') || session.payment_status !== 'paid') {
    return { received: true };
  }
  const { transaction } = await import('../db/database.mjs');
  return transaction(database, async client => {
    const reconciliation = await client.query(`UPDATE stripe_sandbox_checkout
      SET reconciled_at = coalesce(reconciled_at, now())
      WHERE session_id = $1 AND campaign_id::text = $2 AND amount_cents = $3 AND currency = $4
      RETURNING session_id`, [session.id, session.client_reference_id, session.amount_total, session.currency]);
    if (!reconciliation.rowCount) throw Object.assign(new Error('Sandbox checkout does not match'), { status: 409 });
    await client.query(`INSERT INTO stripe_sandbox_event (event_id, session_id)
      VALUES ($1, $2) ON CONFLICT (event_id) DO NOTHING`, [event.id, session.id]);
    return { received: true, fundingAuthorized: false };
  });
}
