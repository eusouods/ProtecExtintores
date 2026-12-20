import {readdirSync,writeFileSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
const site=resolve(import.meta.dirname,'../site');
function walk(dir,prefix=''){return readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?walk(resolve(dir,entry.name),prefix+entry.name+'/'):[prefix+entry.name])}
const release=JSON.parse(readFileSync(resolve(import.meta.dirname,'theme-palette.json'),'utf8')).version;
const files=walk(site).filter(path=>/\.(?:css|js|mjs|svg|png|webmanifest|woff2?)$/.test(path));
// Include the exact revisions the entry points load as well as the base release.
const references = new Set();
for(const file of ['index.html',...files.filter(p=>/^[^/]+\.m?js$/.test(p))]){
 const code=readFileSync(resolve(site,file),'utf8');
 for(const [,path,query] of code.matchAll(/["']\.\/([\w./-]+\.(?:css|m?js))(\?v=[\w&=.-]+)["']/g)){
  if(files.includes(path))references.add(path+query);
 }
}
const assets=[...new Set([...files,...files.filter(p=>/\.(?:css|m?js)$/.test(p)).map(p=>p+'?v='+release),...references])];
const version=Number(readFileSync(resolve(site,'sw.js'),'utf8').match(/\bVERSION=(\d+)/)?.[1]);
if(!Number.isInteger(version))throw Error('Informe a versão do service worker.');
writeFileSync(resolve(site,'offline-assets.json'),JSON.stringify({version,assets},null,2)+'\n');
console.log(`Manifesto offline gerado: ${assets.length} arquivos locais.`);
