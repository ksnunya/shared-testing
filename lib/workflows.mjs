import { randomUUID } from 'node:crypto';
import { transaction } from '../db/database.mjs';
import { deleteObject, signedObjectUrl, storeObject } from './object-storage.mjs';
import { validateUpload } from './upload-policy.mjs';
import { reconciliationOpen, validateTimeZone, weeklySchedule } from './official-week.mjs';
import { assessmentSummary, categories, developerCriteria, validateScorecard } from './assessment.mjs';
import { campaignFunding, canSubmitSurvey, HOUR, paymentTimeline, scoreReview, submissionUnlock } from './policy.mjs';
import { googleQuestions } from '../survey-template.mjs';
import { surveyTextFlags, validateText } from './text-quality.mjs';
import { listSurveyRecords, surveyRecord } from './survey-records.mjs';
import { paymentExceptionTimeline, paymentNote, scanPaymentExceptions } from './payment-exceptions.mjs';

const types = new Set(['yes/no', 'rating', 'single choice', 'multiple choice', 'text']);
const evidenceModes = new Set(['optional', 'required', 'not requested']);
const crashReasons = new Set(['failed launch', 'unexpected close', 'frozen', 'repeated crash',
  'installation failure', 'inaccessible feature', 'other']);
const caseCategories = {
  support: ['app access', 'technical issue', 'campaign clarification', 'account', 'payment information',
    'inappropriate content', 'other'],
  dispute: ['approved payment not received', 'unfair rejection', 'unfair removal', 'incorrect compensation',
    'unfair rating', 'developer misconduct', 'changed requirements', 'other'],
};

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function required(value, label, max = 4000) {
  return validateText(value, label, max);
}

function uuid(value) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) {
    fail(400, 'Invalid identifier');
  }
  return value;
}

function role(account, ...roles) {
  if (!roles.includes(account.role)) fail(403, 'This role cannot access the requested workspace');
}

async function one(database, query, values) {
  const result = await database.query(query, values);
  if (!result.rowCount) fail(404, 'Record unavailable');
  return result.rows[0];
}

function positiveInteger(value, label) {
  if (!Number.isInteger(value) || value < 1 || value > 2147483647) fail(400, `Invalid ${label}`);
  return value;
}

async function scopedEnrollment(database, account, id, lock = false) {
  return one(database, `SELECT e.*, a.developer_id FROM enrollment e
    JOIN campaign c ON c.id = e.campaign_id JOIN application a ON a.id = c.application_id
    WHERE e.id = $1 AND (e.tester_id = $2 OR a.developer_id = $2 OR $3::boolean)
    ${lock ? 'FOR UPDATE OF e' : ''}`, [uuid(id), account.id, account.role === 'administrator']);
}

async function participationAction(database, account, input) {
  return transaction(database, async client => {
    const enrollment = await scopedEnrollment(client, account, input.enrollmentId, true);
    if (enrollment.state !== 'active') fail(409, 'Enrollment is closed');
    const withdrawing = account.role === 'tester';
    const reason = required(input.reason, 'reason', 150);
    const details = reason.toLowerCase() === 'other'
      ? required(input.details, 'explanation') : reason;
    const afterGrace = new Date() >= submissionUnlock(enrollment.joined_at);
    if (!withdrawing && afterGrace) {
      const pending = await one(client, `INSERT INTO support_case (opened_by, enrollment_id, kind, category, details)
        VALUES ($1, $2, 'removal', $3, $4) RETURNING id`, [account.id, enrollment.id, reason, details]);
      await client.query(`INSERT INTO audit_event (actor_id, action, subject_id, details)
        VALUES ($1, 'removal-requested', $2, $3)`, [account.id, enrollment.id, { caseId: pending.id }]);
      return { caseId: pending.id };
    }
    const state = withdrawing ? 'withdrawn' : 'removed';
    await client.query('UPDATE enrollment SET state = $2 WHERE id = $1', [enrollment.id, state]);
    await client.query(`INSERT INTO audit_event (actor_id, action, subject_id, details)
      VALUES ($1, $2, $3, $4)`, [account.id, state, enrollment.id, { reason, details, afterGrace }]);
    await client.query(`INSERT INTO notification (recipient_id, subject, enrollment_id) VALUES ($1, $2, $3)`,
      [withdrawing ? enrollment.developer_id : enrollment.tester_id, `Campaign enrollment ${state}`, enrollment.id]);
    return { state };
  });
}

export function surveyQuestions(questions, googlePlayClosedTest) {
  if (!Array.isArray(questions) || questions.length < 5 || questions.length > 7) {
    fail(400, 'Keep the five starter questions and add up to two application questions.');
  }
  const editable = questions.map(question => {
    if (!question || question.locked || question.id || !types.has(question.type) || !evidenceModes.has(question.evidence) ||
        !categories.includes(question.category) || typeof question.required !== 'boolean') {
      fail(400, 'Invalid question settings');
    }
    const prompt = required(question.prompt, 'Question prompt', 500);
    let choices = [];
    if (question.type.endsWith('choice')) {
      if (!Array.isArray(question.choices) || question.choices.length < 2 || question.choices.length > 20) {
        fail(400, 'Choice questions require 2–20 choices');
      }
      choices = question.choices.map(choice => required(choice, 'choice', 150));
      if (new Set(choices).size !== choices.length) fail(400, 'Choices must be distinct');
    }
    return { prompt, type: question.type, evidence: question.evidence, category: question.category,
      required: question.required, choices };
  });
  return googlePlayClosedTest ? [...editable, ...googleQuestions] : editable;
}

function missingAnswer(answer) {
  return answer == null || answer === '' || (Array.isArray(answer) && !answer.length);
}

function validateAnswer(question, answer, label, submission) {
    if (missingAnswer(answer)) return;
    const valid = {
      'yes/no': () => typeof answer === 'boolean',
      rating: () => Number.isInteger(answer) && answer >= 1 && answer <= 5,
      'single choice': () => question.choices.includes(answer),
      'multiple choice': () => Array.isArray(answer) &&
        new Set(answer).size === answer.length && answer.every(choice => question.choices.includes(choice)),
      text: () => typeof answer === 'string' && answer.length <= 4000,
    };
    if (!valid[question.type]()) fail(400, `${label} needs a valid ${question.type} answer (text limit: 4000 characters).`);
    if (submission && question.type === 'text') required(answer, label);
}

