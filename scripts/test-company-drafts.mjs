// Exercita o mesmo navegador em duas empresas e com contas diferentes.
// A página e o Worker são locais. Nenhuma requisição é enviada à API publicada.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {existsSync,readFileSync} from 'node:fs';
import {extname,resolve,sep} from 'node:path';
import worker from '../api-cloudflare/src/index.js';
import {makeD1,makeR2} from './lib/fake-cloudflare.mjs';

const {chromium}=createRequire(new URL('../api-cloudflare/package.json',import.meta.url))('playwright-core');
const site=resolve(import.meta.dirname,'../site');
const api=readFileSync(resolve(site,'config.js'),'utf8').match(/PROTEC_API_BASE_URL\s*=\s*['"]([^'"]+)/)[1];
const origin='https://painel.test', password='Apenas-Local-QA-2026';
const env={DB:makeD1(),MEDIA:makeR2(),ADMIN_USER:'admin',ADMIN_PASSWORD:password,ALLOWED_ORIGIN:origin,
  MASTER_KEY:'chave-gestor-de-teste-2026',PUBLIC_API_URL:api};
const run=request=>worker.fetch(request,env,{waitUntil:p=>p});
async function call(path,{body,method=body?'POST':'GET',token,headers={}}={}) {
  const response=await run(new Request(api+path,{method,headers:{'Content-Type':'application/json',
    'CF-Connecting-IP':'192.0.2.5',...(token?{authorization:'Bearer '+token}:{}),...headers},
    body:body?JSON.stringify(body):undefined}));
  const data=await response.json();
  assert.ok(response.ok,path+' '+response.status+' '+data.error);
  return data;
}
const {token}=await call('/api/login',{body:{username:'admin',password}});
await call('/api/master/companies',{headers:{'X-Master-Key':env.MASTER_KEY},
  body:{slug:'filial',name:'Filial de teste',adminUser:'admin',adminPassword:password}});
const employees=['tecnico1','tecnico2'],state=await call('/api/admin/state',{token});
for(const username of employees) state.employees.push({id:'id-'+username,name:username});
await call('/api/admin/state',{method:'PUT',body:state,token});
for(const username of employees) await call('/api/admin/users',{token,body:{employeeId:'id-'+username,username,password}});

const executablePath=process.env.PROTEC_TEST_CHROME||(process.platform==='win32'?'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe':'/usr/bin/google-chrome');
const browser=await chromium.launch({executablePath,headless:true,args:['--disable-background-networking','--disable-extensions']});
try {
  const context=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce'});
  const errors=[];
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin===new URL(api).origin) {
      const result=await run(new Request(url,{method:req.method(),
        headers:{...req.headers(),origin,'CF-Connecting-IP':'192.0.2.10'},body:req.postDataBuffer()||undefined}));
      return route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:Buffer.from(await result.arrayBuffer())});
    }
    if(url.origin!==origin)return route.abort();
    if(url.pathname==='/semente')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Teste</title>'});
    const path=resolve(site,'.'+(url.pathname==='/'?'/index.html':url.pathname));
    if(!path.startsWith(site+sep)||!existsSync(path))return route.abort();
    const mime={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.webmanifest':'application/manifest+json'};
    return route.fulfill({path,contentType:mime[extname(path)]});
  });
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(15000);

  // Um registro anterior à separação não tem empresa comprovada. Não migrar nem apagar.
  await page.goto(origin+'/semente');
  async function legacy(seed) {
    return page.evaluate(write=>new Promise((resolve,reject)=>{
      const request=indexedDB.open('protecextintores-offline-v1',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('vault');
      request.onerror=()=>reject(request.error);
      request.onsuccess=()=>{
        const db=request.result,tx=db.transaction('vault',write?'readwrite':'readonly'),store=tx.objectStore('vault');
        if(write)store.put(new Uint8Array([9,2,7,5]),'draft:admin:admin:create');
        const entry=store.get('draft:admin:admin:create');
        const keys=store.getAllKeys();
        tx.oncomplete=()=>{db.close();resolve({keys:keys.result,bytes:Array.from(entry.result||[])})};
        tx.onerror=()=>reject(tx.error);
      };
    }),seed);
  }
  const old=await legacy(true);
  assert.deepEqual(old.bytes,[9,2,7,5]);

  async function visit(company,username,expected='',entry='') {
    await page.goto(origin+'/'+(company==='protec'?'':'?empresa='+company));
    await page.locator('#username').waitFor();
    assert.equal(await page.evaluate(()=>window.PROTEC_COMPANY),company);
    assert.equal(await page.evaluate(()=>localStorage.getItem('protecextintores_session')),null);
    await page.locator('#username').fill(username);
    await page.locator('#password').fill(password);
    await page.locator('#loginForm button[type=submit]').click();
    const admin=username==='admin';
    if(admin) await page.locator('#opsNewService').waitFor();
    else await page.waitForFunction(()=>window.offlineServices?.ready);
    const id=admin?'admin:1':'employee:id-'+username;
    const hasDraft=await page.evaluate(()=>window.offlineServices.hasRegistrationDraft());
    assert.equal(hasDraft,Boolean(expected),company+' / '+username+' · presença do rascunho');
    await page.evaluate(()=>window.openService());
    const choice=page.locator('#editForm [name=clientChoice]'),client=page.locator('#editForm [name=clientName]');
    await choice.waitFor();
    assert.equal(await choice.inputValue(),expected?'__new__':'__self__');
    assert.equal(await client.inputValue(),expected,company+' / '+username+' · cliente recuperado');
    if(entry) {
      await choice.selectOption('__new__');
      await client.fill(entry);
      // Aguarda a transação do cofre. O indicador visual pode refletir uma gravação anterior.
      await page.waitForFunction(async ({id,entry})=>{
        const {vault}=await import('./offline-vault.mjs');
        const draft=await vault.get('draft:'+id+':create');
        return draft?.clientName===entry;
      },{id,entry});
    }
  }
  await visit('protec','admin','','Cliente da matriz');
  await visit('filial','admin','','Cliente da filial');
  await visit('protec','admin','Cliente da matriz');
  await visit('filial','admin','Cliente da filial');
  console.log('O mesmo login administrativo recupera somente o rascunho da empresa aberta.');
  await visit('protec',employees[0],'','Cliente do primeiro técnico');
  async function logout(){
    await page.evaluate(()=>window.logout());
    await page.waitForFunction(()=>!localStorage.getItem('protecextintores_session'));
  }
  await logout();
  await visit('protec',employees[1],'','Cliente do segundo técnico');
  await logout();
  await visit('protec',employees[0],'Cliente do primeiro técnico');
  await logout();
  await visit('protec',employees[1],'Cliente do segundo técnico');
  assert.deepEqual(await legacy(false),old);
  assert.deepEqual(errors,[]);
  console.log('Técnicos da mesma empresa têm rascunhos independentes. Cofre v1 preservado.');
} finally {
  await browser.close();
  env.DB.raw.close();
}
