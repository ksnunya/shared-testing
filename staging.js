import { googleQuestions, starterQuestions } from './survey-template.mjs';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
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
  return node;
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
  const survey = selectField(section, 'Draft survey', [['', 'New survey']]);
  const title = element('input', '', element('label', 'Survey title', section));
  const questions = element('div', '', section);
  const locked = element('fieldset', '', section);
  let saved = [];
  const readers = [];
  function addQuestion(initial, removable) {
    if (readers.length >= 7) return;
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
    category.value = initial.category ?? categories[0];
    prompt.value = initial.prompt ?? '';
    prompt.maxLength = 500;
    type.value = initial.type ?? 'text';
    required.value = initial.required === false ? 'no' : 'yes';
    evidence.value = initial.evidence ?? 'optional';
    choices.value = (initial.choices ?? []).join('\n');
    choiceLabel.hidden = !type.value.endsWith('choice');
    type.addEventListener('change', () => { choiceLabel.hidden = !type.value.endsWith('choice'); });
    const read = () => ({ category: category.value, prompt: prompt.value, type: type.value,
      required: required.value === 'yes', evidence: evidence.value,
      choices: choices.value.split('\n').map(value => value.trim()).filter(Boolean),
    });
    readers.push(read);
    if (removable) button('Remove question', group, () => {
      readers.splice(readers.indexOf(read), 1);
      group.remove();
      Array.from(questions.children).forEach((field, i) => {
        field.querySelector('legend').textContent = `Question ${i + 1}`;
      });
      add.hidden = false;
    });
  }
  function showDraft() {
    const current = saved.find(item => item.id === survey.value);
    title.value = current?.title ?? '';
    readers.length = 0;
    questions.replaceChildren();
    const editable = current?.questions.filter(question => !question.locked) ?? [];
    for (let i = 0; i < Math.min(7, Math.max(5, editable.length)); i++) {
      addQuestion(editable[i] ?? starterQuestions[i], i >= 5);
    }
    add.hidden = readers.length >= 7;
    locked.replaceChildren();
    locked.hidden = !drafts.find(item => item.id === campaign.value)?.google_play_closed_test;
    if (!locked.hidden) {
      element('legend', 'Google Play requirements · Locked', locked);
      googleQuestions.forEach(question => element('p', question.prompt, locked));
    }
  }
  async function loadDrafts() {
    const selected = campaign.value;
    const result = await request('surveys?' + new URLSearchParams({ campaignId: selected }));
    if (campaign.value !== selected) return;
    saved = result;
    survey.replaceChildren(new Option('New survey', ''));
    saved.forEach(item => survey.add(new Option(item.title, item.id)));
    showDraft();
  }
  const add = button('Add Question', section, () => {
    addQuestion({}, true);
    add.hidden = readers.length >= 7;
  });
  campaign.addEventListener('change', () => loadDrafts().catch(report));
  survey.addEventListener('change', showDraft);
  showDraft();
  loadDrafts().catch(report);
  button('Save Survey', section, async () => {
    const item = await request('surveys', { campaignId: campaign.value, surveyId: survey.value,
      title: title.value, questions: readers.map(read => read()) });
    await loadDrafts();
    survey.value = item.id;
    showDraft();
    status.textContent = 'Survey draft saved.';
  });
}

function downloadEvidence(id, parent) {
  button('Get evidence link', parent, async () => {
    const { url } = await request('media/download', { id });
    const link = element('a', 'Open evidence (expires in 60 seconds)', parent);
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  });
}

async function applicationHealth() {
  actions.replaceChildren();
  button('Back', actions, load);
  element('h2', 'Application Health & Error Reports', actions);
  const severity = selectField(actions, 'Severity', [['', 'All severities'], ['critical', 'Critical'],
    ['error', 'Error'], ['warning', 'Warning']]);
  const search = element('input', '', element('label', 'Search errors', actions));
  search.maxLength = 150;
  const rows = element('section', '', actions);
  async function refresh() {
    const reports = await request('application-health?' + new URLSearchParams({ severity: severity.value, search: search.value }));
    rows.replaceChildren();
    if (!reports.length) element('p', 'No matching reports.', rows);
    for (const record of reports) {
      const panel = element('section', '', rows);
      element('h3', `${record.severity} · ${record.workflow} · ${record.detail}`, panel);
      element('p', `${record.id} · ${record.status} · ${record.occurrences} occurrences`, panel);
      element('p', `${record.page} · ${record.actor_role} · ${record.browser} · ${record.operating_system} · ${record.version}`, panel);
      element('p', `First seen ${new Date(record.first_seen).toLocaleString()} · Last seen ${new Date(record.last_seen).toLocaleString()}`, panel);
      const statusField = selectField(panel, 'Resolution status', ['open', 'investigating', 'resolved'].map(value => [value, value]));
      statusField.value = record.status;
      inputs(panel, [['reason', 'Resolution note']], async data => {
        await request('application-health', { ...data, id: record.id, status: statusField.value });
        await refresh();
      });
    }
  }
  button('Search', actions, refresh);
  severity.addEventListener('change', () => refresh().catch(report));
  await refresh();
}

