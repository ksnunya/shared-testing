CREATE TABLE crash_report (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    enrollment_id uuid NOT NULL REFERENCES enrollment(id),
    reason text NOT NULL CHECK (reason IN ('failed launch', 'unexpected close', 'frozen',
        'repeated crash', 'installation failure', 'inaccessible feature', 'other')),
    explanation text,
    reproduction_steps text NOT NULL,
    evidence_description text NOT NULL,
    device_os text NOT NULL,
    build_version text NOT NULL,
    blocks_completion boolean NOT NULL,
    state text NOT NULL DEFAULT 'submitted'
        CHECK (state IN ('submitted', 'under review', 'additional evidence requested', 'fix available',
            'testing credit approved', 'disputed')),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (reason <> 'other' OR length(trim(coalesce(explanation, ''))) > 0)
);

CREATE TABLE testing_review (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    enrollment_id uuid NOT NULL REFERENCES enrollment(id),
    survey_id uuid REFERENCES survey(id),
    crash_report_id uuid REFERENCES crash_report(id),
    reviewer_id uuid NOT NULL REFERENCES account(id),
    criteria jsonb NOT NULL,
    score numeric NOT NULL CHECK (score BETWEEN 1 AND 5),
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (enrollment_id, survey_id) REFERENCES survey_response(enrollment_id, survey_id),
    CHECK ((survey_id IS NULL) <> (crash_report_id IS NULL)),
    UNIQUE (enrollment_id, survey_id),
    UNIQUE (crash_report_id)
);