export function validateAnswers(questions, answers, evidence, supporting, submission) {
  const inaccessible = supporting.inaccessible ?? {};
  if (!inaccessible || typeof inaccessible !== 'object' || Array.isArray(inaccessible) ||
      Object.entries(inaccessible).some(([index, reason]) => !/^\d+$/.test(index) ||
        String(Number(index)) !== index || !questions[index] || questions[index].locked ||
        typeof reason !== 'string' || reason.length > 1000)) {
    fail(400, 'Invalid inaccessible question explanations.');
  }
  if (supporting.interruption != null && (typeof supporting.interruption !== 'string' ||
      supporting.interruption.length > 1000)) fail(400, 'Keep the interruption explanation within 1000 characters.');
  if (submission && supporting.interruption) required(supporting.interruption, 'Interrupted opt-in explanation', 1000);
  questions.forEach((question, index) => {
    const answer = answers[index];
    const label = `Question ${index + 1}`;
    validateAnswer(question, answer, label, submission);
    if (!submission) return;
    if (Object.hasOwn(inaccessible, index)) {
      if (!missingAnswer(answer)) fail(400, `${label} has both an answer and an inaccessible explanation. Choose one.`);
      required(inaccessible[index], `${label} inaccessible explanation`, 1000);
      if (!evidence.has(index)) fail(400, `Attach evidence of the problem for question ${index + 1}.`);
      return;
    }
    if (question.required && missingAnswer(answer)) fail(400, `Answer question ${index + 1}.`);
    if (question.evidence === 'required' && !evidence.get(index)?.has('image')) {
      fail(400, `Attach screenshot evidence for question ${index + 1}.`);
    }
    if (question.id === 'google-continuity' && answer === false) {
      required(supporting.interruption, 'Interrupted opt-in explanation', 1000);
    }
  });
}

async function limitSurveyRequest(database, testerId, action, maximum) {
  const result = await one(database, `INSERT INTO survey_request_limit AS limits
    (tester_id, action, window_started_at, attempts) VALUES ($1, $2, now(), 1)
    ON CONFLICT (tester_id, action) DO UPDATE SET
      attempts = CASE WHEN limits.window_started_at <= now() - interval '1 minute' THEN 1
        ELSE least(limits.attempts + 1, $3 + 1) END,
      window_started_at = CASE WHEN limits.window_started_at <= now() - interval '1 minute' THEN now()
        ELSE limits.window_started_at END
    RETURNING attempts`, [testerId, action, maximum]);
  if (result.attempts > maximum) fail(429, 'Too many survey requests. Wait one minute and try again.');
}

async function saveResponse(database, account, input) {
  const submission = input.submit === true;
  await limitSurveyRequest(database, account.id, submission ? 'submit' : 'draft', submission ? 12 : 90);
  if (submission && input.contactWebsite) fail(400, 'Submission verification failed. Reopen the survey and try again.');
  return transaction(database, async client => {
    const enrollment = await one(client, `SELECT e.*, c.deadline FROM enrollment e
      JOIN campaign c ON c.id = e.campaign_id WHERE e.id = $1 AND e.tester_id = $2
      FOR UPDATE OF e`, [uuid(input.enrollmentId), account.id]);
    const survey = await one(client, `SELECT *, position = (SELECT max(position) FROM survey
      WHERE campaign_id = $2) AS final FROM survey WHERE id = $1 AND campaign_id = $2`,
    [uuid(input.surveyId), enrollment.campaign_id]);
    const existing = await client.query(`SELECT 1 FROM survey_response WHERE enrollment_id = $1
      AND survey_id = $2 AND submitted_at IS NOT NULL`, [enrollment.id, survey.id]);
    if (existing.rowCount) fail(409, 'The submitted response is locked');
    if (enrollment.state !== 'active') fail(409, 'Enrollment is closed');
    if (!Array.isArray(input.answers) || input.answers.length > survey.questions.length) fail(400, 'Invalid answers');
    const supporting = { interruption: input.interruption, inaccessible: input.inaccessible };
    const evidence = new Map();
    let rating;
    if (submission) {
      if (!canSubmitSurvey(enrollment.joined_at, enrollment.deadline, new Date())) fail(409, 'Survey is locked');
      const attachments = await client.query(`SELECT question_index, content_type FROM survey_evidence
        WHERE enrollment_id = $1 AND survey_id = $2`, [enrollment.id, survey.id]);
      for (const attachment of attachments.rows) {
        const modes = evidence.get(attachment.question_index) ?? new Set();
        modes.add(attachment.content_type.split('/')[0]);
        evidence.set(attachment.question_index, modes);
      }
    }
    validateAnswers(survey.questions, input.answers, evidence, supporting, submission);
    if (submission) {
      if (survey.final) {
        rating = validateScorecard(input.developerRating, Object.keys(developerCriteria));
        const missing = await client.query(`SELECT 1 FROM survey s WHERE s.campaign_id = $1
          AND s.id <> $2 AND NOT EXISTS (SELECT 1 FROM survey_response r
          WHERE r.survey_id = s.id AND r.enrollment_id = $3 AND r.submitted_at IS NOT NULL) LIMIT 1`,
        [enrollment.campaign_id, survey.id, enrollment.id]);
        if (missing.rowCount) fail(409, 'Submit the earlier surveys first');
      } else if (input.developerRating != null) {
        fail(400, 'Developer ratings belong on the final survey');
      }
    }
    const draftRating = {};
    if (!submission && survey.final && input.developerRating != null) {
      for (const key of Object.keys(developerCriteria)) {
        const score = input.developerRating[key];
        if (score == null) continue;
        if (!Number.isInteger(score) || score < 1 || score > 5) fail(400, 'Choose developer ratings from 1 to 5.');
        draftRating[key] = score;
      }
    }
    const textFlags = submission ? surveyTextFlags([
      ...input.answers.filter(answer => typeof answer === 'string'),
      ...Object.values(supporting.inaccessible ?? {}),
      ...(supporting.interruption ? [supporting.interruption] : []),
    ]) : [];
    const flags = submission && Object.keys(supporting.inaccessible ?? {}).length
      ? [...textFlags, 'Documented inaccessible answers require review'] : textFlags;
    const result = await client.query(`INSERT INTO survey_response
      (enrollment_id, survey_id, answers, submitted_at, supporting_answers, draft_developer_rating, screening_flags)
      VALUES ($1, $2, $3, CASE WHEN $4 THEN now() END, $5, $6, $7)
      ON CONFLICT (enrollment_id, survey_id) DO UPDATE SET answers = excluded.answers,
      submitted_at = excluded.submitted_at, supporting_answers = excluded.supporting_answers,
      draft_developer_rating = excluded.draft_developer_rating, screening_flags = excluded.screening_flags
      WHERE survey_response.submitted_at IS NULL RETURNING submitted_at`,
    [enrollment.id, survey.id, JSON.stringify(input.answers), submission, supporting, submission ? null : draftRating, flags]);
    if (!result.rowCount) fail(409, 'The submitted response is locked');
    if (rating) {
      await client.query(`INSERT INTO developer_rating (enrollment_id, survey_id, clarity, communication,
        professionalism, management) VALUES ($1, $2, $3, $4, $5, $6)`,
      [enrollment.id, survey.id, rating.clarity, rating.communication, rating.professionalism, rating.management]);
      await client.query("UPDATE enrollment SET state = 'complete', completed_at = now() WHERE id = $1", [enrollment.id]);
    }
    return { submittedAt: result.rows[0].submitted_at, completed: Boolean(rating) };
  });
}

