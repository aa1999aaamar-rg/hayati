/* «حياتي» core */
'use strict';
const VERSION = '1.0.3';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
function h(tag, a, ...kids) {
  const el = document.createElement(tag);
  if (a) for (const k in a) {
    const v = a[k]; if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v; else if (k === 'html') el.innerHTML = v; else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'value') el.value = v; else if (k === 'checked') el.checked = !!v; else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(9)) { if (c === null || c === undefined || c === false) continue; el.append(c instanceof Node ? c : document.createTextNode(String(c))); }
  return el;
}
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => [...crypto.getRandomValues(new Uint8Array(9))].map(x => x.toString(16).padStart(2, '0')).join('');
const TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Riyadh'; } catch (e) { return 'Asia/Riyadh'; } })();
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => ymd(new Date());
const parseD = s => { if (!s) return null; const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const addD = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return ymd(d); };
const daysBetween = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5);
const nf = new Intl.NumberFormat('ar-SA-u-nu-latn', { maximumFractionDigits: 2 });
const num = n => nf.format(Number(n) || 0);
const money = n => num(n) + ' ' + (S.settings.currency || 'ر.س');
const GDAY = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const GSHORT = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'short' });
const GMONTH = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { month: 'long', year: 'numeric' });
const HDAY = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
const HD = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', { day: 'numeric' });
const HMONTH = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', { month: 'long', year: 'numeric' });
const hijri = d => HDAY.format(d).replace(/\s*هـ$/, '') + ' هـ';
const fmtDate = s => { if (!s) return ''; const d = parseD(s); const g = GSHORT.format(d); return S.settings.calPrimary === 'hijri' ? HD.format(d) + ' ' + new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', { month: 'short' }).format(d) : g; };
const fmtTime = s => s && s.length > 10 ? s.slice(11, 16) : '';
const dayWord = n => n === 1 ? 'يوم' : n === 2 ? 'يومين' : n <= 10 ? n + ' أيام' : n + ' يوماً';
const relDay = s => { const n = daysBetween(today(), s); return n === 0 ? 'اليوم' : n === 1 ? 'غداً' : n === -1 ? 'أمس' : n < 0 ? 'متأخر ' + dayWord(-n) : 'بعد ' + dayWord(n); };

/* ---------- state ---------- */
const S = { user: null, settings: {}, online: navigator.onLine, cache: {} };
const LS = { get: (k, d) => { try { const v = localStorage.getItem('hy.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem('hy.' + k, JSON.stringify(v)); } catch (e) {} }, del: k => localStorage.removeItem('hy.' + k) };

/* ---------- API with offline queue ---------- */
class ApiError extends Error { constructor(status, body) { super(body && body.message || ('HTTP ' + status)); this.status = status; this.body = body; } }
async function rawApi(method, path, body) {
  const opt = { method, headers: { 'x-h': '1', 'x-tz': TZ }, credentials: 'same-origin' };
  if (body !== undefined) { opt.headers['content-type'] = 'application/json'; opt.body = JSON.stringify(body); }
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 20000); opt.signal = ctl.signal;
  let r; try { r = await fetch(path, opt); } finally { clearTimeout(t); }
  let j = null; try { j = await r.json(); } catch (e) {}
  if (!r.ok) throw new ApiError(r.status, j);
  return j;
}
async function api(method, path, body) {
  try {
    const j = await rawApi(method, path, body);
    if (method === 'GET') LS.set('c:' + path, j);
    setOnline(true);
    return j;
  } catch (e) {
    if (e instanceof ApiError) {
      if (e.status === 401 && !path.startsWith('/api/auth')) { boot(); throw e; }
      if (e.status === 423 && e.body && e.body.error === 'locked') { showLock(); throw e; }
      throw e;
    }
    // network failure
    setOnline(false);
    if (method === 'GET') { const c = LS.get('c:' + path); if (c) return c; throw new Error('offline'); }
    if (path.startsWith('/api/t/') || path === '/api/settings' || path === '/api/links') {
      const q = LS.get('outbox', []); q.push({ method, path, body, at: Date.now() }); LS.set('outbox', q);
      updateBanner();
      return { ok: true, queued: true, row: body && !Array.isArray(body) ? body : null, rows: [], ids: [] };
    }
    throw new Error('offline');
  }
}
let flushing = false;
async function flushOutbox() {
  if (flushing) return; const q = LS.get('outbox', []); if (!q.length) return; flushing = true;
  try {
    while (q.length) {
      const it = q[0];
      try { await rawApi(it.method, it.path, it.body); }
      catch (e) { if (!(e instanceof ApiError)) { setOnline(false); break; } if (e.status === 401 || e.status === 423) break; /* drop permanent errors */ }
      q.shift(); LS.set('outbox', q);
    }
    if (!q.length) { toast('تمت مزامنة التغييرات المحفوظة دون اتصال ✅'); route(); }
  } finally { flushing = false; updateBanner(); }
}
function setOnline(v) { if (S.online !== v) { S.online = v; updateBanner(); if (v) flushOutbox(); } }
function updateBanner() {
  const b = $('#banner'); if (!b) return; const n = LS.get('outbox', []).length;
  if (!S.online) { b.textContent = '📴 غير متصل — تعرض آخر نسخة محفوظة، والتعديلات تُحفظ على جهازك وتُرسل تلقائياً عند عودة الاتصال' + (n ? ' (' + n + ' بانتظار المزامنة)' : ''); b.classList.remove('hide'); }
  else if (n) { b.textContent = '⏳ ' + n + ' تعديل بانتظار المزامنة…'; b.classList.remove('hide'); }
  else b.classList.add('hide');
}
addEventListener('online', () => { S.online = true; flushOutbox(); updateBanner(); });
addEventListener('offline', () => { S.online = false; updateBanner(); });

const T = table => ({
  list: (q = {}) => api('GET', '/api/t/' + table + '?' + new URLSearchParams(q)).then(j => j.rows || []),
  get: id => api('GET', '/api/t/' + table + '/' + id).then(j => j.row),
  add: o => api('POST', '/api/t/' + table, Object.assign({ id: uid() }, o)).then(j => j.row || o),
  addMany: arr => api('POST', '/api/t/' + table, arr.map(o => Object.assign({ id: uid() }, o))),
  upd: (id, o) => api('PUT', '/api/t/' + table + '/' + id, o).then(j => j.row || o),
  del: id => api('DELETE', '/api/t/' + table + '/' + id)
});
const Items = T('items'), Tx = T('transactions'), HLog = T('habit_logs'), Met = T('metrics'), Hifz = T('hifz_progress'), Jr = T('journal'), Hal = T('halaqa_logs'), Secs = T('sections');
async function saveSettings(patch) { Object.assign(S.settings, patch); LS.set('settings', S.settings); applyTheme(); await api('PUT', '/api/settings', S.settings); }
// upsert one metric per day (water, mood, energy, wird…)
async function setMetric(metric, value, date = today(), note) {
  const rows = await Met.list({ metric, date });
  if (rows[0]) return Met.upd(rows[0].id, { value, note: note !== undefined ? note : rows[0].note });
  return Met.add({ metric, date, value, note: note || null });
}

/* ---------- UI helpers ---------- */
function toast(msg, ms = 2600) { const t = h('div', { class: 'toast', role: 'status' }, msg); document.body.append(t); setTimeout(() => t.remove(), ms); }
function sheet(title, body, actions) {
  const close = () => { ov.remove(); document.removeEventListener('keydown', onk); };
  const onk = e => { if (e.key === 'Escape') close(); };
  const ov = h('div', { class: 'ov', onclick: e => { if (e.target === ov) close(); } },
    h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('div', { class: 'grab' }), h('h2', null, h('span', { class: 'sp' }, title), h('button', { class: 'ib', 'aria-label': 'إغلاق', onclick: close }, '✕')), body, actions ? h('div', { class: 'row wrap', style: { marginTop: '14px' } }, actions) : null));
  document.body.append(ov); document.addEventListener('keydown', onk);
  setTimeout(() => { const f = ov.querySelector('input:not([type=checkbox]),textarea'); if (f && matchMedia('(min-width:900px)').matches) f.focus(); }, 50);
  return { close, el: ov };
}
function confirmBox(msg, okText = 'حذف') { return new Promise(res => { const s = sheet('تأكيد', h('p', null, msg), [h('button', { class: 'btn d', onclick: () => { s.close(); res(true); } }, okText), h('button', { class: 'btn', onclick: () => { s.close(); res(false); } }, 'إلغاء')]); }); }
function empty(icon, text, hint) { return h('div', { class: 'empty' }, h('span', { class: 'e' }, icon), h('div', { class: 'b' }, text), hint ? h('div', { class: 'sm' }, hint) : null); }
function seg(opts, val, on) { const w = h('div', { class: 'seg', role: 'tablist' }); for (const [v, l] of opts) w.append(h('button', { class: v === val ? 'on' : '', type: 'button', role: 'tab', 'aria-selected': v === val ? 'true' : 'false', onclick: () => { $$('button', w).forEach(b => b.classList.remove('on')); w.children[opts.findIndex(o => o[0] === v)].classList.add('on'); on(v); } }, l)); return w; }
function chips(opts, val, on) { const w = h('div', { class: 'chips' }); for (const [v, l] of opts) w.append(h('button', { class: 'chip' + (v === val ? ' on' : ''), type: 'button', onclick: e => { $$('.chip', w).forEach(b => b.classList.remove('on')); e.currentTarget.classList.add('on'); on(v); } }, l)); return w; }
function bar(p, over) { return h('div', { class: 'bar' + (over ? ' over' : '') }, h('i', { style: { width: Math.max(0, Math.min(100, p)) + '%' } })); }
function ring(p, size = 110, label) {
  const r = size / 2 - 9, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, p || 0));
  const w = h('div', { class: 'ring', style: { width: size + 'px', height: size + 'px' } });
  w.innerHTML = `<svg width="${size}" height="${size}"><defs><linearGradient id="rg" x1="0" x2="1"><stop offset="0" stop-color="var(--acc2)"/><stop offset="1" stop-color="var(--acc)"/></linearGradient></defs><circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="rgba(127,127,160,.2)" stroke-width="10" fill="none"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="url(#rg)" stroke-width="10" fill="none" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - v / 100)}" style="transition:stroke-dashoffset .8s"/></svg><b>${label != null ? esc(label) : Math.round(v) + '%'}</b>`;
  return w;
}
function stars(val, on, max = 5) { const w = h('div', { class: 'stars', role: 'radiogroup' }); for (let i = 1; i <= max; i++) w.append(h('button', { type: 'button', class: i <= val ? 'on' : '', 'aria-label': i + ' من ' + max, onclick: () => { val = i; $$('button', w).forEach((b, j) => b.classList.toggle('on', j < i)); on(i); } }, '★')); return w; }

/* ---------- generic form ---------- */
const TOP = new Set(['title', 'body', 'status', 'priority', 'due', 'start_at', 'end_at', 'tags', 'fav', 'remind_at', 'repeat', 'parent_id', 'section', 'type']);
function fieldVal(row, k) { if (!row) return undefined; if (TOP.has(k)) return row[k]; return row.data ? row.data[k] : undefined; }
function form(fields, row) {
  const wrap = h('div'); const getters = {};
  for (const f of fields) {
    let v = fieldVal(row, f.k); if (v === undefined || v === null) v = f.def !== undefined ? (typeof f.def === 'function' ? f.def() : f.def) : '';
    let input;
    if (f.t === 'textarea') input = h('textarea', { class: 'in', placeholder: f.ph || '', 'aria-label': f.l }, v);
    else if (f.t === 'select') { input = h('select', { class: 'in', 'aria-label': f.l }); for (const o of (typeof f.o === 'function' ? f.o() : f.o)) { const [ov, ol] = Array.isArray(o) ? o : [o, o]; input.append(h('option', { value: ov, selected: String(ov) === String(v) ? 'selected' : null }, ol)); } }
    else if (f.t === 'check') { input = h('input', { type: 'checkbox', checked: !!v, style: { width: '24px', height: '24px' } }); }
    else if (f.t === 'stars') { let cur = Number(v) || 0; input = stars(cur, x => cur = x); getters[f.k] = () => cur; }
    else if (f.t === 'tags') input = h('input', { class: 'in', placeholder: 'وسوم مفصولة بفاصلة', value: Array.isArray(v) ? v.join('، ') : v || '' });
    else input = h('input', { class: 'in', type: f.t === 'datetime' ? 'datetime-local' : (f.t || 'text'), value: v, placeholder: f.ph || '', inputmode: f.t === 'number' ? 'decimal' : null, step: f.step || (f.t === 'number' ? 'any' : null), min: f.min, max: f.max, 'aria-label': f.l });
    if (!getters[f.k]) getters[f.k] = () => {
      if (f.t === 'check') return input.checked ? 1 : 0;
      if (f.t === 'number') return input.value === '' ? null : Number(input.value);
      if (f.t === 'tags') return input.value.split(/[,،]/).map(s => s.trim()).filter(Boolean);
      return input.value.trim() === '' ? null : input.value.trim();
    };
    getters[f.k].input = input;
    const lab = h('label', { class: 'f' + (f.half ? ' half' : '') }, h('span', null, f.l + (f.req ? ' *' : '')), input);
    if (f.t === 'check') { lab.style.display = 'flex'; lab.style.alignItems = 'center'; lab.style.gap = '10px'; lab.firstChild.style.margin = 0; }
    wrap.append(lab);
  }
  return {
    el: wrap,
    values() { const o = {}; for (const f of fields) o[f.k] = getters[f.k](); return o; },
    validate() { for (const f of fields) if (f.req) { const v = getters[f.k](); if (v === null || v === '' || (Array.isArray(v) && !v.length)) { toast('أكمل: ' + f.l); getters[f.k].input.focus && getters[f.k].input.focus(); return false; } } return true; },
    input: k => getters[k] && getters[k].input
  };
}
// split form values into item columns + data
function toItem(vals, base = {}) { const o = { ...base }; const data = Object.assign({}, base.data || {}); for (const k in vals) { if (TOP.has(k)) o[k] = vals[k]; else data[k] = vals[k]; } o.data = data; return o; }

/* generic item editor */
function editItem({ title, fields, row, base, onSave, extra, del = true, afterDelete }) {
  const fm = form(fields, row);
  const body = h('div', null, fm.el, extra ? extra(row) : null);
  const s = sheet(title, body, [
    h('button', { class: 'btn p', onclick: async () => {
      if (!fm.validate()) return; let o = toItem(fm.values(), row ? { data: row.data || {} } : base || {});
      if (o._pre) delete o._pre;
      try { const saved = row ? await Items.upd(row.id, o) : await Items.add(o); s.close(); toast('تم الحفظ ✅'); onSave && onSave(saved); } catch (e) { toast('تعذّر الحفظ: ' + e.message); }
    } }, row ? 'حفظ' : 'إضافة'),
    row && del ? h('button', { class: 'btn d', onclick: async () => { if (await confirmBox('حذف «' + (row.title || '') + '»؟')) { await Items.del(row.id); s.close(); toast('تم الحذف'); (afterDelete || onSave) && (afterDelete || onSave)(null); } } }, 'حذف') : null,
    row ? linkButton(row) : null
  ]);
  return s;
}
function linkButton(row) {
  return h('button', { class: 'btn s', type: 'button', onclick: () => linkSheet(row) }, '🔗 الروابط');
}
async function linkSheet(row) {
  const box = h('div'); const list = h('div');
  const load = async () => { const j = await api('GET', '/api/links?id=' + row.id); list.replaceChildren(...(j.rows.length ? j.rows.map(l => h('div', { class: 'li' }, h('div', { class: 'body' }, h('div', { class: 't' }, l.title), h('div', { class: 'm' }, secName(l.section) || l.type)), h('button', { class: 'btn s d', onclick: async e => { e.stopPropagation(); await api('DELETE', '/api/links', { a: row.id, b: l.a === row.id ? l.b : l.a }); load(); } }, 'فك'))) : [h('div', { class: 'mut sm' }, 'لا روابط بعد. ابحث عن عنصر من أي قسم واربطه.')])); };
  const inp = h('input', { class: 'in', placeholder: 'ابحث لربط عنصر…' }); const res = h('div');
  let tmo; inp.addEventListener('input', () => { clearTimeout(tmo); tmo = setTimeout(async () => { if (inp.value.trim().length < 2) { res.replaceChildren(); return; } const j = await api('GET', '/api/search?q=' + encodeURIComponent(inp.value.trim())); res.replaceChildren(...j.results.filter(r => r.table === 'items' && r.id !== row.id).slice(0, 8).map(r => h('div', { class: 'li', onclick: async () => { await api('POST', '/api/links', { a: row.id, b: r.id }); inp.value = ''; res.replaceChildren(); load(); toast('تم الربط'); } }, h('div', { class: 'body' }, h('div', { class: 't' }, r.title), h('div', { class: 'm' }, secName(r.section) || r.type))))); }, 250); });
  box.append(list, h('div', { class: 'srch', style: { marginTop: '10px' } }, inp), res);
  sheet('روابط «' + (row.title || '') + '»', box); load();
}

/* ---------- sections registry ---------- */
const BUILTIN = [
  { key: 'today', name: 'لوحة اليوم', icon: '☀️' },
  { key: 'tasks', name: 'المهام والمشاريع', icon: '✅' },
  { key: 'calendar', name: 'التقويم والتذكيرات', icon: '📅' },
  { key: 'goals', name: 'الأهداف', icon: '🎯' },
  { key: 'habits', name: 'العادات', icon: '🔁' },
  { key: 'money', name: 'المال', icon: '💰' },
  { key: 'health', name: 'الصحة', icon: '💚' },
  { key: 'quran', name: 'القرآن', icon: '📖' },
  { key: 'halaqa', name: 'حلقة التحفيظ', icon: '👥' },
  { key: 'journal', name: 'اليوميات', icon: '📝' },
  { key: 'library', name: 'المكتبة', icon: '📚' },
  { key: 'knowledge', name: 'مركز المعرفة', icon: '💡' },
  { key: 'bucket', name: 'أشياء أريد تحقيقها', icon: '🌟' },
  { key: 'assistant', name: 'مساعدي', icon: '✨' },
  { key: 'reports', name: 'التقارير', icon: '📊' },
  { key: 'settings', name: 'الإعدادات', icon: '⚙️' }
];
const ST3 = [['todo', 'لم يبدأ'], ['doing', 'جارٍ'], ['done', 'منجز']];
const SOON = [
  { key: 'study', name: 'الدراسة والتعلّم', icon: '🎓', d: 'المواد والواجبات والاختبارات، الدرجات، البطاقات التعليمية، المفردات، الدورات والمهارات', kinds: ['مادة', 'واجب', 'اختبار', 'درجة', 'بطاقة تعليمية', 'مفردة لغة', 'دورة/شهادة', 'مهارة أتعلمها'], fields: [{ k: 'subject', l: 'المادة/المجال' }, { k: 'due', l: 'التاريخ/الموعد', t: 'date' }, { k: 'grade', l: 'الدرجة', t: 'number' }, { k: 'status', l: 'الحالة', t: 'select', o: ST3 }, { k: 'body', l: 'التفاصيل (للبطاقة: الإجابة)', t: 'textarea' }] },
  { key: 'poetry', name: 'الشعر والأدب والكتابة', icon: '✒️', d: 'القصائد والدواوين، قصائدي، الخواطر، الحكم والأمثال، البلاغة والمفردات', kinds: ['قصيدة أحفظها', 'قصيدتي', 'خاطرة/نص', 'حكمة/مثل', 'مفردة عربية', 'فائدة بلاغية'], fields: [{ k: 'poet', l: 'الشاعر/القائل' }, { k: 'era', l: 'العصر', t: 'select', o: ['', 'جاهلي', 'إسلامي', 'أموي', 'عباسي', 'أندلسي', 'حديث', 'معاصر', 'نبطي'] }, { k: 'topic', l: 'الموضوع/الغرض' }, { k: 'body', l: 'النص', t: 'textarea' }, { k: 'source', l: 'المصدر' }] },
  { key: 'history', name: 'التاريخ والمعرفة', icon: '🏛️', d: 'الأحداث والشخصيات والحضارات والمعارك والدول والأفكار — مع مصدر لكل معلومة', kinds: ['حدث', 'شخصية', 'حضارة', 'معركة', 'دولة/مدينة', 'فكرة/مدرسة فكرية', 'علوم وتقنية', 'معلومة عامة'], fields: [{ k: 'period', l: 'التاريخ/الفترة', ph: 'مثال: 15 هـ / 636 م' }, { k: 'place', l: 'المكان' }, { k: 'body', l: 'المعلومة', t: 'textarea' }, { k: 'source', l: 'المصدر (كتاب أو رابط)', req: true }] },
  { key: 'work', name: 'العمل وريادة الأعمال', icon: '💼', d: 'المشاريع المهنية، الأفكار التجارية، العملاء، الاجتماعات، القرارات، الإنجازات، الدخل المهني', kinds: ['مشروع مهني', 'فكرة تجارية', 'عميل', 'اجتماع', 'قرار', 'إنجاز للسيرة الذاتية', 'مهارة مهنية', 'دخل مهني'], fields: [{ k: 'party', l: 'العميل/الجهة' }, { k: 'due', l: 'التاريخ', t: 'date' }, { k: 'amount', l: 'المبلغ (إن وجد)', t: 'number' }, { k: 'status', l: 'الحالة', t: 'select', o: ST3 }, { k: 'body', l: 'التفاصيل والملاحظات', t: 'textarea' }] },
  { key: 'fun', name: 'الترفيه والهوايات', icon: '🎬', d: 'الأفلام والمسلسلات والوثائقيات، الألعاب، الهوايات، قوائم المشاهدة والتقييمات', kinds: ['فيلم', 'مسلسل', 'وثائقي', 'لعبة', 'هواية', 'نشاط أريد تجربته'], fields: [{ k: 'status', l: 'الحالة', t: 'select', o: [['want', 'أريده'], ['doing', 'أشاهده/أمارسه'], ['done', 'انتهيت']] }, { k: 'rating', l: 'تقييمي', t: 'stars' }, { k: 'platform', l: 'المنصة/المكان' }, { k: 'body', l: 'ملاحظات', t: 'textarea' }] },
  { key: 'travel', name: 'السفر والاستكشاف', icon: '✈️', d: 'الوجهات، تخطيط الرحلات والميزانيات، الأماكن، قوائم التجهيز، الذكريات والتكاليف', kinds: ['وجهة أحلم بها', 'رحلة مخططة', 'رحلة سابقة', 'مكان سياحي', 'قائمة تجهيز', 'معلومة عن بلد'], fields: [{ k: 'place', l: 'الدولة/المدينة' }, { k: 'due', l: 'التاريخ', t: 'date' }, { k: 'budget', l: 'الميزانية', t: 'number' }, { k: 'cost', l: 'التكلفة الفعلية', t: 'number' }, { k: 'body', l: 'التفاصيل / القائمة', t: 'textarea' }] },
  { key: 'relations', name: 'العلاقات والتواصل', icon: '🤝', d: 'الأشخاص والمناسبات، تذكيرات التواصل، سجل الهدايا (أعياد الميلاد في التقويم)', kinds: ['شخص', 'مناسبة', 'هدية', 'تذكير تواصل', 'هدف تواصل'], fields: [{ k: 'person', l: 'الشخص' }, { k: 'due', l: 'التاريخ', t: 'date' }, { k: 'body', l: 'ملاحظات', t: 'textarea' }] },
  { key: 'self', name: 'تطوير الذات', icon: '🌱', d: 'نقاط القوة وجوانب التطوير، القيادة والإلقاء، القرارات، إدارة الضغوط، التقييم الشهري', kinds: ['نقطة قوة', 'جانب للتطوير', 'مهارة قيادة/إلقاء', 'قرار ودرس', 'إدارة ضغوط', 'تقييم شهري', 'خطة'], fields: [{ k: 'rating', l: 'المستوى الحالي', t: 'stars' }, { k: 'due', l: 'التاريخ', t: 'date' }, { k: 'body', l: 'التفاصيل والخطة', t: 'textarea' }] },
  { key: 'future', name: 'المستقبل والتخطيط', icon: '🔭', d: 'رؤية ٥ و١٠ سنوات، الأهداف التعليمية والمهنية، الخطط المالية والعائلية، الإنجازات المأمولة', kinds: ['رؤية ٥ سنوات', 'رؤية ١٠ سنوات', 'هدف تعليمي', 'هدف مهني', 'خطة مالية', 'خطة شخصية/عائلية', 'إنجاز أطمح له'], fields: [{ k: 'year', l: 'السنة المستهدفة', t: 'number' }, { k: 'status', l: 'الحالة', t: 'select', o: ST3 }, { k: 'body', l: 'التفاصيل', t: 'textarea' }] }
];
S.custom = [];
const secName = k => { const b = BUILTIN.find(x => x.key === k) || SOON.find(x => x.key === k) || S.custom.find(x => x.key === k); return b ? b.name : ''; };
function orderedSections() {
  const all = [...BUILTIN.slice(0, -3), ...SOON.map(s => ({ key: 's/' + s.key, name: s.name, icon: s.icon, basic: true })), ...BUILTIN.slice(-3), ...S.custom.map(c => ({ key: 'c/' + c.key, name: c.name, icon: c.icon || '🗂️', custom: c }))];
  const ord = S.settings.order || []; const hid = new Set(S.settings.hidden || []);
  all.sort((a, b) => { const ia = ord.indexOf(a.key), ib = ord.indexOf(b.key); return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib); });
  return all.map(s => ({ ...s, hidden: hid.has(s.key) && !['today', 'settings'].includes(s.key) }));
}

