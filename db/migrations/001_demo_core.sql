CREATE SEQUENCE tester_display_id START 1010 MINVALUE 1010 MAXVALUE 9999 NO CYCLE;

CREATE TABLE account (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    role text NOT NULL CHECK (role IN ('tester', 'developer', 'administrator')),
    email text NOT NULL UNIQUE CHECK (email = lower(email) AND email LIKE '%@example.test'),
    password_hash text NOT NULL,
    verified_at timestamptz,
    tester_display_id integer UNIQUE CHECK (tester_display_id BETWEEN 1010 AND 9999),
    disabled_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((role = 'tester') = (tester_display_id IS NOT NULL))
);

CREATE TABLE session (
    token_hash bytea PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES account(id) ON DELETE CASCADE,
    csrf_hash bytea NOT NULL,
    expires_at timestamptz NOT NULL
);
CREATE INDEX session_expiry ON session (expires_at);

CREATE TABLE application (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    developer_id uuid NOT NULL REFERENCES account(id),
    name text NOT NULL CHECK (length(trim(name)) > 0),
    icon_object_key text
);

CREATE TABLE campaign (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id uuid NOT NULL REFERENCES application(id),
    title text NOT NULL CHECK (length(trim(title)) > 0),
    platform text NOT NULL,
    build_version text NOT NULL,
    app_access text NOT NULL,
    device_requirements text NOT NULL,
    testing_instructions text NOT NULL,
    estimated_minutes integer NOT NULL CHECK (estimated_minutes > 0),
    capacity integer NOT NULL CHECK (capacity > 0),
    compensation_cents integer NOT NULL CHECK (compensation_cents > 0),
    deadline timestamptz NOT NULL,
    state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'published', 'ended')),
    test_funding_reference text UNIQUE,
    CHECK (state <> 'published' OR test_funding_reference IS NOT NULL)
);

CREATE TABLE enrollment (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id uuid NOT NULL REFERENCES campaign(id),
    tester_id uuid NOT NULL REFERENCES account(id),
    joined_at timestamptz NOT NULL DEFAULT now(),
    contracted_cents integer NOT NULL CHECK (contracted_cents > 0),
    state text NOT NULL DEFAULT 'active'
        CHECK (state IN ('active', 'complete', 'withdrawn', 'removed')),
    completed_at timestamptz,
    CHECK ((state = 'complete') = (completed_at IS NOT NULL))
);
CREATE UNIQUE INDEX one_qualifying_enrollment
    ON enrollment (tester_id, campaign_id) WHERE state IN ('active', 'complete');
CREATE INDEX campaign_enrollment_state ON enrollment (campaign_id, state);

CREATE TABLE bookmark (
    tester_id uuid NOT NULL REFERENCES account(id),
    campaign_id uuid NOT NULL REFERENCES campaign(id),
    PRIMARY KEY (tester_id, campaign_id)
);

CREATE FUNCTION join_campaign(requested_tester uuid, requested_campaign uuid)
RETURNS enrollment
LANGUAGE plpgsql
AS $$
DECLARE
    target campaign%ROWTYPE;
    participation enrollment%ROWTYPE;
    enrollment_time timestamptz;
BEGIN
    -- Serialize enrollments for this tester, then serialize capacity checks.
    PERFORM 1 FROM account
    WHERE id = requested_tester AND role = 'tester'
        AND verified_at IS NOT NULL AND disabled_at IS NULL
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'An active, verified tester account is required';
    END IF;

    SELECT * INTO target FROM campaign WHERE id = requested_campaign FOR UPDATE;
    IF NOT FOUND OR target.state <> 'published' THEN
        RAISE EXCEPTION 'Campaign is unavailable';
    END IF;

    SELECT * INTO participation FROM enrollment
    WHERE tester_id = requested_tester AND campaign_id = requested_campaign
        AND state = 'active';
    IF FOUND THEN
        RETURN participation;
    END IF;

    enrollment_time := clock_timestamp();
    IF target.deadline < enrollment_time + interval '48 hours' THEN
        RAISE EXCEPTION 'Insufficient time remains before the campaign deadline';
    END IF;
    IF (SELECT count(*) FROM enrollment
        WHERE tester_id = requested_tester AND state = 'active') >= 3 THEN
        RAISE EXCEPTION 'Tester already has three active campaigns';
    END IF;
    IF (SELECT count(*) FROM enrollment
        WHERE campaign_id = requested_campaign AND state = 'active') >= target.capacity THEN
        RAISE EXCEPTION 'No active testing slots remain';
    END IF;

    INSERT INTO enrollment (campaign_id, tester_id, joined_at, contracted_cents)
    VALUES (requested_campaign, requested_tester, enrollment_time, target.compensation_cents)
    RETURNING * INTO participation;
    RETURN participation;
END;
$$;
