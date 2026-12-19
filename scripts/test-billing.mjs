// Teste da cobrança do aluguel (planos, cobranças mensais, bloqueio e liberação, resumo e Pix).
//   node scripts/test-billing.mjs      (precisa de "npm install" dentro de api-cloudflare)
import assert from 'node:assert/strict';
import worker from '../api-cloudflare/src/index.js';
import * as B from '../api-cloudflare/src/billing.mjs';
import { makeD1, makeR2 } from './lib/fake-cloudflare.mjs';

const KEY = 'chave-de-gestao-de-teste-123456';
const mkEnv = () => ({ DB: makeD1(), MEDIA: makeR2(), ADMIN_USER: 'admin', ADMIN_PASSWORD: 'Senha-Principal-123', PUBLIC_API_URL: 'https://api.teste', ALLOWED_ORIGIN: '', MASTER_KEY: KEY });
const env = mkEnv();
const ctx = { waitUntil: p => p };
const at = (day, hour = '15:00:00') => Date.parse(day + 'T' + hour + 'Z'); // 12h em Brasília

async function call(path, { method = 'GET', body, bearer, useEnv = env } = {}) {
  const response = await worker.fetch(new Request('https://api.teste' + path, {
    method, headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9', ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  }), useEnv, ctx);
  const type = response.headers.get('Content-Type') || '';
  return { status: response.status, data: type.includes('json') ? await response.json() : await response.text() };
}
const must = async (promise, status = 200) => { const r = await promise; assert.equal(r.status, status, JSON.stringify(r.data)); return r.data; };
const rejects = (promise, pattern) => assert.rejects(promise, error => { assert.ok(error instanceof B.BillingError, String(error)); assert.match(error.message, pattern); return true; });
let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log('ok -', name); };
const quiet = console.error; console.error = (...a) => { if (!/ExperimentalWarning/.test(a.join(' '))) quiet(...a); };

const session = async useEnv => (await must(call('/api/master/login', { method: 'POST', body: { key: KEY }, useEnv }))).token;
const token = await session(env);
const newCompany = async (slug, useEnv = env, tk = token) => {
  await must(call('/api/master/companies', { method: 'POST', bearer: tk, useEnv, body: { name: 'Empresa ' + slug, slug, adminUser: 'dono', adminPassword: 'Senha-Forte-123' } }), 201);
  return useEnv.DB.raw.prepare('SELECT id,slug,name,status FROM companies WHERE slug=?').get(slug);
};
const rowOf = (slug, useEnv = env) => useEnv.DB.raw.prepare('SELECT status FROM companies WHERE slug=?').get(slug);
const billingRow = (id, useEnv = env) => useEnv.DB.raw.prepare('SELECT * FROM company_billing WHERE company_id=?').get(id);
const tenantLogin = (slug, useEnv = env) => call('/t/' + slug + '/api/login', { method: 'POST', useEnv, body: { username: 'dono', password: 'Senha-Forte-123' } });

// ── planos ──────────────────────────────────────────────────────────────────────────────────
let basic;
await test('Planos: criar, listar, mudar valor e desativar; nomes e valores são validados', async () => {
  basic = (await must(call('/api/master/plans', { method: 'POST', bearer: token, body: { name: 'Básico', priceCents: 9900 } }), 201)).plan;
  assert.deepEqual([basic.name, basic.price_cents, basic.active], ['Básico', 9900, true]);
  await must(call('/api/master/plans', { method: 'POST', bearer: token, body: { name: 'básico', priceCents: 5000 } }), 409);
  for (const body of [{ name: 'A', priceCents: 100 }, { name: 'Ok', priceCents: -1 }, { name: 'Ok', priceCents: 99.5 }, { name: 'Ok', priceCents: 'abc' }, { name: 'Ok' }])
    await must(call('/api/master/plans', { method: 'POST', bearer: token, body }), 400);
  const full = (await must(call('/api/master/plans', { method: 'POST', bearer: token, body: { name: 'Completo', priceCents: 19900 } }), 201)).plan;
  assert.deepEqual((await must(call('/api/master/plans', { bearer: token }))).plans.map(p => p.name), ['Básico', 'Completo']);
  const changed = (await must(call('/api/master/plans/' + basic.id, { method: 'PATCH', bearer: token, body: { priceCents: 10900 } }))).plan;
  assert.equal(changed.price_cents, 10900);
  await must(call('/api/master/plans/' + full.id, { method: 'PATCH', bearer: token, body: { name: 'Básico' } }), 409);
  await must(call('/api/master/plans/' + full.id, { method: 'PATCH', bearer: token, body: {} }), 400);
  await must(call('/api/master/plans/999', { method: 'PATCH', bearer: token, body: { active: false } }), 404);
  await must(call('/api/master/plans/' + full.id, { method: 'PATCH', bearer: token, body: { active: false } }));
  await must(call('/api/master/plans/' + basic.id, { method: 'PATCH', bearer: token, body: { priceCents: 9900 } }));
  basic.full = full;
});
await test('Cobrança da empresa: valida plano, dia, tolerância e teste; a principal não recebe cobrança', async () => {
  const c = await newCompany('valida');
  const put = body => call('/api/master/companies/valida/billing', { method: 'PUT', bearer: token, body });
  for (const body of [{ planId: 999 }, { planId: basic.full.id }, { planId: basic.id, dueDay: 0 }, { planId: basic.id, dueDay: 29 }, { planId: basic.id, graceDays: -1 }, { planId: basic.id, graceDays: 31 }, { planId: basic.id, trialEndsAt: '2026-02-30' }, { planId: basic.id, trialEndsAt: 'amanhã' }])
    assert.ok([400, 404].includes((await put(body)).status), JSON.stringify(body));
  await must(put({ planId: basic.id, dueDay: 10, graceDays: 5, trialEndsAt: '2027-01-31', autoBlock: true }));
  const detail = await must(call('/api/master/companies/valida/billing', { bearer: token }));
  assert.deepEqual([detail.billing.planId, detail.billing.dueDay, detail.billing.graceDays, detail.billing.trialEndsAt, detail.billing.autoBlock], [basic.id, 10, 5, '2027-01-31', true]);
  assert.equal(detail.state.code === 'teste' || detail.state.code === 'sem_plano' || detail.state.code === 'em_dia' || detail.state.code === 'a_vencer', true);
  await must(call('/api/master/companies/protec/billing', { method: 'PUT', bearer: token, body: { planId: basic.id } }), 400);
  await must(call('/api/master/companies/protec/billing', { bearer: token }), 400);
  await must(call('/api/master/companies/nao-existe/billing', { bearer: token }), 404);
  assert.equal(c.slug, 'valida');
});

// ── cobranças mensais ───────────────────────────────────────────────────────────────────────
await test('Geração: cobrança nasce 7 dias antes do vencimento, uma por mês, com o valor do plano na hora', async () => {
  const c = await newCompany('mensal');
  await B.saveBilling(env, c.id, { planId: basic.id, dueDay: 20, graceDays: 5 }, { now: at('2026-12-10') });
  const count = () => env.DB.raw.prepare('SELECT COUNT(*) n FROM billing_invoices WHERE company_id=?').get(c.id).n;
  assert.equal((await B.runBilling(env, { now: at('2026-12-10') })).created, 0);
  assert.equal((await B.runBilling(env, { now: at('2026-12-12') })).created, 0, 'ainda faltam mais de 7 dias');
  assert.equal((await B.runBilling(env, { now: at('2026-12-13') })).created, 1, 'faltam 7 dias');
  assert.equal((await B.runBilling(env, { now: at('2026-12-13') })).created, 0, 'rodar de novo não duplica');
  assert.equal((await B.runBilling(env, { now: at('2026-12-18') })).created, 0);
  const first = env.DB.raw.prepare('SELECT * FROM billing_invoices WHERE company_id=?').get(c.id);
  assert.deepEqual([first.reference, first.due_date, first.amount_cents, first.plan_name, first.status], ['2026-12', '2026-12-20', 9900, 'Básico', 'open']);
  await must(call('/api/master/plans/' + basic.id, { method: 'PATCH', bearer: token, body: { priceCents: 12900 } }));
  assert.equal(env.DB.raw.prepare('SELECT amount_cents FROM billing_invoices WHERE company_id=?').get(c.id).amount_cents, 9900, 'cobrança já criada não muda de valor');
  await B.markPaid(env, first.id, {}, { now: at('2026-12-15') });
  assert.equal((await B.runBilling(env, { now: at('2027-01-13') })).created, 1);
  assert.equal(env.DB.raw.prepare("SELECT amount_cents FROM billing_invoices WHERE company_id=? AND reference='2027-01'").get(c.id).amount_cents, 12900, 'mês novo usa o valor novo');
  assert.equal(count(), 2);
  await must(call('/api/master/plans/' + basic.id, { method: 'PATCH', bearer: token, body: { priceCents: 9900 } }));
});
await test('Mudança de ano e fim do mês: dezembro gera janeiro; dia 28 existe em todo mês', async () => {
  const c = await newCompany('virada');
  await B.saveBilling(env, c.id, { planId: basic.id, dueDay: 5, graceDays: 0 }, { now: at('2026-12-01') });
  await B.runBilling(env, { now: at('2026-12-01') });
  await B.runBilling(env, { now: at('2026-12-30') });
  const refs = env.DB.raw.prepare('SELECT reference,due_date FROM billing_invoices WHERE company_id=? ORDER BY reference').all(c.id).map(r => r.reference + '@' + r.due_date);
  assert.deepEqual(refs, ['2026-12@2026-12-05', '2027-01@2027-01-05'], 'dezembro nasce no início; em 30/12 já nasce a de janeiro, no ano seguinte');
  const d = await newCompany('fevereiro');
  await B.saveBilling(env, d.id, { planId: basic.id, dueDay: 28, graceDays: 0 }, { now: at('2027-02-01') });
  await B.runBilling(env, { now: at('2027-02-21') });
  assert.equal(env.DB.raw.prepare('SELECT due_date FROM billing_invoices WHERE company_id=?').get(d.id).due_date, '2027-02-28');
});
await test('Teste grátis: nenhuma cobrança antes do fim do teste; depois cobra o primeiro vencimento livre', async () => {
  const c = await newCompany('teste-gratis');
  await B.saveBilling(env, c.id, { planId: basic.id, dueDay: 15, graceDays: 3, trialEndsAt: '2027-01-31' }, { now: at('2026-12-10') });
  for (const day of ['2026-12-31', '2027-01-20', '2027-01-31', '2027-02-07']) assert.equal((await B.runBilling(env, { now: at(day) })).created, 0, day);
  assert.equal((await B.runBilling(env, { now: at('2027-02-08') })).created, 1);
  const invoice = env.DB.raw.prepare('SELECT reference,due_date FROM billing_invoices WHERE company_id=?').get(c.id);
  assert.deepEqual([invoice.reference, invoice.due_date], ['2027-02', '2027-02-15']);
  const detail = await B.companyBillingDetail(env, c, { now: at('2027-01-20') });
  assert.deepEqual([detail.state.code, detail.state.until], ['teste', '2027-01-31']);
});
await test('Plano grátis (valor zero) e empresa sem plano nunca geram cobrança', async () => {
  const free = (await must(call('/api/master/plans', { method: 'POST', bearer: token, body: { name: 'Cortesia', priceCents: 0 } }), 201)).plan;
  const a = await newCompany('cortesia'); await newCompany('sem-plano');
  await B.saveBilling(env, a.id, { planId: free.id, dueDay: 10 }, { now: at('2026-12-01') });
  const before = env.DB.raw.prepare('SELECT COUNT(*) n FROM billing_invoices').get().n;
  const result = await B.runBilling(env, { now: at('2026-12-05') });
  assert.equal(result.created, 0); assert.equal(env.DB.raw.prepare('SELECT COUNT(*) n FROM billing_invoices').get().n, before);
});

// ── bloqueio e liberação ────────────────────────────────────────────────────────────────────
await test('Atraso: dentro da tolerância não bloqueia; passou, bloqueia sozinho; pagar libera na hora', async () => {
  const c = await newCompany('atrasada');
  const delegated=(await must(call('/api/master/companies/atrasada/delegate',{method:'POST',bearer:token}))).token;
  await B.saveBilling(env, c.id, { planId: basic.id, dueDay: 10, graceDays: 5, autoBlock: true }, { now: at('2026-12-01') });
  const invoice = await B.createInvoice(env, c, { reference: '2026-12' }, { now: at('2026-12-01') });
  assert.equal(invoice.dueDate, '2026-12-10');
  await must(tenantLogin('atrasada'));
  await B.runBilling(env, { now: at('2026-12-15') });
  assert.equal(rowOf('atrasada').status, 'active', 'dia 15 ainda está na tolerância');
  await must(tenantLogin('atrasada'));
  await B.runBilling(env, { now: at('2026-12-16') });
  assert.equal(rowOf('atrasada').status, 'suspended'); assert.equal(billingRow(c.id).billing_blocked, 1);
  await must(tenantLogin('atrasada'), 403);
  await B.runBilling(env, { now: at('2026-12-17') });
  assert.equal(rowOf('atrasada').status, 'suspended'); assert.equal(billingRow(c.id).billing_blocked, 1, 'segue bloqueada até pagar');
  await B.markPaid(env, invoice.id, { method: 'pix', note: 'Pix do João' }, { now: at('2026-12-17') });
  assert.equal(await B.reconcileCompany(env, c.id, { now: at('2026-12-17') }), 'unblocked');
  assert.equal(rowOf('atrasada').status, 'active'); assert.equal(billingRow(c.id).billing_blocked, 0);
  assert.ok([401,403].includes((await call('/t/atrasada/api/admin/state',{bearer:delegated})).status),'delegação anterior ao bloqueio automático não retorna após pagamento');
  await must(tenantLogin('atrasada'));
  const paid = env.DB.raw.prepare('SELECT status,paid_at,method,note FROM billing_invoices WHERE id=?').get(invoice.id);
  assert.deepEqual({ ...paid }, { status: 'paid', paid_at: '2026-12-17', method: 'pix', note: 'Pix do João' });
});
await test('Bloqueio manual do dono nunca é desfeito por pagamento; liberação manual desliga o bloqueio automático daquela vez', async () => {
  const c = await newCompany('manual');
  await B.saveBilling(env, c.id, { planId: basic.id, dueDay: 10, graceDays: 0 }, { now: at('2026-12-01') });
  const invoice = await B.createInvoice(env, c, { reference: '2026-12' }, { now: at('2026-12-01') });
  await must(call('/api/master/companies/manual', { method: 'PATCH', bearer: token, body: { status: 'suspended' } }));
  assert.equal(billingRow(c.id).billing_blocked, 0);
  await B.markPaid(env, invoice.id, {}, { now: at('2026-12-05') });
  assert.equal(await B.reconcileCompany(env, c.id, { now: at('2026-12-05') }), null);
  assert.equal(rowOf('manual').status, 'suspended', 'continua bloqueada: foi decisão sua');
  // outra empresa: bloqueada por atraso e liberada à mão pelo dono
  const d = await newCompany('liberada-a-mao');
  await B.saveBilling(env, d.id, { planId: basic.id, dueDay: 10, graceDays: 0 }, { now: at('2026-12-01') });
  await B.createInvoice(env, d, { reference: '2026-12' }, { now: at('2026-12-01') });
  await B.runBilling(env, { now: at('2026-12-12') });
  assert.equal(rowOf('liberada-a-mao').status, 'suspended');
  await must(call('/api/master/companies/liberada-a-mao', { method: 'PATCH', bearer: token, body: { status: 'active' } }));
  assert.equal(billingRow(d.id).billing_blocked, 0);
  assert.equal(rowOf('liberada-a-mao').status, 'active');
  await B.runBilling(env, { now: at('2026-12-13') });
  assert.equal(rowOf('liberada-a-mao').status, 'suspended', 'continua devendo: a rotina bloqueia de novo');
});
await test('Cancelar a cobrança atrasada libera; desligar o bloqueio automático também; teste grátis protege', async () => {
  const c = await newCompany('cancelada');
  await B.saveBilling(env, c.id, { planId: basic.id, dueDay: 10, graceDays: 0 }, { now: at('2026-12-01') });
  const invoice = await B.createInvoice(env, c, { reference: '2026-12' }, { now: at('2026-12-01') });
  await B.runBilling(env, { now: at('2026-12-12') });
  assert.equal(rowOf('cancelada').status, 'suspended');
  await B.cancelInvoice(env, invoice.id);
  assert.equal(await B.reconcileCompany(env, c.id, { now: at('2026-12-12') }), 'unblocked');
  assert.equal(rowOf('cancelada').status, 'active');
  await rejects(B.markPaid(env, invoice.id, {}, { now: at('2026-12-12') }), /cancelada/);
  const d = await newCompany('sem-bloqueio-auto');
  await B.saveBilling(env, d.id, { planId: basic.id, dueDay: 10, graceDays: 0, autoBlock: false }, { now: at('2026-12-01') });
  await B.createInvoice(env, d, { reference: '2026-12' }, { now: at('2026-12-01') });
  await B.runBilling(env, { now: at('2027-01-20') }); assert.equal(rowOf('sem-bloqueio-auto').status, 'active');
  const e = await newCompany('desliga-bloqueio');
  await B.saveBilling(env, e.id, { planId: basic.id, dueDay: 10, graceDays: 0, autoBlock: true }, { now: at('2026-12-01') });
  await B.createInvoice(env, e, { reference: '2026-12' }, { now: at('2026-12-01') });
  await B.runBilling(env, { now: at('2026-12-12') });
  assert.equal(rowOf('desliga-bloqueio').status, 'suspended');
  await must(call('/api/master/companies/desliga-bloqueio/billing', { method: 'PUT', bearer: token, body: { planId: basic.id, autoBlock: false } }));
  assert.equal(rowOf('desliga-bloqueio').status, 'active', 'desligar o bloqueio automático libera quem estava bloqueado por atraso');
  const f = await newCompany('em-teste');
  await B.saveBilling(env, f.id, { planId: basic.id, dueDay: 10, graceDays: 0, trialEndsAt: '2027-03-31' }, { now: at('2026-12-01') });
  await B.createInvoice(env, f, { reference: '2026-12' }, { now: at('2026-12-01') });
  await B.runBilling(env, { now: at('2027-01-20') });
  assert.equal(rowOf('em-teste').status, 'active', 'durante o teste não bloqueia');
});
await test('A empresa principal nunca recebe cobrança nem bloqueio', async () => {
  await rejects(B.saveBilling(env, 1, { planId: basic.id }, { now: at('2026-12-01') }), /principal/);
  await rejects(B.createInvoice(env, { id: 1, slug: 'protec' }, { amountCents: 1000 }), /principal/);
  env.DB.raw.exec("INSERT INTO company_billing(company_id,plan_id,due_day,grace_days,auto_block,started_at) VALUES(1," + basic.id + ",1,0,1,'2020-01-01')");
  env.DB.raw.exec("INSERT INTO billing_invoices(company_id,reference,due_date,amount_cents,plan_name,status,created_at) VALUES(1,'2020-01','2020-01-01',100,'x','open','2020-01-01')");
  await B.runBilling(env, { now: at('2027-06-01') });
  assert.equal(env.DB.raw.prepare('SELECT status FROM companies WHERE id=1').get().status, 'active');
  assert.equal((await must(call('/api/capabilities'))).registrationProtocol > 0, true);
  env.DB.raw.exec('DELETE FROM company_billing WHERE company_id=1; DELETE FROM billing_invoices WHERE company_id=1');
});

// ── rotas ───────────────────────────────────────────────────────────────────────────────────
await test('Rotas: sem sessão nada funciona; entradas inválidas são recusadas; pagar duas vezes é recusado', async () => {
  for (const [method, path] of [['GET', '/api/master/plans'], ['POST', '/api/master/plans'], ['PATCH', '/api/master/plans/1'], ['GET', '/api/master/companies/valida/billing'], ['PUT', '/api/master/companies/valida/billing'], ['POST', '/api/master/companies/valida/invoices'], ['POST', '/api/master/invoices/1/pay'], ['POST', '/api/master/invoices/1/cancel'], ['GET', '/api/master/settings'], ['PUT', '/api/master/settings'], ['POST', '/api/master/billing/run']])
    await must(call(path, { method, ...(method === 'GET' ? {} : { body: {} }) }), 401);
  const c = env.DB.raw.prepare("SELECT id FROM companies WHERE slug='valida'").get();
  const created = await must(call('/api/master/companies/valida/invoices', { method: 'POST', bearer: token, body: { reference: '2030-05', amountCents: 5000 } }), 201);
  assert.deepEqual([created.invoice.dueDate, created.invoice.amountCents, created.invoice.status], ['2030-05-10', 5000, 'open']);
  await must(call('/api/master/companies/valida/invoices', { method: 'POST', bearer: token, body: { reference: '2030-05', amountCents: 5000 } }), 409);
  for (const body of [{ reference: '2030-13' }, { reference: '2030-06', dueDate: '2030-06-31' }, { reference: '2030-06', amountCents: -5 }])
    await must(call('/api/master/companies/valida/invoices', { method: 'POST', bearer: token, body }), 400);
  const id = created.invoice.id;
  await must(call('/api/master/invoices/' + id + '/pay', { method: 'POST', bearer: token, body: { method: 'cartao' } }), 400);
  await must(call('/api/master/invoices/' + id + '/pay', { method: 'POST', bearer: token, body: { paidAt: '2030-02-30' } }), 400);
  await must(call('/api/master/invoices/' + id + '/pay', { method: 'POST', bearer: token, body: { method: 'dinheiro', note: 'x'.repeat(500) } }));
  assert.equal(env.DB.raw.prepare('SELECT length(note) n FROM billing_invoices WHERE id=?').get(id).n, 200, 'observação limitada a 200 letras');
  await must(call('/api/master/invoices/' + id + '/pay', { method: 'POST', bearer: token, body: {} }), 409);
  await must(call('/api/master/invoices/' + id + '/cancel', { method: 'POST', bearer: token }), 409);
  await must(call('/api/master/invoices/9999/pay', { method: 'POST', bearer: token, body: {} }), 404);
  await must(call('/api/master/invoices/abc/pay', { method: 'POST', bearer: token, body: {} }), 404);
  await must(call('/api/master/invoices/' + id, { method: 'GET', bearer: token }), 404);
  assert.ok(c.id > 1);
});
await test('Rotina pelo painel (botão "Atualizar cobranças") bloqueia e a empresa volta ao pagar, com datas reais', async () => {
  const c = await newCompany('rotina-real');
  const today = B.todayBR();
  await must(call('/api/master/companies/rotina-real/billing', { method: 'PUT', bearer: token, body: { planId: basic.id, dueDay: 10, graceDays: 2, autoBlock: true } }));
  const old = await must(call('/api/master/companies/rotina-real/invoices', { method: 'POST', bearer: token, body: { reference: '2024-01', dueDate: B.addDays(today, -40), amountCents: 7000 } }), 201);
  const run = await must(call('/api/master/billing/run', { method: 'POST', bearer: token }));
  assert.ok(run.blocked >= 1); assert.equal(rowOf('rotina-real').status, 'suspended');
  const list = await must(call('/api/master/companies', { bearer: token }));
  const row = list.companies.find(x => x.slug === 'rotina-real');
  assert.equal(row.status, 'suspended'); assert.equal(row.billing.state.code, 'vencida'); assert.equal(row.billing.state.days, 40);
  assert.equal(list.companies.find(x => x.is_principal).billing, null);
  const paid = await must(call('/api/master/invoices/' + old.invoice.id + '/pay', { method: 'POST', bearer: token, body: { method: 'pix' } }));
  assert.equal(paid.change, 'unblocked'); assert.equal(rowOf('rotina-real').status, 'active');
  await must(tenantLogin('rotina-real'));
  assert.ok(c.id > 1);
});

// ── resumo ──────────────────────────────────────────────────────────────────────────────────
await test('Resumo do mês: recebido, a receber, em atraso e previsão mensal, e o estado de cada empresa', async () => {
  const e2 = mkEnv(), tk = await session(e2);
  const plan = (await must(call('/api/master/plans', { method: 'POST', bearer: tk, useEnv: e2, body: { name: 'Único', priceCents: 10000 } }), 201)).plan;
  const a = await newCompany('res-a', e2, tk), b = await newCompany('res-b', e2, tk), c = await newCompany('res-c', e2, tk);
  const now = at('2027-03-15');
  for (const company of [a, b, c]) await B.saveBilling(e2, company.id, { planId: plan.id, dueDay: 20, graceDays: 30 }, { now: at('2027-01-01') });
  const late = await B.createInvoice(e2, a, { reference: '2027-02', dueDate: '2027-02-10', amountCents: 7000 }, { now });
  const soon = await B.createInvoice(e2, a, { reference: '2027-03', dueDate: '2027-03-20', amountCents: 5000 }, { now });
  const paid = await B.createInvoice(e2, b, { reference: '2027-03', dueDate: '2027-03-10', amountCents: 3000 }, { now });
  await B.markPaid(e2, paid.id, { paidAt: '2027-03-02' }, { now });
  const older = await B.createInvoice(e2, c, { reference: '2027-02', dueDate: '2027-02-10', amountCents: 4000 }, { now });
  await B.markPaid(e2, older.id, { paidAt: '2027-02-12' }, { now });
  const companies = (await B.ensureBilling(e2), (await import('../api-cloudflare/src/tenancy.mjs')).listCompanies(e2));
  const overview = await B.billingOverview(e2, await companies, { now });
  assert.deepEqual(overview.summary, { receivedCents: 3000, toReceiveCents: 5000, overdueCents: 7000, overdueCount: 1, monthlyForecastCents: 30000 });
  const states = Object.fromEntries([...overview.perCompany].filter(([, v]) => v).map(([id, v]) => [id, v.state]));
  assert.deepEqual([states[a.id].code, states[a.id].days, states[a.id].amountCents], ['vencida', 33, 7000]);
  assert.equal(states[b.id].code, 'em_dia'); assert.equal(states[c.id].code, 'em_dia');
  assert.ok(late.id && soon.id);
});
await test('Fuso: perto da meia-noite vale a data de Brasília', () => {
  assert.equal(B.todayBR(Date.parse('2026-12-10T02:30:00Z')), '2026-12-09');
  assert.equal(B.todayBR(Date.parse('2026-12-10T03:00:00Z')), '2026-12-10');
  assert.equal(B.addDays('2026-12-31', 1), '2027-01-01'); assert.equal(B.diffDays('2027-03-15', '2027-02-10'), 33);
});

// ── Pix ─────────────────────────────────────────────────────────────────────────────────────
await test('Pix: CRC correto, valor e dados no formato do Banco Central', () => {
  assert.equal(B.crc16('123456789'), '29B1');
  const payload = B.pixPayload({ key: 'teste@exemplo.com', name: 'Lúcio Soares', city: 'Teresina', amountCents: 9900, txid: 'ALUG22026-12' });
  assert.ok(payload.startsWith('000201') && payload.includes('br.gov.bcb.pix') && payload.includes('540599.00') && payload.includes('5303986') && payload.includes('5802BR'));
  assert.ok(payload.includes('LUCIO SOARES') && payload.includes('TERESINA') && payload.includes('ALUG22026') );
  assert.equal(payload.slice(-4), B.crc16(payload.slice(0, -4)));
  assert.throws(() => B.pixPayload({ key: 'x'.repeat(90), name: 'A', city: 'B', amountCents: 100, txid: 'T' }), /Pix/);
});
await test('Pix: configuração validada e o "copia e cola" só aparece em cobrança em aberto', async () => {
  await must(call('/api/master/settings', { method: 'PUT', bearer: token, body: { pixKey: 'tem espaço', pixName: 'A', pixCity: 'B' } }), 400);
  await must(call('/api/master/settings', { method: 'PUT', bearer: token, body: { pixKey: 'chave-valida-123', pixName: '', pixCity: '' } }), 400);
  const saved = await must(call('/api/master/settings', { method: 'PUT', bearer: token, body: { pixKey: 'chave-valida-123', pixName: 'Dono do Sistema', pixCity: 'Teresina' } }));
  assert.equal(saved.settings.pixKey, 'chave-valida-123');
  const detail = await must(call('/api/master/companies/valida/billing', { bearer: token }));
  assert.equal(detail.pixConfigured, true);
  const open = detail.invoices.find(i => i.status === 'paid') ? null : null;
  const fresh = await B.createInvoice(env, env.DB.raw.prepare("SELECT id,slug FROM companies WHERE slug='valida'").get(), { reference: '2031-01', amountCents: 12345 });
  const again = await must(call('/api/master/companies/valida/billing', { bearer: token }));
  const mine = again.invoices.find(i => i.id === fresh.id), done = again.invoices.find(i => i.status === 'paid');
  assert.ok(mine.pix.includes('5406123.45') && mine.pix.slice(-4) === B.crc16(mine.pix.slice(0, -4)));
  assert.equal(done.pix, null);
  await must(call('/api/master/settings', { method: 'PUT', bearer: token, body: { pixKey: '', pixName: '', pixCity: '' } }));
  assert.equal((await must(call('/api/master/companies/valida/billing', { bearer: token }))).invoices.find(i => i.id === fresh.id).pix, null);
  assert.equal(open, null);
});
await test('Os dados de cobrança são do dono: não entram no backup de nenhuma empresa', async () => {
  const login = await must(call('/api/login', { method: 'POST', body: { username: 'admin', password: 'Senha-Principal-123' } }));
  const exported = await must(call('/api/admin/data/export', { method: 'POST', bearer: login.token, body: {} }));
  const names = exported.snapshot.tables.map(t => t.name);
  for (const hidden of ['billing_plans', 'company_billing', 'billing_invoices', 'master_settings', 'companies', 'master_sessions']) assert.ok(!names.includes(hidden), hidden);
  const tables = env.DB.raw.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%billing%'").all().map(r => r.name).sort();
  assert.deepEqual(tables, ['billing_invoices', 'billing_plans', 'company_billing'], 'sem cópias por empresa');
});
await test('Rotina diária do Cloudflare (scheduled) também roda a cobrança', async () => {
  const e3 = mkEnv(), tk = await session(e3);
  const plan = (await must(call('/api/master/plans', { method: 'POST', bearer: tk, useEnv: e3, body: { name: 'Plano P', priceCents: 1000 } }), 201)).plan;
  const c = await newCompany('diaria', e3, tk);
  await must(call('/api/master/companies/diaria/billing', { method: 'PUT', bearer: tk, useEnv: e3, body: { planId: plan.id, dueDay: 10, graceDays: 0 } }));
  await must(call('/api/master/companies/diaria/invoices', { method: 'POST', bearer: tk, useEnv: e3, body: { reference: '2020-01', dueDate: '2020-01-10', amountCents: 1000 } }), 201);
  await worker.scheduled({}, e3, ctx); await new Promise(r => setTimeout(r, 80));
  assert.equal(rowOf('diaria', e3).status, 'suspended'); assert.ok(c.id);
});

console.error = quiet;
console.log(`\n${passed} testes passaram.`);
