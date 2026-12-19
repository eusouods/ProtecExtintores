// Gestão de empresas (Etapas 1 e 2). Tudo aqui é protegido pela chave de gestão (segredo MASTER_KEY).
// Sem esse segredo (ou com menos de 16 caracteres) nada disto existe: toda rota responde "não encontrado".
import { BASE_COMPANY_ID, TENANT_TABLES, baseCompany, buildTenantEnv, ensureCompanies, listCompanies, provisionCompanyTables } from './tenancy.mjs';
import { panelHeaders, renderPanel } from './master-panel.mjs';
import { createDelegation, auditEvents, ensureDelegations } from './master-delegation.mjs';
import { BillingError, billingOverview, cancelInvoice, companyBillingDetail, createInvoice, createPlan, ensureBilling, getSettings, listPlans, markPaid, reconcileCompany, runBilling, saveBilling, saveSettings, updatePlan } from './billing.mjs';

const RESERVED_SLUGS = new Set(['api', 'media', 't', 'master', 'admin', 'www', 'app', 'static', 'site', 'login', 'painel']);
const SESSION_MS = 30 * 60 * 1000;
const SESSIONS_DDL = 'CREATE TABLE IF NOT EXISTS master_sessions(token_hash TEXT PRIMARY KEY,expires_at INTEGER NOT NULL)';
const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
const notFound = () => reply({ error: 'Não encontrado' }, 404);
const count = value => Array.isArray(value) ? value.length : 0;

async function startSession(env, deps) {
  await env.DB.prepare(SESSIONS_DDL).run();
  await env.DB.prepare('DELETE FROM master_sessions WHERE expires_at<?').bind(Date.now()).run();
  const token = deps.randomHex(32);
  await env.DB.prepare('INSERT INTO master_sessions(token_hash,expires_at) VALUES(?,?)').bind(await deps.digest(token), Date.now() + SESSION_MS).run();
  return token;
}

async function hasSession(env, deps, token) {
  if (!token) return false;
  await env.DB.prepare(SESSIONS_DDL).run();
  const row = await env.DB.prepare('SELECT expires_at FROM master_sessions WHERE token_hash=?').bind(await deps.digest(token)).first();
  return Boolean(row && row.expires_at > Date.now());
}

async function keyMatches(deps, sent, key) { return deps.equal(await deps.digest(String(sent || '')), await deps.digest(String(key))); }

// Quem pode chamar: o painel (token de sessão curta) ou o script (chave direto, com limite de tentativas).
async function authorize(request, env, deps) {
  const bearer = (request.headers.get('Authorization') || '').match(/^Bearer\s+([0-9a-f]{64})$/i)?.[1];
  if (bearer) return (await hasSession(env, deps, bearer.toLowerCase())) ? null : reply({ error: 'Sessão expirada.' }, 401);
  const sent = request.headers.get('X-Master-Key');
  if (!sent) return reply({ error: 'Chave de gestão necessária.' }, 401);
  if (await deps.loginLimited(request, env, 'master')) return reply({ error: 'Muitas tentativas. Aguarde 15 minutos.' }, 429);
  if (!(await keyMatches(deps, sent, env.MASTER_KEY))) return reply({ error: 'Chave de gestão inválida.' }, 401);
  await clearAttempts(request, env, deps);
  return null;
}

async function clearAttempts(request, env, deps) {
  await env.DB.prepare('DELETE FROM login_attempts WHERE ip_hash=?').bind(await deps.digest('master:' + (request.headers.get('CF-Connecting-IP') || 'unknown'))).run();
}

async function statsOf(env, company) {
  if (company.status !== 'active' && company.status !== 'suspended') return null;
  try {
    const tenant = buildTenantEnv(env, company);
    const row = await tenant.DB.prepare('SELECT data,updated_at FROM app_state WHERE id=1').first();
    if (!row) return null;
    const state = JSON.parse(row.data);
    const admin = await tenant.DB.prepare('SELECT username FROM admin_auth WHERE id=1').first();
    return { clients: count(state.clients), services: count(state.services), employees: count(state.employees), updatedAt: row.updated_at, adminUsername: admin?.username || '' };
  } catch (error) { console.error('Estatísticas indisponíveis para', company.slug, error); return null; }
}

