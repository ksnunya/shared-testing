ALTER TABLE campaign ADD COLUMN synthetic_published boolean NOT NULL DEFAULT false;
ALTER TABLE campaign DROP CONSTRAINT campaign_check;
ALTER TABLE campaign ADD CONSTRAINT campaign_publication_source
    CHECK (state <> 'published' OR synthetic_published OR test_funding_reference IS NOT NULL);

CREATE TABLE documentation_version (
    slug text NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    version integer NOT NULL CHECK (version > 0),
    title text NOT NULL CHECK (length(trim(title)) > 0),
    body text NOT NULL CHECK (length(trim(body)) > 0),
    audience text NOT NULL CHECK (audience IN ('all', 'tester', 'developer', 'administrator')),
    published_by uuid NOT NULL REFERENCES account(id),
    published_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (slug, version)
);
