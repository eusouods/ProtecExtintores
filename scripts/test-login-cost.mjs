import assert from 'node:assert/strict';
import worker from '../api-cloudflare/src/index.js';
import {makeD1, makeR2} from './lib/fake-cloudflare.mjs';

// Mede chamadas à interface D1, sem contar prepare/bind nem o SQL interno de batch.
const db = makeD1();
const calls = [];
function statement(inner) {
  const wrapped = {inner, bind: (...args) => statement(inner.bind(...args))};
  for (const method of ['first', 'all', 'run']) {
    wrapped[method] = (...args) => {
      calls.push([inner.sql]);
      return inner[method](...args);
    };
  }
  return wrapped;
}
const DB = {
  prepare: sql => statement(db.prepare(sql)),
  batch(items) {
    calls.push(items.map(s => s.inner.sql));
    return db.batch(items.map(s => s.inner));
  },
  exec(sql) {
    calls.push([sql]);
    return db.exec(sql);
  }
};
const env = {
  DB, MEDIA: makeR2(), ADMIN_USER: 'admin', ADMIN_PASSWORD: crypto.randomUUID(),
  PUBLIC_API_URL: 'https://api.example.test', ALLOWED_ORIGIN: 'https://site.example.test'
};
const initial = {username: env.ADMIN_USER, password: env.ADMIN_PASSWORD};
const updated = {username: 'novo-admin', password: crypto.randomUUID()};

async function call(path, {body, token, status = 200} = {}) {
  const headers = {'CF-Connecting-IP': '192.0.2.12', 'Content-Type': 'application/json'};
  if (token) headers.Authorization = 'Bearer ' + token;
  calls.length = 0;
  const response = await worker.fetch(new Request(env.PUBLIC_API_URL + path, {
    method: body ? 'POST' : 'GET', body: JSON.stringify(body), headers
  }), env);
  assert.equal(response.status, status, path);
  const data = await response.json();
  if (status === 401) {
    assert.ok(data.error);
    assert.equal(data.token, undefined);
    assert.equal(data.state, undefined);
  }
  return data;
}

const results = [];
async function measure(path, options, limit) {
  const data = await call(path, options);
  const ddl = calls.flat().filter(sql => /(?:^|;)\s*(?:CREATE|ALTER|DROP)\b/i.test(sql)).length;
  results.push({path, limit, trips: calls.length, ddl});
  return data;
}

try {
  // A primeira utilização pode inicializar administrador, esquema e estado.
  const warm = await call('/api/login', {body: initial});
  await call('/api/session', {token: warm.token});
  await call('/api/public');
  const identity = await measure('/api/public', {}, 2);
  assert.ok(identity.settings);
  const login = await measure('/api/login', {body: initial}, 5);
  assert.equal(login.role, 'admin');
  assert.ok(login.token);
  const session = await measure('/api/session', {token: login.token}, 3);
  assert.equal(session.username, initial.username);
  assert.equal(session.role, 'admin');
  console.table(results);

  await call('/api/session', {token: 'invalido', status: 401});
  await call('/api/login', {body: {...initial, password: 'incorreta'}, status: 401});
  await call('/api/admin/credentials', {token: login.token, body: updated});
  await call('/api/login', {body: initial, status: 401});
  await call('/api/login', {body: {...updated, username: initial.username}, status: 401});
  const next = await call('/api/login', {body: updated});
  assert.equal(next.role, 'admin');
  const fresh = await call('/api/session', {token: next.token});
  assert.equal(fresh.username, updated.username);
  assert.equal(fresh.state.settings.username, updated.username);
  for (const {path, limit, trips, ddl} of results) {
    assert.equal(ddl, 0, path + ' executou DDL após o aquecimento');
    assert.ok(trips <= limit, path + ' excedeu o limite de ' + limit + ' chamadas D1');
  }
  console.log('Custo da entrada, sessão inválida e troca de credenciais conferidos.');
} finally {
  db.raw.close();
}
