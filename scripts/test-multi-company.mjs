// Teste de isolamento entre empresas. Roda o Worker de verdade, em memória, sem internet e sem
// tocar em nenhum banco real:  node scripts/test-multi-company.mjs
// (precisa do Node 22.13+ e de "npm install" dentro de api-cloudflare)
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import worker from '../api-cloudflare/src/index.js';
import { transformSql, buildTenantEnv, baseCompany } from '../api-cloudflare/src/tenancy.mjs';

// ── banco D1 de mentira (SQLite em memória) ─────────────────────────────────────────────────
function makeD1(skip = []) {
  const db = new DatabaseSync(':memory:');
  // Aplica as migrações reais, na ordem, como o comando de produção faria.
  const dir = new URL('../api-cloudflare/migrations/', import.meta.url);
  for (const file of readdirSync(dir).filter(f => f.endsWith('.sql') && !skip.includes(f)).sort()) db.exec(readFileSync(new URL(file, dir), 'utf8'));
  const reads = /^\s*(select|pragma|with)/i;
  class Statement {
    constructor(sql, args = []) { this.sql = sql; this.args = args; }
    bind(...args) { return new Statement(this.sql, args); }
    async first(column) { const row = db.prepare(this.sql).get(...this.args); const plain = row ? { ...row } : null; return column ? plain?.[column] ?? null : plain; }
    async all() { return { success: true, meta: {}, results: db.prepare(this.sql).all(...this.args).map(r => ({ ...r })) }; }
    async run() { const r = db.prepare(this.sql).run(...this.args); return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; }
  }
  return {
    raw: db,
    prepare: sql => new Statement(sql),
    async batch(statements) {
      db.exec('BEGIN');
      try {
        const out = [];
        for (const s of statements) out.push(reads.test(s.sql) ? await s.all() : await s.run());
        db.exec('COMMIT');
        return out;
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    },
    async exec(sql) { db.exec(sql); }
  };
}

// ── armazenamento R2 de mentira ─────────────────────────────────────────────────────────────
function makeR2() {
  const files = new Map();
  const toBytes = async v => typeof v === 'string' ? new TextEncoder().encode(v) : v instanceof Uint8Array ? v : new Uint8Array(await new Response(v).arrayBuffer());
  const view = (key, e) => ({
    key, size: e.bytes.length, etag: 'e', httpEtag: '"e"', uploaded: e.uploaded, version: '1', httpMetadata: e.httpMetadata, customMetadata: e.customMetadata,
    body: new Blob([e.bytes]).stream(), arrayBuffer: async () => e.bytes.slice().buffer, text: async () => new TextDecoder().decode(e.bytes), json: async () => JSON.parse(new TextDecoder().decode(e.bytes)),
    writeHttpMetadata(headers) { if (e.httpMetadata?.contentType) headers.set('Content-Type', e.httpMetadata.contentType); }
  });
  return {
    files,
    async put(key, value, options = {}) { files.set(key, { bytes: await toBytes(value), httpMetadata: options.httpMetadata || {}, customMetadata: options.customMetadata || {}, uploaded: new Date() }); return view(key, files.get(key)); },
    async get(key) { const e = files.get(key); return e ? view(key, e) : null; },
    async head(key) { const e = files.get(key); return e ? view(key, e) : null; },
    async delete(keys) { for (const k of Array.isArray(keys) ? keys : [keys]) files.delete(k); },
    async list({ prefix = '', limit = 1000, cursor } = {}) {
      const keys = [...files.keys()].filter(k => k.startsWith(prefix)).sort(), start = cursor ? Number(cursor) : 0, slice = keys.slice(start, start + limit);
      return { objects: slice.map(k => view(k, files.get(k))), truncated: start + limit < keys.length, cursor: String(start + limit) };
    }
  };
}

const MASTER = 'chave-de-gestao-de-teste-123456';
const env = { DB: makeD1(), MEDIA: makeR2(), ADMIN_USER: 'admin', ADMIN_PASSWORD: 'Senha-Principal-123', PUBLIC_API_URL: 'https://api.teste', ALLOWED_ORIGIN: '', MASTER_KEY: MASTER };
const ctx = { waitUntil: p => p };

async function call(path, { method = 'GET', body, token, headers = {} } = {}) {
  const response = await worker.fetch(new Request('https://api.teste' + path, {
    method, headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.7', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  }), env, ctx);
  const type = response.headers.get('Content-Type') || '';
  return { status: response.status, data: type.includes('json') ? await response.json() : await response.arrayBuffer(), headers: response.headers };
}
const denied = async promise => { const r = await promise; assert.ok([401, 403].includes(r.status), 'deveria negar, mas respondeu ' + r.status + ' ' + JSON.stringify(r.data)); };
const must = async (promise, status = 200) => { const r = await promise; assert.equal(r.status, status, JSON.stringify(r.data)); return r.data; };
let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log('ok -', name); };

// ── 1. camada de SQL (sem banco) ────────────────────────────────────────────────────────────
const two = { id: 2, prefix: 't2_', slug: 'b' }, one = { id: 1, prefix: '', slug: 'protec' };
await test('SQL: empresa 2 recebe prefixo nas tabelas e nos índices, e textos entre aspas não mudam', () => {
  assert.equal(transformSql("SELECT data FROM app_state WHERE id=1 AND note='sessions app_state'", two).sql, "SELECT data FROM t2_app_state WHERE id=1 AND note='sessions app_state'");
  assert.equal(transformSql('CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions(expires_at)', two).sql, 'CREATE INDEX IF NOT EXISTS t2_sessions_expiry_idx ON t2_sessions(expires_at)');
  assert.equal(transformSql('SELECT * FROM "customer_sessions"', two).sql, 'SELECT * FROM "t2_customer_sessions"');
  assert.equal(transformSql('INSERT INTO sessions(token_hash) VALUES(?) ON CONFLICT(token_hash) DO UPDATE SET role=excluded.role', two).sql, 'INSERT INTO t2_sessions(token_hash) VALUES(?) ON CONFLICT(token_hash) DO UPDATE SET role=excluded.role');
  assert.equal(transformSql('SELECT * FROM login_attempts', two).sql, 'SELECT * FROM login_attempts', 'tabelas compartilhadas não mudam');
  assert.equal(transformSql('SELECT data FROM app_state WHERE id=1', one).sql, 'SELECT data FROM app_state WHERE id=1', 'empresa principal não muda');
});
await test('SQL: tabela desconhecida é bloqueada nas outras empresas', () => {
  assert.throws(() => transformSql('SELECT * FROM tabela_misteriosa', two), /Falha interna/);
  assert.throws(() => transformSql('PRAGMA journal_mode', two), /Falha interna/);
  assert.doesNotThrow(() => transformSql('SELECT * FROM tabela_misteriosa', one));
});

const isolationNotes = [];
const originalWarn = console.warn, originalError = console.error;
const note = (...a) => { const text = a.join(' '); if (!/ExperimentalWarning/.test(text)) isolationNotes.push(text); }; // o aviso do SQLite de teste vem do próprio Node
console.warn = note;
console.error = note;

// ── 2. empresa principal continua igual ─────────────────────────────────────────────────────
let baseToken;
await test('Empresa principal: login antigo (/api/login) continua funcionando', async () => {
  const r = await must(call('/api/login', { method: 'POST', body: { username: 'admin', password: 'Senha-Principal-123' } }));
  baseToken = r.token; assert.ok(baseToken);
  await must(call('/api/admin/state', { token: baseToken }));
});
await test('Empresa principal: o mesmo login funciona também por /t/protec', async () => {
  const r = await must(call('/t/protec/api/login', { method: 'POST', body: { username: 'admin', password: 'Senha-Principal-123' } }));
  assert.ok(r.token);
});

// ── 3. criar empresas ───────────────────────────────────────────────────────────────────────
await test('Gestão: sem a chave, ou com chave errada, não cria empresa', async () => {
  await must(call('/api/master/companies', { method: 'POST', body: { name: 'X', slug: 'xx', adminPassword: '12345678' } }), 401);
  await must(call('/api/master/companies', { method: 'POST', headers: { 'X-Master-Key': 'errada' }, body: { name: 'X', slug: 'xx', adminPassword: '12345678' } }), 401);
  const sem = await worker.fetch(new Request('https://api.teste/api/master/companies'), { ...env, MASTER_KEY: undefined }, ctx);
  assert.equal(sem.status, 404, 'sem MASTER_KEY configurada o endpoint não existe');
});
const master = { 'X-Master-Key': MASTER };
await test('Gestão: valida nome, endereço e senha', async () => {
  for (const body of [{ name: 'A', slug: 'bb', adminPassword: '12345678' }, { name: 'Empresa', slug: 'API', adminPassword: '12345678' }, { name: 'Empresa', slug: 'media', adminPassword: '12345678' }, { name: 'Empresa', slug: 'a b', adminPassword: '12345678' }, { name: 'Empresa', slug: 'boa', adminPassword: 'curta' }])
    await must(call('/api/master/companies', { method: 'POST', headers: master, body }), 400);
});
await test('Gestão: cria as empresas B e C', async () => {
  const b = await must(call('/api/master/companies', { method: 'POST', headers: master, body: { name: 'Extintores B', slug: 'empresa-b', adminUser: 'dono-b', adminPassword: 'Senha-B-12345' } }), 201);
  assert.equal(b.company.slug, 'empresa-b'); assert.equal(b.apiBase, 'https://api.teste/t/empresa-b');
  await must(call('/api/master/companies', { method: 'POST', headers: master, body: { name: 'Extintores C', slug: 'empresa-c', adminUser: 'dono-c', adminPassword: 'Senha-C-12345' } }), 201);
  await must(call('/api/master/companies', { method: 'POST', headers: master, body: { name: 'Outra B', slug: 'empresa-b', adminPassword: 'Senha-B-12345' } }), 409);
  const list = await must(call('/api/master/companies', { headers: master }));
  assert.deepEqual(list.companies.map(c => c.slug), ['protec', 'empresa-b', 'empresa-c']);
});

// ── 4. login e sessões ──────────────────────────────────────────────────────────────────────
let tokenB, tokenC;
await test('Login: cada administrador entra só na própria empresa', async () => {
  tokenB = (await must(call('/t/empresa-b/api/login', { method: 'POST', body: { username: 'dono-b', password: 'Senha-B-12345' } }))).token;
  tokenC = (await must(call('/t/empresa-c/api/login', { method: 'POST', body: { username: 'dono-c', password: 'Senha-C-12345' } }))).token;
  await must(call('/t/empresa-b/api/login', { method: 'POST', body: { username: 'admin', password: 'Senha-Principal-123' } }), 401);
  await must(call('/t/empresa-b/api/login', { method: 'POST', body: { username: 'dono-c', password: 'Senha-C-12345' } }), 401);
  await must(call('/api/login', { method: 'POST', body: { username: 'dono-b', password: 'Senha-B-12345' } }), 401);
});
await test('Sessão: o token de uma empresa não vale em outra', async () => {
  await must(call('/t/empresa-b/api/admin/state', { token: tokenB }));
  for (const [path, token] of [['/api/admin/state', tokenB], ['/t/empresa-c/api/admin/state', tokenB], ['/t/empresa-b/api/admin/state', baseToken], ['/t/empresa-b/api/admin/state', tokenC], ['/t/protec/api/admin/state', tokenC]])
    await denied(call(path, { token }));
});
await test('Empresa inexistente, suspensa ou com defeito', async () => {
  await must(call('/t/nao-existe/api/capabilities'), 404);
  env.DB.raw.exec("UPDATE companies SET status='suspended' WHERE slug='empresa-c'");
  await must(call('/t/empresa-c/api/capabilities'), 403);
  env.DB.raw.exec("UPDATE companies SET status='failed' WHERE slug='empresa-c'");
  await must(call('/t/empresa-c/api/capabilities'), 503);
  env.DB.raw.exec("UPDATE companies SET status='active' WHERE slug='empresa-c'");
  await must(call('/t/empresa-c/api/capabilities'));
});

// ── 5. dados ────────────────────────────────────────────────────────────────────────────────
const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
async function saveClient(path, token, clientName, withImage) {
  const state = await must(call(path + '/api/admin/state', { token }));
  const doc = state.state || state;
  doc.clients = [...(doc.clients || []), { id: 'cli-' + clientName, name: clientName, phone: '', address: '', createdAt: new Date().toISOString() }];
  if (withImage) doc.products[0].image = pixel;
  const saved = await must(call(path + '/api/admin/state', { method: 'PUT', token, body: state.state ? { ...state, state: doc } : doc }));
  return saved;
}
const names = async (path, token) => { const s = await must(call(path + '/api/admin/state', { token })); return ((s.state || s).clients || []).map(c => c.name); };
const stateOf = async (path, token) => { const s = await must(call(path + '/api/admin/state', { token })); return s.state || s; };
await test('Dados: cada empresa vê só os próprios clientes e o próprio nome', async () => {
  await saveClient('', baseToken, 'Cliente da Principal', true);
  await saveClient('/t/empresa-b', tokenB, 'Cliente da B', true);
  await saveClient('/t/empresa-c', tokenC, 'Cliente da C', false);
  assert.deepEqual(await names('', baseToken), ['Cliente da Principal']);
  assert.deepEqual(await names('/t/empresa-b', tokenB), ['Cliente da B']);
  assert.deepEqual(await names('/t/empresa-c', tokenC), ['Cliente da C']);
  assert.equal((await stateOf('/t/empresa-b', tokenB)).settings.company, 'Extintores B');
  assert.equal((await stateOf('/t/empresa-c', tokenC)).settings.company, 'Extintores C');
  assert.equal((await stateOf('', baseToken)).settings.company, 'ProtecExtintores');
});
await test('Dados: tabelas separadas de fato no banco', () => {
  const rows = sql => env.DB.raw.prepare(sql).all();
  for (const n of ['t2_app_state', 't3_app_state', 'app_state']) assert.ok(rows(`SELECT name FROM sqlite_master WHERE name='${n}'`).length, n);
  assert.equal(rows('SELECT * FROM app_state').length, 1);
  assert.match(rows('SELECT data FROM t2_app_state')[0].data, /Cliente da B/);
  assert.doesNotMatch(rows('SELECT data FROM app_state')[0].data, /Cliente da B|Cliente da C/);
  assert.doesNotMatch(rows('SELECT data FROM t3_app_state')[0].data, /Cliente da B|Cliente da Principal/);
});
await test('Funcionários: usuário de mesmo nome pode existir em duas empresas, sem se misturar', async () => {
  for (const [path, token, pw] of [['', baseToken, 'Func-Principal-1'], ['/t/empresa-b', tokenB, 'Func-B-1234567']]) {
    const state = await must(call(path + '/api/admin/state', { token })), doc = state.state || state;
    doc.employees = [...(doc.employees || []), { id: 'emp-maria', name: 'Maria', phone: '', role: 'Técnica' }];
    await must(call(path + '/api/admin/state', { method: 'PUT', token, body: state.state ? { ...state, state: doc } : doc }));
    await must(call(path + '/api/admin/users', { method: 'POST', token, body: { employeeId: 'emp-maria', username: 'maria', password: pw } }), 201);
  }
  const a = await must(call('/api/login', { method: 'POST', body: { username: 'maria', password: 'Func-Principal-1' } }));
  const b = await must(call('/t/empresa-b/api/login', { method: 'POST', body: { username: 'maria', password: 'Func-B-1234567' } }));
  assert.ok(a.token && b.token);
  await must(call('/t/empresa-b/api/login', { method: 'POST', body: { username: 'maria', password: 'Func-Principal-1' } }), 401);
  await must(call('/api/login', { method: 'POST', body: { username: 'maria', password: 'Func-B-1234567' } }), 401);
});

// ── 6. arquivos ─────────────────────────────────────────────────────────────────────────────
await test('Arquivos: imagem de uma empresa só abre pelo endereço dela e fica em pasta própria', async () => {
  const urlOf = async (path, token) => (await stateOf(path, token)).products[0].image;
  const principal = await urlOf('', baseToken), b = await urlOf('/t/empresa-b', tokenB);
  assert.match(principal, /^https:\/\/api\.teste\/media\/[0-9a-f-]+\.png$/);
  assert.match(b, /^https:\/\/api\.teste\/t\/empresa-b\/media\/[0-9a-f-]+\.png$/);
  const pathOf = url => new URL(url).pathname;
  assert.equal((await call(pathOf(principal))).status, 200);
  assert.equal((await call(pathOf(b))).status, 200);
  const keyB = pathOf(b).split('/media/')[1];
  assert.equal((await call('/media/' + keyB)).status, 404, 'a principal não abre arquivo da B');
  assert.equal((await call('/t/empresa-c/media/' + keyB)).status, 404, 'a C não abre arquivo da B');
  const keys = [...env.MEDIA.files.keys()];
  assert.ok(keys.includes('c2/' + keyB)); assert.ok(!keys.includes(keyB));
  assert.ok(keys.some(k => /^[0-9a-f-]+\.png$/.test(k)), 'arquivo da principal segue sem prefixo');
});
await test('Arquivos: área privada e backups nunca são servidos', async () => {
  await env.MEDIA.put('c2/private-data/x.json', '{}'); await env.MEDIA.put('c2/backups/y.json', '{}');
  for (const p of ['/t/empresa-b/media/private-data/x.json', '/t/empresa-b/media/backups/y.json', '/media/private-data/x.json']) assert.ok([403, 404].includes((await call(p)).status), p);
});
await test('Arquivos: listagem da principal não enxerga arquivos das outras (e vice-versa)', async () => {
  const baseEnv = buildTenantEnv(env, baseCompany(env)), bEnv = buildTenantEnv(env, { id: 2, slug: 'empresa-b', name: 'B' });
  const listBase = (await baseEnv.MEDIA.list({ limit: 1000 })).objects.map(o => o.key), listB = (await bEnv.MEDIA.list({ limit: 1000 })).objects.map(o => o.key);
  assert.ok(listBase.length && listBase.every(k => !/^c\d+\//.test(k)));
  assert.ok(listB.length && listB.every(k => !/^c\d+\//.test(k)) && listB.some(k => k.startsWith('private-data/')));
  assert.ok(!listB.some(k => listBase.includes(k) && !k.startsWith('private-data/') && !k.startsWith('backups/')), 'listas não se cruzam');
});

// ── 7. cadastro de clientes da loja e backup/restauração ────────────────────────────────────
await test('Clientes da loja: conta criada numa empresa não existe na outra', async () => {
  const body = { name: 'Joana', email: 'joana@exemplo.com', password: 'Cliente-12345' };
  await must(call('/t/empresa-b/api/customer/register', { method: 'POST', body }), 201);
  await must(call('/t/empresa-b/api/customer/login', { method: 'POST', body: { email: body.email, password: body.password } }));
  await must(call('/api/customer/login', { method: 'POST', body: { email: body.email, password: body.password } }), 401);
  await must(call('/t/empresa-c/api/customer/login', { method: 'POST', body: { email: body.email, password: body.password } }), 401);
});
await test('Backup diário: uma cópia por empresa ativa, cada uma na própria pasta', async () => {
  await worker.scheduled({}, env, ctx);
  await new Promise(r => setTimeout(r, 50));
  const keys = [...env.MEDIA.files.keys()].filter(k => /backups\/estado-/.test(k));
  assert.ok(keys.some(k => k.startsWith('backups/')), 'principal'); assert.ok(keys.some(k => k.startsWith('c2/backups/')), 'B'); assert.ok(keys.some(k => k.startsWith('c3/backups/')), 'C');
  const own = JSON.parse(new TextDecoder().decode(env.MEDIA.files.get(keys.find(k => k.startsWith('c2/backups/'))).bytes));
  assert.match(JSON.stringify(own), /Cliente da B/); assert.doesNotMatch(JSON.stringify(own), /Cliente da Principal|Cliente da C/);
});

// ── 8. exportar, resetar e restaurar (percorrem TODAS as tabelas da empresa) ─────────────────
const data = (path, action, token, options = {}) => call(path + '/api/admin/data/' + action, { token, ...options });
await test('Exportar: o backup de cada empresa traz só as tabelas, linhas e arquivos dela', async () => {
  const exportB = await must(data('/t/empresa-b', 'export', tokenB, { method: 'POST', body: {} }));
  const exportBase = await must(data('', 'export', baseToken, { method: 'POST', body: {} }));
  for (const snap of [exportB.snapshot, exportBase.snapshot]) {
    const tables = snap.tables.map(t => t.name);
    assert.ok(tables.includes('employee_auth') && tables.includes('admin_auth'), 'tabelas da empresa presentes');
    assert.ok(tables.every(n => !/^t\d+_/.test(n) && n !== 'companies'), 'sem prefixo e sem cadastro de empresas: ' + tables.join(','));
    assert.ok(snap.tables.every(t => !/\bt\d+_/.test(t.sql)), 'schema sem prefixo');
  }
  assert.match(JSON.stringify(exportB.snapshot.state), /Cliente da B/); assert.doesNotMatch(JSON.stringify(exportB.snapshot), /Cliente da Principal|Cliente da C/);
  assert.doesNotMatch(JSON.stringify(exportBase.snapshot), /Cliente da B|Cliente da C|dono-b|dono-c/);
  assert.equal(exportB.snapshot.tables.find(t => t.name === 'admin_auth').rows[0].username, 'dono-b');
  assert.equal(exportBase.snapshot.tables.find(t => t.name === 'admin_auth').rows[0].username, 'admin');
  const mediaB = exportB.snapshot.media.map(m => m.key), mediaBase = exportBase.snapshot.media.map(m => m.key);
  assert.ok(mediaB.length === 1 && mediaBase.length === 1 && mediaB[0] !== mediaBase[0] && mediaB.every(k => !/^c\d+\//.test(k)));
});
await test('Reset de uma empresa não toca nas outras (nem nos clientes da loja delas)', async () => {
  await must(call('/api/customer/register', { method: 'POST', body: { name: 'Cliente Principal', email: 'principal@exemplo.com', password: 'Cliente-12345' } }), 201);
  await must(call('/t/empresa-c/api/customer/register', { method: 'POST', body: { name: 'Cliente C', email: 'c@exemplo.com', password: 'Cliente-12345' } }), 201);
  const exp = await must(data('/t/empresa-b', 'export', tokenB, { method: 'POST', body: {} }));
  await must(data('/t/empresa-b', 'export/finish', tokenB, { method: 'POST', body: { backupId: exp.backupId, databaseHash: exp.databaseHash } }));
  await must(data('/t/empresa-b', 'reset', tokenB, { method: 'POST', body: { currentPassword: 'Senha-B-12345', resetScope: 'clients-services-powder', confirmation: 'RESETAR CLIENTES SERVICOS E PO', backupId: exp.backupId, databaseHash: exp.databaseHash } }));
  assert.deepEqual(await names('/t/empresa-b', tokenB), []);
  assert.deepEqual((await names('', baseToken)).sort(), ['Cliente Principal', 'Cliente da Principal']);
  assert.deepEqual((await names('/t/empresa-c', tokenC)).sort(), ['Cliente C', 'Cliente da C']);
  await must(call('/t/empresa-b/api/customer/login', { method: 'POST', body: { email: 'joana@exemplo.com', password: 'Cliente-12345' } }), 401);
  await must(call('/api/customer/login', { method: 'POST', body: { email: 'principal@exemplo.com', password: 'Cliente-12345' } }));
  await must(call('/t/empresa-c/api/customer/login', { method: 'POST', body: { email: 'c@exemplo.com', password: 'Cliente-12345' } }));
});
await test('Restaurar: o backup da empresa C volta só para a C', async () => {
  const exp = await must(data('/t/empresa-c', 'export', tokenC, { method: 'POST', body: {} }));
  await saveClient('/t/empresa-c', tokenC, 'Cliente Extra da C', false);
  assert.ok((await names('/t/empresa-c', tokenC)).includes('Cliente Extra da C'));
  const prepared = await must(data('/t/empresa-c', 'restore/prepare', tokenC, { method: 'POST', body: exp.snapshot }));
  const done = await must(data('/t/empresa-c', 'restore/commit', tokenC, { method: 'POST', body: { jobId: prepared.jobId, currentPassword: 'Senha-C-12345', confirmation: 'RESTAURAR BACKUP' } }));
  assert.equal(done.ok, true);
  const again = await must(call('/t/empresa-c/api/login', { method: 'POST', body: { username: 'dono-c', password: 'Senha-C-12345' } }));
  assert.deepEqual((await names('/t/empresa-c', again.token)).sort(), ['Cliente C', 'Cliente da C'], 'C voltou ao momento do backup');
  assert.deepEqual((await names('', baseToken)).sort(), ['Cliente Principal', 'Cliente da Principal'], 'principal intacta');
  assert.deepEqual(await names('/t/empresa-b', tokenB), [], 'B intacta');
  await must(call('/api/customer/login', { method: 'POST', body: { email: 'principal@exemplo.com', password: 'Cliente-12345' } }));
  await must(call('/t/empresa-c/api/customer/login', { method: 'POST', body: { email: 'c@exemplo.com', password: 'Cliente-12345' } }));
});

// ── 9. publicar a API antes de aplicar a migração 0006 não pode derrubar a empresa principal ──
await test('Sem a migração 0006: a empresa principal funciona e o cadastro de empresas é criado sozinho', async () => {
  const old = { ...env, DB: makeD1(['0006_companies.sql']), MEDIA: makeR2() };
  const hit = async (path, options = {}) => worker.fetch(new Request('https://api.teste' + path, { headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }, ...options }), old, ctx);
  const login = await hit('/api/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'Senha-Principal-123' }) });
  assert.equal(login.status, 200);
  assert.equal(old.DB.raw.prepare("SELECT name FROM sqlite_master WHERE name='companies'").all().length, 0, 'nada de empresas foi tocado');
  await worker.scheduled({}, old, ctx); await new Promise(r => setTimeout(r, 50));
  assert.ok([...old.MEDIA.files.keys()].some(k => k.startsWith('backups/estado-')), 'backup da principal funcionou');
  assert.equal(old.DB.raw.prepare('SELECT slug FROM companies').all()[0].slug, 'protec', 'cadastro criado e preenchido sozinho');
});

console.warn = originalWarn; console.error = originalError;
assert.deepEqual(isolationNotes, [], 'Nenhuma consulta fora da lista de tabelas nem erro interno durante os fluxos reais:\n' + isolationNotes.join('\n'));
passed++; console.log('ok - Nenhum aviso de isolamento nem erro interno em todos os fluxos acima');
console.log(`\n${passed} testes passaram.`);
