import assert from 'node:assert/strict';
import worker from '../frontend-cloudflare/worker.js';
const calls=[];
const env={
  MASTER_API:{fetch:async request=>{calls.push(['master',new URL(request.url).pathname]);return new Response('gestor')}},
  ASSETS:{fetch:async request=>{const path=new URL(request.url).pathname;calls.push(['assets',path]);return new Response(path,{status:path==='/'?200:404})}}
};
const get=(path,accept='text/html')=>worker.fetch(new Request('https://painel.example'+path,{headers:{Accept:accept}}),env);
assert.equal(await (await get('/gestor')).text(),'gestor');
assert.deepEqual(calls.pop(),['master','/api/master/painel']);
await get('/api/master/status');assert.deepEqual(calls.pop(),['master','/api/master/status']);
assert.equal(await (await get('/navegacao')).text(),'/');
assert.deepEqual(calls.splice(0),[['assets','/navegacao'],['assets','/']]);
assert.equal((await get('/ausente.js','text/javascript')).status,404);
assert.deepEqual(calls.splice(0),[['assets','/ausente.js']]);
assert.equal((await get('/api/outro')).status,404);
assert.deepEqual(calls.splice(0),[['assets','/api/outro']]);
console.log('Roteamento do painel: gestor, API e fallback de arquivos verificados.');
