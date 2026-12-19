// Cobrança do aluguel (Etapa 3). Tudo aqui é COMPARTILHADO entre empresas e só é acessado pelo dono
// do sistema (painel de gestão): planos, dados de cobrança de cada empresa e as cobranças mensais.
//
// Como funciona, em resumo:
//  - Você cadastra planos (nome e valor mensal) e escolhe o plano, o dia de vencimento, os dias de
//    tolerância e o período de teste de cada empresa.
//  - Uma rotina diária (e o botão "Atualizar cobranças") cria a cobrança do mês 7 dias antes do
//    vencimento, uma só por empresa e por mês.
//  - Você registra o pagamento quando o dinheiro cair no seu banco.
//  - Passada a tolerância, a empresa é bloqueada sozinha (se a opção estiver ligada) e é liberada
//    assim que a cobrança atrasada for paga ou cancelada.
import { BASE_COMPANY_ID, listCompanies } from './tenancy.mjs';
import { ensureDelegations } from './master-delegation.mjs';

export const BILLING_DDL = [
  'CREATE TABLE IF NOT EXISTS billing_plans(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL UNIQUE COLLATE NOCASE,price_cents INTEGER NOT NULL CHECK(price_cents>=0),active INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS company_billing(company_id INTEGER PRIMARY KEY,plan_id INTEGER,due_day INTEGER NOT NULL DEFAULT 10,grace_days INTEGER NOT NULL DEFAULT 5,auto_block INTEGER NOT NULL DEFAULT 1,trial_ends_at TEXT,started_at TEXT NOT NULL,billing_blocked INTEGER NOT NULL DEFAULT 0)',
  "CREATE TABLE IF NOT EXISTS billing_invoices(id INTEGER PRIMARY KEY AUTOINCREMENT,company_id INTEGER NOT NULL,reference TEXT NOT NULL,due_date TEXT NOT NULL,amount_cents INTEGER NOT NULL,plan_name TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'open',paid_at TEXT,method TEXT,note TEXT,created_at TEXT NOT NULL,UNIQUE(company_id,reference))",
  'CREATE INDEX IF NOT EXISTS billing_invoices_status_idx ON billing_invoices(status,due_date)',
  'CREATE TABLE IF NOT EXISTS master_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL)'
];

export class BillingError extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
const fail = (message, status) => { throw new BillingError(message, status); };

const ensured = new WeakMap();
export async function ensureBilling(env) {
  const db = env.RAW_DB || env.DB;
  if (ensured.has(db)) return ensured.get(db);
  const promise = (async () => { for (const ddl of BILLING_DDL) await db.prepare(ddl).run(); })().catch(error => { ensured.delete(db); throw error; });
  ensured.set(db, promise);
  return promise;
}

// ── datas (sempre no horário de Brasília, em texto AAAA-MM-DD) ─────────────────────────────
const pad = n => String(n).padStart(2, '0');
export const todayBR = (now = Date.now()) => new Date(now - 3 * 3600 * 1000).toISOString().slice(0, 10);
export function parseDay(text) {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const date = new Date(text + 'T00:00:00Z');
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text ? null : date;
}
export function addDays(text, days) { const date = parseDay(text); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10); }
export const diffDays = (later, earlier) => Math.round((parseDay(later) - parseDay(earlier)) / 86400000);
export const nextMonth = reference => { const [y, m] = reference.split('-').map(Number); return m === 12 ? (y + 1) + '-01' : y + '-' + pad(m + 1); };
export const dueDateFor = (reference, day) => reference + '-' + pad(day);
const validReference = text => typeof text === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(text);
const wholeNumber = (value, min, max, label) => {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (!Number.isInteger(number) || number < min || number > max) fail(label + ' inválido (de ' + min + ' a ' + max + ').');
  return number;
};

