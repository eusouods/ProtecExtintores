// Integração sem rede, sem acesso a uma instituição de pagamento.
import assert from 'node:assert/strict';
import worker from '../api-cloudflare/src/index.js';
import {handleTeamBilling} from '../api-cloudflare/src/team-billing.mjs';
import {pixPayload} from '../api-cloudflare/src/billing.mjs';
import {makeD1, makeR2} from './lib/fake-cloudflare.mjs';

const api='https://api.example.test', password='Teste-Local-Equipe-2026';
const env={DB:makeD1(),MEDIA:makeR2(),ADMIN_USER:'admin',ADMIN_PASSWORD:password,
  PUBLIC_API_URL:api,ALLOWED_ORIGIN:'https://eusouods.github.io,https://painel.example.test',MASTER_KEY:'local-gestor-exclusivo-2026'};
async function call(path, token, data, status=200, headers={}) {
  const r=await worker.fetch(new Request(api+path,{
    method:data?(path==='/api/admin/state'?'PUT':'POST'):'GET',
    headers:{'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.20',...(token?{Authorization:'Bearer '+token}:{}),...headers},
    body:data?JSON.stringify(data):undefined
  }),env,{waitUntil:p=>p});
  const result=await r.json();
  assert.equal(r.status,status,path+' '+r.status+' '+(result.error||''));
  return result;
}
const login=async username=>(await call('/api/login',null,{username,password})).token;
const admin=await login('admin'), state=()=>call('/api/admin/state',admin);
const sellerId='v1', original=await state(), owner={id:sellerId,role:'seller'};
original.sellers.push({id:sellerId,name:'Equipe Teste'});
original.settings.pixKey='teste@example.invalid';
original.settings.pixCity='Campinas';
original.inventory.find(i=>i.id==='stock-sale-abc-6').qty=3;
await call('/api/admin/state',admin,original);
await call('/api/admin/sellers',admin,{sellerId,username:'vendedor',password},201);
const seller=await login('vendedor');
const team='/api/team/billing', adminBills='/api/admin/team-billing';
const order=(await call('/api/seller/services',seller,{
  date:'2026-12-20',registrationVersion:8,workshopVersion:44,serviceType:'Fornecimento de extintores',
  clientName:'Cliente Teste',items:[],soldExtinguishers:[{type:'Pó químico ABC',kg:'6',condition:'new',quantity:1}]
},201)).service;

await call('/api/admin/alerts',seller,null,403);
const {services}=await call('/api/admin/alerts',admin);
for (const row of services) assert.ok(Object.keys(row).every(k=>['id','code','employeeId','employeeCompletedAt'].includes(k)));
assert.equal(services.length,1);
await call('/api/admin/finalize',admin,{serviceId:order.id});
assert.equal((await call('/api/admin/alerts',admin)).services.length,0);
const wallet=await call(team,seller), group=wallet.groups[0], issue={action:'pix',groupId:group.id};
assert.equal(wallet.pixConfigured,false);
assert.match((await call(team,seller,issue,400)).error,/nome da empresa/i);
const configured=await state();
assert.equal(configured.teamBills?.length||0,0);
configured.settings.company='Oficina Teste';
await call('/api/admin/state',admin,configured);
assert.equal((await call(team,seller)).pixConfigured,true);

// Se o renderizador falhar não deve haver gravação parcial.
const sandbox=await state();
let writes=0;
await assert.rejects(handleTeamBilling(new Request(api+team,{method:'POST',body:JSON.stringify(issue)}),env,{
  auth:async()=>({role:'seller',seller_id:sellerId,username:'vendedor'}),readState:async()=>sandbox,
  saveState:async()=>{writes++},json:Response.json,now:()=>new Date().toISOString(),
  createPixPayload:()=> 'exemplo',qrDataUrl:()=>{throw Error('falha de imagem simulada')}
}),/falha de imagem simulada/);
assert.equal(writes,0);
const created=await call(team,seller,issue);
assert.equal(created.amountCents,group.amountCents);
assert.equal(created.merchant,'Oficina Teste');
assert.ok(created.payload.includes('OFICINA TESTE'));
assert.ok(created.payload.includes((group.amountCents/100).toFixed(2)));
assert.ok(created.qr.startsWith('data:image/svg+xml;base64,'));
assert.equal(created.status,'pending');
assert.equal(created.confirmation,'manual');
await call(team,seller,issue,409);
const lookup={action:'pix',billId:created.id};
for (const reissued of [await call(team,seller,lookup),await call(adminBills,admin,{...owner,...lookup})]){
  for(const key of ['id','amountCents','payload','qr','txid']) assert.equal(reissued[key],created[key]);
}
await call(team,seller,{...issue,billId:'inexistente'},404);
assert.equal((await state()).teamBills.length,1);
await call(team,seller,{action:'report',billId:created.id,reference:'Registro de teste'});
assert.equal((await call(team,seller)).balanceCents,group.amountCents);
await call(adminBills,admin,{...owner,action:'settle',billId:created.id,reference:'Conferência simulada'});
assert.equal((await call(team,seller)).balanceCents,0);
await call(team,seller,lookup,409);

