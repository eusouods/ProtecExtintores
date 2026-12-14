import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../site/theme-mode.js', import.meta.url), 'utf8');

function fixture({reduce = false, transition, url = 'https://example.test/', storage = new Map(), storageBlocked = false} = {}) {
  const classes = new Set();
  const attrs = new Map();
  const timers = new Map();
  let currentUrl = url;
  let timerId = 0, button;
  const root = {
    dataset: {theme:'light'},
    classList: {add: value => classes.add(value), remove: (...values) => values.forEach(value => classes.delete(value))},
    style: {setProperty(){}, removeProperty(){}}
  };
  const parent = {append(element){button = element; element.parentElement = parent;}};
  const body = {};
  const document = {
    currentScript: {src:'https://example.test/theme-mode.js'}, readyState:'complete', documentElement:root, body,
    querySelector(selector) {
      if (selector === '.theme-toggle') return button || null;
      if (selector === '#store:not(.hidden) .topbar') return {...parent, getClientRects:()=>[{}], append:parent.append};
      return null;
    },
    querySelectorAll(){return [];},
    createElement(){return {dataset:{}, setAttribute:(key,value)=>attrs.set(key,value), removeAttribute:key=>attrs.delete(key), addEventListener(type,fn){this[type]=fn;}, getBoundingClientRect:()=>({left:0,top:0,width:40,height:40})};}
  };
  if (transition) document.startViewTransition = transition;
  const context = {
    document, URL, innerWidth:800, innerHeight:600, Promise,
    getComputedStyle:()=>({color:'black'}), requestAnimationFrame:()=>0,
    setTimeout(fn){const id=++timerId; timers.set(id,fn); return id;}, clearTimeout:id=>timers.delete(id),
    location:{href:url}, history:{state:null,replaceState(_state,_unused,value){currentUrl=value;}},
    localStorage:{getItem(key){if(storageBlocked)throw Error('blocked'); return storage.get(key)||null;},setItem(key,value){if(storageBlocked)throw Error('blocked'); storage.set(key,value);},removeItem(key){if(storageBlocked)throw Error('blocked'); storage.delete(key);}},
    matchMedia:query=>({matches:query.includes('reduced-motion') && reduce,addEventListener(){}}),
    addEventListener(){}, MutationObserver:class {observe(){}}
  };
  context.window = context;
  vm.runInNewContext(source, context);
  return {root, classes, attrs, storage, get url(){return currentUrl;}, click:()=>button.click(), flushTimers:()=>{for(const fn of timers.values())fn(); timers.clear();}};
}

const fallback = fixture();
fallback.click();
assert.equal(fallback.root.dataset.theme, 'dark');
assert(fallback.classes.has('theme-color-transition'));
fallback.click();
assert.equal(fallback.root.dataset.theme, 'light');
fallback.flushTimers();
assert(!fallback.classes.has('theme-color-transition'));

const reduced = fixture({reduce:true});
reduced.click();
assert.equal(reduced.root.dataset.theme, 'dark');
assert(!reduced.classes.has('theme-color-transition'));
assert.equal(reduced.root.dataset.themeAnimation, undefined);

const saved = new Map();
const enabled = fixture({reduce:true, storage:saved, url:'https://example.test/?other=1&animacao-tema=ativada#painel', transition(update){update(); return {finished:Promise.resolve()};}});
assert.equal(enabled.root.dataset.themeAnimation, 'on');
assert.equal(saved.get('protec-theme-animation'), 'on');
assert.equal(enabled.url, 'https://example.test/?other=1#painel');
enabled.click();
assert(enabled.classes.has('theme-reveal-contracting'));
await new Promise(resolve=>setImmediate(resolve));

const persisted = fixture({reduce:true, storage:saved});
assert.equal(persisted.root.dataset.themeAnimation, 'on');
persisted.click();
assert(persisted.classes.has('theme-color-transition'));

const standard = fixture({reduce:true, storage:saved, url:'https://example.test/?animacao-tema=padrao&other=2#painel'});
assert.equal(standard.root.dataset.themeAnimation, undefined);
assert.equal(saved.has('protec-theme-animation'), false);
assert.equal(standard.url, 'https://example.test/?other=2#painel');
standard.click();
assert(!standard.classes.has('theme-color-transition'));

const unavailable = fixture({reduce:true, storageBlocked:true, url:'https://example.test/?animacao-tema=ativada'});
assert.equal(unavailable.root.dataset.themeAnimation, 'on');
unavailable.click();
assert.equal(unavailable.root.dataset.theme, 'dark');
assert(unavailable.classes.has('theme-color-transition'));

const circular = fixture({transition(update){update(); return {finished:Promise.resolve()};}});
circular.click();
assert.equal(circular.root.dataset.theme, 'dark');
assert(circular.classes.has('theme-reveal-contracting'));
await new Promise(resolve=>setImmediate(resolve));
assert(!circular.classes.has('theme-reveal-contracting'));
assert(!circular.attrs.has('aria-busy'));

const throws = fixture({transition(){throw new Error('unavailable');}});
throws.click();
assert.equal(throws.root.dataset.theme, 'dark');
assert(!throws.attrs.has('aria-busy'));
throws.click();
assert.equal(throws.root.dataset.theme, 'light');

const rejects = fixture({transition(){return {finished:Promise.reject(new Error('skipped'))};}});
rejects.click();
await new Promise(resolve=>setImmediate(resolve));
assert.equal(rejects.root.dataset.theme, 'dark');
assert(!rejects.attrs.has('aria-busy'));
rejects.click();
await new Promise(resolve=>setImmediate(resolve));
assert.equal(rejects.root.dataset.theme, 'light');

console.log('Transição de tema: fallback, cliques consecutivos, movimento reduzido e falhas verificados.');
