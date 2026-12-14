import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {renderPanel} from '../api-cloudflare/src/master-panel.mjs';
const {JSDOM}=createRequire(new URL('../api-cloudflare/package.json',import.meta.url))('jsdom');
function panel(query){
 let transitions=0;
 const dom=new JSDOM(renderPanel('nonce-teste'),{runScripts:'dangerously',url:'https://painel.test/gestor'+query,pretendToBeVisual:true,beforeParse(w){
  w.matchMedia=()=>({matches:true});
  w.document.startViewTransition=change=>{transitions++;change();return {finished:Promise.resolve()}};
 }});
 return {dom,transitions:()=>transitions};
}
const standard=panel('');
standard.dom.window.document.querySelector('[data-theme-toggle]').click();
assert.equal(standard.transitions(),0,'movimento reduzido deve ser respeitado por padrão');
standard.dom.window.close();
const enabled=panel('?animacao-tema=ativada');
assert.equal(enabled.dom.window.localStorage.getItem('protec-theme-animation'),'on');
assert.equal(enabled.dom.window.document.documentElement.dataset.themeAnimation,'on');
enabled.dom.window.document.querySelector('[data-theme-toggle]').click();
assert.equal(enabled.transitions(),1,'a escolha explícita deve ativar a animação');
enabled.dom.window.close();
console.log('Tema do gestor: movimento reduzido e ativação explícita verificados.');