export async function uploadMedia(database, account, input, contentType, file) {
  if (!['icon', 'survey'].includes(input.kind)) fail(400, 'Invalid media purpose');
  const icon = input.kind === 'icon';
  role(account, icon ? 'developer' : 'tester');
  validateUpload(input.kind, contentType, file);
  if (!icon) await limitSurveyRequest(database, account.id, 'evidence', 30);
  const key = `synthetic/${input.kind}/${randomUUID()}`;
  let uploaded = false;
  let previousIcon;
  let result;
  try {
    result = await transaction(database, async client => {
      if (icon) {
        const app = await one(client, `SELECT id, icon_object_key FROM application
          WHERE id = $1 AND developer_id = $2 FOR UPDATE`, [uuid(input.applicationId), account.id]);
        previousIcon = app.icon_object_key;
        await storeObject(key, file, contentType);
        uploaded = true;
        await client.query('UPDATE application SET icon_object_key = $2 WHERE id = $1', [app.id, key]);
        return { applicationId: app.id };
      }
      const e = await scopedEnrollment(client, account, input.enrollmentId, true);
      if (e.state !== 'active') fail(409, 'Enrollment is closed');
      const survey = await one(client, 'SELECT id, questions FROM survey WHERE id = $1 AND campaign_id = $2',
        [uuid(input.surveyId), e.campaign_id]);
      const index = Number(input.questionIndex);
      if (!/^\d+$/.test(input.questionIndex || '') || !survey.questions[index] ||
          (survey.questions[index].evidence === 'not requested' && input.inaccessible !== 'true')) {
        fail(400, 'Evidence is unavailable for this question');
      }
      const submitted = await client.query(`SELECT 1 FROM survey_response WHERE enrollment_id = $1
        AND survey_id = $2 AND submitted_at IS NOT NULL`, [e.id, survey.id]);
      if (submitted.rowCount) fail(409, 'Survey is already submitted');
      await storeObject(key, file, contentType);
      uploaded = true;
      return one(client, `INSERT INTO survey_evidence
        (enrollment_id, survey_id, question_index, object_key, content_type, size_bytes)
        VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, question_index`,
      [e.id, survey.id, index, key, contentType, file.length]);
    });
  } catch (error) {
    if (uploaded) await deleteObject(key).catch(() => {});
    throw error;
  }
  if (previousIcon) await deleteObject(previousIcon).catch(() => {});
  return result;
}

