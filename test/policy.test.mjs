import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HOUR,
  REVIEW_CRITERIA,
  campaignFunding,
  canSubmitSurvey,
  meanFinalizedRating,
  paymentTimeline,
  scoreReview,
} from '../lib/policy.mjs';

test('survey submission unlocks after 48 elapsed hours across a DST change', () => {
  const joined = new Date('2026-03-07T10:00:00-06:00');
  const unlock = new Date('2026-03-09T11:00:00-05:00');
  const deadline = new Date(unlock.getTime() + HOUR);
  assert.equal(canSubmitSurvey(joined, deadline, new Date(unlock.getTime() - 1)), false);
  assert.equal(canSubmitSurvey(joined, deadline, unlock), true);
  assert.equal(canSubmitSurvey(joined, deadline, new Date(deadline.getTime() + 1)), false);
});

test('checkout uses the compensation budget and rounds the platform fee in cents', () => {
  assert.deepEqual(campaignFunding(10, 2500), {
    compensationBudgetCents: 25000,
    platformFeeCents: 2715,
    totalCents: 27715,
  });
  assert.equal(campaignFunding(1, 2500).platformFeeCents, 272);
  assert.throws(() => campaignFunding(0, 100), RangeError);
  assert.throws(() => campaignFunding(Number.MAX_SAFE_INTEGER, 2), RangeError);
});

test('an initiated payment still has no settlement timestamp', () => {
  const completed = new Date('2026-12-01T12:00:00Z');
  const reviewed = new Date(completed.getTime() + HOUR);
  const due = new Date(completed.getTime() + 144 * HOUR);
  const now = new Date(due.getTime() + 1);
  const pending = paymentTimeline(completed, reviewed, null, null, now);
  assert.equal(pending.reviewDue.toISOString(), '2026-12-04T12:00:00.000Z');
  assert.deepEqual(pending.initiationDue, due);
  assert.equal(pending.initiationOverdue, true);
  const initiated = paymentTimeline(completed, reviewed, due, null, now);
  assert.equal(initiated.initiationOverdue, false);
  assert.equal(initiated.settledAt, null);
});

test('review normalizes applicable weights and requires evidence for low scores', () => {
  const review = Object.fromEntries(
    Object.keys(REVIEW_CRITERIA).map(criterion => [criterion, { score: 4 }]),
  );
  review.accuracy = { score: 5 };
  review.thoroughness = { score: null, explanation: 'Crash made the workflow inaccessible.' };
  assert.equal(scoreReview(review, ['thoroughness']), 350 / 80);
  review.thoroughness = { score: 2 };
  assert.throws(() => scoreReview(review, ['thoroughness']), /inaccessible/i);
  assert.throws(() => scoreReview(review), /supporting evidence/i);
});

test('finalized campaign averages exclude unreviewed records', () => {
  assert.equal(meanFinalizedRating([null]), null);
  assert.equal(meanFinalizedRating([3.1, 4.2, null]), (3.1 + 4.2) / 2);
});
