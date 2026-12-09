(() => {
  const knownPages = ['index', 'developers', 'testers', 'privacy-policy', 'developer-demo', 'tester-demo',
    'admin-demo', 'community-demo', 'developer-profile-demo', 'terms', 'staging'];
  const name = location.pathname.replace(/^\//, '').replace(/\.html$/, '');
  const page = knownPages.includes(name) && name !== 'index' ? name : 'home';
  const nativeFetch = window.fetch.bind(window);
  const recent = new Map();
  function send(kind, detail, workflow = 'page') {
    const key = [kind, detail, workflow].join('/');
    const now = Date.now();
    if (kind !== 'manual' && now - (recent.get(key) ?? 0) < 2000) return Promise.resolve();
    recent.set(key, now);
    return nativeFetch('/api/application-error', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, detail, workflow, page }), keepalive: true,
    });
  }
  function errorType(value) {
    if (value instanceof TypeError) return 'type';
    if (value instanceof ReferenceError) return 'reference';
    if (value instanceof SyntaxError) return 'syntax';
    if (value instanceof RangeError) return 'range';
    return 'other';
  }
  const automatic = (...args) => { send(...args).catch(() => {}); };
  window.addEventListener('error', event => automatic('runtime', event instanceof ErrorEvent ? errorType(event.error) : 'resource'), true);
  window.addEventListener('unhandledrejection', event => automatic('rejection', errorType(event.reason)));

  window.fetch = async (input, options) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return nativeFetch(input, options);
    const path = url.pathname;
    const workflow = /^\/api\/(?:survey|assignment)/.test(path) ? 'surveys'
      : /^\/api\/media/.test(path) ? 'evidence'
        : /^\/api\/(?:payment|stripe)/.test(path) ? 'payments'
          : /^\/api\/(?:campaign|join)/.test(path) ? 'campaigns'
            : /^\/api\/(?:login|logout|account)/.test(path) ? 'authentication' : 'dashboard';
    const method = options?.method ?? (input instanceof Request ? input.method : 'GET');
    const kind = method.toUpperCase() === 'POST' ? 'submission' : 'api';
    try {
      const response = await nativeFetch(input, options);
      if (response.status >= 500) automatic(kind, 'server', workflow);
      else if (response.status >= 400 && ![400, 401, 403, 404, 409, 413, 415, 422, 429].includes(response.status)) {
        automatic(kind, 'unexpected-status', workflow);
      } else if (response.ok && !response.headers.get('content-type')?.includes('application/json')) {
        automatic(kind, 'invalid-response', workflow);
      }
      return response;
    } catch (error) {
      if (error?.name !== 'AbortError') automatic(kind, 'network', workflow);
      throw error;
    }
  };

  window.addEventListener('DOMContentLoaded', () => {
    const container = document.querySelector('footer') ?? document.body;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Report a Bug';
    const dialog = document.createElement('dialog');
    const form = document.createElement('form');
    const label = document.createElement('label');
    label.textContent = 'What went wrong? ';
    const categories = document.createElement('select');
    ['page broken', 'navigation', 'survey', 'evidence', 'payments', 'access', 'other'].forEach(category =>
      categories.add(new Option(category, category)));
    label.append(categories);
    const submit = document.createElement('button');
    submit.textContent = 'Send report';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = 'Close';
    cancel.onclick = () => dialog.close();
    const feedback = document.createElement('p');
    feedback.setAttribute('role', 'status');
    form.append(label, submit, cancel, feedback);
    dialog.setAttribute('aria-label', 'Report a Bug');
    dialog.append(form);
    container.append(button, dialog);
    button.onclick = () => { feedback.textContent = ''; dialog.showModal(); };
    form.onsubmit = async event => {
      event.preventDefault();
      submit.disabled = true;
      try {
        const response = await send('manual', categories.value, categories.value === 'survey' ? 'surveys'
          : ['evidence', 'payments'].includes(categories.value) ? categories.value : 'page');
        if (!response.ok) throw new Error();
        const { id } = await response.json();
        feedback.textContent = 'Report received. Reference ' + id;
      } catch {
        feedback.textContent = 'The report could not be sent. Try again later.';
      } finally {
        submit.disabled = false;
      }
    };
  });
})();
