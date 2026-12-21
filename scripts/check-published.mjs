// Conferência posterior à publicação. Somente GET em recursos públicos.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
const site=resolve(import.meta.dirname,'../site');
const normalized=s=>s.replaceAll('\r\n','\n').trimEnd();
const local=file=>normalized(readFileSync(resolve(site,file),'utf8'));
const release=Number(local('sw.js').match(/\bVERSION=(\d+)/)[1]);
const api=local('config.js').match(/PROTEC_API_BASE_URL\s*=\s*['"]([^'"]+)['"]/)[1];
const files=['index.html','gestor/index.html','gestor/gestor.js','gestor/gestor.css','app-features.js','config.js','sw.js','offline-services.mjs','operations-ui.mjs','service-rules.mjs','panel-loaders.mjs','theme-mode.js'];
async function read(url){
  const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(15000)});
  if(!r.ok) throw Error('HTTP '+r.status);
  return normalized(await r.text());
}
async function check(url,match){
  try {
    if(!match(await read(url)))throw Error('conteúdo diferente da versão '+release);
    console.log('OK',url);
  }catch(error){console.error('Confira',url,error.message);process.exitCode=1;}
}
await check(api+'/api/capabilities',s=>JSON.parse(s).panelRelease===release);
const origin='https://eusouods.github.io/ProtecExtintores/';
{
  for(const file of files){
    await check(new URL(file==='index.html'?'./':file,origin).href,s=>s===local(file));
  }
}
if(!process.exitCode)console.log('API e arquivos principais conferidos para a versão '+release+'.');
