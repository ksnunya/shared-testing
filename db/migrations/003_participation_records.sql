CREATE TABLE notification (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient_id uuid NOT NULL REFERENCES account(id),
    subject text NOT NULL,
    enrollment_id uuid REFERENCES enrollment(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    read_at timestamptz
);
CREATE INDEX recipient_notifications ON notification (recipient_id, created_at DESC);

CREATE TABLE campaign_message (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    enrollment_id uuid NOT NULL REFERENCES enrollment(id),
    sender_id uuid NOT NULL REFERENCES account(id),
    recipient_id uuid NOT NULL REFERENCES account(id),
    message text NOT NULL CHECK (length(trim(message)) BETWEEN 1 AND 4000),
    created_at timestamptz NOT NULL DEFAULT now(),
    read_at timestamptz,
    CHECK (sender_id <> recipient_id)
);
CREATE INDEX enrollment_messages ON campaign_message (enrollment_id, created_at);

CREATE TABLE support_case (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    opened_by uuid NOT NULL REFERENCES account(id),
    assigned_to uuid REFERENCES account(id),
    enrollment_id uuid REFERENCES enrollment(id),
    kind text NOT NULL CHECK (kind IN ('support', 'dispute', 'removal')),
    category text NOT NULL,
    details text NOT NULL,
    status text NOT NULL DEFAULT 'submitted'
        CHECK (status IN ('submitted', 'under review', 'awaiting response', 'resolved', 'closed')),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE reward_setting (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    completion_points integer CHECK (completion_points > 0)
);
INSERT INTO reward_setting (singleton) VALUES (true);

CREATE TABLE reward_entry (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tester_id uuid NOT NULL REFERENCES account(id),
    enrollment_id uuid UNIQUE REFERENCES enrollment(id),
    points integer NOT NULL CHECK (points <> 0),
    reason text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE compensation (
    enrollment_id uuid PRIMARY KEY REFERENCES enrollment(id),
    state text NOT NULL DEFAULT 'under review'
        CHECK (state IN ('under review', 'pending payment', 'paid', 'disputed', 'rejected')),
    approved_at timestamptz,
    initiated_at timestamptz,
    settled_at timestamptz,
    test_transaction_reference text UNIQUE,
    CHECK (state <> 'paid' OR (settled_at IS NOT NULL AND test_transaction_reference IS NOT NULL)),
    CHECK (initiated_at IS NULL OR approved_at IS NOT NULL),
    CHECK (settled_at IS NULL OR initiated_at IS NOT NULL)
);

CREATE TABLE tax_year_threshold (
    tax_year integer PRIMARY KEY CHECK (tax_year BETWEEN 2026 AND 9999),
    threshold_cents bigint NOT NULL CHECK (threshold_cents > 0)
);
INSERT INTO tax_year_threshold VALUES (2026, 200000);

CREATE TABLE simulated_tax_status (
    tester_id uuid NOT NULL REFERENCES account(id),
    tax_year integer NOT NULL REFERENCES tax_year_threshold(tax_year),
    w9_status text NOT NULL CHECK (w9_status IN ('missing', 'simulated received')),
    PRIMARY KEY (tester_id, tax_year)
);

ALTER TABLE account ADD COLUMN leaderboard_opt_in boolean NOT NULL DEFAULT false;

CREATE FUNCTION record_enrollment_completion() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO compensation (enrollment_id) VALUES (NEW.id) ON CONFLICT DO NOTHING;
    INSERT INTO reward_entry (tester_id, enrollment_id, points, reason)
    SELECT NEW.tester_id, NEW.id, completion_points, 'Campaign completed'
    FROM reward_setting WHERE completion_points IS NOT NULL
    ON CONFLICT (enrollment_id) DO NOTHING;
    RETURN NEW;
END;
$$;

CREATE TRIGGER record_enrollment_completion
AFTER UPDATE OF state ON enrollment FOR EACH ROW
WHEN (OLD.state <> 'complete' AND NEW.state = 'complete')
EXECUTE FUNCTION record_enrollment_completion();
