// Teste da PÁGINA de gestão (clica nos botões num navegador simulado, ligado à API em memória).
// Opcional: precisa do jsdom, que não faz parte do projeto. Para rodar:
//   cd api-cloudflare && npm.cmd install --no-save --package-lock=false jsdom@26.1.0 && cd .. && node scripts/test-master-panel-ui.mjs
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
const themeButton=()=>d.querySelector('[data-theme-toggle]');
assert.ok(themeButton(),'alternância de tema no login');
const initialTheme=d.documentElement.dataset.theme;
themeButton().click();
assert.notEqual(d.documentElement.dataset.theme,initialTheme);
assert.equal(w.localStorage.getItem('protec-theme-mode'),d.documentElement.dataset.theme);
assert.match(themeButton().getAttribute('aria-label'),/Ativar modo (claro|escuro)/); step('alternância de tema persiste e informa a ação');
type(d.getElementById('key'),'chave-errada-errada'); submit(d.querySelector('form.login'));
await until(()=>d.querySelector('.error').textContent.includes('inválida'),'erro de chave'); step('chave errada mostra erro');
type(d.getElementById('key'),KEY); submit(d.querySelector('form.login'));
await until(()=>d.querySelector('.cards'),'painel'); step('chave certa abre o painel');
assert.ok(themeButton(),'alternância de tema no painel');
assert.equal(d.documentElement.dataset.theme,w.localStorage.getItem('protec-theme-mode')); step('tema permanece após login');
assert.equal(d.getElementById('key'),null);
assert.deepEqual([...d.querySelectorAll('.cards:not(.money) .stat')].map(s=>s.textContent),['1Empresas','1Ativas','0Bloqueadas']); step('resumo: 1 empresa, 1 ativa, 0 bloqueadas');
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
await until(()=>[...d.querySelectorAll('dialog')].find(x=>x.textContent.includes('Credenciais para repassar')),'credenciais da empresa');
assert.equal(d.querySelector('dialog [name=username]').value,'dono');
assert.equal(d.querySelector('dialog [name=password]').value,'Senha-Forte-123');
submit(d.querySelector('dialog form')); await until(()=>!d.querySelector('dialog'),'credenciais fechadas'); step('criação mostra as credenciais e permite fechá-las');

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
assert.deepEqual([...d.querySelectorAll('.cards:not(.money) .stat')].map(s=>s.textContent),['2Empresas','1Ativas','1Bloqueadas']); step('resumo atualiza: 1 bloqueada');
cbtn('Reativar').click(); await until(()=>card().querySelector('.badge').textContent==='Ativa'&&cbtn('Bloquear'),'reativada'); step('reativar');