// ── planos ──────────────────────────────────────────────────────────────────────────────────
export async function listPlans(env) {
  await ensureBilling(env);
  return (await env.DB.prepare('SELECT id,name,price_cents,active,created_at FROM billing_plans ORDER BY active DESC,price_cents,name').all()).results.map(p => ({ ...p, active: Boolean(p.active) }));
}
const cleanPlanName = name => { const text = String(name ?? '').trim(); if (text.length < 2 || text.length > 60) fail('Informe o nome do plano (2 a 60 letras).'); return text; };
const uniqueViolation = error => /UNIQUE|constraint/i.test(String(error && error.message));

export async function createPlan(env, data) {
  await ensureBilling(env);
  const name = cleanPlanName(data.name), price = wholeNumber(data.priceCents, 0, 100000000, 'Valor');
  try { await env.DB.prepare('INSERT INTO billing_plans(name,price_cents,active,created_at) VALUES(?,?,1,?)').bind(name, price, new Date().toISOString()).run(); }
  catch (error) { if (uniqueViolation(error)) fail('Já existe um plano com esse nome.', 409); throw error; }
  const row = await env.DB.prepare('SELECT id,name,price_cents,active,created_at FROM billing_plans WHERE name=?').bind(name).first();
  return { ...row, active: Boolean(row.active) };
}

export async function updatePlan(env, id, data) {
  await ensureBilling(env);
  const plan = await env.DB.prepare('SELECT id FROM billing_plans WHERE id=?').bind(id).first();
  if (!plan) fail('Plano não encontrado.', 404);
  const sets = [];
  if (data.name !== undefined) sets.push(['name', cleanPlanName(data.name)]);
  if (data.priceCents !== undefined) sets.push(['price_cents', wholeNumber(data.priceCents, 0, 100000000, 'Valor')]);
  if (data.active !== undefined) sets.push(['active', data.active ? 1 : 0]);
  if (!sets.length) fail('Nada para alterar.');
  try { for (const [column, value] of sets) await env.DB.prepare('UPDATE billing_plans SET ' + column + '=? WHERE id=?').bind(value, id).run(); }
  catch (error) { if (uniqueViolation(error)) fail('Já existe um plano com esse nome.', 409); throw error; }
  const row = await env.DB.prepare('SELECT id,name,price_cents,active,created_at FROM billing_plans WHERE id=?').bind(id).first();
  return { ...row, active: Boolean(row.active) };
}

// ── cobrança de cada empresa ───────────────────────────────────────────────────────────────
const publicBilling = row => row && ({ planId: row.plan_id, dueDay: row.due_day, graceDays: row.grace_days, autoBlock: Boolean(row.auto_block), trialEndsAt: row.trial_ends_at, startedAt: row.started_at, billingBlocked: Boolean(row.billing_blocked) });

export async function getBilling(env, companyId) {
  await ensureBilling(env);
  return env.DB.prepare('SELECT company_id,plan_id,due_day,grace_days,auto_block,trial_ends_at,started_at,billing_blocked FROM company_billing WHERE company_id=?').bind(companyId).first();
}

export async function saveBilling(env, companyId, data, { now = Date.now() } = {}) {
  await ensureBilling(env);
  if (companyId === BASE_COMPANY_ID) fail('A empresa principal é a sua e não recebe cobrança.');
  const today = todayBR(now);
  const current = await getBilling(env, companyId);
  const planId = data.planId === null || data.planId === '' ? null : wholeNumber(data.planId, 1, 1e9, 'Plano');
  if (planId !== null) {
    const plan = await env.DB.prepare('SELECT id,active FROM billing_plans WHERE id=?').bind(planId).first();
    if (!plan) fail('Plano não encontrado.', 404);
    if (!plan.active && current?.plan_id !== planId) fail('Este plano está desativado.');
  }
  const dueDay = wholeNumber(data.dueDay ?? current?.due_day ?? 10, 1, 28, 'Dia de vencimento');
  const graceDays = wholeNumber(data.graceDays ?? current?.grace_days ?? 5, 0, 30, 'Dias de tolerância');
  const autoBlock = data.autoBlock === undefined ? Boolean(current ? current.auto_block : 1) : Boolean(data.autoBlock);
  let trial = data.trialEndsAt === undefined ? (current?.trial_ends_at ?? null) : data.trialEndsAt;
  if (trial === '' || trial === null) trial = null; else if (!parseDay(trial)) fail('Data do fim do teste inválida.');
  await env.DB.prepare('INSERT INTO company_billing(company_id,plan_id,due_day,grace_days,auto_block,trial_ends_at,started_at,billing_blocked) VALUES(?,?,?,?,?,?,?,0) ON CONFLICT(company_id) DO UPDATE SET plan_id=excluded.plan_id,due_day=excluded.due_day,grace_days=excluded.grace_days,auto_block=excluded.auto_block,trial_ends_at=excluded.trial_ends_at,started_at=CASE WHEN company_billing.plan_id IS NULL AND excluded.plan_id IS NOT NULL THEN excluded.started_at ELSE company_billing.started_at END')
    .bind(companyId, planId, dueDay, graceDays, autoBlock ? 1 : 0, trial, today).run();
  return publicBilling(await getBilling(env, companyId));
}

