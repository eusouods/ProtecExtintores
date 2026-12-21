// Both menus use the same team sections and existing controls.
const tabs = {
  employee: [
    ['overview', 'Painel', 'grid'],
    ['orders', 'Serviços', 'wrench'],
    ['agenda', 'Agenda', 'clock'],
    ['payments', 'Acertos', 'chart'],
    ['more', 'Mais', 'dots']
  ],
  seller: [
    ['overview', 'Painel', 'grid'],
    ['orders', 'Ordens', 'wrench'],
    ['agenda', 'Agenda', 'clock'],
    ['payments', 'Acertos', 'chart'],
    ['more', 'Mais', 'dots']
  ]
};

const paths = {
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  wrench: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.4 2.4-2.6-.6-.6-2.6z',
  clock: 'M12 7v5l3 2 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  chart: 'M5 19V11m6 8V5m6 14V8M3 20h18',
  dots: 'M5 12h.1M12 12h.1M19 12h.1',
  gear: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm0-6v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2',
  account: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',
  out: 'M9 4H5v16h4m7-12 4 4-4 4m4-4H9',
  plus: 'M12 5v14M5 12h14',
  refresh: 'M20 11a8 8 0 1 0-2 6m2-12v6h-6'
};

const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
const options = [
  ['register', 'Nova ordem de serviço', 'plus'],
  ['refresh', 'Atualizar serviços', 'refresh'],
  ['account', 'Minha conta', 'account'],
  ['theme', 'Alternar tema', 'gear'],
  ['logout', 'Sair da conta', 'out']
];

const root = typeof document === 'undefined' ? null : document.getElementById('employeePortal');
const mobile = root && matchMedia('(max-width: 650px)');
let account = '';
let current = 'overview';
let bar;
let sheet;
let closeMore;
let sidebar;
let queued = false;

function setSections(main) {
  const sectionFor = element => {
    if (element.matches('[data-workspace-heading], #opsTeamSummary, #employeePowderStock')) return 'overview';
    if (element.matches('#opsBillingWallet')) return 'payments';
    if (element.matches('#offlineToolbar')) return '';
    if (element.matches('#employeeCards, .employee-service, .employee-service-tools, .employee-tabs, .seller-service-tabs, .panel.empty') ||
        element.querySelector('#sellerServices, [data-offline-workbench]')) return 'orders';
    if (element.matches('.ops-team-register')) return 'overview';
    return '';
  };
  for (const element of main.children) {
    const section = sectionFor(element);
    if (section && element.dataset.teamSection !== section) element.dataset.teamSection = section;
  }
  const title = main.querySelector(':scope > h1');
  if (title && main.querySelector('[data-workspace-heading]') && !title.hasAttribute('data-team-legacy-title')) {
    title.dataset.teamLegacyTitle = '';
    if (title.nextElementSibling?.tagName === 'P') title.nextElementSibling.dataset.teamLegacyTitle = '';
  }
}

function updatePill() {
  const active = bar?.querySelector('[aria-current="page"]');
  if (!active || !bar.offsetWidth) return;
  const pill = bar.firstElementChild;
  const bounds = bar.getBoundingClientRect();
  const target = active.getBoundingClientRect();
  pill.style.width = target.width + 'px';
  pill.style.height = target.height + 'px';
  pill.style.transform = `translate(${target.left - bounds.left - bar.clientLeft}px, ${target.top - bounds.top - bar.clientTop}px)`;
}

function show(tab) {
  if (tab === 'more') {
    if (sheet.open) return;
    const theme = root.querySelector('.theme-toggle');
    sheet.querySelector('[data-option="theme"]').hidden = !theme;
    sheet.querySelector('[data-option="register"]').hidden = !root.querySelector('[data-team-register]');
    bar.querySelector('[data-destination="more"]').setAttribute('aria-expanded', 'true');
    sheet.showModal();
    return;
  }
  if (tab === 'agenda' && !root.querySelector('#teamNextMaintenancePage')) return;
  current = tab;
  if (tab === 'agenda') window.openNextMaintenancePage?.(root.dataset.teamMobileRole);
  else window.closeNextMaintenancePage?.();
  window.scrollTo({ top: 0, behavior: 'instant' });
  sync();
}

function runAction(action, role) {
  if (action === 'account') window.openPersonalSettings();
  if (action === 'theme') root.querySelector('.theme-toggle')?.click();
  if (action === 'register') root.querySelector('[data-team-register]')?.click();
  if (action === 'refresh') {
    if (role === 'employee') window.refreshEmployeePortal?.();
    else window.loadSellerServices?.();
  }
  if (action === 'logout') window.logout?.();
}

