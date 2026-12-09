const records = `FROM survey_response r
  JOIN enrollment e ON e.id = r.enrollment_id
  JOIN campaign c ON c.id = e.campaign_id
  JOIN application a ON a.id = c.application_id
  JOIN survey s ON s.id = r.survey_id AND s.campaign_id = c.id
  JOIN account t ON t.id = e.tester_id
  WHERE r.submitted_at IS NOT NULL AND
    (($1 = 'tester' AND e.tester_id = $2) OR
     ($1 = 'developer' AND a.developer_id = $2) OR $1 = 'administrator')`;

const summary = `r.enrollment_id, s.id AS survey_version, s.template_revision, s.title,
  c.id AS campaign_id, c.title AS campaign, c.build_version, a.id AS application_id, a.name AS application,
  t.id AS tester_id, t.tester_display_id, a.developer_id, r.submitted_at,
  CASE WHEN $1 = 'administrator' THEN r.screening_flags END AS screening_flags`;

export async function listSurveyRecords(database, account, filters) {
  return (await database.query(`SELECT ${summary} ${records}
    AND ($3 = '' OR strpos(lower(concat_ws(' ', s.title, c.title, a.name, t.tester_display_id,
      r.answers::text)), lower($3)) > 0)
    AND ($4::uuid IS NULL OR c.id = $4)
    AND (NOT $5::boolean OR ($1 = 'administrator' AND cardinality(r.screening_flags) > 0))
    ORDER BY r.submitted_at DESC, r.enrollment_id, s.id LIMIT 51 OFFSET $6`,
  [account.role, account.id, filters.search, filters.campaignId, filters.flagged, filters.offset])).rows;
}

export async function surveyRecord(database, account, enrollmentId, surveyId) {
  const result = await database.query(`SELECT ${summary}, s.questions, r.answers, r.supporting_answers,
    coalesce((SELECT jsonb_agg(jsonb_build_object('id', m.id, 'question_index', m.question_index,
      'content_type', m.content_type) ORDER BY m.created_at, m.id) FROM survey_evidence m
      WHERE m.enrollment_id = r.enrollment_id AND m.survey_id = s.id), '[]') AS evidence,
    coalesce((SELECT jsonb_agg(jsonb_build_object('question_index', x.question_index, 'answer', x.answer,
      'reason', x.reason, 'created_at', x.created_at) ORDER BY x.id) FROM survey_correction x
      WHERE x.enrollment_id = r.enrollment_id AND x.survey_id = s.id), '[]') AS corrections,
    (SELECT jsonb_build_object('score', review.score, 'criteria', review.criteria, 'created_at', review.created_at,
      'revisions', coalesce((SELECT jsonb_agg(jsonb_build_object('score', revision.score, 'criteria',
      revision.criteria, 'reason', revision.reason, 'created_at', revision.created_at) ORDER BY revision.id)
      FROM testing_review_revision revision WHERE revision.review_id = review.id), '[]'))
      FROM testing_review review WHERE review.enrollment_id = r.enrollment_id AND review.survey_id = s.id) AS review,
    (SELECT jsonb_build_object('clarity', d.clarity, 'communication', d.communication,
      'professionalism', d.professionalism, 'management', d.management)
      FROM developer_rating d WHERE d.enrollment_id = r.enrollment_id AND d.survey_id = s.id
        AND $1 IN ('tester', 'administrator')) AS developer_rating
    ${records} AND r.enrollment_id = $3 AND s.id = $4`, [account.role, account.id, enrollmentId, surveyId]);
  return result.rows[0];
}