// ── cobranças (faturas) ────────────────────────────────────────────────────────────────────
const publicInvoice = row => ({ id: row.id, companyId: row.company_id, reference: row.reference, dueDate: row.due_date, amountCents: row.amount_cents, planName: row.plan_name, status: row.status, paidAt: row.paid_at, method: row.method, note: row.note, createdAt: row.created_at });

export async function listInvoices(env, companyId, limit = 24) {
  await ensureBilling(env);
  const rows = await env.DB.prepare('SELECT * FROM billing_invoices WHERE company_id=? ORDER BY due_date DESC,id DESC LIMIT ?').bind(companyId, limit).all();
  return rows.results.map(publicInvoice);
}

export async function getInvoice(env, id) {
  await ensureBilling(env);
  const row = await env.DB.prepare('SELECT * FROM billing_invoices WHERE id=?').bind(id).first();
  return row ? publicInvoice(row) : null;
}

export async function createInvoice(env, company, data, { now = Date.now() } = {}) {
  await ensureBilling(env);
  if (company.id === BASE_COMPANY_ID) fail('A empresa principal não recebe cobrança.');
  const billing = await getBilling(env, company.id);
  const plan = billing?.plan_id ? await env.DB.prepare('SELECT name,price_cents FROM billing_plans WHERE id=?').bind(billing.plan_id).first() : null;
  const today = todayBR(now);
  const reference = data.reference ?? (data.dueDate ? String(data.dueDate).slice(0, 7) : today.slice(0, 7));
  if (!validReference(reference)) fail('Mês de referência inválido (use AAAA-MM).');
  const dueDate = data.dueDate ?? dueDateFor(reference, billing?.due_day ?? 10);
  if (!parseDay(dueDate)) fail('Data de vencimento inválida.');
  const amount = data.amountCents !== undefined ? wholeNumber(data.amountCents, 1, 100000000, 'Valor') : plan?.price_cents;
  if (!amount) fail('Escolha um plano para a empresa ou informe o valor da cobrança.');
  try {
    await env.DB.prepare('INSERT INTO billing_invoices(company_id,reference,due_date,amount_cents,plan_name,status,created_at) VALUES(?,?,?,?,?,?,?)')
      .bind(company.id, reference, dueDate, amount, plan?.name ?? 'Avulsa', 'open', new Date(now).toISOString()).run();
  } catch (error) { if (uniqueViolation(error)) fail('Já existe uma cobrança desta empresa para ' + reference + '.', 409); throw error; }
  const row = await env.DB.prepare('SELECT * FROM billing_invoices WHERE company_id=? AND reference=?').bind(company.id, reference).first();
  return publicInvoice(row);
}

