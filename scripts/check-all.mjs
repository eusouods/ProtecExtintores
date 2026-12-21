// Executa todos os testes na mesma revisão. Não usa credenciais ou serviços reais.
import {createServer} from 'node:http';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {readdirSync, readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import worker from '../api-cloudflare/src/index.js';
import {makeD1,makeR2} from './lib/fake-cloudflare.mjs';

const root=resolve(import.meta.dirname,'..');
const requireApi=createRequire(new URL('../api-cloudflare/package.json',import.meta.url));
for(const dependency of ['jsdom','playwright-core','qrcode']) requireApi.resolve(dependency);
const mock={
  DB:makeD1(),MEDIA:makeR2(),ADMIN_USER:'admin',ADMIN_PASSWORD:crypto.randomUUID(),
  PUBLIC_API_URL:'https://api.example.test',ALLOWED_ORIGIN:'https://site.example.test'
};
const server=createServer(async (req,res)=>{
  try {
    const data=[];
    for await (const chunk of req) data.push(chunk);
    const reply=await worker.fetch(new Request(mock.PUBLIC_API_URL+req.url,{
      headers:{...req.headers,'cf-connecting-ip':'192.0.2.1'},
      method:req.method,body:data.length?Buffer.concat(data):undefined
    }),mock,{waitUntil:p=>p});
    res.writeHead(reply.status,Object.fromEntries(reply.headers));
    res.end(Buffer.from(await reply.arrayBuffer()));
  } catch(error) {
    console.error(error);
    res.writeHead(500).end('{}');
  }
});

async function node(...args) {
  const child=spawn(process.execPath,args,{
    cwd:root,windowsHide:true,stdio:'inherit',timeout:180000,
    env:{...process.env,PROTEC_TEST_API:'http://127.0.0.1:'+server.address().port,
      PROTEC_TEST_ADMIN_PASSWORD:mock.ADMIN_PASSWORD,PROTEC_MOTION_PREVIEW:''}
  });
  const [status,signal]=await once(child,'close');
  if(status!==0) throw Error(args.join(' ')+' falhou ('+(signal||status)+').');
}

server.listen(0,'127.0.0.1');
await once(server,'listening');
try{
  for(const directory of ['site','api-cloudflare/src','frontend-cloudflare']){
    for(const f of readdirSync(resolve(root,directory)).sort()) if(/\.m?js$/.test(f)) await node('--check',directory+'/'+f);
  }
  for(const manifest of ['manifest','manifest-dark']) JSON.parse(readFileSync(resolve(root,'site',manifest+'.webmanifest'),'utf8'));
  await node('scripts/build-pages-master.mjs');
  await node('scripts/release-offline.mjs');
  const suite=readdirSync(import.meta.dirname).filter(f=>/^(?:test-|verify-).*\.mjs$/.test(f)).sort();
  for(const file of suite){
    console.log('\n→',file);
    await node('scripts/'+file);
  }
  console.log('\n'+suite.length+' scripts aprovados. Site e API conferidos localmente.');
}finally{
  server.close();
  mock.DB.raw.close();
}