async function overview(env) {
  const companies = await listCompanies(env), billing = await billingOverview(env, companies), out = [];
  for (const c of companies) out.push({ ...c, is_principal: c.id === BASE_COMPANY_ID, stats: await statsOf(env, c), billing: billing.perCompany.get(c.id) ?? null });
  const summary = { total: out.length, active: 0, suspended: 0, archived: 0, failed: 0, billing: billing.summary };
  for (const c of out) { if (c.status === 'active') summary.active++; else if (c.status === 'suspended') summary.suspended++; else if (c.status === 'archived') summary.archived++; else summary.failed++; }
  return { summary, today: billing.today, siteUrl: env.SITE_URL || 'https://eusouods.github.io/ProtecExtintores/', companies: out };
}

const validName = name => name.length >= 2 && name.length <= 80;
const validSlug = slug => /^[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])$/.test(slug) && !RESERVED_SLUGS.has(slug);

async function createCompany(request, env, deps) {
  const data = await request.json().catch(() => ({}));
  const name = String(data.name || '').trim(), slug = String(data.slug || '').trim().toLowerCase();
  const adminUser = String(data.adminUser || 'admin').trim();
  const generatedPassword = !String(data.adminPassword || '');
  const adminPassword = generatedPassword ? 'Px-' + deps.randomHex(12) : String(data.adminPassword);
  if (!validName(name)) return reply({ error: 'Informe o nome da empresa (2 a 80 letras).' }, 400);
  if (!validSlug(slug)) return reply({ error: 'Endereço inválido. Use 2 a 30 letras minúsculas, números ou hífen.' }, 400);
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
    // A identidade (nome, logo, CNPJ) nasce em branco: quem configura é o dono da empresa.
    await tenant.DB.prepare('INSERT OR IGNORE INTO admin_auth(id,username,salt,hash,iterations) VALUES(1,?,?,?,?)').bind(adminUser, salt, hash, deps.iterations).run();
    await tenant.DB.prepare('INSERT OR IGNORE INTO app_state(id,data,updated_at) VALUES(1,?,?)').bind(JSON.stringify(seed), new Date().toISOString()).run();
    await env.DB.prepare("UPDATE companies SET status='active' WHERE id=?").bind(id).run();
  } catch (error) {
    console.error('Falha ao criar empresa', slug, error);
    await env.DB.prepare("UPDATE companies SET status='failed' WHERE id=?").bind(id).run().catch(() => {});
    return reply({ error: 'Não foi possível concluir a criação da empresa. Ela ficou marcada como "failed" e não está acessível.' }, 500);
  }
  const apiBase = String(env.PUBLIC_API_URL || '').replace(/\/$/, '') + '/t/' + slug;
  return reply({ ok: true, company: { id, slug, name, status: 'active' }, apiBase, siteParam: '?empresa=' + slug, credentials: { username: adminUser, password: adminPassword, temporary: generatedPassword } }, 201);
}