const METHODS = ['pix', 'dinheiro', 'transferencia', 'outro'];
export async function markPaid(env, id, data, { now = Date.now() } = {}) {
  await ensureBilling(env);
  const invoice = await getInvoice(env, id);
  if (!invoice) fail('Cobrança não encontrada.', 404);
  if (invoice.status !== 'open') fail(invoice.status === 'paid' ? 'Esta cobrança já foi paga.' : 'Esta cobrança foi cancelada.', 409);
  const method = data.method === undefined ? 'pix' : String(data.method);
  if (!METHODS.includes(method)) fail('Forma de pagamento inválida.');
  const paidAt = data.paidAt === undefined || data.paidAt === '' ? todayBR(now) : data.paidAt;
  if (!parseDay(paidAt)) fail('Data do pagamento inválida.');
  const note = String(data.note ?? '').trim().slice(0, 200) || null;
  await env.DB.prepare("UPDATE billing_invoices SET status='paid',paid_at=?,method=?,note=? WHERE id=? AND status='open'").bind(paidAt, method, note, id).run();
  return getInvoice(env, id);
}

export async function cancelInvoice(env, id) {
  await ensureBilling(env);
  const invoice = await getInvoice(env, id);
  if (!invoice) fail('Cobrança não encontrada.', 404);
  if (invoice.status !== 'open') fail(invoice.status === 'paid' ? 'Uma cobrança paga não pode ser cancelada.' : 'Esta cobrança já estava cancelada.', 409);
  await env.DB.prepare("UPDATE billing_invoices SET status='canceled' WHERE id=? AND status='open'").bind(id).run();
  return getInvoice(env, id);
}

// ── situação de cobrança de uma empresa ────────────────────────────────────────────────────
export function billingState(billing, invoices, today) {
  if (!billing || !billing.plan_id) return { code: 'sem_plano', label: 'Sem plano' };
  if (billing.trial_ends_at && today <= billing.trial_ends_at) return { code: 'teste', label: 'Em teste', until: billing.trial_ends_at };
  const open = invoices.filter(i => i.status === 'open').sort((a, b) => a.due_date.localeCompare(b.due_date));
  const late = open.filter(i => i.due_date < today);
  if (late.length) return { code: 'vencida', label: 'Vencida', days: diffDays(today, late[0].due_date), dueDate: late[0].due_date, amountCents: late.reduce((sum, i) => sum + i.amount_cents, 0) };
  if (open.length) return { code: 'a_vencer', label: 'A vencer', dueDate: open[0].due_date, amountCents: open[0].amount_cents };
  return { code: 'em_dia', label: 'Em dia' };
}

// ── bloqueio e liberação automáticos ───────────────────────────────────────────────────────
// Devolve 'blocked', 'unblocked' ou null para a empresa informada.
export async function reconcileCompany(env, companyId, { now = Date.now() } = {}) {
  await ensureBilling(env);
  if (companyId === BASE_COMPANY_ID) return null;
  const today = todayBR(now);
  const billing = await getBilling(env, companyId);
  const company = await env.DB.prepare('SELECT id,status FROM companies WHERE id=?').bind(companyId).first();
  if (!billing || !company) return null;
  const open = (await env.DB.prepare("SELECT due_date FROM billing_invoices WHERE company_id=? AND status='open'").bind(companyId).all()).results;
  const overdue = open.some(i => today > addDays(i.due_date, billing.grace_days));
  const inTrial = billing.trial_ends_at && today <= billing.trial_ends_at;
  if (overdue && !inTrial && billing.plan_id && billing.auto_block && company.status === 'active') {
    await ensureDelegations(env);
    await env.DB.batch([
      env.DB.prepare("UPDATE companies SET status='suspended' WHERE id=? AND status='active'").bind(companyId),
      env.DB.prepare('DELETE FROM master_delegations WHERE company_id=?').bind(companyId),
      env.DB.prepare('UPDATE company_billing SET billing_blocked=1 WHERE company_id=?').bind(companyId)
    ]);
    return 'blocked';
  }
  if (billing.billing_blocked && (!overdue || !billing.auto_block)) {
    if (company.status === 'suspended') await env.DB.prepare("UPDATE companies SET status='active' WHERE id=? AND status='suspended'").bind(companyId).run();
    await env.DB.prepare('UPDATE company_billing SET billing_blocked=0 WHERE company_id=?').bind(companyId).run();
    return 'unblocked';
  }
  return null;
}