// Antes da versão 106 o acerto era salvo com o código antes de falhar ao
// desenhar o QR. Simule duas semanas já fechadas, ainda sem confirmação.
const legacy=JSON.parse((await env.DB.prepare('SELECT data FROM app_state WHERE id=1').first()).data);
const weekly=[];
for(const [dueDate,amountCents] of [['2026-12-04',11600],['2026-12-11',25148]]){
  const id='acerto-'+dueDate, txid='T'+dueDate.replaceAll('-',''), policy={mode:'weekly',weekday:5};
  const service=structuredClone(legacy.services.find(s=>s.id===order.id));
  service.id='os-'+dueDate;
  service.code='OS'+amountCents;
  Object.assign(service.finance,{payer:owner,policy,dueDate,revenueCents:amountCents,settlementId:id,payment:{status:'pending'}});
  const merchant='Oficina Anterior';
  const payload=pixPayload({key:'antigo@example.invalid',name:merchant,city:'Campinas',amountCents,txid});
  const bill={id,txid,policy,payer:owner,dueDate,amountCents,merchant,payload,status:'pending',
    createdAt:dueDate+'T16:00:00Z',createdBy:'vendedor',orders:[{id:service.id,code:service.code,amountCents}]};
  legacy.services.push(service);
  legacy.teamBills.push(bill);
  weekly.push(bill);
}
await env.DB.prepare('UPDATE app_state SET data=? WHERE id=1').bind(JSON.stringify(legacy)).run();
const prior=await call(team,seller);
assert.equal(prior.balanceCents,36748);
const beforeReopen=await state();
for(const bill of weekly){
  const selection={...owner,action:'pix',billId:bill.id};
  for(const result of [await call(team,seller,selection),await call(adminBills,admin,selection)]){
    for(const key of ['id','txid','amountCents','merchant','payload','status']) assert.equal(result[key],bill[key]);
    assert.equal(result.policy.mode,'weekly');
    assert.ok(result.payload.includes((bill.amountCents/100).toFixed(2)));
    assert.match(result.qr,/^data:image\/svg\+xml;base64,/);
  }
}
const afterReopen=await state(), current=await call(team,seller);
assert.deepEqual(afterReopen.teamBills,beforeReopen.teamBills);
assert.deepEqual(afterReopen.services,beforeReopen.services);
assert.equal(current.balanceCents,prior.balanceCents);
assert.equal(current.paidCents,prior.paidCents);
console.log('Ver Pix de acertos semanais anteriores de R$ 116,00 e R$ 251,48 sem alterar o saldo ou as ordens.');

await call('/api/master/companies',null,{name:'Filial Teste',slug:'filial',adminUser:'admin',adminPassword:password},201,{'X-Master-Key':env.MASTER_KEY});
const branch='/t/filial/api/';
const branchAdmin=(await call(branch+'login',null,{username:'admin',password})).token;
assert.deepEqual((await call(branch+'admin/alerts',branchAdmin)).services,[]);
for(const origin of env.ALLOWED_ORIGIN.split(',')){
  const root=origin+(origin.endsWith('.github.io')?'/ProtecExtintores/':'/');
  for(const theme of ['light','dark']){
    const manifest=await call(branch+'manifest.webmanifest?site='+encodeURIComponent(origin)+'&theme='+theme);
    assert.equal(manifest.scope,root);
    assert.equal(manifest.start_url,root+'?empresa=filial');
    assert.equal(manifest.id,manifest.start_url);
    assert.ok(manifest.icons.every(icon=>icon.src.startsWith(root+'icons/')));
  }
}
await call(branch+'manifest.webmanifest?site=https://other.test',null,null,400);
env.DB.raw.close();
console.log('Pix da equipe, falha de geração, segunda via, recebimento, alertas e manifesto por filial verificados.');
