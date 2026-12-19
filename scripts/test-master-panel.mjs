// Teste da gestão de empresas (painel e API do dono do sistema).
//   node scripts/test-master-panel.mjs      (precisa de "npm install" dentro de api-cloudflare)
import assert from 'node:assert/strict';
import worker from '../api-cloudflare/src/index.js';
import { renderPanel } from '../api-cloudflare/src/master-panel.mjs';
import { makeD1, makeR2 } from './lib/fake-cloudflare.mjs';

const KEY = 'chave-de-gestao-de-teste-123456';
const env = { DB: makeD1(), MEDIA: makeR2(), ADMIN_USER: 'admin', ADMIN_PASSWORD: 'Senha-Principal-123', PUBLIC_API_URL: 'https://api.teste', ALLOWED_ORIGIN: '', MASTER_KEY: KEY };
const ctx = { waitUntil: p => p };

async function call(path, { method = 'GET', body, bearer, key, ip = '203.0.113.9', headers = {}, useEnv = env } = {}) {
  const response = await worker.fetch(new Request('https://api.teste' + path, {
    method, headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip, ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}), ...(key ? { 'X-Master-Key': key } : {}), ...headers },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  }), useEnv, ctx);
  const type = response.headers.get('Content-Type') || '';
  return { status: response.status, headers: response.headers, data: type.includes('json') ? await response.json() : await response.text() };
}
const must = async (promise, status = 200) => { const r = await promise; assert.equal(r.status, status, JSON.stringify(r.data)); return r.data; };
let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log('ok -', name); };
const quiet = console.error; console.error = (...a) => { if (!/ExperimentalWarning/.test(a.join(' '))) quiet(...a); };

let token;
const counts = ({ billing, ...rest }) => rest; // o resumo de cobrança é testado em test-billing.mjs
const login = async (ip = '203.0.113.9') => (await must(call('/api/master/login', { method: 'POST', body: { key: KEY }, ip }))).token;

await test('Exclusão definitiva é isolada e exige confirmação', async () => {
  const session = await login();
  const created = await must(call('/api/master/companies', { method: 'POST', bearer: session, body: { name: 'Empresa Exclusão', slug: 'exclusao-teste', adminPassword: 'Senha-Teste-123' } }), 201);
  const id = created.company.id;
  await env.MEDIA.put('c' + id + '/backups/teste.json', 'backup');
  await env.MEDIA.put('c' + id + '/imagem.png', 'imagem');
  await env.MEDIA.put('backups/principal.json', 'preservar');
  await must(call('/api/master/companies/protec', { method: 'DELETE', bearer: session, body: { confirmation: 'protec' } }), 403);
  await must(call('/api/master/companies/exclusao-teste', { method: 'DELETE', bearer: session, body: { confirmation: 'errado' } }), 400);
  assert.ok(env.MEDIA.files.has('c' + id + '/imagem.png'));
  await must(call('/api/master/companies/exclusao-teste', { method: 'DELETE', bearer: session, body: { confirmation: 'exclusao-teste' } }));
  assert.equal([...env.MEDIA.files.keys()].some(key => key.startsWith('c' + id + '/')), false);
  assert.ok(env.MEDIA.files.has('backups/principal.json'));
  assert.equal(env.DB.raw.prepare("SELECT count(*) n FROM sqlite_master WHERE type='table' AND name=?").get('t' + id + '_app_state').n, 0);
  await must(call('/t/exclusao-teste/api/public'), 404);
});

