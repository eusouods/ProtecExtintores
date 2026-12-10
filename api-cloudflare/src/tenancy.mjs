// Multiempresa (Etapa 1).
//
// Cada empresa tem as PRÓPRIAS tabelas e os PRÓPRIOS arquivos:
//  - Empresa 1 (principal, a original) continua usando as tabelas e os arquivos de sempre,
//    sem nenhum prefixo. Nada do que já existe é renomeado ou movido.
//  - Empresa N (N >= 2) usa tabelas "t<N>_<nome>" e arquivos "c<N>/<chave>".
//
// O resto do sistema não sabe disso: recebe um "env" já preparado para a empresa da
// requisição (ver buildTenantEnv). Como as tabelas de uma empresa nem são nomeadas nas
// consultas de outra, uma empresa não consegue ler nem gravar dados de outra, mesmo que
// exista um erro de programação em alguma consulta.

export const BASE_COMPANY_ID = 1;
export const DEFAULT_SLUG = 'protec';

// Tabelas que existem uma vez POR EMPRESA.
export const TENANT_TABLES = [
  'app_state', 'admin_auth', 'employee_auth', 'seller_auth', 'sessions', 'service_claims',
  'pix_provider_config', 'offline_receipts', 'customer_accounts', 'customer_sessions',
  'customer_addresses', 'warranty_claims', 'warranty_claim_items', 'warranty_claim_events',
  'service_reviews', 'care_audit_events', 'team_password_audit', 'system_migrations',
  'protec_data_jobs'
];
// Índices também têm nome único no banco inteiro, então também ganham prefixo.
export const TENANT_INDEXES = [
  'sessions_expiry_idx', 'service_claims_employee_idx', 'warranty_claims_customer_idx',
  'warranty_claim_items_claim_idx', 'service_reviews_status_idx', 'customer_sessions_expiry_idx',
  'customer_addresses_owner_idx'
];
// Tabelas COMPARTILHADAS por todas as empresas: o cadastro de empresas e os limitadores de
// tentativas por IP (compartilhar o limite é proposital: trocar de empresa não zera o limite).
export const GLOBAL_TABLES = ['companies', 'login_attempts', 'customer_login_attempts', 'public_track_limits'];
const SYSTEM_TABLES = ['sqlite_master', 'sqlite_sequence', 'd1_migrations', 'json_each'];
const HIDDEN_FROM_COMPANIES = new Set([...GLOBAL_TABLES, 'd1_migrations']);

const TENANT_NAMES = new Set([...TENANT_TABLES, ...TENANT_INDEXES]);
const KNOWN_NAMES = new Set([...TENANT_NAMES, ...GLOBAL_TABLES, ...SYSTEM_TABLES]);
const NAME_ALTERNATION = [...TENANT_NAMES].sort((a, b) => b.length - a.length).join('|');
const NAME_PATTERN = new RegExp('"?\\b(' + NAME_ALTERNATION + ')\\b"?', 'g');
const REFERENCE_PATTERN = /\b(?:(?<!\bDO\s+)UPDATE|FROM|JOIN|INTO|TABLE(?:\s+IF\s+(?:NOT\s+)?EXISTS)?|INDEX(?:\s+IF\s+NOT\s+EXISTS)?)\s+"?([A-Za-z_][A-Za-z0-9_]*)"?/gi;
const ON_PATTERN = /\bON\s+"?([A-Za-z_][A-Za-z0-9_]*)"?\s*\(/gi;
const PRAGMA_PATTERN = /\bPRAGMA\s+([A-Za-z_]+)\s*(?:\(\s*"?([A-Za-z_][A-Za-z0-9_]*)"?\s*\))?/gi;

export const companyPrefix = id => Number(id) === BASE_COMPANY_ID ? '' : 't' + Number(id) + '_';
export const companyMediaPrefix = id => Number(id) === BASE_COMPANY_ID ? '' : 'c' + Number(id) + '/';

function isolationError(detail) {
  console.error('Isolamento de empresa:', detail);
  return Object.assign(new Error('Falha interna. Tente novamente em instantes.'), { status: 500 });
}

// Separa o SQL em pedaços "de código" e pedaços "de texto entre aspas simples".
function splitLiterals(sql) {
  const parts = [];
  let buffer = '', i = 0;
  while (i < sql.length) {
    if (sql[i] === "'") {
      if (buffer) { parts.push({ literal: false, text: buffer }); buffer = ''; }
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === "'") { if (sql[j + 1] === "'") { j += 2; continue; } break; }
        j++;
      }
      parts.push({ literal: true, text: sql.slice(i, j + 1) });
      i = j + 1;
    } else { buffer += sql[i]; i++; }
  }
  if (buffer) parts.push({ literal: false, text: buffer });
  return parts;
}

