CREATE TABLE testing_review_revision (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    review_id bigint NOT NULL REFERENCES testing_review(id),
    administrator_id uuid NOT NULL REFERENCES account(id),
    reason text NOT NULL CHECK (length(trim(reason)) > 0),
    criteria jsonb,
    score numeric CHECK (score BETWEEN 1 AND 5),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((score IS NULL) = (criteria IS NULL))
);
CREATE INDEX testing_review_revision_history ON testing_review_revision (review_id, id DESC);

CREATE VIEW finalized_enrollment_rating AS
SELECT e.id AS enrollment_id, e.tester_id, avg(effective.score) AS score
FROM enrollment e
JOIN testing_review r ON r.enrollment_id = e.id
LEFT JOIN LATERAL (
    SELECT revision.id, revision.score FROM testing_review_revision revision
    WHERE revision.review_id = r.id ORDER BY revision.id DESC LIMIT 1
) revision ON true
CROSS JOIN LATERAL (
    SELECT CASE WHEN revision.id IS NULL THEN r.score ELSE revision.score END AS score
) effective
WHERE e.state = 'complete'
AND NOT EXISTS (
    SELECT 1 FROM survey_response response
    WHERE response.enrollment_id = e.id AND response.submitted_at IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM testing_review review
        WHERE review.enrollment_id = e.id AND review.survey_id = response.survey_id)
)
AND NOT EXISTS (
    SELECT 1 FROM crash_report crash WHERE crash.enrollment_id = e.id AND crash.state = 'testing credit approved'
    AND NOT EXISTS (SELECT 1 FROM testing_review review WHERE review.crash_report_id = crash.id)
)
GROUP BY e.id, e.tester_id HAVING count(effective.score) > 0;
