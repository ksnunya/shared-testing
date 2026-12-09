import { validateText } from './text-quality.mjs';

export function paymentNote(value) {
  const note = validateText(value, 'Payment note', 1000);
  if (/\b(?:\d[ -]?){8,}\d\b|\b(?:sk|rk|pk)_(?:test|live)_\S+|\bwhsec_\S+|\bBearer\s+\S+/iu.test(note)) {
    throw Object.assign(new Error('Remove account numbers, payment credentials or tokens from the note.'), { status: 400 });
  }
  return note;
}

const notifyNew = `INSERT INTO notification (recipient_id, subject, enrollment_id)
  SELECT a.id, (CASE WHEN a.role = 'administrator' THEN 'Critical payment exception: '
    ELSE 'Payment update: ' END) || e.reason, e.enrollment_id
  FROM new_exceptions e LEFT JOIN enrollment en ON en.id = e.enrollment_id
  LEFT JOIN campaign c ON c.id = coalesce(e.campaign_id, en.campaign_id)
  LEFT JOIN application app ON app.id = c.application_id
  JOIN account a ON (a.role = 'administrator' AND e.critical) OR a.id IN (en.tester_id, app.developer_id)
  WHERE a.disabled_at IS NULL`;

export async function flagPaymentException(database, { kind, sourceId, campaignId = null, reason, critical = true }) {
  await database.query(`WITH new_exceptions AS (
    INSERT INTO payment_exception (kind, source_id, campaign_id, reason, critical)
    VALUES ($1, $2, $3, $4, $5)
    ON CONFLICT (kind, source_id) DO NOTHING RETURNING *
  ) ${notifyNew}`, [kind, sourceId, campaignId, reason, critical]);
}

export async function scanPaymentExceptions(database) {
  await database.query(`WITH due AS (
    SELECT e.id, e.campaign_id, p.state, p.approved_at, p.initiated_at, p.settled_at,
      official_enrollment_week_start(e.completed_at) AT TIME ZONE 'America/Chicago' AS week
    FROM enrollment e JOIN compensation p ON p.enrollment_id = e.id
    WHERE e.completed_at IS NOT NULL AND p.state <> 'paid'
  ), candidates (kind, source_id, enrollment_id, campaign_id, reason, critical) AS (
    SELECT 'overdue-review', id::text, id, campaign_id,
      'Developer review is overdue. Open Payments for the current status.', false
    FROM due WHERE state = 'under review'
      AND now() >= (week + interval '9 days') AT TIME ZONE 'America/Chicago'
    UNION ALL
    SELECT 'missed-payment-deadline', id::text, id, campaign_id,
      'Payment initiation is overdue. Open Payments and contact support if needed.', true
    FROM due WHERE initiated_at IS NULL AND now() >= (week + interval '11 days') AT TIME ZONE 'America/Chicago'
    UNION ALL
    SELECT 'unconfirmed-settlement', id::text, id, campaign_id,
      'Payment is awaiting settlement confirmation. Open Payments for status.', true
    FROM due WHERE initiated_at IS NOT NULL AND settled_at IS NULL
      AND now() >= greatest((week + interval '11 days') AT TIME ZONE 'America/Chicago', initiated_at + interval '1 day')
    UNION ALL
    SELECT 'payment-dispute', s.id::text, e.id, e.campaign_id,
      'A payment dispute is open. Review the case for instructions.', false
    FROM support_case s JOIN enrollment e ON e.id = s.enrollment_id
    WHERE s.kind = 'dispute' AND s.category IN ('approved payment not received', 'incorrect compensation', 'unfair rejection')
      AND s.status IN ('submitted', 'under review', 'awaiting response')
    UNION ALL
    SELECT 'missing-stripe-confirmation', session_id, NULL::uuid, campaign_id,
      'Sandbox Checkout has no verified confirmation. Check the Stripe sandbox.', true
    FROM stripe_sandbox_checkout WHERE reconciled_at IS NULL AND outcome IS NULL
      AND now() >= created_at + interval '1 day'
    UNION ALL
    SELECT 'duplicate-checkouts', campaign_id::text, NULL::uuid, campaign_id,
      'Multiple eligible sandbox Checkout sessions exist for this campaign. Reconcile in Stripe before retrying.', true
    FROM stripe_sandbox_checkout WHERE outcome IS NULL
    GROUP BY campaign_id HAVING count(*) > 1
  ), new_exceptions AS (
    INSERT INTO payment_exception (kind, source_id, enrollment_id, campaign_id, reason, critical)
    SELECT * FROM candidates ON CONFLICT (kind, source_id) DO NOTHING RETURNING *
  ) ${notifyNew}`);
}

export async function paymentExceptionTimeline(database, id) {
  const result = await database.query(`SELECT x.*, c.title AS campaign,
    e.completed_at, e.contracted_cents, p.approved_at, p.initiated_at, p.settled_at,
    coalesce((SELECT jsonb_agg(jsonb_build_object('action', l.action,
      'created_at', l.created_at, 'details', CASE WHEN l.action LIKE 'payment-exception-%'
        THEN l.details ELSE '{}'::jsonb END) ORDER BY l.id)
      FROM audit_event l WHERE (l.subject_id = x.id::text AND l.action LIKE 'payment-exception-%')
        OR (l.subject_id = x.enrollment_id::text AND l.action LIKE 'synthetic-payment-%')), '[]') AS history,
    coalesce((SELECT jsonb_agg(jsonb_build_object('type', v.event_type, 'outcome', v.outcome, 'at', v.received_at)
      ORDER BY v.received_at) FROM stripe_sandbox_payment_event v WHERE v.object_id = x.source_id), '[]') AS stripe_events,
    coalesce((SELECT jsonb_agg(jsonb_build_object('created_at', checkout.created_at, 'outcome_at', checkout.outcome_at,
      'outcome', checkout.outcome, 'reconciled_at', checkout.reconciled_at, 'amount_cents', checkout.amount_cents)
      ORDER BY checkout.created_at) FROM stripe_sandbox_checkout checkout WHERE checkout.campaign_id = x.campaign_id),
      '[]') AS checkouts
    FROM payment_exception x LEFT JOIN enrollment e ON e.id = x.enrollment_id
    LEFT JOIN compensation p ON p.enrollment_id = e.id LEFT JOIN campaign c ON c.id = x.campaign_id
    WHERE x.id = $1`, [id]);
  return result.rows[0];
}
