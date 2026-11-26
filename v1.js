/* views: today, tasks, calendar, goals */
'use strict';
const PRI = [[0, 'عادية'], [1, 'منخفضة'], [2, 'متوسطة'], [3, 'عالية']];
const PRI_L = { 0: '', 1: 'منخفضة', 2: 'متوسطة', 3: 'عالية' };

/* ===== shared loaders ===== */
async function loadToday() {
  const d = today();
  const [tasks, events, habits, hlogs, mets, txs, bills, hifz, goals, gtasks] = await Promise.all([
    Items.list({ type: 'task', not_status: 'done' }), Items.list({ type: 'event' }), Items.list({ type: 'habit' }),
    HLog.list({ from: addD(d, -100), to: d }), Met.list({ date: d }), Tx.list({ from: d, to: d }), Items.list({ type: 'bill' }),
    Hifz.list(), Items.list({ type: 'goal', not_status: 'done' }), Items.list({ type: 'task' })]);
  return { d, tasks, events, habits, hlogs, mets, txs, bills, hifz, goals, gtasks };
}
// expand events (with repeat) into occurrences between from..to (YYYY-MM-DD)
function occurrences(events, from, to) {
  const out = [];
  for (const e of events) {
    if (!e.start_at) continue; const base = e.start_at.slice(0, 10); const time = e.start_at.slice(10);
    if (!e.repeat) { if (base >= from && base <= to) out.push({ ...e, date: base }); continue; }
    let cur = base; let guard = 0;
    // jump close to range quickly
    if (e.repeat === 'yearly') { const y = Number(from.slice(0, 4)); cur = (y - 1) + base.slice(4); if (cur < base) cur = base; }
    while (cur <= to && guard++ < 800) {
      if (cur >= from && cur >= base) out.push({ ...e, date: cur, start_at: cur + time });
      const dd = parseD(cur);
      if (e.repeat === 'daily') dd.setDate(dd.getDate() + 1); else if (e.repeat === 'weekly') dd.setDate(dd.getDate() + 7); else if (e.repeat === 'monthly') dd.setMonth(dd.getMonth() + 1); else if (e.repeat === 'yearly') dd.setFullYear(dd.getFullYear() + 1); else break;
      cur = ymd(dd);
    }
  }
  return out.sort((a, b) => (a.start_at || '').localeCompare(b.start_at || ''));
}
function goalProgress(g, allTasks) {
  const ts = allTasks.filter(t => t.data && t.data.goal === g.id);
  if (ts.length) return Math.round(100 * ts.filter(t => t.status === 'done').length / ts.length);
  return Number(g.data && g.data.progress) || 0;
}
function habitStats(hb, logs) {
  const mine = logs.filter(l => l.habit_id === hb.id); const d = today();
  const done = new Set(mine.filter(l => l.kind === 'done').map(l => l.date));
  const rel = mine.filter(l => l.kind === 'relapse').map(l => l.date).sort();
  const quit = hb.data && hb.data.kind === 'quit';
  let streak = 0;
  if (quit) { const last = rel.length ? rel[rel.length - 1] : (hb.start_at || ymd(new Date(hb.created))).slice(0, 10); streak = Math.max(0, daysBetween(last, d) + (rel.length ? 0 : 0)); }
  else { let cur = done.has(d) ? d : addD(d, -1); while (done.has(cur)) { streak++; cur = addD(cur, -1); } }
  const ch = Number(hb.data && hb.data.challenge) || 0; let chDone = 0;
  if (ch) { const st = (hb.start_at || d).slice(0, 10); if (quit) chDone = Math.min(ch, Math.max(0, daysBetween(rel.filter(r => r >= st).pop() || st, d))); else for (let i = 0; i < ch; i++) { const x = addD(st, i); if (x > d) break; if (done.has(x)) chDone++; } }
  return { done, rel: new Set(rel), streak, quit, ch, chDone, todayDone: done.has(d), todayRel: rel.includes(d) };
}
async function toggleHabit(hb, logs, date = today()) {
  const ex = logs.find(l => l.habit_id === hb.id && l.date === date && l.kind === 'done');
  if (ex) await HLog.del(ex.id); else await HLog.add({ habit_id: hb.id, date, kind: 'done', value: 1 });
}
async function completeTask(t) {
  if (t.status === 'done') return Items.upd(t.id, { status: 'open', done_at: null });
  if (t.repeat && t.due) { // recurring: move to next date
    const d = parseD(t.due); if (t.repeat === 'daily') d.setDate(d.getDate() + 1); else if (t.repeat === 'weekly') d.setDate(d.getDate() + 7); else if (t.repeat === 'monthly') d.setMonth(d.getMonth() + 1); else d.setFullYear(d.getFullYear() + 1);
    const nd = ymd(d); const o = { due: nd, done_at: Date.now() }; if (t.remind_at) o.remind_at = t.remind_at + (parseD(nd) - parseD(t.due));
    toast('أُنجزت ✅ — الموعد القادم ' + fmtDate(nd)); return Items.upd(t.id, o);
  }
  return Items.upd(t.id, { status: 'done', done_at: Date.now() });
}

