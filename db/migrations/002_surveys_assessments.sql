CREATE TABLE survey (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id uuid NOT NULL REFERENCES campaign(id),
    title text NOT NULL CHECK (length(trim(title)) > 0),
    position integer NOT NULL CHECK (position > 0),
    questions jsonb NOT NULL CHECK (jsonb_typeof(questions) = 'array'),
    UNIQUE (campaign_id, position)
);

CREATE TABLE survey_response (
    enrollment_id uuid NOT NULL REFERENCES enrollment(id),
    survey_id uuid NOT NULL REFERENCES survey(id),
    answers jsonb NOT NULL,
    submitted_at timestamptz,
    PRIMARY KEY (enrollment_id, survey_id)
);

CREATE TABLE developer_rating (
    enrollment_id uuid PRIMARY KEY REFERENCES enrollment(id),
    survey_id uuid NOT NULL REFERENCES survey(id),
    clarity smallint NOT NULL CHECK (clarity BETWEEN 1 AND 5),
    communication smallint NOT NULL CHECK (communication BETWEEN 1 AND 5),
    professionalism smallint NOT NULL CHECK (professionalism BETWEEN 1 AND 5),
    management smallint NOT NULL CHECK (management BETWEEN 1 AND 5),
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (enrollment_id, survey_id) REFERENCES survey_response(enrollment_id, survey_id)
);

CREATE TABLE assessment_criteria (
    category text PRIMARY KEY CHECK (category IN ('functionality', 'usability', 'reliability',
        'performance', 'compatibility', 'accessibility', 'correctness', 'user experience')),
    threshold numeric CHECK (threshold BETWEEN 1 AND 5)
);
INSERT INTO assessment_criteria (category) VALUES ('functionality'), ('usability'),
    ('reliability'), ('performance'), ('compatibility'), ('accessibility'), ('correctness'),
    ('user experience');

CREATE TABLE application_assessment (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id uuid NOT NULL REFERENCES application(id),
    assessor_id uuid NOT NULL REFERENCES account(id),
    kind text NOT NULL CHECK (kind IN ('developer_self', 'independent')),
    build_version text NOT NULL CHECK (length(trim(build_version)) > 0),
    scores jsonb NOT NULL CHECK (jsonb_typeof(scores) = 'object'),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE assessment_evidence (
    assessment_id uuid NOT NULL REFERENCES application_assessment(id),
    category text NOT NULL REFERENCES assessment_criteria(category),
    observed_result text NOT NULL CHECK (length(trim(observed_result)) > 0),
    reproduction_steps text NOT NULL CHECK (length(trim(reproduction_steps)) > 0),
    PRIMARY KEY (assessment_id, category)
);

CREATE TABLE audit_event (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_id uuid NOT NULL REFERENCES account(id),
    action text NOT NULL,
    subject_id text NOT NULL,
    details jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now()
);