// Confere se toda tabela citada é conhecida. Para a empresa principal uma tabela desconhecida
// só gera aviso (comportamento antigo preservado); para as demais empresas é bloqueada.
function checkReferences(code, ctx, original) {
  const unknown = [];
  for (const match of code.matchAll(REFERENCE_PATTERN)) if (!KNOWN_NAMES.has(match[1])) unknown.push(match[1]);
  for (const match of code.matchAll(ON_PATTERN)) if (match[1].toUpperCase() !== 'CONFLICT' && !KNOWN_NAMES.has(match[1])) unknown.push(match[1]);
  for (const match of code.matchAll(PRAGMA_PATTERN)) {
    if (match[1].toLowerCase() !== 'table_info' || !match[2] || !KNOWN_NAMES.has(match[2])) unknown.push('PRAGMA ' + match[1] + (match[2] ? ' ' + match[2] : ''));
  }
  if (!unknown.length) return;
  if (ctx.id === BASE_COMPANY_ID) { console.warn('Tabela fora da lista de empresas:', unknown.join(', ')); return; }
  throw isolationError('Consulta bloqueada (' + unknown.join(', ') + '): ' + original.slice(0, 160));
}

export function transformSql(sql, ctx) {
  const parts = splitLiterals(String(sql));
  const code = parts.map(p => p.literal ? "''" : p.text).join('');
  checkReferences(code, ctx, String(sql));
  const prefix = ctx.prefix;
  const text = parts.map(p => p.literal || !prefix ? p.text : p.text.replace(NAME_PATTERN, (found, name) => found.replace(name, prefix + name))).join('');
  return { sql: text, master: /\bsqlite_master\b/i.test(code) };
}

// Devolve o schema de sqlite_master visto por UMA empresa: só as tabelas dela, com o nome "limpo".
function filterMaster(rows, ctx) {
  const prefix = ctx.prefix;
  const cleaner = prefix ? new RegExp('"?\\b' + prefix + '(' + NAME_ALTERNATION + ')\\b"?', 'g') : null;
  const out = [];
  for (const row of rows || []) {
    const name = String(row.name ?? '');
    if (prefix) {
      if (!name.startsWith(prefix)) continue;
      const plain = name.slice(prefix.length);
      if (!TENANT_NAMES.has(plain) && !/^[a-z]/.test(plain)) continue;
      const copy = { ...row, name: plain };
      if (typeof row.sql === 'string') copy.sql = row.sql.replace(cleaner, (found, inner) => found.replace(prefix + inner, inner));
      if (typeof row.tbl_name === 'string' && row.tbl_name.startsWith(prefix)) copy.tbl_name = row.tbl_name.slice(prefix.length);
      out.push(copy);
    } else {
      if (/^t\d+_/.test(name) || HIDDEN_FROM_COMPANIES.has(name)) continue;
      out.push(row);
    }
  }
  return out;
}

class MasterStatement {
  constructor(inner, ctx) { this.inner = inner; this.ctx = ctx; }
  bind(...values) { return new MasterStatement(this.inner.bind(...values), this.ctx); }
  async all() { const result = await this.inner.all(); return { ...result, results: filterMaster(result.results, this.ctx) }; }
  async first(column) { const rows = filterMaster((await this.inner.all()).results, this.ctx); const row = rows[0] ?? null; return column ? row?.[column] ?? null : row; }
  async run() { return this.inner.run(); }
  async raw() { return (await this.all()).results.map(row => Object.values(row)); }
}