/* ===== TODAY ===== */
VIEWS.today = async box => {
  const now = new Date(); const hr = now.getHours();
  const greet = hr < 12 ? 'صباح الخير' : hr < 18 ? 'مساء النور' : 'مساء الخير';
  box.append(h('div', { class: 'top' }, h('div', { class: 'hello sp' }, h('h1', { style: { fontSize: '24px', margin: 0 } }, greet + (S.user ? '، ' + S.user.username : '') + ' 🌿'), h('div', { class: 'd' }, GDAY.format(now) + ' · ' + hijri(now))), h('a', { class: 'ib', href: '#/search', 'aria-label': 'بحث' }, '🔍')));
  const D = await loadToday(); const d = D.d; const L = S.settings.layout || {};
  const hid = new Set(S.settings.homeHidden || []);
  const cards = {};
  // tasks + appointments
  const dueT = D.tasks.filter(t => t.due && t.due <= d).sort((a, b) => (b.priority || 0) - (a.priority || 0));
  const todayEv = occurrences(D.events, d, d);
  const tl = h('div');
  for (const e of todayEv) tl.append(h('div', { class: 'li', onclick: () => editEvent(e, d, refresh) }, h('span', { style: { fontSize: '20px' } }, '📅'), h('div', { class: 'body' }, h('div', { class: 't' }, e.title), h('div', { class: 'm' }, e.data && e.data.allDay ? 'طوال اليوم' : fmtTime(e.start_at) + (e.end_at ? ' – ' + fmtTime(e.end_at) : ''), e.data && e.data.place ? '· ' + e.data.place : ''))));
  for (const t of dueT.slice(0, 8)) tl.append(taskRow(t, refresh));
  if (!todayEv.length && !dueT.length) tl.append(empty('🌤️', 'لا مهام أو مواعيد اليوم', 'اضغط + لإضافة مهمة أو موعد'));
  cards.tasks = h('div', { class: 'card' }, h('h3', null, '✅ مهام ومواعيد اليوم', h('a', { class: 'more', href: '#/tasks' }, 'الكل ←')), tl);
  // habits
  const hbs = D.habits.filter(x => x.status !== 'archived'); const hl = h('div');
  for (const hb of hbs) { const st = habitStats(hb, D.hlogs); hl.append(h('div', { class: 'li' + (st.quit ? '' : st.todayDone ? ' done' : '') },
    st.quit ? h('span', { style: { fontSize: '20px' } }, '🚫') : h('button', { class: 'ck' + (st.todayDone ? ' on' : ''), 'aria-label': 'تم', onclick: async e => { e.stopPropagation(); await toggleHabit(hb, D.hlogs); refresh(); } }, st.todayDone ? '✓' : ''),
    h('div', { class: 'body', onclick: () => location.hash = '#/habits/' + hb.id }, h('div', { class: 't' }, hb.title), h('div', { class: 'm' }, st.quit ? '🛡️ ' + st.streak + ' يوم بدون انتكاس' : '🔥 ' + st.streak + ' يوم متتالي')))); }
  if (!hbs.length) hl.append(empty('🔁', 'لا عادات بعد', 'ابدأ بعادة صغيرة من قسم العادات'));
  cards.habits = h('div', { class: 'card' }, h('h3', null, '🔁 عادات اليوم', h('a', { class: 'more', href: '#/habits' }, 'الكل ←')), hl);
  // water
  const wT = Number(S.settings.waterTarget) || 8; const wRow = D.mets.find(m => m.metric === 'water'); const w = wRow ? Number(wRow.value) : 0;
  const wv = h('div', { class: 'water' }, ...Array.from({ length: wT }, (_, i) => h('i', { class: i < w ? 'on' : '' }, '💧')));
  cards.water = h('div', { class: 'card' }, h('h3', null, '💧 الماء', h('span', { class: 'more' }, num(w) + ' / ' + num(wT) + ' أكواب')), wv, h('div', { class: 'row', style: { marginTop: '10px' } }, h('button', { class: 'btn s', onclick: async () => { await setMetric('water', Math.max(0, w - 1)); refresh(); } }, '− كوب'), h('button', { class: 'btn s p', onclick: async () => { await setMetric('water', w + 1); refresh(); } }, '+ كوب')));
  // mood / energy
  const moodRow = D.mets.find(m => m.metric === 'mood'), enRow = D.mets.find(m => m.metric === 'energy');
  const emoRow = (metric, cur, icons) => h('div', { class: 'emo', role: 'radiogroup' }, ...icons.map((ic, i) => h('button', { class: cur === i + 1 ? 'on' : '', 'aria-label': metric + ' ' + (i + 1), onclick: async () => { await setMetric(metric, i + 1); refresh(); } }, ic)));
  cards.mood = h('div', { class: 'card' }, h('h3', null, '🙂 المزاج والطاقة'), h('div', { class: 'sm mut' }, 'المزاج'), emoRow('mood', moodRow && Number(moodRow.value), ['😞', '😕', '😐', '🙂', '😄']), h('div', { class: 'sm mut', style: { marginTop: '8px' } }, 'الطاقة'), emoRow('energy', enRow && Number(enRow.value), ['🪫', '😴', '⚡', '💪', '🚀']));
  // spending
  const spent = D.txs.filter(t => t.kind === 'out').reduce((a, t) => a + Number(t.amount), 0);
  cards.money = h('div', { class: 'card' }, h('h3', null, '💸 مصروف اليوم', h('a', { class: 'more', href: '#/money' }, 'المال ←')), h('div', { class: 'big' }, money(spent)), h('div', { class: 'sm mut' }, D.txs.filter(t => t.kind === 'out').length + ' عملية'), h('div', { class: 'row', style: { marginTop: '10px' } }, h('button', { class: 'btn s p', onclick: () => editTx(null, 'out', refresh) }, '+ مصروف'), h('button', { class: 'btn s', onclick: () => editTx(null, 'in', refresh) }, '+ دخل')));
  // quran
  const wirdRow = D.mets.find(m => m.metric === 'wird'); const wirdT = Number(S.settings.wirdTarget) || 5; const wirdV = wirdRow ? Number(wirdRow.value) : 0;
  const dueRev = D.hifz.filter(x => x.next_review && x.next_review <= d).length;
  cards.quran = h('div', { class: 'card' }, h('h3', null, '📖 الورد والحفظ', h('a', { class: 'more', href: '#/quran' }, 'القرآن ←')), h('div', { class: 'row' }, h('div', { class: 'sp' }, h('div', { class: 'sm mut' }, 'ورد اليوم'), h('div', { class: 'b' }, num(wirdV) + ' / ' + num(wirdT) + ' صفحات'), bar(100 * wirdV / wirdT)), h('div', { class: 'stat c', style: { minWidth: '90px' } }, h('span', { class: 'v' }, num(dueRev)), h('span', { class: 'xs mut' }, 'مراجعة مستحقة'))), h('div', { class: 'row', style: { marginTop: '10px' } }, h('button', { class: 'btn s p', onclick: async () => { await setMetric('wird', wirdV + 1); refresh(); } }, '+ صفحة'), h('a', { class: 'btn s', href: '#/quran/review' }, 'راجع الآن')));
  // upcoming bills + birthdays
  const up = []; const lim = addD(d, 10);
  for (const b of D.bills) if (b.due && b.due <= lim && b.status !== 'archived') up.push({ ic: '🧾', t: b.title, s: money(b.data && b.data.amount) + ' · ' + relDay(b.due), date: b.due, go: '#/money/bills' });
  for (const e of occurrences(D.events.filter(e => e.data && e.data.cat === 'birthday'), d, addD(d, 30))) up.push({ ic: '🎂', t: e.title, s: relDay(e.date), date: e.date, go: '#/calendar' });
  up.sort((a, b) => a.date.localeCompare(b.date));
  cards.upcoming = h('div', { class: 'card' }, h('h3', null, '⏰ القادم'), up.length ? up.slice(0, 6).map(u => h('a', { class: 'li', href: u.go, style: { textDecoration: 'none' } }, h('span', { style: { fontSize: '20px' } }, u.ic), h('div', { class: 'body' }, h('div', { class: 't' }, u.t), h('div', { class: 'm' }, u.s)))) : empty('🗓️', 'لا فواتير أو أعياد ميلاد قريبة', 'أضف فواتيرك في المال وأعياد الميلاد في التقويم'));
  // goals ring
  const gp = D.goals.length ? Math.round(D.goals.reduce((a, g) => a + goalProgress(g, D.gtasks), 0) / D.goals.length) : 0;
  cards.goals = h('div', { class: 'card' }, h('h3', null, '🎯 تقدّم الأهداف', h('a', { class: 'more', href: '#/goals' }, 'الأهداف ←')), D.goals.length ? h('div', { class: 'row' }, ring(gp), h('div', { class: 'sp' }, ...D.goals.slice(0, 3).map(g => h('div', { style: { marginBottom: '8px' } }, h('div', { class: 'sm' }, g.title), bar(goalProgress(g, D.gtasks)))))) : empty('🎯', 'لا أهداف نشطة', 'حدّد هدفاً للسنة أو الشهر'));
  // assistant tip
  const tip = assistantTip(D);
  cards.assistant = h('a', { class: 'card', href: '#/assistant', style: { textDecoration: 'none', display: 'block' } }, h('h3', null, '✨ مساعدي', h('span', { class: 'more' }, 'خطة اليوم ←')), h('div', { class: 'sm' }, tip));
  const order = (S.settings.homeOrder && S.settings.homeOrder.length ? S.settings.homeOrder : HOME_CARDS.map(c => c[0]));
  const grid = h('div', { class: 'grid g3' });
  for (const k of order) if (cards[k] && !hid.has(k)) grid.append(cards[k]);
  for (const [k] of HOME_CARDS) if (!order.includes(k) && cards[k] && !hid.has(k)) grid.append(cards[k]);
  box.append(grid);
};
const HOME_CARDS = [['tasks', 'المهام والمواعيد'], ['habits', 'العادات'], ['assistant', 'نصيحة المساعد'], ['water', 'الماء'], ['mood', 'المزاج والطاقة'], ['money', 'مصروف اليوم'], ['quran', 'الورد والحفظ'], ['upcoming', 'الفواتير وأعياد الميلاد'], ['goals', 'تقدّم الأهداف']];
function assistantTip(D) {
  const d = D.d; const over = D.tasks.filter(t => t.due && t.due < d).length; const top = D.tasks.filter(t => t.due && t.due <= d).sort((a, b) => (b.priority || 0) - (a.priority || 0))[0];
  if (over) return 'لديك ' + over + ' مهمة متأخرة. ابدأ بـ«' + (top ? top.title : '') + '» ثم افتح خطة اليوم لترتيب الباقي.';
  if (top) return 'أهم مهمة اليوم: «' + top.title + '». جرّب جلسة تركيز ٢٥ دقيقة عليها.';
  const nh = D.habits.filter(hb => !(hb.data && hb.data.kind === 'quit') && !habitStats(hb, D.hlogs).todayDone).length;
  if (nh) return 'باقي ' + nh + ' عادة لم تُسجَّل اليوم.';
  return 'يومك مرتب. افتح «مساعدي» لتوليد جدول واقعي من بياناتك.';
}

