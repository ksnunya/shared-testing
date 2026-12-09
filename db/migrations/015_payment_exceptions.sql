ALTER TABLE stripe_sandbox_checkout
    ADD COLUMN created_at timestamptz,
    ADD COLUMN outcome text CHECK (outcome IN ('failed', 'expired')),
    ADD COLUMN outcome_at timestamptz;

CREATE TABLE stripe_sandbox_attempt (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id uuid NOT NULL REFERENCES campaign(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    session_id text UNIQUE REFERENCES stripe_sandbox_checkout(session_id),
    replaced_at timestamptz,
    creation_failed boolean NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX stripe_sandbox_attempt_active ON stripe_sandbox_attempt (campaign_id) WHERE replaced_at IS NULL;

CREATE TABLE payment_exception (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    kind text NOT NULL,
    source_id text NOT NULL,
    enrollment_id uuid REFERENCES enrollment(id),
    campaign_id uuid REFERENCES campaign(id),
    reason text NOT NULL,
    critical boolean NOT NULL,
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'investigating', 'resolved')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (kind, source_id)
);
CREATE INDEX payment_exception_status ON payment_exception (status, updated_at DESC);

CREATE TABLE stripe_sandbox_payment_event (
    event_id text PRIMARY KEY,
    object_id text NOT NULL,
    event_type text NOT NULL,
    outcome text NOT NULL,
    received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX stripe_sandbox_payment_event_object ON stripe_sandbox_payment_event (object_id, received_at);
