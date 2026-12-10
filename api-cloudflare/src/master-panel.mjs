// Página de gestão de empresas (Etapa 2). É servida pela própria API em /api/master/painel,
// então fala com a API no mesmo endereço (sem CORS) e não passa pelo site público nem pelo
// aplicativo offline. Tudo é montado com textContent: nenhum dado vindo da API entra como HTML.

const STYLE = `
:root{color-scheme:dark;--bg:#0f0f10;--card:#1a1a1c;--line:#2e2e32;--text:#f4f4f5;--muted:#a1a1aa;--gold:#f5c400;--ok:#2fb86b;--bad:#e5484d}
*{box-sizing:border-box}html,body{margin:0;background:var(--bg);color:var(--text);font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:880px;margin:0 auto;padding:16px 14px 80px}
h1{font-size:1.35rem;margin:0}h2{font-size:1.05rem;margin:0 0 10px}
header{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:16px}
.muted{color:var(--muted);font-size:.9rem}
button,.btn{font:inherit;border:1px solid var(--line);background:#26262a;color:var(--text);padding:9px 14px;border-radius:10px;cursor:pointer;min-height:42px}
button:hover{border-color:#52525b}button:disabled{opacity:.5;cursor:not-allowed}
.primary{background:var(--gold);color:#111;border-color:var(--gold);font-weight:700}
.danger{border-color:#7f2327;color:#ff9a9d}
.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:16px}
.stat{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px}
.stat b{display:block;font-size:1.6rem;line-height:1.1}
.company{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px;margin-bottom:12px}
.company .top{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.company h2{margin:0;overflow-wrap:anywhere}
.badge{font-size:.75rem;border-radius:999px;padding:3px 10px;border:1px solid var(--line);white-space:nowrap}
.badge.active{color:var(--ok);border-color:#1f6b43}.badge.suspended{color:var(--bad);border-color:#7f2327}.badge.other{color:var(--gold);border-color:#7a6200}
.meta{display:flex;flex-wrap:wrap;gap:4px 16px;margin:8px 0 12px;color:var(--muted);font-size:.9rem}
.actions{display:flex;flex-wrap:wrap;gap:8px}
.bar{display:flex;gap:10px;align-items:center;justify-content:space-between;margin-bottom:12px}
form.login{max-width:380px;margin:12vh auto 0;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:20px}
label{display:block;margin:12px 0 4px;font-size:.9rem}input{width:100%;font:inherit;background:#101012;color:var(--text);border:1px solid var(--line);border-radius:10px;padding:10px 12px;min-height:44px}
input:focus,button:focus-visible{outline:2px solid var(--gold);outline-offset:1px}
.hint{color:var(--muted);font-size:.8rem;margin-top:4px}.error{color:#ff9a9d;margin:10px 0 0;min-height:1.2em}
dialog{border:1px solid var(--line);border-radius:16px;background:var(--card);color:var(--text);padding:18px;width:min(440px,92vw)}
dialog::backdrop{background:rgba(0,0,0,.65)}
.row{display:flex;gap:10px;justify-content:flex-end;margin-top:16px;flex-wrap:wrap}
.toast{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);background:#f4f4f5;color:#111;border-radius:10px;padding:10px 16px;font-weight:600;max-width:90vw}
@media(max-width:520px){.cards{grid-template-columns:1fr 1fr 1fr}.stat b{font-size:1.3rem}}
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
  const when = iso => { const d = iso ? new Date(iso) : null; return d && !isNaN(d) ? d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—'; };
  const day = iso => { const d = iso ? new Date(iso) : null; return d && !isNaN(d) ? d.toLocaleDateString('pt-BR') : '—'; };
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

  function renderLogin(message = '') {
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
    } }, h('h1', {}, 'Gestão de empresas'), h('p', { class: 'muted' }, 'Acesso restrito ao dono do sistema.'), h('label', { for: 'key' }, 'Chave de gestão'), input, error, h('div', { class: 'row' }, button));
    app.replaceChildren(form); input.focus();
  }

  function dialog({ title, intro, fields = [], submit, danger = false, onSubmit }) {
    const error = h('p', { class: 'error', role: 'alert' });
    const inputs = fields.map(f => h('input', { name: f.name, type: f.type || 'text', value: f.value || '', required: f.required !== false, minlength: f.minlength, maxlength: f.maxlength, pattern: f.pattern, autocomplete: 'off', placeholder: f.placeholder }));
    const send = h('button', { class: danger ? 'danger' : 'primary', type: 'submit' }, submit);
    const dlg = h('dialog', {}, h('form', { method: 'dialog', onsubmit: async event => {
      event.preventDefault(); error.textContent = ''; send.disabled = true;
      try { await onSubmit(Object.fromEntries(fields.map((f, i) => [f.name, inputs[i].value]))); dlg.close(); dlg.remove(); }
      catch (e) { error.textContent = e.message; send.disabled = false; }
    } },
      h('h2', {}, title), intro ? h('p', { class: 'muted' }, intro) : null,
      fields.map((f, i) => [h('label', {}, f.label), inputs[i], f.hint ? h('div', { class: 'hint' }, f.hint) : null]),
      error, h('div', { class: 'row' }, h('button', { type: 'button', onclick: () => { dlg.close(); dlg.remove(); } }, 'Cancelar'), send)));
    document.body.append(dlg); dlg.showModal(); inputs[0]?.focus();
  }

  const siteLink = c => { if (c.is_principal) return data.siteUrl; return data.siteUrl + (data.siteUrl.includes('?') ? '&' : '?') + 'empresa=' + encodeURIComponent(c.slug); };

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('Link copiado'); }
    catch { dialog({ title: 'Copie o link', fields: [{ name: 'link', label: 'Link da empresa', value: text }], submit: 'Fechar', onSubmit: async () => {} }); }
  }

  function companyCard(c) {
    const stats = c.stats;
    const actions = [
      h('button', { onclick: () => copy(siteLink(c)) }, 'Copiar link'),
      h('a', { class: 'btn', href: siteLink(c), target: '_blank', rel: 'noopener noreferrer', style: 'text-decoration:none;display:inline-flex;align-items:center' }, 'Abrir site'),
      h('button', { onclick: () => dialog({ title: 'Renomear empresa', fields: [{ name: 'name', label: 'Nome da empresa', value: c.name, minlength: 2, maxlength: 80 }], submit: 'Salvar', onSubmit: async v => { await api('/companies/' + c.slug, { method: 'PATCH', body: { name: v.name } }); await load(); toast('Nome atualizado'); } }) }, 'Renomear'),
      (c.status === 'active' || c.status === 'suspended') && h('button', { onclick: () => dialog({ title: 'Nova senha do administrador', intro: 'Define a senha de ' + c.name + '. Quem estiver logado como administrador será desconectado.', fields: [{ name: 'password', label: 'Nova senha (mínimo 8 caracteres)', type: 'password', minlength: 8, maxlength: 200 }], submit: 'Trocar senha', onSubmit: async v => { await api('/companies/' + c.slug + '/admin', { method: 'POST', body: { password: v.password } }); toast('Senha trocada'); } }) }, 'Senha do admin')
    ];
    if (!c.is_principal && c.status === 'active') actions.push(h('button', { class: 'danger', onclick: () => dialog({ title: 'Bloquear ' + c.name + '?', intro: 'Ninguém dessa empresa (administrador, funcionários e clientes da loja) conseguirá entrar até você reativar. Os dados são mantidos e o backup diário continua.', submit: 'Bloquear', danger: true, onSubmit: async () => { await api('/companies/' + c.slug, { method: 'PATCH', body: { status: 'suspended' } }); await load(); toast('Empresa bloqueada'); } }) }, 'Bloquear'));
    if (!c.is_principal && c.status === 'suspended') actions.push(h('button', { class: 'primary', onclick: async event => { event.target.disabled = true; try { await api('/companies/' + c.slug, { method: 'PATCH', body: { status: 'active' } }); await load(); toast('Empresa reativada'); } catch (e) { toast(e.message); event.target.disabled = false; } } }, 'Reativar'));
    return h('section', { class: 'company' },
      h('div', { class: 'top' }, h('div', {}, h('h2', {}, c.name), h('div', { class: 'muted' }, c.is_principal ? 'Empresa principal · ' + c.slug : c.slug)), h('span', { class: 'badge ' + (c.status === 'active' || c.status === 'suspended' ? c.status : 'other') }, statusText[c.status] || c.status)),
      h('div', { class: 'meta' }, h('span', {}, 'Criada em ' + day(c.created_at)), stats ? [h('span', {}, 'Clientes: ' + stats.clients), h('span', {}, 'Serviços: ' + stats.services), h('span', {}, 'Funcionários: ' + stats.employees), h('span', {}, 'Última alteração: ' + when(stats.updatedAt))] : h('span', {}, 'Sem dados ainda')),
      h('div', { class: 'actions' }, actions.filter(Boolean)));
  }

  function renderMain() {
    const s = data.summary;
    app.replaceChildren(
      h('header', {}, h('h1', {}, 'Gestão de empresas'), h('button', { onclick: async () => { try { await api('/logout', { method: 'POST' }); } catch {} forget(); renderLogin(); } }, 'Sair')),
      h('div', { class: 'cards' }, [['Empresas', s.total], ['Ativas', s.active], ['Bloqueadas', s.suspended]].map(([label, value]) => h('div', { class: 'stat' }, h('b', {}, value), h('span', { class: 'muted' }, label)))),
      h('div', { class: 'bar' }, h('h2', { style: 'margin:0' }, 'Empresas'), h('button', { class: 'primary', onclick: () => dialog({ title: 'Nova empresa', fields: [
        { name: 'name', label: 'Nome da empresa', minlength: 2, maxlength: 80 },
        { name: 'slug', label: 'Endereço curto', minlength: 2, maxlength: 30, pattern: '[a-z0-9][a-z0-9\\\\-]{0,28}[a-z0-9]', hint: 'Letras minúsculas, números e hífen. Vira parte do link e não muda depois.' },
        { name: 'adminUser', label: 'Usuário do administrador', value: 'admin', minlength: 3, maxlength: 40 },
        { name: 'adminPassword', label: 'Senha do administrador', type: 'password', minlength: 8, maxlength: 200, hint: 'Mínimo de 8 caracteres.' }
      ], submit: 'Criar empresa', onSubmit: async v => { await api('/companies', { method: 'POST', body: v }); await load(); toast('Empresa criada'); } }) }, 'Nova empresa')),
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
