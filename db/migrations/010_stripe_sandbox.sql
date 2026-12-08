CREATE TABLE stripe_sandbox_checkout (
    session_id text PRIMARY KEY CHECK (session_id LIKE 'cs_test_%'),
    campaign_id uuid NOT NULL REFERENCES campaign(id),
    amount_cents bigint NOT NULL CHECK (amount_cents > 0),
    currency text NOT NULL CHECK (currency = 'usd'),
    reconciled_at timestamptz
);

CREATE TABLE stripe_sandbox_event (
    event_id text PRIMARY KEY,
    session_id text NOT NULL REFERENCES stripe_sandbox_checkout(session_id),
    received_at timestamptz NOT NULL DEFAULT now()
);
