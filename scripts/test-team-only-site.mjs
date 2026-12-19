// Teste do SITE inteiro: abre a página num navegador simulado ligado à API em memória e confere que
// ela abre direto na entrada da equipe, sem marca, sem loja e sem área de cliente.
// Opcional: precisa do jsdom (cd api-cloudflare && npm.cmd install --no-save --package-lock=false jsdom@26.1.0) e roda com
//   node scripts/test-team-only-site.mjs
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import worker from '../api-cloudflare/src/index.js';
import { makeD1, makeR2 } from './lib/fake-cloudflare.mjs';

let JSDOM, ResourceLoader, VirtualConsole;
try { ({ JSDOM, ResourceLoader, VirtualConsole } = createRequire(new URL('../api-cloudflare/package.json', import.meta.url))('jsdom')); }
catch { console.log('jsdom não está instalado: teste do site ignorado (veja o comando no topo deste arquivo).'); process.exit(0); }

const SITE = new URL('../site/', import.meta.url), ORIGIN = 'https://eusouods.github.io', BASE = ORIGIN + '/ProtecExtintores/';
const API = 'https://protecextintores-api.eusouods.workers.dev';
const env = { DB: makeD1(), MEDIA: makeR2(), ADMIN_USER: 'admin', ADMIN_PASSWORD: 'Senha-Principal-123', PUBLIC_API_URL: API, ALLOWED_ORIGIN: ORIGIN, MASTER_KEY: 'chave-de-gestao-de-teste-123456' };
const ctx = { waitUntil: p => p };
const quiet = console.error; console.error = (...a) => { if (!/ExperimentalWarning/.test(a.join(' '))) quiet(...a); };
const apiCalls = [];

class Local extends ResourceLoader {
  fetch(url) {
    const u = new URL(url);
    if (u.origin === ORIGIN) { const file = new URL('.' + u.pathname.replace('/ProtecExtintores', ''), SITE); return Promise.resolve(existsSync(file) ? readFileSync(file) : Buffer.from('')); }
    return Promise.resolve(Buffer.from(''));
  }
}
let errors = [];
async function openSite() {
  errors = [];
const virtualConsole = new VirtualConsole(); virtualConsole.on('jsdomError', e => errors.push(String(e.cause?.stack || e.detail?.stack || e.message || e).slice(0, 600)));
const opened = await JSDOM.fromFile(fileURLToPath(new URL('index.html', SITE)), {
  url: BASE, runScripts: 'dangerously', resources: new Local(), pretendToBeVisual: true, virtualConsole,
  beforeParse(w) {
    w.fetch = (input, init = {}) => {
      const url = new URL(typeof input === 'string' ? input : input.url, BASE);
      if (url.origin !== API) return Promise.resolve(new Response('', { status: 404 }));
      apiCalls.push((init.method || 'GET') + ' ' + url.pathname);
      return worker.fetch(new Request(url, init), env, ctx);
    };
    w.matchMedia = w.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
    w.scrollTo = () => {}; w.HTMLElement.prototype.scrollIntoView = () => {};
    w.HTMLDialogElement.prototype.showModal = function(){this.setAttribute('open','')};
    w.HTMLDialogElement.prototype.close = function(){this.removeAttribute('open')};
    if (!('sizes' in w.HTMLLinkElement.prototype)) Object.defineProperty(w.HTMLLinkElement.prototype, 'sizes', {get(){return {value:this.getAttribute('sizes') || ''}}});
    w.IntersectionObserver = w.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
    w.ResizeObserver = w.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
    w.structuredClone = globalThis.structuredClone;
    // Node's Request expects an AbortSignal from its own realm.
    w.AbortController = globalThis.AbortController;
    Object.defineProperty(w.navigator, 'serviceWorker', { value: { register: async () => ({ addEventListener() {}, update: async () => {} }), ready: new Promise(() => {}), addEventListener() {}, getRegistrations: async () => [], controller: null }, configurable: true });
    w.requestIdleCallback = w.requestIdleCallback || (fn => setTimeout(fn, 1));
  }
});
  return opened;
}
const dom = await openSite();
const w = dom.window, d = w.document;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, label) => { for (let i = 0; i < 120; i++) { try { const v = fn(); if (v) return v; } catch {} await sleep(25); } throw new Error('Tempo esgotado: ' + label + '\nerros: ' + errors.join(' | ')); };
const visible = id => { const el = d.getElementById(id); return Boolean(el) && !el.classList.contains('hidden') && w.getComputedStyle(el).display !== 'none'; };
let ok = 0; const step = m => { ok++; console.log('ok -', m); };

await until(() => visible('login'), 'tela de entrada');
step('abre direto na entrada da equipe');
assert.equal(visible('store'), false); step('a loja não aparece');
assert.equal(d.title, 'Painel'); step('título da aba neutro: ' + d.title);
const clone = d.body.cloneNode(true); clone.querySelectorAll('script,style,noscript').forEach(el => el.remove());
const hits = [...clone.textContent.matchAll(/.{0,40}protec.{0,40}/gi)].map(m => m[0].replace(/\s+/g, ' '));
assert.deepEqual(hits, [], 'menções a Protec no texto da página: ' + hits.join(' || '));
step('nenhuma menção a "Protec" no texto da página');
const visibleLogos = [...d.querySelectorAll('img')].filter(i => /company-logo|protec/i.test(String(i.getAttribute('src') || '').split('?')[0] + ' ' + i.className)); assert.equal(visibleLogos.length, 0); step('nenhum logo na página');
assert.equal(d.getElementById('loginBrand').textContent, 'Painel'); step('nome mostrado é o neutro "Painel"');
assert.ok(!d.querySelector('#login .btn-soft[onclick*="showStore"]') || w.getComputedStyle(d.querySelector('#login .btn-soft[onclick*="showStore"]')).display === 'none'); step('sem botão para voltar à loja');
assert.ok(![...d.querySelectorAll('link[rel=manifest],link[rel=icon],link[rel=apple-touch-icon]')].some(l => /protec|company-logo/i.test(new URL(l.getAttribute('href'), BASE).pathname.split('/').pop())), 'ícones neutros'); step('manifesto e ícones sem marca');
assert.equal(w.PROTEC_FEATURES.customerArea, false); assert.equal(w.PROTEC_EMPRESA.cnpj, ''); step('configuração sem CNPJ nem contatos');