/* ---------- theme ---------- */
const ACCENTS = [['#7c5cff', '#22c3a6'], ['#2f80ed', '#56ccf2'], ['#c9a227', '#2a9d8f'], ['#e05297', '#ffb347'], ['#16a085', '#a3e635'], ['#ef5b5b', '#7c5cff']];
function applyTheme() {
  const st = S.settings; let th = st.theme || 'dark';
  if (th === 'auto') th = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  document.documentElement.dataset.theme = th;
  const a = ACCENTS[st.accent || 0] || ACCENTS[0];
  document.documentElement.style.setProperty('--acc', a[0]); document.documentElement.style.setProperty('--acc2', a[1]);
  const m = $('meta[name=theme-color]'); if (m) m.content = th === 'light' ? '#eef1ff' : '#0d1024';
}

/* ---------- auth screens ---------- */
async function boot() {
  S.settings = LS.get('settings', {}); applyTheme();
  let st;
  try { st = await rawApi('GET', '/api/auth/state'); LS.set('authstate', st); }
  catch (e) { st = LS.get('authstate', null); if (!st) { document.body.replaceChildren(h('div', { class: 'auth' }, h('div', { class: 'card c' }, h('img', { class: 'logo', src: 'icons/icon-192.png', alt: '' }), h('h2', null, 'حياتي'), h('p', { class: 'mut' }, 'لا يوجد اتصال بالإنترنت. افتح التطبيق مرة واحدة متصلاً ليعمل بعدها دون اتصال.'), h('button', { class: 'btn p', onclick: boot }, 'إعادة المحاولة')))); return; } S.online = false; }
  if (!st.logged_in) return st.has_user && !st.registration_open ? showLogin() : (st.has_user ? showLogin(true) : showRegister());
  S.user = { username: st.username, has_pin: st.has_pin };
  if (st.has_pin && !sessionStorage.getItem('hy.unlocked')) { try { await rawApi('POST', '/api/auth/lock'); } catch (e) {} return showLock(); }
  if (st.locked) return showLock();
  startApp();
}
function authShell(...kids) { document.body.replaceChildren(h('div', { class: 'auth view' }, h('div', { class: 'card' }, h('img', { class: 'logo', src: 'icons/icon-192.png', alt: 'حياتي' }), ...kids)), h('div', { class: 'foot', style: { position: 'fixed', bottom: '8px', left: 0, right: 0 } }, 'صُنع بواسطة عمار الشمري')); }
function showRegister() {
  const u = h('input', { class: 'in', autocomplete: 'username', placeholder: 'مثال: ammar', dir: 'ltr' }), p = h('input', { class: 'in', type: 'password', autocomplete: 'new-password', dir: 'ltr' }), p2 = h('input', { class: 'in', type: 'password', autocomplete: 'new-password', dir: 'ltr' });
  const msg = h('div', { class: 'sm', style: { color: 'var(--bad)', minHeight: '20px' } });
  const go = async () => { msg.textContent = ''; if (p.value !== p2.value) { msg.textContent = 'كلمتا المرور غير متطابقتين'; return; } try { await rawApi('POST', '/api/auth/register', { username: u.value, password: p.value }); sessionStorage.setItem('hy.unlocked', '1'); toast('أهلاً بك في حياتي 🌿'); boot(); } catch (e) { msg.textContent = e.message; } };
  authShell(h('h2', { class: 'c', style: { margin: '0 0 4px' } }, 'إنشاء حسابك'), h('p', { class: 'mut sm c' }, 'حساب خاص بك وحدك. بعد إنشائه يُغلق التسجيل تلقائياً ولا يستطيع أحد غيرك إنشاء حساب.'),
    h('label', { class: 'f' }, h('span', null, 'اسم المستخدم'), u), h('label', { class: 'f' }, h('span', null, 'كلمة المرور (٨ أحرف على الأقل)'), p), h('label', { class: 'f' }, h('span', null, 'تأكيد كلمة المرور'), p2), msg,
    h('button', { class: 'btn p w', onclick: go }, 'إنشاء الحساب'), h('p', { class: 'xs mut c', style: { marginTop: '12px' } }, '🔒 كلمة المرور تُخزَّن مُشفّرة (PBKDF2) ولا يمكن لأحد قراءتها.'));
}
function showLogin(regOpen) {
  const u = h('input', { class: 'in', autocomplete: 'username', dir: 'ltr' }), p = h('input', { class: 'in', type: 'password', autocomplete: 'current-password', dir: 'ltr', onkeydown: e => { if (e.key === 'Enter') go(); } });
  const msg = h('div', { class: 'sm', style: { color: 'var(--bad)', minHeight: '20px' } });
  const go = async () => { msg.textContent = ''; try { const j = await rawApi('POST', '/api/auth/login', { username: u.value, password: p.value }); sessionStorage.setItem('hy.unlocked', '1'); boot(); } catch (e) { msg.textContent = e.message || 'تعذّر الدخول'; } };
  authShell(h('h2', { class: 'c', style: { margin: '0 0 4px' } }, 'تسجيل الدخول'), h('p', { class: 'mut sm c' }, 'حياتي — مساحتك الخاصة'), h('label', { class: 'f' }, h('span', null, 'اسم المستخدم'), u), h('label', { class: 'f' }, h('span', null, 'كلمة المرور'), p), msg, h('button', { class: 'btn p w', onclick: go }, 'دخول'), regOpen ? h('button', { class: 'btn w', style: { marginTop: '8px' }, onclick: showRegister }, 'إنشاء حساب') : null);
}
function showLock() {
  if ($('#lock')) return; let pin = '';
  const dots = h('div', { class: 'dots' }); const msg = h('div', { class: 'sm c', style: { color: 'var(--bad)', minHeight: '20px' } });
  const draw = () => { dots.replaceChildren(...Array.from({ length: Math.max(4, pin.length) }, (_, i) => h('i', { class: i < pin.length ? 'on' : '' }))); };
  const submit = async () => { try { await rawApi('POST', '/api/auth/unlock', { pin }); sessionStorage.setItem('hy.unlocked', '1'); el.remove(); if (!$('#app')) startApp(); else route(); } catch (e) { msg.textContent = e.message; pin = ''; draw(); } };
  const key = k => { if (k === '⌫') pin = pin.slice(0, -1); else if (k === '✓') { if (pin.length >= 4) submit(); return; } else if (pin.length < 8) pin += k; draw(); msg.textContent = ''; };
  const pad = h('div', { class: 'pinpad' }, ...['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✓'].map(k => h('button', { type: 'button', 'aria-label': k === '⌫' ? 'مسح' : k === '✓' ? 'فتح' : k, onclick: () => key(k) }, k)));
  const el = h('div', { id: 'lock', class: 'auth', style: { position: 'fixed', inset: 0, zIndex: 90, background: 'var(--bg1)' } }, h('div', { class: 'card c' }, h('img', { class: 'logo', src: 'icons/icon-192.png', alt: '' }), h('h2', { style: { margin: 0 } }, '🔒 التطبيق مقفل'), h('p', { class: 'mut sm' }, 'أدخل رمز القفل'), dots, msg, pad, h('button', { class: 'btn s', style: { marginTop: '16px' }, onclick: async () => { await rawApi('POST', '/api/auth/logout').catch(() => {}); sessionStorage.clear(); location.reload(); } }, 'تسجيل الخروج')));
  const kd = e => { if (!document.body.contains(el)) { removeEventListener('keydown', kd); return; } if (/^\d$/.test(e.key)) key(e.key); else if (e.key === 'Backspace') key('⌫'); else if (e.key === 'Enter') key('✓'); };
  addEventListener('keydown', kd);
  draw(); document.body.append(el);
}

