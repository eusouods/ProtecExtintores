// Opcional: npm install --no-save --package-lock=false jsdom@26.1.0 dentro de api-cloudflare.
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import worker from '../api-cloudflare/src/index.js';
import {makeD1,makeR2} from './lib/fake-cloudflare.mjs';
let JSDOM;
try{({JSDOM}=createRequire(new URL('../api-cloudflare/package.json',import.meta.url))('jsdom'));}
catch{console.log('jsdom não instalado: teste interativo do gestor Pages ignorado.');process.exit(0)}
const KEY='chave-de-gestao-de-teste-123456';
const env={DB:makeD1(),MEDIA:makeR2(),ADMIN_USER:'admin',ADMIN_PASSWORD:'Senha-Principal-123',PUBLIC_API_URL:'https://api.teste',ALLOWED_ORIGIN:'https://eusouods.github.io',MASTER_KEY:KEY,SITE_URL:'https://site.teste/app/'};
const ctx={waitUntil:p=>p};
await worker.fetch(new Request('https://api.teste/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:'Senha-Principal-123'})}),env,ctx);
const html=readFileSync(new URL('../site/gestor/index.html',import.meta.url),'utf8');
const script=readFileSync(new URL('../site/gestor/gestor.js',import.meta.url),'utf8');
const dom=new JSDOM(html,{runScripts:'outside-only',url:'https://eusouods.github.io/ProtecExtintores/gestor/',pretendToBeVisual:true});
const w=dom.window,d=w.document;let authorizedCalls=0;
Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async()=>{}}});
w.fetch=(u,o={})=>{
 const request=new Request(u,o);if(request.headers.has('Authorization'))authorizedCalls++;
 return worker.fetch(request,env,ctx);
};
w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','')};
w.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open')};
w.eval(script);
async function until(check,label){for(let i=0;i<100;i++){if(check())return;await new Promise(r=>setTimeout(r,25))}throw Error('Tempo esgotado: '+label)}
await until(()=>d.querySelector('form.login'),'login');
d.getElementById('key').value=KEY;
d.querySelector('form.login').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
await until(()=>d.querySelector('.cards'),'visão geral');
assert.ok(authorizedCalls>0,'a sessão em memória precisa autorizar a API');
assert.equal(w.sessionStorage.getItem('protec_master_token'),null);
assert.equal(w.localStorage.getItem('protec_master_token'),null);
assert.match(d.querySelector('.company').textContent,/Empresa principal/);
const link=[...d.querySelectorAll('.company a')].find(a=>a.textContent==='Abrir site');
assert.equal(link.href,'https://eusouods.github.io/ProtecExtintores/');
const button=(root,text)=>[...root.querySelectorAll('button')].find(b=>b.textContent.trim()===text);
const submit=form=>form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
w.navigator.clipboard.writeText=async()=>{throw Error('Área de transferência indisponível')};
button(d,'Nova empresa').click();await until(()=>d.querySelector('dialog[open]'),'nova empresa');
for(const [name,value] of Object.entries({name:'Empresa teste',slug:'empresa-teste',adminUser:'dono',adminPassword:'Senha-Forte-123'}))d.querySelector('dialog [name="'+name+'"]').value=value;
submit(d.querySelector('dialog form'));
await until(()=>d.querySelectorAll('.company').length===2,'empresa criada');
await until(()=>d.querySelector('dialog')?.textContent.includes('Credenciais para repassar'),'credenciais');
assert.equal(d.querySelector('dialog [name=link]').value,'https://eusouods.github.io/ProtecExtintores/?empresa=empresa-teste');
await until(()=>[...d.querySelectorAll('.toast')].some(t=>t.textContent.includes('Não foi possível copiar automaticamente')),'aviso de cópia manual');
assert.equal(d.querySelectorAll('dialog').length,1,'uma falha de cópia deve manter um único diálogo de credenciais');
assert.doesNotMatch(d.querySelector('dialog').textContent,/já foi copiada/);
submit(d.querySelector('dialog form'));await until(()=>!d.querySelector('dialog'),'fechar credenciais');
const card=()=>[...d.querySelectorAll('.company')].find(c=>c.textContent.includes('empresa-teste'));
button(card(),'Renomear').click();await until(()=>d.querySelector('dialog[open]'),'renomear');
d.querySelector('dialog [name=name]').value='Empresa atualizada';submit(d.querySelector('dialog form'));
await until(()=>card()?.querySelector('h2')?.textContent==='Empresa atualizada','empresa renomeada');
w.close();console.log('Gestor Pages: login em API simulada, links e sessão apenas em memória verificados.');
