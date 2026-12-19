import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../site/config.js',import.meta.url),'utf8');
const values=new Map([['protecextintores_company','empresa-antiga'],['protecextintores_session','sessao-antiga'],['protecextintores_db_v1','dados-preservados']]);
const store={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};
function page(search,storage=store){
  const window={};
  vm.runInNewContext(source,{window,location:{search},URLSearchParams,localStorage:storage,sessionStorage:store,document:{getElementById:()=>null}});
  return window;
}
const root=page('');
assert.equal(root.PROTEC_COMPANY,'protec');
assert.ok(!root.PROTEC_API_BASE_URL.includes('/t/'),'a raiz deve acessar a empresa principal');
assert.equal(values.get('protecextintores_db_v1'),'dados-preservados');
const other=page('?empresa=loja-azul');
assert.equal(other.PROTEC_COMPANY,'loja-azul');
assert.match(other.PROTEC_API_BASE_URL,/\/t\/loja-azul$/);
assert.equal(page('').PROTEC_COMPANY,'protec','a raiz não deve herdar a empresa de outra aba');
assert.equal(page('?empresa=primeira&empresa=segunda').PROTEC_API_BASE_URL,'');
assert.equal(page('?empresa=..%2Foutra').PROTEC_API_BASE_URL,'');
const deniedStorage={getItem(){throw Error('bloqueado')},setItem(){throw Error('bloqueado')},removeItem(){throw Error('bloqueado')}};
assert.match(page('?empresa=loja-azul',deniedStorage).PROTEC_API_BASE_URL,/\/t\/loja-azul$/);
const html=fs.readFileSync(new URL('../site/404.html',import.meta.url),'utf8');
let redirected='';
vm.runInNewContext(html.match(/<script>\s*(const aliases=[\s\S]*?)<\/script>/)[1],{location:{pathname:'/ProtecExtintores/extintores',search:'?empresa=loja-azul',hash:'#detalhe',replace:value=>redirected=value},sessionStorage:{setItem(){}}});
assert.equal(redirected,'/ProtecExtintores/index.html?empresa=loja-azul#detalhe');
const features=fs.readFileSync(new URL('../site/app-features.js',import.meta.url),'utf8');
assert.match(features,/history\.pushState\(\{protecPage:target\},'',routeRoot\+pagePaths\[target\]\+location\.search\)/);
console.log('Rota principal, seleção por empresa e redirecionamentos verificados.');