// Rotina diária: cria as cobranças que faltam e aplica bloqueios e liberações.
export async function runBilling(env, { now = Date.now() } = {}) {
  await ensureBilling(env);
  const today = todayBR(now), result = { created: 0, blocked: 0, unblocked: 0 };
  const companies = (await listCompanies(env)).filter(c => c.id !== BASE_COMPANY_ID && (c.status === 'active' || c.status === 'suspended'));
  for (const company of companies) {
    const billing = await getBilling(env, company.id);
    if (!billing || !billing.plan_id) continue;
    const plan = await env.DB.prepare('SELECT name,price_cents FROM billing_plans WHERE id=?').bind(billing.plan_id).first();
    if (plan && plan.price_cents > 0) {
      let floor = billing.started_at;
      if (billing.trial_ends_at && addDays(billing.trial_ends_at, 1) > floor) floor = addDays(billing.trial_ends_at, 1);
      const thisMonth = today.slice(0, 7);
      for (const reference of [thisMonth, nextMonth(thisMonth)]) {
        const due = dueDateFor(reference, billing.due_day);
        if (due < floor || today < addDays(due, -7)) continue;
        const inserted = await env.DB.prepare('INSERT OR IGNORE INTO billing_invoices(company_id,reference,due_date,amount_cents,plan_name,status,created_at) VALUES(?,?,?,?,?,?,?)')
          .bind(company.id, reference, due, plan.price_cents, plan.name, 'open', new Date(now).toISOString()).run();
        if (inserted.meta?.changes) result.created++;
      }
    }
    const change = await reconcileCompany(env, company.id, { now });
    if (change === 'blocked') result.blocked++; else if (change === 'unblocked') result.unblocked++;
  }
  return result;
}

// ── visão geral de cobrança (usada no painel) ──────────────────────────────────────────────
export async function billingOverview(env, companies, { now = Date.now() } = {}) {
  await ensureBilling(env);
  const today = todayBR(now), month = today.slice(0, 7);
  const billings = new Map((await env.DB.prepare('SELECT * FROM company_billing').all()).results.map(r => [r.company_id, r]));
  const plans = new Map((await env.DB.prepare('SELECT id,name,price_cents FROM billing_plans').all()).results.map(r => [r.id, r]));
  const openInvoices = (await env.DB.prepare("SELECT * FROM billing_invoices WHERE status='open'").all()).results;
  const byCompany = new Map();
  for (const invoice of openInvoices) { if (!byCompany.has(invoice.company_id)) byCompany.set(invoice.company_id, []); byCompany.get(invoice.company_id).push(invoice); }
  const perCompany = new Map();
  let forecast = 0;
  for (const company of companies) {
    if (company.id === BASE_COMPANY_ID) { perCompany.set(company.id, null); continue; }
    const billing = billings.get(company.id), plan = billing?.plan_id ? plans.get(billing.plan_id) : null;
    const state = billingState(billing, byCompany.get(company.id) || [], today);
    if (plan) forecast += plan.price_cents;
    perCompany.set(company.id, { state, planId: billing?.plan_id ?? null, planName: plan?.name ?? null, priceCents: plan?.price_cents ?? null, dueDay: billing?.due_day ?? null, graceDays: billing?.grace_days ?? null, autoBlock: billing ? Boolean(billing.auto_block) : true, trialEndsAt: billing?.trial_ends_at ?? null, billingBlocked: Boolean(billing?.billing_blocked) });
  }
  const sum = async (sql, ...args) => Number((await env.DB.prepare(sql).bind(...args).first())?.total ?? 0);
  const summary = {
    receivedCents: await sum("SELECT COALESCE(SUM(amount_cents),0) AS total FROM billing_invoices WHERE status='paid' AND substr(paid_at,1,7)=?", month),
    toReceiveCents: await sum("SELECT COALESCE(SUM(amount_cents),0) AS total FROM billing_invoices WHERE status='open' AND substr(due_date,1,7)=? AND due_date>=?", month, today),
    overdueCents: await sum("SELECT COALESCE(SUM(amount_cents),0) AS total FROM billing_invoices WHERE status='open' AND due_date<?", today),
    overdueCount: await sum("SELECT COUNT(DISTINCT company_id) AS total FROM billing_invoices WHERE status='open' AND due_date<?", today),
    monthlyForecastCents: forecast
  };
  return { today, summary, perCompany };
}