async function updateCompany(request, env, slug) {
  await ensureCompanies(env);
  const company = await env.DB.prepare('SELECT id,slug,name,status FROM companies WHERE slug=?').bind(slug).first();
  if (!company) return reply({ error: 'Empresa não encontrada.' }, 404);
  const data = await request.json().catch(() => ({}));
  const changes = [];
  if (data.name !== undefined) {
    const name = String(data.name).trim();
    if (!validName(name)) return reply({ error: 'Informe o nome da empresa (2 a 80 letras).' }, 400);
    changes.push(['name', name]);
  }
  if (data.status !== undefined) {
    if (!['active', 'suspended', 'archived'].includes(data.status)) return reply({ error: 'Situação inválida.' }, 400);
    if (company.id === BASE_COMPANY_ID && data.status !== 'active') return reply({ error: 'A empresa principal não pode ser bloqueada.' }, 400);
    if (!['active', 'suspended', 'archived'].includes(company.status)) return reply({ error: 'Esta empresa não está pronta e não pode ser alterada.' }, 409);
    changes.push(['status', data.status]);
  }
  if (!changes.length) return reply({ error: 'Nada para alterar.' }, 400);
  if (data.status && data.status !== 'active') await ensureDelegations(env);
  const updates=changes.map(([column,value])=>env.DB.prepare('UPDATE companies SET ' + column + '=? WHERE id=?').bind(value, company.id));
  if(data.status && data.status !== 'active') updates.push(env.DB.prepare('DELETE FROM master_delegations WHERE company_id=?').bind(company.id));
  await env.DB.batch(updates);
  if (data.status !== undefined) { await ensureBilling(env); await env.DB.prepare('UPDATE company_billing SET billing_blocked=0 WHERE company_id=?').bind(company.id).run(); }
  // O nome daqui é só a etiqueta de gestão: a identidade dentro do painel é configurada pelo dono da empresa.
  const fresh = await env.DB.prepare('SELECT id,slug,name,status,created_at FROM companies WHERE id=?').bind(company.id).first();
  return reply({ ok: true, company: fresh });
}

async function resetAdminPassword(request, env, deps, slug) {
  await ensureCompanies(env);
  const company = await env.DB.prepare('SELECT id,slug,name,status FROM companies WHERE slug=?').bind(slug).first();
  if (!company) return reply({ error: 'Empresa não encontrada.' }, 404);
  if (company.status !== 'active' && company.status !== 'suspended') return reply({ error: 'Esta empresa não está pronta.' }, 409);
  const data = await request.json().catch(() => ({}));
  const generatedPassword = Boolean(data.generate) && !String(data.password || '');
  const password = generatedPassword ? 'Px-' + deps.randomHex(12) : String(data.password || '');
  if (password.length < 8 || password.length > 200) return reply({ error: 'A senha precisa ter de 8 a 200 caracteres.' }, 400);
  const tenant = buildTenantEnv(env, company.id === BASE_COMPANY_ID ? { ...baseCompany(env), name: company.name } : company);
  const admin = await tenant.DB.prepare('SELECT username FROM admin_auth WHERE id=1').first();
  if (!admin) return reply({ error: 'Esta empresa ainda não tem administrador.' }, 409);
  const salt = deps.randomHex(16), hash = await deps.passHash(password, salt);
  await tenant.DB.prepare('UPDATE admin_auth SET salt=?,hash=?,iterations=? WHERE id=1').bind(salt, hash, deps.iterations).run();
  await tenant.DB.prepare("DELETE FROM sessions WHERE role='admin'").run();
  return reply({ ok: true, username: admin.username, ...(generatedPassword ? { temporaryPassword: password } : {}) });
}

async function updateAdminUsername(request, env, deps, slug) {
  await ensureCompanies(env);
  const company = await env.DB.prepare('SELECT id,slug,name,status FROM companies WHERE slug=?').bind(slug).first();
  if (!company) return reply({ error: 'Empresa não encontrada.' }, 404);
  if (company.status !== 'active' && company.status !== 'suspended') return reply({ error: 'Esta empresa ainda não está pronta.' }, 409);
  const username = String((await request.json().catch(() => ({}))).username || '').trim();
  if (!/^[A-Za-z0-9._-]{3,40}$/.test(username)) return reply({ error: 'Usuário inválido (3 a 40 caracteres, sem espaços).' }, 400);
  const tenant = buildTenantEnv(env, company.id === BASE_COMPANY_ID ? { ...baseCompany(env), name: company.name } : company);
  const admin = await tenant.DB.prepare('SELECT username FROM admin_auth WHERE id=1').first();
  if (!admin) return reply({ error: 'Esta empresa ainda não tem administrador.' }, 409);
  await tenant.DB.prepare('UPDATE admin_auth SET username=? WHERE id=1').bind(username).run();
  const stateRow = await tenant.DB.prepare('SELECT data FROM app_state WHERE id=1').first();
  if (stateRow) { const state = JSON.parse(stateRow.data); state.settings = { ...state.settings, username }; await tenant.DB.prepare('UPDATE app_state SET data=?,updated_at=? WHERE id=1').bind(JSON.stringify(state), new Date().toISOString()).run(); }
  await tenant.DB.prepare("DELETE FROM sessions WHERE role='admin'").run();
  return reply({ ok: true, username });
}

