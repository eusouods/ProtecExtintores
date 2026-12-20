import {animate} from 'motion/mini';
import Ola from 'ola';

const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
const running = new Map();

function enter(element, {axis = 'Y', direction = 1, duration = 285, delay = 0} = {}) {
  if (!element?.animate || !element.isConnected) return;
  running.get(element)?.();
  if (preference.matches || document.hidden) return;

  // Translate independently so hovering, centering and focus transforms still work.
  const distance = (axis === 'X' ? 14 : 9) * direction;
  const offset = axis === 'X' ? distance + 'px 0' : '0 ' + distance + 'px';
  const props = {translate: [offset, '0px 0px'], opacity: [0.84, 1]};
  for (const name of Object.keys(props)) if (element.style[name]) delete props[name];
  if (!Object.keys(props).length) return;
  const animation = animate(element, props, {
    duration: duration / 1000, delay: delay / 1000, ease: [0.2, 0.72, 0.23, 1]
  });
  function release() {
    if (running.get(element) !== stop) return;
    running.delete(element);
    for (const name of Object.keys(props)) {
      if (['0px 0px', '0px', '1'].includes(element.style[name])) element.style.removeProperty(name);
    }
  }
  function stop() {
    animation.cancel();
    release();
  }
  running.set(element, stop);
  animation.finished.then(release, release);
}

// Only touch the counter's text. The labelled, final value remains available to AT.
const counts = new WeakMap();
function count(element, from, to, format) {
  const node = element?.firstChild;
  if (node?.nodeType !== Node.TEXT_NODE || !Number.isFinite(to) || !Number.isFinite(from)) return;
  cancelAnimationFrame(counts.get(element));
  function draw(value) {
    element.dataset.currentValue = value;
    const label = format(value);
    if (node.data !== label) node.data = label;
  }
  if (preference.matches || from === to || document.hidden) return draw(to);
  const duration = 660;
  const progress = Ola(0, duration);
  progress.value = 1;
  const until = performance.now() + duration;
  function update() {
    if (!element.isConnected || node !== element.firstChild) return;
    if (preference.matches || document.hidden || performance.now() >= until) {
      counts.delete(element);
      return draw(to);
    }
    draw(Math.round(from + (to - from) * progress.value));
    counts.set(element, requestAnimationFrame(update));
  }
  draw(from);
  counts.set(element, requestAnimationFrame(update));
}

preference.addEventListener?.('change', () => {
  if (preference.matches) for (const cancel of running.values()) cancel();
});
window.protecMotionFX = Object.freeze({enter, count, spring: __PROTEC_SPRING__});
