import assert from 'node:assert/strict';
import {applyOperation} from '../site/offline-rules.mjs';
import {estimateFinance,finalizeAdminOrder,preserveAndCapture} from '../site/service-rules.mjs';
import worker from '../api-cloudflare/src/index.js';
import {makeD1,makeR2} from './lib/fake-cloudflare.mjs';

const at='2026-12-20T15:00:00Z',type='Pó químico ABC',kg='6',part='Válvula M30';
const actor={id:'employee-1',role:'employee',name:'Oficina',username:'oficina'};
const order={id:'order-001',employeeId:actor.id,items:[],history:[],registrationVersion:8,workshopVersion:44,status:'Recebido'};
const supply={type,kg,condition:'new',quantity:1};
const stock={id:'stock-sale-abc-6',name:'Extintor ABC 6 kg',category:'Extintores',qty:3};
const fixture=()=>({
  settings:{stages:['Recebido','Inspeção final'],teamPricing:{seller:{minimumRates:{[type+'|6']:45}}}},
  types:[{name:type,kg,price:55}],
  costCatalog:[{category:'Serviço',name:type,kg,unitCost:20},{name:part,technicalPart:true,salePrice:20}],
  inventory:[{...stock},{id:'valve',name:part,qty:5}],
  services:[{...structuredClone(order),soldExtinguishers:[{...supply}]}]
});
const run=(state,kind,payload={})=>applyOperation(state,actor,{id:crypto.randomUUID(),kind,serviceId:order.id,payload},at);
const close=state=>{
  const next=structuredClone(state);
  finalizeAdminOrder(next,order.id,'admin',at);
  preserveAndCapture(next,state,at);
  return next;
};

// A mesma peça aparece na lista padrão e no catálogo de custos.
{
  const state=fixture(),row=state.inventory[1];
  state.services[0].items=[{type,kg}];
  const replace=parts=>run(state,'technical',{itemIndex:0,parts});
  replace([part,part]);assert.equal(row.qty,4);
  replace([part]);assert.equal(row.qty,4);
  replace([]);assert.equal(row.qty,5);
  state.inventory.push({name:'Sifão',qty:0});
  assert.throws(()=>replace([part,'Sifão']),/Sem estoque/);
  assert.equal(row.qty,5,'Nenhuma baixa parcial ao falhar outra peça');
}

// Somente ordens sem manutenção dispensam etapas e pintura.
for(const field of ['soldExtinguishers','hydrantHoses','complementaryServices']){
  const state=fixture();
  state.services=[{...structuredClone(order),[field]:[{quantity:1}]}];
  run(state,'complete');
  assert.equal(state.services[0].employeeCompletedAt,at);
  assert.equal(state.services[0].closed,undefined,'O fechamento ainda cabe ao administrador');
}
{
  const state=fixture();
  state.services[0].items=[{type,kg}];
  assert.throws(()=>run(state,'complete'),/atualize a etapa/);
  state.services=[structuredClone(order)];
  assert.throws(()=>run(state,'complete'),/não possui/);
}

