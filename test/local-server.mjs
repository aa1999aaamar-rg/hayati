// local test harness: hayati Worker against an in-memory D1 (sql.js)
import initSqlJs from '/home/user/node_modules/sql.js/dist/sql-wasm.js';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const SQL = await initSqlJs();
const db = new SQL.Database();
const conv = a => a.map(x => x === undefined ? null : typeof x === 'boolean' ? (x ? 1 : 0) : x);
class Stmt { constructor(sql) { this.sql = sql; this.args = []; } bind(...a) { this.args = conv(a); return this; }
  _exec() { const st = db.prepare(this.sql); st.bind(this.args); const rows = []; while (st.step()) rows.push(st.getAsObject()); st.free(); return rows; }
  async first(col) { const r = this._exec()[0] || null; return r && col ? r[col] : r; }
  async all() { return { results: this._exec(), success: true }; }
  async run() { this._exec(); return { success: true, meta: { changes: db.getRowsModified() } }; } }
const DB = { prepare: s => new Stmt(s), batch: async ss => { const out = []; db.exec('BEGIN'); try { for (const s of ss) out.push(await s.run()); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } return out; } };
const W = (await import(process.argv[3] || '../site/_worker.js')).default;
const ROOT = new URL('../site/', import.meta.url).pathname; const port = +process.argv[2] || 8788;
const MT = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2' };
const env = { DB, ASSETS: { fetch: async req => { const u = new URL(req.url); let p = path.join(ROOT, decodeURIComponent(u.pathname)); if (u.pathname === '/' || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html'); return new Response(fs.readFileSync(p), { headers: { 'content-type': MT[path.extname(p)] || 'application/octet-stream' } }); } } };
const ctx = { waitUntil: p => p };
// capture pushes sent to https://push.test/* so the test can decrypt the exact bytes the Worker produced
const PUSHES = []; const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => { const url = typeof input === 'string' ? input : input.url; if (url.startsWith('https://push.test/')) { PUSHES.push({ url, headers: init.headers, body: Buffer.from(init.body).toString('base64') }); return new Response('', { status: 201 }); } return realFetch(input, init); };
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost:' + port);
  if (u.pathname === '/__push') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(PUSHES)); return; }
  const chunks = []; for await (const c of req) chunks.push(c); const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const h = new Headers(); for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') h.set(k, v); h.set('cf-connecting-ip', '9.9.9.' + (req.headers['x-test-ip'] || '1'));
  try { const r = await W.fetch(new Request(u.href, { method: req.method, headers: h, body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body }), env, ctx);
    const hd = {}; r.headers.forEach((v, k) => { hd[k] = k === 'set-cookie' ? v.replace('; Secure', '') : v; }); res.writeHead(r.status, hd); res.end(Buffer.from(await r.arrayBuffer())); } catch (e) { res.writeHead(500); res.end(String(e.stack || e)); }
}).listen(port, () => console.log('listening', port));
