import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../site/theme-mode.js', import.meta.url), 'utf8');

function fixture({reduce = false, transition} = {}) {
  const classes = new Set();
  const attrs = new Map();
  const storage = new Map();
  const timers = new Map();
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
    localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)},
    matchMedia:query=>({matches:query.includes('reduced-motion') && reduce,addEventListener(){}}),
    addEventListener(){}, MutationObserver:class {observe(){}}
  };
  context.window = context;
  vm.runInNewContext(source, context);
  return {root, classes, attrs, click:()=>button.click(), flushTimers:()=>{for(const fn of timers.values())fn(); timers.clear();}};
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
