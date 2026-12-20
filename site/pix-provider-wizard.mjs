// Keeps the existing provider form and its save handler; only organizes its controls.
const steps = [
  { title: 'Provedor e conexão', fields: ['providerName', 'apiBaseUrl', 'tokenUrl'] },
  { title: 'Credenciais de acesso', fields: ['clientId', 'clientSecret', 'clearClientSecret', 'scope'] },
  { title: 'Pix e ativação', fields: ['pixKey', 'mtlsBinding', 'enabled'] },
];

function prepare(form) {
  if (form.dataset.pixWizard === 'ready') return;
  const grid = form.querySelector('.form-grid');
  const groups = steps.map(step => step.fields.map(name => {
    const input = form.elements.namedItem(name);
    return input && input.closest('.form-field');
  }));
  if (!grid || groups.some(group => group.some(field => !field))) return;
  form.dataset.pixWizard = 'ready';
  const submit = form.querySelector('button[type="submit"]');
  const test = form.querySelector('button[onclick="testPixProvider()"]');
  if (!submit || !test) return;
  let current = 0;
  const indicator = document.createElement('p');
  indicator.className = 'pix-wizard-indicator';
  indicator.setAttribute('aria-live', 'polite');
  form.insertBefore(indicator, grid);
  const panes = groups.map((fields, index) => {
    const pane = document.createElement('section');
    pane.className = 'pix-wizard-step';
    pane.setAttribute('aria-label', steps[index].title);
    fields.forEach(field => pane.append(field));
    grid.append(pane);
    return pane;
  });
  const actions = document.createElement('div');
  actions.className = 'pix-wizard-actions';
  const back = document.createElement('button');
  back.type = 'button'; back.className = 'btn btn-soft btn-small'; back.textContent = 'Voltar';
  const next = document.createElement('button');
  next.type = 'button'; next.className = 'btn btn-small'; next.textContent = 'Avançar';
  form.append(actions); actions.append(back, next, submit, test);
  // Hidden required fields cannot be focused by native validation; validate each pane explicitly.
  form.noValidate = true;
  const show = index => {
    current = index;
    panes.forEach((pane, i) => { pane.hidden = i !== index; });
    indicator.textContent = `Etapa ${index + 1} de ${steps.length} · ${steps[index].title}`;
    back.hidden = index === 0; next.hidden = index === steps.length - 1;
    submit.hidden = test.hidden = index !== steps.length - 1;
  };
  const validate = index => {
    for (const control of panes[index].querySelectorAll('input,select,textarea')) {
      if (control.willValidate && !control.checkValidity()) { show(index); control.reportValidity(); control.focus(); return false; }
    }
    return true;
  };
  next.addEventListener('click', () => { if (validate(current)) show(current + 1); });
  back.addEventListener('click', () => show(current - 1));
  form.addEventListener('submit', event => {
    for (let i = 0; i < panes.length; i++) if (!validate(i)) {
      event.preventDefault(); event.stopImmediatePropagation(); return;
    }
  }, true);
  show(0);
}

function scan() { const form = document.getElementById('pixProviderForm'); if (form) prepare(form); }
new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
scan();
