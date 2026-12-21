// Dependências de teste instaladas por npm ci --prefix api-cloudflare.
// Use PROTEC_TEST_CHROME para indicar um executável Chromium já instalado.
// Todo o tráfego da página fica no teste, com D1 e R2 em memória.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {existsSync,readFileSync} from 'node:fs';
import {extname,resolve,sep} from 'node:path';
import worker from '../api-cloudflare/src/index.js';
import {makeD1,makeR2} from './lib/fake-cloudflare.mjs';
const {chromium}=createRequire(new URL('../api-cloudflare/package.json',import.meta.url))('playwright-core');
const site=resolve(import.meta.dirname,'../site');
const api=readFileSync(resolve(site,'config.js'),'utf8').match(/PROTEC_API_BASE_URL\s*=\s*['"]([^'"]+)/)[1];
const origin='https://painel.test';
const password='Apenas-Local-QA-2026';
const env={DB:makeD1(),MEDIA:makeR2(),ADMIN_USER:'admin',ADMIN_PASSWORD:password,ALLOWED_ORIGIN:origin,PUBLIC_API_URL:api};
const run=req=>worker.fetch(req,env,{waitUntil:p=>p});
async function call(path,token,body,method=body?'POST':'GET'){
 const response=await run(new Request(api+path,{method,headers:{'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.12',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined}));
 const data=await response.json();
 assert.ok(response.ok,path+' '+response.status+' '+data.error);
 return data;
}
const login=username=>call('/api/login',null,{username,password});
const {token:admin}=await login('admin'),employeeId='tec-local';
const state=await call('/api/admin/state',admin);
state.employees.push({id:employeeId,name:'Técnico de teste'});
const part='Válvula M30';
const valve=state.inventory.find(item=>item.name===part);
if(valve)valve.qty=2;
else state.inventory.push({id:crypto.randomUUID(),name:part,category:'Peças',unit:'un',qty:2,unitCost:5});
await call('/api/admin/state',admin,state,'PUT');
await call('/api/admin/users',admin,{employeeId,username:'teste',password});
const {token:employee}=await login('teste');
const bootstrap=()=>call('/api/offline/bootstrap',employee);
const {type,kg}=(await bootstrap()).registrationCatalog.equipment.find(row=>row.type.includes('ABC')&&row.maintenanceAllowed!==false);
async function create(qty=1,initialPartIndex=null){
 const serviceId=crypto.randomUUID(),deviceId=crypto.randomUUID();
 const sync=(kind,payload,baseVersion='')=>call('/api/offline/sync',employee,{id:crypto.randomUUID(),kind,payload,baseVersion,serviceId,deviceId,accountKey:'employee:'+employeeId,createdAt:new Date().toISOString()});
 const result=await sync('create',{workshopVersion:44,registrationVersion:8,date:'2026-12-20',serviceType:'Manutenção',clientChoice:'__self__',items:qty?[{type,kg,qty}]:[],hydrantHoses:qty?[]:[{type:'Tipo 1',diameterMm:38,lengthMeters:15,quantity:1}]});
 if(qty){
  const staged=await sync('stage',{status:'Inspeção final'},result.service.syncVersion);
  if(initialPartIndex!==null)await sync('technical',{itemIndex:initialPartIndex,parts:[part]},staged.service.syncVersion);
 }
 if(qty>1){
  const doc=await call('/api/admin/state',admin);
  doc.services.find(s=>s.id===serviceId).items.forEach((item,i)=>item.serial='QA-'+(i+1));
  await call('/api/admin/state',admin,doc,'PUT');
 }
 return serviceId;
}
const binary=process.env.PROTEC_TEST_CHROME||(process.platform==='win32'?'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe':'/usr/bin/google-chrome');
const browser=await chromium.launch({executablePath:binary,headless:true,args:['--disable-background-networking','--disable-extensions']});
try{
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'});
 const trace=[],errors=[];
 let loseResponse='',interleave=false;
 await context.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin===new URL(api).origin){
   const request=new Request(url,{method:req.method(),headers:{...req.headers(),origin,'CF-Connecting-IP':'192.0.2.13'},body:req.postDataBuffer()||undefined});
   const op=req.method()==='POST'&&url.pathname==='/api/offline/sync'?await request.clone().json():null;
   const res=await run(request);
   if(op){
    trace.push({...op,status:res.status});
    if(op.kind===loseResponse){loseResponse='';return route.abort('connectionreset')}
    if(interleave&&op.kind==='painting'){
     interleave=false;
     const doc=await call('/api/admin/state',admin);
     doc.services.find(s=>s.id===op.serviceId).notes='Alteração feita na administração';
     await call('/api/admin/state',admin,doc,'PUT');
    }
   }
   return route.fulfill({status:res.status,headers:{...Object.fromEntries(res.headers),'access-control-allow-origin':origin},body:Buffer.from(await res.arrayBuffer())});
  }
  const path=resolve(site,'.'+(url.pathname==='/'?'/index.html':url.pathname));
  if(url.origin!==origin||!path.startsWith(site+sep)||!existsSync(path))return route.abort();
  const mime={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.webmanifest':'application/manifest+json'};
  return route.fulfill({path,contentType:mime[extname(path)]});
 });
 const page=await context.newPage();
 page.on('pageerror',error=>errors.push(error.message));
 page.setDefaultTimeout(10000);
 await page.goto(origin);
 await page.locator('#username').fill('teste');
 await page.locator('#password').fill(password);
 await page.locator('#loginForm button[type=submit]').click();
 await page.waitForFunction(()=>window.offlineServices?.ready);
 const primary=page.locator('#editForm .modal-actions button').last();
 async function open(id){
  trace.length=0;
  await page.evaluate(async id=>{await window.offlineServices.prepare(true);await window.completeEmployeeService(id)},id);
  await primary.waitFor();
 }
 async function answer(name,yes=false){
  await page.locator('[data-wiz-choice="'+name+'"][data-v="'+yes+'"]').click();
  await primary.click();
  await page.locator('[data-wiz-choice="'+name+'"]').first().waitFor({state:'hidden'});
 }
 async function review(id){
  await open(id);
  for(const k of ['paint','parts','powder'])await answer(k);
  await page.locator('.wiz-summary').waitFor();
  await primary.click();
 }
 const done=async id=>{
  await page.locator('#editForm').waitFor({state:'hidden'});
  const result=(await bootstrap()).services.find(s=>s.id===id);
  assert.ok(result.employeeCompletedAt);
  return result;
 };
 let id=await create();
 await review(id);
 await done(id);
 assert.deepEqual(trace.map(op=>op.kind),['painting','powder','complete']);
 for(let i=1;i<trace.length;i++)assert.equal(trace[i].previousId,trace[i-1].id);
 console.log('Etapas encadeadas com recibos na web.');
 id=await create();loseResponse='powder';
 await review(id);
 await page.getByRole('button',{name:'Retomar envio'}).waitFor();
 await page.reload();
 await page.waitForFunction(()=>window.offlineServices?.ready);
 const pendingId=trace.at(-1).id;
 await open(id);
 await page.getByRole('button',{name:'Retomar envio'}).click();
 await done(id);
 assert.deepEqual(trace.map(op=>op.kind),['powder','complete']);
 assert.equal(trace[0].id,pendingId);
 assert.equal(trace[1].previousId,pendingId);
 console.log('Resposta perdida e página recarregada sem nova operação para o mesmo consumo.');
 id=await create(0);await open(id);
 await page.locator('.wiz-extras').waitFor();
 await primary.click();await done(id);
 assert.deepEqual(trace.map(op=>op.kind),['complete']);
 console.log('Conclusão de mangueira avulsa sem exigir manutenção.');
 id=await create(2);await open(id);await answer('paint');
 await page.locator('[data-wiz-choice="parts"][data-v="true"]').click();
 await page.locator('[data-wiz-part]').selectOption(part);
 const target=page.locator('[data-wiz-target]');
 assert.equal(await target.inputValue(),'');
 assert.ok((await target.innerText()).includes('QA-2'));
 await target.selectOption('1');
 await primary.click();await answer('powder');
 assert.match(await page.locator('.wiz-video').innerText(),/QA-2/);
 assert.equal(await page.locator('[data-wiz-video]').getAttribute('data-wiz-video'),'1|'+part);
 async function recordVideo(){
  await page.locator('[data-wiz-video]').evaluate(async input=>{
   const canvas=document.createElement('canvas');canvas.width=64;canvas.height=48;
   const stream=canvas.captureStream(10),chunks=[],writer=new MediaRecorder(stream,{mimeType:'video/webm'});
   const done=new Promise(resolve=>writer.onstop=resolve);writer.ondataavailable=e=>chunks.push(e.data);
   writer.start();
   for(let k=1;k<=6;k++){canvas.getContext('2d').fillRect(k*5,0,2,40);await new Promise(r=>setTimeout(r,120))}
   writer.stop();await done;stream.getTracks().forEach(track=>track.stop());
   const transfer=new DataTransfer();
   transfer.items.add(new File(chunks,'teste.webm',{type:'video/webm'}));input.files=transfer.files;
   input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await page.locator('[data-wiz-vstate]').filter({hasText:'Vídeo guardado'}).waitFor({timeout:17500})
   .catch(async error=>{throw Error((await page.locator('.wiz-video').innerText())+' '+errors.join(' ')+' '+error.message)});
 }
 await recordVideo();
 await primary.click();await page.locator('.wiz-summary').waitFor();
 await primary.click();
 const completed=await done(id);
 assert.deepEqual(completed.items[0].replacedParts,[]);
 assert.equal(completed.items[1].serial,'QA-2');
 assert.ok(completed.items[1].replacementMedia[part].url);
 console.log('Peça e vídeo gravados apenas no segundo extintor selecionado pela série.');
 id=await create(2,1);
 const stock=async()=>(await call('/api/admin/state',admin)).inventory.find(row=>row.name===part).qty;
 assert.equal(await stock(),0);
 await open(id);await answer('paint');
 assert.equal(await target.inputValue(),'1');
 await target.selectOption('0');
 await primary.click();await answer('powder');
 await recordVideo();
 // Simula um rascunho antigo que contém apenas as respostas e a base de sincronização.
 await page.evaluate(async id=>{
  const {vault}=await import('/offline-vault.mjs');
  const key=(await vault.keys('draft:')).find(k=>k.endsWith(':wizard:'+id));
  const {basis,st}=await vault.get(key);
  await vault.put(key,{basis,st});
  window.offlineServices.showSync();
 },id);
 await page.locator('[data-sync-pending]').click();
 const draft=page.locator('[data-open-draft]');
 assert.match(await draft.locator('..').innerText(),/Concluir execução/);
 await draft.click();
 assert.equal(await page.locator('[data-wiz-video]').getAttribute('data-wiz-video'),'0|'+part);
 await primary.click();await page.locator('.wiz-summary').waitFor();await primary.click();
 const moved=await done(id);
 assert.deepEqual(trace.filter(op=>op.kind==='technical').map(op=>op.payload.itemIndex),[1,0]);
 assert.ok(moved.items[0].replacementMedia[part].url);
 assert.deepEqual(moved.items[1].replacedParts,[]);
 assert.equal(await stock(),0);
 console.log('Rascunho antigo recuperado pela fila e última peça realocada sem alterar o saldo.');
 id=await create();
 await page.evaluate(()=>window.offlineServices.prepare(true));
 for(const title of ['Pinturas da ordem','Consumo de pó químico','Enviar ordem à administração']){
  const key=await page.evaluate(async ({id,title})=>{
   const {vault}=window.offlineServices;
   const key='draft:employee:tec-local:form:'+id+':'+title.replace(/[^a-zA-Z0-9]/g,'').slice(0,60);
   await vault.put(key,{serviceId:id,title,values:{},basis:{serviceId:id,accountKey:'employee:tec-local'}});
   window.offlineServices.showSync();
   return key;
  },{id,title});
  await page.locator('[data-sync-pending]').click();
  await page.locator('[data-open-draft]').click();
  await page.locator('#editForm [data-form-draft]').waitFor();
  assert.ok((await page.locator('#editForm').innerText()).includes(title));
  await page.evaluate(async key=>{window.closeModal();await window.offlineServices.vault.remove(key)},key);
  await page.locator('#editForm').waitFor({state:'hidden'});
 }
 console.log('A fila reabre os formulários originais de pintura, pó e envio à administração.');
 interleave=true;
 await review(id);
 await page.getByRole('button',{name:'Revisar a ordem'}).waitFor();
 assert.equal(trace.at(-1).status,409);
 const edited=(await bootstrap()).services.find(s=>s.id===id);
 assert.equal(edited.notes,'Alteração feita na administração');
 assert.ok(!edited.employeeCompletedAt);
 assert.deepEqual(errors,[]);
 console.log('Uma alteração simultânea exige revisão e permanece intacta.');
}finally{await browser.close()}