// 7. senha do admin
const copyNormally=w.navigator.clipboard.writeText;
w.navigator.clipboard.writeText=async()=>{throw Error('Área de transferência indisponível')};
cbtn('Gerar nova senha').click(); await until(()=>d.querySelector('dialog[open]'),'confirmação da nova senha');
submit(d.querySelector('dialog form'));
await until(()=>[...d.querySelectorAll('dialog')].find(x=>x.textContent.includes('Credenciais para repassar')),'nova senha gerada');
const generatedPassword=dlgInput('password').value;
assert.ok(generatedPassword.length >= 8); step('gerar nova senha apresenta as credenciais');
await until(()=>[...d.querySelectorAll('.toast')].some(t=>t.textContent.includes('Não foi possível copiar automaticamente')),'aviso de cópia manual');
assert.equal(d.querySelectorAll('dialog').length,1,'falha de cópia não deve abrir outro diálogo');
assert.doesNotMatch(d.querySelector('dialog').textContent,/já foi copiada/);
assert.equal(dlgInput('password').value,generatedPassword,'a senha deve continuar disponível');
step('credenciais permanecem visíveis e aviso é correto se cópia falhar');
w.navigator.clipboard.writeText=copyNormally;
const loginNew=await worker.fetch(new Request('https://api.teste/t/sul-extintores/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'dono',password:generatedPassword})}),env,ctx); assert.equal(loginNew.status,200); step('a nova senha realmente funciona no login da empresa');
submit(d.querySelector('dialog form')); await until(()=>!d.querySelector('dialog'),'nova senha fechada');

// 7b. cobrança: planos, Pix e cobrança de uma empresa
const wide=()=>d.querySelector('dialog.wide');
const wbtn=t=>[...wide().querySelectorAll('button')].find(b=>b.textContent.trim()===t);
const topDialog=()=>[...d.querySelectorAll('dialog[open]')].pop();
const tbtn=t=>[...topDialog().querySelectorAll('button')].find(b=>b.textContent.trim()===t);
assert.match(d.querySelector('.cards.money').textContent,/Recebido no mês.*A receber no mês.*Em atraso/s); step('resumo financeiro aparece no topo');
btn('Planos').click(); await until(()=>wide(),'planos');
assert.match(wide().textContent,/Nenhum plano ainda/); step('planos: começa vazio');
wbtn('Novo plano').click(); await until(()=>d.querySelectorAll('dialog[open]').length===2,'novo plano');
type(dlgInput('name'),'Básico'); type(dlgInput('price'),'abc'); submit(topDialog().querySelector('form'));
await until(()=>topDialog().querySelector('.error').textContent.includes('valor válido'),'valor inválido'); step('plano: valor inválido mostra erro');
type(dlgInput('price'),'99,90'); submit(topDialog().querySelector('form'));
await until(()=>wide()&&wide().textContent.includes('R$')&&wide().textContent.includes('99,90'),'plano criado'); step('criar plano com valor em reais');
wbtn('Novo plano').click(); await until(()=>d.querySelectorAll('dialog[open]').length===2,'novo plano 2');
type(dlgInput('name'),'<img src=x onerror="window.__xss=2">'); type(dlgInput('price'),'199'); submit(topDialog().querySelector('form'));
await until(()=>wide()&&wide().textContent.includes('onerror'),'segundo plano'); step('segundo plano');
assert.equal(d.querySelector('img'),null); assert.equal(w.__xss,undefined); step('nome de plano malicioso aparece como texto');
[...wide().querySelectorAll('.inv')].find(x=>x.textContent.includes('onerror')).querySelector('button:nth-child(2)').click();
await until(()=>wide()&&wide().textContent.includes('onerror')&&wide().textContent.includes('desativado'),'desativado'); step('desativar plano');
wbtn('Fechar').click(); assert.equal(wide(),null);

btn('Meu Pix').click(); await until(()=>d.querySelector('dialog[open]'),'pix');
type(dlgInput('pixKey'),'chave-valida-123'); type(dlgInput('pixName'),''); type(dlgInput('pixCity'),''); submit(d.querySelector('dialog form'));
await until(()=>d.querySelector('dialog .error').textContent.includes('nome do recebedor'),'erro pix'); step('Pix: exige nome e cidade');
type(dlgInput('pixName'),'Dono do Sistema'); type(dlgInput('pixCity'),'Teresina'); submit(d.querySelector('dialog form'));
await until(()=>[...d.querySelectorAll('.toast')].some(t=>t.textContent==='Pix salvo'),'pix salvo'); step('Pix salvo');

assert.match(card().textContent,/Escolha um plano/); assert.match(card().textContent,/Sem plano/); step('empresa nova aparece "Sem plano"');
cbtn('Cobrança').click(); await until(()=>wide(),'cobrança');
assert.match(wide().querySelector('h2').textContent,/Cobrança · Extintores do Sul/); step('abre a tela de cobrança da empresa');
const sel=wide().querySelector('select[name=planId]'); assert.ok([...sel.options].some(o=>o.textContent.startsWith('Básico')),'plano ativo aparece'); assert.ok(![...sel.options].some(o=>o.textContent.startsWith('<img')),'plano desativado não aparece'); step('só planos ativos podem ser escolhidos');
const basicId=[...sel.options].find(o=>o.textContent.startsWith('Básico')).value;
sel.value=basicId; wide().querySelector('[name=dueDay]').value='0'; wbtn('Salvar configuração').click();
await until(()=>wide().querySelector('.error').textContent.includes('Dia de vencimento'),'dia inválido'); step('dia de vencimento inválido mostra erro');
wide().querySelector('[name=dueDay]').value='10'; wide().querySelector('[name=graceDays]').value='5'; wbtn('Salvar configuração').click();
await until(()=>[...d.querySelectorAll('.toast')].some(t=>t.textContent==='Cobrança salva')&&wide()?.querySelector('select[name=planId]').value===basicId,'config salva'); step('salvar plano, vencimento e tolerância');
assert.match(card().textContent,/Básico · R\$\s?99,90\/mês · vence dia 10/); step('o cartão da empresa mostra plano e valor');
wbtn('Nova cobrança').click(); await until(()=>d.querySelectorAll('dialog[open]').length===2,'nova cobrança');
type(dlgInput('reference'),new Date().toISOString().slice(0,7)); type(dlgInput('amount'),'120,50'); submit(topDialog().querySelector('form'));
await until(()=>wide()&&wide().querySelector('.inv')&&wide().textContent.includes('120,50'),'cobrança criada'); step('criar cobrança avulsa de R$ 120,50');
await until(()=>[...wide().querySelectorAll('button')].some(b=>b.textContent==='Copiar Pix'),'botão pix');
tbtn('Copiar Pix').click(); await until(()=>w.__copied&&w.__copied.startsWith('000201'),'pix copiado');
assert.ok(w.__copied.includes('br.gov.bcb.pix')&&w.__copied.includes('120.50')&&w.__copied.includes('DONO DO SISTEMA')); step('copiar o "copia e cola" do Pix com o valor certo');
wbtn('Marcar como pago').click(); await until(()=>d.querySelectorAll('dialog[open]').length===2,'pagar');
assert.equal(dlgInput('method').value,'pix'); assert.match(dlgInput('paidAt').value,/^\d{4}-\d{2}-\d{2}$/);
type(dlgInput('note'),'Pix do dono'); submit(topDialog().querySelector('form'));
await until(()=>wide()&&wide().textContent.includes('Paga em')&&wide().textContent.includes('Pix do dono'),'paga'); step('registrar pagamento com observação');
assert.ok(![...wide().querySelectorAll('button')].some(b=>b.textContent==='Marcar como pago'),'cobrança paga não tem mais botões'); step('cobrança paga fica sem botões de ação');
wbtn('Fechar').click();
await until(()=>[...d.querySelectorAll('.cards.money .stat')][0].textContent.includes('120,50'),'recebido no mês'); step('"Recebido no mês" soma o pagamento: '+d.querySelector('.cards.money .stat').textContent);
btn('Atualizar cobranças').click(); await until(()=>[...d.querySelectorAll('.toast')].some(t=>/cobrança\(s\) criada\(s\)/.test(t.textContent)),'rodar cobranças'); step('botão "Atualizar cobranças" roda a rotina');

// 8. sessão expirada volta ao login; sair
env.DB.raw.exec('UPDATE master_sessions SET expires_at=1');
cbtn('Renomear').click(); await until(()=>d.querySelector('dialog[open]'),'renomear 2'); type(dlgInput('name'),'Qualquer'); submit(d.querySelector('dialog form'));
await until(()=>d.getElementById('key'),'voltou ao login'); assert.match(d.querySelector('.error').textContent,/Sessão expirada/); step('sessão expirada leva de volta ao login com aviso');
type(d.getElementById('key'),KEY); submit(d.querySelector('form.login')); await until(()=>d.querySelector('.cards'),'painel de novo');
btn('Sair').click(); await until(()=>d.getElementById('key'),'saiu'); assert.equal(w.sessionStorage.getItem('protec_master_token'),null); step('sair apaga a sessão e volta ao login');
console.log('\n'+ok+' verificações da página passaram. CSP usada: '+csp.slice(0,60)+'…');
process.exit(0);