function surveyArchive(role, campaigns) {
  actions.replaceChildren();
  button('Back', actions, load);
  element('h2', role === 'tester' ? 'My survey history' : 'Submitted surveys', actions);
  const search = element('input', '', element('label', 'Search submitted surveys', actions));
  search.maxLength = 150;
  const campaign = selectField(actions, 'Campaign', [['', 'All campaigns'], ...campaigns.map(row => [row.id, row.title])]);
  let flagged;
  if (role === 'administrator') {
    flagged = element('input', '', element('label', 'Flagged responses only', actions));
    flagged.type = 'checkbox';
  }
  const results = element('section', '', actions);
  async function show(offset = 0) {
    const query = new URLSearchParams({ search: search.value, campaignId: campaign.value,
      flagged: Boolean(flagged?.checked), offset });
    const rows = await request('survey-records?' + query);
    for (const row of rows) {
      if (!Array.from(campaign.options).some(option => option.value === row.campaign_id)) {
        campaign.add(new Option(row.campaign, row.campaign_id));
      }
    }
    results.replaceChildren();
    if (!rows.length) element('p', 'No submitted surveys found.', results);
    for (const row of rows.slice(0, 50)) {
      const item = element('section', '', results);
      element('h3', row.title, item);
      element('p', `${row.application} · ${row.campaign} · ${new Date(row.submitted_at).toLocaleString()}`, item);
      const details = element('div', '', item);
      button('View response', item, async () => {
        const record = await request('survey-record?' + new URLSearchParams({
          enrollmentId: row.enrollment_id, surveyId: row.survey_version,
        }));
        details.replaceChildren();
        const display = answer => answer == null ? 'Unanswered'
          : typeof answer === 'boolean' ? (answer ? 'Yes' : 'No') : String(answer);
        record.questions.forEach((question, index) => {
          const field = element('section', '', details);
          element('h4', question.prompt, field);
          element('p', display(record.answers[index]), field);
          const inaccessible = record.supporting_answers.inaccessible?.[index];
          if (inaccessible) element('p', inaccessible, field);
          if (question.id === 'google-continuity' && record.supporting_answers.interruption) {
            element('p', record.supporting_answers.interruption, field);
          }
          record.evidence.filter(media => media.question_index === index).forEach(media => downloadEvidence(media.id, field));
          record.corrections.filter(entry => entry.question_index === index).forEach(entry => {
            element('p', `Correction · ${display(entry.answer)} · ${entry.reason} · ${new Date(entry.created_at).toLocaleString()}`, field);
          });
          if (role === 'administrator' && !question.locked && question.type === 'text') {
            const correction = element('details', '', field);
            element('summary', 'Record a correction', correction);
            inputs(correction, [['answer', 'Corrected answer'], ['reason', 'Reason']], async data => {
              await request('survey-correction', { ...data, enrollmentId: row.enrollment_id,
                surveyId: row.survey_version, questionIndex: index });
              await show(offset);
              status.textContent = 'Correction recorded.';
            });
          }
        });
        if (record.screening_flags?.length) element('p', record.screening_flags.join(' · '), details);
        if (record.developer_rating) {
          element('h4', 'Developer rating', details);
          for (const [criterion, score] of Object.entries(record.developer_rating)) {
            element('p', `${criterion} · ${score} / 5`, details);
          }
        }
        if (record.review) {
          element('h4', 'Review history', details);
          element('p', `Original score ${record.review.score} · ${new Date(record.review.created_at).toLocaleString()}`, details);
          record.review.revisions.forEach(revision => element('p',
            `${revision.score ?? 'Rating removed'} · ${revision.reason} · ${new Date(revision.created_at).toLocaleString()}`, details));
        }
      });
    }
    if (offset) button('Previous', results, () => show(offset - 50));
    if (rows.length > 50) button('Next', results, () => show(offset + 50));
  }
  button('Search', actions, () => show());
  search.addEventListener('keydown', event => {
    if (event.key === 'Enter') show().catch(report);
  });
  return show();
}

