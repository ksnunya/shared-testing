const signin = document.querySelector('#signin');
const workspace = document.querySelector('#workspace');
const status = document.querySelector('#status');
const actions = document.querySelector('#actions');
let csrf = sessionStorage.getItem('shared-testing-csrf');

async function request(path, data) {
  const options = data === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf || '' },
    body: JSON.stringify(data),
  };
  const response = await fetch('/api/' + path, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

async function upload(file, fields) {
  if (!file) throw new Error('Choose a file first');
  const response = await fetch('/api/media?' + new URLSearchParams(fields), {
    method: 'POST',
    headers: { 'Content-Type': file.type, 'X-CSRF-Token': csrf || '' },
    body: file,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

function report(error) {
  status.textContent = error.message;
}

function element(tag, text, parent) {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}

function button(label, parent, action) {
  const node = element('button', label, parent);
  node.type = 'button';
  node.addEventListener('click', async () => {
    node.disabled = true;
    status.textContent = '';
    try { await action(); } catch (error) { report(error); } finally { node.disabled = false; }
  });
}

function inputs(parent, fields, onSubmit) {
  const form = element('form', '', parent);
  for (const [name, title, type = 'text'] of fields) {
    const label = element('label', title + ' ', form);
    const field = element(type === 'textarea' ? 'textarea' : 'input', '', label);
    if (type !== 'textarea') field.type = type;
    field.name = name;
    field.required = true;
  }
  const submit = element('button', 'Save', form);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    submit.disabled = true;
    status.textContent = '';
    try { await onSubmit(Object.fromEntries(new FormData(form))); } catch (error) { report(error); }
    finally { submit.disabled = false; }
  });
}

function catalogue(title, parent, items, idLabel) {
  const section = element('section', '', parent);
  element('h2', title, section);
  if (!items.length) element('p', 'No records yet.', section);
  for (const item of items) {
    element('p', `${item.title || item.name} · ${item.state || idLabel} · ${item.id}`, section);
  }
  return section;
}

function selectField(parent, title, choices) {
  const label = element('label', title, parent);
  const select = element('select', '', label);
  for (const [value, text] of choices) element('option', text, select).value = value;
  return select;
}

function applicationAssessments(applications, categories, administrator) {
  const section = element('section', '', actions);
  element('h2', administrator ? 'Independent assessment' : 'Developer self-assessment', section);
  if (!applications.length) return;
  const application = selectField(section, 'Application', applications.map(app => [app.id, app.name]));
  const version = element('input', '', element('label', 'Application build version', section));
  const fields = categories.map(category => {
    const fieldset = element('fieldset', '', section);
    element('legend', category, fieldset);
    const score = selectField(fieldset, 'Score', [['', 'Select a score'], ...[1, 2, 3, 4, 5].map(n => [n, n])]);
    const observed = element('textarea', '', element('label', 'Observed result', fieldset));
    const steps = element('textarea', '', element('label', 'Reproduction steps', fieldset));
    return { category, score, observed, steps };
  });
  button('Record assessment', section, async () => {
    const result = await request('assessment', {
      applicationId: application.value,
      buildVersion: version.value,
      scores: Object.fromEntries(fields.map(field => [field.category, Number(field.score.value)])),
      evidence: Object.fromEntries(fields.map(field => [field.category, {
        observedResult: field.observed.value, reproductionSteps: field.steps.value,
      }])),
    });
    status.textContent = `Assessment recorded. Mean score ${result.meanScore.toFixed(2)}. Funding authorization is disabled.`;
  });
  if (administrator) {
    element('h3', 'Configure assessment thresholds', section);
    inputs(section, categories.map(category => [category, category, 'number']), async values => {
      await request('assessment-thresholds', {
        thresholds: Object.fromEntries(Object.entries(values).map(([key, value]) => [key, Number(value)])),
      });
      status.textContent = 'Draft thresholds recorded. Funding authorization is disabled.';
    });
  }
}

function surveyBuilder(campaigns, categories) {
  const drafts = campaigns.filter(campaign => campaign.state === 'draft');
  if (!drafts.length) return;
  const section = element('section', '', actions);
  element('h2', 'Survey Builder', section);
  const campaign = selectField(section, 'Campaign', drafts.map(draft => [draft.id, draft.title]));
  const title = element('input', '', element('label', 'Survey title', section));
  const questions = element('div', '', section);
  const readers = [];
  function addQuestion() {
    const group = element('fieldset', '', questions);
    element('legend', `Question ${readers.length + 1}`, group);
    const category = selectField(group, 'Assessment category', categories.map(value => [value, value]));
    const prompt = element('textarea', '', element('label', 'Question prompt', group));
    const types = ['yes/no', 'rating', 'single choice', 'multiple choice', 'text'];
    const type = selectField(group, 'Answer type', types.map(value => [value, value === 'rating' ? 'Rating 1–5' : value]));
    const required = selectField(group, 'Answer requirement', [['yes', 'Required'], ['no', 'Optional']]);
    const evidenceModes = ['not requested', 'optional', 'required'];
    const evidence = selectField(group, 'Screenshot evidence', evidenceModes.map(value => [value, value]));
    const choiceLabel = element('label', 'Choices, one per line', group);
    const choices = element('textarea', '', choiceLabel);
    choiceLabel.hidden = true;
    type.addEventListener('change', () => { choiceLabel.hidden = !type.value.endsWith('choice'); });
    readers.push(() => ({ category: category.value, prompt: prompt.value, type: type.value,
      required: required.value === 'yes', evidence: evidence.value,
      choices: choices.value.split('\n').map(value => value.trim()).filter(Boolean),
    }));
  }
  addQuestion();
  button('Add Question', section, addQuestion);
  button('Save Survey', section, async () => {
    await request('surveys', { campaignId: campaign.value, title: title.value, questions: readers.map(read => read()) });
    await load();
    status.textContent = 'Survey draft saved.';
  });
}

async function showDocs(administrator) {
  actions.replaceChildren();
  button('Back', actions, load);
  element('h2', 'Docs', actions);
  const search = element('input', '', element('label', 'Search documentation', actions));
  search.type = 'search';
  const documents = await request('docs');
  const listings = element('div', '', actions);
  function render() {
    const term = search.value.trim().toLowerCase();
    listings.replaceChildren();
    for (const doc of documents.filter(item => `${item.title} ${item.body}`.toLowerCase().includes(term))) {
      const version = element('details', '', listings);
      element('summary', `${doc.title} · version ${doc.version}`, version);
      element('pre', doc.body, version);
    }
    if (!listings.childElementCount) element('p', 'No documents found.', listings);
  }
  search.addEventListener('input', render);
  render();
  if (administrator) {
    element('h3', 'Publish a document version', actions);
    inputs(actions, [['slug', 'Document slug'], ['title', 'Title'], ['body', 'Content', 'textarea'],
      ['audience', 'Audience (all, tester, developer, or administrator)']], async data => {
      await request('docs', data);
      await showDocs(true);
      status.textContent = 'Document version published.';
    });
  }
}

function crashForm(assignments) {
  const active = [...new Map(assignments.filter(row => row.state === 'active').map(row => [row.id, row])).values()];
  if (!active.length) return;
  const section = element('section', '', actions);
  element('h2', 'Report Application Crash', section);
  const enrollment = selectField(section, 'Campaign', active.map(row => [row.id, row.title]));
  const reasons = ['failed launch', 'unexpected close', 'frozen', 'repeated crash',
    'installation failure', 'inaccessible feature', 'other'];
  const reason = selectField(section, 'Crash reason', reasons.map(value => [value, value]));
  const blocksCompletion = selectField(section, 'Does the crash block testing?', [['true', 'Yes'], ['false', 'No']]);
  const explanation = element('input', '', element('label', 'Explanation for other reason', section));
  inputs(section, [['steps', 'Reproduction steps', 'textarea'], ['evidence', 'Written evidence', 'textarea'],
    ['device', 'Device and operating system'], ['buildVersion', 'Affected build version']], async data => {
    await request('crash-report', { ...data, enrollmentId: enrollment.value, reason: reason.value,
      explanation: explanation.value, blocksCompletion: blocksCompletion.value === 'true' });
    await load();
    status.textContent = 'Crash report submitted.';
  });
}

async function load() {
  const account = await request('account');
  signin.hidden = true;
  workspace.hidden = false;
  document.querySelector('#identity').textContent =
    [account.testerId, account.email, account.role].filter(Boolean).join(' · ');
  actions.replaceChildren();
  const navigation = element('nav', '', actions);
  navigation.setAttribute('aria-label', 'Staging workspace navigation');
  button('Docs', navigation, () => showDocs(account.role === 'administrator'));
  const campaigns = await request('campaigns');
  if (account.role === 'tester') element('p', 'Testers rated below 4.0 can join 3 new campaigns per official week. A rating of 4.0 or higher qualifies for additional joins. There is no simultaneous activity limit.', actions);
  const schedule = element('section', '', actions);
  schedule.className = 'schedule-accent';
  element('h2', 'Official weekly schedule', schedule);
  const format = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeStyle: 'short', timeZone: account.timeZone });
  for (const [key, label] of [['submissionsClose', 'Tester submissions close'], ['developerReviewClose', 'Developer reviews close'],
    ['paymentProcessingClose', 'Payment processing closes'], ['scheduledPayday', 'Thursday payday']]) {
    const date = new Date(account.officialWeek[key]);
    const hours = Math.max(0, Math.ceil((date - Date.now()) / 3_600_000));
    const line = element('p', `${label} · ${format.format(date)} · ${account.timeZone} · ${hours} hours remaining`, schedule);
    if (key !== 'scheduledPayday') line.className = 'deadline-accent';
  }
  element('p', 'Corrections, disputes, and reconciliation are scheduled Sunday through Wednesday Central Time. Undisputed payments proceed independently.', schedule);
  button('Payments', navigation, async () => {
    const records = await request('payments');
    actions.replaceChildren();
    button('Back', actions, load);
    element('h2', 'Payment timelines', actions);
    if (!records.length) element('p', 'No payment records yet.', actions);
    for (const record of records) {
      const section = element('section', '', actions);
      element('h3', record.title, section);
      const state = element('p', record.state, section);
      state.className = record.state === 'paid' ? 'status-paid'
        : record.state === 'disputed' ? 'status-disputed' : 'status-pending';
      for (const [key, label] of [['completedAt', 'Completed'], ['reviewDue', 'Developer review closes'],
        ['initiationDue', 'Payment processing closes'], ['scheduledPayday', 'Scheduled payday'],
        ['settledAt', 'Confirmed receipt']]) {
        element('p', `${label} · ${record[key] ? format.format(new Date(record[key])) : 'Awaiting confirmation'}`, section);
      }
    }
  });
  const settings = element('section', '', actions);
  element('h2', 'Settings', settings);
  const timeZone = element('input', '', element('label', 'Display time zone (IANA name)', settings));
  timeZone.value = account.timeZone;
  button('Save time zone', settings, async () => {
    await request('account/time-zone', { timeZone: timeZone.value });
    await load();
    status.textContent = 'Time zone saved.';
  });
  const campaignSection = catalogue('Campaigns', actions, campaigns, 'Campaign ID');
  for (const campaign of campaigns) {
    if (account.role === 'developer' && campaign.state === 'draft') {
      button(`Publish synthetic campaign: ${campaign.title}`, campaignSection, async () => {
        await request('campaigns/publish-synthetic', { campaignId: campaign.id });
        await load();
      });
    }
    if (account.role === 'tester' && campaign.state === 'published') {
      button(`Join ${campaign.title}`, campaignSection, async () => {
        await request('join', { campaignId: campaign.id });
        await load();
      });
    }
  }
  let categories;
  if (account.role !== 'tester') {
    const applications = await request('applications');
    categories = await request('assessment-categories');
    catalogue('Applications', actions, applications, 'Application ID');
    if (account.role === 'developer') {
      for (const application of applications) {
        const label = element('label', `Replace icon for ${application.name}`, actions);
        const file = element('input', '', label);
        file.type = 'file';
        file.accept = 'image/png,image/jpeg,image/webp';
        button('Upload icon', label, async () => {
          await upload(file.files[0], { kind: 'icon', applicationId: application.id });
          status.textContent = 'Icon saved.';
        });
      }
    }
    applicationAssessments(applications, categories, account.role === 'administrator');
  }
  if (account.role === 'developer') {
    const apps = element('section', '', actions);
    element('h2', 'Create application', apps);
    inputs(apps, [['name', 'Application name']], async data => {
      await request('applications', data);
      await load();
    });
    const builder = element('section', '', actions);
    element('h2', 'Create campaign draft', builder);
    inputs(builder, [['applicationId', 'Application ID'], ['title', 'Campaign title'], ['platform', 'Platform'],
      ['buildVersion', 'Build version'], ['appAccess', 'Application access instructions', 'textarea'],
      ['deviceRequirements', 'Device and OS requirements'], ['instructions', 'Testing instructions', 'textarea'],
      ['minutes', 'Estimated minutes', 'number'], ['capacity', 'Tester capacity', 'number'],
      ['compensationCents', 'Compensation per tester in cents', 'number'], ['deadline', 'Deadline', 'datetime-local']],
    async data => {
      for (const key of ['minutes', 'capacity', 'compensationCents']) data[key] = Number(data[key]);
      data.deadline = new Date(data.deadline).toISOString();
      await request('campaigns', data);
      await load();
      status.textContent = 'Campaign draft saved. Funding authorization is disabled.';
    });
    surveyBuilder(campaigns, categories);
  }
  if (account.role === 'tester') {
    const assignments = await request('assignments');
    const section = element('section', '', actions);
    element('h2', 'My testing assignments', section);
    for (const row of assignments) {
      element('p', `${row.title} · ${row.state} · ${row.survey_title || 'Survey pending'}`, section);
      if (row.questions && !row.submitted_at && row.state === 'active') {
        button('Open survey', section, () => openSurvey(row));
      }
    }
    if (!assignments.length) element('p', 'No assignments yet.', section);
    crashForm(assignments);
  }
}

