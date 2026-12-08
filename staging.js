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

async function load() {
  const account = await request('account');
  signin.hidden = true;
  workspace.hidden = false;
  document.querySelector('#identity').textContent =
    [account.testerId, account.email, account.role].filter(Boolean).join(' · ');
  actions.replaceChildren();
  const campaigns = await request('campaigns');
  catalogue('Campaigns', actions, campaigns, 'Campaign ID');
  if (account.role !== 'tester') {
    catalogue('Applications', actions, await request('applications'), 'Application ID');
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
