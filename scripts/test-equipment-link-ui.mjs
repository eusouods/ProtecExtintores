import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const {JSDOM} = createRequire(new URL('../api-cloudflare/package.json', import.meta.url))('jsdom');
const source=readFileSync(new URL('../site/client-records.js',import.meta.url),'utf8');
async function scenario(role, matched=true){
 const dom=new JSDOM('<div id="dashboard" class="hidden"></div><form id="editForm"><div class="modal-actions"><button type="button"></button></div></form>',{url:'https://eusouods.github.io/ProtecExtintores/?empresa=empresa-b&equipamento=PX-ASSETFIXTURE',runScripts:'outside-only'});
 const w=dom.window;let opened=0, messages=[];
 w.protecStorageKey=key=>key; w.localStorage.setItem('protecextintores_role',role);
 w.db={settings:{},equipmentRegistry:{equipment:matched?[{id:'asset-fixture-001',clientId:'c1'}]:[]}};
 const client={clientId:'c1',key:'c1',name:'Cliente',phone:'',email:'',services:[]};
 w.protecRecords={clientDirectory:()=>[client],equipmentHistory:()=>[],normalize:String,escape:String};
 w.protecEquipmentRecords={code:()=> 'PX-ASSETFIXTURE',render:()=>'<details class="record-equipment"><details data-equipment-id="asset-fixture-001"></details></details>',bind:()=>{}};
 w.openModal=(_title,html)=>{opened++;w.document.getElementById('editForm').innerHTML=html+'<div class="modal-actions"><button></button></div>';};
 w.toast=message=>messages.push(message);w.HTMLElement.prototype.scrollIntoView=function(){};
 w.eval(source); w.document.getElementById('dashboard').classList.remove('hidden');
 await new Promise(resolve=>w.setTimeout(resolve,30));
 const result={opened,messages,search:w.location.search,html:w.document.getElementById('editForm').innerHTML}; dom.window.close(); return result;
}
const admin=await scenario('admin');assert.equal(admin.opened,1);assert.match(admin.html,/data-equipment-id/);assert.ok(!admin.search.includes('equipamento='));
const employee=await scenario('employee');assert.equal(employee.opened,0);assert.ok(employee.search.includes('equipamento='));
const missing=await scenario('admin',false);assert.equal(missing.opened,0);assert.match(missing.messages[0],/não encontrado/);
console.log('QR: acesso à ficha ocorre somente depois da autenticação administrativa e exige registro da empresa.');