// ── Pix (QR "copia e cola" estático, com valor, para você mandar à empresa) ─────────────────
const tlv = (id, value) => id + String(value.length).padStart(2, '0') + value;
export function crc16(text) {
  let crc = 0xFFFF;
  for (let i = 0; i < text.length; i++) { crc ^= text.charCodeAt(i) << 8; for (let b = 0; b < 8; b++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF; }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
const ascii = (text, max, extra = '') => String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(new RegExp('[^A-Z0-9 ' + extra + ']', 'g'), '').trim().slice(0, max);

export function pixPayload({ key, name, city, amountCents, txid }) {
  const account = tlv('00', 'br.gov.bcb.pix') + tlv('01', key);
  if (account.length > 99) fail('A chave Pix é longa demais.');
  const amount = (amountCents / 100).toFixed(2);
  const body = '000201' + tlv('26', account) + '52040000' + '5303986' + tlv('54', amount) + '5802BR' + tlv('59', ascii(name, 25) || 'ALUGUEL') + tlv('60', ascii(city, 15) || 'BRASIL') + tlv('62', tlv('05', String(txid).replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***')) + '6304';
  return body + crc16(body);
}

export async function getSettings(env) {
  await ensureBilling(env);
  const rows = (await env.DB.prepare('SELECT key,value FROM master_settings').all()).results;
  const map = Object.fromEntries(rows.map(r => [r.key, r.value]));
  return { pixKey: map.pix_key || '', pixName: map.pix_name || '', pixCity: map.pix_city || '' };
}

export async function saveSettings(env, data) {
  await ensureBilling(env);
  const pixKey = String(data.pixKey ?? '').trim(), pixName = String(data.pixName ?? '').trim(), pixCity = String(data.pixCity ?? '').trim();
  if (pixKey && (pixKey.length < 5 || pixKey.length > 77 || /\s/.test(pixKey))) fail('Chave Pix inválida (5 a 77 caracteres, sem espaços).');
  if (pixKey && (!ascii(pixName, 25) || !ascii(pixCity, 15))) fail('Informe o nome do recebedor e a cidade para gerar o Pix.');
  for (const [key, value] of [['pix_key', pixKey], ['pix_name', pixName.slice(0, 60)], ['pix_city', pixCity.slice(0, 40)]]) await env.DB.prepare('INSERT INTO master_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(key, value).run();
  return getSettings(env);
}

export function invoicePix(settings, invoice) {
  if (!settings.pixKey || invoice.status !== 'open') return null;
  return pixPayload({ key: settings.pixKey, name: settings.pixName, city: settings.pixCity, amountCents: invoice.amountCents, txid: 'ALUG' + invoice.companyId + invoice.reference.replace('-', '') });
}

// Tudo que a tela "Cobrança" de uma empresa precisa, de uma vez.
export async function companyBillingDetail(env, company, { now = Date.now() } = {}) {
  await ensureBilling(env);
  if (company.id === BASE_COMPANY_ID) fail('A empresa principal é a sua e não recebe cobrança.');
  const today = todayBR(now), billing = await getBilling(env, company.id), settings = await getSettings(env);
  const open = (await env.DB.prepare("SELECT * FROM billing_invoices WHERE company_id=? AND status='open'").bind(company.id).all()).results;
  const invoices = (await listInvoices(env, company.id)).map(invoice => ({ ...invoice, pix: invoicePix(settings, invoice) }));
  return {
    today,
    billing: publicBilling(billing) ?? { planId: null, dueDay: 10, graceDays: 5, autoBlock: true, trialEndsAt: null, startedAt: null, billingBlocked: false },
    state: billingState(billing, open, today),
    invoices,
    plans: await listPlans(env),
    pixConfigured: Boolean(settings.pixKey)
  };
}
