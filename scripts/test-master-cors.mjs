import assert from 'node:assert/strict';
import worker from '../api-cloudflare/src/index.js';
const allowed='https://eusouods.github.io';
const env={ALLOWED_ORIGIN:allowed};
const preflight=origin=>worker.fetch(new Request('https://api.test/api/master/companies/empresa',{
 method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'PATCH','Access-Control-Request-Headers':'authorization,content-type'}
}),env,{});
const ok=await preflight(allowed);
assert.equal(ok.status,204);
assert.equal(ok.headers.get('access-control-allow-origin'),allowed);
assert.ok(ok.headers.get('access-control-allow-methods').split(',').includes('PATCH'));
assert.match(ok.headers.get('access-control-allow-headers'),/authorization/i);
const denied=await preflight('https://outro.example');
assert.equal(denied.headers.get('access-control-allow-origin'),null);
assert.equal(denied.headers.get('access-control-allow-methods'),null);
console.log('CORS do gestor: PATCH permitido apenas para origens autorizadas.');
