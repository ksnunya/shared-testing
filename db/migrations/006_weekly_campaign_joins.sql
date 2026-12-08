CREATE INDEX enrollment_tester_joined ON enrollment (tester_id, joined_at);

CREATE OR REPLACE FUNCTION join_campaign(requested_tester uuid, requested_campaign uuid)
RETURNS enrollment
LANGUAGE plpgsql
AS $$
DECLARE
    target campaign%ROWTYPE;
    participation enrollment%ROWTYPE;
    enrollment_time timestamptz;
    week_start timestamptz;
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
    week_start := date_trunc('week', enrollment_time AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
    IF (SELECT count(*) FROM enrollment WHERE tester_id = requested_tester
        AND joined_at >= week_start AND joined_at < week_start + interval '168 hours') >= 3 THEN
        RAISE EXCEPTION 'Weekly campaign join limit reached';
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
