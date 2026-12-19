// Página de gestão de empresas (Etapa 2). É servida pela própria API em /api/master/painel,
// então fala com a API no mesmo endereço (sem CORS) e não passa pelo site público nem pelo
// aplicativo offline. Tudo é montado com textContent: nenhum dado vindo da API entra como HTML.

const STYLE = `
:root{color-scheme:light;--bg:#f5f8fc;--card:#fff;--field:#edf3f9;--line:#c6d3df;--text:#172534;--muted:#526474;--gold:#145c99;--on-primary:#fff;--soft:#dfebf9;--ok:#17633f;--ok-bg:#dff5e8;--bad:#aa2e24;--bad-bg:#ffebe8;--shadow:0 10px 30px rgba(31,64,94,.06);--ease:cubic-bezier(.2,0,0,1)}
:root[data-theme=dark]{color-scheme:dark;--bg:#101318;--card:#1d222a;--field:#171c23;--line:#414b58;--text:#eff3f9;--muted:#b8c4d1;--gold:#a5c9ff;--on-primary:#0c2c4e;--soft:#263a50;--ok:#a2dcba;--ok-bg:#193b2b;--bad:#ffb4ab;--bad-bg:#4d211e;--shadow:0 10px 30px rgba(0,0,0,.16)}
*{box-sizing:border-box}html,body{margin:0;min-height:100%;background:var(--bg);color:var(--text);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}body{min-height:100vh}
main{max-width:1160px;margin:0 auto;padding:clamp(20px,3vw,38px) clamp(16px,3vw,28px) 80px}
h1{font-size:clamp(1.65rem,3vw,2.4rem);letter-spacing:-.035em;line-height:1.15;margin:0}h2{font-size:1.1rem;line-height:1.3;margin:0 0 12px;letter-spacing:-.01em}
header{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:28px}.header-actions{display:flex;align-items:center;gap:8px}.eyebrow{margin:0 0 6px;color:var(--gold);font-size:.72rem;font-weight:750;letter-spacing:.12em;text-transform:uppercase}.subtitle{margin:7px 0 0;color:var(--muted);font-size:.92rem}
.muted{color:var(--muted);font-size:.9rem}
button,.btn{font:inherit;font-size:.875rem;font-weight:650;border:1px solid var(--line);background:var(--card);color:var(--text);padding:10px 16px;border-radius:999px;cursor:pointer;min-height:44px;transition:background-color .2s var(--ease),border-color .2s var(--ease),transform .16s var(--ease),box-shadow .2s var(--ease)}
button:hover:not(:disabled),.btn:hover{background:var(--soft);border-color:var(--gold)}button:active:not(:disabled),.btn:active{transform:scale(.98)}button:disabled{opacity:.55;cursor:not-allowed}.theme-button{width:44px;height:44px;padding:0;display:inline-grid;place-items:center;font-size:1.3rem;line-height:1}
.primary{background:var(--gold);color:var(--on-primary);border-color:var(--gold);font-weight:700}.primary:hover:not(:disabled){background:var(--gold);filter:brightness(1.08)}
.danger{border-color:var(--bad);color:var(--bad);background:var(--bad-bg)}.danger:hover:not(:disabled){background:var(--bad-bg);filter:brightness(.96)}
.cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-bottom:14px}
.stat{min-width:0;min-height:112px;background:var(--card);border:1px solid var(--line);border-radius:22px;padding:20px;box-shadow:var(--shadow);transition:border-color .2s var(--ease),transform .2s var(--ease)}
.stat b{display:block;font-size:clamp(1.6rem,2.4vw,2.1rem);font-weight:750;letter-spacing:-.04em;line-height:1.15;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.stat span{display:block;margin-top:10px}
.company{background:var(--card);border:1px solid var(--line);border-radius:24px;padding:clamp(16px,2vw,24px);margin-bottom:14px;box-shadow:var(--shadow)}
.company .top{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}.company h2{margin:0;overflow-wrap:anywhere}
.badge,.pill{font-size:.75rem;font-weight:700;border-radius:999px;padding:5px 10px;border:1px solid var(--line);white-space:nowrap}
.badge.active,.pill.em_dia{color:var(--ok);background:var(--ok-bg);border-color:transparent}.badge.suspended,.pill.vencida{color:var(--bad);background:var(--bad-bg);border-color:transparent}.badge.other,.pill.a_vencer,.pill.teste{color:var(--gold);background:var(--soft);border-color:transparent}.pill.sem_plano{color:var(--muted)}
.meta{display:flex;flex-wrap:wrap;gap:6px 18px;margin:14px 0;color:var(--muted);font-size:.875rem}.actions{display:flex;flex-wrap:wrap;gap:8px}
.bar{display:flex;gap:12px;align-items:center;justify-content:space-between;margin:24px 0 14px;flex-wrap:wrap}.flat{margin:0}.forecast{margin:0 0 18px}.spaced{margin-top:24px}
a.btn{text-decoration:none;display:inline-flex;align-items:center;justify-content:center}.tools{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 16px}
.cards.money{grid-template-columns:repeat(3,minmax(0,1fr))}.stat.sm b{font-size:clamp(1.1rem,1.8vw,1.5rem)}
.billrow{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin:0 0 14px;font-size:.875rem;color:var(--muted)}
.inv{border:1px solid var(--line);background:var(--field);border-radius:18px;padding:16px;margin:10px 0}.inv .top{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}.inv .actions{margin-top:12px}.inv small{color:var(--muted)}
.wide{width:min(680px,calc(100vw - 32px));max-height:calc(100dvh - 32px);overflow:auto}
input,select{width:100%;font:inherit;background:var(--field);color:var(--text);border:1px solid var(--line);border-radius:12px;padding:12px 14px;min-height:50px;transition:border-color .2s var(--ease),box-shadow .2s var(--ease)}input[type=checkbox]{width:20px;height:20px;min-height:0;margin-right:10px;accent-color:var(--gold)}
.check{display:flex;align-items:center;margin:16px 0 0;font-size:.95rem}.check input{flex:none}label{display:block;margin:16px 0 6px;font-size:.875rem;font-weight:650}label>input:not([type=checkbox]),label>select{display:block;margin-top:8px}
form.login{max-width:440px;margin:clamp(36px,12vh,120px) auto 0;background:var(--card);border:1px solid var(--line);border-radius:28px;padding:clamp(24px,4vw,40px);box-shadow:var(--shadow)}.login-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}.login .row button{width:100%}
:is(input,select,button,a):focus-visible{outline:3px solid var(--gold);outline-offset:3px}.hint{color:var(--muted);font-size:.8rem;margin-top:5px}.error{color:var(--bad);margin:12px 0 0;min-height:1.2em}
dialog{border:1px solid var(--line);border-radius:28px;background:var(--card);color:var(--text);padding:clamp(22px,3vw,30px);width:min(480px,calc(100vw - 32px));max-height:calc(100dvh - 32px);overflow:auto;box-shadow:0 24px 70px rgba(0,0,0,.22)}dialog::backdrop{background:rgba(0,0,0,.58)}dialog[open]{animation:dialog-in .22s var(--ease) both}@keyframes dialog-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
.row{display:flex;gap:10px;justify-content:flex-end;margin-top:18px;flex-wrap:wrap}.toast{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);background:var(--text);color:var(--bg);border-radius:14px;padding:12px 18px;font-weight:650;max-width:calc(100vw - 32px);z-index:10}
@media(prefers-reduced-motion:no-preference){
html.theme-color-transition,html.theme-color-transition *,html.theme-color-transition *::before,html.theme-color-transition *::after{transition:background-color 280ms cubic-bezier(.2,0,0,1),color 280ms cubic-bezier(.2,0,0,1),border-color 280ms cubic-bezier(.2,0,0,1),fill 280ms cubic-bezier(.2,0,0,1),stroke 280ms cubic-bezier(.2,0,0,1),box-shadow 280ms cubic-bezier(.2,0,0,1)!important}
html.theme-reveal-expanding::view-transition-old(root),html.theme-reveal-contracting::view-transition-new(root){animation:none}
html.theme-reveal-expanding::view-transition-new(root){animation:theme-reveal-expand 560ms cubic-bezier(.2,0,0,1) both}
html.theme-reveal-contracting::view-transition-old(root){animation:theme-reveal-contract 560ms cubic-bezier(.2,0,0,1) both;z-index:1}
}
@keyframes theme-reveal-expand{from{clip-path:circle(0 at var(--theme-reveal-x) var(--theme-reveal-y))}to{clip-path:circle(var(--theme-reveal-radius) at var(--theme-reveal-x) var(--theme-reveal-y))}}
@keyframes theme-reveal-contract{from{clip-path:circle(var(--theme-reveal-radius) at var(--theme-reveal-x) var(--theme-reveal-y))}to{clip-path:circle(0 at var(--theme-reveal-x) var(--theme-reveal-y))}}
@media(max-width:620px){header{align-items:flex-start}.header-actions{flex:none}.cards,.cards.money{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.cards>.stat:last-child:nth-child(odd){grid-column:1/-1}.stat{min-height:96px;padding:16px}.stat b{font-size:1.5rem}.cards.money .stat b{font-size:1.15rem}.company .top{flex-wrap:wrap}.actions>*{flex:1 1 auto}.bar .primary{flex:none}.tools>*{flex:1 1 auto}}
@media(max-width:360px){header{flex-wrap:wrap}.header-actions{margin-left:auto}.bar .primary{width:100%}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important;scroll-behavior:auto!important}button:active:not(:disabled),.btn:active{transform:none}}
@media(prefers-reduced-motion:reduce){
html[data-theme-animation=on].theme-color-transition,html[data-theme-animation=on].theme-color-transition *,html[data-theme-animation=on].theme-color-transition *::before,html[data-theme-animation=on].theme-color-transition *::after{transition:background-color 280ms cubic-bezier(.2,0,0,1),color 280ms cubic-bezier(.2,0,0,1),border-color 280ms cubic-bezier(.2,0,0,1),fill 280ms cubic-bezier(.2,0,0,1),stroke 280ms cubic-bezier(.2,0,0,1),box-shadow 280ms cubic-bezier(.2,0,0,1)!important}
html[data-theme-animation=on].theme-reveal-expanding::view-transition-old(root),html[data-theme-animation=on].theme-reveal-contracting::view-transition-new(root){animation:none}
html[data-theme-animation=on].theme-reveal-expanding::view-transition-new(root){animation:theme-reveal-expand 560ms cubic-bezier(.2,0,0,1) both}
html[data-theme-animation=on].theme-reveal-contracting::view-transition-old(root){animation:theme-reveal-contract 560ms cubic-bezier(.2,0,0,1) both;z-index:1}
}
`;