/* ===== TASKS ===== */
function taskRow(t, after, subs) {
  const n = subs ? subs.filter(s => s.parent_id === t.id) : [];
  const over = t.due && t.due < today() && t.status !== 'done';
  return h('div', { class: 'li' + (t.status === 'done' ? ' done' : '') },
    h('button', { class: 'ck' + (t.status === 'done' ? ' on' : ''), 'aria-label': 'إنجاز', onclick: async e => { e.stopPropagation(); await completeTask(t); after && after(); } }, t.status === 'done' ? '✓' : ''),
    h('div', { class: 'body', onclick: () => taskDetail(t, after) }, h('div', { class: 't' }, t.title),
      h('div', { class: 'm' }, t.due ? h('span', { class: 'pill' + (over ? ' r' : '') }, '📅 ' + relDay(t.due)) : null, t.priority ? h('span', { class: 'pill' + (t.priority === 3 ? ' r' : t.priority === 2 ? ' y' : '') }, PRI_L[t.priority]) : null, t.repeat ? h('span', { class: 'pill' }, '🔁') : null, t.remind_at ? h('span', { class: 'pill' }, '🔔') : null, n.length ? h('span', { class: 'pill' }, '☑️ ' + n.filter(s => s.status === 'done').length + '/' + n.length) : null, t.data && t.data.projectName ? h('span', { class: 'pill' }, '📁 ' + t.data.projectName) : null)),
    h('span', { class: 'pr pr' + (t.priority || 0) }));
}
let PROJECTS = [], GOALS = [];
async function loadPG() { [PROJECTS, GOALS] = await Promise.all([Items.list({ type: 'project' }), Items.list({ type: 'goal' })]); }
function taskFields() { return [
  { k: 'title', l: 'المهمة', req: true, ph: 'ماذا تريد أن تنجز؟' },
  { k: 'due', l: 'تاريخ الاستحقاق', t: 'date', def: today },
  { k: 'time', l: 'الوقت (اختياري)', t: 'time' },
  { k: 'priority', l: 'الأولوية', t: 'select', o: PRI, def: 0 },
  { k: 'project', l: 'المشروع', t: 'select', o: () => [['', '— بدون —'], ...PROJECTS.map(p => [p.id, p.title])] },
  { k: 'goal', l: 'مرتبطة بهدف', t: 'select', o: () => [['', '— بدون —'], ...GOALS.map(p => [p.id, p.title])] },
  { k: 'est', l: 'المدة المتوقعة (دقيقة)', t: 'number', def: 30 },
  { k: 'rem', l: 'تذكير', t: 'select', o: REMIND_OPTS, def: 'none' },
  { k: 'repeat', l: 'التكرار', t: 'select', o: REPEAT_OPTS },
  { k: 'body', l: 'ملاحظات', t: 'textarea' },
  { k: 'tags', l: 'الوسوم', t: 'tags' }]; }
