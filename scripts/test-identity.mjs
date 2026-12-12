// Teste da identidade em branco: limpeza única das empresas já existentes (com cópia de segurança),
// logo enviado pelo dono, e rotas do cliente fechadas.   node scripts/test-identity.mjs
import assert from 'node:assert/strict';
import worker from '../api-cloudflare/src/index.js';
import { featureBlocks, featuresFor } from '../api-cloudflare/src/tenancy.mjs';
import { makeD1, makeR2 } from './lib/fake-cloudflare.mjs';

const mkEnv = () => ({ DB: makeD1(), MEDIA: makeR2(), ADMIN_USER: 'admin', ADMIN_PASSWORD: 'Senha-Principal-123', PUBLIC_API_URL: 'https://api.teste', ALLOWED_ORIGIN: '', MASTER_KEY: 'chave-de-gestao-de-teste-123456' });
const ctx = { waitUntil: p => p };
const quiet = console.error; console.error = (...a) => { if (!/ExperimentalWarning/.test(a.join(' '))) quiet(...a); };
async function call(env, path, { method = 'GET', body, bearer } = {}) {
  const r = await worker.fetch(new Request('https://api.teste' + path, { method, headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9', ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) }), env, ctx);
  const type = r.headers.get('Content-Type') || '';
  return { status: r.status, data: type.includes('json') ? await r.json() : await r.arrayBuffer() };
}
const must = async (p, status = 200) => { const r = await p; assert.equal(r.status, status, JSON.stringify(r.data)); return r.data; };
const adminToken = async env => (await must(call(env, '/api/login', { method: 'POST', body: { username: 'admin', password: 'Senha-Principal-123' } }))).token;
const settingsOf = async (env, bearer) => { const s = await must(call(env, '/api/admin/state', { bearer })); return (s.state || s).settings; };
let passed = 0; const test = async (name, fn) => { await fn(); passed++; console.log('ok -', name); };

await test('Regras: a área pública e o rastreamento acompanham a configuração do site', () => {
  assert.deepEqual(featuresFor({ id: 1 }), { customerArea: false });
  for (const p of ['/api/customer/login', '/api/customer', '/api/customer/care/claims', '/api/public/orders', '/api/public/reviews', '/api/public/track']) assert.equal(featureBlocks({ id: 1 }, p), true, p);
  for (const p of ['/api/public', '/api/login', '/api/admin/state', '/api/employee/services', '/api/seller/services', '/api/capabilities', '/api/customers', '/api/publicity', '/media/x.png']) assert.equal(featureBlocks({ id: 1 }, p), false, p);
});

await test('Limpeza única: empresa existente perde nome e logo antigos, com cópia de segurança antes', async () => {
  const env = mkEnv(); let token = await adminToken(env);
  env.DB.raw.exec("DELETE FROM system_migrations WHERE name='identity_blank_v1'");
  const legacy = JSON.parse(env.DB.raw.prepare('SELECT data FROM app_state WHERE id=1').get().data);
  legacy.settings.company = 'ProtecExtintores'; legacy.settings.logo = 'icons/company-logo.png'; legacy.settings.logoIdentity = 'official-logo-19'; legacy.settings.whatsapp = '86999999999';
  env.DB.raw.prepare('UPDATE app_state SET data=? WHERE id=1').run(JSON.stringify(legacy));
  token = await adminToken(env);
  const settings = await settingsOf(env, token);
  assert.deepEqual([settings.company, settings.logo, settings.logoIdentity], ['', '', undefined]);
  assert.equal(settings.whatsapp, '86999999999', 'só nome e logo são limpos; o resto das configurações fica');
  const backup = JSON.parse(new TextDecoder().decode(env.MEDIA.files.get('backups/antes-identidade-neutra.json').bytes));
  assert.equal(backup.settings.company, 'ProtecExtintores'); assert.equal(backup.settings.logo, 'icons/company-logo.png');
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM system_migrations WHERE name='identity_blank_v1'").get().n, 1);
});
await test('Limpeza única: acontece só uma vez; o que o dono configurar depois permanece', async () => {
  const env = mkEnv(); const token = await adminToken(env);
  const state = await must(call(env, '/api/admin/state', { bearer: token })), doc = state.state || state;
  doc.settings.company = 'Extintores do Dono';
  await must(call(env, '/api/admin/state', { method: 'PUT', bearer: token, body: state.state ? { ...state, state: doc } : doc }));
  for (let i = 0; i < 3; i++) await adminToken(env);
  assert.equal((await settingsOf(env, await adminToken(env))).company, 'Extintores do Dono');
});
await test('Limpeza única: sem conseguir guardar a cópia de segurança, não limpa nada e tenta de novo depois', async () => {
  const env = mkEnv(); await adminToken(env);
  env.DB.raw.exec("DELETE FROM system_migrations WHERE name='identity_blank_v1'");
  const legacy = JSON.parse(env.DB.raw.prepare('SELECT data FROM app_state WHERE id=1').get().data); legacy.settings.company = 'Nome Antigo';
  env.DB.raw.prepare('UPDATE app_state SET data=? WHERE id=1').run(JSON.stringify(legacy));
  const good = env.MEDIA, put = good.put; good.put = async () => { throw new Error('R2 fora do ar'); };
  const token = await adminToken(env);
  assert.equal((await settingsOf(env, token)).company, 'Nome Antigo', 'nada foi apagado');
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM system_migrations WHERE name='identity_blank_v1'").get().n, 0, 'sem marcador, tentará de novo');
  good.put = put;
  assert.equal((await settingsOf(env, await adminToken(env))).company, '', 'com o armazenamento de volta, limpa');
  assert.ok(env.MEDIA.files.has('backups/antes-identidade-neutra.json'));
});
await test('A cópia de segurança nunca é apagada pela rotina de backups antigos e não pode ser baixada pela internet', async () => {
  const env = mkEnv(); const token = await adminToken(env);
  assert.ok(env.MEDIA.files.has('backups/antes-identidade-neutra.json'));
  await worker.scheduled({}, env, ctx); await new Promise(r => setTimeout(r, 50));
  assert.ok(env.MEDIA.files.has('backups/antes-identidade-neutra.json'));
  const r = await call(env, '/media/backups/antes-identidade-neutra.json'); assert.ok([403, 404].includes(r.status));
  assert.ok(token);
});

await test('Logo: o dono envia a imagem em Configurações e ela aparece na tela de entrada (nome e logo públicos)', async () => {
  const env = mkEnv(); const token = await adminToken(env);
  const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const state = await must(call(env, '/api/admin/state', { bearer: token })), doc = state.state || state;
  doc.settings.company = 'Minha Empresa'; doc.settings.logo = pixel; doc.settings.whatsapp = '86999990000';
  await must(call(env, '/api/admin/state', { method: 'PUT', bearer: token, body: state.state ? { ...state, state: doc } : doc }));
  const pub = await must(call(env, '/api/public'));
  assert.deepEqual(Object.keys(pub.settings).sort(), ['company', 'logo']); assert.equal(pub.settings.company, 'Minha Empresa');
  assert.match(pub.settings.logo, /^https:\/\/api\.teste\/media\/[0-9a-f-]+\.png$/); assert.deepEqual(pub.products, []);
  assert.equal((await call(env, new URL(pub.settings.logo).pathname)).status, 200, 'o logo abre pelo endereço público');
  assert.ok(!JSON.stringify(pub).includes('86999990000'), 'contatos não vazam na página pública');
});
await test('Empresa nova: nasce sem nome, sem logo, com as mesmas configurações padrão e sem identidade nenhuma', async () => {
  const env = mkEnv();
  const login = await must(call(env, '/api/master/login', { method: 'POST', body: { key: 'chave-de-gestao-de-teste-123456' } }));
  await must(call(env, '/api/master/companies', { method: 'POST', bearer: login.token, body: { name: 'Etiqueta Interna', slug: 'nova-empresa', adminUser: 'dono', adminPassword: 'Senha-Forte-123' } }), 201);
  const t = (await must(call(env, '/t/nova-empresa/api/login', { method: 'POST', body: { username: 'dono', password: 'Senha-Forte-123' } }))).token;
  const s = await must(call(env, '/t/nova-empresa/api/admin/state', { bearer: t })), st = s.state || s;
  assert.deepEqual([st.settings.company, st.settings.logo], ['', '']);
  assert.ok(!/protec|etiqueta interna/i.test(JSON.stringify(st.settings)), 'nenhum rastro de nome nas configurações');
  assert.ok(Array.isArray(st.types) && st.types.length > 0, 'mesmas configurações padrão (tipos de extintor)');
  assert.deepEqual((await must(call(env, '/t/nova-empresa/api/public'))).settings, { company: '', logo: '' });
});

console.error = quiet;
console.log(`\n${passed} testes passaram.`);