export async function handleMaster(request, env, deps) {
  const key = env.MASTER_KEY;
  if (!key || String(key).length < 16) return notFound();
  const url = new URL(request.url), path = url.pathname.replace(/\/+$/, ''), method = request.method;

  if (path === '/api/master/painel' && method === 'GET') {
    const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))));
    return new Response(renderPanel(nonce), { status: 200, headers: panelHeaders(nonce) });
  }

  if (path === '/api/master/login' && method === 'POST') {
    if (await deps.loginLimited(request, env, 'master')) return reply({ error: 'Muitas tentativas. Aguarde 15 minutos.' }, 429);
    const data = await request.json().catch(() => ({}));
    if (!(await keyMatches(deps, data.key, key))) return reply({ error: 'Chave de gestão inválida.' }, 401);
    await clearAttempts(request, env, deps);
    return reply({ token: await startSession(env, deps), expiresInSeconds: SESSION_MS / 1000 });
  }

  const seg = path.split('/').filter(Boolean).slice(2), [first, second, third] = seg;
  const slugOk = value => /^[a-z0-9-]{1,40}$/.test(value || ''), idOk = value => /^\d{1,9}$/.test(value || '');
  if (!first || seg.length > 3) return notFound();
  const denied = await authorize(request, env, deps);
  if (denied) return denied;
  try { return await dispatch(request, env, deps, method, seg, { slugOk, idOk }); }
  catch (error) { if (error instanceof BillingError) return reply({ error: error.message }, error.status); throw error; }
}

async function findCompany(env, slug) {
  await ensureCompanies(env);
  return env.DB.prepare('SELECT id,slug,name,status FROM companies WHERE slug=?').bind(slug).first();
}
const readBody = request => request.json().catch(() => ({}));
const wrongMethod = () => reply({ error: 'Método não permitido' }, 405);

async function deleteCompany(request, env, slug) {
  const company = await findCompany(env, slug);
  if (!company) return reply({ error: 'Empresa não encontrada.' }, 404);
  if (Number(company.id) === BASE_COMPANY_ID) return reply({ error: 'A empresa principal não pode ser excluída.' }, 403);
  const body = await readBody(request);
  if (body.confirmation !== company.slug) return reply({ error: 'Digite o endereço exato da empresa para confirmar.' }, 400);
  if (!env.MEDIA) return reply({ error: 'Armazenamento indisponível. Nenhum dado foi excluído.' }, 503);
  const id = Number(company.id);
  if (!Number.isSafeInteger(id) || id <= BASE_COMPANY_ID) return reply({ error: 'Identificador inválido.' }, 400);
  await env.DB.prepare("UPDATE companies SET status='deleting' WHERE id=?").bind(id).run();
  const prefix = 'c' + id + '/';
  for (;;) {
    const page = await env.MEDIA.list({ prefix });
    if (!page.objects.length) break;
    await env.MEDIA.delete(page.objects.map(object => object.key));
  }
  await ensureBilling(env);
  const statements = TENANT_TABLES.map(table => env.DB.prepare('DROP TABLE IF EXISTS "t' + id + '_' + table + '"'));
  statements.push(env.DB.prepare('DELETE FROM billing_invoices WHERE company_id=?').bind(id));
  statements.push(env.DB.prepare('DELETE FROM company_billing WHERE company_id=?').bind(id));
  statements.push(env.DB.prepare('DELETE FROM companies WHERE id=?').bind(id));
  await env.DB.batch(statements);
  return reply({ ok: true });
}

