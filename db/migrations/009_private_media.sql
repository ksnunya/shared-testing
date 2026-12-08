CREATE TABLE survey_evidence (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    enrollment_id uuid NOT NULL REFERENCES enrollment(id),
    survey_id uuid NOT NULL REFERENCES survey(id),
    question_index integer NOT NULL CHECK (question_index >= 0),
    object_key text NOT NULL UNIQUE,
    content_type text NOT NULL,
    size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 10000000),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX survey_evidence_question ON survey_evidence (enrollment_id, survey_id, question_index);
