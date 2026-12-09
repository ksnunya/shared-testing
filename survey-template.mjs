export const starterQuestions = [
  ['Did the application launch and run as expected?', 'yes/no', 'functionality'],
  ['Which assigned tasks worked or failed?', 'text', 'correctness'],
  ['How easy was the application to use?', 'rating', 'usability'],
  ['Describe performance, reliability, accessibility or compatibility problems.', 'text', 'reliability'],
  ['What would you improve?', 'text', 'user experience'],
].map(([prompt, type, category]) => ({ prompt, type, category, required: true, evidence: 'optional', choices: [] }));

export const googleQuestions = [
  ['Are you currently opted in to the Google Play closed test?', 'yes/no', 'google-opt-in'],
  ['Have you remained opted in continuously since joining? Explain any interruption.', 'yes/no', 'google-continuity'],
  ['Which features did you actually test during this session?', 'text', 'google-features'],
  ['Describe your feedback, problems or suggested improvements, or state none.', 'text', 'google-feedback'],
].map(([prompt, type, id]) => ({
  id, prompt, type, category: 'functionality', required: true, evidence: 'optional', choices: [], locked: true,
}));