// A baixa ocorre apenas no primeiro fechamento, sem reaplicar ao sincronizar a prévia.
{
  const state=fixture();
  run(state,'complete');
  assert.equal(state.inventory[0].qty,3);
  const saved=close(state);
  assert.equal(saved.inventory[0].qty,2);
  assert.equal(saved.services[0].saleStockMovements[0].status,'posted');
  preserveAndCapture(saved,state,at);
  assert.equal(saved.inventory[0].qty,2);
  const later=structuredClone(saved);
  later.services[0].saleStockMovements=[];
  preserveAndCapture(later,saved,at);
  assert.equal(later.inventory[0].qty,2);
  assert.deepEqual(later.services[0].saleStockMovements,saved.services[0].saleStockMovements);
}
{
  const state=fixture();
  state.services[0].soldExtinguishers.push({...supply,quantity:2});
  const saved=close(state);
  assert.equal(saved.inventory[0].qty,0);
  saved.services.push({...structuredClone(order),id:'order-002',soldExtinguishers:[supply]});
  const next=structuredClone(saved);
  finalizeAdminOrder(next,'order-002','admin',at);
  assert.throws(()=>preserveAndCapture(next,saved,at),/Estoque insuficiente/);
  assert.equal(next.inventory[0].qty,0);
}
{
  const state=fixture();
  state.services[0].soldExtinguishers.push({...supply,quantity:3});
  const next=structuredClone(state);
  finalizeAdminOrder(next,order.id,'admin',at);
  assert.throws(()=>preserveAndCapture(next,state,at),/Estoque insuficiente/);
  assert.deepEqual(next.inventory,state.inventory,'Saldo inalterado quando faltam unidades na soma');
  state.inventory[0].qty=0;
  state.inventory[0].stockEntries=[{quantity:1}];
  assert.throws(()=>close(state),/Estoque insuficiente/);
}
{
  const state=fixture();
  state.inventory[0].qty=0;
  const pending=close(state);
  assert.equal(pending.services[0].saleStockMovements[0].status,'manual');
  state.inventory[0].qty=3;
  state.services[0].soldExtinguishers[0].condition='refurbished';
  const manual=close(state);
  assert.equal(manual.services[0].saleStockMovements[0].status,'manual');
  assert.equal(manual.inventory[0].qty,3,'Seminovos não consomem estoque de novos');
  state.inventory.push({id:'revisado',equipmentType:type,kg,saleCondition:'refurbished',qty:2});
  const linked=close(state);
  assert.equal(linked.inventory.at(-1).qty,1);
  assert.equal(linked.services[0].saleStockMovements[0].stockId,'revisado');
}