async function editTask(row, after, preset = {}) {
  await loadPG();
  const fm = form(taskFields(), row || { data: preset.data || {}, due: preset.due });
  const s = sheet(row ? 'تعديل المهمة' : 'مهمة جديدة', fm.el, [h('button', { class: 'btn p', onclick: async () => {
    if (!fm.validate()) return; const v = fm.values(); v.priority = Number(v.priority) || 0;
    const o = toItem(v, row ? { data: row.data || {} } : { type: 'task', section: 'tasks', status: 'open', ...preset });
    o.data.projectName = (PROJECTS.find(p => p.id === v.project) || {}).title || null;
    o.remind_at = v.due ? remindAt(v.due + (v.time ? 'T' + v.time : 'T09:00'), v.rem) : null; o.repeat = v.repeat || null;
    if (o.remind_at && !LS.get('push')) toast('فعّل الإشعارات من الإعدادات ليصلك التذكير', 4000);
    row ? await Items.upd(row.id, o) : await Items.add(o); s.close(); toast('تم الحفظ ✅'); after && after();
  } }, row ? 'حفظ' : 'إضافة'), row ? h('button', { class: 'btn d', onclick: async () => { if (await confirmBox('حذف المهمة ومهامها الفرعية؟')) { await Items.del(row.id); s.close(); after && after(); } } }, 'حذف') : null]);
}
async function taskDetail(t, after) {
  const subsBox = h('div'); const inp = h('input', { class: 'in', placeholder: 'أضف مهمة فرعية…' });
  const load = async () => { const subs = await Items.list({ parent_id: t.id }); subsBox.replaceChildren(...subs.map(sb => h('div', { class: 'li' + (sb.status === 'done' ? ' done' : '') }, h('button', { class: 'ck' + (sb.status === 'done' ? ' on' : ''), onclick: async () => { await Items.upd(sb.id, sb.status === 'done' ? { status: 'open', done_at: null } : { status: 'done', done_at: Date.now() }); load(); } }, sb.status === 'done' ? '✓' : ''), h('div', { class: 'body t' }, sb.title), h('button', { class: 'btn s', 'aria-label': 'حذف', onclick: async () => { await Items.del(sb.id); load(); } }, '✕')))); };
  const addSub = async () => { if (!inp.value.trim()) return; await Items.add({ type: 'subtask', section: 'tasks', parent_id: t.id, title: inp.value.trim(), status: 'open' }); inp.value = ''; load(); };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') addSub(); });
  const s = sheet(t.title, h('div', null,
    h('div', { class: 'row wrap', style: { marginBottom: '10px' } }, t.due ? h('span', { class: 'pill' }, '📅 ' + fmtDate(t.due) + ' (' + relDay(t.due) + ')') : null, t.priority ? h('span', { class: 'pill' }, 'أولوية ' + PRI_L[t.priority]) : null, t.data && t.data.projectName ? h('span', { class: 'pill' }, '📁 ' + t.data.projectName) : null),
    t.body ? h('p', { style: { whiteSpace: 'pre-wrap' } }, t.body) : null,
    h('h3', { style: { fontSize: '15px' } }, 'المهام الفرعية'), subsBox, h('div', { class: 'row' }, inp, h('button', { class: 'btn s p', onclick: addSub }, 'إضافة'))),
    [h('button', { class: 'btn p', onclick: () => { s.close(); startPomo(t); } }, '⏱️ جلسة تركيز'), h('button', { class: 'btn', onclick: () => { s.close(); editTask(t, after); } }, 'تعديل'), linkButton(t)]);
  load();
}
VIEWS.tasks = async (box, arg) => {
  let tab = arg[0] || 'today';
  box.append(setTop('المهام والمشاريع', h('button', { class: 'ib', 'aria-label': 'جلسة تركيز', onclick: () => startPomo(null) }, '⏱️')));
  const ch = chips([['today', 'اليوم'], ['upcoming', 'القادمة'], ['all', 'الكل'], ['projects', 'المشاريع'], ['focus', 'جلسات التركيز'], ['done', 'المنجزة']], tab, v => { location.hash = '#/tasks/' + v; });
  const body = h('div'); box.append(ch, body);
  const all = await Items.list({ type: 'task' }); const subs = await Items.list({ type: 'subtask' }); const d = today();
  const after = () => route();
  if (tab === 'projects') {
    const projs = await Items.list({ type: 'project' });
    body.append(h('button', { class: 'btn p', style: { marginBottom: '12px' }, onclick: () => editItem({ title: 'مشروع جديد', fields: [{ k: 'title', l: 'اسم المشروع', req: true }, { k: 'due', l: 'الموعد النهائي', t: 'date' }, { k: 'body', l: 'الوصف', t: 'textarea' }], base: { type: 'project', section: 'tasks', status: 'open' }, onSave: after }) }, '+ مشروع'));
    if (!projs.length) body.append(empty('📁', 'لا مشاريع بعد', 'المشروع يجمع عدة مهام؛ اربط المهام به عند إضافتها'));
    for (const p of projs) { const ts = all.filter(t => t.data && t.data.project === p.id); const pc = ts.length ? Math.round(100 * ts.filter(t => t.status === 'done').length / ts.length) : 0;
      body.append(h('div', { class: 'card', style: { marginBottom: '10px' } }, h('h3', null, '📁 ' + p.title, h('button', { class: 'more btn s', onclick: () => editItem({ title: 'تعديل المشروع', fields: [{ k: 'title', l: 'اسم المشروع', req: true }, { k: 'due', l: 'الموعد النهائي', t: 'date' }, { k: 'body', l: 'الوصف', t: 'textarea' }], row: p, onSave: after }) }, 'تعديل')), h('div', { class: 'row sm mut' }, ts.filter(t => t.status === 'done').length + ' من ' + ts.length + ' مهمة', h('span', { class: 'sp' }), p.due ? '📅 ' + fmtDate(p.due) : ''), bar(pc), h('div', { style: { marginTop: '10px' } }, ...ts.filter(t => t.status !== 'done').map(t => taskRow(t, after, subs))), h('button', { class: 'btn s', onclick: () => editTask(null, after, { data: { project: p.id } }) }, '+ مهمة في المشروع'))); }
    return;
  }
  if (tab === 'focus') return focusLog(body);
  let list;
  if (tab === 'today') list = all.filter(t => t.status !== 'done' && (!t.due || t.due <= d));
  else if (tab === 'upcoming') list = all.filter(t => t.status !== 'done' && t.due && t.due > d).sort((a, b) => a.due.localeCompare(b.due));
  else if (tab === 'done') list = all.filter(t => t.status === 'done').sort((a, b) => (b.done_at || 0) - (a.done_at || 0));
  else list = all.filter(t => t.status !== 'done');
  if (tab === 'today' || tab === 'all') list.sort((a, b) => (b.priority || 0) - (a.priority || 0) || (a.due || '9').localeCompare(b.due || '9'));
  const q = h('input', { class: 'in', placeholder: 'ابحث في المهام…', 'aria-label': 'بحث' });
  const lb = h('div');
  const draw = () => { const f = q.value.trim(); const L = f ? list.filter(t => (t.title + ' ' + (t.body || '')).includes(f)) : list; lb.replaceChildren(...(L.length ? L.map(t => taskRow(t, after, subs)) : [empty(tab === 'done' ? '🏁' : '🎉', tab === 'done' ? 'لا مهام منجزة بعد' : 'لا مهام هنا', tab === 'today' ? 'أضف مهمة لليوم، أو انتقل إلى «القادمة»' : 'اضغط «+ مهمة» للبدء')])); };
  q.addEventListener('input', draw);
  body.append(h('div', { class: 'row', style: { marginBottom: '12px' } }, h('div', { class: 'srch sp', style: { margin: 0 } }, q), h('button', { class: 'btn p', onclick: () => editTask(null, after) }, '+ مهمة')), lb); draw();
};

