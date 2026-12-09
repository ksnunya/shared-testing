CREATE TABLE application_error (
    id text PRIMARY KEY,
    kind text NOT NULL,
    page text NOT NULL,
    workflow text NOT NULL,
    actor_role text NOT NULL,
    browser text NOT NULL,
    operating_system text NOT NULL,
    version text NOT NULL,
    detail text NOT NULL,
    severity text NOT NULL CHECK (severity IN ('warning', 'error', 'critical')),
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'investigating', 'resolved')),
    first_seen timestamptz NOT NULL DEFAULT now(),
    last_seen timestamptz NOT NULL DEFAULT now(),
    occurrences integer NOT NULL DEFAULT 1
);
CREATE INDEX application_error_recent ON application_error (last_seen DESC);
