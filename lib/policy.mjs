import { weeklySchedule } from './official-week.mjs';
import { validateText } from './text-quality.mjs';

export const HOUR = 60 * 60 * 1000;
export const GRACE_PERIOD = 48 * HOUR;

export function submissionUnlock(joinedAt) {
  return new Date(joinedAt.getTime() + GRACE_PERIOD);
}

export function canSubmitSurvey(joinedAt, deadline, now) {
  return now >= submissionUnlock(joinedAt) && now <= deadline;
}

export function paymentTimeline(completedAt, reviewedAt, initiatedAt, settledAt, now) {
  const week = weeklySchedule(completedAt);

  return {
    completedAt,
    ...week,
    reviewDue: week.developerReviewClose,
    initiationDue: week.paymentProcessingClose,
    settledAt,
    reviewOverdue: !reviewedAt && now >= week.developerReviewClose,
    initiationOverdue: !initiatedAt && now >= week.paymentProcessingClose,
  };
}

export function campaignFunding(capacity, compensationCents) {
  if (!Number.isSafeInteger(capacity) || capacity < 1 ||
      !Number.isSafeInteger(compensationCents) || compensationCents < 1) {
    throw new RangeError('Capacity and compensation must be positive integers');
  }

  const compensationBudget = BigInt(capacity) * BigInt(compensationCents);
  // Round 10.86% of the full compensation budget to a cent, ties upward.
  const platformFee = (compensationBudget * 1086n + 5000n) / 10000n;
  const total = compensationBudget + platformFee;
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError('Campaign funding exceeds the supported amount');
  }

  return {
    compensationBudgetCents: Number(compensationBudget),
    platformFeeCents: Number(platformFee),
    totalCents: Number(total),
  };
}

export const REVIEW_CRITERIA = Object.freeze({
  accuracy: 30,
  evidence: 25,
  thoroughness: 20,
  instructions: 15,
  timeliness: 10,
});

const LOW_RATING_REASONS = new Set([
  'incomplete_testing',
  'insufficient_documentation',
  'instructions_not_followed',
  'missed_deadline',
  'inaccurate_reporting',
  'suspected_fraud',
  'other',
]);

export function scoreReview(review, inaccessibleCriteria = []) {
  let weightedScore = 0;
  let applicableWeight = 0;
  for (const [criterion, weight] of Object.entries(REVIEW_CRITERIA)) {
    const entry = review?.[criterion];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error(`Missing review criterion: ${criterion}`);
    for (const key of ['explanation', 'evidence']) {
      if (entry[key] != null && entry[key] !== '') validateText(entry[key], `Review ${key}`, 4000);
    }

    if (entry.score === null) {
      if (!entry.explanation?.trim()) throw new Error('N/A requires an explanation');
      continue;
    }

    if (inaccessibleCriteria.includes(criterion)) {
      throw new Error('Inaccessible criteria must be marked N/A');
    }
    if (!Number.isInteger(entry.score) || entry.score < 1 || entry.score > 5) {
      throw new Error('Review scores must be integers from 1 to 5');
    }
    if (entry.score < 3 &&
        (!LOW_RATING_REASONS.has(entry.reason) || !entry.evidence?.trim() ||
          (entry.reason === 'other' && !entry.explanation?.trim()))) {
      throw new Error('Low scores require a reason and supporting evidence');
    }
    weightedScore += entry.score * weight;
    applicableWeight += weight;
  }
  if (!applicableWeight) throw new Error('At least one criterion must be applicable');
  return weightedScore / applicableWeight;
}

export function meanFinalizedRating(scores) {
  const finalized = scores.filter(score => score !== null);
  return finalized.length ? finalized.reduce((sum, score) => sum + score, 0) / finalized.length : null;
}
