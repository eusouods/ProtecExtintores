// Restaura em um segundo banco e bucket em memória. Sem rede ou dados reais.
import assert from 'node:assert/strict';
import worker from '../api-cloudflare/src/index.js';
import {backupPlan, writeBackup, readBackup} from '../site/data-tools.mjs';
import {makeD1, makeR2} from './lib/fake-cloudflare.mjs';

function deployment(name) {
  return {
    DB: makeD1(), MEDIA: makeR2(), PUBLIC_API_URL: 'https://'+name+'.test',
    ADMIN_USER: 'admin', ADMIN_PASSWORD: 'SomenteTeste-'+name+'-2026', ALLOWED_ORIGIN: 'https://painel.test'
  };
}

async function request(env, path, token, data, method = data === undefined ? 'GET' : 'POST') {
  const binary = data instanceof Uint8Array, form = data instanceof FormData;
  const headers = {'CF-Connecting-IP':'192.0.2.1', 'Content-Type':binary?'application/octet-stream':'application/json'};
  if (form) delete headers['Content-Type'];
  if (token) headers.Authorization = 'Bearer '+token;
  const req = new Request(env.PUBLIC_API_URL+path, {
    method, headers, body: binary || form ? data : JSON.stringify(data)
  });
  const response = await worker.fetch(req, env, {waitUntil: p => p});
  if (!response.ok) throw Error(path.split('?')[0]+' '+response.status+' '+await response.text());
  return response;
}
const json = async (...args) => (await request(...args)).json();
const login = async (env, username=env.ADMIN_USER, password=env.ADMIN_PASSWORD) =>
  (await json(env, '/api/login', null, {username,password})).token;
const base = '/api/admin/data/';
const source = deployment('origem'), target = deployment('destino');
const passphrase = 'Arquivo local de teste 2026';
const part = 'Válvula M30';
// Um objeto binário sintético de tipo vídeo atravessa a fronteira entre duas partes.
const bytes = new Uint8Array(6*1024*1024+137);
for (let i=0; i<bytes.length; i++) bytes[i] = i%251;

