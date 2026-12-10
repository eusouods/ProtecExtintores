// Banco D1 e armazenamento R2 "de mentira" (SQLite em memória), usados só pelos testes.
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';

// ── banco D1 de mentira (SQLite em memória) ─────────────────────────────────────────────────
export function makeD1(skip = []) {
  const db = new DatabaseSync(':memory:');
  // Aplica as migrações reais, na ordem, como o comando de produção faria.
  const dir = new URL('../../api-cloudflare/migrations/', import.meta.url);
  for (const file of readdirSync(dir).filter(f => f.endsWith('.sql') && !skip.includes(f)).sort()) db.exec(readFileSync(new URL(file, dir), 'utf8'));
  const reads = /^\s*(select|pragma|with)/i;
  class Statement {
    constructor(sql, args = []) { this.sql = sql; this.args = args; }
    bind(...args) { return new Statement(this.sql, args); }
    async first(column) { const row = db.prepare(this.sql).get(...this.args); const plain = row ? { ...row } : null; return column ? plain?.[column] ?? null : plain; }
    async all() { return { success: true, meta: {}, results: db.prepare(this.sql).all(...this.args).map(r => ({ ...r })) }; }
    async run() { const r = db.prepare(this.sql).run(...this.args); return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; }
  }
  return {
    raw: db,
    prepare: sql => new Statement(sql),
    async batch(statements) {
      db.exec('BEGIN');
      try {
        const out = [];
        for (const s of statements) out.push(reads.test(s.sql) ? await s.all() : await s.run());
        db.exec('COMMIT');
        return out;
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    },
    async exec(sql) { db.exec(sql); }
  };
}

// ── armazenamento R2 de mentira ─────────────────────────────────────────────────────────────
export function makeR2() {
  const files = new Map();
  const toBytes = async v => typeof v === 'string' ? new TextEncoder().encode(v) : v instanceof Uint8Array ? v : new Uint8Array(await new Response(v).arrayBuffer());
  const view = (key, e) => ({
    key, size: e.bytes.length, etag: 'e', httpEtag: '"e"', uploaded: e.uploaded, version: '1', httpMetadata: e.httpMetadata, customMetadata: e.customMetadata,
    body: new Blob([e.bytes]).stream(), arrayBuffer: async () => e.bytes.slice().buffer, text: async () => new TextDecoder().decode(e.bytes), json: async () => JSON.parse(new TextDecoder().decode(e.bytes)),
    writeHttpMetadata(headers) { if (e.httpMetadata?.contentType) headers.set('Content-Type', e.httpMetadata.contentType); }
  });
  return {
    files,
    async put(key, value, options = {}) { files.set(key, { bytes: await toBytes(value), httpMetadata: options.httpMetadata || {}, customMetadata: options.customMetadata || {}, uploaded: new Date() }); return view(key, files.get(key)); },
    async get(key) { const e = files.get(key); return e ? view(key, e) : null; },
    async head(key) { const e = files.get(key); return e ? view(key, e) : null; },
    async delete(keys) { for (const k of Array.isArray(keys) ? keys : [keys]) files.delete(k); },
    async list({ prefix = '', limit = 1000, cursor } = {}) {
      const keys = [...files.keys()].filter(k => k.startsWith(prefix)).sort(), start = cursor ? Number(cursor) : 0, slice = keys.slice(start, start + limit);
      return { objects: slice.map(k => view(k, files.get(k))), truncated: start + limit < keys.length, cursor: String(start + limit) };
    }
  };
}
