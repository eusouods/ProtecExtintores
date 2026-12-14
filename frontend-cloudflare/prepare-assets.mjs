import { cpSync, existsSync } from 'node:fs';
import { basename, resolve } from 'node:path';
const source=resolve(import.meta.dirname,'../site');
const target=resolve(import.meta.dirname,'.assets');
if(existsSync(target)) throw Error('A pasta gerada .assets já existe; remova-a antes de preparar uma nova versão.');
// O Worker já fornece o fallback SPA. A regra Netlify /* -> /index.html é
// interpretada como loop pelo Cloudflare Workers e não deve ir ao pacote.
cpSync(source,target,{recursive:true,filter:path=>basename(path)!=='_redirects'});
console.log('Arquivos preparados para o Worker do painel.');