async function paymentExceptions() {
  actions.replaceChildren();
  button('Back', actions, load);
  element('h2', 'Payment Exceptions and Reconciliation', actions);
  const search = element('input', '', element('label', 'Search payment exceptions', actions));
  search.maxLength = 150;
  const filter = selectField(actions, 'Status', [['', 'All statuses'], ['open', 'Open'],
    ['investigating', 'Investigating'], ['resolved', 'Resolved']]);
  const results = element('section', '', actions);
  async function refresh() {
    const exceptions = await request('payment-exceptions?' + new URLSearchParams({ search: search.value, status: filter.value }));
    results.replaceChildren();
    if (!exceptions.length) element('p', 'No matching payment exceptions.', results);
    for (const item of exceptions) {
      const panel = element('section', '', results);
      element('h3', `${item.critical ? 'Critical · ' : ''}${item.kind} · ${item.status}`, panel);
      element('p', item.reason, panel);
      if (item.campaign) element('p', item.campaign, panel);
      const timeline = element('div', '', panel);
      button('View transaction timeline', panel, async () => {
        const detail = await request('payment-exception?' + new URLSearchParams({ id: item.id }));
        timeline.replaceChildren();
        const entries = [
          ['Testing completed', detail.completed_at], ['Review approved', detail.approved_at],
          ['Payment initiated', detail.initiated_at], ['Settlement recorded', detail.settled_at],
          ['Exception detected', detail.created_at],
          ...detail.history.map(event => [event.action, event.created_at, event.details.reason ?? event.details.outcome]),
          ...detail.stripe_events.map(event => [event.type, event.at, event.outcome]),
          ...detail.checkouts.flatMap(checkout => [
            ['Sandbox Checkout created', checkout.created_at, usd.format(Number(checkout.amount_cents) / 100)],
            ['Sandbox Checkout outcome', checkout.outcome_at, checkout.outcome],
            ['Sandbox Checkout confirmed', checkout.reconciled_at],
          ]),
        ].filter(([, date]) => date).sort((a, b) => new Date(a[1]) - new Date(b[1]));
        entries.forEach(([label, date, note]) => element('p',
          [new Date(date).toLocaleString(), label, note].filter(Boolean).join(' · '), timeline));
      });
      if (['missing-stripe-confirmation', 'stripe-incorrect-amount', 'stripe-failed', 'stripe-expired'].includes(item.kind)) {
        button('Check Stripe sandbox status', panel, async () => {
          const result = await request('payment-exception/recheck', { id: item.id });
          status.textContent = `Stripe sandbox checkout status · ${result.outcome}`;
        });
      }
      const decision = selectField(panel, 'Case status', ['open', 'investigating', 'resolved'].map(value => [value, value]));
      decision.value = item.status;
      inputs(panel, [['reason', 'Investigation or resolution note']], async data => {
        await request('payment-exception', { ...data, id: item.id, status: decision.value });
        await refresh();
      });
      if (item.status !== 'resolved' && ['checkout-create-failed', 'stripe-expired'].includes(item.kind)) {
        const retry = element('details', '', panel);
        element('summary', 'Retry sandbox checkout', retry);
        inputs(retry, [['reason', 'Retry reason']], async data => {
          await request('payment-exception/retry', { ...data, id: item.id });
          status.textContent = 'Sandbox checkout is available to the campaign owner.';
        });
      }
    }
  }
  button('Search', actions, refresh);
  filter.addEventListener('change', () => refresh().catch(report));
  await refresh();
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
  if (account.role === 'administrator') {
    button('Application Health & Error Reports', navigation, applicationHealth);
    button('Payment Exceptions and Reconciliation', navigation, paymentExceptions);
  }
  button('Notifications', navigation, async () => {
    const notifications = await request('notifications');
    actions.replaceChildren();
    button('Back', actions, load);
    element('h2', 'Notifications', actions);
    if (!notifications.length) element('p', 'No notifications.', actions);
    for (const item of notifications) {
      const entry = element('section', '', actions);
      element('p', `${item.subject} · ${new Date(item.created_at).toLocaleString()}`, entry);
      if (!item.read_at) button('Mark as read', entry, async () => {
        await request('notifications', { id: item.id });
        entry.querySelector('button').remove();
      });
    }
  });
  const campaigns = await request('campaigns');
  button(account.role === 'tester' ? 'My survey history' : 'Submitted surveys', navigation,
    () => surveyArchive(account.role, account.role === 'tester' ? [] : campaigns));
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
    const closedTest = element('input', '', element('label', 'Google Play closed testing for production access', builder));
    closedTest.type = 'checkbox';
    inputs(builder, [['applicationId', 'Application ID'], ['title', 'Campaign title'], ['platform', 'Platform'],
      ['buildVersion', 'Build version'], ['appAccess', 'Application access instructions', 'textarea'],
      ['deviceRequirements', 'Device and OS requirements'], ['instructions', 'Testing instructions', 'textarea'],
      ['minutes', 'Estimated minutes', 'number'], ['capacity', 'Tester capacity', 'number'],
      ['compensationCents', 'Compensation per tester in cents', 'number'], ['deadline', 'Deadline', 'datetime-local']],
    async data => {
      for (const key of ['minutes', 'capacity', 'compensationCents']) data[key] = Number(data[key]);
      data.deadline = new Date(data.deadline).toISOString();
      data.googlePlayClosedTest = closedTest.checked;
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
  let timer;
  let saving = Promise.resolve();
  let changed = false;
  let submitting = false;
  button('Back', actions, async () => {
    clearTimeout(timer);
    if (changed) await send(false);
    else await saving;
    await load();
  });
  element('h2', row.survey_title, actions);
  element('p', row.testing_instructions, actions);
  element('p', row.app_access, actions);
  const inaccessibleFields = {};
  let interruption;
  const fields = row.questions.map((question, index) => {
    const label = element('label', question.prompt + (question.required ? ' (required)' : ''), actions);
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
    } else {
      field.value = row.answers?.[index] ?? '';
      field.maxLength = 4000;
    }
    if (question.id === 'google-continuity') {
      const explanation = element('label', 'Explain any interruption (required when answering No)', actions);
      interruption = element('textarea', '', explanation);
      interruption.maxLength = 1000;
      interruption.value = row.supporting_answers?.interruption ?? '';
      explanation.hidden = field.value !== 'No';
      field.addEventListener('change', () => { explanation.hidden = field.value !== 'No'; });
    }
    let problem;
    if (!question.locked) {
      problem = element('details', '', actions);
      element('summary', 'Question inaccessible because of an application problem', problem);
      const reason = element('textarea', '', element('label', 'Describe the problem and attach evidence', problem));
      reason.maxLength = 1000;
      reason.value = row.supporting_answers?.inaccessible?.[index] ?? '';
      problem.open = Boolean(reason.value);
      inaccessibleFields[index] = reason;
    }
    if (question.evidence !== 'not requested' || problem) {
      const evidenceParent = question.evidence === 'not requested' ? problem : actions;
      const evidence = element('label', question.evidence === 'required' ? 'Attach required screenshot' : 'Attach evidence', evidenceParent);
      const file = element('input', '', evidence);
      file.type = 'file';
      file.accept = 'image/png,image/jpeg,image/webp,video/mp4';
      button('Upload evidence', evidence, async () => {
        const result = await upload(file.files[0], {
          kind: 'survey', enrollmentId: row.id, surveyId: row.survey_id, questionIndex: index,
          inaccessible: question.evidence === 'not requested',
        });
        status.textContent = 'Evidence saved.';
        downloadEvidence(result.id, evidenceParent);
      });
      row.evidence?.filter(media => media.question_index === index).forEach(media => downloadEvidence(media.id, evidenceParent));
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
      field.value = row.draft_developer_rating?.[key] ?? '';
      ratingFields[key] = field;
    }
  }
  const website = element('input', '', actions);
  website.hidden = true;
  website.tabIndex = -1;
  website.autocomplete = 'off';
  website.name = 'contactWebsite';
  function snapshot(submit) {
    const data = { enrollmentId: row.id, surveyId: row.survey_id, answers: fields.map(read => read()), submit,
      interruption: interruption?.closest('label').hidden ? undefined : interruption?.value,
      inaccessible: Object.fromEntries(Object.entries(inaccessibleFields)
        .filter(([, field]) => field.value).map(([index, field]) => [index, field.value])),
      contactWebsite: website.value };
    if (row.developerCriteria) data.developerRating = Object.fromEntries(
      Object.entries(ratingFields).map(([key, field]) => [key, field.value ? Number(field.value) : null]),
    );
    return data;
  }
  function send(submit) {
    const data = snapshot(submit);
    changed = false;
    const job = saving.catch(() => {}).then(async () => {
      try {
        if (submit) await request('survey-response', { ...data, submit: false });
        await request('survey-response', data);
        status.textContent = submit ? 'Survey submitted.' : 'Draft saved.';
        if (submit) await load();
      } catch (error) {
        changed = true;
        throw error;
      }
    });
    saving = job;
    return job;
  }
  for (const field of actions.querySelectorAll('textarea, select')) {
    field.addEventListener('input', () => {
      changed = true;
      clearTimeout(timer);
      if (!submitting) timer = setTimeout(() => send(false).catch(report), 1000);
    });
  }
  button('Save draft', actions, () => {
    clearTimeout(timer);
    if (!submitting) return send(false);
  });
  button('Submit survey', actions, async () => {
    clearTimeout(timer);
    submitting = true;
    const controls = [...actions.querySelectorAll('input, textarea, select, button')].filter(control => !control.disabled);
    controls.forEach(control => { control.disabled = true; });
    try { await send(true); } finally {
      submitting = false;
      controls.forEach(control => { control.disabled = false; });
    }
  });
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