export function scopedDb(db, ctx) {
  return {
    prepare(sql) {
      const { sql: rewritten, master } = transformSql(sql, ctx);
      const statement = db.prepare(rewritten);
      return master ? new MasterStatement(statement, ctx) : statement;
    },
    batch(statements) { return db.batch(statements.map(s => s instanceof MasterStatement ? s.inner : s)); },
    exec(sql) { return db.exec(transformSql(sql, ctx).sql); }
  };
}

const objectInfo = (o, strip) => ({
  key: strip(o.key), size: o.size, etag: o.etag, httpEtag: o.httpEtag, uploaded: o.uploaded, version: o.version,
  httpMetadata: o.httpMetadata, customMetadata: o.customMetadata
});

// Arquivos (R2). Empresa N grava em "c<N>/...". A principal grava como sempre, mas NÃO enxerga
// os arquivos das outras empresas (por isso a listagem dela filtra "c<N>/").
export function scopedMedia(bucket, keyPrefix) {
  if (!bucket) return bucket;
  const add = key => keyPrefix + key;
  const strip = key => keyPrefix && key.startsWith(keyPrefix) ? key.slice(keyPrefix.length) : key;
  return {
    get: (key, options) => bucket.get(add(key), options),
    head: key => bucket.head(add(key)),
    put: (key, value, options) => bucket.put(add(key), value, options),
    delete: keys => bucket.delete(Array.isArray(keys) ? keys.map(add) : add(keys)),
    createMultipartUpload: (key, options) => bucket.createMultipartUpload(add(key), options),
    resumeMultipartUpload: (key, uploadId) => bucket.resumeMultipartUpload(add(key), uploadId),
    async list(options = {}) {
      const result = await bucket.list({ ...options, prefix: add(options.prefix || '') });
      const visible = result.objects.filter(o => keyPrefix ? true : !/^c\d+\//.test(o.key));
      return { ...result, objects: visible.map(o => objectInfo(o, strip)) };
    }
  };
}

export function baseCompany(env) { return { id: BASE_COMPANY_ID, slug: env.DEFAULT_COMPANY_SLUG || DEFAULT_SLUG, name: 'ProtecExtintores', status: 'active' }; }

// Monta o "env" de uma empresa. É o único lugar que decide qual banco/arquivo ela enxerga.
export function buildTenantEnv(env, company) {
  const id = Number(company.id), base = id === BASE_COMPANY_ID;
  const ctx = { id, prefix: companyPrefix(id), slug: company.slug };
  const publicBase = String(env.PUBLIC_API_URL || '').replace(/\/$/, '');
  return {
    ...env,
    DB: scopedDb(env.DB, ctx),
    MEDIA: scopedMedia(env.MEDIA, companyMediaPrefix(id)),
    PUBLIC_API_URL: base ? env.PUBLIC_API_URL : publicBase + '/t/' + company.slug,
    // A senha inicial e o usuário do administrador por variável valem só para a empresa principal.
    ADMIN_PASSWORD: base ? env.ADMIN_PASSWORD : undefined,
    ADMIN_USER: base ? env.ADMIN_USER : undefined,
    COMPANY: { id, slug: company.slug, name: company.name },
    RAW_DB: env.DB
  };
}

// ── Cadastro de empresas (tabela compartilhada) ─────────────────────────────────────────────
const COMPANIES_DDL = "CREATE TABLE IF NOT EXISTS companies(id INTEGER PRIMARY KEY AUTOINCREMENT,slug TEXT NOT NULL UNIQUE,name TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'active',created_at TEXT NOT NULL)";
const ensured = new WeakMap();

export async function ensureCompanies(env) {
  const db = env.RAW_DB || env.DB;
  if (ensured.has(db)) return ensured.get(db);
  const promise = (async () => {
    await db.prepare(COMPANIES_DDL).run();
    const base = baseCompany(env);
    await db.prepare('INSERT OR IGNORE INTO companies(id,slug,name,status,created_at) VALUES(?,?,?,?,?)').bind(base.id, base.slug, base.name, 'active', new Date().toISOString()).run();
  })().catch(error => { ensured.delete(db); throw error; });
  ensured.set(db, promise);
  return promise;
}

export async function findCompanyBySlug(env, slug) {
  await ensureCompanies(env);
  return env.DB.prepare('SELECT id,slug,name,status FROM companies WHERE slug=?').bind(slug).first();
}

export async function listCompanies(env) {
  await ensureCompanies(env);
  return (await env.DB.prepare('SELECT id,slug,name,status,created_at FROM companies ORDER BY id').all()).results;
}

// Empresas que devem ter backup diário (a principal sempre; as demais só se ativas).
export async function backupTargets(env) {
  const targets = [baseCompany(env)];
  try { for (const c of await listCompanies(env)) if (c.id !== BASE_COMPANY_ID && c.status === 'active') targets.push(c); }
  catch (error) { console.error('Lista de empresas indisponível para backup:', error); }
  return targets;
}

// ── Quem é a empresa desta requisição? ──────────────────────────────────────────────────────
// Endereço antigo (/api/..., /media/...) = empresa principal, como sempre foi.
// Endereço novo (/t/<empresa>/api/..., /t/<empresa>/media/...) = a empresa citada.
export async function resolveCompany(request, env) {
  const url = new URL(request.url);
  const match = url.pathname.match(/^\/t\/([a-z0-9][a-z0-9-]{0,40})(\/.*)?$/);
  if (!match) return { request, env: buildTenantEnv(env, baseCompany(env)) };
  const slug = match[1], rest = match[2] || '/';
  let company = slug === baseCompany(env).slug ? baseCompany(env) : await findCompanyBySlug(env, slug);
  const fail = (message, status) => ({ response: new Response(JSON.stringify({ error: message }), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } }) });
  if (!company) return fail('Empresa não encontrada.', 404);
  if (company.status === 'suspended') return fail('O acesso desta empresa está suspenso.', 403);
  if (company.status !== 'active') return fail('Empresa indisponível no momento.', 503);
  if (rest === '/' && company.id !== BASE_COMPANY_ID) {
    const site = env.SITE_URL || 'https://eusouods.github.io/ProtecExtintores/';
    return { response: Response.redirect(site + (site.includes('?') ? '&' : '?') + 'empresa=' + company.slug, 302) };
  }
  url.pathname = rest;
  return { request: new Request(url.toString(), request), env: buildTenantEnv(env, company) };
}