/* ---------- app shell ---------- */
const TABS = [['today', 'اليوم', '☀️'], ['tasks', 'المهام', '✅'], ['money', 'المال', '💰'], ['quran', 'القرآن', '📖'], ['more', 'المزيد', '☰']];
const VIEWS = {};
async function startApp() {
  document.body.replaceChildren(
    h('div', { id: 'app' },
      h('nav', { class: 'side', id: 'side', 'aria-label': 'الأقسام' }),
      h('main', { class: 'main', id: 'main' }, h('div', { id: 'banner', class: 'banner hide', role: 'status' }), h('div', { id: 'view' }), h('div', { class: 'foot' }, 'صُنع بواسطة عمار الشمري · حياتي ' + VERSION))),
    h('nav', { class: 'tabs', id: 'tabs', 'aria-label': 'التنقل' }, ...TABS.map(([k, l, i]) => h('a', { href: '#/' + k, 'data-k': k }, h('i', null, i), l))),
    h('button', { class: 'fab', id: 'fab', 'aria-label': 'إضافة سريعة', onclick: quickAdd }, '+'));
  try { const j = await api('GET', '/api/settings'); S.settings = j.settings || {}; LS.set('settings', S.settings); } catch (e) {}
  applyTheme();
  try { S.custom = await Secs.list(); } catch (e) { S.custom = []; }
  drawSide(); updateBanner(); flushOutbox(); route();
  // nudge scheduler (backup to the external cron) and re-check the lock when the app returns
  api('POST', '/api/push/kick').catch(() => {});
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { LS.set('lastSeen', Date.now()); api('GET', '/api/me').catch(() => {}); } });
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.url) location.hash = e.data.url.replace(/^\/?/, ''); });
}
function drawSide() {
  const side = $('#side'); if (!side) return;
  const secs = orderedSections().filter(s => !s.hidden);
  side.replaceChildren(h('div', { class: 'brand' }, h('img', { src: 'icons/icon-192.png', width: 34, height: 34, style: { borderRadius: '10px' }, alt: '' }), 'حياتي'),
    h('a', { href: '#/search', 'data-k': 'search' }, '🔍 بحث شامل'),
    ...secs.map(s => h('a', { href: '#/' + s.key, 'data-k': s.key }, s.icon + ' ' + s.name)));
}
function setTop(title, ...right) {
  return h('div', { class: 'top' }, h('h1', null, title), ...right, h('a', { class: 'ib', href: '#/search', 'aria-label': 'بحث' }, '🔍'));
}
async function route() {
  const v = $('#view'); if (!v) return;
  const hs = (location.hash || '#/today').slice(2).split('/'); let key = hs[0] || 'today'; const arg = hs.slice(1);
  if (key === 'c') key = 'custom';
  const nk = key === 'custom' ? 'c/' + arg[0] : key === 's' ? 's/' + arg[0] : key;
  $$('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.k === key || (a.dataset.k === 'more' && !['today', 'tasks', 'money', 'quran'].includes(key))));
  $$('#side a').forEach(a => a.classList.toggle('on', a.dataset.k === nk));
  const fn = VIEWS[key] || VIEWS.today;
  const box = h('div', { class: 'view' }); v.replaceChildren(box);
  try { await fn(box, arg); } catch (e) { if (e && (e.status === 401 || e.status === 423)) return; console.error(e); box.append(h('div', { class: 'card' }, '⚠️ تعذّر تحميل القسم: ' + (e.message || e), h('div', null, h('button', { class: 'btn s', onclick: route }, 'إعادة المحاولة')))); }
  window.scrollTo(0, 0);
}
addEventListener('hashchange', route);

/* ---------- quick add ---------- */
function quickAdd() {
  const opts = [['✅', 'مهمة', () => editTask(null, refresh)], ['📅', 'موعد', () => editEvent(null, today(), refresh)], ['💸', 'مصروف', () => editTx(null, 'out', refresh)], ['💵', 'دخل', () => editTx(null, 'in', refresh)], ['🔁', 'عادة', () => editHabit(null, refresh)], ['🎯', 'هدف', () => editGoal(null, refresh)], ['💡', 'ملاحظة', () => editNote(null, refresh)], ['📝', 'يومية', () => { location.hash = '#/journal/new'; }], ['📚', 'كتاب', () => editBook(null, refresh)], ['📖', 'حفظ', () => editHifz(null, refresh)]];
  const s = sheet('إضافة سريعة', h('div', { class: 'tiles' }, ...opts.map(([i, l, f]) => h('button', { class: 'tile', style: { cursor: 'pointer', border: '1px solid var(--bd)' }, onclick: () => { s.close(); f(); } }, h('i', null, i), h('b', null, l)))));
}
const refresh = () => route();

/* ---------- push ---------- */
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
async function enablePush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) { toast(isIOS && !isStandalone() ? 'على الآيفون: أضف التطبيق للشاشة الرئيسية أولاً (مشاركة ← إضافة إلى الشاشة الرئيسية) ثم فعّل الإشعارات من داخله' : 'المتصفح لا يدعم الإشعارات', 6000); return false; }
  const perm = await Notification.requestPermission(); if (perm !== 'granted') { toast('لم يتم السماح بالإشعارات'); return false; }
  const reg = await navigator.serviceWorker.ready; const { key } = await api('GET', '/api/push/key');
  const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((key.length + 3) % 4)); const arr = new Uint8Array([...raw].map(c => c.charCodeAt(0)));
  let sub = await reg.pushManager.getSubscription(); if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: arr });
  await api('POST', '/api/push/subscribe', { sub: sub.toJSON() }); LS.set('push', 1); toast('تم تفعيل الإشعارات ✅'); return true;
}
// reminder offset → epoch ms
function remindAt(dateTimeLocal, offsetMin) { if (offsetMin === null || offsetMin === undefined || offsetMin === '' || offsetMin === 'none' || !dateTimeLocal) return null; const s = dateTimeLocal.length <= 10 ? dateTimeLocal + 'T09:00' : dateTimeLocal; const d = new Date(s); if (isNaN(d)) return null; return d.getTime() - Number(offsetMin) * 60000; }
const REMIND_OPTS = [['none', 'بدون تذكير'], ['0', 'في الموعد'], ['5', 'قبل ٥ دقائق'], ['15', 'قبل ١٥ دقيقة'], ['30', 'قبل ٣٠ دقيقة'], ['60', 'قبل ساعة'], ['1440', 'قبل يوم']];
const REPEAT_OPTS = [['', 'لا يتكرر'], ['daily', 'يومياً'], ['weekly', 'أسبوعياً'], ['monthly', 'شهرياً'], ['yearly', 'سنوياً']];

if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
addEventListener('DOMContentLoaded', boot);