async function assess(database, account, input) {
  const applicationId = uuid(input.applicationId);
  const buildVersion = required(input.buildVersion, 'build version', 100);
  const scores = validateScorecard(input.scores, categories);
  const independent = account.role === 'administrator';
  if (!input.evidence || typeof input.evidence !== 'object') fail(400, 'Provide evidence for each category');
  return transaction(database, async client => {
    await one(client, `SELECT id FROM application WHERE id = $1 AND ($2::boolean OR developer_id = $3)`,
      [applicationId, independent, account.id]);
    const assessment = await one(client, `INSERT INTO application_assessment
      (application_id, assessor_id, kind, build_version, scores)
      VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [applicationId, account.id, independent ? 'independent' : 'developer_self', buildVersion, scores]);
    for (const category of categories) {
      const evidence = input.evidence[category];
      await client.query(`INSERT INTO assessment_evidence
        (assessment_id, category, observed_result, reproduction_steps) VALUES ($1, $2, $3, $4)`,
      [assessment.id, category, required(evidence?.observedResult, 'observed result'),
        required(evidence?.reproductionSteps, 'reproduction steps')]);
    }
    const thresholds = await client.query('SELECT category, threshold::float8 FROM assessment_criteria');
    await client.query(`INSERT INTO audit_event (actor_id, action, subject_id) VALUES ($1, $2, $3)`,
      [account.id, independent ? 'independent-assessment-recorded' : 'self-assessment-recorded', assessment.id]);
    return { id: assessment.id, ...assessmentSummary(scores,
      Object.fromEntries(thresholds.rows.map(row => [row.category, row.threshold]))) };
  });
}

export async function dispatch(database, account, path, method, input) {
  switch (`${method} ${path}`) {
    case 'GET /api/account':
      return { role: account.role, email: account.email, testerId: account.tester_display_id,
        timeZone: account.time_zone, officialWeek: weeklySchedule(new Date()) };
    case 'POST /api/account/time-zone': {
      const timeZone = validateTimeZone(input.timeZone);
      await database.query('UPDATE account SET time_zone = $2 WHERE id = $1', [account.id, timeZone]);
      return { timeZone };
    }
    case 'GET /api/profile': {
      role(account, 'tester', 'developer');
      const profile = await database.query(`SELECT visible, display_name, headline, bio, skills, platforms,
        accent_color, public_slug FROM professional_profile WHERE account_id = $1`, [account.id]);
      return profile.rows[0] || { visible: false };
    }
    case 'POST /api/profile': {
      role(account, 'tester', 'developer');
      const fields = ['displayName', 'headline', 'bio', 'skills', 'platforms'];
      const values = fields.map(key => {
        if (input[key] === undefined || input[key] === '') return '';
        return required(input[key], key, key === 'bio' ? 2000 : 300);
      });
      const color = input.accentColor || '#194a79';
      if (typeof color !== 'string' || !/^#[a-f\d]{6}$/i.test(color) ||
          typeof input.visible !== 'boolean') fail(400, 'Invalid visibility or accent color');
      const result = await one(database, `INSERT INTO professional_profile
        (account_id, visible, display_name, headline, bio, skills, platforms, accent_color)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (account_id) DO UPDATE SET visible = excluded.visible, display_name = excluded.display_name,
        headline = excluded.headline, bio = excluded.bio, skills = excluded.skills, platforms = excluded.platforms,
        accent_color = excluded.accent_color RETURNING visible, public_slug`,
      [account.id, input.visible, ...values, color]);
      return { visible: result.visible, url: account.role === 'tester'
        ? `/tester/${account.tester_display_id}` : `/developer/${result.public_slug}` };
    }
    case 'GET /api/assessment-categories':
      role(account, 'developer', 'administrator');
      return categories;
    case 'GET /api/applications': {
      role(account, 'developer', 'administrator');
      const result = await database.query(`SELECT id, name FROM application
        WHERE $1::boolean OR developer_id = $2 ORDER BY name`, [account.role === 'administrator', account.id]);
      return result.rows;
    }
    case 'POST /api/applications':
      role(account, 'developer');
      return one(database, 'INSERT INTO application (developer_id, name) VALUES ($1, $2) RETURNING id, name',
        [account.id, required(input.name, 'application name', 150)]);
    case 'GET /api/campaigns': {
      role(account, 'tester', 'developer', 'administrator');
      const result = await database.query(`SELECT c.id, c.title, c.platform, c.deadline, c.capacity,
        c.compensation_cents, c.state, c.google_play_closed_test, a.name AS application
        FROM campaign c JOIN application a ON a.id = c.application_id
        WHERE ($1 = 'tester' AND c.state = 'published') OR ($1 = 'developer' AND a.developer_id = $2)
          OR $1 = 'administrator' ORDER BY c.deadline, c.id`, [account.role, account.id]);
      return result.rows;
    }
    case 'POST /api/campaigns': {
      role(account, 'developer');
      const capacity = positiveInteger(input.capacity, 'tester capacity');
      const compensation = positiveInteger(input.compensationCents, 'compensation');
      const deadline = new Date(required(input.deadline, 'deadline', 40));
      const platform = required(input.platform, 'platform', 100);
      const closedTest = input.googlePlayClosedTest === true;
      if (closedTest && platform.toLowerCase() !== 'google play') fail(400, 'Select Google Play for closed testing.');
      if (!Number.isFinite(deadline.getTime()) || deadline <= new Date()) fail(400, 'Invalid deadline');
      const campaign = await one(database, `INSERT INTO campaign (application_id, title, platform,
        build_version, app_access, device_requirements, testing_instructions, estimated_minutes,
        capacity, compensation_cents, deadline, google_play_closed_test)
        SELECT id, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13
        FROM application WHERE id = $1 AND developer_id = $2 RETURNING id, state`,
      [uuid(input.applicationId), account.id, required(input.title, 'title', 150),
        platform, required(input.buildVersion, 'build version', 100),
        required(input.appAccess, 'application access'), required(input.deviceRequirements, 'device requirements'),
        required(input.instructions, 'testing instructions'), positiveInteger(input.minutes, 'estimated duration'),
        capacity, compensation, deadline, closedTest]);
      return { ...campaign, ...campaignFunding(capacity, compensation), fundingAuthorized: false };
    }
    case 'GET /api/surveys':
      role(account, 'developer');
      return (await database.query(`SELECT s.* FROM survey s JOIN campaign c ON c.id = s.campaign_id
        JOIN application a ON a.id = c.application_id
        WHERE c.id = $1 AND a.developer_id = $2 AND c.state = 'draft'
        ORDER BY s.position`, [uuid(input.campaignId), account.id])).rows;
    case 'POST /api/surveys': {
      role(account, 'developer');
      return transaction(database, async client => {
        const campaign = await one(client, `SELECT c.id, c.google_play_closed_test FROM campaign c JOIN application a
          ON a.id = c.application_id WHERE c.id = $1 AND a.developer_id = $2 AND c.state = 'draft'
          FOR UPDATE OF c`, [uuid(input.campaignId), account.id]);
        const title = required(input.title, 'Survey title', 150);
        const questions = JSON.stringify(surveyQuestions(input.questions, campaign.google_play_closed_test));
        if (input.surveyId) {
          return one(client, `UPDATE survey SET title = $2, questions = $3, template_revision = 1
            WHERE campaign_id = $1 AND id = $4
            AND NOT EXISTS (SELECT 1 FROM survey_response r WHERE r.survey_id = survey.id)
            RETURNING id, position`, [campaign.id, title, questions, uuid(input.surveyId)]);
        }
        return one(client, `INSERT INTO survey (campaign_id, title, position, questions, template_revision)
          VALUES ($1, $2, (SELECT coalesce(max(position), 0) + 1 FROM survey WHERE campaign_id = $1), $3, 1)
          RETURNING id, position`,
        [campaign.id, title, questions]);
      });
    }
    case 'POST /api/campaigns/publish-synthetic': {
      role(account, 'developer');
      return transaction(database, async client => {
        const campaign = await one(client, `SELECT c.id, c.state, c.deadline FROM campaign c
          JOIN application a ON a.id = c.application_id
          WHERE c.id = $1 AND a.developer_id = $2 FOR UPDATE OF c`, [uuid(input.campaignId), account.id]);
        if (campaign.state !== 'draft') fail(409, 'Only a campaign draft can be published');
        if (campaign.deadline.getTime() < Date.now() + 14 * 24 * HOUR) {
          fail(400, 'Published campaigns must run for at least 14 days');
        }
        const surveys = await client.query('SELECT template_revision FROM survey WHERE campaign_id = $1', [campaign.id]);
        if (!surveys.rowCount) fail(400, 'Save at least one survey before publishing');
        if (surveys.rows.some(survey => survey.template_revision !== 1)) {
          fail(400, 'Update legacy survey drafts in the Survey Builder before publishing.');
        }
        await client.query(`UPDATE campaign SET state = 'published', synthetic_published = true WHERE id = $1`,
          [campaign.id]);
        await client.query(`INSERT INTO audit_event (actor_id, action, subject_id)
          VALUES ($1, 'synthetic-campaign-published', $2)`, [account.id, campaign.id]);
        return { id: campaign.id, state: 'published', synthetic: true, fundingAuthorized: false };
      });
    }
    case 'POST /api/join':
      role(account, 'tester');
      try {
        return await one(database, 'SELECT * FROM join_campaign($1, $2)', [account.id, uuid(input.campaignId)]);
      } catch (error) {
        if (error.code === 'P0001' && error.message === 'Official weekly campaign join limit reached') {
          fail(409, 'Weekly join limit reached. The next week starts Sunday at midnight Central Time.');
        }
        if (['P0001', '23505'].includes(error.code)) fail(409, 'Campaign cannot be joined');
        throw error;
      }
    case 'GET /api/assignments': {
      role(account, 'tester');
      const result = await database.query(`SELECT e.id, e.state, e.joined_at, c.title, c.deadline,
        c.app_access, c.testing_instructions, s.id AS survey_id, s.title AS survey_title, s.questions,
        (s.position = (SELECT max(position) FROM survey WHERE campaign_id = c.id)) AS final,
        r.answers, r.submitted_at, r.supporting_answers, r.draft_developer_rating,
        coalesce((SELECT jsonb_agg(jsonb_build_object('id', media.id, 'question_index', media.question_index,
          'content_type', media.content_type) ORDER BY media.created_at)
          FROM survey_evidence media WHERE media.enrollment_id = e.id AND media.survey_id = s.id), '[]') AS evidence
        FROM enrollment e JOIN campaign c ON c.id = e.campaign_id
        LEFT JOIN survey s ON s.campaign_id = c.id
        LEFT JOIN survey_response r ON r.enrollment_id = e.id AND r.survey_id = s.id
        WHERE e.tester_id = $1 ORDER BY e.joined_at DESC, s.position`, [account.id]);
      return result.rows.map(row => ({ ...row, developerCriteria: row.final ? developerCriteria : undefined }));
    }
    case 'POST /api/survey-response':
      role(account, 'tester');
      return saveResponse(database, account, input);
    case 'GET /api/survey-records': {
      role(account, 'tester', 'developer', 'administrator');
      const offset = Number(input.offset ?? 0);
      if (!Number.isSafeInteger(offset) || offset < 0 || offset > 2147483647) fail(400, 'Invalid page.');
      return listSurveyRecords(database, account, {
        search: typeof input.search === 'string' ? input.search.trim().slice(0, 150) : '',
        campaignId: input.campaignId ? uuid(input.campaignId) : null,
        flagged: input.flagged === 'true',
        offset,
      });
    }
    case 'GET /api/survey-record':
    case 'POST /api/survey-correction': {
      const correction = method === 'POST';
      role(account, ...(correction ? ['administrator'] : ['tester', 'developer', 'administrator']));
      const enrollmentId = uuid(input.enrollmentId);
      const surveyId = uuid(input.surveyId);
      return transaction(database, async client => {
        const record = await surveyRecord(client, account, enrollmentId, surveyId);
        if (!record) fail(404, 'Record unavailable');
        if (correction) {
          const index = input.questionIndex;
          const question = Number.isInteger(index) && record.questions[index];
          if (!question || question.locked || missingAnswer(input.answer)) fail(400, 'Choose an editable answer to correct.');
          validateAnswer(question, input.answer, 'Corrected answer', true);
          return one(client, `INSERT INTO survey_correction (enrollment_id, survey_id, actor_id,
            question_index, answer, reason) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
          [enrollmentId, surveyId, account.id, index, JSON.stringify(input.answer), required(input.reason, 'Correction reason')]);
        }
        await client.query(`INSERT INTO audit_event (actor_id, action, subject_id, details)
          VALUES ($1, 'survey-record-viewed', $2, $3)`, [account.id, surveyId, { enrollmentId }]);
        return record;
      });
    }
    case 'POST /api/media/download': {
      return transaction(database, async client => {
        const media = await one(client, `SELECT m.id, m.object_key FROM survey_evidence m
          JOIN enrollment e ON e.id = m.enrollment_id JOIN campaign c ON c.id = e.campaign_id
          JOIN application a ON a.id = c.application_id JOIN survey s ON s.id = m.survey_id AND s.campaign_id = c.id
          LEFT JOIN survey_response r ON r.enrollment_id = e.id AND r.survey_id = s.id
          WHERE m.id = $1 AND (($2 = 'tester' AND e.tester_id = $3) OR
            (r.submitted_at IS NOT NULL AND (($2 = 'developer' AND a.developer_id = $3) OR $2 = 'administrator')))`,
        [uuid(input.id), account.role, account.id]);
        const url = await signedObjectUrl(media.object_key);
        await client.query("INSERT INTO audit_event (actor_id, action, subject_id) VALUES ($1, 'survey-evidence-viewed', $2)",
          [account.id, media.id]);
        return { url };
      });
    }
    case 'GET /api/bookmarks': {
      role(account, 'tester');
      return (await database.query(`SELECT c.id, c.title FROM bookmark b JOIN campaign c ON c.id = b.campaign_id
        WHERE b.tester_id = $1 AND c.state = 'published' ORDER BY c.title`, [account.id])).rows;
    }
    case 'POST /api/bookmarks': {
      role(account, 'tester');
      const campaignId = uuid(input.campaignId);
      if (input.saved === false) {
        await database.query('DELETE FROM bookmark WHERE tester_id = $1 AND campaign_id = $2', [account.id, campaignId]);
      } else {
        await database.query(`INSERT INTO bookmark (tester_id, campaign_id)
          SELECT $1, id FROM campaign WHERE id = $2 AND state = 'published' ON CONFLICT DO NOTHING`,
        [account.id, campaignId]);
      }
      return { saved: input.saved !== false };
    }
    case 'POST /api/participation':
      role(account, 'tester', 'developer');
      return participationAction(database, account, input);
    case 'POST /api/crash-report': {
      role(account, 'tester');
      return transaction(database, async client => {
        const e = await scopedEnrollment(client, account, input.enrollmentId, true);
        if (e.state !== 'active') fail(409, 'An active enrollment is required');
        if (!crashReasons.has(input.reason) || typeof input.blocksCompletion !== 'boolean') {
          fail(400, 'Select one crash reason and indicate whether testing is blocked');
        }
        const report = await one(client, `INSERT INTO crash_report (enrollment_id, reason, explanation,
          reproduction_steps, evidence_description, device_os, build_version, blocks_completion)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id, state, created_at`,
        [e.id, input.reason, input.reason === 'other' ? required(input.explanation, 'explanation') : null,
          required(input.steps, 'reproduction steps'), required(input.evidence, 'alternative crash evidence'),
          required(input.device, 'device and operating system', 150),
          required(input.buildVersion, 'build version', 100), input.blocksCompletion]);
        await client.query(`INSERT INTO notification (recipient_id, subject, enrollment_id)
          VALUES ($1, 'Application crash reported', $2)`, [e.developer_id, e.id]);
        return report;
      });
    }
    case 'GET /api/crash-reports':
      return (await database.query(`SELECT r.* FROM crash_report r JOIN enrollment e ON e.id = r.enrollment_id
        JOIN campaign c ON c.id = e.campaign_id JOIN application a ON a.id = c.application_id
        WHERE e.tester_id = $1 OR a.developer_id = $1 OR $2::boolean ORDER BY r.created_at DESC`,
      [account.id, account.role === 'administrator'])).rows;
    case 'POST /api/crash-review': {
      role(account, 'developer', 'administrator');
      const states = ['under review', 'additional evidence requested', 'fix available', 'testing credit approved', 'disputed'];
      if (!states.includes(input.state)) fail(400, 'Invalid crash review action');
      return transaction(database, async client => {
        const report = await one(client, 'SELECT * FROM crash_report WHERE id = $1', [uuid(input.reportId)]);
        const e = await scopedEnrollment(client, account, report.enrollment_id, true);
        const current = await one(client, 'SELECT * FROM crash_report WHERE id = $1 FOR UPDATE', [report.id]);
        if (account.role === 'developer' && new Date() >= weeklySchedule(current.created_at).developerReviewClose) {
          fail(409, 'Developer review closed at midnight ending Monday Central Time');
        }
        if (current.state === 'testing credit approved') fail(409, 'The completed crash record is preserved');
        if (input.state === 'testing credit approved') {
          if (!current.blocks_completion || e.state !== 'active') fail(409, 'No eligible blocking crash');
          await client.query("UPDATE enrollment SET state = 'complete', completed_at = now() WHERE id = $1", [e.id]);
          await client.query(`UPDATE compensation SET state = 'pending payment', approved_at = now()
            WHERE enrollment_id = $1`, [e.id]);
        }
        await client.query('UPDATE crash_report SET state = $2 WHERE id = $1', [report.id, input.state]);
        await client.query(`INSERT INTO audit_event (actor_id, action, subject_id, details)
          VALUES ($1, 'crash-reviewed', $2, $3)`,
        [account.id, report.id, { state: input.state, reason: required(input.reason, 'review reason') }]);
        await client.query(`INSERT INTO notification (recipient_id, subject, enrollment_id) VALUES ($1, $2, $3)`,
          [e.tester_id, `Crash report: ${input.state}`, e.id]);
        return { state: input.state };
      });
    }
    case 'POST /api/testing-review': {
      role(account, 'developer', 'administrator');
      return transaction(database, async client => {
        const e = await scopedEnrollment(client, account, input.enrollmentId, true);
        const crashId = input.crashId ? uuid(input.crashId) : null;
        const surveyId = crashId ? null : uuid(input.surveyId);
        let reviewable;
        if (crashId) {
          reviewable = await one(client, `SELECT created_at AS submitted_at FROM crash_report WHERE id = $1 AND enrollment_id = $2
            AND state = 'testing credit approved'`, [crashId, e.id]);
        } else {
          reviewable = await one(client, `SELECT submitted_at FROM survey_response
            WHERE enrollment_id = $1 AND survey_id = $2 AND submitted_at IS NOT NULL`, [e.id, surveyId]);
        }
        if (account.role === 'developer' && new Date() >= weeklySchedule(reviewable.submitted_at).developerReviewClose) {
          fail(409, 'Developer review closed at midnight ending Monday Central Time');
        }
        let score;
        try {
          score = scoreReview(input.criteria, crashId ? ['thoroughness'] : []);
        } catch (error) {
          fail(400, error.message);
        }
        try {
          return await one(client, `INSERT INTO testing_review (enrollment_id, survey_id, crash_report_id,
            reviewer_id, criteria, score) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, score`,
          [e.id, surveyId, crashId, account.id, input.criteria, score]);
        } catch (error) {
          if (error.code === '23505') fail(409, 'The submitted review is preserved');
          throw error;
        }
      });
    }
    case 'POST /api/testing-review/revise': {
      role(account, 'administrator');
      if (typeof input.reviewId !== 'string' || !/^[1-9]\d{0,17}$/.test(input.reviewId)) {
        fail(400, 'Invalid review identifier');
      }
      return transaction(database, async client => {
        const review = await one(client, 'SELECT * FROM testing_review WHERE id = $1 FOR UPDATE', [input.reviewId]);
        const e = await scopedEnrollment(client, account, review.enrollment_id);
        let score = null;
        if (input.remove !== true) {
          try { score = scoreReview(input.criteria, review.crash_report_id ? ['thoroughness'] : []); }
          catch (error) { fail(400, error.message); }
        }
        const revision = await one(client, `INSERT INTO testing_review_revision
          (review_id, administrator_id, reason, criteria, score) VALUES ($1, $2, $3, $4, $5)
          RETURNING id, score`, [review.id, account.id, required(input.reason, 'revision reason'),
          score === null ? null : input.criteria, score]);
        await client.query(`INSERT INTO audit_event (actor_id, action, subject_id, details)
          VALUES ($1, 'testing-review-revised', $2, $3)`, [account.id, review.id, { revisionId: revision.id }]);
        await client.query(`INSERT INTO notification (recipient_id, subject, enrollment_id)
          VALUES ($1, 'Testing review updated', $3), ($2, 'Testing review updated', $3)`,
        [e.tester_id, e.developer_id, e.id]);
        return revision;
      });
    }
    case 'GET /api/my-rating': {
      role(account, 'tester');
      return one(database, `SELECT avg(score)::float8 AS rating, count(*)::int AS rated_campaigns
        FROM finalized_enrollment_rating WHERE tester_id = $1`, [account.id]);
    }
    case 'POST /api/messages': {
      role(account, 'tester', 'developer');
      return transaction(database, async client => {
        const e = await scopedEnrollment(client, account, input.enrollmentId);
        if (input.read === true) {
          await client.query(`UPDATE campaign_message SET read_at = now()
            WHERE enrollment_id = $1 AND recipient_id = $2 AND read_at IS NULL`, [e.id, account.id]);
          return (await client.query(`SELECT id, sender_id = $2 AS sent_by_me, message, created_at, read_at
            FROM campaign_message WHERE enrollment_id = $1 ORDER BY created_at, id`, [e.id, account.id])).rows;
        }
        const recipient = account.role === 'tester' ? e.developer_id : e.tester_id;
        const result = await one(client, `INSERT INTO campaign_message (enrollment_id, sender_id, recipient_id, message)
          VALUES ($1, $2, $3, $4) RETURNING id, created_at`, [e.id, account.id, recipient, required(input.message, 'message')]);
        await client.query(`INSERT INTO notification (recipient_id, subject, enrollment_id)
          VALUES ($1, 'New campaign message', $2)`, [recipient, e.id]);
        return result;
      });
    }
    case 'GET /api/notifications':
      return (await database.query(`SELECT id, subject, enrollment_id, created_at, read_at FROM notification
        WHERE recipient_id = $1 ORDER BY created_at DESC LIMIT 100`, [account.id])).rows;
    case 'POST /api/notifications':
      return one(database, `UPDATE notification SET read_at = coalesce(read_at, now()) WHERE id = $1 AND recipient_id = $2
        RETURNING id, read_at`, [uuid(input.id), account.id]);
    case 'POST /api/cases': {
      role(account, 'tester', 'developer');
      if (!Object.hasOwn(caseCategories, input.kind) || !caseCategories[input.kind].includes(input.category)) {
        fail(400, 'Select one case category');
      }
      const enrollment = input.enrollmentId ? await scopedEnrollment(database, account, input.enrollmentId) : null;
      return one(database, `INSERT INTO support_case (opened_by, enrollment_id, kind, category, details)
        VALUES ($1, $2, $3, $4, $5) RETURNING id, status, created_at`,
      [account.id, enrollment?.id ?? null, input.kind, input.category, required(input.details, 'case details')]);
    }
    case 'GET /api/cases':
      return (await database.query(`SELECT id, enrollment_id, kind, category, details, status, assigned_to, created_at
        FROM support_case WHERE opened_by = $1 OR $2::boolean ORDER BY created_at DESC`,
      [account.id, account.role === 'administrator'])).rows;
    case 'POST /api/cases/decision': {
      role(account, 'administrator');
      if (typeof input.caseId !== 'string' || !/^[1-9]\d{0,17}$/.test(input.caseId) ||
          !['under review', 'awaiting response', 'resolved', 'closed'].includes(input.status)) {
        fail(400, 'Invalid case decision');
      }
      const reason = required(input.reason, 'decision reason');
      return transaction(database, async client => {
        const previous = await one(client, 'SELECT * FROM support_case WHERE id = $1 FOR UPDATE', [input.caseId]);
        if (previous.kind === 'dispute' && !reconciliationOpen(new Date())) {
          fail(409, 'Dispute reconciliation is scheduled Sunday through Wednesday Central Time');
        }
        const updated = await one(client, `UPDATE support_case SET status = $2, assigned_to = $3
          WHERE id = $1 RETURNING id, status, assigned_to`, [previous.id, input.status, account.id]);
        await client.query(`INSERT INTO audit_event (actor_id, action, subject_id, details)
          VALUES ($1, 'case-decision', $2, $3)`, [account.id, previous.id, { previous: previous.status,
          status: input.status, reason }]);
        await client.query(`INSERT INTO notification (recipient_id, subject, enrollment_id)
          VALUES ($1, $2, $3)`, [previous.opened_by, `Case ${previous.id}: ${input.status}`, previous.enrollment_id]);
        return updated;
      });
    }
    case 'GET /api/docs':
      return (await database.query(`SELECT slug, version, title, body, published_at
        FROM documentation_version
        WHERE audience = 'all' OR audience = $1 ORDER BY slug, version DESC`, [account.role])).rows;
    case 'POST /api/docs': {
      role(account, 'administrator');
      const slug = required(input.slug, 'document slug', 100);
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) fail(400, 'Invalid document slug');
      if (!['all', 'tester', 'developer', 'administrator'].includes(input.audience)) {
        fail(400, 'Invalid document audience');
      }
      return transaction(database, async client => {
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`documentation:${slug}`]);
        const version = await one(client, `INSERT INTO documentation_version
          (slug, version, title, body, audience, published_by)
          SELECT $1, coalesce(max(version), 0) + 1, $2, $3, $4, $5
          FROM documentation_version WHERE slug = $1 RETURNING version, published_at`,
        [slug, required(input.title, 'title', 150), required(input.body, 'document body', 50000),
          input.audience, account.id]);
        await client.query(`INSERT INTO audit_event (actor_id, action, subject_id, details)
          VALUES ($1, 'documentation-published', $2, $3)`, [account.id, slug, { version: version.version }]);
        return { slug, ...version };
      });
    }
    case 'GET /api/payments': {
      const records = await database.query(`SELECT e.id, e.completed_at, e.contracted_cents, c.title,
        p.state, p.approved_at, p.initiated_at, p.settled_at, p.test_transaction_reference
        FROM compensation p JOIN enrollment e ON e.id = p.enrollment_id
        JOIN campaign c ON c.id = e.campaign_id JOIN application a ON a.id = c.application_id
        WHERE e.tester_id = $1 OR a.developer_id = $1 OR $2::boolean ORDER BY completed_at DESC`,
      [account.id, account.role === 'administrator']);
      const now = new Date();
      return records.rows.map(row => ({ ...row, ...paymentTimeline(
        row.completed_at, row.approved_at, row.initiated_at, row.settled_at, now,
      ) }));
    }
    case 'GET /api/payment-exceptions':
      role(account, 'administrator');
      await scanPaymentExceptions(database);
      return (await database.query(`SELECT x.id, x.kind, x.reason, x.status, x.critical, x.updated_at,
        c.title AS campaign FROM payment_exception x LEFT JOIN campaign c ON c.id = x.campaign_id
        WHERE ($1 = '' OR x.status = $1)
          AND strpos(lower(concat_ws(' ', x.kind, x.reason, c.title, x.id)), lower($2)) > 0
        ORDER BY x.critical DESC, x.updated_at DESC LIMIT 100`,
      [String(input.status ?? '').slice(0, 20), String(input.search ?? '').slice(0, 150)])).rows;
    case 'GET /api/payment-exception': {
      role(account, 'administrator');
      const timeline = await paymentExceptionTimeline(database, uuid(input.id));
      if (!timeline) fail(404, 'Payment exception unavailable.');
      return timeline;
    }
    case 'POST /api/payment-exception': {
      role(account, 'administrator');
      if (!['open', 'investigating', 'resolved'].includes(input.status)) fail(400, 'Choose an exception status.');
      const reason = paymentNote(input.reason);
      return transaction(database, async client => {
        const previous = await one(client, 'SELECT * FROM payment_exception WHERE id = $1 FOR UPDATE', [uuid(input.id)]);
        const updated = await one(client, `UPDATE payment_exception SET status = $2, updated_at = now()
          WHERE id = $1 RETURNING status`, [previous.id, input.status]);
        await client.query(`INSERT INTO audit_event (actor_id, action, subject_id, details)
          VALUES ($1, 'payment-exception-status', $2, $3)`, [account.id, previous.id,
          { previous: previous.status, status: input.status, reason }]);
        if (previous.status !== input.status) {
          await client.query(`INSERT INTO notification (recipient_id, subject, enrollment_id)
            SELECT DISTINCT person.id, $3, $1 FROM campaign c JOIN application app ON app.id = c.application_id
            LEFT JOIN enrollment e ON e.id = $1
            JOIN account person ON person.id IN (e.tester_id, app.developer_id)
            WHERE c.id = $2 AND person.disabled_at IS NULL`, [previous.enrollment_id, previous.campaign_id,
            `Payment exception ${input.status}. Open Payments or contact support for the current payment status.`]);
        }
        return updated;
      });
    }
    case 'POST /api/payments/simulate': {
      role(account, 'administrator');
      if (input.action === 'settle') fail(409, 'Verified payout settlement is required to mark compensation paid.');
      if (!['approve', 'initiate'].includes(input.action)) fail(400, 'Invalid payment action');
      return transaction(database, async client => {
        const e = await scopedEnrollment(client, account, input.enrollmentId, true);
        const payment = await one(client, 'SELECT * FROM compensation WHERE enrollment_id = $1 FOR UPDATE', [e.id]);
        const now = new Date();
        const cycle = weeklySchedule(e.completed_at);
        const thisWeek = weeklySchedule(now).enrollmentWeekStart;
        const processingCycle = weeklySchedule(new Date(thisWeek.getTime() - 1));
        if (input.action === 'initiate' &&
            (now < cycle.reconciliationStart || now >= processingCycle.paymentProcessingClose)) {
          fail(409, 'Payment processing is open Sunday through Wednesday Central Time');
        }
        if (input.action !== 'approve') {
          const disputes = await client.query(`SELECT 1 FROM support_case WHERE enrollment_id = $1
            AND kind = 'dispute' AND category IN ('approved payment not received', 'incorrect compensation', 'unfair rejection')
            AND status IN ('submitted', 'under review', 'awaiting response') LIMIT 1`, [e.id]);
          if (disputes.rowCount) fail(409, 'This payment has an unresolved dispute');
        }
        const statements = {
          approve: `UPDATE compensation SET state = 'pending payment', approved_at = now()
            WHERE enrollment_id = $1 AND state = 'under review'`,
          initiate: `UPDATE compensation SET initiated_at = now()
            WHERE enrollment_id = $1 AND state = 'pending payment' AND initiated_at IS NULL`,
        };
        const updated = await client.query(statements[input.action] + ' RETURNING state', [e.id]);
        if (!updated.rowCount) fail(409, 'Payment action is unavailable in the current state');
        await client.query(`INSERT INTO audit_event (actor_id, action, subject_id, details)
          VALUES ($1, $2, $3, $4)`, [account.id, `synthetic-payment-${input.action}`, e.id,
          { previous: payment.state, reason: required(input.reason, 'payment action reason') }]);
        return { state: updated.rows[0].state, synthetic: true };
      });
    }
    case 'GET /api/tax-status': {
      role(account, 'tester');
      return (await database.query(`SELECT y.tax_year, y.threshold_cents, coalesce(w.w9_status, 'missing') AS w9_status,
        coalesce(sum(e.contracted_cents), 0) AS simulated_paid_cents FROM tax_year_threshold y
        LEFT JOIN simulated_tax_status w ON w.tax_year = y.tax_year AND w.tester_id = $1
        LEFT JOIN (compensation p JOIN enrollment e ON e.id = p.enrollment_id)
          ON p.state = 'paid' AND e.tester_id = $1 AND extract(year FROM p.settled_at AT TIME ZONE 'UTC') = y.tax_year
        GROUP BY y.tax_year, y.threshold_cents, w.w9_status ORDER BY y.tax_year DESC`, [account.id])).rows;
    }
    case 'POST /api/tax-threshold': {
      role(account, 'administrator');
      const year = positiveInteger(input.year, 'tax year');
      if (year < 2026 || year > 9999) fail(400, 'Invalid tax year');
      const threshold = positiveInteger(input.thresholdCents, 'threshold');
      return transaction(database, async client => {
        const result = await one(client, `INSERT INTO tax_year_threshold (tax_year, threshold_cents)
          VALUES ($1, $2) ON CONFLICT (tax_year) DO UPDATE SET threshold_cents = excluded.threshold_cents
          RETURNING tax_year, threshold_cents`, [year, threshold]);
        await client.query(`INSERT INTO audit_event (actor_id, action, subject_id, details)
          VALUES ($1, 'simulated-tax-threshold-set', $2, $3)`,
        [account.id, String(year), { thresholdCents: threshold }]);
        return result;
      });
    }
    case 'POST /api/assessment':
      role(account, 'developer', 'administrator');
      return assess(database, account, input);
    case 'POST /api/assessment-thresholds':
      role(account, 'administrator');
      return transaction(database, async client => {
        const thresholds = validateScorecard(input.thresholds, categories);
        for (const category of categories) {
          await client.query('UPDATE assessment_criteria SET threshold = $2 WHERE category = $1',
            [category, thresholds[category]]);
        }
        await client.query(`INSERT INTO audit_event (actor_id, action, subject_id, details)
          VALUES ($1, 'assessment-thresholds-configured', 'application-assessment', $2)`, [account.id, thresholds]);
        return { fundingAuthorized: false };
      });
    case 'GET /api/application-health': {
      role(account, 'administrator');
      const severity = input.severity || null;
      if (severity && !['warning', 'error', 'critical'].includes(severity)) fail(400, 'Invalid severity.');
      return (await database.query(`SELECT * FROM application_error
        WHERE ($1::text IS NULL OR severity = $1)
        AND strpos(lower(concat_ws(' ', id, kind, page, workflow, detail, status)), lower($2)) > 0
        ORDER BY last_seen DESC LIMIT 100`, [severity, String(input.search ?? '').slice(0, 150)])).rows;
    }
    case 'POST /api/application-health': {
      role(account, 'administrator');
      if (!/^[a-f0-9]{24}$/.test(input.id) || !['open', 'investigating', 'resolved'].includes(input.status)) {
        fail(400, 'Choose a valid report and status.');
      }
      return transaction(database, async client => {
        const previous = await one(client, 'SELECT status FROM application_error WHERE id = $1 FOR UPDATE', [input.id]);
        const reason = required(input.reason, 'Resolution note', 1000);
        const record = await one(client, 'UPDATE application_error SET status = $2 WHERE id = $1 RETURNING status',
          [input.id, input.status]);
        await client.query(`INSERT INTO audit_event (actor_id, action, subject_id, details)
          VALUES ($1, 'application-error-status', $2, $3)`, [account.id, input.id,
          { previous: previous.status, status: input.status, reason }]);
        return record;
      });
    }
    default:
      fail(404, 'Endpoint unavailable');
  }
}