const SCRIPT = `
(() => {
  const app = document.getElementById('app');
  const API = '/api/master';
  let token = '';
  try { token = sessionStorage.getItem('protec_master_token') || ''; } catch {}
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
    const themeSheet = document.querySelector('style[nonce]')?.sheet;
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
  const ymd = text => { const m = /^(\\d{4})-(\\d{2})-(\\d{2})/.exec(text || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] : '—'; };
  const ref = text => { const m = /^(\\d{4})-(\\d{2})$/.exec(text || ''); return m ? m[2] + '/' + m[1] : text; };
  const money = cents => (Number(cents || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const toCents = text => { const n = Number(String(text).trim().replace(/\\./g, '').replace(',', '.')); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN; };
  const statusText = { active: 'Ativa', suspended: 'Bloqueada', provisioning: 'Criando…', failed: 'Com defeito' };

  async function api(path, { method = 'GET', body } = {}) {
    const response = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
    let json = {};
    try { json = await response.json(); } catch {}
    if (response.status === 401 && token && path !== '/login') { forget(); renderLogin('Sessão expirada. Entre de novo.'); throw new Error('Sessão expirada.'); }
    if (!response.ok) throw new Error(json.error || 'Erro ' + response.status);
    return json;
  }
  function forget() { token = ''; try { sessionStorage.removeItem('protec_master_token'); } catch {} }
  function toast(text) { const t = h('div', { class: 'toast', role: 'status' }, text); document.body.append(t); setTimeout(() => t.remove(), 2600); }
  const closeAll = () => document.querySelectorAll('dialog').forEach(d => d.remove());

  function renderLogin(message = '') {
    closeAll();
    const error = h('p', { class: 'error', role: 'alert' }, message);
    const input = h('input', { type: 'password', id: 'key', autocomplete: 'off', required: true, minlength: '16' });
    const button = h('button', { class: 'primary', type: 'submit' }, 'Entrar');
    const form = h('form', { class: 'login', onsubmit: async event => {
      event.preventDefault(); error.textContent = ''; button.disabled = true;
      try {
        const result = await api('/login', { method: 'POST', body: { key: input.value } });
        token = result.token; try { sessionStorage.setItem('protec_master_token', token); } catch {}
        input.value = ''; await load();
      } catch (e) { error.textContent = e.message; button.disabled = false; }
    } }, h('div', { class: 'login-head' }, h('div', {}, h('p', { class: 'eyebrow' }, 'PROTEC EXTINTORES'), h('h1', {}, 'Gestão de empresas')), themeButton()), h('p', { class: 'muted' }, 'Acesso restrito ao dono do sistema.'), h('label', { for: 'key' }, 'Chave de gestão'), input, error, h('div', { class: 'row' }, button));
    app.replaceChildren(form); input.focus();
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

  const siteLink = c => { if (c.is_principal) return data.siteUrl; return data.siteUrl + (data.siteUrl.includes('?') ? '&' : '?') + 'empresa=' + encodeURIComponent(c.slug); };

  async function copy(text, done = 'Copiado', showFallback = true) {
    try { await navigator.clipboard.writeText(text); toast(done); return true; }
    catch {
      if (showFallback) dialog({ title: 'Copie o texto', fields: [{ name: 'text', label: 'Texto', value: text }], submit: 'Fechar', onSubmit: async () => {} });
      return false;
    }
  }

  function showCredentials(company, username, password) {
    const message = 'Acesso ao painel ' + company.name + '\\nLink: ' + siteLink(company) + '\\nUsuário: ' + username + '\\nSenha temporária: ' + password + '\\nTroque a senha após o primeiro acesso.';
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
      h('div', { class: 'actions' }, actions.filter(Boolean)));
  }

  function renderMain() {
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
        { name: 'slug', label: 'Endereço curto', minlength: 2, maxlength: 30, pattern: '[a-z0-9][a-z0-9\\\\-]{0,28}[a-z0-9]', hint: 'Letras minúsculas, números e hífen. Vira parte do link e não muda depois.' },
        { name: 'adminUser', label: 'Usuário do administrador', value: 'admin', minlength: 3, maxlength: 40 },
        { name: 'adminPassword', label: 'Senha inicial (opcional)', type: 'password', required: false, minlength: 8, maxlength: 200, hint: 'Deixe vazio para gerar uma senha forte.' }
      ], submit: 'Criar empresa', onSubmit: async v => { const r = await api('/companies', { method: 'POST', body: v }); await load(); showCredentials({ ...r.company, is_principal: false }, r.credentials.username, r.credentials.password); } }) }, 'Nova empresa')),
      ...data.companies.map(c => companyCard(c))
    );
  }

  async function load() { data = await api('/companies'); renderMain(); }
  if (token) load().catch(() => {}); else renderLogin();
})();
`;

export function renderPanel(nonce) {
  return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Gestão de empresas</title><style nonce="' + nonce + '">' + STYLE + '</style></head><body><main id="app"></main><script nonce="' + nonce + '">' + SCRIPT + '</script></body></html>';
}

export function panelHeaders(nonce) {
  return {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; script-src 'nonce-" + nonce + "'; style-src 'nonce-" + nonce + "'; connect-src 'self'; img-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow'
  };
}