// O valor que remunera a empresa pode ser diferente do preço de varejo.
{
  const state=fixture(),service={billingOwner:{role:'seller',id:'seller-001'},billingVersion:2,items:[{type,kg,unitPrice:55}]};
  const consistent=f=>{
    assert.equal(f.lines.reduce((sum,l)=>sum+l.quantity*l.unitRevenueCents,0),f.revenueCents);
    assert.equal(f.lines.reduce((sum,l)=>sum+l.quantity*(l.unitRevenueCents-l.unitCostCents),0),f.profitCents);
  };
  const finance=estimateFinance(state,service);
  assert.equal(finance.lines[0].unitRevenueCents,4500);
  assert.equal(finance.profitCents,2500);
  consistent(finance);
  const legacy=estimateFinance(state,{...service,internalBaseCents:4000});
  assert.equal(legacy.revenueCents,4000);
  consistent(legacy);
  const direct=estimateFinance(state,{items:service.items,basePrice:55,registrationVersion:8,registeredByRole:'admin',retailPriceSource:'custom',retailAmount:50});
  assert.equal(direct.profitCents,3000);
  consistent(direct);
}
// Exercita os dois caminhos de gravação do Worker com as migrações reais em SQLite na memória.
{
  const api='https://api.test',password='SomenteTeste-5520';
  const env={DB:makeD1(),MEDIA:makeR2(),ADMIN_USER:'admin',ADMIN_PASSWORD:password,PUBLIC_API_URL:api,ALLOWED_ORIGIN:'https://site.test'};
  async function call(path,token,body,method=body?'POST':'GET'){
    const request=new Request(api+'/api/'+path,{
      method,
      headers:{'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.2',...(token?{Authorization:'Bearer '+token}:{})},
      body:body?JSON.stringify(body):undefined
    });
    const response=await worker.fetch(request,env,{waitUntil:p=>p});
    const result=await response.json();
    if(!response.ok)throw Error(path+' '+response.status+' '+result.error);
    return result;
  }
  const login=async username=>(await call('login',null,{username,password})).token;
  const admin=await login('admin'),read=()=>call('admin/state',admin);
  const initial=await read(),stockOf=state=>state.inventory.find(r=>r.id===stock.id);
  const sellerId='seller-001',employeeId='employee-001';
  initial.sellers.push({id:sellerId,name:'Vendedor de teste'});
  initial.employees.push({id:employeeId,name:'Técnico de teste'});
  stockOf(initial).qty=3;
  const valve=state=>state.inventory.find(r=>r.name===part);
  valve(initial).qty=5;
  await call('admin/state',admin,initial,'PUT');
  await call('admin/sellers',admin,{sellerId,username:'vendedorqa',password});
  await call('admin/users',admin,{employeeId,username:'tecnicoqa',password});
  const seller=await login('vendedorqa'),employee=await login('tecnicoqa');
  const payload={date:'2026-12-20',registrationVersion:8,workshopVersion:44,serviceType:'Compra de extintores',clientName:'Cliente Teste',items:[]};
  const sell=async quantity=>(await call('seller/services',seller,{...payload,soldExtinguishers:[{...supply,quantity}]})).service.id;
  const deviceId=crypto.randomUUID();
  const offlineFinalize=serviceId=>({
    id:crypto.randomUUID(),accountKey:'admin:1',deviceId,kind:'admin-finalize',createdAt:at,serviceId:'admin-state',payload:{serviceId}
  });

  const first=await sell(1);
  assert.equal(stockOf(await read()).qty,3);
  await call('admin/finalize',admin,{serviceId:first});
  const posted=await read();
  assert.equal(stockOf(posted).qty,2);
  assert.equal(posted.services.find(s=>s.id===first).saleStockMovements[0].status,'posted');
  await assert.rejects(call('admin/finalize',admin,{serviceId:first}),/409.*finalizado/);
  assert.equal(stockOf(await read()).qty,2);

  const second=await sell(2),sync=offlineFinalize(second);
  const response=await call('offline/admin/sync',admin,sync);
  assert.ok(response.delta.some(c=>c.path[0]==='inventory'&&c.path[1]===stock.id&&c.path[2]==='qty'&&c.after.value===0));
  const retry=await call('offline/admin/sync',admin,sync);
  assert.equal(retry.duplicate,true);
  assert.equal(retry.revision,response.revision);
  const exhausted=await read();
  assert.equal(stockOf(exhausted).qty,0);
  assert.equal(exhausted.services.find(s=>s.id===second).saleStockMovements.length,1);

  const third=await sell(1);
  await assert.rejects(call('admin/finalize',admin,{serviceId:third}),/Estoque insuficiente/);
  await assert.rejects(call('offline/admin/sync',admin,offlineFinalize(third)),/Estoque insuficiente/);
  const blocked=await read(),open=blocked.services.find(s=>s.id===third);
  assert.equal(stockOf(blocked).qty,0);
  assert.ok(!open.closed&&!open.finance&&!open.saleStockMovements);

  // O técnico consegue concluir uma compra isolada; a baixa aguarda o fechamento do administrador.
  const profile=await call('offline/bootstrap',employee);
  const teamOp=(kind,serviceId,payload,previousId)=>({
    id:crypto.randomUUID(),deviceId,accountKey:profile.accountKey,kind,serviceId,payload,previousId,createdAt:at
  });
  const purchase=teamOp('create',crypto.randomUUID(),{...payload,soldExtinguishers:[supply]});
  await call('offline/sync',employee,purchase);
  await call('offline/sync',employee,teamOp('complete',purchase.serviceId,{},purchase.id));
  const reviewed=(await read()).services.find(s=>s.id===purchase.serviceId);
  assert.ok(reviewed.employeeCompletedAt&&!reviewed.closed&&!reviewed.saleStockMovements);

  await call('admin/operations',admin,{action:'save-catalog',name:part,category:'Peças',technicalPart:true,unitCost:10,salePrice:20});
  const repair=teamOp('create',crypto.randomUUID(),{...payload,serviceType:'Manutenção',items:[{type,kg,qty:1}]});
  await call('offline/sync',employee,repair);
  const replace=teamOp('technical',repair.serviceId,{itemIndex:0,parts:[part]},repair.id);
  await call('offline/sync',employee,replace);
  assert.equal(valve(await read()).qty,4);
  await call('offline/sync',employee,replace);
  assert.equal(valve(await read()).qty,4);
  await call('offline/sync',employee,teamOp('technical',repair.serviceId,{itemIndex:0,parts:[]},replace.id));
  assert.equal(valve(await read()).qty,5);
  env.DB.raw.close();
}
console.log('Ordens verificadas nas regras e na API local: peças, fornecimento, baixa única online e offline, reenvio, saldos, conferência manual e resultado por item.');
