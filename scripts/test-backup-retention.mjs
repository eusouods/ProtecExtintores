import assert from 'node:assert/strict';
import { backupKeysToDelete } from '../api-cloudflare/src/backup-retention.mjs';

const key = date => 'backups/estado-' + date + '.json';
function addDays(date, days) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
const today = '2026-12-03';

// Poucos backups: nada é apagado.
assert.deepEqual(backupKeysToDelete([key('2026-12-03'), key('2026-12-02')], today), []);

// Backups diários dos últimos 14 dias são todos mantidos.
const recent = Array.from({ length: 14 }, (_, i) => key(addDays(today, -i)));
assert.deepEqual(backupKeysToDelete(recent, today), []);

// Um ano de backups diários: o total mantido fica pequeno e o de hoje nunca é apagado.
const year = Array.from({ length: 400 }, (_, i) => key(addDays(today, -i)));
const removed = backupKeysToDelete(year, today);
const kept = year.filter(k => !removed.includes(k));
assert.ok(!removed.includes(key(today)), 'o backup de hoje nunca pode ser apagado');
for (let i = 0; i < 14; i++) assert.ok(kept.includes(key(addDays(today, -i))), 'últimos 14 dias mantidos');
assert.ok(kept.length >= 14 + 8 && kept.length <= 14 + 8 + 13, 'semanais e mensais mantidos: ' + kept.length);
assert.ok(removed.length > 300, 'backups antigos e repetidos são removidos');
assert.ok(!kept.includes(key(addDays(today, -399))), 'backup com mais de 12 meses é removido');

// A regra é estável: aplicar de novo sobre o que sobrou não apaga mais nada.
assert.deepEqual(backupKeysToDelete(kept, today), []);

// Nomes fora do padrão e datas inválidas nunca são apagados.
const odd = ['backups/manual-importante.json', 'backups/estado-2026-13-45.json', 'outra/estado-2020-01-01.json'];
assert.deepEqual(backupKeysToDelete(odd.concat(year), today).filter(k => odd.includes(k)), []);

// Data de hoje inválida: não apaga nada.
assert.deepEqual(backupKeysToDelete(year, 'ontem'), []);
assert.deepEqual(backupKeysToDelete(undefined, today), []);

console.log('Retenção de backups: testes aprovados (mantidos ' + kept.length + ' de ' + year.length + ').');
