// Teste da PÁGINA de gestão (clica nos botões num navegador simulado, ligado à API em memória).
// Opcional: precisa do jsdom, que não faz parte do projeto. Para rodar:
//   cd api-cloudflare && npm.cmd install --no-save jsdom && cd .. && node scripts/test-master-panel-ui.mjs
import { createRequire } from 'node:module';
let JSDOM;
try { ({ JSDOM } = createRequire(new URL('../api-cloudflare/package.json', import.meta.url))('jsdom')); }
catch { console.log('jsdom não está instalado: teste da página ignorado (veja o comando no topo deste arquivo).'); process.exit(0); }
import assert from 'node:assert/strict';
import worker from '../api-cloudflare/src/index.js';
import { makeD1, makeR2 } from './lib/fake-cloudflare.mjs';
const KEY='chave-de-gestao-de-teste-123456';
const env={DB:makeD1(),MEDIA:makeR2(),ADMIN_USER:'admin',ADMIN_PASSWORD:'Senha-Principal-123',PUBLIC_API_URL:'https://api.teste',ALLOWED_ORIGIN:'',MASTER_KEY:KEY,SITE_URL:'https://site.teste/app/'};
const ctx={waitUntil:p=>p};
const origErr=console.error; console.error=(...a)=>{if(!/ExperimentalWarning/.test(a.join(' ')))origErr(...a)};
// a empresa principal já tem dados em produção
await worker.fetch(new Request('https://api.teste/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:'Senha-Principal-123'})}),env,ctx);
const page=await worker.fetch(new Request('https://api.teste/api/master/painel'),env,ctx);
const html=await page.text();
const csp=page.headers.get('Content-Security-Policy');
const dom=new JSDOM(html,{runScripts:'dangerously',url:'https://api.teste/api/master/painel',pretendToBeVisual:true,beforeParse(w){
  w.fetch=(u,o={})=>worker.fetch(new Request(new URL(u,'https://api.teste'),o),env,ctx);
  w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','')};
  w.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open')};
  w.__copied=null; Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async t=>{w.__copied=t}}});
}});
const w=dom.window, d=w.document;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const until=async(fn,label)=>{for(let i=0;i<80;i++){try{const v=fn();if(v)return v}catch{}await sleep(25)}throw new Error('Tempo esgotado: '+label)};
const btn=text=>[...d.querySelectorAll('button')].find(b=>b.textContent.trim()===text);
const type=(el,v)=>{el.value=v};
const submit=f=>f.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
const dlgInput=name=>d.querySelector('dialog [name="'+name+'"]');
let ok=0; const step=(m)=>{ok++;console.log('ok -',m)};

// 1. tela de login
await until(()=>d.getElementById('key'),'tela de login'); step('abre na tela de login');
type(d.getElementById('key'),'chave-errada-errada'); submit(d.querySelector('form.login'));
await until(()=>d.querySelector('.error').textContent.includes('inválida'),'erro de chave'); step('chave errada mostra erro');
type(d.getElementById('key'),KEY); submit(d.querySelector('form.login'));
await until(()=>d.querySelector('.cards'),'painel'); step('chave certa abre o painel');
assert.equal(d.getElementById('key'),null);
assert.deepEqual([...d.querySelectorAll('.stat')].map(s=>s.textContent),['1Empresas','1Ativas','0Bloqueadas']); step('resumo: 1 empresa, 1 ativa, 0 bloqueadas');
assert.match(d.querySelector('.company').textContent,/Empresa principal · protec/); assert.ok(!btn('Bloquear'),'principal sem botão Bloquear'); step('principal aparece sem botão de bloquear');
assert.ok(w.sessionStorage.getItem('protec_master_token'),'sessão guardada só na aba'); assert.ok(!w.sessionStorage.getItem('protec_master_token').includes(KEY)); step('a chave não é guardada, só a sessão');

// 2. nova empresa (com nome malicioso)
btn('Nova empresa').click(); await until(()=>d.querySelector('dialog[open]'),'diálogo nova empresa');
const evil='<img src=x onerror="window.__xss=1">';
type(dlgInput('name'),evil); type(dlgInput('slug'),'sul-extintores'); type(dlgInput('adminUser'),'dono'); type(dlgInput('adminPassword'),'Senha-Forte-123');
submit(d.querySelector('dialog form'));
await until(()=>d.querySelectorAll('.company').length===2,'empresa criada'); step('criar empresa pelo painel');
assert.equal(d.querySelector('img'),null); assert.equal(w.__xss,undefined);
assert.ok([...d.querySelectorAll('.company h2')].some(h=>h.textContent===evil)); step('nome malicioso aparece como texto, sem executar nada');
assert.equal(d.querySelector('dialog'),null,'diálogo fecha');