function mount(role) {
  if (bar?.dataset.role === role && bar.isConnected && sheet?.isConnected && sidebar?.isConnected) return;
  bar?.remove();
  sheet?.remove();
  window.protecMotion?.release(sidebar?.querySelector('#teamDesktopNav'));
  sidebar?.remove();
  bar = document.createElement('nav');
  bar.className = 'team-mobile-bar';
  bar.dataset.role = role;
  bar.setAttribute('aria-label', 'Navegação principal da equipe');
  bar.innerHTML = '<span class="team-mobile-pill" aria-hidden="true"></span>' +
    tabs[role].map(([id, label, mark]) => `<button type="button" data-destination="${id}" ${id === 'more' ? 'aria-haspopup="dialog" aria-expanded="false" aria-controls="teamMobileMore"' : ''}>${icon(mark)}<span>${label}</span></button>`).join('');
  bar.addEventListener('click', event => {
    const button = event.target.closest('[data-destination]');
    if (button) show(button.dataset.destination);
  });
  root.append(bar);

  sheet = document.createElement('dialog');
  sheet.id = 'teamMobileMore';
  sheet.className = 'team-mobile-more';
  sheet.setAttribute('aria-labelledby', 'teamMobileMoreTitle');
  sheet.innerHTML = '<header><h2 id="teamMobileMoreTitle">Mais</h2><form method="dialog"><button type="submit" autofocus aria-label="Fechar">×</button></form></header>' +
    options.map(([action, label, mark]) => `<button type="button" data-option="${action}"><span>${icon(mark)}</span>${label}</button>`).join('');
  sheet.addEventListener('close', () => bar.querySelector('[data-destination="more"]')?.setAttribute('aria-expanded', 'false'));
  closeMore = window.bindProtecMenuMotion(sheet);
  sheet.addEventListener('click', event => {
    const action = event.target.closest('[data-option]')?.dataset.option;
    if (!action) return;
    closeMore(() => runAction(action, role));
  });
  root.append(sheet);

  sidebar = document.createElement('aside');
  sidebar.className = 'sidebar team-desktop-sidebar';
  const destinations = tabs[role].filter(([id]) => id !== 'more');
  sidebar.innerHTML =
    '<div class="brand"><span class="brand-mark"></span><span data-team-company></span></div>' +
    '<nav id="teamDesktopNav" aria-label="Navegação principal da equipe">' +
    destinations.map(([id, label, mark]) => `<button type="button" class="admin-nav-item" data-destination="${id}">${icon(mark)}<span>${label}</span></button>`).join('') +
    '<p class="admin-nav-title">Ações</p>' +
    options.map(([action, label, mark]) => `<button type="button" class="admin-nav-item" data-option="${action}">${icon(mark)}<span>${action === 'register' ? 'Registrar serviço' : label}</span></button>`).join('') +
    '</nav>';
  sidebar.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (button?.dataset.destination) show(button.dataset.destination);
    if (button?.dataset.option) runAction(button.dataset.option, role);
  });
  root.prepend(sidebar);
}

function sync() {
  queued = false;
  const role = localStorage.getItem('protecextintores_role');
  const main = root.querySelector('.employee-main');
  if (!['employee', 'seller'].includes(role) || !main || root.classList.contains('hidden') || root.querySelector('[data-offline-locked]')) {
    if (sheet?.open) sheet.close();
    delete root.dataset.teamMobileRole;
    delete root.dataset.teamMobilePage;
    account = '';
    return;
  }
  const nextAccount = role + ':' + (localStorage.getItem('protecextintores_username') || '');
  const accountChanged = account !== nextAccount;
  if (accountChanged) current = 'overview';
  account = nextAccount;
  root.dataset.teamMobileRole = role;
  const header = root.querySelector('.employee-top');
  if (header && !header.querySelector('[data-team-mobile-title]')) {
    const title = document.createElement('span');
    title.dataset.teamMobileTitle = '';
    title.innerHTML = '<span class="mobile-team-brand"></span><b></b>';
    header.prepend(title);
  }
  mount(role);
  const agenda = root.querySelector('#teamNextMaintenancePage');
  if (current === 'agenda' && (!agenda || agenda.classList.contains('hidden'))) current = 'overview';
  else if (agenda && !agenda.classList.contains('hidden')) current = 'agenda';
  const tabChanged = root.dataset.teamMobilePage !== current;
  root.dataset.teamMobilePage = current;
  const title = root.querySelector('[data-team-mobile-title] b');
  const brand = root.querySelector('.mobile-team-brand');
  const company = (typeof db !== 'undefined' ? db : window.db)?.settings?.company || '';
  const desktopBrand = sidebar.querySelector('[data-team-company]');
  if (desktopBrand.textContent !== (company || 'Painel')) desktopBrand.textContent = company || 'Painel';
  if (brand && brand.textContent !== company) brand.textContent = company;
  const label = tabs[role].find(([id]) => id === current)[1];
  if (title && title.textContent !== label) title.textContent = label;
  setSections(main);
  for (const nav of [bar, sidebar]) {
    for (const button of nav.querySelectorAll('[data-destination]')) {
      const selected = button.dataset.destination === current;
      if (selected) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
      if (nav === sidebar) button.classList.toggle('active', selected);
      if (button.dataset.destination === 'agenda') button.disabled = !agenda;
    }
  }
  sidebar.querySelector('[data-option="register"]').hidden = !root.querySelector('[data-team-register]');
  sidebar.querySelector('[data-option="theme"]').hidden = !root.querySelector('.theme-toggle');
  updatePill();
  if (accountChanged || tabChanged) window.protecMotion?.highlight(sidebar.querySelector('#teamDesktopNav'));
  if (accountChanged || tabChanged) window.protecMotion?.enterView(current === 'agenda' ? agenda : main);
}

function schedule() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(sync);
}

if (root) {
  new MutationObserver(schedule).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  root.addEventListener('click', event => {
    if (!root.dataset.teamMobileRole) return;
    const shortcut = '[data-ops-assigned], [data-team-orders]' + (mobile.matches ? ', [data-team-last]' : '');
    if (event.target.closest(shortcut)) show('orders');
  });
  window.addEventListener('resize', () => {
    if (!mobile.matches && sheet?.open) sheet.close();
    updatePill();
  });
  schedule();
}
