import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// Exercise the actual recovery function with a small DOM, without a live API.
const source = readFileSync(new URL('../site/app-features.js', import.meta.url), 'utf8');
const start = source.indexOf('  function showSessionRestoreError(panelError=false){');
const end = source.indexOf('  if(window.bootstrap)', start);
assert.ok(start >= 0 && end > start, 'recovery function must exist');
const recovery = source.slice(start, end);

function scenario({ verified = false, panel = false, offline = false } = {}) {
  let loginHidden = true, loginCalls = 0, bootstrapCalls = 0, offlineCalls = 0;
  const elements = new Map();
  const token = 'test-token';
  const login = { classList: { contains: () => loginHidden } };
  for (const id of ['retrySessionRestore', 'loginSessionRestore', 'dismissSessionRestore']) elements.set(id, {});
  const document = {
    getElementById(id) { return id === 'login' ? login : elements.get(id) || null; },
    querySelector(selector) { return selector.startsWith('#dashboard') && panel ? {} : null; },
    createElement() { return { setAttribute() {}, style: {}, remove() { elements.delete('sessionRestoreNotice'); } }; },
    body: { appendChild(element) { elements.set(element.id, element); } }
  };
  const context = {
    window: { adminOffline: offline ? { ready: true, show() { offlineCalls++; } } : null },
    document,
    localStorage: { getItem(key) { return key === 'token' ? token : null; } },
    originalShowLogin() { loginCalls++; loginHidden = false; },
    bootstrap() { bootstrapCalls++; },
    resetSessionRecovery() {}, clearTimeout() {},
    tokenKey: 'token', verifiedToken: verified ? token : '', restoreTimer: 1, authGeneration: 0
  };
  runInNewContext(recovery + '\nshowSessionRestoreError();', context);
  return { context, elements, token, loginCalls, offlineCalls, get bootstrapCalls() { return bootstrapCalls; } };
}

const failed = scenario();
assert.equal(failed.loginCalls, 1, 'failed restore reveals login');
assert.equal(failed.context.localStorage.getItem('token'), failed.token, 'session remains intact');
assert.ok(failed.elements.has('sessionRestoreNotice'), 'recovery notice remains available');
failed.elements.get('retrySessionRestore').onclick();
assert.equal(failed.bootstrapCalls, 1, 'retry invokes bootstrap');
assert.equal(failed.context.localStorage.getItem('token'), failed.token, 'retry preserves session');

const open = scenario({ verified: true, panel: true });
assert.equal(open.loginCalls, 0, 'a verified open panel stays visible');
const offline = scenario({ offline: true });
assert.equal(offline.offlineCalls, 1, 'available offline panel takes priority');
assert.equal(offline.loginCalls, 0, 'offline recovery does not replace the panel');
console.log('Session recovery tests passed.');