// 3. senha curta mostra erro dentro do diálogo
btn('Nova empresa').click(); await until(()=>d.querySelector('dialog[open]'),'diálogo 2');
type(dlgInput('name'),'Outra'); type(dlgInput('slug'),'sul-extintores'); type(dlgInput('adminUser'),'dono'); type(dlgInput('adminPassword'),'Senha-Forte-123');
submit(d.querySelector('dialog form')); await until(()=>d.querySelector('dialog .error').textContent.includes('Já existe'),'erro de repetida'); step('endereço repetido mostra o erro no diálogo e não fecha');
[...d.querySelectorAll('dialog button')].find(b=>b.textContent==='Cancelar').click(); assert.equal(d.querySelector('dialog'),null); step('cancelar fecha o diálogo');

const card=()=>[...d.querySelectorAll('.company')].find(c=>c.textContent.includes('sul-extintores'));
const cbtn=t=>[...card().querySelectorAll('button')].find(b=>b.textContent.trim()===t);

// 4. renomear
cbtn('Renomear').click(); await until(()=>d.querySelector('dialog[open]'),'renomear');
type(dlgInput('name'),'Extintores do Sul'); submit(d.querySelector('dialog form'));
await until(()=>card()?.querySelector('h2').textContent==='Extintores do Sul','renomeado'); step('renomear');

// 5. copiar link
cbtn('Copiar link').click(); await until(()=>w.__copied,'link copiado');
assert.equal(w.__copied,'https://site.teste/app/?empresa=sul-extintores'); step('copiar link: '+w.__copied);
const open=[...card().querySelectorAll('a')].find(a=>a.textContent==='Abrir site'); assert.equal(open.getAttribute('href'),w.__copied); assert.equal(open.getAttribute('rel'),'noopener noreferrer'); step('abrir site aponta para o mesmo link, com rel seguro');

// 6. bloquear / reativar
cbtn('Bloquear').click(); await until(()=>d.querySelector('dialog[open]'),'bloquear');
assert.match(d.querySelector('dialog').textContent,/Bloquear Extintores do Sul\?/); submit(d.querySelector('dialog form'));
await until(()=>card().querySelector('.badge').textContent==='Bloqueada'&&cbtn('Reativar'),'bloqueada'); step('bloquear mostra "Bloqueada" e troca o botão por Reativar');
assert.deepEqual([...d.querySelectorAll('.stat')].map(s=>s.textContent),['2Empresas','1Ativas','1Bloqueadas']); step('resumo atualiza: 1 bloqueada');
cbtn('Reativar').click(); await until(()=>card().querySelector('.badge').textContent==='Ativa'&&cbtn('Bloquear'),'reativada'); step('reativar');

// 7. senha do admin
cbtn('Senha do admin').click(); await until(()=>d.querySelector('dialog[open]'),'senha');
type(dlgInput('password'),'Nova-Senha-123'); submit(d.querySelector('dialog form'));
await until(()=>[...d.querySelectorAll('.toast')].some(t=>t.textContent==='Senha trocada'),'senha trocada'); step('trocar senha do administrador');
const loginNew=await worker.fetch(new Request('https://api.teste/t/sul-extintores/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'dono',password:'Nova-Senha-123'})}),env,ctx); assert.equal(loginNew.status,200); step('a nova senha realmente funciona no login da empresa');

// 8. sessão expirada volta ao login; sair
env.DB.raw.exec('UPDATE master_sessions SET expires_at=1');
cbtn('Renomear').click(); await until(()=>d.querySelector('dialog[open]'),'renomear 2'); type(dlgInput('name'),'Qualquer'); submit(d.querySelector('dialog form'));
await until(()=>d.getElementById('key'),'voltou ao login'); assert.match(d.querySelector('.error').textContent,/Sessão expirada/); step('sessão expirada leva de volta ao login com aviso');
type(d.getElementById('key'),KEY); submit(d.querySelector('form.login')); await until(()=>d.querySelector('.cards'),'painel de novo');
btn('Sair').click(); await until(()=>d.getElementById('key'),'saiu'); assert.equal(w.sessionStorage.getItem('protec_master_token'),null); step('sair apaga a sessão e volta ao login');
console.log('\n'+ok+' verificações da página passaram. CSP usada: '+csp.slice(0,60)+'…');
process.exit(0);
