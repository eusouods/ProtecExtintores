// Incorporado ao gestor pelo build-pages-master. Ícones locais, sem fontes externas.
function managerIcon(name) {
  const paths = {
    shield: 'M12 2 4 5v6c0 5 3.5 8.5 8 11 4.5-2.5 8-6 8-11V5z M8.5 11.5l2.5 2.5 5-5',
    search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
    plus: 'M12 5v14M5 12h14',
    chevron: 'm6 9 6 6 6-6',
    office: 'M3 21h18M5 20V3h10v17M15 9h4v11M9 7h2M9 11h2M9 15h2',
    check: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM7.5 12l3 3 6-6',
    lock: 'M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM7.5 10V7a4.5 4.5 0 0 1 9 0v3M12 14v3'
  };
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}

function enterManager(element, delay = 0) {
  if (!element || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  window.protecMotionFX?.enter(element, { duration: 290, delay });
}

function showManagerLogin(form) {
  form.querySelector('.login-head').before(h('div', { class: 'manager-mark' }, managerIcon('shield')));
  enterManager(form);
}

function showManagerOverview(entering) {
  const icons = ['office', 'check', 'lock'];
  app.querySelectorAll('.cards:not(.money) .stat').forEach((stat, index) => {
    stat.prepend(managerIcon(icons[index]));
  });
  app.querySelector('.bar .primary').prepend(managerIcon('plus'));
  // Após editar uma empresa os mesmos indicadores são renderizados outra vez.
  if (!entering) return;
  const title = app.querySelector('h1');
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
  app.querySelectorAll('header, .cards').forEach((group, index) => enterManager(group, 40 * index));
}

function companyActions(actions) {
  // Mantém link, abertura, cobrança e eventual reativação ao alcance de um toque.
  const quick = actions.slice(0, 3).filter(Boolean);
  const extra = [];
  for (const action of actions.slice(3).filter(Boolean)) {
    (action.classList.contains('primary') ? quick : extra).push(action);
  }
  const id = 'company-tools-' + (++fieldSequence);
  const panel = h('div', { class: 'actions company-tools', id, hidden: true }, extra);
  const toggle = h('button', {
    type: 'button', class: 'manage', 'aria-expanded': 'false', 'aria-controls': id,
    onclick: () => {
      panel.hidden = !panel.hidden;
      toggle.setAttribute('aria-expanded', String(!panel.hidden));
      if (!panel.hidden) enterManager(panel);
    }
  }, 'Gerenciar', managerIcon('chevron'));
  return [h('div', { class: 'actions' }, quick, toggle), panel];
}

function companyList(companies) {
  const normalize = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const records = companies.map(company => ({
    card: companyCard(company),
    status: company.status,
    keywords: normalize([company.name, company.slug, company.stats?.adminUsername].join(' '))
  }));
  const search = h('input', {
    id: 'company-search', type: 'search', autocomplete: 'off',
    placeholder: 'Buscar empresa ou usuário', 'aria-label': 'Buscar por empresa, endereço ou usuário'
  });
  const choices = [
    ['', 'Todas as situações'], ['active', 'Ativas'], ['suspended', 'Bloqueadas'],
    ['archived', 'Arquivadas'], ['provisioning', 'Em criação'], ['failed', 'Com falha']
  ];
  const status = h('select', { id: 'company-status', 'aria-label': 'Situação da empresa' },
    choices.map(([value, label]) => h('option', { value }, label)));
  const result = h('p', { class: 'muted result-count', role: 'status' });
  const reset = h('button', { type: 'button', onclick: () => {
    search.value = '';
    status.value = '';
    update();
    search.focus();
  } }, 'Limpar filtros');
  function update() {
    const terms = normalize(search.value.trim()).split(/\s+/);
    let count = 0;
    for (const item of records) {
      const matches = (!status.value || item.status === status.value) &&
        terms.every(term => item.keywords.includes(term));
      item.card.hidden = !matches;
      if (matches) count++;
    }
    reset.hidden = !search.value && !status.value;
    result.textContent = count === 0 ? 'Nenhuma empresa encontrada.' :
      count === 1 ? '1 empresa' : count + ' empresas';
  }
  // Conserva a busca nas edições, sem gravar dados da sessão no navegador.
  search.value = app.querySelector('#company-search')?.value || '';
  status.value = app.querySelector('#company-status')?.value || '';
  search.addEventListener('input', update);
  status.addEventListener('change', update);
  update();
  return [
    h('div', { class: 'company-filters', role: 'search', 'aria-label': 'Empresas' },
      h('div', { class: 'company-search' }, managerIcon('search'), search), status),
    h('div', { class: 'company-results' }, result, reset),
    ...records.map(record => record.card)
  ];
}