/* ===== Pomodoro ===== */
function pomoState() { return LS.get('pomo', null); }
function startPomo(task) {
  const fm = Number(S.settings.focusMin) || 25;
  const s = sheet('⏱️ جلسة تركيز', h('div', null, h('p', { class: 'mut sm' }, task ? 'على المهمة: ' + task.title : 'جلسة تركيز عامة'), form([{ k: 'min', l: 'المدة (دقائق)', t: 'number', def: fm }]).el), [h('button', { class: 'btn p', onclick: () => { const min = Number($('input', s.el).value) || fm; LS.set('pomo', { end: Date.now() + min * 60000, min, task: task ? { id: task.id, title: task.title } : null, start: Date.now() }); s.close(); drawPomo(); } }, 'ابدأ')]);
}
let pomoTimer;
function drawPomo() {
  let el = $('#pomo'); const st = pomoState();
  if (!st) { if (el) el.remove(); clearInterval(pomoTimer); return; }
  if (!el) { el = h('div', { id: 'pomo', class: 'pomo-bar', role: 'timer' }); document.body.append(el); }
  const tickF = async () => {
    const left = st.end - Date.now();
    if (left <= 0) { clearInterval(pomoTimer); LS.del('pomo'); el.remove(); try { await Met.add({ date: today(), metric: 'focus', value: st.min, ref: st.task ? st.task.id : null, note: st.task ? st.task.title : 'جلسة تركيز' }); } catch (e) {}
      try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch (e) {}
      if (Notification && Notification.permission === 'granted' && navigator.serviceWorker) navigator.serviceWorker.ready.then(r => r.showNotification('انتهت جلسة التركيز ✅', { body: 'خذ استراحة قصيرة (' + (S.settings.breakMin || 5) + ' دقائق)', icon: './icons/icon-192.png' })).catch(() => {});
      sheet('أحسنت! 🎉', h('p', null, 'أنهيت ' + num(st.min) + ' دقيقة تركيز' + (st.task ? ' على «' + st.task.title + '»' : '') + '. سُجّلت الجلسة. خذ استراحة ' + num(S.settings.breakMin || 5) + ' دقائق.')); return; }
    const m = Math.floor(left / 60000), sec = Math.floor(left % 60000 / 1000);
    el.replaceChildren(h('b', { class: 'kbd', style: { fontSize: '20px' } }, pad(m) + ':' + pad(sec)), h('span', { class: 'sp' }, st.task ? st.task.title : 'تركيز'), h('button', { class: 'btn s', onclick: async e => { e.stopPropagation(); const done = Math.round((Date.now() - st.start) / 60000); LS.del('pomo'); drawPomo(); if (done >= 1) { await Met.add({ date: today(), metric: 'focus', value: done, ref: st.task ? st.task.id : null, note: (st.task ? st.task.title : 'جلسة تركيز') + ' (أوقفت مبكراً)' }); toast('سُجّلت ' + done + ' دقيقة'); } } }, 'إيقاف'));
  };
  clearInterval(pomoTimer); tickF(); pomoTimer = setInterval(tickF, 1000);
}
async function focusLog(body) {
  const rows = await Met.list({ metric: 'focus', from: addD(today(), -30) }); const d = today();
  const tot = rows.filter(r => r.date === d).reduce((a, r) => a + Number(r.value), 0); const wk = rows.filter(r => r.date >= addD(d, -6)).reduce((a, r) => a + Number(r.value), 0);
  body.append(h('div', { class: 'kpis', style: { marginBottom: '12px' } }, h('div', { class: 'kpi' }, h('div', { class: 'v' }, num(tot)), h('div', { class: 'l' }, 'دقيقة اليوم')), h('div', { class: 'kpi' }, h('div', { class: 'v' }, num(wk)), h('div', { class: 'l' }, 'دقيقة هذا الأسبوع')), h('div', { class: 'kpi' }, h('div', { class: 'v' }, num(rows.length)), h('div', { class: 'l' }, 'جلسة (٣٠ يوماً)'))), h('button', { class: 'btn p', style: { marginBottom: '12px' }, onclick: () => startPomo(null) }, '⏱️ ابدأ جلسة'));
  if (!rows.length) body.append(empty('⏱️', 'لا جلسات بعد', 'ابدأ جلسة تركيز من أي مهمة'));
  for (const r of rows) body.append(h('div', { class: 'li' }, h('span', null, '⏱️'), h('div', { class: 'body' }, h('div', { class: 't' }, r.note || 'جلسة'), h('div', { class: 'm' }, fmtDate(r.date) + ' · ' + num(r.value) + ' دقيقة')), h('button', { class: 'btn s', 'aria-label': 'حذف', onclick: async () => { await Met.del(r.id); route(); } }, '✕')));
}