function openSurvey(row) {
  actions.replaceChildren();
  button('Back', actions, load);
  element('h2', row.survey_title, actions);
  element('p', row.testing_instructions, actions);
  element('p', row.app_access, actions);
  const fields = row.questions.map((question, index) => {
    const label = element('label', question.prompt, actions);
    const select = ['yes/no', 'single choice', 'multiple choice', 'rating'].includes(question.type);
    const field = element(select ? 'select' : 'textarea', '', label);
    if (select) {
      field.multiple = question.type === 'multiple choice';
      if (!field.multiple) element('option', '', field).value = '';
      const values = question.type === 'yes/no' ? ['Yes', 'No'] :
        question.type === 'rating' ? ['1', '2', '3', '4', '5'] : question.choices;
      for (const value of values) {
        const option = element('option', value, field);
        const previous = row.answers?.[index];
        option.selected = field.multiple ? previous?.includes(value) :
          (question.type === 'yes/no' ? (previous == null ? '' : previous ? 'Yes' : 'No') : String(previous ?? '')) === value;
      }
    } else field.value = row.answers?.[index] ?? '';
    if (question.evidence !== 'not requested') {
      const evidence = element('label', 'Attach evidence (screenshot)', actions);
      const file = element('input', '', evidence);
      file.type = 'file';
      file.accept = 'image/png,image/jpeg,image/webp,video/mp4';
      button('Upload evidence', evidence, async () => {
        await upload(file.files[0], {
          kind: 'survey', enrollmentId: row.id, surveyId: row.survey_id, questionIndex: index,
        });
        status.textContent = 'Evidence saved.';
      });
    }
    return () => {
      if (field.multiple) return Array.from(field.selectedOptions, option => option.value);
      if (field.value === '') return null;
      if (question.type === 'yes/no') return field.value === 'Yes';
      return question.type === 'rating' ? Number(field.value) : field.value;
    };
  });
  const ratingFields = {};
  if (row.developerCriteria) {
    element('h3', 'Rate the developer', actions);
    for (const [key, title] of Object.entries(row.developerCriteria)) {
      const label = element('label', title, actions);
      const field = element('select', '', label);
      element('option', '', field);
      for (let score = 1; score <= 5; score++) element('option', String(score), field);
      ratingFields[key] = field;
    }
  }
  async function send(submit) {
    const data = { enrollmentId: row.id, surveyId: row.survey_id, answers: fields.map(read => read()), submit };
    if (submit && row.developerCriteria) data.developerRating = Object.fromEntries(
      Object.entries(ratingFields).map(([key, field]) => [key, Number(field.value)]),
    );
    await request('survey-response', data);
    status.textContent = submit ? 'Survey submitted.' : 'Draft saved.';
    if (submit) await load();
  }
  button('Save draft', actions, () => send(false));
  button('Submit survey', actions, () => send(true));
}

signin.addEventListener('submit', async event => {
  event.preventDefault();
  status.textContent = '';
  try {
    const result = await request('login', Object.fromEntries(new FormData(signin)));
    csrf = result.csrfToken;
    sessionStorage.setItem('shared-testing-csrf', csrf);
    signin.reset();
    await load();
  } catch (error) { report(error); }
});

document.querySelector('#signout').addEventListener('click', async () => {
  try {
    await request('logout', {});
    sessionStorage.removeItem('shared-testing-csrf');
    location.reload();
  } catch (error) { report(error); }
});

if (csrf) load().catch(error => {
  if (workspace.hidden) sessionStorage.removeItem('shared-testing-csrf');
  else report(error);
});
