/* views: reports, assistant, settings, search, custom, more */
'use strict';
/* ===== REPORTS ===== */
async function periodData(from, to) {
  const fromMs = parseD(from).getTime(), toMs = parseD(to).getTime() + 864e5 - 1;
  const [tasksDone, tasksAll, habits, hlogs, txs, mets, hifzAll, books, jr] = await Promise.all([
    Items.list({ type: 'task', range: 'done_at', from: String(fromMs), to: String(toMs) }), Items.list({ type: 'task', range: 'due', from, to }), Items.list({ type: 'habit' }), HLog.list({ from, to }), Tx.list({ from, to }), Met.list({ from, to }), Hifz.list(), Items.list({ type: 'book' }), Jr.list({ kind: 'day', from, to })]);
  const days = daysBetween(from, to) + 1; const act = habits.filter(x => x.status !== 'archived' && !(x.data && x.data.kind === 'quit'));
  const doneLogs = hlogs.filter(l => l.kind === 'done' && act.some(a => a.id === l.habit_id)).length;
  const sum = m => mets.filter(x => x.metric === m).reduce((a, x) => a + Number(x.value || 0), 0);
  const avg = m => { const r = mets.filter(x => x.metric === m); return r.length ? r.reduce((a, x) => a + Number(x.value || 0), 0) / r.length : 0; };
  const out = txs.filter(t => t.kind === 'out'); const byCat = {}; out.forEach(t => byCat[t.category || 'أخرى'] = (byCat[t.category || 'أخرى'] || 0) + t.amount);
  const newAyat = hifzAll.filter(x => x.created >= fromMs && x.created <= toMs).reduce((a, x) => a + (x.to_ayah - x.from_ayah + 1), 0);
  return { from, to, days, tasksDone: tasksDone.filter(t => t.status === 'done' || t.done_at).length, tasksDue: tasksAll.length, habitRate: act.length ? Math.round(100 * doneLogs / (act.length * days)) : null, relapses: hlogs.filter(l => l.kind === 'relapse').length,
    spend: out.reduce((a, t) => a + t.amount, 0), income: txs.filter(t => t.kind === 'in').reduce((a, t) => a + t.amount, 0), byCat, reviews: mets.filter(x => x.metric === 'hifz_review').length, reviewAyat: sum('hifz_review'), newAyat, wird: sum('wird'), reading: sum('reading'), booksDone: books.filter(b => b.data && b.data.finished && b.data.finished >= from && b.data.finished <= to).length, focus: sum('focus'), sleep: avg('sleep'), mood: avg('mood'), water: avg('water'), exercise: sum('exercise') + sum('walk'), journal: jr.length };
}
function periodRange(kind, offset) {
  const d = new Date(); if (kind === 'week') { const ws = Number(S.settings.weekStart ?? 0); const st = new Date(d); st.setDate(d.getDate() - ((d.getDay() - ws + 7) % 7) + 7 * offset); const en = new Date(st); en.setDate(st.getDate() + 6); return [ymd(st), ymd(en)]; }
  const st = new Date(d.getFullYear(), d.getMonth() + offset, 1); const en = new Date(d.getFullYear(), d.getMonth() + offset + 1, 0); return [ymd(st), ymd(en)];
}
VIEWS.reports = async (box, arg) => {
  const kind = arg[0] === 'month' ? 'month' : arg[0] === 'data' ? 'data' : 'week';
  box.append(setTop('التقارير والبيانات'));
  box.append(chips([['week', 'أسبوعي'], ['month', 'شهري'], ['data', 'تصدير / استيراد / حذف']], kind, v => location.hash = '#/reports/' + v));
  if (kind === 'data') return dataTools(box);
  const off = Number(arg[1] || 0); const [f, t] = periodRange(kind, off); const [pf, pt] = periodRange(kind, off - 1);
  box.append(h('div', { class: 'row', style: { marginBottom: '12px' } }, h('a', { class: 'ib', href: '#/reports/' + kind + '/' + (off - 1), 'aria-label': 'السابق' }, '›'), h('div', { class: 'sp c b' }, fmtDate(f) + ' – ' + fmtDate(t)), off < 0 ? h('a', { class: 'ib', href: '#/reports/' + kind + '/' + (off + 1), 'aria-label': 'التالي' }, '‹') : h('span', { style: { width: '44px' } })));
  const [A, B] = await Promise.all([periodData(f, t), periodData(pf, pt)]);
  const cmp = (a, b, goodUp = true) => { if (!b && !a) return h('span', { class: 'xs mut' }, '—'); if (!b) return h('span', { class: 'xs mut' }, 'جديد'); const p = Math.round(100 * (a - b) / b); const good = goodUp ? p >= 0 : p <= 0; return h('span', { class: 'xs', style: { color: p === 0 ? 'var(--mut)' : good ? 'var(--ok)' : 'var(--bad)' } }, (p > 0 ? '↑ ' : p < 0 ? '↓ ' : '') + Math.abs(p) + '%'); };
  const K = (l, a, b, fmt = num, up = true) => h('div', { class: 'kpi' }, h('div', { class: 'v' }, fmt(a)), h('div', { class: 'l' }, l), h('div', { class: 'row xs mut' }, 'السابق: ' + fmt(b), h('span', { class: 'sp' }), cmp(a, b, up)));
  const r1 = x => Math.round(x * 10) / 10;
  box.append(h('div', { class: 'card stack' }, h('h3', null, '✅ الإنجاز'), h('div', { class: 'kpis' }, K('مهام منجزة', A.tasksDone, B.tasksDone), K('دقائق تركيز', A.focus, B.focus), K('نسبة الالتزام بالعادات', A.habitRate || 0, B.habitRate || 0, x => x + '%'), K('انتكاسات', A.relapses, B.relapses, num, false))));
  box.append(h('div', { class: 'card stack', style: { marginTop: '12px' } }, h('h3', null, '💰 المال'), h('div', { class: 'kpis' }, K('المصروف', A.spend, B.spend, money, false), K('الدخل', A.income, B.income, money), K('الصافي', A.income - A.spend, B.income - B.spend, money)), Object.keys(A.byCat).length ? h('div', null, ...Object.entries(A.byCat).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => h('div', { style: { marginBottom: '6px' } }, h('div', { class: 'row sm' }, h('span', { class: 'sp' }, k), money(v), h('span', { class: 'xs mut' }, ' (سابقاً ' + money(B.byCat[k] || 0) + ')')), bar(100 * v / A.spend)))) : null));
  box.append(h('div', { class: 'card stack', style: { marginTop: '12px' } }, h('h3', null, '📖 القرآن والقراءة'), h('div', { class: 'kpis' }, K('آيات حفظ جديدة', A.newAyat, B.newAyat), K('مراجعات', A.reviews, B.reviews), K('صفحات الورد', A.wird, B.wird), K('صفحات قراءة', A.reading, B.reading), K('كتب منتهية', A.booksDone, B.booksDone))));
  box.append(h('div', { class: 'card stack', style: { marginTop: '12px' } }, h('h3', null, '💚 الصحة واليوميات'), h('div', { class: 'kpis' }, K('متوسط النوم (ساعة)', r1(A.sleep), r1(B.sleep)), K('متوسط المزاج /٥', r1(A.mood), r1(B.mood)), K('دقائق رياضة ومشي', A.exercise, B.exercise), K('يوميات مكتوبة', A.journal, B.journal))));
};
function csvOf(rows) {
  if (!rows.length) return ''; const cols = [...new Set(rows.flatMap(r => Object.keys(r)))];
  const q = v => { if (v === null || v === undefined) return ''; const s = typeof v === 'object' ? JSON.stringify(v) : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return '\ufeff' + [cols.join(','), ...rows.map(r => cols.map(c => q(r[c])).join(','))].join('\r\n');
}
function download(name, text, type) { const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
const TBL_AR = { items: 'العناصر (مهام، مواعيد، أهداف، كتب…)', transactions: 'العمليات المالية', habit_logs: 'سجل العادات', metrics: 'القياسات اليومية', hifz_progress: 'سجل الحفظ', journal: 'اليوميات', halaqa_logs: 'سجل الحلقة', links: 'الروابط بين العناصر', sections: 'الأقسام المخصصة', settings: 'الإعدادات' };
function dataTools(box) {
  const file = h('input', { type: 'file', accept: 'application/json,.json', class: 'hide' });
  file.addEventListener('change', async () => { const f = file.files[0]; if (!f) return; try { const j = JSON.parse(await f.text()); const r = await api('POST', '/api/import', j); const n = Object.values(r.imported).reduce((a, b) => a + b, 0); toast('تم استيراد ' + n + ' سجل ✅'); } catch (e) { toast('تعذّر الاستيراد: ' + e.message); } file.value = ''; });
  const sel = h('select', { class: 'in' }, ...Object.entries(TBL_AR).filter(([k]) => k !== 'settings').map(([k, v]) => h('option', { value: k }, v)));
  box.append(h('div', { class: 'card stack' }, h('h3', null, '⬇️ تصدير بياناتك'), h('p', { class: 'sm mut' }, 'نسخة كاملة من كل بياناتك. احفظها في ملفاتك أو iCloud.' + (S.user && S.user.has_pin ? ' (لتضمين المذكرات السرّية افتح المساحة السرّية أولاً من اليوميات 🔐)' : '')),
    h('button', { class: 'btn p', onclick: async () => { const j = await api('GET', '/api/export'); download('hayati-backup-' + today() + '.json', JSON.stringify(j, null, 1), 'application/json'); toast('تم التصدير' + (j.includes_secret ? '' : ' (بدون المذكرات السرّية)')); } }, 'تصدير JSON (نسخة احتياطية كاملة)'),
    h('div', { class: 'row' }, sel, h('button', { class: 'btn', onclick: async () => { const j = await api('GET', '/api/export'); download('hayati-' + sel.value + '-' + today() + '.csv', csvOf(j.tables[sel.value] || []), 'text/csv;charset=utf-8'); } }, 'CSV'))),
    h('div', { class: 'card stack', style: { marginTop: '12px' } }, h('h3', null, '⬆️ استيراد نسخة احتياطية'), h('p', { class: 'sm mut' }, 'ارفع ملف JSON صدّرته من حياتي. السجلات بنفس المعرّف تُحدَّث ولا تتكرر.'), h('button', { class: 'btn', onclick: () => file.click() }, 'اختر ملف JSON'), file),
    h('div', { class: 'card stack', style: { marginTop: '12px', borderColor: 'color-mix(in srgb,var(--bad) 40%,transparent)' } }, h('h3', null, '🗑️ احذف كل بياناتي'), h('p', { class: 'sm mut' }, 'يحذف نهائياً كل ما في التطبيق من بياناتك. صدّر نسخة احتياطية أولاً.'), h('button', { class: 'btn d', onclick: wipeSheet }, 'احذف كل بياناتي')));
}
function wipeSheet() {
  const pw = h('input', { class: 'in', type: 'password', autocomplete: 'current-password', dir: 'ltr' }), cf = h('input', { class: 'in', placeholder: 'اكتب: احذف' }), acc = h('input', { type: 'checkbox', style: { width: '22px', height: '22px' } });
  const s = sheet('⚠️ حذف كل البيانات', h('div', null, h('label', { class: 'f' }, h('span', null, 'كلمة المرور'), pw), h('label', { class: 'f' }, h('span', null, 'للتأكيد اكتب «احذف»'), cf), h('label', { class: 'row' }, acc, h('span', { class: 'sm' }, 'احذف الحساب أيضاً (يُفتح التسجيل من جديد)'))), [h('button', { class: 'btn d', onclick: async () => { try { const r = await rawApi('POST', '/api/wipe', { password: pw.value, confirm: cf.value.trim(), account: acc.checked }); s.close(); Object.keys(localStorage).filter(k => k.startsWith('hy.') && k !== 'hy.settings').forEach(k => localStorage.removeItem(k)); toast('تم حذف كل البيانات'); if (r.account_deleted) { sessionStorage.clear(); localStorage.clear(); boot(); } else route(); } catch (e) { toast(e.message); } } }, 'حذف نهائي')]);
}

/* ===== ASSISTANT (rule-based, data only) ===== */
const toMin = s => { const [a, b] = (s || '0:0').split(':').map(Number); return a * 60 + (b || 0); };
const fromMin = m => pad(Math.floor(m / 60) % 24) + ':' + pad(m % 60);
async function dailyPlan(date) {
  const D = await loadToday(); const dayStart = toMin(S.settings.dayStart || '08:00'), dayEnd = toMin(S.settings.dayEnd || '23:00');
  const ev = occurrences(D.events, date, date).filter(e => e.start_at && e.start_at.length > 10).map(e => ({ s: toMin(fmtTime(e.start_at)), e: e.end_at ? toMin(fmtTime(e.end_at)) : toMin(fmtTime(e.start_at)) + 60, t: e.title, k: 'ev' }));
  const allDay = occurrences(D.events, date, date).filter(e => !e.start_at || e.start_at.length <= 10);
  const tasks = D.tasks.filter(t => !t.due || t.due <= addD(date, 2)).map(t => ({ t, score: (t.priority || 0) * 3 + (t.due && t.due < date ? 4 : t.due === date ? 3 : t.due ? 1 : 0) })).sort((a, b) => b.score - a.score);
  const blocks = [];
  const dueRev = D.hifz.filter(x => x.next_review && x.next_review <= date);
  const wT = Number(S.settings.wirdTarget) || 5; const wirdDone = Number((D.mets.find(m => m.metric === 'wird') || {}).value) || 0;
  if (wirdDone < wT) blocks.push({ d: Math.max(15, (wT - wirdDone) * 4), t: '📿 الورد اليومي (' + (wT - wirdDone) + ' صفحات متبقية)', k: 'q' });
  if (dueRev.length) blocks.push({ d: Math.min(60, 10 * dueRev.length), t: '📖 مراجعة الحفظ (' + dueRev.length + ' مقطع مستحق)', k: 'q' });
  for (const { t } of tasks.slice(0, 8)) blocks.push({ d: Math.max(15, Math.min(180, Number(t.data && t.data.est) || 45)), t: '✅ ' + t.title + (t.priority === 3 ? ' (عالية)' : ''), k: 'task' });
  const hbs = D.habits.filter(hb => hb.status !== 'archived' && !(hb.data && hb.data.kind === 'quit') && !habitStats(hb, D.hlogs).todayDone);
  for (const hb of hbs.slice(0, 3)) blocks.push({ d: 20, t: '🔁 ' + hb.title, k: 'habit' });
  blocks.push({ d: 10, t: '📝 كتابة يومية اليوم ومراجعته', k: 'j', last: true });
  // schedule into free slots
  const now = new Date(); const startFrom = date === today() ? Math.max(dayStart, Math.ceil((now.getHours() * 60 + now.getMinutes()) / 15) * 15) : dayStart;
  const busy = ev.slice().sort((a, b) => a.s - b.s); const out = []; let cur = startFrom; let work = 0;
  const nextBusy = c => busy.find(b => b.e > c);
  const queue = blocks.filter(b => !b.last); const last = blocks.find(b => b.last);
  for (const b of busy) out.push({ s: b.s, e: b.e, t: '📅 ' + b.t, k: 'ev' });
  let guard = 0;
  while (queue.length && cur < dayEnd && guard++ < 100) {
    const nb = nextBusy(cur); if (nb && nb.s <= cur) { cur = nb.e; continue; }
    const room = (nb ? nb.s : dayEnd) - cur; const b = queue[0];
    if (work >= 90) { out.push({ s: cur, e: cur + 15, t: '☕ استراحة', k: 'br' }); cur += 15; work = 0; continue; }
    if (room < 15) { cur = nb ? nb.e : dayEnd; continue; }
    const d = Math.min(b.d, room); out.push({ s: cur, e: cur + d, t: b.t, k: b.k }); cur += d; work += d; if (d >= b.d) queue.shift(); else b.d -= d;
  }
  if (last) { const s0 = Math.min(Math.max(cur, dayEnd - 30), dayEnd - 10); out.push({ s: s0, e: s0 + 10, t: last.t, k: 'j' }); }
  out.sort((a, b) => a.s - b.s);
  return { out, left: queue, allDay, ev: ev.length, tasks: tasks.length };
}
const TEMPLATES = {
  skill: ['تحديد ما أريد تعلمه بدقة وما يعني «أتقنته»', 'اختيار مصدر واحد موثوق (كتاب/دورة)', 'جدولة ٣٠ دقيقة تعلم يومياً', 'تطبيق عملي صغير أول', 'مراجعة ما تعلمته وتدوين الثغرات', 'مشروع تطبيقي متوسط', 'مشاركة ما تعلمته أو تعليمه لشخص', 'تقييم نهائي وخطة المستوى التالي'],
  book: ['تحديد عدد الصفحات اليومي', 'قراءة الربع الأول', 'تدوين أهم الأفكار والاقتباسات', 'قراءة النصف الثاني', 'إنهاء الكتاب', 'كتابة ملخص ودروس مستفادة'],
  save: ['حساب المبلغ الشهري المطلوب', 'فتح/تخصيص مكان منفصل للادخار', 'تحويل تلقائي أول يوم الراتب', 'مراجعة المصروفات وتقليل بند واحد', 'مراجعة منتصف المدة', 'الوصول للمبلغ'],
  hifz: null,
  fitness: ['قياس الوضع الحالي (وزن/قياسات)', 'جدول تمرين ٣ أيام أسبوعياً', 'ضبط النوم ٧ ساعات', 'تقليل السكر والوجبات السريعة', 'قياس منتصف المدة', 'زيادة الشدة تدريجياً', 'قياس نهائي'],
  project: ['تعريف النتيجة النهائية ومعيار النجاح', 'تقسيم المشروع إلى مراحل', 'تجهيز الموارد والأدوات', 'تنفيذ المرحلة الأولى', 'مراجعة وتعديل الخطة', 'تنفيذ بقية المراحل', 'اختبار وتسليم', 'مراجعة الدروس المستفادة'],
  general: ['توضيح الهدف وسببه', 'تحديد أول خطوة صغيرة', 'تنفيذ الخطوة الأولى', 'مراجعة أسبوعية للتقدم', 'إزالة أكبر عائق', 'إتمام الهدف والاحتفال']
};
VIEWS.assistant = async (box, arg) => {
  box.append(setTop('مساعدي ✨'));
  box.append(h('div', { class: 'hint', style: { marginBottom: '12px' } }, '🤖 مساعد ذكي يعتمد على بياناتك — يحسب الخطط والملخصات بقواعد ثابتة من بياناتك داخل التطبيق فقط، بدون ذكاء اصطناعي خارجي وبدون إرسال بياناتك لأي جهة. لا يولّد آيات أو أحاديث أو مصادر.'));
  const tab = arg[0] || 'plan';
  box.append(chips([['plan', 'خطة اليوم'], ['week', 'ملخص الأسبوع'], ['money', 'رؤى المال'], ['habits', 'رؤى العادات'], ['split', 'تقسيم هدف']], tab, v => location.hash = '#/assistant/' + v));
  const body = h('div'); box.append(body);
  if (tab === 'plan') {
    const P = await dailyPlan(today());
    body.append(h('div', { class: 'card' }, h('h3', null, '🗓️ جدول واقعي لليوم', h('span', { class: 'more' }, 'من ' + (S.settings.dayStart || '08:00') + ' إلى ' + (S.settings.dayEnd || '23:00'))), P.allDay.length ? h('div', { class: 'sm', style: { marginBottom: '8px' } }, 'طوال اليوم: ' + P.allDay.map(e => e.title).join('، ')) : null,
      P.out.length ? h('div', { class: 'tl' }, ...P.out.map(b => h('div', { class: 's' + (b.k === 'ev' ? ' ev' : b.k === 'br' ? ' br' : '') }, h('div', { class: 'tm' }, fromMin(b.s) + ' – ' + fromMin(b.e)), h('div', null, b.t)))) : empty('🌙', 'لا شيء لجدولته', 'أضف مهام ومواعيد وعادات وسيبني المساعد يومك'),
      P.left.length ? h('div', { class: 'sm mut', style: { marginTop: '8px' } }, 'لم يتسع اليوم لـ: ' + P.left.map(b => b.t.replace(/^\S+\s/, '')).join('، ') + ' — انقلها لغد أو قلّل مددها.') : null,
      h('div', { class: 'xs mut', style: { marginTop: '8px' } }, 'القواعد: المواعيد ثابتة، الورد والمراجعة أولاً، ثم المهام حسب الأولوية والتأخير (المدة من حقل «المدة المتوقعة» أو ٤٥ دقيقة)، استراحة ١٥ دقيقة بعد كل ٩٠ دقيقة عمل، واليومية آخر اليوم. غيّر ساعات اليوم من الإعدادات.')));
    return;
  }
  if (tab === 'week') {
    const [f, t] = periodRange('week', 0), [pf, pt] = periodRange('week', -1); const [A, B] = await Promise.all([periodData(f, t), periodData(pf, pt)]);
    const lines = [];
    lines.push('أنجزت ' + A.tasksDone + ' مهمة هذا الأسبوع' + (B.tasksDone ? ' مقابل ' + B.tasksDone + ' الأسبوع الماضي' : '') + '.');
    if (A.focus) lines.push('ركّزت ' + num(A.focus) + ' دقيقة في جلسات التركيز.');
    if (A.habitRate !== null) lines.push('التزامك بالعادات ' + A.habitRate + '%' + (B.habitRate !== null ? (A.habitRate >= B.habitRate ? ' (تحسّن 👏)' : ' (أقل من الأسبوع الماضي)') : '') + '.');
    if (A.relapses) lines.push('سُجّلت ' + A.relapses + ' انتكاسة — راجع المحفزات في قسم العادات.');
    lines.push('صرفت ' + money(A.spend) + (B.spend ? ' (' + (A.spend > B.spend ? 'أكثر' : 'أقل') + ' من الأسبوع الماضي بـ ' + money(Math.abs(A.spend - B.spend)) + ')' : '') + '.');
    const top = Object.entries(A.byCat).sort((a, b) => b[1] - a[1])[0]; if (top) lines.push('أكبر بند صرف: ' + top[0] + ' (' + money(top[1]) + ').');
    if (A.newAyat || A.reviews || A.wird) lines.push('القرآن: ' + num(A.newAyat) + ' آية جديدة، ' + num(A.reviews) + ' مراجعة، ' + num(A.wird) + ' صفحة ورد.');
    if (A.reading) lines.push('قرأت ' + num(A.reading) + ' صفحة' + (A.booksDone ? ' وأنهيت ' + A.booksDone + ' كتاب' : '') + '.');
    if (A.sleep) lines.push('متوسط نومك ' + num(Math.round(A.sleep * 10) / 10) + ' ساعة' + (A.sleep < 7 ? ' — أقل من ٧ ساعات الموصى بها عموماً.' : '.'));
    if (A.journal) lines.push('كتبت ' + A.journal + ' يومية.');
    body.append(h('div', { class: 'card' }, h('h3', null, '📋 ملخص ' + fmtDate(f) + ' – ' + fmtDate(t)), h('ul', { style: { margin: 0, paddingInlineStart: '20px' } }, ...lines.map(l => h('li', { style: { marginBottom: '6px' } }, l))), h('a', { class: 'btn s', href: '#/reports/week' }, 'التقرير الكامل ←')));
    return;
  }
  if (tab === 'money') {
    const d = today(); const mk = d.slice(0, 7); const day = Number(d.slice(8)); const pm = new Date(); pm.setDate(1); pm.setMonth(pm.getMonth() - 1); const pmk = ymd(pm).slice(0, 7);
    const [cur, prev, bills] = await Promise.all([Tx.list({ from: mk + '-01', to: d }), Tx.list({ from: pmk + '-01', to: pmk + '-' + pad(Math.min(day, 28)) }), Items.list({ type: 'bill' })]);
    const out = cur.filter(t => t.kind === 'out').reduce((a, t) => a + t.amount, 0), pout = prev.filter(t => t.kind === 'out').reduce((a, t) => a + t.amount, 0), inc = cur.filter(t => t.kind === 'in').reduce((a, t) => a + t.amount, 0);
    const byCat = {}; cur.filter(t => t.kind === 'out').forEach(t => byCat[t.category || 'أخرى'] = (byCat[t.category || 'أخرى'] || 0) + t.amount); const top = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
    const B = Number((S.settings.budget || {}).total) || 0; const dim = new Date(Number(mk.slice(0, 4)), Number(mk.slice(5)), 0).getDate(); const left = dim - day + 1;
    const subs = bills.filter(b => b.repeat).reduce((a, b) => a + (b.repeat === 'monthly' ? Number(b.data.amount) || 0 : b.repeat === 'yearly' ? (Number(b.data.amount) || 0) / 12 : (Number(b.data.amount) || 0) * 4.3), 0);
    const upc = bills.filter(b => b.due && b.due >= d && b.due <= addD(d, 14));
    const L = [];
    if (!cur.length) L.push('لا عمليات هذا الشهر بعد — سجّل مصروفاتك ليعطيك المساعد تحليلاً.');
    else {
      L.push('صرفت حتى اليوم ' + money(out) + (pout ? '، وفي نفس الفترة من الشهر الماضي ' + money(pout) + ' (' + (out > pout ? '↑ ' : '↓ ') + Math.abs(Math.round(100 * (out - pout) / pout)) + '%).' : '.'));
      if (top[0]) L.push('«' + top[0][0] + '» هو أكبر بند: ' + Math.round(100 * top[0][1] / out) + '% من مصروفك.');
      if (B) L.push(out > B ? 'تجاوزت الميزانية بـ ' + money(out - B) + '.' : 'المتبقي من الميزانية ' + money(B - out) + ' — أي ' + money(Math.floor((B - out) / left)) + ' يومياً حتى نهاية الشهر.');
      else L.push('حدد ميزانية شهرية ليحسب لك المساعد الحد اليومي.');
      if (inc) L.push('نسبة ادخارك هذا الشهر حتى الآن: ' + Math.round(100 * (inc - out) / inc) + '%.');
    }
    if (subs) L.push('التزاماتك المتكررة (فواتير واشتراكات) ≈ ' + money(Math.round(subs)) + ' شهرياً.');
    if (upc.length) L.push('خلال أسبوعين تستحق: ' + upc.map(b => b.title + ' (' + money(b.data.amount) + ')').join('، ') + '.');
    body.append(h('div', { class: 'card' }, h('h3', null, '💡 رؤى المال'), h('ul', { style: { margin: 0, paddingInlineStart: '20px' } }, ...L.map(l => h('li', { style: { marginBottom: '6px' } }, l)))));
    return;
  }
  if (tab === 'habits') {
    const [habits, logs] = await Promise.all([Items.list({ type: 'habit' }), HLog.list({ from: addD(today(), -60) })]); const d = today(); const L = [];
    const act = habits.filter(x => x.status !== 'archived');
    if (!act.length) L.push('لا عادات بعد. ابدأ بعادة واحدة صغيرة جداً واربطها بشيء تفعله يومياً (مثلاً بعد صلاة الفجر).');
    const st = act.map(hb => ({ hb, s: habitStats(hb, logs), last7: Array.from({ length: 7 }, (_, i) => addD(d, -i)).filter(x => logs.some(l => l.habit_id === hb.id && l.date === x && l.kind === 'done')).length }));
    const best = st.slice().sort((a, b) => b.s.streak - a.s.streak)[0]; if (best && best.s.streak) L.push('أطول سلسلة حالية: «' + best.hb.title + '» — ' + best.s.streak + ' يوم. حافظ عليها!');
    for (const x of st.filter(x => !x.s.quit && x.last7 < 4)) L.push('«' + x.hb.title + '» أُنجزت ' + x.last7 + ' من ٧ أيام. جرّب تصغيرها (نسخة دقيقتين) أو تغيير وقتها.');
    const trig = {}; logs.filter(l => l.kind === 'relapse').forEach(l => trig[l.trigger || 'أخرى'] = (trig[l.trigger || 'أخرى'] || 0) + 1); const tt = Object.entries(trig).sort((a, b) => b[1] - a[1])[0];
    if (tt) L.push('أكثر محفّز للانتكاس خلال ٦٠ يوماً: «' + tt[0] + '» (' + tt[1] + ' مرات). خطط بديلاً جاهزاً لهذا الموقف.');
    for (const x of st.filter(x => x.s.ch)) L.push('تحدي «' + x.hb.title + '»: ' + x.s.chDone + ' من ' + x.s.ch + ' يوماً.');
    body.append(h('div', { class: 'card' }, h('h3', null, '🔁 رؤى العادات'), L.length ? h('ul', { style: { margin: 0, paddingInlineStart: '20px' } }, ...L.map(l => h('li', { style: { marginBottom: '6px' } }, l))) : empty('👍', 'عاداتك على ما يرام')));
    return;
  }
  if (tab === 'split') {
    const goals = (await Items.list({ type: 'goal' })).filter(g => g.status !== 'done');
    if (!goals.length) { body.append(empty('🎯', 'لا أهداف نشطة', 'أضف هدفاً أولاً من قسم الأهداف'), h('button', { class: 'btn p', onclick: () => editGoal(null, refresh) }, '+ هدف')); return; }
    let list; try { list = await loadSurahs(); } catch (e) { list = null; }
    const fm = form([{ k: 'goal', l: 'الهدف', t: 'select', o: goals.map(g => [g.id, g.title]), def: arg[1] || goals[0].id }, { k: 'tpl', l: 'القالب', t: 'select', o: [['general', 'عام'], ['skill', 'تعلّم مهارة'], ['book', 'قراءة كتاب'], ['save', 'ادخار مبلغ'], ['hifz', 'حفظ سورة (تقسيم بالآيات)'], ['fitness', 'لياقة وصحة'], ['project', 'مشروع']] }, { k: 'surah', l: 'السورة (لقالب الحفظ)', t: 'select', o: list ? list.map(s => [s.id, s.id + '. ' + s.name + ' (' + s.ayat + ')']) : [['', 'تعذّر جلب السور']] }, { k: 'end', l: 'الموعد النهائي', t: 'date', def: () => (goals.find(g => g.id === (arg[1] || goals[0].id)) || {}).due || addD(today(), 30) }]);
    const prev = h('div');
    const gen = () => { const v = fm.values(); let steps;
      if (v.tpl === 'hifz') { if (!list || !v.surah) { toast('تعذّر جلب السور'); return []; } const sr = list[Number(v.surah) - 1]; const days = Math.max(1, daysBetween(today(), v.end)); const n = Math.min(days, Math.ceil(sr.ayat / 3), 30); const per = Math.ceil(sr.ayat / n); steps = []; for (let a = 1; a <= sr.ayat; a += per) steps.push('حفظ سورة ' + sr.name + ' من الآية ' + a + ' إلى ' + Math.min(sr.ayat, a + per - 1)); steps.push('تسميع سورة ' + sr.name + ' كاملة'); }
      else steps = TEMPLATES[v.tpl];
      const days = Math.max(1, daysBetween(today(), v.end)); return steps.map((s, i) => ({ title: s, due: addD(today(), Math.round(days * (i + 1) / steps.length)) })); };
    const show = () => { const st = gen(); prev.replaceChildren(h('div', { class: 'sm mut', style: { margin: '8px 0' } }, st.length + ' خطوة موزعة حتى ' + fmtDate(fm.values().end) + ':'), ...st.map((s, i) => h('div', { class: 'li' }, h('span', { class: 'pill' }, i + 1), h('div', { class: 'body' }, h('div', { class: 't' }, s.title), h('div', { class: 'm' }, '📅 ' + fmtDate(s.due))))), st.length ? h('button', { class: 'btn p', onclick: async () => { const g = fm.values().goal; await Items.addMany(st.map(s => ({ type: 'task', section: 'tasks', status: 'open', title: s.title, due: s.due, priority: 2, data: { goal: g } }))); toast('أُضيفت ' + st.length + ' مهمة مرتبطة بالهدف ✅'); location.hash = '#/goals'; } }, 'أضفها كمهام مرتبطة بالهدف') : null); };
    body.append(h('div', { class: 'card' }, h('h3', null, '🧩 تقسيم هدف إلى خطوات'), h('p', { class: 'sm mut' }, 'يختار المساعد قالب خطوات ثابتاً ويوزعها على الأيام حتى الموعد النهائي. قالب الحفظ يقسّم السورة بعدد آياتها (من quran.com) فقط، بدون أي نص قرآني.'), fm.el, h('button', { class: 'btn', onclick: show }, 'معاينة الخطوات'), prev));
    $$('select,input', fm.el).forEach(i => i.addEventListener('change', show)); show();
  }
};

/* ===== SEARCH ===== */
const SEC_ROUTE = { study: '#/s/study', poetry: '#/s/poetry', history: '#/s/history', work: '#/s/work', fun: '#/s/fun', travel: '#/s/travel', relations: '#/s/relations', self: '#/s/self', future: '#/s/future', tasks: '#/tasks', calendar: '#/calendar', goals: '#/goals', habits: '#/habits', money: '#/money/tx', health: '#/health/trends', quran: '#/quran', halaqa: '#/halaqa', journal: '#/journal/all', library: '#/library', knowledge: '#/knowledge', bucket: '#/bucket' };
VIEWS.search = async (box, arg) => {
  box.append(setTop('البحث الشامل'));
  const q = h('input', { class: 'in', type: 'search', placeholder: 'ابحث في كل أقسام حياتك…', value: decodeURIComponent(arg[0] || ''), 'aria-label': 'بحث' }); const res = h('div');
  let tmo; const run = async () => { const v = q.value.trim(); if (v.length < 2) { res.replaceChildren(h('div', { class: 'sm mut' }, 'اكتب حرفين على الأقل. يشمل البحث: المهام، المواعيد، الأهداف، العادات وسجلاتها، العمليات المالية، القياسات، الحفظ، اليوميات (عدا السرّية ما لم تُفتح)، الكتب، الاقتباسات، الملاحظات، الحلقة، والأقسام المخصصة.')); return; }
    const j = await api('GET', '/api/search?q=' + encodeURIComponent(v)); const r = j.results;
    res.replaceChildren(h('div', { class: 'sm mut', style: { marginBottom: '8px' } }, r.length + ' نتيجة'), ...(r.length ? r.map(x => h('a', { class: 'li', style: { textDecoration: 'none' }, href: x.table === 'journal' ? '#/journal/' + x.id : x.table === 'items' ? '#/item/' + x.id : x.table === 'habit_logs' ? '#/habits/' + x.ref : x.table === 'halaqa_logs' ? '#/halaqa/' + x.ref : (SEC_ROUTE[x.section] || '#/today') }, h('div', { class: 'body' }, h('div', { class: 't' }, x.title || '—'), h('div', { class: 'm' }, h('span', { class: 'pill' }, secName(x.section) || (x.section === 'custom' ? 'قسم مخصص' : x.section || x.table)), x.date ? fmtDate(String(x.date).slice(0, 10)) : '', x.snippet ? String(x.snippet).slice(0, 80) : '')))) : [empty('🔍', 'لا نتائج')])); };
  q.addEventListener('input', () => { clearTimeout(tmo); tmo = setTimeout(run, 280); });
  box.append(h('div', { class: 'srch' }, q), res); run(); setTimeout(() => q.focus(), 50);
};
// open any item by id (from search / notifications)
VIEWS.item = async (box, arg) => {
  const it = await Items.get(arg[0]).catch(() => null); if (!it) { box.append(empty('❓', 'العنصر غير موجود')); return; }
  const back = () => history.length > 1 ? history.back() : (location.hash = '#/today');
  const map = { task: () => taskDetail(it, back), subtask: () => location.hash = '#/item/' + it.parent_id, event: () => editEvent(it, it.start_at, back), goal: () => editGoal(it, back), habit: () => location.hash = '#/habits/' + it.id, book: () => location.hash = '#/library/book/' + it.id, quote: () => location.hash = '#/library/book/' + it.parent_id, note: () => editNote(it, back), bill: () => editBill(it), med: () => editMed(it), student: () => location.hash = '#/halaqa/' + it.id, saving: () => location.hash = '#/money/savings', debt: () => location.hash = '#/money/debts', project: () => location.hash = '#/tasks/projects', bucket: () => location.hash = '#/bucket', qmistake: () => location.hash = '#/quran/mistakes' };
  box.append(h('div', { class: 'card' }, h('div', { class: 'b' }, it.title), h('div', { class: 'sm mut' }, secName(it.section))));
  if (it.section && S.custom.some(c => c.key === it.section)) { location.hash = '#/c/' + it.section; return; }
  const bs = SOON.find(x => x.key === it.section); if (bs) { editItem({ title: 'تعديل — ' + bs.name, fields: [{ k: 'kind', l: 'النوع', t: 'select', o: bs.kinds }, { k: 'title', l: 'العنوان', req: true }, ...bs.fields, { k: 'tags', l: 'الوسوم', t: 'tags' }, { k: 'fav', l: '⭐ مفضلة', t: 'check' }], row: it, onSave: () => location.hash = '#/s/' + bs.key }); return; }
  (map[it.type] || (() => editItem({ title: it.title, fields: [{ k: 'title', l: 'العنوان', req: true }, { k: 'body', l: 'المحتوى', t: 'textarea' }], row: it, onSave: back })))();
};

/* ===== CUSTOM SECTIONS ===== */
const FT = [['text', 'نص قصير'], ['textarea', 'نص طويل'], ['number', 'رقم'], ['date', 'تاريخ'], ['select', 'قائمة اختيار'], ['check', 'نعم/لا'], ['stars', 'تقييم نجوم'], ['url', 'رابط']];
function editSection(row) {
  const name = h('input', { class: 'in', value: row ? row.name : '', placeholder: 'مثال: الأفلام' }), icon = h('input', { class: 'in', value: row ? row.icon : '🗂️', style: { width: '80px' } });
  let fields = row ? (row.fields || []).map(f => ({ ...f })) : [{ k: 'f1', l: 'ملاحظة', t: 'textarea' }];
  const fl = h('div');
  const draw = () => fl.replaceChildren(...fields.map((f, i) => { const l = h('input', { class: 'in', value: f.l, placeholder: 'اسم الحقل', oninput: e => f.l = e.target.value }); const t = h('select', { class: 'in', style: { maxWidth: '140px' }, onchange: e => { f.t = e.target.value; draw(); } }, ...FT.map(([v, n]) => h('option', { value: v, selected: f.t === v ? 'selected' : null }, n))); return h('div', { class: 'sec-row', style: { flexWrap: 'wrap' } }, l, t, f.t === 'select' ? h('input', { class: 'in', placeholder: 'الخيارات مفصولة بفاصلة', value: (f.o || []).join('، '), oninput: e => f.o = e.target.value.split(/[,،]/).map(s => s.trim()).filter(Boolean) }) : null, h('button', { class: 'btn s', 'aria-label': 'حذف الحقل', onclick: () => { fields.splice(i, 1); draw(); } }, '✕')); }));
  draw();
  const s = sheet(row ? 'تعديل القسم' : 'قسم مخصص جديد', h('div', null, h('div', { class: 'hint', style: { marginBottom: '12px' } }, 'أنشئ قسماً لأي شيء (أفلام، أفكار مشاريع، مفردات…) وحدد حقوله. يظهر في القائمة ويدعم الإضافة والتعديل والحذف والبحث مثل الأقسام الأساسية.'), h('div', { class: 'row' }, icon, name), h('h3', { style: { fontSize: '15px' } }, 'الحقول (العنوان موجود دائماً)'), fl, h('button', { class: 'btn s', onclick: () => { fields.push({ k: 'f' + (Date.now() % 1e6), l: '', t: 'text' }); draw(); } }, '+ حقل')), [
    h('button', { class: 'btn p', onclick: async () => { if (!name.value.trim()) { toast('اكتب اسم القسم'); return; } const flds = fields.filter(f => f.l.trim()).map(f => ({ k: f.k, l: f.l.trim(), t: f.t, o: f.o })); const o = { name: name.value.trim(), icon: icon.value.trim() || '🗂️', fields: flds }; if (row) await Secs.upd(row.id, o); else await Secs.add({ ...o, key: 'x' + uid().slice(0, 8), builtin: 0, sort: S.custom.length }); S.custom = await Secs.list(); drawSide(); s.close(); toast('تم ✅'); route(); } }, 'حفظ'),
    row ? h('button', { class: 'btn d', onclick: async () => { if (await confirmBox('حذف القسم «' + row.name + '» وكل عناصره؟')) { const its = await Items.list({ section: row.key }); for (const it of its) await Items.del(it.id); await Secs.del(row.id); S.custom = await Secs.list(); drawSide(); s.close(); location.hash = '#/settings'; } } }, 'حذف القسم') : null]);
}
VIEWS.custom = async (box, arg) => {
  const sec = S.custom.find(c => c.key === arg[0]); if (!sec) { box.append(empty('❓', 'القسم غير موجود')); return; }
  const flds = [{ k: 'title', l: 'العنوان', req: true }, ...(sec.fields || []).map(f => ({ k: f.k, l: f.l, t: f.t === 'url' ? 'url' : f.t, o: f.o && f.o.length ? f.o : undefined })).map(f => f.t === 'select' && !f.o ? { ...f, t: 'text' } : f), { k: 'tags', l: 'الوسوم', t: 'tags' }, { k: 'fav', l: '⭐ مفضلة', t: 'check' }];
  box.append(setTop(sec.icon + ' ' + sec.name, h('button', { class: 'ib', 'aria-label': 'تعديل القسم', onclick: () => editSection(sec) }, '⚙️'), h('button', { class: 'ib', 'aria-label': 'إضافة', onclick: () => editItem({ title: 'إضافة إلى ' + sec.name, fields: flds, base: { type: 'entry', section: sec.key }, onSave: refresh }) }, '+')));
  const L = await Items.list({ section: sec.key }); const q = h('input', { class: 'in', placeholder: 'ابحث في ' + sec.name + '…' }); const lb = h('div');
  const draw = () => { const f = q.value.trim(); const R = L.filter(x => !f || JSON.stringify([x.title, x.data, x.tags]).includes(f)); lb.replaceChildren(...(R.length ? R.map(x => h('div', { class: 'li', onclick: () => editItem({ title: 'تعديل', fields: flds, row: x, onSave: refresh }) }, h('div', { class: 'body' }, h('div', { class: 't' }, (x.fav ? '⭐ ' : '') + x.title), h('div', { class: 'm' }, ...(sec.fields || []).slice(0, 3).filter(fd => x.data[fd.k] !== null && x.data[fd.k] !== undefined && x.data[fd.k] !== '').map(fd => h('span', { class: 'pill' }, fd.l + ': ' + (fd.t === 'stars' ? '★'.repeat(x.data[fd.k]) : fd.t === 'check' ? (x.data[fd.k] ? 'نعم' : 'لا') : String(x.data[fd.k]).slice(0, 30)))))))) : [empty(sec.icon, 'لا عناصر بعد', 'اضغط + للإضافة')])); };
  q.addEventListener('input', draw); box.append(h('div', { class: 'srch' }, q), lb); draw();
};

/* ===== BASIC SECTIONS (sections 6–16 of the request, generic CRUD) + MORE ===== */
VIEWS.s = async (box, arg) => {
  const sec = SOON.find(x => x.key === arg[0]); if (!sec) { box.append(empty('❓', 'القسم غير موجود')); return; }
  const kind = decodeURIComponent(arg[1] || 'all');
  const flds = [{ k: 'kind', l: 'النوع', t: 'select', o: sec.kinds }, { k: 'title', l: 'العنوان', req: true }, ...sec.fields, { k: 'tags', l: 'الوسوم', t: 'tags' }, { k: 'fav', l: '⭐ مفضلة', t: 'check' }];
  const add = () => editItem({ title: 'إضافة — ' + sec.name, fields: flds.map(f => f.k === 'kind' && kind !== 'all' ? { ...f, def: kind } : f), base: { type: 'entry', section: sec.key }, onSave: refresh });
  box.append(setTop(sec.icon + ' ' + sec.name, h('button', { class: 'ib', 'aria-label': 'إضافة', onclick: add }, '+')));
  const L = await Items.list({ section: sec.key });
  box.append(h('div', { class: 'xs mut', style: { margin: '-6px 2px 10px' } }, 'نسخة أساسية: إضافة وتعديل وحذف وبحث ووسوم ومفضلة. ميزات أعمق لهذا القسم في المرحلة القادمة.'));
  box.append(chips([['all', 'الكل (' + L.length + ')'], ['fav', '⭐ المفضلة'], ...sec.kinds.map(k => [k, k + ' (' + L.filter(x => x.data && x.data.kind === k).length + ')'])], kind, v => location.hash = '#/s/' + sec.key + '/' + encodeURIComponent(v)));
  const q = h('input', { class: 'in', placeholder: 'ابحث في ' + sec.name + '…' }); const lb = h('div');
  const show = x => sec.fields.filter(f => !['body', 'status'].includes(f.k)).map(f => { const v = f.k === 'due' ? x.due : x.data[f.k]; if (v === null || v === undefined || v === '' || v === 0 && f.t === 'stars') return null; return h('span', { class: 'pill' }, f.t === 'stars' ? '★'.repeat(v) : f.t === 'date' ? '📅 ' + fmtDate(v) : f.l.split('/')[0].split(' (')[0] + ': ' + String(v).slice(0, 30)); });
  const draw = () => { const f = q.value.trim(); const R = L.filter(x => (kind === 'all' || (kind === 'fav' ? x.fav : x.data && x.data.kind === kind)) && (!f || JSON.stringify([x.title, x.body, x.data, x.tags]).includes(f)));
    lb.replaceChildren(...(R.length ? R.map(x => { const stv = x.status; const stl = (sec.fields.find(fd => fd.k === 'status') || { o: [] }).o.find(o => (Array.isArray(o) ? o[0] : o) === stv); return h('div', { class: 'li' + (stv === 'done' ? ' done' : ''), onclick: () => editItem({ title: 'تعديل', fields: flds, row: x, onSave: refresh }) }, h('div', { class: 'body' }, h('div', { class: 't' }, (x.fav ? '⭐ ' : '') + x.title), h('div', { class: 'm' }, x.data.kind ? h('span', { class: 'pill' }, x.data.kind) : null, stl ? h('span', { class: 'pill' + (stv === 'done' ? ' g' : '') }, Array.isArray(stl) ? stl[1] : stl) : null, ...show(x), ...(x.tags || []).map(t => h('span', { class: 'pill' }, '#' + t))), x.body ? h('div', { class: 'xs mut', style: { whiteSpace: 'pre-wrap', maxHeight: '3.2em', overflow: 'hidden' } }, x.body) : null)); }) : [empty(sec.icon, 'لا عناصر هنا', 'يشمل: ' + sec.d)])); };
  q.addEventListener('input', draw); box.append(h('div', { class: 'row', style: { marginBottom: '10px' } }, h('div', { class: 'srch sp', style: { margin: 0 } }, q), h('button', { class: 'btn p', onclick: add }, '+ إضافة')), lb); draw();
};
VIEWS.more = async box => {
  box.append(setTop('كل الأقسام'));
  const secs = orderedSections().filter(s => !s.hidden && s.key !== 'today');
  box.append(h('div', { class: 'tiles' }, ...secs.map(s => h('a', { class: 'tile', href: '#/' + s.key }, h('i', null, s.icon), h('b', null, s.name), s.basic ? h('span', { class: 'xs mut' }, 'أساسي') : null)), h('button', { class: 'tile', style: { cursor: 'pointer', border: '1px dashed var(--bd)' }, onclick: () => editSection(null) }, h('i', null, '➕'), h('b', null, 'قسم مخصص'))));
};
VIEWS.soon = async (box, arg) => { location.hash = '#/s/' + (arg[0] || 'study'); };
