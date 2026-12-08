export const categories = Object.freeze([
  'functionality', 'usability', 'reliability', 'performance',
  'compatibility', 'accessibility', 'correctness', 'user experience',
]);

export const developerCriteria = Object.freeze({
  clarity: 'Clarity of instructions',
  communication: 'Communication',
  professionalism: 'Professionalism',
  management: 'Campaign management',
});

export function validateScorecard(value, criteria) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== criteria.length ||
      criteria.some(key => !Object.hasOwn(value, key) ||
        !Number.isInteger(value[key]) || value[key] < 1 || value[key] > 5)) {
    throw new RangeError('Each criterion must have a score from 1 to 5');
  }
  return value;
}

export function assessmentSummary(scores, thresholds) {
  validateScorecard(scores, categories);
  const configured = categories.every(category =>
    typeof thresholds[category] === 'number' &&
    thresholds[category] >= 1 && thresholds[category] <= 5);
  return {
    meanScore: categories.reduce((sum, category) => sum + scores[category], 0) / categories.length,
    meetsConfiguredThresholds: configured
      ? categories.every(category => scores[category] >= thresholds[category])
      : null,
    fundingAuthorized: false,
  };
}