// ── Criação de empresa ──────────────────────────────────────────────────────────────────────
const TENANT_DDL = [
  'CREATE TABLE IF NOT EXISTS app_state (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL, updated_at TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS admin_auth (id INTEGER PRIMARY KEY CHECK (id = 1), username TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL, iterations INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS employee_auth (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, employee_id TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, hash TEXT NOT NULL, iterations INTEGER NOT NULL, created_at TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS seller_auth (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, seller_id TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, hash TEXT NOT NULL, iterations INTEGER NOT NULL, created_at TEXT NOT NULL)',
  "CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, role TEXT NOT NULL CHECK (role IN ('admin','employee','seller')), username TEXT NOT NULL, employee_id TEXT, seller_id TEXT, expires_at INTEGER NOT NULL)",
  'CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions(expires_at)',
  'CREATE TABLE IF NOT EXISTS service_claims (service_id TEXT PRIMARY KEY, employee_id TEXT NOT NULL, claimed_at TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS service_claims_employee_idx ON service_claims(employee_id)',
  'CREATE TABLE IF NOT EXISTS pix_provider_config (id INTEGER PRIMARY KEY CHECK (id = 1), config_cipher TEXT NOT NULL, config_iv TEXT NOT NULL, updated_at TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS offline_receipts (account_id TEXT NOT NULL, operation_id TEXT NOT NULL, request_hash TEXT NOT NULL, result TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (account_id, operation_id))'
];

export async function provisionCompanyTables(tenantEnv) {
  for (const ddl of TENANT_DDL) await tenantEnv.DB.prepare(ddl).run();
}

const RESERVED_SLUGS = new Set(['api', 'media', 't', 'master', 'admin', 'www', 'app', 'static', 'site', 'login', 'painel']);
const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' } });

