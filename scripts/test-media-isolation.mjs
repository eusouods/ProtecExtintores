import assert from 'node:assert/strict';
import { scopedMedia } from '../api-cloudflare/src/tenancy.mjs';

const calls=[];
const bucket=Object.fromEntries(['get','head','put','delete','createMultipartUpload','resumeMultipartUpload'].map(method=>[method,(...args)=>{calls.push([method,...args]);return args[0];}]));
bucket.list=async options=>{calls.push(['list',options]);return {objects:[],truncated:false};};
const base=scopedMedia(bucket,'');
for(const method of ['get','head','put','delete','createMultipartUpload','resumeMultipartUpload']) {
  assert.throws(()=>base[method]('c2/private-data/documento'),/Falha interna/);
}
assert.throws(()=>base.delete(['uploads/proprio','c3/uploads/outro']),/Falha interna/);
await assert.rejects(base.list({prefix:'c4/'}),/Falha interna/);
assert.equal(calls.length,0,'nenhuma operação reservada deve alcançar o bucket');
assert.equal(base.get('uploads/proprio'),'uploads/proprio');
const company=scopedMedia(bucket,'c2/');
assert.equal(company.get('uploads/arquivo'),'c2/uploads/arquivo');
assert.equal(company.get('c3/uploads/arquivo'),'c2/c3/uploads/arquivo');
console.log('Isolamento de arquivos por empresa validado.');