try {
  const admin = await login(source);
  const state = await json(source, '/api/admin/state', admin);
  const employeeId = 'tecnico-001', clientId = 'cliente-001', serviceId = crypto.randomUUID();
  state.settings.company = 'Oficina de teste';
  state.clients.push({id:clientId, name:'Cliente de teste'});
  state.employees.push({id:employeeId, name:'Técnico de teste'});
  state.inventory.find(item=>item.name===part).qty=5;
  state.services.push({
    id:serviceId, code:'OS-001', date:'2026-12-20', serviceType:'Manutenção', status:'Solicitado',
    clientId, clientName:'Cliente de teste',
    items:[{type:'Pó químico ABC', kg:'6', serial:'ABC-001', status:'Solicitado'}]
  });
  await json(source, '/api/admin/state', admin, state, 'PUT');
  await json(source, '/api/admin/users', admin, {employeeId, username:'tecnicoqa', password:'Teste-Tecnico-123'});

  // Só o técnico atribuído pode registrar uma troca e anexar o vídeo da peça.
  const operator = await login(source, 'tecnicoqa', 'Teste-Tecnico-123');
  const profile = await json(source, '/api/offline/bootstrap', operator);
  const deviceId = crypto.randomUUID();
  const op = (kind,payload,previousId) => ({
    id:crypto.randomUUID(), deviceId, serviceId, accountKey:profile.accountKey,
    dataEpoch:profile.dataEpoch, kind, payload, previousId, createdAt:new Date().toISOString()
  });
  const available = profile.available.find(s=>s.id===serviceId);
  const claim = {...op('claim',{}),baseVersion:available.syncVersion};
  await json(source, '/api/offline/sync', operator, claim);
  const replace = op('technical',{itemIndex:0,parts:[part]},claim.id);
  await json(source, '/api/offline/sync', operator, replace);
  const sha256 = Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
  const mediaOp = op('media',{itemIndex:0,part,durationSeconds:5,mime:'video/mp4',sha256,name:'video.mp4'},replace.id);
  const form = new FormData();
  form.append('operation',JSON.stringify(mediaOp));
  form.append('file',new Blob([bytes],{type:'video/mp4'}),'video.mp4');
  const uploaded = await json(source, '/api/offline/media', operator, form);
  const video = uploaded.service.items[0].replacementMedia[part];
  const key = new URL(video.url).pathname.slice('/media/'.length);
  const metadata = await source.MEDIA.head(key);

  const exported = await json(source, base+'export', admin, {});
  const {backupId, databaseHash, snapshot} = exported;
  assert.deepEqual(snapshot.media.map(m=>m.key), [key]);
  assert.equal(snapshot.media[0].size, bytes.length);
  assert.equal(snapshot.tables.find(t=>t.name==='employee_auth').rows.length, 1);
  assert.ok(!snapshot.tables.some(t=>t.name==='sessions'));
  const plan = backupPlan(exported), chunks = [];
  let file;
  await writeBackup(plan, passphrase, {
    write(chunk) { chunks.push(chunk); },
    close() { file = new Blob(chunks); }
  }, async (media, offset, length) => {
    const params = new URLSearchParams({backupId, key:media.key, etag:media.etag, offset, length});
    return (await request(source, base+'export/media?'+params, admin)).arrayBuffer();
  });
  assert.equal(file.size, plan.size);
  await json(source, base+'export/finish', admin, {backupId, databaseHash});

  const verified = await readBackup(file, passphrase);
  assert.deepEqual(verified.snapshot, snapshot);
  assert.equal(verified.header.backupId, backupId);
  const destinationAdmin = await login(target);
  assert.equal((await json(target,'/api/admin/state',destinationAdmin)).services.length, 0);
  assert.equal(await target.MEDIA.head(key), null);
  const {jobId} = await json(target, base+'restore/prepare', destinationAdmin, verified.snapshot);
  const upload = await json(target, base+'restore/media/start', destinationAdmin, {jobId, key});
  assert.ok(upload.uploadId);
  await assert.rejects(json(target, base+'restore/media/finish', destinationAdmin, {jobId, key}), /Faltam partes/);
  assert.equal(await target.MEDIA.head(upload.key), null);
  const parts = [];
  await readBackup(file, passphrase, async (meta, data) => {
    if (meta.kind !== 'media') return;
    assert.equal(meta.key, key);
    const params = new URLSearchParams({jobId, key:meta.key, part:meta.part});
    await json(target, base+'restore/media/part?'+params, destinationAdmin, data, 'PUT');
    parts.push(data.byteLength);
  });
  assert.deepEqual(parts, [6*1024*1024, 137]);
  await json(target, base+'restore/media/finish', destinationAdmin, {jobId, key});
  assert.equal((await json(target,'/api/admin/state',destinationAdmin)).services.length, 0);
  const committed = await json(target, base+'restore/commit', destinationAdmin, {
    jobId, currentPassword:target.ADMIN_PASSWORD, confirmation:'RESTAURAR BACKUP'
  });
  assert.equal(committed.relogin, true);
  assert.notEqual(committed.epoch, snapshot.state.__dataEpoch);
  assert.equal(await target.MEDIA.head('private-data/restore-'+jobId+'.json'), null);

  // Os acessos vêm do arquivo. A mídia só existe no destino sob a chave restaurada.
  const reconnected = await login(target, source.ADMIN_USER, source.ADMIN_PASSWORD);
  const restored = await json(target, '/api/admin/state', reconnected);
  assert.equal(restored.settings.company, state.settings.company);
  assert.equal(restored.__dataEpoch, committed.epoch);
  const order = restored.services.find(s=>s.id===serviceId);
  assert.equal(order.clientId, clientId);
  assert.ok(restored.clients.some(c=>c.id===order.clientId));
  assert.equal(order.employeeId, employeeId);
  assert.equal(order.items[0].serial, 'ABC-001');
  const link = order.items[0].replacementMedia[part];
  assert.deepEqual(link, {...video, url:target.PUBLIC_API_URL+'/media/'+upload.key});
  assert.ok(upload.key.startsWith('service-media/restored/'));
  assert.equal(await target.MEDIA.head(key), null);
  const object = await target.MEDIA.head(upload.key);
  assert.deepEqual(object.customMetadata, metadata.customMetadata);
  assert.equal(object.size, bytes.length);
  const technician = await login(target, 'tecnicoqa', 'Teste-Tecnico-123');
  const response = await request(target, new URL(link.url).pathname, technician);
  assert.equal(response.headers.get('Content-Type'), 'video/mp4');
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes);
  console.log('Backup completo validado em memória: dois bancos, dois buckets, cadastro e acesso restaurados, vídeo em duas partes com vínculo e bytes conferidos.');
} finally {
  source.DB.raw.close();
  target.DB.raw.close();
}