// Endpoint de gestão de empresas, protegido por um segredo (MASTER_KEY) que só o dono do sistema
// conhece. Sem esse segredo configurado, o endpoint não existe.
export async function handleMaster(request, env, deps) {
  const url = new URL(request.url), key = env.MASTER_KEY;
  if (url.pathname !== '/api/master/companies' || !key || String(key).length < 16) return reply({ error: 'Não encontrado' }, 404);
  if (await deps.loginLimited(request, env)) return reply({ error: 'Muitas tentativas. Aguarde 15 minutos.' }, 429);
  const sent = String(request.headers.get('X-Master-Key') || '');
  if (!deps.equal(await deps.digest(sent), await deps.digest(String(key)))) return reply({ error: 'Chave de gestão inválida.' }, 401);
  await env.DB.prepare('DELETE FROM login_attempts WHERE ip_hash=?').bind(await deps.digest(request.headers.get('CF-Connecting-IP') || 'unknown')).run();

  if (request.method === 'GET') return reply({ companies: await listCompanies(env) });
  if (request.method !== 'POST') return reply({ error: 'Método não permitido' }, 405);

  const data = await request.json().catch(() => ({}));
  const name = String(data.name || '').trim(), slug = String(data.slug || '').trim().toLowerCase();
  const adminUser = String(data.adminUser || 'admin').trim(), adminPassword = String(data.adminPassword || '');
  if (name.length < 2 || name.length > 80) return reply({ error: 'Informe o nome da empresa (2 a 80 letras).' }, 400);
  if (!/^[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])$/.test(slug) || RESERVED_SLUGS.has(slug)) return reply({ error: 'Endereço inválido. Use 2 a 30 letras minúsculas, números ou hífen.' }, 400);
  if (!/^[A-Za-z0-9._-]{3,40}$/.test(adminUser)) return reply({ error: 'Usuário do administrador inválido (3 a 40 caracteres, sem espaços).' }, 400);
  if (adminPassword.length < 8) return reply({ error: 'A senha do administrador precisa ter pelo menos 8 caracteres.' }, 400);

  await ensureCompanies(env);
  let id;
  try {
    const inserted = await env.DB.prepare('INSERT INTO companies(slug,name,status,created_at) VALUES(?,?,?,?)').bind(slug, name, 'provisioning', new Date().toISOString()).run();
    id = Number(inserted.meta?.last_row_id);
    if (!id) id = (await env.DB.prepare('SELECT id FROM companies WHERE slug=?').bind(slug).first()).id;
  } catch (error) {
    if (/UNIQUE|constraint/i.test(String(error.message))) return reply({ error: 'Já existe uma empresa com esse endereço.' }, 409);
    throw error;
  }
  try {
    const tenant = buildTenantEnv(env, { id, slug, name });
    await provisionCompanyTables(tenant);
    const salt = deps.randomHex(16), hash = await deps.passHash(adminPassword, salt);
    const seed = deps.stateSeed(adminUser);
    seed.settings.company = name;
    await tenant.DB.prepare('INSERT OR IGNORE INTO admin_auth(id,username,salt,hash,iterations) VALUES(1,?,?,?,?)').bind(adminUser, salt, hash, deps.iterations).run();
    await tenant.DB.prepare('INSERT OR IGNORE INTO app_state(id,data,updated_at) VALUES(1,?,?)').bind(JSON.stringify(seed), new Date().toISOString()).run();
    await env.DB.prepare("UPDATE companies SET status='active' WHERE id=?").bind(id).run();
  } catch (error) {
    console.error('Falha ao criar empresa', slug, error);
    await env.DB.prepare("UPDATE companies SET status='failed' WHERE id=?").bind(id).run().catch(() => {});
    return reply({ error: 'Não foi possível concluir a criação da empresa. Ela ficou marcada como "failed" e não está acessível.' }, 500);
  }
  const apiBase = String(env.PUBLIC_API_URL || '').replace(/\/$/, '') + '/t/' + slug;
  return reply({ ok: true, company: { id, slug, name, status: 'active' }, apiBase, siteParam: '?empresa=' + slug }, 201);
}