async function dispatch(request, env, deps, method, seg, { slugOk, idOk }) {
  const [first, second, third] = seg;
  if (first === 'audit' && seg.length === 1) return method === 'GET' ? reply({ events: await auditEvents(env) }) : wrongMethod();
  if (first === 'logout' && seg.length === 1) {
    if (method !== 'POST') return wrongMethod();
    const bearer = (request.headers.get('Authorization') || '').match(/^Bearer\s+([0-9a-f]{64})$/i)?.[1];
    if (bearer) await env.DB.prepare('DELETE FROM master_sessions WHERE token_hash=?').bind(await deps.digest(bearer.toLowerCase())).run();
    return reply({ ok: true });
  }
  if (first === 'companies') {
    if (!second) { if (method === 'GET') return reply(await overview(env)); if (method === 'POST') return createCompany(request, env, deps); return wrongMethod(); }
    if (!slugOk(second)) return notFound();
    if (third === 'delegate') {
      if (method !== 'POST') return wrongMethod();
      const company = await findCompany(env, second);
      if (!company) return reply({error:'Empresa não encontrada.'},404);
      const result = await createDelegation(request, env, deps, company);
      return result.error ? reply({error:result.error},result.status) : reply(result);
    }
    if (!third) {
      if (method === 'PATCH') return updateCompany(request, env, second);
      if (method === 'DELETE') return deleteCompany(request, env, second);
      return wrongMethod();
    }
    if (third === 'admin') {
      if (method === 'POST') return resetAdminPassword(request, env, deps, second);
      if (method === 'PATCH') return updateAdminUsername(request, env, deps, second);
      return wrongMethod();
    }
    if (third === 'billing') {
      const company = await findCompany(env, second);
      if (!company) return reply({ error: 'Empresa não encontrada.' }, 404);
      if (method === 'GET') return reply(await companyBillingDetail(env, company));
      if (method === 'PUT') { const saved = await saveBilling(env, company.id, await readBody(request)); const change = await reconcileCompany(env, company.id); return reply({ ok: true, billing: saved, change }); }
      return wrongMethod();
    }
    if (third === 'invoices') {
      if (method !== 'POST') return wrongMethod();
      const company = await findCompany(env, second);
      if (!company) return reply({ error: 'Empresa não encontrada.' }, 404);
      return reply({ ok: true, invoice: await createInvoice(env, company, await readBody(request)) }, 201);
    }
    return notFound();
  }
  if (first === 'plans') {
    if (!second) { if (method === 'GET') return reply({ plans: await listPlans(env) }); if (method === 'POST') return reply({ ok: true, plan: await createPlan(env, await readBody(request)) }, 201); return wrongMethod(); }
    if (!idOk(second) || third) return notFound();
    return method === 'PATCH' ? reply({ ok: true, plan: await updatePlan(env, Number(second), await readBody(request)) }) : wrongMethod();
  }
  if (first === 'invoices' && idOk(second) && (third === 'pay' || third === 'cancel')) {
    if (method !== 'POST') return wrongMethod();
    const id = Number(second);
    const invoice = third === 'pay' ? await markPaid(env, id, await readBody(request)) : await cancelInvoice(env, id);
    const change = await reconcileCompany(env, invoice.companyId);
    return reply({ ok: true, invoice, change });
  }
  if (first === 'settings' && !second) {
    if (method === 'GET') return reply(await getSettings(env));
    if (method === 'PUT') return reply({ ok: true, settings: await saveSettings(env, await readBody(request)) });
    return wrongMethod();
  }
  if (first === 'billing' && second === 'run' && !third) return method === 'POST' ? reply({ ok: true, ...(await runBilling(env)) }) : wrongMethod();
  return notFound();
}
