ALTER TABLE campaign ADD COLUMN google_play_closed_test boolean NOT NULL DEFAULT false;
ALTER TABLE campaign ADD CONSTRAINT closed_test_platform CHECK (
    NOT google_play_closed_test OR lower(btrim(platform)) = 'google play'
);
ALTER TABLE survey ADD COLUMN template_revision integer;
ALTER TABLE survey_response
    ADD COLUMN supporting_answers jsonb NOT NULL DEFAULT '{}',
    ADD COLUMN draft_developer_rating jsonb,
    ADD COLUMN screening_flags text[] NOT NULL DEFAULT '{}';

CREATE INDEX survey_response_submitted ON survey_response (submitted_at DESC, enrollment_id, survey_id)
    WHERE submitted_at IS NOT NULL;

CREATE TABLE survey_correction (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    enrollment_id uuid NOT NULL,
    survey_id uuid NOT NULL,
    actor_id uuid NOT NULL REFERENCES account(id),
    question_index integer NOT NULL CHECK (question_index >= 0),
    answer jsonb NOT NULL,
    reason text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (enrollment_id, survey_id) REFERENCES survey_response (enrollment_id, survey_id)
);
CREATE INDEX survey_correction_response ON survey_correction (enrollment_id, survey_id, id);

CREATE TABLE survey_request_limit (
    tester_id uuid NOT NULL REFERENCES account(id),
    action text NOT NULL,
    window_started_at timestamptz NOT NULL,
    attempts integer NOT NULL,
    PRIMARY KEY (tester_id, action)
);