// a API recusa as rotas do cliente
const ask = (path, init) => worker.fetch(new Request(API + path, init), env, ctx);
for (const [p, m] of [['/api/customer/session', 'GET'], ['/api/customer/login', 'POST'], ['/api/public/orders', 'POST'], ['/api/public/reviews', 'GET'], ['/api/public/track', 'POST'], ['/t/qualquer/api/customer/login', 'POST']]) {
  const r = await ask(p, { method: m, headers: { 'Content-Type': 'application/json' }, ...(m === 'POST' ? { body: '{}' } : {}) });
  assert.ok([404].includes(r.status), p + ' => ' + r.status);
}
step('a API recusa as rotas de cliente e da loja');
const pub = await (await ask('/api/public')).json(); assert.deepEqual(Object.keys(pub.settings).sort(), ['company', 'logo']); assert.deepEqual(pub.products, []); step('a página pública da API só devolve nome e logo (vazios)');

// login do administrador
d.getElementById('loginUser')?.setAttribute('value', 'admin');
const user = d.querySelector('#login input[type=text], #login input[name=username], #login input:not([type=password])'), pass = d.querySelector('#login input[type=password]');
assert.ok(user && pass, 'campos de login');
user.value = 'admin'; pass.value = 'Senha-Principal-123';
(d.querySelector('#login form') || user.form).dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
try { await until(() => visible('dashboard'), 'painel do administrador'); }
catch (error) { error.message += '\nlogin: ' + d.getElementById('loginError')?.textContent + '\nrequisições: ' + apiCalls.join(', '); throw error; }
step('login do administrador abre o painel');
const nav = [...d.querySelectorAll('.side-nav button')].filter(b => w.getComputedStyle(b).display !== 'none' && !b.hidden).map(b => b.textContent.trim());
for (const gone of ['Produtos da loja', 'Pedidos', 'Garantias', 'Avaliações']) assert.ok(!nav.some(t => t.includes(gone)), gone + ' deveria sumir do menu');
for (const kept of ['Manutenções', 'Extintores', 'Funcionários', 'Configurações']) assert.ok(nav.some(t => t.includes(kept)), kept + ' deveria continuar no menu');
step('menu do administrador sem os itens da loja: ' + nav.join(', '));
assert.equal(visible('store'), false); assert.equal([...d.querySelectorAll('.brand-mark')].filter(m => m.querySelector('img')).length, 0); step('painel sem logo');
w.go?.('orders'); await sleep(100); assert.ok(!/Pedidos/.test(d.querySelector('.admin-top .crumb, .admin-top h1, #pageTitle')?.textContent || ''), 'página de pedidos não abre'); step('a página "Pedidos" não abre nem por link direto');

// identidade configurada pelo dono: aparece na tela de entrada de quem abre o site
const token = (await (await ask('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'Senha-Principal-123' }) })).json()).token;
const current = await (await ask('/api/admin/state', { headers: { Authorization: 'Bearer ' + token } })).json(), doc = current.state || current;
doc.settings.company = 'Extintores do Dono'; doc.settings.logo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const saved = await ask('/api/admin/state', { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(current.state ? { ...current, state: doc } : doc) });
assert.equal(saved.status, 200);
const second = await openSite(); const w2 = second.window, d2 = w2.document;
await until(() => d2.getElementById('login') && !d2.getElementById('login').classList.contains('hidden') && d2.getElementById('loginBrand').textContent === 'Extintores do Dono', 'identidade na entrada');
step('o nome que o dono configurou aparece na tela de entrada: ' + d2.getElementById('loginBrand').textContent);
await until(() => [...d2.querySelectorAll('#login .brand-mark img')].some(i => /\/media\/[0-9a-f-]+\.png$/.test(i.getAttribute('src'))), 'logo na entrada');
step('o logo que o dono enviou aparece na tela de entrada');

// depois de entrar, o painel mostra o nome e o logo do dono
const u2 = d2.querySelector('#login input:not([type=password])'), p2 = d2.querySelector('#login input[type=password]');
u2.value = 'admin'; p2.value = 'Senha-Principal-123';
(d2.querySelector('#login form') || u2.form).dispatchEvent(new w2.Event('submit', { bubbles: true, cancelable: true }));
await until(() => { const el = d2.getElementById('dashboard'); return el && !el.classList.contains('hidden'); }, 'painel do dono');
await until(() => d2.getElementById('sideBrand').textContent === 'Extintores do Dono' && [...d2.querySelectorAll('#dashboard .brand-mark img')].length > 0, 'identidade no painel');
step('depois do login, o painel mostra o nome e o logo do dono');
console.log('\n' + ok + ' verificações do site passaram.');
process.exit(0);