/* ===== CALENDAR ===== */
const EV_CATS = [['general', 'عام'], ['work', 'عمل'], ['family', 'عائلة'], ['health', 'صحة'], ['study', 'دراسة'], ['occasion', 'مناسبة'], ['birthday', 'عيد ميلاد']];
function editEvent(row, date, after) {
  const st = row ? row.start_at || '' : '';
  const fm = form([
    { k: 'title', l: 'العنوان', req: true },
    { k: 'date', l: 'التاريخ', t: 'date', def: (st || date || today()).slice(0, 10) },
    { k: 'time', l: 'وقت البداية', t: 'time', def: st.length > 10 ? st.slice(11, 16) : '' },
    { k: 'endTime', l: 'وقت النهاية', t: 'time', def: row && row.end_at ? row.end_at.slice(11, 16) : '' },
    { k: 'cat', l: 'التصنيف', t: 'select', o: EV_CATS },
    { k: 'place', l: 'المكان' },
    { k: 'repeat', l: 'التكرار', t: 'select', o: REPEAT_OPTS },
    { k: 'rem', l: 'تذكير بإشعار', t: 'select', o: REMIND_OPTS, def: 'none' },
    { k: 'body', l: 'ملاحظات', t: 'textarea' }], row);
  const base = row ? row : null;
  const s = sheet(row ? 'تعديل الموعد' : 'موعد جديد', h('div', null, fm.el, h('div', { class: 'hint' }, 'التذكير يصل كإشعار على جوالك حتى لو كان التطبيق مغلقاً (بعد تفعيل الإشعارات من الإعدادات). عيد الميلاد: اختر التصنيف «عيد ميلاد» والتكرار «سنوياً».')), [
    h('button', { class: 'btn p', onclick: async () => {
      if (!fm.validate()) return; const v = fm.values();
      const start = v.date + (v.time ? 'T' + v.time : ''); const o = { type: 'event', section: 'calendar', title: v.title, body: v.body, start_at: start, end_at: v.endTime ? v.date + 'T' + v.endTime : null, repeat: v.repeat || null, data: Object.assign({}, row && row.data, { cat: v.cat, place: v.place, rem: v.rem, allDay: !v.time }) };
      o.remind_at = remindAt(v.time ? start : v.date + 'T09:00', v.rem);
      if (o.remind_at && o.repeat) { let r = o.remind_at; let g = 0; while (r < Date.now() && g++ < 1000) { const dd = new Date(r); if (o.repeat === 'daily') dd.setDate(dd.getDate() + 1); else if (o.repeat === 'weekly') dd.setDate(dd.getDate() + 7); else if (o.repeat === 'monthly') dd.setMonth(dd.getMonth() + 1); else dd.setFullYear(dd.getFullYear() + 1); r = dd.getTime(); } o.remind_at = r; }
      if (o.remind_at && !LS.get('push')) toast('فعّل الإشعارات من الإعدادات ليصلك التذكير', 4000);
      row ? await Items.upd(row.id, o) : await Items.add(o); s.close(); toast('تم الحفظ ✅'); after && after();
    } }, row ? 'حفظ' : 'إضافة'),
    row ? h('button', { class: 'btn d', onclick: async () => { if (await confirmBox('حذف الموعد' + (row.repeat ? ' (كل التكرارات)' : '') + '؟')) { await Items.del(row.id); s.close(); after && after(); } } }, 'حذف') : null, row ? linkButton(row) : null]);
}
VIEWS.calendar = async (box, arg) => {
  let mode = LS.get('calMode', 'month'); let cur = arg[0] && /^\d{4}-\d{2}-\d{2}$/.test(arg[0]) ? arg[0] : LS.get('calDate', today());
  box.append(setTop('التقويم والتذكيرات', h('button', { class: 'ib', 'aria-label': 'موعد جديد', onclick: () => editEvent(null, cur, () => draw()) }, '+')));
  const head = h('div', { class: 'row', style: { marginBottom: '10px' } }); const body = h('div');
  box.append(seg([['month', 'شهر'], ['week', 'أسبوع'], ['day', 'يوم']], mode, v => { mode = v; LS.set('calMode', v); draw(); }), h('div', { style: { height: '10px' } }), head, body);
  const [events, tasks, bills] = await Promise.all([Items.list({ type: 'event' }), Items.list({ type: 'task', not_status: 'done' }), Items.list({ type: 'bill' })]);
  const ws = Number(S.settings.weekStart ?? 0); const hijriFirst = S.settings.calPrimary === 'hijri';
  const DSHORT = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
  const DN = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const dayItems = (from, to) => { const ev = occurrences(events, from, to); const tk = tasks.filter(t => t.due && t.due >= from && t.due <= to).map(t => ({ ...t, date: t.due })); const bl = bills.filter(b => b.due && b.due >= from && b.due <= to).map(b => ({ ...b, date: b.due })); return { ev, tk, bl }; };
  const move = n => { const d = parseD(cur); if (mode === 'month') { d.setDate(1); d.setMonth(d.getMonth() + n); } else d.setDate(d.getDate() + (mode === 'week' ? 7 : 1) * n); cur = ymd(d); LS.set('calDate', cur); draw(); };
  function dayList(date) {
    const { ev, tk, bl } = dayItems(date, date); const w = h('div');
    for (const e of ev) w.append(h('div', { class: 'li', onclick: () => editEvent(events.find(x => x.id === e.id), date, draw) }, h('span', null, e.data && e.data.cat === 'birthday' ? '🎂' : '📅'), h('div', { class: 'body' }, h('div', { class: 't' }, e.title), h('div', { class: 'm' }, e.data && e.data.allDay ? 'طوال اليوم' : fmtTime(e.start_at) + (e.end_at ? ' – ' + fmtTime(e.end_at) : ''), e.remind_at ? '🔔' : '', e.repeat ? '🔁' : '', e.data && e.data.place ? '📍 ' + e.data.place : ''))));
    for (const t of tk) w.append(taskRow(t, draw));
    for (const b of bl) w.append(h('a', { class: 'li', href: '#/money/bills', style: { textDecoration: 'none' } }, h('span', null, '🧾'), h('div', { class: 'body' }, h('div', { class: 't' }, b.title), h('div', { class: 'm' }, 'استحقاق ' + money(b.data && b.data.amount)))));
    if (!w.children.length) w.append(empty('🗓️', 'يوم فارغ', 'اضغط + لإضافة موعد'));
    return w;
  }
  function draw() {
    const d = parseD(cur);
    if (mode === 'month') {
      const first = new Date(d.getFullYear(), d.getMonth(), 1); const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
      const gT = GMONTH.format(first), hT = HMONTH.format(first) === HMONTH.format(last) ? HMONTH.format(first) : new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', { month: 'long' }).format(first) + ' – ' + HMONTH.format(last);
      head.replaceChildren(h('button', { class: 'ib', 'aria-label': 'السابق', onclick: () => move(-1) }, '›'), h('div', { class: 'sp c' }, h('div', { class: 'b' }, hijriFirst ? hT : gT), h('div', { class: 'xs mut' }, hijriFirst ? gT : hT)), h('button', { class: 'ib', 'aria-label': 'التالي', onclick: () => move(1) }, '‹'), h('button', { class: 'btn s', onclick: () => { cur = today(); LS.set('calDate', cur); draw(); } }, 'اليوم'));
      const grid = h('div', { class: 'cal' }); for (let i = 0; i < 7; i++) grid.append(h('div', { class: 'hd' }, DSHORT[(ws + i) % 7]));
      const start = new Date(first); start.setDate(1 - ((first.getDay() - ws + 7) % 7));
      const from = ymd(start); const endD = new Date(start); endD.setDate(endD.getDate() + 41); const items = dayItems(from, ymd(endD));
      for (let i = 0; i < 42; i++) { const x = new Date(start); x.setDate(start.getDate() + i); const k = ymd(x);
        const ev = items.ev.filter(e => e.date === k).length, tk = items.tk.filter(e => e.date === k).length, bl = items.bl.filter(e => e.date === k).length;
        grid.append(h('button', { class: 'dy' + (x.getMonth() !== d.getMonth() ? ' o' : '') + (k === today() ? ' t' : ''), 'aria-label': GDAY.format(x), onclick: () => { cur = k; mode = 'day'; LS.set('calMode', 'day'); LS.set('calDate', k); box.querySelector('.seg').children[2].click(); } }, h('span', { class: 'b' }, hijriFirst ? HD.format(x) : x.getDate()), h('span', { class: 'h' }, hijriFirst ? x.getDate() : HD.format(x)), h('span', { class: 'ds' }, ...Array(Math.min(ev, 3)).fill(0).map(() => h('i')), ...Array(Math.min(tk, 2)).fill(0).map(() => h('i', { class: 'tk' })), ...Array(Math.min(bl, 2)).fill(0).map(() => h('i', { class: 'bl' }))))); }
      body.replaceChildren(h('div', { class: 'card' }, grid, h('div', { class: 'row xs mut', style: { marginTop: '8px', gap: '14px' } }, h('span', null, '🟣 مواعيد'), h('span', null, '🟢 مهام'), h('span', null, '🟡 فواتير'))));
    } else if (mode === 'week') {
      const st = new Date(d); st.setDate(d.getDate() - ((d.getDay() - ws + 7) % 7)); const en = new Date(st); en.setDate(st.getDate() + 6);
      head.replaceChildren(h('button', { class: 'ib', 'aria-label': 'السابق', onclick: () => move(-1) }, '›'), h('div', { class: 'sp c b' }, GSHORT.format(st) + ' – ' + GSHORT.format(en)), h('button', { class: 'ib', 'aria-label': 'التالي', onclick: () => move(1) }, '‹'), h('button', { class: 'btn s', onclick: () => { cur = today(); draw(); } }, 'اليوم'));
      const w = h('div');
      for (let i = 0; i < 7; i++) { const x = new Date(st); x.setDate(st.getDate() + i); const k = ymd(x); w.append(h('div', { class: 'card', style: { marginBottom: '10px', borderColor: k === today() ? 'var(--acc)' : '' } }, h('h3', null, DN[x.getDay()] + ' ' + GSHORT.format(x), h('span', { class: 'more' }, HD.format(x) + ' ' + new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', { month: 'short' }).format(x))), dayList(k))); }
      body.replaceChildren(w);
    } else {
      head.replaceChildren(h('button', { class: 'ib', 'aria-label': 'السابق', onclick: () => move(-1) }, '›'), h('div', { class: 'sp c' }, h('div', { class: 'b' }, GDAY.format(d)), h('div', { class: 'xs mut' }, hijri(d))), h('button', { class: 'ib', 'aria-label': 'التالي', onclick: () => move(1) }, '‹'));
      body.replaceChildren(h('div', { class: 'card' }, dayList(cur), h('button', { class: 'btn p w', style: { marginTop: '8px' }, onclick: () => editEvent(null, cur, draw) }, '+ موعد في هذا اليوم')));
    }
  }
  const redraw = async () => { const [e2, t2, b2] = await Promise.all([Items.list({ type: 'event' }), Items.list({ type: 'task', not_status: 'done' }), Items.list({ type: 'bill' })]); events.splice(0, events.length, ...e2); tasks.splice(0, tasks.length, ...t2); bills.splice(0, bills.length, ...b2); drawInner(); };
  const drawInner = draw; draw = redraw; // eslint-disable-line
  drawInner();
  if (!LS.get('push')) box.append(h('div', { class: 'hint', style: { marginTop: '12px' } }, '🔔 لتصلك التذكيرات والجوال مقفل: ', h('a', { href: '#/settings/notify' }, 'فعّل الإشعارات')));
};

/* ===== GOALS ===== */
const GOAL_PERIODS = [['year', 'سنوي'], ['month', 'شهري'], ['week', 'أسبوعي']];
function editGoal(row, after) {
  return editItem({ title: row ? 'تعديل الهدف' : 'هدف جديد', row, base: { type: 'goal', section: 'goals', status: 'active' }, onSave: after, fields: [
    { k: 'title', l: 'الهدف', req: true, ph: 'مثال: أحفظ جزء عمّ' }, { k: 'period', l: 'المدة', t: 'select', o: GOAL_PERIODS, def: 'month' },
    { k: 'due', l: 'الموعد النهائي', t: 'date' }, { k: 'area', l: 'المجال', t: 'select', o: [['', '— عام —'], ['quran', 'القرآن'], ['health', 'الصحة'], ['money', 'المال'], ['study', 'الدراسة'], ['work', 'العمل'], ['self', 'تطوير الذات'], ['family', 'العائلة']] },
    { k: 'progress', l: 'نسبة التقدم اليدوية % (تُستخدم إذا لم يكن للهدف مهام)', t: 'number', min: 0, max: 100, def: 0 },
    { k: 'body', l: 'لماذا هذا الهدف؟', t: 'textarea' }] });
}
VIEWS.goals = async (box, arg) => {
  let per = arg[0] || 'all';
  box.append(setTop('الأهداف', h('button', { class: 'ib', 'aria-label': 'هدف جديد', onclick: () => editGoal(null, refresh) }, '+')));
  box.append(chips([['all', 'الكل'], ...GOAL_PERIODS, ['done', 'المحققة']], per, v => location.hash = '#/goals/' + v));
  const [goals, tasks] = await Promise.all([Items.list({ type: 'goal' }), Items.list({ type: 'task' })]);
  let list = goals.filter(g => per === 'done' ? g.status === 'done' : g.status !== 'done' && (per === 'all' || (g.data && g.data.period) === per));
  if (!list.length) box.append(empty('🎯', per === 'done' ? 'لم تحقق أهدافاً بعد' : 'لا أهداف هنا', 'أضف هدفاً ثم قسّمه إلى مهام صغيرة من «مساعدي» أو يدوياً'));
  const grid = h('div', { class: 'grid g2' }); box.append(grid);
  for (const g of list) {
    const ts = tasks.filter(t => t.data && t.data.goal === g.id); const p = goalProgress(g, tasks);
    grid.append(h('div', { class: 'card' }, h('div', { class: 'row' }, ring(p, 84), h('div', { class: 'sp' }, h('div', { class: 'b' }, g.title), h('div', { class: 'm sm mut' }, (GOAL_PERIODS.find(x => x[0] === (g.data && g.data.period)) || [0, ''])[1], g.due ? ' · 📅 ' + fmtDate(g.due) + ' (' + relDay(g.due) + ')' : ''), h('div', { class: 'xs mut' }, ts.length ? ts.filter(t => t.status === 'done').length + ' من ' + ts.length + ' خطوات' : 'تقدم يدوي'))),
      ts.length ? h('div', { style: { marginTop: '10px' } }, ...ts.slice(0, 5).map(t => taskRow(t, refresh))) : null,
      h('div', { class: 'row wrap', style: { marginTop: '10px' } }, h('button', { class: 'btn s', onclick: () => editTask(null, refresh, { data: { goal: g.id } }) }, '+ خطوة'), h('a', { class: 'btn s', href: '#/assistant/split/' + g.id }, '✨ قسّمه بخطوات'), h('button', { class: 'btn s', onclick: () => editGoal(g, refresh) }, 'تعديل'), g.status !== 'done' ? h('button', { class: 'btn s', onclick: async () => { await Items.upd(g.id, { status: 'done', done_at: Date.now() }); toast('مبروك! 🎉'); refresh(); } }, '🏆 تحقق') : h('button', { class: 'btn s', onclick: async () => { await Items.upd(g.id, { status: 'active', done_at: null }); refresh(); } }, 'إعادة فتح'))));
  }
};
