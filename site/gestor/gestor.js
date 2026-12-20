(() => {
  if (window.top !== window.self) { document.body.textContent = 'Abra o gestor diretamente em uma aba.'; return; }
  const app = document.getElementById('app');
  const API = 'https://protecextintores-api.eusouods.workers.dev/api/master';
  let token = '';

  let data = null;

  const h = (tag, attrs = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat(Infinity)) { if (kid == null || kid === false) continue; el.append(kid.nodeType ? kid : document.createTextNode(String(kid))); }
    return el;
  };
  const themeKey = 'protec-theme-mode';
  const motionKey = 'protec-theme-animation';
  const motionChoice = new URLSearchParams(window.location.search).get('animacao-tema');
  let motionEnabled = motionChoice === 'ativada';
  try {
    if (motionChoice === 'ativada') localStorage.setItem(motionKey, 'on');
    else if (motionChoice === 'padrao') localStorage.removeItem(motionKey);
    else motionEnabled = localStorage.getItem(motionKey) === 'on';
  } catch {}
  if (motionEnabled) document.documentElement.dataset.themeAnimation = 'on';
  let savedTheme = null;
  try { savedTheme = localStorage.getItem(themeKey); } catch {}
  const systemTheme = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    document.querySelectorAll('[data-theme-toggle]').forEach(button => {
      const label = theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro';
      button.textContent = theme === 'dark' ? '☀' : '☾';
      button.setAttribute('aria-label', label);
      button.setAttribute('title', label);
    });
  }
  applyTheme(savedTheme === 'light' || savedTheme === 'dark' ? savedTheme : systemTheme);
  let themeTransitionRunning = false;
  let colorTransitionTimer = null;
  function setTheme(theme) {
    try { localStorage.setItem(themeKey, theme); } catch {}
    applyTheme(theme);
  }
  function transitionColors(theme) {
    const root = document.documentElement;
    clearTimeout(colorTransitionTimer);
    root.classList.add('theme-color-transition');
    void window.getComputedStyle(root).color;
    setTheme(theme);
    colorTransitionTimer = setTimeout(() => { root.classList.remove('theme-color-transition'); colorTransitionTimer = null; }, 350);
  }
  function toggleTheme(button) {
    if (themeTransitionRunning) return;
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    const reduced = !motionEnabled && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) { setTheme(next); return; }
    if (typeof document.startViewTransition !== 'function' || !button.getBoundingClientRect) { transitionColors(next); return; }
    const rect = button.getBoundingClientRect();
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const root = document.documentElement;
    // Use the nonce-authorized stylesheet rather than inline style attributes,
    // which are blocked by the panel's Content Security Policy.
    const themeSheet = document.querySelector('#manager-style')?.sheet;
    let themeRuleIndex = -1;
    try {
      if (!themeSheet || !Number.isFinite(radius)) throw new Error('Folha de tema indisponível');
      themeRuleIndex = themeSheet.cssRules.length;
      themeSheet.insertRule('html{--theme-reveal-x:' + x + 'px;--theme-reveal-y:' + y + 'px;--theme-reveal-radius:' + radius + 'px}', themeRuleIndex);
    } catch { transitionColors(next); return; }
    root.classList.add(next === 'light' ? 'theme-reveal-expanding' : 'theme-reveal-contracting');
    themeTransitionRunning = true;
    button.setAttribute('aria-busy', 'true');
    const cleanup = () => {
      themeTransitionRunning = false;
      button.removeAttribute('aria-busy');
      root.classList.remove('theme-reveal-expanding', 'theme-reveal-contracting');
      if (themeRuleIndex >= 0) {
        try { themeSheet.deleteRule(themeRuleIndex); } catch {}
        themeRuleIndex = -1;
      }
    };
    try {
      const transition = document.startViewTransition(() => setTheme(next));
      Promise.resolve(transition.finished).then(cleanup, () => {
        cleanup();
        if (document.documentElement.dataset.theme !== next) transitionColors(next);
      });
    } catch {
      cleanup();
      if (document.documentElement.dataset.theme !== next) transitionColors(next);
    }
  }
  function themeButton() {
    const dark = document.documentElement.dataset.theme === 'dark';
    const label = dark ? 'Ativar modo claro' : 'Ativar modo escuro';
    return h('button', { type: 'button', class: 'theme-button', 'data-theme-toggle': true, 'aria-label': label, title: label, onclick: event => toggleTheme(event.currentTarget) }, dark ? '☀' : '☾');
  }
  const put = (el, ...kids) => el.append(...kids.flat(Infinity).filter(k => k != null && k !== false));
  const when = iso => { const d = iso ? new Date(iso) : null; return d && !isNaN(d) ? d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—'; };
  const day = iso => { const d = iso ? new Date(iso) : null; return d && !isNaN(d) ? d.toLocaleDateString('pt-BR') : '—'; };
  const ymd = text => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(text || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] : '—'; };
  const ref = text => { const m = /^(\d{4})-(\d{2})$/.exec(text || ''); return m ? m[2] + '/' + m[1] : text; };
  const money = cents => (Number(cents || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const toCents = text => { const n = Number(String(text).trim().replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN; };
  const statusText = { active: 'Ativa', suspended: 'Bloqueada', archived: 'Arquivada', provisioning: 'Criando…', failed: 'Com defeito' };

  async function api(path, { method = 'GET', body } = {}) {
    const response = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
    let json = {};
    try { json = await response.json(); } catch {}
    if (response.status === 401 && token && path !== '/login') { forget(); renderLogin('Sessão expirada. Entre de novo.'); throw new Error('Sessão expirada.'); }
    if (!response.ok) throw new Error(json.error || 'Erro ' + response.status);
    return json;
  }
  function forget() { token = ''; }
  function toast(text) { const t = h('div', { class: 'toast', role: 'status' }, text); document.body.append(t); setTimeout(() => t.remove(), 2600); }
  const closeAll = () => document.querySelectorAll('dialog').forEach(d => d.remove());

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

  function renderLogin(message = '') {
    closeAll();
    const error = h('p', { class: 'error', role: 'alert' }, message);
    const input = h('input', { type: 'password', id: 'key', autocomplete: 'off', required: true, minlength: '16' });
    const button = h('button', { class: 'primary', type: 'submit' }, 'Entrar');
    const form = h('form', { class: 'login', onsubmit: async event => {
      event.preventDefault(); error.textContent = ''; button.disabled = true;
      try {
        const result = await api('/login', { method: 'POST', body: { key: input.value } });
        token = result.token;
        input.value = ''; await load();
      } catch (e) { error.textContent = e.message; button.disabled = false; }
    } }, h('div', { class: 'login-head' }, h('div', {}, h('p', { class: 'eyebrow' }, 'PROTEC EXTINTORES'), h('h1', {}, 'Gestão de empresas')), themeButton()), h('p', { class: 'muted' }, 'Acesso restrito ao dono do sistema.'), h('label', { for: 'key' }, 'Chave de gestão'), input, error, h('div', { class: 'row' }, button));
    app.replaceChildren(form); showManagerLogin(form); input.focus();
  }

  function field(f) {
    if (f.type === 'select') return h('select', { name: f.name }, f.options.map(([value, label]) => h('option', { value, selected: String(value) === String(f.value ?? '') }, label)));
    if (f.type === 'checkbox') return h('input', { type: 'checkbox', name: f.name, checked: Boolean(f.value) });
    return h('input', { name: f.name, type: f.type || 'text', value: f.value ?? '', required: f.required !== false, minlength: f.minlength, maxlength: f.maxlength, pattern: f.pattern, autocomplete: 'off', placeholder: f.placeholder, inputmode: f.inputmode, ...(f.attrs || {}) });
  }

  let fieldSequence = 0;
  function dialog({ title, intro, fields = [], submit, danger = false, onSubmit }) {
    const error = h('p', { class: 'error', role: 'alert' });
    const inputs = fields.map(field);
    inputs.forEach(input => { input.id = 'master-field-' + (++fieldSequence); });
    const titleId = 'master-dialog-' + (++fieldSequence);
    const send = h('button', { class: danger ? 'danger' : 'primary', type: 'submit' }, submit);
    const dlg = h('dialog', { 'aria-labelledby': titleId }, h('form', { method: 'dialog', onsubmit: async event => {
      event.preventDefault(); error.textContent = ''; send.disabled = true;
      try { await onSubmit(Object.fromEntries(fields.map((f, i) => [f.name, f.type === 'checkbox' ? inputs[i].checked : inputs[i].value]))); dlg.close(); dlg.remove(); }
      catch (e) { error.textContent = e.message; send.disabled = false; }
    } },
      h('h2', { id: titleId }, title), intro ? h('p', { class: 'muted' }, intro) : null,
      fields.map((f, i) => f.type === 'checkbox'
        ? h('label', { class: 'check' }, inputs[i], f.label)
        : [h('label', { for: inputs[i].id }, f.label), inputs[i], f.hint ? h('div', { class: 'hint' }, f.hint) : null]),
      error, h('div', { class: 'row' }, h('button', { type: 'button', onclick: () => { dlg.close(); dlg.remove(); } }, 'Cancelar'), send)));
    document.body.append(dlg); dlg.showModal(); inputs[0]?.focus();
    return dlg;
  }

  const siteLink = c => 'https://eusouods.github.io/ProtecExtintores/' + (c.is_principal ? '' : '?empresa=' + encodeURIComponent(c.slug));

  async function copy(text, done = 'Copiado', showFallback = true) {
    try { await navigator.clipboard.writeText(text); toast(done); return true; }
    catch {
      if (showFallback) dialog({ title: 'Copie o texto', fields: [{ name: 'text', label: 'Texto', value: text }], submit: 'Fechar', onSubmit: async () => {} });
      return false;
    }
  }

  function showCredentials(company, username, password) {
    const message = 'Acesso ao painel ' + company.name + '\nLink: ' + siteLink(company) + '\nUsuário: ' + username + '\nSenha temporária: ' + password + '\nTroque a senha após o primeiro acesso.';
    dialog({ title: 'Credenciais para repassar', intro: 'A senha aparece somente agora. Confira e copie as credenciais exibidas.', fields: [
      { name: 'link', label: 'Link do painel', value: siteLink(company), required: false },
      { name: 'username', label: 'Usuário', value: username, required: false },
      { name: 'password', label: 'Senha temporária', value: password, required: false }
    ], submit: 'Fechar', onSubmit: async () => {} });
    copy(message, 'Credenciais copiadas', false).then(copied => {
      if (!copied) toast('Não foi possível copiar automaticamente. Copie as credenciais exibidas.');
    });
  }

  // ---------- Planos ----------
  async function showPlans() {
    const { plans } = await api('/plans');
    const dlg = h('dialog', { class: 'wide' });
    const again = async () => { dlg.remove(); await showPlans(); };
    const priceField = value => ({ name: 'price', label: 'Valor por mês (R$)', value, inputmode: 'decimal', placeholder: '99,90' });
    put(dlg, h('h2', {}, 'Planos'), h('p', { class: 'muted' }, 'Cada empresa escolhe um plano e paga o valor todo mês. Mudar o valor de um plano vale para as próximas cobranças.'),
      plans.length ? plans.map(p => h('div', { class: 'inv' }, h('div', { class: 'top' }, h('strong', {}, p.name), h('span', {}, money(p.price_cents) + ' / mês' + (p.active ? '' : ' · desativado'))),
        h('div', { class: 'actions' },
          h('button', { onclick: () => dialog({ title: 'Editar plano', fields: [{ name: 'name', label: 'Nome do plano', value: p.name, minlength: 2, maxlength: 60 }, priceField((p.price_cents / 100).toFixed(2).replace('.', ','))], submit: 'Salvar', onSubmit: async v => { const cents = toCents(v.price); if (Number.isNaN(cents)) throw new Error('Informe um valor válido.'); await api('/plans/' + p.id, { method: 'PATCH', body: { name: v.name, priceCents: cents } }); await again(); await load(); } }) }, 'Editar'),
          h('button', { onclick: async () => { try { await api('/plans/' + p.id, { method: 'PATCH', body: { active: !p.active } }); await again(); } catch (e) { toast(e.message); } } }, p.active ? 'Desativar' : 'Ativar')))) : h('p', { class: 'muted' }, 'Nenhum plano ainda. Crie o primeiro abaixo.'),
      h('div', { class: 'row' }, h('button', { onclick: () => { dlg.remove(); } }, 'Fechar'), h('button', { class: 'primary', onclick: () => dialog({ title: 'Novo plano', fields: [{ name: 'name', label: 'Nome do plano', minlength: 2, maxlength: 60, placeholder: 'Básico' }, priceField('')], submit: 'Criar plano', onSubmit: async v => { const cents = toCents(v.price); if (Number.isNaN(cents)) throw new Error('Informe um valor válido.'); await api('/plans', { method: 'POST', body: { name: v.name, priceCents: cents } }); await again(); } }) }, 'Novo plano')));
    document.body.append(dlg); dlg.showModal();
  }

  // ---------- Pix ----------
  async function showPixSettings() {
    const settings = await api('/settings');
    dialog({ title: 'Seu Pix para receber', intro: 'Usado para gerar o "copia e cola" de cada cobrança, já com o valor. A confirmação do pagamento continua sendo sua.', fields: [
      { name: 'pixKey', label: 'Chave Pix', value: settings.pixKey, required: false, maxlength: 77 },
      { name: 'pixName', label: 'Nome do recebedor', value: settings.pixName, required: false, maxlength: 60 },
      { name: 'pixCity', label: 'Cidade', value: settings.pixCity, required: false, maxlength: 40 }
    ], submit: 'Salvar', onSubmit: async v => { await api('/settings', { method: 'PUT', body: v }); toast('Pix salvo'); } });
  }

  // ---------- Cobrança de uma empresa ----------
  const stateText = s => ({ sem_plano: 'Sem plano', teste: 'Em teste até ' + ymd(s.until), em_dia: 'Em dia', a_vencer: 'A vencer em ' + ymd(s.dueDate) + ' · ' + money(s.amountCents), vencida: 'Vencida há ' + s.days + (s.days === 1 ? ' dia' : ' dias') + ' · ' + money(s.amountCents) })[s.code] || s.label;

  async function showBilling(c) {
    const detail = await api('/companies/' + c.slug + '/billing');
    const dlg = h('dialog', { class: 'wide' });
    const again = async () => { dlg.remove(); await load(); await showBilling(c); };
    const b = detail.billing;
    const planOptions = [['', 'Sem plano'], ...detail.plans.filter(p => p.active || p.id === b.planId).map(p => [p.id, p.name + ' — ' + money(p.price_cents)])];
    const error = h('p', { class: 'error', role: 'alert' });
    const plan = field({ type: 'select', name: 'planId', options: planOptions, value: b.planId ?? '' });
    const dueDay = field({ name: 'dueDay', type: 'number', value: b.dueDay, attrs: { min: 1, max: 28 } });
    const grace = field({ name: 'graceDays', type: 'number', value: b.graceDays, attrs: { min: 0, max: 30 } });
    const trial = field({ name: 'trialEndsAt', type: 'date', value: b.trialEndsAt || '', required: false });
    const auto = field({ type: 'checkbox', name: 'autoBlock', value: b.autoBlock });
    const save = h('button', { class: 'primary', onclick: async event => {
      event.target.disabled = true; error.textContent = '';
      try { await api('/companies/' + c.slug + '/billing', { method: 'PUT', body: { planId: plan.value === '' ? null : Number(plan.value), dueDay: Number(dueDay.value), graceDays: Number(grace.value), trialEndsAt: trial.value || null, autoBlock: auto.checked } }); toast('Cobrança salva'); await again(); }
      catch (e) { error.textContent = e.message; event.target.disabled = false; }
    } }, 'Salvar configuração');
    const pay = i => dialog({ title: 'Registrar pagamento', intro: c.name + ' · ' + ref(i.reference) + ' · ' + money(i.amountCents), fields: [
      { name: 'method', label: 'Forma de pagamento', type: 'select', value: 'pix', options: [['pix', 'Pix'], ['dinheiro', 'Dinheiro'], ['transferencia', 'Transferência'], ['outro', 'Outra']] },
      { name: 'paidAt', label: 'Data do pagamento', type: 'date', value: detail.today },
      { name: 'note', label: 'Observação (opcional)', required: false, maxlength: 200 }
    ], submit: 'Confirmar pagamento', onSubmit: async v => { await api('/invoices/' + i.id + '/pay', { method: 'POST', body: v }); toast('Pagamento registrado'); await again(); } });
    const cancel = i => dialog({ title: 'Cancelar cobrança?', intro: ref(i.reference) + ' · ' + money(i.amountCents) + '. Ela deixa de contar como dívida.', submit: 'Cancelar cobrança', danger: true, onSubmit: async () => { await api('/invoices/' + i.id + '/cancel', { method: 'POST' }); toast('Cobrança cancelada'); await again(); } });
    const newInvoice = () => dialog({ title: 'Nova cobrança', intro: 'Cria uma cobrança avulsa ou de um mês que ainda não foi gerado.', fields: [
      { name: 'reference', label: 'Mês de referência', type: 'month', value: detail.today.slice(0, 7) },
      { name: 'dueDate', label: 'Vencimento (opcional)', type: 'date', required: false },
      { name: 'amount', label: 'Valor em R$ (vazio = valor do plano)', required: false, inputmode: 'decimal' }
    ], submit: 'Criar cobrança', onSubmit: async v => { const body = { reference: v.reference }; if (v.dueDate) body.dueDate = v.dueDate; if (v.amount.trim()) { const cents = toCents(v.amount); if (Number.isNaN(cents) || cents < 1) throw new Error('Informe um valor válido.'); body.amountCents = cents; } await api('/companies/' + c.slug + '/invoices', { method: 'POST', body }); toast('Cobrança criada'); await again(); } });
    const invoiceCard = i => {
      const statusLabel = i.status === 'paid' ? 'Paga em ' + ymd(i.paidAt) + (i.method ? ' · ' + i.method : '') : i.status === 'canceled' ? 'Cancelada' : (i.dueDate < detail.today ? 'Vencida' : 'Aberta');
      return h('div', { class: 'inv' }, h('div', { class: 'top' }, h('strong', {}, ref(i.reference) + ' · ' + money(i.amountCents)), h('span', {}, statusLabel)),
        h('small', {}, 'Vence em ' + ymd(i.dueDate) + ' · ' + i.planName + (i.note ? ' · ' + i.note : '')),
        i.status === 'open' ? h('div', { class: 'actions' }, [i.pix && h('button', { onclick: () => copy(i.pix, 'Pix copiado') }, 'Copiar Pix'), h('button', { class: 'primary', onclick: () => pay(i) }, 'Marcar como pago'), h('button', { class: 'danger', onclick: () => cancel(i) }, 'Cancelar')]) : null);
    };
    put(dlg, h('h2', {}, 'Cobrança · ' + c.name), h('div', { class: 'billrow' }, h('span', { class: 'pill ' + detail.state.code }, stateText(detail.state)), b.billingBlocked ? h('span', {}, 'Bloqueada por atraso') : null),
      h('label', {}, 'Plano', plan), h('label', {}, 'Dia do vencimento (1 a 28)', dueDay), h('label', {}, 'Dias de tolerância antes de bloquear', grace),
      h('label', {}, 'Teste grátis até (opcional)', trial), h('label', { class: 'check' }, auto, 'Bloquear sozinho quando passar da tolerância'), error,
      h('div', { class: 'row' }, save),
      h('h2', { class: 'spaced' }, 'Cobranças'), detail.pixConfigured ? null : h('p', { class: 'muted' }, 'Configure seu Pix (botão "Meu Pix" na tela principal) para ter o "copia e cola" em cada cobrança.'),
      detail.invoices.length ? detail.invoices.map(invoiceCard) : h('p', { class: 'muted' }, 'Nenhuma cobrança ainda. Elas são criadas sozinhas 7 dias antes de cada vencimento, ou por aqui.'),
      h('div', { class: 'row' }, h('button', { onclick: newInvoice }, 'Nova cobrança'), h('button', { onclick: () => dlg.remove() }, 'Fechar')));
    document.body.append(dlg); dlg.showModal();
  }

  function billingLine(c) {
    const b = c.billing;
    if (!b) return null;
    return h('div', { class: 'billrow' }, h('span', { class: 'pill ' + b.state.code }, stateText(b.state)), b.planName ? h('span', {}, b.planName + ' · ' + money(b.priceCents) + '/mês · vence dia ' + b.dueDay) : h('span', {}, 'Escolha um plano em "Cobrança"'), b.billingBlocked ? h('span', {}, 'Bloqueada por atraso') : null);
  }

  function companyCard(c) {
    const stats = c.stats;
    const actions = [
      h('button', { onclick: () => copy(siteLink(c), 'Link copiado') }, 'Copiar link'),
      h('a', { class: 'btn', href: siteLink(c), target: '_blank', rel: 'noopener noreferrer' }, 'Abrir site'),
      !c.is_principal && (c.status === 'active' || c.status === 'suspended') && h('button', { onclick: () => showBilling(c).catch(e => toast(e.message)) }, 'Cobrança'),
      h('button', { onclick: () => dialog({ title: 'Renomear empresa', intro: 'Muda só o nome que aparece aqui na gestão. O nome e o logo dentro do painel da empresa são configurados pelo dono dela.', fields: [{ name: 'name', label: 'Nome da empresa', value: c.name, minlength: 2, maxlength: 80 }], submit: 'Salvar', onSubmit: async v => { await api('/companies/' + c.slug, { method: 'PATCH', body: { name: v.name } }); await load(); toast('Nome atualizado'); } }) }, 'Renomear'),
      (c.status === 'active' || c.status === 'suspended') && h('button', { onclick: () => dialog({ title: 'Alterar usuário do administrador', intro: 'O administrador atual será desconectado.', fields: [{ name: 'username', label: 'Usuário', value: stats?.adminUsername || '', minlength: 3, maxlength: 40, pattern: '[A-Za-z0-9._-]{3,40}' }], submit: 'Salvar usuário', onSubmit: async v => { await api('/companies/' + c.slug + '/admin', { method: 'PATCH', body: v }); await load(); toast('Usuário alterado'); } }) }, 'Alterar usuário'),
      (c.status === 'active' || c.status === 'suspended') && h('button', { onclick: () => dialog({ title: 'Gerar nova senha?', intro: 'A senha atual deixa de valer e a nova aparece uma única vez.', submit: 'Gerar senha', danger: true, onSubmit: async () => { const r = await api('/companies/' + c.slug + '/admin', { method: 'POST', body: { generate: true } }); showCredentials(c, r.username, r.temporaryPassword); } }) }, 'Gerar nova senha')
    ];
    if (!c.is_principal && c.status === 'active') actions.push(h('button', { class: 'danger', onclick: () => dialog({ title: 'Bloquear ' + c.name + '?', intro: 'Ninguém dessa empresa (administrador, funcionários e clientes da loja) conseguirá entrar até você reativar. Os dados são mantidos e o backup diário continua.', submit: 'Bloquear', danger: true, onSubmit: async () => { await api('/companies/' + c.slug, { method: 'PATCH', body: { status: 'suspended' } }); await load(); toast('Empresa bloqueada'); } }) }, 'Bloquear'));
    if (!c.is_principal && (c.status === 'active' || c.status === 'suspended')) actions.push(h('button', { class: 'danger', onclick: () => dialog({ title: 'Arquivar ' + c.name + '?', intro: 'O acesso ficará fechado, mas os dados e backups serão preservados. Você poderá restaurar depois.', submit: 'Arquivar empresa', danger: true, onSubmit: async () => { await api('/companies/' + c.slug, { method: 'PATCH', body: { status: 'archived' } }); await load(); toast('Empresa arquivada'); } }) }, 'Arquivar'));
    if (!c.is_principal && (c.status === 'suspended' || c.status === 'archived')) actions.push(h('button', { class: 'primary', onclick: async event => { event.target.disabled = true; try { await api('/companies/' + c.slug, { method: 'PATCH', body: { status: 'active' } }); await load(); toast(c.status === 'archived' ? 'Empresa restaurada' : 'Empresa reativada'); } catch (e) { toast(e.message); event.target.disabled = false; } } }, c.status === 'archived' ? 'Restaurar' : 'Reativar'));
    if (!c.is_principal) actions.push(h('button', { class: 'danger', onclick: () => dialog({ title: 'Excluir painel de ' + c.name + '?', intro: 'Exclusão definitiva: clientes, serviços, cobranças, arquivos e backups serão apagados. Esta ação não pode ser desfeita.', fields: [{ name: 'confirmation', label: 'Digite o endereço para confirmar: ' + c.slug }], submit: 'Excluir definitivamente', danger: true, onSubmit: async v => { await api('/companies/' + encodeURIComponent(c.slug), { method: 'DELETE', body: v }); await load(); toast('Painel excluído'); } }) }, 'Excluir painel'));
    return h('section', { class: 'company' },
      h('div', { class: 'top' }, h('div', {}, h('h2', {}, c.name), h('div', { class: 'muted' }, c.is_principal ? 'Empresa principal · ' + c.slug : c.slug)), h('span', { class: 'badge ' + (c.status === 'active' || c.status === 'suspended' ? c.status : 'other') }, statusText[c.status] || c.status)),
      h('div', { class: 'meta' }, h('span', {}, 'Criada em ' + day(c.created_at)), stats ? [h('span', {}, 'Admin: ' + (stats.adminUsername || 'não definido')), h('span', {}, 'Clientes: ' + stats.clients), h('span', {}, 'Serviços: ' + stats.services), h('span', {}, 'Funcionários: ' + stats.employees), h('span', {}, 'Última alteração: ' + when(stats.updatedAt))] : h('span', {}, 'Sem dados ainda')),
      billingLine(c),
      companyActions(actions));
  }

  function renderMain() {
    const entering = !app.querySelector('header');
    const s = data.summary, money2 = s.billing;
    app.replaceChildren(
      h('header', {}, h('div', {}, h('p', { class: 'eyebrow' }, 'PROTEC EXTINTORES'), h('h1', {}, 'Gestão de empresas'), h('p', { class: 'subtitle' }, 'Acompanhe empresas, planos e cobranças.')), h('div', { class: 'header-actions' }, themeButton(), h('button', { onclick: async () => { try { await api('/logout', { method: 'POST' }); } catch {} forget(); renderLogin(); } }, 'Sair'))),
      h('div', { class: 'cards' }, [['Empresas', s.total], ['Ativas', s.active], ['Bloqueadas', s.suspended]].map(([label, value]) => h('div', { class: 'stat' }, h('b', {}, value), h('span', { class: 'muted' }, label)))),
      h('div', { class: 'cards money' }, [['Recebido no mês', money(money2.receivedCents)], ['A receber no mês', money(money2.toReceiveCents)], ['Em atraso' + (money2.overdueCount ? ' (' + money2.overdueCount + ')' : ''), money(money2.overdueCents)]].map(([label, value]) => h('div', { class: 'stat sm' }, h('b', {}, value), h('span', { class: 'muted' }, label)))),
      h('p', { class: 'muted forecast' }, 'Previsão mensal: ' + money(money2.monthlyForecastCents)),
      h('div', { class: 'tools' },
        h('button', { onclick: () => showPlans().catch(e => toast(e.message)) }, 'Planos'),
        h('button', { onclick: () => showPixSettings().catch(e => toast(e.message)) }, 'Meu Pix'),
        h('button', { onclick: async event => { event.target.disabled = true; try { const r = await api('/billing/run', { method: 'POST' }); await load(); toast(r.created + ' cobrança(s) criada(s), ' + r.blocked + ' bloqueio(s), ' + r.unblocked + ' liberação(ões)'); } catch (e) { toast(e.message); } event.target.disabled = false; } }, 'Atualizar cobranças')),
      h('div', { class: 'bar' }, h('h2', { class: 'flat' }, 'Empresas'), h('button', { class: 'primary', onclick: () => dialog({ title: 'Nova empresa', fields: [
        { name: 'name', label: 'Nome da empresa', minlength: 2, maxlength: 80 },
        { name: 'slug', label: 'Endereço curto', minlength: 2, maxlength: 30, pattern: '[a-z0-9][a-z0-9\\-]{0,28}[a-z0-9]', hint: 'Letras minúsculas, números e hífen. Vira parte do link e não muda depois.' },
        { name: 'adminUser', label: 'Usuário do administrador', value: 'admin', minlength: 3, maxlength: 40 },
        { name: 'adminPassword', label: 'Senha inicial (opcional)', type: 'password', required: false, minlength: 8, maxlength: 200, hint: 'Deixe vazio para gerar uma senha forte.' }
      ], submit: 'Criar empresa', onSubmit: async v => { const r = await api('/companies', { method: 'POST', body: v }); await load(); showCredentials({ ...r.company, is_principal: false }, r.credentials.username, r.credentials.password); } }) }, 'Nova empresa')),
      ...companyList(data.companies)
    );
    showManagerOverview(entering);
  }

  async function load() { data = await api('/companies'); renderMain(); }
  if (token) load().catch(() => {}); else renderLogin();
})();
