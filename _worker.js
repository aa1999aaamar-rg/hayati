// «حياتي» — server (Cloudflare Worker + D1). Single file, no build step.
const TICK_HASH = 'c2f17cae5ba54ca5f4cfd2fd869d56eaac9fda85791c446bd11da72901409c60';
const ADMIN_HASH = 'd3ceef6c75cf40578532745ed76d09d60a211031023f2eed2ba1797ae2004354';
const VAPID_SUB = 'mailto:amar.alshammari@mail.tab.bot';
const SCHEMA_V = '3';
const PBKDF2_ITER = 100000; // Workers' WebCrypto maximum
const SESSION_DAYS = 60;
const enc = new TextEncoder();

const J = (d, s = 200, h = {}) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...h } });
const E = (s, code, msg, extra = {}) => J({ ok: false, error: code, message: msg, ...extra }, s);

function b64u(buf) { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function unb64u(s) { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const bin = atob(s); const o = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i); return o; }
function cat(...a) { const n = a.reduce((x, y) => x + y.length, 0); const o = new Uint8Array(n); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; }
async function sha256hex(s) { const h = await crypto.subtle.digest('SHA-256', enc.encode(s)); return [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join(''); }
const rid = (n = 16) => [...crypto.getRandomValues(new Uint8Array(n))].map(x => x.toString(16).padStart(2, '0')).join('');
function eqConst(a, b) { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }

/* ---------------- schema (idempotent migrations) ---------------- */
const MIGRATIONS = [
  `CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)`,
  `CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, pass TEXT NOT NULL, salt TEXT NOT NULL, iter INTEGER NOT NULL, pin TEXT, pin_salt TEXT, created INTEGER)`,
  `CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, owner_id INTEGER NOT NULL, created INTEGER, expires INTEGER, last INTEGER, locked INTEGER DEFAULT 0, pin_ok INTEGER DEFAULT 0, ua TEXT)`,
  `CREATE INDEX IF NOT EXISTS sessions_owner ON sessions(owner_id)`,
  `CREATE TABLE IF NOT EXISTS attempts (k TEXT NOT NULL, at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS attempts_k ON attempts(k, at)`,
  `CREATE TABLE IF NOT EXISTS settings (owner_id INTEGER PRIMARY KEY, json TEXT, updated INTEGER)`,
  `CREATE TABLE IF NOT EXISTS sections (id TEXT PRIMARY KEY, owner_id INTEGER NOT NULL, key TEXT NOT NULL, name TEXT, icon TEXT, color TEXT, fields TEXT, builtin INTEGER DEFAULT 0, sort INTEGER DEFAULT 0, hidden INTEGER DEFAULT 0, created INTEGER, updated INTEGER)`,
  `CREATE INDEX IF NOT EXISTS sections_owner ON sections(owner_id)`,
  `CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, owner_id INTEGER NOT NULL, section TEXT, type TEXT, title TEXT, body TEXT, data TEXT, tags TEXT, status TEXT, priority INTEGER DEFAULT 0, fav INTEGER DEFAULT 0, parent_id TEXT, start_at TEXT, end_at TEXT, due TEXT, remind_at INTEGER, repeat TEXT, reminded_at INTEGER, done_at INTEGER, sort INTEGER DEFAULT 0, created INTEGER, updated INTEGER)`,
  `CREATE INDEX IF NOT EXISTS items_owner_type ON items(owner_id, type, status)`,
  `CREATE INDEX IF NOT EXISTS items_owner_section ON items(owner_id, section)`,
  `CREATE INDEX IF NOT EXISTS items_parent ON items(owner_id, parent_id)`,
  `CREATE INDEX IF NOT EXISTS items_remind ON items(remind_at)`,
  `CREATE TABLE IF NOT EXISTS links (owner_id INTEGER NOT NULL, a TEXT NOT NULL, b TEXT NOT NULL, created INTEGER, PRIMARY KEY(owner_id, a, b))`,
  `CREATE TABLE IF NOT EXISTS transactions (id TEXT PRIMARY KEY, owner_id INTEGER NOT NULL, kind TEXT NOT NULL, amount REAL NOT NULL, category TEXT, note TEXT, date TEXT, item_id TEXT, created INTEGER, updated INTEGER)`,
  `CREATE INDEX IF NOT EXISTS tx_owner_date ON transactions(owner_id, date)`,
  `CREATE TABLE IF NOT EXISTS habit_logs (id TEXT PRIMARY KEY, owner_id INTEGER NOT NULL, habit_id TEXT NOT NULL, date TEXT NOT NULL, kind TEXT DEFAULT 'done', value REAL DEFAULT 1, note TEXT, trigger TEXT, created INTEGER, updated INTEGER)`,
  `CREATE INDEX IF NOT EXISTS hl_owner ON habit_logs(owner_id, habit_id, date)`,
  `CREATE TABLE IF NOT EXISTS metrics (id TEXT PRIMARY KEY, owner_id INTEGER NOT NULL, date TEXT NOT NULL, metric TEXT NOT NULL, value REAL, note TEXT, ref TEXT, created INTEGER, updated INTEGER)`,
  `CREATE INDEX IF NOT EXISTS metrics_owner ON metrics(owner_id, metric, date)`,
  `CREATE TABLE IF NOT EXISTS hifz_progress (id TEXT PRIMARY KEY, owner_id INTEGER NOT NULL, surah INTEGER NOT NULL, from_ayah INTEGER NOT NULL, to_ayah INTEGER NOT NULL, status TEXT DEFAULT 'memorized', ease REAL DEFAULT 2.5, interval INTEGER DEFAULT 1, reps INTEGER DEFAULT 0, next_review TEXT, last_review TEXT, note TEXT, created INTEGER, updated INTEGER)`,
  `CREATE INDEX IF NOT EXISTS hifz_owner ON hifz_progress(owner_id, next_review)`,
  `CREATE TABLE IF NOT EXISTS journal (id TEXT PRIMARY KEY, owner_id INTEGER NOT NULL, date TEXT, kind TEXT DEFAULT 'day', title TEXT, body TEXT, rating INTEGER, mood TEXT, gratitude TEXT, lessons TEXT, secret INTEGER DEFAULT 0, unlock_at TEXT, created INTEGER, updated INTEGER)`,
  `CREATE INDEX IF NOT EXISTS journal_owner ON journal(owner_id, date)`,
  `CREATE TABLE IF NOT EXISTS halaqa_logs (id TEXT PRIMARY KEY, owner_id INTEGER NOT NULL, student_id TEXT NOT NULL, date TEXT NOT NULL, present TEXT DEFAULT 'present', from_txt TEXT, to_txt TEXT, grade INTEGER, note TEXT, created INTEGER, updated INTEGER)`,
  `CREATE INDEX IF NOT EXISTS halaqa_owner ON halaqa_logs(owner_id, student_id, date)`,
  `CREATE TABLE IF NOT EXISTS push_subs (id TEXT PRIMARY KEY, owner_id INTEGER NOT NULL, endpoint TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, ua TEXT, created INTEGER, last_ok INTEGER, fails INTEGER DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS push_log (id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER, item_id TEXT, at INTEGER, status INTEGER, endpoint_host TEXT, note TEXT)`
];
let schemaOk = false;
async function schema(db) {
  if (schemaOk) return;
  try { const r = await db.prepare("SELECT v FROM meta WHERE k='schema_v'").first(); if (r && r.v === SCHEMA_V) { schemaOk = true; return; } } catch (e) {}
  await db.batch(MIGRATIONS.map(s => db.prepare(s)));
  await db.prepare("INSERT INTO meta(k,v) VALUES('schema_v',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(SCHEMA_V).run();
  schemaOk = true;
}
async function meta(db, k) { const r = await db.prepare('SELECT v FROM meta WHERE k=?').bind(k).first(); return r ? r.v : null; }
async function setMeta(db, k, v) { await db.prepare('INSERT INTO meta(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind(k, String(v)).run(); }

/* ---------------- passwords ---------------- */
async function pbkdf2(pw, saltHex, iter) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const salt = new Uint8Array(saltHex.match(/../g).map(h => parseInt(h, 16)));
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256);
  return b64u(bits);
}

/* ---------------- cookies / sessions ---------------- */
function cookie(req, name) { const c = req.headers.get('cookie') || ''; for (const p of c.split(/;\s*/)) { const i = p.indexOf('='); if (i > 0 && p.slice(0, i) === name) return p.slice(i + 1); } return null; }
const setCookie = (tok, maxAge) => `hs=${tok}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
async function newSession(db, ownerId, req) {
  const tok = rid(32); const id = await sha256hex(tok); const now = Date.now();
  await db.prepare('INSERT INTO sessions(id,owner_id,created,expires,last,locked,pin_ok,ua) VALUES(?,?,?,?,?,0,0,?)').bind(id, ownerId, now, now + SESSION_DAYS * 864e5, now, (req.headers.get('user-agent') || '').slice(0, 200)).run();
  return tok;
}
async function getSession(db, req) {
  const tok = cookie(req, 'hs'); if (!tok || !/^[0-9a-f]{64}$/.test(tok)) return null;
  const id = await sha256hex(tok);
  const s = await db.prepare('SELECT s.*, u.username, u.pin IS NOT NULL AS has_pin FROM sessions s JOIN users u ON u.id=s.owner_id WHERE s.id=?').bind(id).first();
  if (!s || s.expires < Date.now()) return null;
  return s;
}
async function lockMs(db, ownerId) {
  const r = await db.prepare('SELECT json FROM settings WHERE owner_id=?').bind(ownerId).first();
  let m = 5; try { const j = JSON.parse(r && r.json || '{}'); if (j.lockMinutes != null) m = Number(j.lockMinutes); } catch (e) {}
  if (!(m >= 1 && m <= 1440)) m = 5; return m * 60000;
}
const ip = req => req.headers.get('cf-connecting-ip') || req.headers.get('x-real-ip') || '0';
async function tooMany(db, k, max, winMs) { const r = await db.prepare('SELECT COUNT(*) n FROM attempts WHERE k=? AND at>?').bind(k, Date.now() - winMs).first(); return (r && r.n || 0) >= max; }
async function failAttempt(db, k) { await db.prepare('INSERT INTO attempts(k,at) VALUES(?,?)').bind(k, Date.now()).run(); }

/* ---------------- push (RFC 8291 + VAPID), same approach as «زاد» ---------------- */
let VAPID = null;
async function vapid(db) {
  if (VAPID) return VAPID;
  let raw = await meta(db, 'vapid');
  if (!raw) {
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
    const pub = b64u(await crypto.subtle.exportKey('raw', kp.publicKey));
    await db.prepare('INSERT OR IGNORE INTO meta(k,v) VALUES(?,?)').bind('vapid', JSON.stringify({ pub, jwk })).run();
    raw = await meta(db, 'vapid');
  }
  const v = JSON.parse(raw);
  const key = await crypto.subtle.importKey('jwk', v.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  VAPID = { pub: v.pub, key, jwt: {} };
  return VAPID;
}
async function vapidAuth(db, endpoint) {
  const v = await vapid(db); const aud = new URL(endpoint).origin; const now = Math.floor(Date.now() / 1000);
  const c = v.jwt[aud]; if (c && c.exp - now > 3600) return c.h;
  const exp = now + 12 * 3600;
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(enc.encode(JSON.stringify({ aud, exp, sub: VAPID_SUB })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, v.key, enc.encode(head + '.' + body));
  const h = 'vapid t=' + head + '.' + body + '.' + b64u(sig) + ', k=' + v.pub; v.jwt[aud] = { h, exp }; return h;
}
async function hkdf(salt, ikm, info, len) { const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']); return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8)); }
async function encryptPayload(p256dh, authSecret, plaintext) {
  const uaPub = unb64u(p256dh), auth = unb64u(authSecret);
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const ikm = await hkdf(auth, shared, cat(enc.encode('WebPush: info\0'), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(enc.encode(plaintext), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([65]), asPub, ct);
}
async function sendPush(db, sub, payload, ttl = 86400) {
  const body = await encryptPayload(sub.p256dh, sub.auth, JSON.stringify(payload));
  const headers = { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(ttl), Urgency: 'high', Authorization: await vapidAuth(db, sub.endpoint) };
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 10000);
  try { const r = await fetch(sub.endpoint, { method: 'POST', headers, body, signal: ctl.signal }); let txt = ''; if (r.status >= 300) { try { txt = (await r.text()).slice(0, 200); } catch (e) {} } return { status: r.status, text: txt }; }
  catch (e) { return { status: 0, text: String(e && e.message || e) }; } finally { clearTimeout(t); }
}
async function pushToOwner(db, ownerId, payload, itemId) {
  const subs = (await db.prepare('SELECT * FROM push_subs WHERE owner_id=?').bind(ownerId).all()).results || [];
  const out = [];
  for (const s of subs) {
    const r = await sendPush(db, s, payload);
    const host = (() => { try { return new URL(s.endpoint).host; } catch (e) { return '?'; } })();
    out.push({ host, status: r.status });
    await db.prepare('INSERT INTO push_log(owner_id,item_id,at,status,endpoint_host,note) VALUES(?,?,?,?,?,?)').bind(ownerId, itemId || null, Date.now(), r.status, host, r.text || null).run();
    if (r.status === 404 || r.status === 410) await db.prepare('DELETE FROM push_subs WHERE id=?').bind(s.id).run();
    else if (r.status >= 200 && r.status < 300) await db.prepare('UPDATE push_subs SET last_ok=?, fails=0 WHERE id=?').bind(Date.now(), s.id).run();
    else await db.prepare('UPDATE push_subs SET fails=fails+1 WHERE id=?').bind(s.id).run();
  }
  return out;
}
function advance(ms, rep) {
  const d = new Date(ms);
  if (rep === 'daily') d.setUTCDate(d.getUTCDate() + 1);
  else if (rep === 'weekly') d.setUTCDate(d.getUTCDate() + 7);
  else if (rep === 'monthly') d.setUTCMonth(d.getUTCMonth() + 1);
  else if (rep === 'yearly') d.setUTCFullYear(d.getUTCFullYear() + 1);
  else return null;
  return d.getTime();
}
const TYPE_LABEL = { task: 'مهمة', event: 'موعد', bill: 'فاتورة', med: 'دواء', habit: 'عادة', goal: 'هدف' };
async function tick(db) {
  const now = Date.now(); let sent = 0, due = 0, batches = 0; const res = [];
  while (batches < 5) {
    batches++;
    // claim atomically: set reminded_at so a parallel tick skips these rows
    const rows = (await db.prepare('UPDATE items SET reminded_at=? WHERE id IN (SELECT id FROM items WHERE remind_at IS NOT NULL AND remind_at<=? AND remind_at>? AND (reminded_at IS NULL OR reminded_at<remind_at) LIMIT 25) RETURNING id, owner_id, type, title, body, remind_at, repeat, start_at, due')
      .bind(now, now, now - 6 * 3600e3).all()).results || [];
    if (!rows.length) break;
    due += rows.length;
    for (const it of rows) {
      const payload = { title: (TYPE_LABEL[it.type] ? 'تذكير ' + TYPE_LABEL[it.type] : 'تذكير') + ' — حياتي', body: it.title + (it.start_at ? ' · ' + String(it.start_at).replace('T', ' ') : it.due ? ' · ' + it.due : ''), url: '/#/item/' + it.id, tag: 'r-' + it.id };
      const out = await pushToOwner(db, it.owner_id, payload, it.id);
      sent += out.filter(o => o.status >= 200 && o.status < 300).length; res.push({ id: it.id, out });
      const nx = advance(it.remind_at, it.repeat);
      if (nx) { let n2 = nx; while (n2 <= now) n2 = advance(n2, it.repeat); await db.prepare('UPDATE items SET remind_at=? WHERE id=?').bind(n2, it.id).run(); }
    }
  }
  await db.prepare('DELETE FROM attempts WHERE at<?').bind(now - 864e5).run();
  await setMeta(db, 'last_tick', now);
  return { due, sent, at: now, detail: res.slice(0, 20) };
}

/* ---------------- generic tables ---------------- */
const TABLES = {
  items: { cols: ['section', 'type', 'title', 'body', 'data', 'tags', 'status', 'priority', 'fav', 'parent_id', 'start_at', 'end_at', 'due', 'remind_at', 'repeat', 'done_at', 'sort'], filters: ['section', 'type', 'status', 'parent_id', 'fav'], order: 'sort ASC, created DESC', range: 'due', text: ['title', 'body', 'tags', 'data'] },
  transactions: { cols: ['kind', 'amount', 'category', 'note', 'date', 'item_id'], filters: ['kind', 'category', 'item_id'], order: 'date DESC, created DESC', range: 'date', text: ['note', 'category'], required: ['kind', 'amount'] },
  habit_logs: { cols: ['habit_id', 'date', 'kind', 'value', 'note', 'trigger'], filters: ['habit_id', 'kind', 'date'], order: 'date DESC, created DESC', range: 'date', text: ['note', 'trigger'], required: ['habit_id', 'date'] },
  metrics: { cols: ['date', 'metric', 'value', 'note', 'ref'], filters: ['metric', 'date', 'ref'], order: 'date DESC, created DESC', range: 'date', text: ['note'], required: ['date', 'metric'] },
  hifz_progress: { cols: ['surah', 'from_ayah', 'to_ayah', 'status', 'ease', 'interval', 'reps', 'next_review', 'last_review', 'note'], filters: ['surah', 'status'], order: 'surah ASC, from_ayah ASC', range: 'next_review', text: ['note'], required: ['surah', 'from_ayah', 'to_ayah'] },
  journal: { cols: ['date', 'kind', 'title', 'body', 'rating', 'mood', 'gratitude', 'lessons', 'secret', 'unlock_at'], filters: ['kind', 'date', 'secret'], order: 'date DESC, created DESC', range: 'date', text: ['title', 'body', 'gratitude', 'lessons'] },
  halaqa_logs: { cols: ['student_id', 'date', 'present', 'from_txt', 'to_txt', 'grade', 'note'], filters: ['student_id', 'date', 'present'], order: 'date DESC, created DESC', range: 'date', text: ['note', 'from_txt', 'to_txt'], required: ['student_id', 'date'] },
  sections: { cols: ['key', 'name', 'icon', 'color', 'fields', 'builtin', 'sort', 'hidden'], filters: ['key'], order: 'sort ASC, created ASC', text: ['name'], required: ['key', 'name'] }
};
const JSON_COLS = new Set(['data', 'tags', 'fields']);
function clean(table, o) {
  const T = TABLES[table]; const out = {};
  for (const c of T.cols) if (c in o) {
    let v = o[c];
    if (v === undefined) continue;
    if (JSON_COLS.has(c) && v !== null && typeof v !== 'string') v = JSON.stringify(v);
    if (typeof v === 'string' && v.length > 200000) v = v.slice(0, 200000);
    if (typeof v === 'boolean') v = v ? 1 : 0;
    if (v !== null && typeof v === 'object') v = JSON.stringify(v);
    out[c] = v;
  }
  if (table === 'transactions' && 'amount' in out) { const a = Number(out.amount); if (!isFinite(a) || a < 0) throw new Error('bad_amount'); out.amount = Math.round(a * 100) / 100; if (out.kind && !['in', 'out'].includes(out.kind)) throw new Error('bad_kind'); }
  if (table === 'hifz_progress') { for (const k of ['surah', 'from_ayah', 'to_ayah']) if (k in out) { out[k] = parseInt(out[k], 10); if (!(out[k] >= 1)) throw new Error('bad_' + k); } }
  return out;
}
function decode(row) { if (!row) return row; for (const c of JSON_COLS) if (c in row && typeof row[c] === 'string') { try { row[c] = JSON.parse(row[c]); } catch (e) {} } return row; }
const todayIn = tz => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); } catch (e) { return new Date().toISOString().slice(0, 10); } };
function journalView(row, s, tz) {
  if (!row) return row;
  if (row.kind === 'letter' && row.unlock_at && row.unlock_at > todayIn(tz)) { row.body = null; row.lessons = null; row.gratitude = null; row.locked = 1; }
  return row;
}
const pinFresh = s => s.pin_ok && Date.now() - s.pin_ok < 15 * 60000;

async function tableApi(req, env, s, table, id, url) {
  const db = env.DB; const T = TABLES[table]; const owner = s.owner_id; const tz = req.headers.get('x-tz') || 'Asia/Riyadh';
  const m = req.method;
  if (m === 'GET' && id) {
    let row = await db.prepare(`SELECT * FROM ${table} WHERE id=? AND owner_id=?`).bind(id, owner).first();
    if (!row) return E(404, 'not_found', 'غير موجود');
    if (table === 'journal') { if (row.secret && !pinFresh(s)) return E(423, 'pin_required', 'هذه المذكرة سرّية — أدخل الرمز'); row = journalView(row, s, tz); }
    return J({ ok: true, row: decode(row) });
  }
  if (m === 'GET') {
    const where = ['owner_id=?']; const args = [owner];
    for (const f of T.filters) { const v = url.searchParams.get(f); if (v !== null) { if (v === '') where.push(`${f} IS NULL`); else { where.push(`${f}=?`); args.push(v); } } }
    const notStatus = url.searchParams.get('not_status'); if (notStatus) { where.push('(status IS NULL OR status<>?)'); args.push(notStatus); }
    const from = url.searchParams.get('from'), to = url.searchParams.get('to'); const rc = url.searchParams.get('range') || T.range;
    if (rc && /^[a-z_]+$/.test(rc) && (T.cols.includes(rc) || rc === 'created')) { if (from) { where.push(`${rc}>=?`); args.push(from); } if (to) { where.push(`${rc}<=?`); args.push(to); } }
    const q = url.searchParams.get('q'); if (q && T.text) { where.push('(' + T.text.map(c => `${c} LIKE ?`).join(' OR ') + ')'); for (const c of T.text) args.push('%' + q + '%'); }
    if (table === 'journal' && !pinFresh(s)) where.push('(secret IS NULL OR secret=0)');
    const limit = Math.min(parseInt(url.searchParams.get('limit') || '500', 10) || 500, 2000);
    const rows = (await db.prepare(`SELECT * FROM ${table} WHERE ${where.join(' AND ')} ORDER BY ${T.order} LIMIT ${limit}`).bind(...args).all()).results || [];
    return J({ ok: true, rows: rows.map(r => decode(table === 'journal' ? journalView(r, s, tz) : r)), pin_ok: table === 'journal' ? !!pinFresh(s) : undefined });
  }
  if (m === 'POST') {
    let body; try { body = await req.json(); } catch (e) { return E(400, 'bad_json', 'بيانات غير صالحة'); }
    const list = Array.isArray(body) ? body : [body]; if (list.length > 500) return E(400, 'too_many', 'كثير');
    const now = Date.now(); const stmts = []; const ids = [];
    for (const o of list) {
      let c; try { c = clean(table, o); } catch (e) { return E(400, String(e.message), 'قيمة غير صالحة'); }
      for (const r of (T.required || [])) if (c[r] === undefined || c[r] === null || c[r] === '') return E(400, 'missing_' + r, 'حقل مطلوب: ' + r);
      if (table === 'journal' && c.secret && !s.has_pin) return E(400, 'pin_needed', 'اضبط رمز القفل أولاً من الإعدادات');
      const nid = (typeof o.id === 'string' && /^[a-zA-Z0-9_-]{6,40}$/.test(o.id)) ? o.id : rid(12);
      const cols = Object.keys(c); const vals = cols.map(k => c[k]);
      stmts.push(db.prepare(`INSERT INTO ${table} (id, owner_id, ${cols.concat(['created', 'updated']).join(', ')}) VALUES (?, ?, ${cols.map(() => '?').concat(['?', '?']).join(', ')}) ON CONFLICT(id) DO NOTHING`).bind(nid, owner, ...vals, now, now));
      ids.push(nid);
    }
    await db.batch(stmts);
    const rows = []; for (const i of ids.slice(0, 50)) { const r = await db.prepare(`SELECT * FROM ${table} WHERE id=? AND owner_id=?`).bind(i, owner).first(); if (r) rows.push(decode(r)); }
    return J({ ok: true, ids, row: rows[0] || null, rows }, 201);
  }
  if (m === 'PUT' || m === 'PATCH') {
    if (!id) return E(400, 'no_id', 'بدون معرّف');
    let body; try { body = await req.json(); } catch (e) { return E(400, 'bad_json', 'بيانات غير صالحة'); }
    let c; try { c = clean(table, body); } catch (e) { return E(400, String(e.message), 'قيمة غير صالحة'); }
    if (table === 'journal') { const ex = await db.prepare('SELECT secret FROM journal WHERE id=? AND owner_id=?').bind(id, owner).first(); if (ex && ex.secret && !pinFresh(s)) return E(423, 'pin_required', 'أدخل الرمز'); if (c.secret && !s.has_pin) return E(400, 'pin_needed', 'اضبط رمز القفل أولاً'); }
    if (table === 'items' && 'remind_at' in c) c.reminded_at = null;
    const cols = Object.keys(c); if (!cols.length) return E(400, 'empty', 'لا شيء للتحديث');
    const r = await db.prepare(`UPDATE ${table} SET ${cols.map(k => k + '=?').join(', ')}, updated=? WHERE id=? AND owner_id=?`).bind(...cols.map(k => c[k]), Date.now(), id, owner).run();
    if (!r.meta.changes) return E(404, 'not_found', 'غير موجود');
    const row = await db.prepare(`SELECT * FROM ${table} WHERE id=? AND owner_id=?`).bind(id, owner).first();
    return J({ ok: true, row: decode(table === 'journal' ? journalView(row, s, tz) : row) });
  }
  if (m === 'DELETE') {
    if (!id) return E(400, 'no_id', 'بدون معرّف');
    if (table === 'journal') { const ex = await db.prepare('SELECT secret FROM journal WHERE id=? AND owner_id=?').bind(id, owner).first(); if (ex && ex.secret && !pinFresh(s)) return E(423, 'pin_required', 'أدخل الرمز'); }
    const st = [db.prepare(`DELETE FROM ${table} WHERE id=? AND owner_id=?`).bind(id, owner)];
    if (table === 'items') {
      st.push(db.prepare('DELETE FROM items WHERE parent_id=? AND owner_id=?').bind(id, owner));
      st.push(db.prepare('DELETE FROM links WHERE owner_id=? AND (a=? OR b=?)').bind(owner, id, id));
      st.push(db.prepare('DELETE FROM habit_logs WHERE habit_id=? AND owner_id=?').bind(id, owner));
      st.push(db.prepare('DELETE FROM halaqa_logs WHERE student_id=? AND owner_id=?').bind(id, owner));
    }
    const r = await db.batch(st);
    if (!r[0].meta.changes) return E(404, 'not_found', 'غير موجود');
    return J({ ok: true, deleted: id });
  }
  return E(405, 'method', 'غير مسموح');
}

const OWNER_TABLES = ['items', 'links', 'transactions', 'habit_logs', 'metrics', 'hifz_progress', 'journal', 'halaqa_logs', 'sections', 'settings', 'push_subs', 'push_log'];
const EXPORT_TABLES = ['items', 'links', 'transactions', 'habit_logs', 'metrics', 'hifz_progress', 'journal', 'halaqa_logs', 'sections', 'settings'];

async function surahs(db) {
  const c = await meta(db, 'quran_chapters');
  if (c) return JSON.parse(c);
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch('https://api.quran.com/api/v4/chapters?language=ar', { signal: ctl.signal, headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error('quran.com ' + r.status);
    const j = await r.json();
    const list = j.chapters.map(ch => ({ id: ch.id, name: ch.name_arabic, ayat: ch.verses_count, place: ch.revelation_place, pages: ch.pages }));
    if (list.length !== 114) throw new Error('bad count');
    await setMeta(db, 'quran_chapters', JSON.stringify({ source: 'https://api.quran.com/api/v4/chapters?language=ar', fetched: Date.now(), list }));
    return { source: 'https://api.quran.com/api/v4/chapters?language=ar', fetched: Date.now(), list };
  } finally { clearTimeout(t); }
}

async function readJson(req) { try { return await req.json(); } catch (e) { return null; } }

async function api(req, env, ctx, url) {
  const db = env.DB; const p = url.pathname.replace(/\/+$/, ''); const m = req.method;
  if (m !== 'GET' && m !== 'HEAD' && !p.startsWith('/api/ops/') && req.headers.get('x-h') !== '1') return E(403, 'csrf', 'طلب مرفوض');

  // ---- ops (token protected) ----
  if (p.startsWith('/api/ops/')) {
    const tk = req.headers.get('x-tick-token') || req.headers.get('x-admin-token') || url.searchParams.get('k') || (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const h = tk ? await sha256hex(tk) : '';
    const isTick = h && eqConst(h, TICK_HASH), isAdmin = h && eqConst(h, ADMIN_HASH);
    if (p === '/api/ops/tick' && (isTick || isAdmin)) return J({ ok: true, ...(await tick(db)) });
    if (!isAdmin) return E(401, 'token', 'unauthorized');
    if (p === '/api/ops/stats') {
      const out = {}; for (const t of ['users', 'sessions', 'attempts', ...OWNER_TABLES]) { const r = await db.prepare(`SELECT COUNT(*) n FROM ${t}`).first(); out[t] = r.n; }
      return J({ ok: true, counts: out, registration_open: (await meta(db, 'reg_open')) === '1', last_tick: Number(await meta(db, 'last_tick')) || null, schema: SCHEMA_V });
    }
    if (p === '/api/ops/push-log') { const r = (await db.prepare('SELECT * FROM push_log ORDER BY id DESC LIMIT 30').all()).results; return J({ ok: true, rows: r }); }
    if (p === '/api/ops/reopen-registration' && m === 'POST') { await setMeta(db, 'reg_open', '1'); return J({ ok: true, registration_open: true }); }
    if (p === '/api/ops/close-registration' && m === 'POST') { await setMeta(db, 'reg_open', '0'); return J({ ok: true, registration_open: false }); }
    if (p === '/api/ops/wipe-all' && m === 'POST') {
      const b = await readJson(req) || {}; if (b.confirm !== 'WIPE-ALL-HAYATI') return E(400, 'confirm', 'confirm phrase missing');
      const st = ['users', 'sessions', 'attempts', ...OWNER_TABLES].map(t => db.prepare(`DELETE FROM ${t}`));
      st.push(db.prepare("DELETE FROM sqlite_sequence WHERE name IN ('users','push_log')"));
      st.push(db.prepare("DELETE FROM meta WHERE k IN ('reg_open','last_tick','last_kick')"));
      await db.batch(st);
      const out = {}; for (const t of ['users', 'sessions', 'attempts', ...OWNER_TABLES]) { const r = await db.prepare(`SELECT COUNT(*) n FROM ${t}`).first(); out[t] = r.n; }
      return J({ ok: true, counts: out });
    }
    return E(404, 'no_route', 'not found');
  }

  // ---- public auth state ----
  if (p === '/api/health') return J({ ok: true, app: 'hayati', schema: SCHEMA_V, time: Date.now() });
  if (p === '/api/auth/state') {
    const n = (await db.prepare('SELECT COUNT(*) n FROM users').first()).n;
    const s = await getSession(db, req);
    let locked = false;
    if (s && s.has_pin) locked = !!s.locked || (Date.now() - s.last > await lockMs(db, s.owner_id));
    return J({ ok: true, has_user: n > 0, registration_open: n === 0 || (await meta(db, 'reg_open')) === '1', logged_in: !!s, username: s ? s.username : null, has_pin: s ? !!s.has_pin : false, locked });
  }
  if (p === '/api/auth/register' && m === 'POST') {
    const n = (await db.prepare('SELECT COUNT(*) n FROM users').first()).n;
    if (n > 0 && (await meta(db, 'reg_open')) !== '1') return E(403, 'registration_closed', 'التسجيل مغلق — هذا التطبيق لمالك واحد');
    if (await tooMany(db, 'reg:' + ip(req), 10, 3600e3)) return E(429, 'rate', 'محاولات كثيرة، حاول لاحقاً');
    const b = await readJson(req) || {}; const u = String(b.username || '').trim().toLowerCase(); const pw = String(b.password || '');
    if (!/^[a-z0-9_.\-\u0600-\u06FF]{3,32}$/.test(u)) return E(400, 'bad_username', 'اسم المستخدم من ٣ إلى ٣٢ حرفاً (حروف وأرقام و _ . -)');
    if (pw.length < 8 || pw.length > 200) return E(400, 'weak_password', 'كلمة المرور ٨ أحرف على الأقل');
    await failAttempt(db, 'reg:' + ip(req));
    const salt = rid(16); const hash = await pbkdf2(pw, salt, PBKDF2_ITER);
    try { await db.prepare('INSERT INTO users(username,pass,salt,iter,created) VALUES(?,?,?,?,?)').bind(u, hash, salt, PBKDF2_ITER, Date.now()).run(); }
    catch (e) { return E(409, 'taken', 'اسم المستخدم مستخدم'); }
    await setMeta(db, 'reg_open', '0'); // single owner: close after the first account
    const user = await db.prepare('SELECT id FROM users WHERE username=?').bind(u).first();
    const tok = await newSession(db, user.id, req);
    return J({ ok: true, username: u }, 201, { 'set-cookie': setCookie(tok, SESSION_DAYS * 86400) });
  }
  if (p === '/api/auth/login' && m === 'POST') {
    const b = await readJson(req) || {}; const u = String(b.username || '').trim().toLowerCase(); const pw = String(b.password || '');
    const kIp = 'ip:' + ip(req), kU = 'user:' + u;
    if (await tooMany(db, kIp, 10, 15 * 60000) || await tooMany(db, kU, 5, 15 * 60000)) return E(429, 'rate', 'محاولات كثيرة — انتظر ١٥ دقيقة ثم حاول', { retry_after: 900 });
    const user = await db.prepare('SELECT * FROM users WHERE username=?').bind(u).first();
    const hash = await pbkdf2(pw, user ? user.salt : '00112233445566778899aabbccddeeff', user ? user.iter : PBKDF2_ITER);
    if (!user || !eqConst(hash, user.pass)) { await failAttempt(db, kIp); await failAttempt(db, kU); return E(401, 'bad_login', 'اسم المستخدم أو كلمة المرور غير صحيحة'); }
    await db.prepare('DELETE FROM attempts WHERE k IN (?,?)').bind(kIp, kU).run();
    const tok = await newSession(db, user.id, req);
    return J({ ok: true, username: u, has_pin: !!user.pin }, 200, { 'set-cookie': setCookie(tok, SESSION_DAYS * 86400) });
  }
  if (p === '/api/auth/logout' && m === 'POST') {
    const tok = cookie(req, 'hs'); if (tok && /^[0-9a-f]{64}$/.test(tok)) await db.prepare('DELETE FROM sessions WHERE id=?').bind(await sha256hex(tok)).run();
    return J({ ok: true }, 200, { 'set-cookie': setCookie('', 0) });
  }

  // ---- everything below needs a session ----
  const s = await getSession(db, req);
  if (!s) return E(401, 'auth', 'سجّل الدخول');
  const owner = s.owner_id;
  if (p === '/api/auth/unlock' && m === 'POST') {
    const b = await readJson(req) || {}; const k = 'pin:' + owner;
    if (await tooMany(db, k, 5, 10 * 60000)) return E(429, 'rate', 'محاولات كثيرة — انتظر ١٠ دقائق', { retry_after: 600 });
    const u = await db.prepare('SELECT pin, pin_salt FROM users WHERE id=?').bind(owner).first();
    if (!u.pin) return E(400, 'no_pin', 'لا يوجد رمز');
    const h = await pbkdf2(String(b.pin || ''), u.pin_salt, PBKDF2_ITER);
    if (!eqConst(h, u.pin)) { await failAttempt(db, k); return E(401, 'bad_pin', 'الرمز غير صحيح'); }
    await db.prepare('DELETE FROM attempts WHERE k=?').bind(k).run();
    await db.prepare('UPDATE sessions SET locked=0, last=?, pin_ok=? WHERE id=?').bind(Date.now(), Date.now(), s.id).run();
    return J({ ok: true });
  }
  if (p === '/api/auth/lock' && m === 'POST') { await db.prepare('UPDATE sessions SET locked=1, pin_ok=0 WHERE id=?').bind(s.id).run(); return J({ ok: true, locked: !!s.has_pin }); }
  if (p === '/api/auth/pin' && m === 'POST') {
    const b = await readJson(req) || {}; const u = await db.prepare('SELECT * FROM users WHERE id=?').bind(owner).first();
    const pwh = await pbkdf2(String(b.password || ''), u.salt, u.iter);
    if (!eqConst(pwh, u.pass)) return E(401, 'bad_password', 'كلمة المرور غير صحيحة');
    if (b.pin === null || b.pin === '') { await db.prepare('UPDATE users SET pin=NULL, pin_salt=NULL WHERE id=?').bind(owner).run(); return J({ ok: true, has_pin: false }); }
    const pin = String(b.pin || ''); if (!/^\d{4,8}$/.test(pin)) return E(400, 'bad_pin', 'الرمز من ٤ إلى ٨ أرقام');
    const salt = rid(16); const h = await pbkdf2(pin, salt, PBKDF2_ITER);
    await db.prepare('UPDATE users SET pin=?, pin_salt=? WHERE id=?').bind(h, salt, owner).run();
    await db.prepare('UPDATE sessions SET locked=0, last=?, pin_ok=? WHERE id=?').bind(Date.now(), Date.now(), s.id).run();
    return J({ ok: true, has_pin: true });
  }
  if (p === '/api/auth/password' && m === 'POST') {
    const b = await readJson(req) || {}; const u = await db.prepare('SELECT * FROM users WHERE id=?').bind(owner).first();
    if (!eqConst(await pbkdf2(String(b.old || ''), u.salt, u.iter), u.pass)) return E(401, 'bad_password', 'كلمة المرور الحالية غير صحيحة');
    const pw = String(b.password || ''); if (pw.length < 8) return E(400, 'weak_password', 'كلمة المرور ٨ أحرف على الأقل');
    const salt = rid(16); await db.prepare('UPDATE users SET pass=?, salt=?, iter=? WHERE id=?').bind(await pbkdf2(pw, salt, PBKDF2_ITER), salt, PBKDF2_ITER, owner).run();
    await db.prepare('DELETE FROM sessions WHERE owner_id=? AND id<>?').bind(owner, s.id).run();
    return J({ ok: true });
  }

  // idle / reopen lock, enforced on the server
  if (s.has_pin) {
    const idle = Date.now() - s.last > await lockMs(db, owner);
    if (s.locked || idle) { if (!s.locked) await db.prepare('UPDATE sessions SET locked=1 WHERE id=?').bind(s.id).run(); return E(423, 'locked', 'التطبيق مقفل — أدخل الرمز'); }
  }
  if (Date.now() - s.last > 30000) ctx.waitUntil(db.prepare('UPDATE sessions SET last=? WHERE id=?').bind(Date.now(), s.id).run());

  const tm = p.match(/^\/api\/t\/([a-z_]+)(?:\/([A-Za-z0-9_-]+))?$/);
  if (tm) { if (!TABLES[tm[1]]) return E(404, 'no_table', 'غير موجود'); return tableApi(req, env, s, tm[1], tm[2], url); }

  if (p === '/api/me') return J({ ok: true, username: s.username, has_pin: !!s.has_pin, pin_fresh: !!pinFresh(s) });
  if (p === '/api/settings') {
    if (m === 'GET') { const r = await db.prepare('SELECT json FROM settings WHERE owner_id=?').bind(owner).first(); return J({ ok: true, settings: r ? JSON.parse(r.json) : {} }); }
    if (m === 'PUT') { const b = await readJson(req); if (!b || typeof b !== 'object') return E(400, 'bad_json', 'بيانات غير صالحة'); const js = JSON.stringify(b).slice(0, 50000); await db.prepare('INSERT INTO settings(owner_id,json,updated) VALUES(?,?,?) ON CONFLICT(owner_id) DO UPDATE SET json=excluded.json, updated=excluded.updated').bind(owner, js, Date.now()).run(); return J({ ok: true, settings: JSON.parse(js) }); }
  }
  if (p === '/api/links') {
    if (m === 'GET') { const id = url.searchParams.get('id'); const r = (await db.prepare('SELECT l.*, i.title, i.type, i.section FROM links l JOIN items i ON i.id = CASE WHEN l.a=? THEN l.b ELSE l.a END AND i.owner_id=l.owner_id WHERE l.owner_id=? AND (l.a=? OR l.b=?)').bind(id, owner, id, id).all()).results; return J({ ok: true, rows: r }); }
    const b = await readJson(req) || {}; const a = String(b.a || ''), c = String(b.b || ''); if (!a || !c || a === c) return E(400, 'bad', 'ربط غير صالح');
    if (m === 'POST') { const ok = await db.prepare('SELECT COUNT(*) n FROM items WHERE owner_id=? AND id IN (?,?)').bind(owner, a, c).first(); if (ok.n !== 2) return E(404, 'not_found', 'غير موجود'); await db.prepare('INSERT OR IGNORE INTO links(owner_id,a,b,created) VALUES(?,?,?,?)').bind(owner, a < c ? a : c, a < c ? c : a, Date.now()).run(); return J({ ok: true }); }
    if (m === 'DELETE') { await db.prepare('DELETE FROM links WHERE owner_id=? AND a=? AND b=?').bind(owner, a < c ? a : c, a < c ? c : a).run(); return J({ ok: true }); }
  }
  if (p === '/api/quran/surahs') { try { return J({ ok: true, ...(await surahs(db)) }); } catch (e) { return E(502, 'quran_api', 'تعذّر جلب أسماء السور من quran.com: ' + e.message); } }
  if (p === '/api/search') {
    const q = (url.searchParams.get('q') || '').trim(); if (q.length < 2) return J({ ok: true, results: [] });
    const like = '%' + q + '%'; const out = [];
    const add = (rows, table, fn) => { for (const r of rows || []) out.push({ table, ...fn(r) }); };
    add((await db.prepare("SELECT id, section, type, title, body, tags, due, start_at, updated FROM items WHERE owner_id=? AND (title LIKE ? OR body LIKE ? OR tags LIKE ? OR data LIKE ?) ORDER BY updated DESC LIMIT 40").bind(owner, like, like, like, like).all()).results, 'items', r => ({ id: r.id, section: r.section, type: r.type, title: r.title, snippet: (r.body || '').slice(0, 140), date: r.due || r.start_at }));
    add((await db.prepare("SELECT id, kind, amount, category, note, date FROM transactions WHERE owner_id=? AND (note LIKE ? OR category LIKE ?) ORDER BY date DESC LIMIT 20").bind(owner, like, like).all()).results, 'transactions', r => ({ id: r.id, section: 'money', type: r.kind, title: (r.note || r.category || '') + ' — ' + r.amount, snippet: r.category, date: r.date }));
    add((await db.prepare(`SELECT id, kind, title, body, date, unlock_at, secret FROM journal WHERE owner_id=? ${pinFresh(s) ? '' : 'AND (secret IS NULL OR secret=0)'} AND (title LIKE ? OR body LIKE ? OR gratitude LIKE ? OR lessons LIKE ?) ORDER BY date DESC LIMIT 20`).bind(owner, like, like, like, like).all()).results.filter(r => !(r.kind === 'letter' && r.unlock_at && r.unlock_at > todayIn(req.headers.get('x-tz')))), 'journal', r => ({ id: r.id, section: 'journal', type: r.kind, title: r.title || 'يومية ' + r.date, snippet: (r.body || '').slice(0, 140), date: r.date }));
    add((await db.prepare("SELECT id, surah, from_ayah, to_ayah, note FROM hifz_progress WHERE owner_id=? AND note LIKE ? LIMIT 20").bind(owner, like).all()).results, 'hifz_progress', r => ({ id: r.id, section: 'quran', type: 'hifz', title: 'حفظ: سورة رقم ' + r.surah + ' من الآية ' + r.from_ayah + ' إلى ' + r.to_ayah, snippet: r.note }));
    add((await db.prepare("SELECT id, metric, date, note, value FROM metrics WHERE owner_id=? AND note LIKE ? ORDER BY date DESC LIMIT 20").bind(owner, like).all()).results, 'metrics', r => ({ id: r.id, section: 'health', type: r.metric, title: r.note, snippet: r.metric + ': ' + r.value, date: r.date }));
    add((await db.prepare("SELECT id, habit_id, date, note, trigger FROM habit_logs WHERE owner_id=? AND (note LIKE ? OR trigger LIKE ?) ORDER BY date DESC LIMIT 20").bind(owner, like, like).all()).results, 'habit_logs', r => ({ id: r.id, section: 'habits', type: 'log', title: r.trigger || r.note, snippet: r.note, date: r.date, ref: r.habit_id }));
    add((await db.prepare("SELECT id, student_id, date, note, from_txt, to_txt FROM halaqa_logs WHERE owner_id=? AND (note LIKE ? OR from_txt LIKE ? OR to_txt LIKE ?) ORDER BY date DESC LIMIT 20").bind(owner, like, like, like).all()).results, 'halaqa_logs', r => ({ id: r.id, section: 'halaqa', type: 'report', title: (r.from_txt || '') + ' → ' + (r.to_txt || ''), snippet: r.note, date: r.date, ref: r.student_id }));
    return J({ ok: true, q, engine: 'LIKE', results: out });
  }
  if (p === '/api/export') {
    const u = await db.prepare('SELECT pin FROM users WHERE id=?').bind(owner).first();
    const tables = {}; for (const t of EXPORT_TABLES) { let rows = (await db.prepare(`SELECT * FROM ${t} WHERE owner_id=?`).bind(owner).all()).results || []; if (t === 'journal' && u.pin && !pinFresh(s)) rows = rows.filter(r => !r.secret); tables[t] = rows.map(r => { const o = { ...r }; delete o.owner_id; return o; }); }
    return J({ app: 'hayati', version: 1, exported_at: new Date().toISOString(), username: s.username, includes_secret: !u.pin || !!pinFresh(s), tables }, 200, { 'content-disposition': 'attachment; filename="hayati-backup.json"' });
  }
  if (p === '/api/import' && m === 'POST') {
    const b = await readJson(req); if (!b || b.app !== 'hayati' || !b.tables) return E(400, 'bad_backup', 'ملف النسخة الاحتياطية غير صالح');
    const counts = {}; const st = [];
    const cols = { links: ['a', 'b', 'created'], settings: ['json', 'updated'] };
    for (const t of EXPORT_TABLES) {
      const rows = Array.isArray(b.tables[t]) ? b.tables[t] : []; counts[t] = 0;
      for (const r of rows) {
        if (t === 'settings') { st.push(db.prepare('INSERT INTO settings(owner_id,json,updated) VALUES(?,?,?) ON CONFLICT(owner_id) DO UPDATE SET json=excluded.json, updated=excluded.updated').bind(owner, typeof r.json === 'string' ? r.json : JSON.stringify(r.json || {}), Date.now())); counts[t]++; continue; }
        if (t === 'links') { if (r.a && r.b) { st.push(db.prepare('INSERT OR IGNORE INTO links(owner_id,a,b,created) VALUES(?,?,?,?)').bind(owner, String(r.a), String(r.b), r.created || Date.now())); counts[t]++; } continue; }
        if (!r.id || !/^[a-zA-Z0-9_-]{6,40}$/.test(r.id)) continue;
        let c; try { c = clean(t, r); } catch (e) { continue; }
        const ks = Object.keys(c);
        st.push(db.prepare(`INSERT INTO ${t} (id, owner_id, ${ks.concat(['created', 'updated']).join(', ')}) VALUES (?, ?, ${ks.map(() => '?').concat(['?', '?']).join(', ')}) ON CONFLICT(id) DO UPDATE SET ${ks.map(k => k + '=excluded.' + k).concat(['updated=excluded.updated']).join(', ')} WHERE ${t}.owner_id=excluded.owner_id`).bind(r.id, owner, ...ks.map(k => c[k]), r.created || Date.now(), Date.now()));
        counts[t]++;
      }
    }
    for (let i = 0; i < st.length; i += 80) await db.batch(st.slice(i, i + 80));
    return J({ ok: true, imported: counts });
  }
  if (p === '/api/wipe' && m === 'POST') {
    const b = await readJson(req) || {}; const u = await db.prepare('SELECT * FROM users WHERE id=?').bind(owner).first();
    if (!eqConst(await pbkdf2(String(b.password || ''), u.salt, u.iter), u.pass)) return E(401, 'bad_password', 'كلمة المرور غير صحيحة');
    if (b.confirm !== 'احذف') return E(400, 'confirm', 'اكتب «احذف» للتأكيد');
    const st = OWNER_TABLES.map(t => db.prepare(`DELETE FROM ${t} WHERE owner_id=?`).bind(owner));
    if (b.account) { st.push(db.prepare('DELETE FROM sessions WHERE owner_id=?').bind(owner)); st.push(db.prepare('DELETE FROM users WHERE id=?').bind(owner)); }
    await db.batch(st);
    if (b.account) { const n = (await db.prepare('SELECT COUNT(*) n FROM users').first()).n; if (n === 0) await setMeta(db, 'reg_open', '0'); return J({ ok: true, account_deleted: true }, 200, { 'set-cookie': setCookie('', 0) }); }
    return J({ ok: true });
  }
  if (p === '/api/push/key') { const v = await vapid(db); return J({ ok: true, key: v.pub }); }
  if (p === '/api/push/subscribe' && m === 'POST') {
    const b = await readJson(req) || {}; const sub = b.sub || b;
    if (!sub || !/^https:\/\//.test(sub.endpoint || '') || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) return E(400, 'bad_sub', 'اشتراك غير صالح');
    const id = await sha256hex(sub.endpoint);
    await db.prepare('INSERT INTO push_subs(id,owner_id,endpoint,p256dh,auth,ua,created,fails) VALUES(?,?,?,?,?,?,?,0) ON CONFLICT(id) DO UPDATE SET owner_id=excluded.owner_id, p256dh=excluded.p256dh, auth=excluded.auth, ua=excluded.ua, fails=0').bind(id, owner, sub.endpoint, sub.keys.p256dh, sub.keys.auth, (req.headers.get('user-agent') || '').slice(0, 200), Date.now()).run();
    return J({ ok: true, id });
  }
  if (p === '/api/push/unsubscribe' && m === 'POST') { const b = await readJson(req) || {}; if (b.endpoint) await db.prepare('DELETE FROM push_subs WHERE id=? AND owner_id=?').bind(await sha256hex(b.endpoint), owner).run(); return J({ ok: true }); }
  if (p === '/api/push/status') { const r = (await db.prepare('SELECT id, ua, created, last_ok, fails, endpoint FROM push_subs WHERE owner_id=?').bind(owner).all()).results.map(x => ({ ...x, endpoint: new URL(x.endpoint).host })); const lt = await meta(db, 'last_tick'); const log = (await db.prepare('SELECT item_id, at, status, endpoint_host FROM push_log WHERE owner_id=? ORDER BY id DESC LIMIT 10').bind(owner).all()).results; return J({ ok: true, subs: r, last_tick: lt ? Number(lt) : null, log }); }
  if (p === '/api/push/test' && m === 'POST') {
    if (await tooMany(db, 'ptest:' + owner, 5, 60000)) return E(429, 'rate', 'انتظر دقيقة');
    await failAttempt(db, 'ptest:' + owner);
    const out = await pushToOwner(db, owner, { title: 'حياتي', body: 'الإشعارات تعمل ✅', url: '/#/settings', tag: 'test' }, null);
    return J({ ok: true, results: out });
  }
  if (p === '/api/push/kick' && m === 'POST') {
    // any open app nudges the scheduler if the external cron has been quiet (backup only)
    const lk = Number(await meta(db, 'last_tick')) || 0;
    if (Date.now() - lk < 120000) return J({ ok: true, skipped: true, last_tick: lk });
    ctx.waitUntil(tick(db)); return J({ ok: true, kicked: true });
  }
  return E(404, 'no_route', 'غير موجود');
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      try { await schema(env.DB); return await api(req, env, ctx, url); }
      catch (e) { return E(500, 'server', 'خطأ في الخادم', { detail: String(e && e.message || e).slice(0, 200) }); }
    }
    const r = await env.ASSETS.fetch(req);
    const h = new Headers(r.headers);
    h.set('X-Content-Type-Options', 'nosniff'); h.set('Referrer-Policy', 'same-origin'); h.set('X-Frame-Options', 'DENY');
    h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (url.pathname === '/sw.js' || url.pathname === '/' || url.pathname.endsWith('.html')) h.set('Cache-Control', 'no-cache');
    return new Response(r.body, { status: r.status, headers: h });
  },
  async scheduled(event, env, ctx) { await schema(env.DB); ctx.waitUntil(tick(env.DB)); }
};
