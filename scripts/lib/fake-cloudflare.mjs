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
  const files = new Map(), uploads = new Map();
  let sequence = 0;
  const toBytes = async v => typeof v === 'string' ? new TextEncoder().encode(v) : v instanceof Uint8Array ? new Uint8Array(v) : new Uint8Array(await new Response(v).arrayBuffer());
  const view = (key, e, bytes = e.bytes) => ({
    key, size: e.bytes.length, etag: e.etag, httpEtag: '"'+e.etag+'"', uploaded: e.uploaded, version: '1', httpMetadata: e.httpMetadata, customMetadata: e.customMetadata,
    body: new Blob([bytes]).stream(), arrayBuffer: async () => bytes.slice().buffer, text: async () => new TextDecoder().decode(bytes), json: async () => JSON.parse(new TextDecoder().decode(bytes)),
    writeHttpMetadata(headers) { if (e.httpMetadata?.contentType) headers.set('Content-Type', e.httpMetadata.contentType); }
  });
  return {
    files,
    async put(key, value, options = {}) { files.set(key, { bytes: await toBytes(value), etag: 'object-'+(++sequence), httpMetadata: options.httpMetadata || {}, customMetadata: options.customMetadata || {}, uploaded: new Date() }); return view(key, files.get(key)); },
    async get(key, {range, onlyIf} = {}) {
      const e = files.get(key);
      if (!e) return null;
      if (onlyIf?.etagMatches && onlyIf.etagMatches !== e.etag) return {key, etag: e.etag, size: e.bytes.length};
      if (!range) return view(key, e);
      const {offset = 0, length = e.bytes.length - offset} = range;
      return view(key, e, e.bytes.subarray(offset, offset + length));
    },
    async createMultipartUpload(key, options = {}) {
      const uploadId = 'upload-'+(++sequence);
      uploads.set(uploadId, {key, options, parts: new Map()});
      return this.resumeMultipartUpload(key, uploadId);
    },
    resumeMultipartUpload(key, uploadId) {
      const bucket = this;
      const current = () => {
        const upload = uploads.get(uploadId);
        if (!upload || upload.key !== key) throw Error('Upload inexistente no R2 simulado.');
        return upload;
      };
      return {
        key, uploadId,
        async uploadPart(partNumber, value) {
          const etag = 'part-'+(++sequence);
          current().parts.set(partNumber, {etag, bytes: await toBytes(value)});
          return {partNumber, etag};
        },
        async complete(parts) {
          const upload = current();
          const chunks = parts.map(({partNumber, etag}, i) => {
            const part = upload.parts.get(partNumber);
            if (partNumber !== i + 1 || !part || part.etag !== etag) throw Error('Parte inválida no R2 simulado.');
            return part.bytes;
          });
          const result = await bucket.put(key, new Blob(chunks), upload.options);
          uploads.delete(uploadId);
          return result;
        },
        async abort() { current(); uploads.delete(uploadId); }
      };
    },
    async head(key) { const e = files.get(key); return e ? view(key, e) : null; },
    async delete(keys) { for (const k of Array.isArray(keys) ? keys : [keys]) files.delete(k); },
    async list({ prefix = '', limit = 1000, cursor } = {}) {
      const keys = [...files.keys()].filter(k => k.startsWith(prefix)).sort(), start = cursor ? Number(cursor) : 0, slice = keys.slice(start, start + limit);
      return { objects: slice.map(k => view(k, files.get(k))), truncated: start + limit < keys.length, cursor: String(start + limit) };
    }
  };
}