await test('Página: é servida com cabeçalhos de segurança e nunca como HTML solto de dados', async () => {
  const r = await call('/api/master/painel');
  assert.equal(r.status, 200); assert.match(r.headers.get('Content-Type'), /text\/html/);
  const csp = r.headers.get('Content-Security-Policy'), nonce = csp.match(/script-src 'nonce-([^']+)'/)[1];
  assert.ok(r.data.includes('<script nonce="' + nonce + '">') && r.data.includes('<style nonce="' + nonce + '">'));
  assert.match(csp, /default-src 'none'/); assert.match(csp, /frame-ancestors 'none'/); assert.match(csp, /connect-src 'self'/);
  assert.equal(r.headers.get('Cache-Control'), 'no-store'); assert.equal(r.headers.get('X-Frame-Options'), 'DENY');
  assert.ok(!r.data.includes(KEY), 'a chave nunca aparece na página');
  const second = await call('/api/master/painel');
  assert.notEqual(second.headers.get('Content-Security-Policy'), csp, 'nonce muda a cada abertura');
});
await test('Página: o script não usa nenhuma forma de inserir HTML e tem sintaxe válida', () => {
  const js = renderPanel('x').match(/<script nonce="x">([\s\S]*)<\/script>/)[1];
  assert.doesNotThrow(() => new Function(js));
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/.test(js));
  assert.ok(!/\bstyle\s*:|setAttribute\(\s*['\"]style|\.style\./.test(js.replace("style: 'currency'", '')), 'a política de segurança da página bloqueia estilos escritos pelo script: use classes de CSS');
});
await test('Sem MASTER_KEY, painel e API simplesmente não existem', async () => {
  const off = { ...env, MASTER_KEY: undefined }, short = { ...env, MASTER_KEY: 'curta' };
  for (const e of [off, short]) for (const path of ['/api/master/painel', '/api/master/login', '/api/master/companies']) assert.equal((await call(path, { useEnv: e })).status, 404, path);
});
await test('Login: chave errada é recusada; chave certa devolve sessão de 30 minutos', async () => {
  await must(call('/api/master/login', { method: 'POST', body: { key: 'errada-errada-errada' } }), 401);
  await must(call('/api/master/login', { method: 'POST', body: {} }), 401);
  const r = await must(call('/api/master/login', { method: 'POST', body: { key: KEY } }));
  assert.match(r.token, /^[0-9a-f]{64}$/); assert.equal(r.expiresInSeconds, 1800); token = r.token;
});
await test('Acesso: sem sessão, com sessão falsa ou com chave errada nada é liberado', async () => {
  await must(call('/api/master/companies'), 401);
  await must(call('/api/master/companies', { bearer: 'a'.repeat(64) }), 401);
  await must(call('/api/master/companies', { key: 'errada-errada-errada' }), 401);
  await must(call('/api/master/companies', { bearer: token }));
  await must(call('/api/master/companies', { key: KEY }), 200);
});
await test('Visão geral: resumo, empresa principal com números e link do site', async () => {
  await must(call('/api/login', { method: 'POST', body: { username: 'admin', password: 'Senha-Principal-123' } })); // em produção a principal já tem dados
  const r = await must(call('/api/master/companies', { bearer: token }));
  assert.deepEqual(counts(r.summary), { total: 1, active: 1, suspended: 0, archived: 0, failed: 0 });
  assert.equal(r.siteUrl, 'https://eusouods.github.io/ProtecExtintores/');
  env.SITE_URL = 'https://site.exemplo/painel/';
  try {
    const custom = await must(call('/api/master/companies', { bearer: token }));
    assert.equal(custom.siteUrl, env.SITE_URL, 'configuração explícita mantém prioridade');
  } finally { delete env.SITE_URL; }
  const [principal] = r.companies;
  assert.equal(principal.slug, 'protec'); assert.equal(principal.is_principal, true);
  assert.ok(principal.stats && principal.stats.clients >= 0 && principal.stats.services >= 0 && principal.stats.employees >= 0);
  assert.ok(['id', 'slug', 'name', 'status', 'created_at'].every(k => k in principal), 'campos usados pelo script criar-empresa continuam');
});
await test('Criar: pelo painel, com validações, e a empresa nova já entra e aparece na lista', async () => {
  for (const body of [{ name: 'A', slug: 'bb', adminPassword: '12345678' }, { name: 'Empresa', slug: 'Painel', adminPassword: '12345678' }, { name: 'Empresa', slug: 'boa', adminPassword: 'curta' }])
    await must(call('/api/master/companies', { method: 'POST', bearer: token, body }), 400);
  const created = await must(call('/api/master/companies', { method: 'POST', bearer: token, body: { name: 'Extintores Sul', slug: 'extintores-sul', adminUser: 'dono-sul', adminPassword: 'Senha-Sul-12345' } }), 201);
  assert.equal(created.company.slug, 'extintores-sul');
  await must(call('/api/master/companies', { method: 'POST', bearer: token, body: { name: 'Repetida', slug: 'extintores-sul', adminPassword: 'Senha-Sul-12345' } }), 409);
  await must(call('/t/extintores-sul/api/login', { method: 'POST', body: { username: 'dono-sul', password: 'Senha-Sul-12345' } }));
  const r = await must(call('/api/master/companies', { bearer: token }));
  assert.deepEqual(counts(r.summary), { total: 2, active: 2, suspended: 0, archived: 0, failed: 0 });
  const sul = r.companies.find(c => c.slug === 'extintores-sul');
  assert.deepEqual([sul.is_principal, sul.stats.clients, sul.stats.services, sul.stats.adminUsername], [false, 0, 0, 'dono-sul']);
});
await test('Nomes estranhos voltam como texto puro na API (a página os mostra com textContent)', async () => {
  const name = '<img src=x onerror=alert(1)>';
  await must(call('/api/master/companies', { method: 'POST', bearer: token, body: { name, slug: 'nome-estranho', adminPassword: 'Senha-Xss-12345' } }), 201);
  const r = await call('/api/master/companies', { bearer: token });
  assert.match(r.headers.get('Content-Type'), /application\/json/); assert.equal(r.data.companies.find(c => c.slug === 'nome-estranho').name, name);
});
await test('Renomear: muda só a etiqueta da gestão; a identidade dentro da empresa continua em branco; valida o nome', async () => {
  await must(call('/api/master/companies/extintores-sul', { method: 'PATCH', bearer: token, body: { name: 'X' } }), 400);
  await must(call('/api/master/companies/extintores-sul', { method: 'PATCH', bearer: token, body: {} }), 400);
  await must(call('/api/master/companies/nao-existe', { method: 'PATCH', bearer: token, body: { name: 'Qualquer' } }), 404);
  const r = await must(call('/api/master/companies/extintores-sul', { method: 'PATCH', bearer: token, body: { name: 'Extintores do Sul Ltda' } }));
  assert.equal(r.company.name, 'Extintores do Sul Ltda');
  const sulToken = (await must(call('/t/extintores-sul/api/login', { method: 'POST', body: { username: 'dono-sul', password: 'Senha-Sul-12345' } }))).token;
  const state = await must(call('/t/extintores-sul/api/admin/state', { bearer: sulToken }));
  assert.equal((state.state || state).settings.company, '', 'o nome da gestão não vira identidade da empresa');
});
await test('Bloquear e reativar: bloqueio derruba todo acesso, mantém os dados e a principal é protegida', async () => {
  const sulToken = (await must(call('/t/extintores-sul/api/login', { method: 'POST', body: { username: 'dono-sul', password: 'Senha-Sul-12345' } }))).token;
  await must(call('/api/master/companies/extintores-sul', { method: 'PATCH', bearer: token, body: { status: 'suspended' } }));
  for (const [path, opts] of [['/t/extintores-sul/api/admin/state', { bearer: sulToken }], ['/t/extintores-sul/api/login', { method: 'POST', body: { username: 'dono-sul', password: 'Senha-Sul-12345' } }], ['/t/extintores-sul/api/capabilities', {}]])
    await must(call(path, opts), 403);
  assert.equal((await must(call('/api/master/companies', { bearer: token }))).summary.suspended, 1);
  await worker.scheduled({}, env, ctx); await new Promise(r => setTimeout(r, 50));
  assert.ok([...env.MEDIA.files.keys()].some(k => /^c\d+\/backups\//.test(k) && env.MEDIA.files.size), 'empresa bloqueada continua no backup diário');
  await must(call('/api/master/companies/protec', { method: 'PATCH', bearer: token, body: { status: 'suspended' } }), 400);
  await must(call('/api/master/companies/extintores-sul', { method: 'PATCH', bearer: token, body: { status: 'qualquer' } }), 400);
  await must(call('/api/master/companies/extintores-sul', { method: 'PATCH', bearer: token, body: { status: 'active' } }));
  const again = await must(call('/t/extintores-sul/api/login', { method: 'POST', body: { username: 'dono-sul', password: 'Senha-Sul-12345' } }));
  await must(call('/t/extintores-sul/api/admin/state', { bearer: again.token }));
  await must(call('/api/capabilities'));
});
await test('Empresa com defeito não pode ser ativada nem ter senha trocada pelo painel', async () => {
  env.DB.raw.exec("UPDATE companies SET status='failed' WHERE slug='nome-estranho'");
  await must(call('/api/master/companies/nome-estranho', { method: 'PATCH', bearer: token, body: { status: 'active' } }), 409);
  await must(call('/api/master/companies/nome-estranho/admin', { method: 'POST', bearer: token, body: { password: 'Nova-Senha-123' } }), 409);
  const r = await must(call('/api/master/companies', { bearer: token }));
  assert.equal(r.companies.find(c => c.slug === 'nome-estranho').stats, null); assert.equal(r.summary.failed, 1);
});
await test('Senha do administrador: troca, derruba sessões antigas e vale só para aquela empresa', async () => {
  const old = (await must(call('/t/extintores-sul/api/login', { method: 'POST', body: { username: 'dono-sul', password: 'Senha-Sul-12345' } }))).token;
  const principalBefore = (await must(call('/api/login', { method: 'POST', body: { username: 'admin', password: 'Senha-Principal-123' } }))).token;
  await must(call('/api/master/companies/extintores-sul/admin', { method: 'POST', bearer: token, body: { password: 'curta' } }), 400);
  await must(call('/api/master/companies/nao-existe/admin', { method: 'POST', bearer: token, body: { password: 'Nova-Senha-123' } }), 404);
  const r = await must(call('/api/master/companies/extintores-sul/admin', { method: 'POST', bearer: token, body: { password: 'Nova-Senha-123' } }));
  assert.equal(r.username, 'dono-sul');
  assert.ok([401, 403].includes((await call('/t/extintores-sul/api/admin/state', { bearer: old })).status), 'sessão antiga caiu');
  await must(call('/t/extintores-sul/api/login', { method: 'POST', body: { username: 'dono-sul', password: 'Senha-Sul-12345' } }), 401);
  await must(call('/t/extintores-sul/api/login', { method: 'POST', body: { username: 'dono-sul', password: 'Nova-Senha-123' } }));
  await must(call('/api/admin/state', { bearer: principalBefore }), 200);
  await must(call('/api/login', { method: 'POST', body: { username: 'admin', password: 'Nova-Senha-123' } }), 401);
});
await test('Credenciais: senha temporária é devolvida uma vez e usuário pode ser alterado', async () => {
  const created = await must(call('/api/master/companies', { method: 'POST', bearer: token, body: { name: 'Extintores Credencial', slug: 'extintores-credencial', adminUser: 'dono-credencial' } }), 201);
  assert.equal(created.credentials.username, 'dono-credencial'); assert.match(created.credentials.password, /^Px-[0-9a-f]{24}$/);
  const reset = await must(call('/api/master/companies/extintores-credencial/admin', { method: 'POST', bearer: token, body: { generate: true } }));
  assert.match(reset.temporaryPassword, /^Px-[0-9a-f]{24}$/);
  await must(call('/api/master/companies/extintores-credencial/admin', { method: 'PATCH', bearer: token, body: { username: 'novo-dono' } }));
  await must(call('/t/extintores-credencial/api/login', { method: 'POST', body: { username: 'novo-dono', password: reset.temporaryPassword } }));
  await must(call('/t/extintores-credencial/api/login', { method: 'POST', body: { username: 'dono-credencial', password: reset.temporaryPassword } }), 401);
});
await test('Sessão do painel: expira, é encerrada no logout e fica fora do banco das empresas', async () => {
  const fresh = await login();
  env.DB.raw.exec('UPDATE master_sessions SET expires_at=1');
  await must(call('/api/master/companies', { bearer: fresh }), 401);
  const second = await login();
  await must(call('/api/master/companies', { bearer: second }));
  await must(call('/api/master/logout', { method: 'POST', bearer: second }));
  await must(call('/api/master/companies', { bearer: second }), 401);
  const tables = env.DB.raw.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%master_sessions%'").all().map(r => r.name);
  assert.deepEqual(tables, ['master_sessions'], 'tabela compartilhada, sem cópia por empresa');
  const exported = await must(call('/api/admin/data/export', { method: 'POST', bearer: (await must(call('/api/login', { method: 'POST', body: { username: 'admin', password: 'Senha-Principal-123' } }))).token, body: {} }));
  assert.ok(exported.snapshot.tables.every(t => t.name !== 'master_sessions' && t.name !== 'companies'), 'backup da empresa não leva sessões do dono');
});
await test('Tentativas de adivinhar a chave são bloqueadas por IP', async () => {
  let blocked = false;
  for (let i = 0; i < 20 && !blocked; i++) blocked = (await call('/api/master/login', { method: 'POST', ip: '198.51.100.77', body: { key: 'tentativa-numero-' + i + '-xxxxxxxx' } })).status === 429;
  assert.ok(blocked, 'deveria bloquear depois de várias tentativas erradas');
  await must(call('/api/login', { method: 'POST', ip: '198.51.100.77', body: { username: 'admin', password: 'Senha-Principal-123' } }));
  await must(call('/api/master/login', { method: 'POST', ip: '198.51.100.77', body: { key: KEY } }), 429);
  await must(call('/api/master/login', { method: 'POST', ip: '198.51.100.88', body: { key: KEY } }));
});
await test('Rotas desconhecidas e métodos errados', async () => {
  const t = await login('203.0.113.50');
  await must(call('/api/master/outra-coisa', { bearer: t }), 404);
  await must(call('/api/master/companies', { method: 'DELETE', bearer: t }), 405);
  await must(call('/api/master/companies/protec', { method: 'DELETE', bearer: t }), 403);
  await must(call('/api/master/companies/protec/admin', { bearer: t }), 405);
  await must(call('/api/master/companies/protec/outro', { method: 'POST', bearer: t, body: {} }), 404);
});

console.error = quiet;
console.log(`\n${passed} testes passaram.`);
