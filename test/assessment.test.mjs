import assert from 'node:assert/strict';
import test from 'node:test';
import { assessmentSummary, categories, developerCriteria, validateScorecard } from '../lib/assessment.mjs';

test('final survey developer rating accepts one score per approved criterion', () => {
  const scores = { clarity: 1, communication: 2, professionalism: 4, management: 5 };
  assert.deepEqual(validateScorecard(scores, Object.keys(developerCriteria)), scores);
  assert.throws(() => validateScorecard({ ...scores, management: 0 }, Object.keys(developerCriteria)), RangeError);
  assert.throws(() => validateScorecard({ ...scores, payment: 3 }, Object.keys(developerCriteria)), RangeError);
});

test('independent assessment scores never authorize funding', () => {
  const scores = Object.fromEntries(categories.map(category => [category, 4]));
  assert.deepEqual(assessmentSummary(scores, {}), {
    meanScore: 4, meetsConfiguredThresholds: null, fundingAuthorized: false,
  });
  assert.deepEqual(assessmentSummary(scores, scores), {
    meanScore: 4, meetsConfiguredThresholds: true, fundingAuthorized: false,
  });
  assert.equal(assessmentSummary(scores, { ...scores, accessibility: 5 }).meetsConfiguredThresholds, false);
});
