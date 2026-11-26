/* views: quran, halaqa, journal, library, knowledge, bucket */
'use strict';
let SURAHS = null;
async function loadSurahs() {
  if (SURAHS) return SURAHS; const c = LS.get('surahs');
  if (c && c.list && c.list.length === 114) { SURAHS = c.list; return SURAHS; }
  const j = await api('GET', '/api/quran/surahs'); SURAHS = j.list; LS.set('surahs', { list: j.list, source: j.source }); return SURAHS;
}
const sName = n => (SURAHS && SURAHS[n - 1] ? SURAHS[n - 1].name : 'سورة ' + n);
const TOTAL_AYAT = () => SURAHS ? SURAHS.reduce((a, s) => a + s.ayat, 0) : 6236;
const HSTAT = [['memorized', 'محفوظ'], ['reviewing', 'قيد المراجعة'], ['weak', 'ضعيف'], ['new', 'جديد (أحفظه الآن)']];
const HST_C = { memorized: 'g', reviewing: '', weak: 'r', new: 'y' };
async function editHifz(row, after) {
  const list = await loadSurahs();
  const fm = form([{ k: 'surah', l: 'السورة', t: 'select', o: list.map(s => [s.id, s.id + '. ' + s.name + ' (' + s.ayat + ' آية)']), def: 1 }, { k: 'from_ayah', l: 'من الآية', t: 'number', def: 1, min: 1 }, { k: 'to_ayah', l: 'إلى الآية', t: 'number', min: 1 }, { k: 'status', l: 'الحالة', t: 'select', o: HSTAT, def: 'memorized' }, { k: 'note', l: 'ملاحظات', t: 'textarea' }], row ? { ...row, data: row } : null);
  const sSel = fm.input('surah'), toI = fm.input('to_ayah'), frI = fm.input('from_ayah');
  const sync = () => { const s = list[Number(sSel.value) - 1]; toI.max = frI.max = s.ayat; if (!row && !toI.value) toI.value = s.ayat; };
  sSel.addEventListener('change', () => { toI.value = ''; sync(); }); sync();
  const s = sheet(row ? 'تعديل مقطع الحفظ' : 'إضافة محفوظ', h('div', null, fm.el, h('div', { class: 'xs mut' }, 'أسماء السور وعدد الآيات من quran.com')), [h('button', { class: 'btn p', onclick: async () => {
    const v = fm.values(); const sr = list[Number(v.surah) - 1]; v.surah = Number(v.surah); v.from_ayah = Number(v.from_ayah); v.to_ayah = Number(v.to_ayah);
    if (!(v.from_ayah >= 1 && v.to_ayah >= v.from_ayah && v.to_ayah <= sr.ayat)) { toast('الآيات يجب أن تكون بين ١ و' + sr.ayat); return; }
    if (!row) { v.next_review = addD(today(), 1); v.interval = 1; v.ease = 2.5; v.reps = 0; }
    row ? await Hifz.upd(row.id, v) : await Hifz.add(v); s.close(); toast('تم الحفظ ✅'); after && after();
  } }, row ? 'حفظ' : 'إضافة'), row ? h('button', { class: 'btn d', onclick: async () => { if (await confirmBox('حذف هذا المقطع من سجل الحفظ؟')) { await Hifz.del(row.id); s.close(); after && after(); } } }, 'حذف') : null]);
}
// SM-2 style spaced repetition
async function review(x, grade) {
  let { ease = 2.5, interval = 1, reps = 0 } = x; ease = Number(ease) || 2.5; interval = Number(interval) || 1; reps = Number(reps) || 0;
  if (grade < 3) { reps = 0; interval = 1; } else { reps++; interval = reps === 1 ? 1 : reps === 2 ? 3 : Math.round(interval * ease); }
  ease = Math.max(1.3, ease + (0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02)));
  interval = Math.min(interval, 120);
  const status = grade < 3 ? 'weak' : grade === 3 ? 'reviewing' : 'memorized';
  await Hifz.upd(x.id, { ease: Math.round(ease * 100) / 100, interval, reps, status, last_review: today(), next_review: addD(today(), interval) });
  await Met.add({ date: today(), metric: 'hifz_review', value: x.to_ayah - x.from_ayah + 1, ref: x.id, note: 'مراجعة ' + sName(x.surah) + ' من ' + x.from_ayah + ' إلى ' + x.to_ayah + ' (تقييم ' + grade + ')' });
  toast('المراجعة القادمة ' + relDay(addD(today(), interval)));
}
VIEWS.quran = async (box, arg) => {
  const tab = arg[0] || 'hifz';
  box.append(setTop('القرآن الكريم', h('button', { class: 'ib', 'aria-label': 'إضافة محفوظ', onclick: () => editHifz(null, refresh) }, '+')));
  box.append(chips([['hifz', 'الحفظ'], ['review', 'مراجعة اليوم'], ['mistakes', 'الأخطاء'], ['wird', 'الورد'], ['halaqa', 'الحلقة'], ['zad', 'زاد']], tab, v => location.hash = v === 'halaqa' ? '#/halaqa' : '#/quran/' + v));
  let list; try { list = await loadSurahs(); } catch (e) { box.append(h('div', { class: 'card' }, '⚠️ تعذّر جلب أسماء السور من quran.com — تحقق من الاتصال ثم أعد المحاولة.')); return; }
  const rows = await Hifz.list(); const d = today();
  if (tab === 'hifz') {
    const mem = rows.filter(r => r.status !== 'new'); const ay = new Map();
    for (const r of mem) { const set = ay.get(r.surah) || new Set(); for (let i = r.from_ayah; i <= r.to_ayah; i++) set.add(i); ay.set(r.surah, set); }
    let total = 0; ay.forEach(s => total += s.size); const full = [...ay.entries()].filter(([s, set]) => set.size >= list[s - 1].ayat).length;
    box.append(h('div', { class: 'card', style: { marginBottom: '12px' } }, h('div', { class: 'row' }, ring(100 * total / TOTAL_AYAT(), 100, Math.round(1000 * total / TOTAL_AYAT()) / 10 + '%'), h('div', { class: 'sp' }, h('div', { class: 'big' }, num(total)), h('div', { class: 'sm mut' }, 'آية محفوظة من ' + num(TOTAL_AYAT())), h('div', { class: 'sm' }, num(full) + ' سورة كاملة · ' + num(rows.filter(r => r.status === 'weak').length) + ' مقطع ضعيف')))));
    if (!rows.length) box.append(empty('📖', 'سجل الحفظ فارغ', 'أضف ما تحفظه سورةً سورة (أو بنطاق آيات) لتبدأ جدولة المراجعة تلقائياً'));
    const bySurah = {}; rows.forEach(r => (bySurah[r.surah] = bySurah[r.surah] || []).push(r));
    for (const sId of Object.keys(bySurah).map(Number).sort((a, b) => a - b)) { const set = ay.get(sId) || new Set(); const sr = list[sId - 1];
      box.append(h('div', { class: 'card', style: { marginBottom: '10px' } }, h('h3', null, sId + '. سورة ' + sr.name, h('span', { class: 'more' }, num(set.size) + '/' + num(sr.ayat))), bar(100 * set.size / sr.ayat), h('div', { style: { marginTop: '8px' } }, ...bySurah[sId].map(r => h('div', { class: 'li', onclick: () => editHifz(r, refresh) }, h('div', { class: 'body' }, h('div', { class: 't' }, 'من الآية ' + r.from_ayah + ' إلى ' + r.to_ayah), h('div', { class: 'm' }, h('span', { class: 'pill ' + (HST_C[r.status] || '') }, (HSTAT.find(x => x[0] === r.status) || [0, r.status])[1]), r.next_review ? 'المراجعة: ' + relDay(r.next_review) : '', r.note ? '· ' + r.note : '')))))));
    }
    return;
  }
  if (tab === 'review') {
    const due = rows.filter(r => r.next_review && r.next_review <= d).sort((a, b) => (a.status === 'weak' ? -1 : 0) - (b.status === 'weak' ? -1 : 0) || a.next_review.localeCompare(b.next_review));
    box.append(h('div', { class: 'hint', style: { marginBottom: '12px' } }, 'راجع المقطع غيباً ثم قيّم نفسك بصدق — يحدد التقييم موعد المراجعة التالية تلقائياً (تكرار متباعد). اقرأ من المصحف في ', h('a', { href: 'https://amar-muslim.sites.tab.bot/', target: '_blank', rel: 'noopener' }, 'تطبيق زاد'), '.'));
    if (!due.length) box.append(empty('✅', 'لا مراجعات مستحقة اليوم', rows.length ? 'أحسنت! أقرب مراجعة: ' + (rows.filter(r => r.next_review).sort((a, b) => a.next_review.localeCompare(b.next_review))[0] || {}).next_review : 'أضف محفوظك أولاً'));
    for (const r of due) box.append(h('div', { class: 'card', style: { marginBottom: '10px' } }, h('div', { class: 'b' }, 'سورة ' + sName(r.surah) + ' · من الآية ' + r.from_ayah + ' إلى ' + r.to_ayah), h('div', { class: 'sm mut', style: { marginBottom: '8px' } }, (HSTAT.find(x => x[0] === r.status) || [0, ''])[1] + ' · مستحقة ' + relDay(r.next_review) + ' · مرات المراجعة ' + (r.reps || 0)), h('div', { class: 'row wrap' }, h('button', { class: 'btn s', style: { color: 'var(--bad)' }, onclick: async () => { await review(r, 1); refresh(); } }, 'نسيت'), h('button', { class: 'btn s', onclick: async () => { await review(r, 3); refresh(); } }, 'صعب'), h('button', { class: 'btn s', onclick: async () => { await review(r, 4); refresh(); } }, 'جيد'), h('button', { class: 'btn s p', onclick: async () => { await review(r, 5); refresh(); } }, 'ممتاز'), h('button', { class: 'btn s', onclick: () => editMistake(null, refresh, { surah: r.surah }) }, '+ خطأ'))));
    return;
  }
  if (tab === 'mistakes') {
    const ms = await Items.list({ type: 'qmistake' });
    box.append(h('button', { class: 'btn p', style: { marginBottom: '12px' }, onclick: () => editMistake(null, refresh) }, '+ تسجيل خطأ'));
    if (!ms.length) box.append(empty('📌', 'لا أخطاء مسجلة', 'سجّل مواضع الخطأ والتشابه لتركّز عليها في المراجعة'));
    ms.sort((a, b) => (a.data.surah - b.data.surah) || (a.data.ayah - b.data.ayah));
    for (const m of ms) box.append(h('div', { class: 'li', onclick: () => editMistake(m, refresh) }, h('span', { class: 'pill r' }, '×' + (m.data.count || 1)), h('div', { class: 'body' }, h('div', { class: 't' }, 'سورة ' + sName(m.data.surah) + ' — آية ' + m.data.ayah), h('div', { class: 'm' }, m.data.kind || '', m.title ? '· ' + m.title : '')), h('button', { class: 'btn s', onclick: async e => { e.stopPropagation(); await Items.upd(m.id, { data: { ...m.data, count: (Number(m.data.count) || 1) + 1 } }); refresh(); } }, '+١')));
    return;
  }
  if (tab === 'wird') {
    const wt = Number(S.settings.wirdTarget) || 5; const mets = await Met.list({ metric: 'wird', from: addD(d, -29) }); const tv = Number((mets.find(m => m.date === d) || {}).value) || 0;
    const vals = Array.from({ length: 14 }, (_, i) => Number((mets.find(m => m.date === addD(d, i - 13)) || {}).value) || 0);
    let streak = 0; { let c = tv >= wt ? d : addD(d, -1); while ((Number((mets.find(m => m.date === c) || {}).value) || 0) >= wt) { streak++; c = addD(c, -1); } }
    box.append(h('div', { class: 'card stack' }, h('h3', null, '📿 الورد اليومي', h('span', { class: 'more' }, 'الهدف: ' + num(wt) + ' صفحات')), h('div', { class: 'row' }, ring(100 * tv / wt, 100, num(tv)), h('div', { class: 'sp' }, h('div', { class: 'b' }, num(tv) + ' من ' + num(wt) + ' صفحات اليوم'), h('div', { class: 'sm mut' }, '🔥 ' + num(streak) + ' يوم متتالٍ أتممت فيه الورد'))), h('div', { class: 'row wrap' }, ...[1, 2, 5, 10, 20].map(n => h('button', { class: 'btn s' + (n === 1 ? ' p' : ''), onclick: async () => { await setMetric('wird', tv + n); refresh(); } }, '+' + n)), h('button', { class: 'btn s', onclick: async () => { await setMetric('wird', Math.max(0, tv - 1)); refresh(); } }, '−١')), h('div', { class: 'sm mut' }, 'آخر ١٤ يوماً'), bars(vals, vals.map((_, i) => addD(d, i - 13)), 110), h('div', { class: 'row' }, h('span', { class: 'sm sp' }, 'تغيير الهدف اليومي (صفحات):'), h('input', { class: 'in', type: 'number', style: { width: '90px' }, value: wt, onchange: async e => { await saveSettings({ wirdTarget: Number(e.target.value) || 5 }); refresh(); } })), h('a', { class: 'btn w', href: 'https://amar-muslim.sites.tab.bot/', target: '_blank', rel: 'noopener' }, '📖 افتح المصحف في تطبيق زاد')));
    return;
  }
  if (tab === 'zad') {
    box.append(h('div', { class: 'card stack' }, h('h3', null, '🌙 تطبيق زاد'), h('p', { class: 'sm' }, 'حياتي لا يكرر المحتوى الديني: القراءة من المصحف، الأذكار والأدعية، والأحاديث مع التخريج ودرجة الصحة كلها في تطبيق «زاد» الموثّق.'), h('a', { class: 'btn p w', href: 'https://amar-muslim.sites.tab.bot/', target: '_blank', rel: 'noopener' }, 'افتح تطبيق زاد ←'), h('div', { class: 'xs mut' }, 'حياتي يتابع تقدمك (الحفظ، المراجعة، الورد، الأخطاء، الحلقة)، وزاد يعرض النصوص من مصادرها.')));
  }
};
async function editMistake(row, after, preset = {}) {
  const list = await loadSurahs();
  const fm = form([{ k: 'surah', l: 'السورة', t: 'select', o: list.map(s => [s.id, s.id + '. ' + s.name]), def: preset.surah || 1 }, { k: 'ayah', l: 'رقم الآية', t: 'number', req: true, min: 1 }, { k: 'kind', l: 'نوع الخطأ', t: 'select', o: ['نسيان', 'تشابه/متشابهات', 'لحن جلي', 'لحن خفي', 'تجويد', 'تردد'] }, { k: 'title', l: 'الوصف', ph: 'مثال: أخلط بينها وبين آية…' }, { k: 'count', l: 'عدد المرات', t: 'number', def: 1 }], row);
  const s = sheet(row ? 'تعديل الخطأ' : 'تسجيل خطأ', fm.el, [h('button', { class: 'btn p', onclick: async () => { if (!fm.validate()) return; const v = fm.values(); v.surah = Number(v.surah); const sr = list[v.surah - 1]; if (!(v.ayah >= 1 && v.ayah <= sr.ayat)) { toast('رقم الآية بين ١ و' + sr.ayat); return; } const o = toItem(v, row ? { data: row.data } : { type: 'qmistake', section: 'quran', status: 'open' }); o.title = o.title || ''; row ? await Items.upd(row.id, o) : await Items.add(o); s.close(); toast('تم ✅'); after && after(); } }, row ? 'حفظ' : 'تسجيل'), row ? h('button', { class: 'btn d', onclick: async () => { await Items.del(row.id); s.close(); after && after(); } }, 'حذف') : null]);
}

/* ===== HALAQA ===== */
const PRES = [['present', 'حاضر', '✅'], ['late', 'متأخر', '⏰'], ['absent', 'غائب', '❌'], ['excused', 'مستأذن', '📝']];
VIEWS.halaqa = async (box, arg) => {
  box.append(setTop('حلقة التحفيظ', h('button', { class: 'ib', 'aria-label': 'طالب جديد', onclick: () => editStudent(null) }, '+')));
  const [students, logs] = await Promise.all([Items.list({ type: 'student' }), Hal.list({ from: addD(today(), -90) })]);
  if (arg[0]) { const st = students.find(s => s.id === arg[0]); if (st) return studentDetail(box, st, logs); }
  let date = LS.get('halDate', today());
  const dIn = h('input', { class: 'in', type: 'date', value: date, style: { maxWidth: '200px' }, onchange: e => { LS.set('halDate', e.target.value); refresh(); } });
  box.append(h('div', { class: 'row', style: { marginBottom: '12px' } }, h('b', null, 'يوم الحلقة:'), dIn, h('span', { class: 'sp' }), h('button', { class: 'btn s', onclick: () => copyReport(students, logs, date) }, '📋 نسخ تقرير اليوم')));
  if (!students.length) { box.append(empty('👥', 'لا طلاب بعد', 'أضف طلاب الحلقة ثم سجّل الحضور والتسميع يومياً')); return; }
  const todays = logs.filter(l => l.date === date);
  box.append(h('div', { class: 'sm mut', style: { marginBottom: '8px' } }, 'الحضور: ' + todays.filter(l => l.present === 'present' || l.present === 'late').length + ' من ' + students.length));
  for (const st of students) {
    const lg = todays.find(l => l.student_id === st.id);
    const setP = async p => { if (lg) await Hal.upd(lg.id, { present: p }); else await Hal.add({ student_id: st.id, date, present: p }); refresh(); };
    box.append(h('div', { class: 'card', style: { marginBottom: '10px', padding: '12px' } }, h('div', { class: 'row' }, h('a', { class: 'b sp', href: '#/halaqa/' + st.id, style: { textDecoration: 'none' } }, '👤 ' + st.title), lg && lg.grade ? h('span', { class: 'pill g' }, 'الدرجة ' + lg.grade + '/10') : null),
      h('div', { class: 'row wrap', style: { marginTop: '8px', gap: '6px' } }, ...PRES.map(([k, l, ic]) => h('button', { class: 'chip' + (lg && lg.present === k ? ' on' : ''), onclick: () => setP(k) }, ic + ' ' + l)), h('button', { class: 'chip', onclick: () => recite(st, date, lg) }, '🎙️ تسميع')),
      lg && (lg.from_txt || lg.note) ? h('div', { class: 'sm mut', style: { marginTop: '6px' } }, (lg.from_txt ? 'سمّع: ' + lg.from_txt + (lg.to_txt ? ' ← ' + lg.to_txt : '') : '') + (lg.note ? ' · ' + lg.note : '')) : null));
  }
};
function editStudent(row) { return editItem({ title: row ? 'تعديل الطالب' : 'طالب جديد', row, base: { type: 'student', section: 'halaqa', status: 'active' }, onSave: () => row ? location.hash = '#/halaqa' : refresh(), afterDelete: () => location.hash = '#/halaqa', fields: [{ k: 'title', l: 'اسم الطالب', req: true }, { k: 'level', l: 'المستوى/المقدار المحفوظ', ph: 'مثال: جزء عمّ' }, { k: 'plan', l: 'الخطة', ph: 'مثال: نصف وجه يومياً' }, { k: 'guardian', l: 'ولي الأمر (اختياري)' }, { k: 'body', l: 'ملاحظات', t: 'textarea' }] }); }
function recite(st, date, lg) {
  const fm = form([{ k: 'present', l: 'الحضور', t: 'select', o: PRES.map(p => [p[0], p[1]]), def: 'present' }, { k: 'from_txt', l: 'التسميع (من)', ph: 'مثال: النبأ ١' }, { k: 'to_txt', l: 'إلى', ph: 'مثال: النبأ ٢٠' }, { k: 'grade', l: 'الدرجة من ١٠', t: 'number', min: 0, max: 10 }, { k: 'note', l: 'ملاحظات (أخطاء، توجيه)', t: 'textarea' }], lg ? { data: lg } : null);
  const s = sheet('تسميع — ' + st.title, fm.el, [h('button', { class: 'btn p', onclick: async () => { const v = fm.values(); if (v.grade !== null && !(v.grade >= 0 && v.grade <= 10)) { toast('الدرجة من ٠ إلى ١٠'); return; } if (lg) await Hal.upd(lg.id, v); else await Hal.add({ student_id: st.id, date, ...v }); s.close(); toast('سُجّل ✅'); refresh(); } }, 'حفظ'), lg ? h('button', { class: 'btn d', onclick: async () => { await Hal.del(lg.id); s.close(); refresh(); } }, 'حذف السجل') : null]);
}
function studentDetail(box, st, logs) {
  const mine = logs.filter(l => l.student_id === st.id).sort((a, b) => b.date.localeCompare(a.date));
  const att = mine.filter(l => l.present === 'present' || l.present === 'late').length; const gr = mine.filter(l => l.grade !== null && l.grade !== undefined && l.grade !== ''); const avg = gr.length ? gr.reduce((a, l) => a + Number(l.grade), 0) / gr.length : 0;
  box.append(h('a', { class: 'btn s', href: '#/halaqa', style: { marginBottom: '10px' } }, '→ الحلقة'), h('div', { class: 'card stack' }, h('h3', null, '👤 ' + st.title, h('button', { class: 'more btn s', onclick: () => editStudent(st) }, 'تعديل')), h('div', { class: 'kpis' }, h('div', { class: 'kpi' }, h('div', { class: 'v' }, mine.length ? Math.round(100 * att / mine.length) + '%' : '—'), h('div', { class: 'l' }, 'نسبة الحضور')), h('div', { class: 'kpi' }, h('div', { class: 'v' }, gr.length ? num(Math.round(avg * 10) / 10) : '—'), h('div', { class: 'l' }, 'متوسط الدرجة')), h('div', { class: 'kpi' }, h('div', { class: 'v' }, num(mine.length)), h('div', { class: 'l' }, 'سجل (٩٠ يوماً)'))), st.data.level ? h('div', { class: 'sm' }, 'المستوى: ' + st.data.level) : null, st.data.plan ? h('div', { class: 'sm' }, 'الخطة: ' + st.data.plan) : null),
    h('div', { class: 'card', style: { marginTop: '12px' } }, h('h3', null, '📒 سجل الحضور والتسميع'), mine.length ? mine.map(l => h('div', { class: 'li', onclick: () => recite(st, l.date, l) }, h('span', null, (PRES.find(p => p[0] === l.present) || ['', '', '•'])[2]), h('div', { class: 'body' }, h('div', { class: 't' }, fmtDate(l.date) + (l.from_txt ? ' · ' + l.from_txt + (l.to_txt ? ' ← ' + l.to_txt : '') : '')), h('div', { class: 'm' }, l.grade !== null && l.grade !== undefined ? 'الدرجة ' + l.grade + '/10' : '', l.note || '')))) : empty('📒', 'لا سجلات بعد')));
}
async function copyReport(students, logs, date) {
  const lines = ['تقرير حلقة التحفيظ — ' + fmtDate(date) + ' (' + hijri(parseD(date)) + ')', ''];
  for (const st of students) { const l = logs.find(x => x.student_id === st.id && x.date === date); lines.push('• ' + st.title + ': ' + (l ? (PRES.find(p => p[0] === l.present) || [0, '—'])[1] + (l.from_txt ? ' — سمّع ' + l.from_txt + (l.to_txt ? ' إلى ' + l.to_txt : '') : '') + (l.grade !== null && l.grade !== undefined ? ' — ' + l.grade + '/10' : '') + (l.note ? ' — ' + l.note : '') : 'لم يُسجّل')); }
  const txt = lines.join('\n'); try { await navigator.clipboard.writeText(txt); toast('نُسخ التقرير ✅'); } catch (e) { sheet('التقرير', h('textarea', { class: 'in', style: { minHeight: '240px' } }, txt)); }
}

/* ===== JOURNAL ===== */
const MOODS = ['😞', '😕', '😐', '🙂', '😄'];
VIEWS.journal = async (box, arg) => {
  const tab = arg[0] === 'new' ? 'today' : (arg[0] || 'today');
  box.append(setTop('اليوميات', h('button', { class: 'ib', 'aria-label': 'إظهار السرّي', title: 'إظهار المذكرات السرّية', onclick: unlockSecret }, '🔐')));
  box.append(chips([['today', 'يومية اليوم'], ['all', 'كل اليوميات'], ['letters', 'رسائل للمستقبل']], tab, v => location.hash = '#/journal/' + v));
  if (tab === 'today' || (tab !== 'all' && tab !== 'letters')) {
    const date = tab === 'today' ? today() : null; let row = null;
    if (arg[0] && arg[0].length > 10) { try { row = await Jr.get(arg[0]); } catch (e) { if (e.status === 423) { box.append(h('div', { class: 'card' }, '🔐 هذه مذكرة سرّية — ', h('button', { class: 'btn s', onclick: unlockSecret }, 'أدخل الرمز'))); return; } throw e; } }
    else { const rows = await Jr.list({ date: today(), kind: 'day' }); row = rows[0] || null; }
    return journalEditor(box, row, date || (row && row.date) || today());
  }
  if (tab === 'letters') {
    const ls = await Jr.list({ kind: 'letter' });
    box.append(h('button', { class: 'btn p', style: { marginBottom: '12px' }, onclick: () => editLetter() }, '✉️ اكتب رسالة لنفسك'));
    if (!ls.length) box.append(empty('✉️', 'لا رسائل بعد', 'اكتب لنفسك رسالة تُفتح بعد سنة — لن تستطيع قراءتها قبل موعدها'));
    for (const l of ls) box.append(h('div', { class: 'li', onclick: () => l.locked ? toast('تُفتح ' + relDay(l.unlock_at) + ' (' + fmtDate(l.unlock_at) + ')') : sheet(l.title || 'رسالة', h('div', null, h('div', { class: 'sm mut' }, 'كُتبت ' + fmtDate(l.date) + ' · فُتحت ' + fmtDate(l.unlock_at)), h('p', { style: { whiteSpace: 'pre-wrap' } }, l.body)), [h('button', { class: 'btn d', onclick: async () => { if (await confirmBox('حذف الرسالة؟')) { await Jr.del(l.id); refresh(); } } }, 'حذف')]) }, h('span', { style: { fontSize: '22px' } }, l.locked ? '🔒' : '💌'), h('div', { class: 'body' }, h('div', { class: 't' }, l.title || 'رسالة إلى نفسي'), h('div', { class: 'm' }, l.locked ? 'مقفلة حتى ' + fmtDate(l.unlock_at) + ' · ' + relDay(l.unlock_at) : 'مفتوحة · كُتبت ' + fmtDate(l.date)))));
    return;
  }
  const j = await api('GET', '/api/t/journal?kind=day'); const rows = j.rows;
  const q = h('input', { class: 'in', placeholder: 'ابحث في يومياتك…' }); const lb = h('div');
  const draw = () => { const f = q.value.trim(); const L = rows.filter(r => !f || ((r.title || '') + (r.body || '') + (r.gratitude || '') + (r.lessons || '')).includes(f)); lb.replaceChildren(...(L.length ? L.map(r => h('a', { class: 'li', href: '#/journal/' + r.id, style: { textDecoration: 'none' } }, h('span', { style: { fontSize: '22px' } }, r.secret ? '🔐' : MOODS[(r.mood || 3) - 1] || '📝'), h('div', { class: 'body' }, h('div', { class: 't' }, r.title || fmtDate(r.date)), h('div', { class: 'm' }, fmtDate(r.date), r.rating ? '⭐ ' + r.rating + '/10' : '', (r.body || '').slice(0, 60))))) : [empty('📝', 'لا يوميات', 'اكتب يومية اليوم — دقيقتان تكفي')])); };
  q.addEventListener('input', draw);
  box.append(j.pin_ok ? h('div', { class: 'hint', style: { marginBottom: '10px' } }, '🔓 المذكرات السرّية ظاهرة الآن (لمدة ١٥ دقيقة)') : h('div', { class: 'xs mut', style: { marginBottom: '10px' } }, 'المذكرات السرّية مخفية — اضغط 🔐 لإظهارها'), h('div', { class: 'srch' }, q), lb); draw();
};
async function unlockSecret() {
  if (!S.user || !S.user.has_pin) { toast('اضبط رمز القفل من الإعدادات أولاً'); location.hash = '#/settings'; return; }
  const inp = h('input', { class: 'in', type: 'password', inputmode: 'numeric', autocomplete: 'off', placeholder: '••••', dir: 'ltr' });
  const s = sheet('🔐 المساحة السرّية', h('div', null, h('p', { class: 'sm mut' }, 'أدخل رمز القفل لإظهار المذكرات السرّية لمدة ١٥ دقيقة.'), inp), [h('button', { class: 'btn p', onclick: async () => { try { await rawApi('POST', '/api/auth/unlock', { pin: inp.value }); s.close(); toast('🔓 ظاهرة لمدة ١٥ دقيقة'); location.hash = '#/journal/all'; route(); } catch (e) { toast(e.message); } } }, 'فتح')]);
}
function journalEditor(box, row, date) {
  let rating = row ? row.rating || 0 : 0, mood = row ? row.mood || 0 : 0;
  const title = h('input', { class: 'in', placeholder: 'عنوان اليوم (اختياري)', value: row ? row.title || '' : '' });
  const body = h('textarea', { class: 'in', placeholder: 'ماذا حدث اليوم؟ ماذا تشعر؟', style: { minHeight: '160px' } }, row ? row.body || '' : '');
  const grat = h('textarea', { class: 'in', placeholder: '١. …\n٢. …\n٣. …' }, row ? row.gratitude || '' : '');
  const less = h('textarea', { class: 'in', placeholder: 'ما الدرس الذي تعلمته؟' }, row ? row.lessons || '' : '');
  const sec = h('input', { type: 'checkbox', checked: row ? !!row.secret : false, style: { width: '24px', height: '24px' } });
  const moodW = h('div', { class: 'emo' }, ...MOODS.map((m, i) => h('button', { type: 'button', class: mood === i + 1 ? 'on' : '', onclick: e => { mood = i + 1; $$('button', moodW).forEach((b, j) => b.classList.toggle('on', j === i)); } }, m)));
  const rateW = h('div', { class: 'row wrap', style: { gap: '4px' } }, ...Array.from({ length: 10 }, (_, i) => h('button', { type: 'button', class: 'chip' + (rating === i + 1 ? ' on' : ''), style: { minWidth: '40px', padding: '6px 0' }, onclick: e => { rating = i + 1; $$('button', rateW).forEach((b, j) => b.classList.toggle('on', j === i)); } }, String(i + 1))));
  box.append(h('div', { class: 'card stack' }, h('h3', null, '📝 ' + GDAY.format(parseD(date)), h('span', { class: 'more' }, hijri(parseD(date)))), title, h('div', null, h('div', { class: 'sm mut' }, 'المزاج'), moodW), h('div', null, h('div', { class: 'sm mut' }, 'تقييم اليوم من ١٠'), rateW), body, h('div', null, h('div', { class: 'sm mut' }, '🤲 ثلاثة أشياء ممتن لها'), grat), h('div', null, h('div', { class: 'sm mut' }, '💡 دروس مستفادة'), less),
    h('label', { class: 'row' }, sec, h('span', null, '🔐 سرّي — لا يظهر إلا بعد إدخال رمز القفل')),
    h('div', { class: 'row wrap' }, h('button', { class: 'btn p', onclick: async () => { const o = { date, kind: 'day', title: title.value.trim() || null, body: body.value, gratitude: grat.value, lessons: less.value, rating: rating || null, mood: mood ? String(mood) : null, secret: sec.checked ? 1 : 0 }; try { if (row) await Jr.upd(row.id, o); else row = await Jr.add(o); toast('حُفظت اليومية ✅'); } catch (e) { toast(e.message); } } }, 'حفظ'), row ? h('button', { class: 'btn d', onclick: async () => { if (await confirmBox('حذف هذه اليومية؟')) { await Jr.del(row.id); location.hash = '#/journal/all'; } } }, 'حذف') : null)));
}
function editLetter() {
  const fm = form([{ k: 'title', l: 'العنوان', def: 'إلى نفسي بعد سنة' }, { k: 'unlock_at', l: 'تُفتح في', t: 'date', req: true, def: () => addD(today(), 365) }, { k: 'body', l: 'الرسالة', t: 'textarea', req: true }]);
  const s = sheet('✉️ رسالة إلى المستقبل', h('div', null, fm.el, h('div', { class: 'hint' }, 'بعد الحفظ لن تظهر الرسالة (حتى لك) قبل تاريخ فتحها — الخادم نفسه يحجبها.')), [h('button', { class: 'btn p', onclick: async () => { if (!fm.validate()) return; const v = fm.values(); if (v.unlock_at <= today()) { toast('اختر تاريخاً في المستقبل'); return; } await Jr.add({ kind: 'letter', date: today(), title: v.title, body: v.body, unlock_at: v.unlock_at }); s.close(); toast('أُغلقت الرسالة حتى ' + fmtDate(v.unlock_at) + ' 🔒'); refresh(); } }, 'إغلاق الرسالة')]);
}

/* ===== LIBRARY ===== */
const BOOK_ST = [['want', 'أريد قراءته'], ['reading', 'أقرأه الآن'], ['done', 'قرأته']];
const BOOK_F = [{ k: 'title', l: 'عنوان الكتاب', req: true }, { k: 'author', l: 'المؤلف' }, { k: 'category', l: 'المجال', t: 'select', o: ['عام', 'ديني', 'تاريخ', 'أدب وشعر', 'تطوير ذات', 'علوم', 'فلسفة', 'سيرة', 'رواية', 'اقتصاد وأعمال', 'أخرى'] }, { k: 'status', l: 'الحالة', t: 'select', o: BOOK_ST, def: 'want' }, { k: 'pages', l: 'عدد الصفحات', t: 'number' }, { k: 'page', l: 'وصلت إلى صفحة', t: 'number', def: 0 }, { k: 'rating', l: 'تقييمي', t: 'stars' }, { k: 'body', l: 'ملخص وملاحظات', t: 'textarea' }, { k: 'tags', l: 'الوسوم', t: 'tags' }];
function editBook(row, after) { return editItem({ title: row ? 'تعديل الكتاب' : 'كتاب جديد', fields: BOOK_F, row, base: { type: 'book', section: 'library' }, onSave: after || refresh }); }
VIEWS.library = async (box, arg) => {
  if (arg[0] === 'book' && arg[1]) return bookDetail(box, arg[1]);
  const tab = arg[0] || 'reading';
  box.append(setTop('المكتبة', h('button', { class: 'ib', 'aria-label': 'كتاب جديد', onclick: () => editBook(null) }, '+')));
  const books = await Items.list({ type: 'book' });
  box.append(chips([...BOOK_ST.map(([k, l]) => [k, l + ' (' + books.filter(b => b.status === k).length + ')']).sort((a, b) => a[0] === 'reading' ? -1 : 0), ['quotes', 'الاقتباسات']], tab, v => location.hash = '#/library/' + v));
  if (tab === 'quotes') { const qs = await Items.list({ type: 'quote' }); if (!qs.length) box.append(empty('❝', 'لا اقتباسات', 'افتح كتاباً وأضف اقتباساً')); for (const q of qs) { const b = books.find(x => x.id === q.parent_id); box.append(h('div', { class: 'card', style: { marginBottom: '10px' } }, h('div', { style: { whiteSpace: 'pre-wrap', fontSize: '17px' } }, '❝ ' + q.body + ' ❞'), h('div', { class: 'sm mut', style: { marginTop: '6px' } }, (b ? b.title : '') + (q.data.page ? ' · ص ' + q.data.page : '')))); } return; }
  const L = books.filter(b => b.status === tab);
  if (!L.length) box.append(empty('📚', 'لا كتب هنا', 'أضف كتاباً وتابع تقدمك واقتباساتك'));
  const g = h('div', { class: 'grid g2' }); box.append(g);
  for (const b of L) { const pc = b.data.pages ? Math.round(100 * (Number(b.data.page) || 0) / b.data.pages) : 0; g.append(h('a', { class: 'card', href: '#/library/book/' + b.id, style: { textDecoration: 'none', display: 'block' } }, h('div', { class: 'row' }, h('div', { style: { width: '46px', height: '64px', borderRadius: '8px', background: 'linear-gradient(135deg,var(--acc),var(--acc2))', display: 'grid', placeItems: 'center', fontSize: '22px', flex: 'none' } }, '📘'), h('div', { class: 'sp' }, h('div', { class: 'b' }, b.title), h('div', { class: 'sm mut' }, (b.data.author || '') + (b.data.category ? ' · ' + b.data.category : '')), b.data.rating ? h('div', { class: 'sm' }, '★'.repeat(b.data.rating)) : null)), b.status !== 'want' && b.data.pages ? h('div', { style: { marginTop: '10px' } }, h('div', { class: 'row xs mut' }, h('span', { class: 'sp' }, 'ص ' + (b.data.page || 0) + ' من ' + b.data.pages), pc + '%'), bar(pc)) : null)); }
};
async function bookDetail(box, id) {
  const b = await Items.get(id); const qs = await Items.list({ parent_id: id }); const pc = b.data.pages ? Math.round(100 * (Number(b.data.page) || 0) / b.data.pages) : 0;
  const pg = h('input', { class: 'in', type: 'number', value: b.data.page || 0, style: { width: '110px' }, 'aria-label': 'الصفحة الحالية' });
  box.append(h('a', { class: 'btn s', href: '#/library', style: { marginBottom: '10px' } }, '→ المكتبة'), h('div', { class: 'card stack' }, h('h3', null, '📘 ' + b.title, h('button', { class: 'more btn s', onclick: () => editBook(b) }, 'تعديل')), h('div', { class: 'sm mut' }, (b.data.author || '') + ' · ' + (BOOK_ST.find(s => s[0] === b.status) || [0, ''])[1]), b.data.pages ? h('div', null, h('div', { class: 'row sm' }, h('span', { class: 'sp' }, 'التقدم'), pc + '%'), bar(pc)) : null,
    h('div', { class: 'row wrap' }, h('span', { class: 'sm' }, 'وصلت إلى صفحة'), pg, h('button', { class: 'btn s p', onclick: async () => { const np = Number(pg.value) || 0; const delta = np - (Number(b.data.page) || 0); const o = { data: { ...b.data, page: np } }; if (b.status === 'want' && np > 0) o.status = 'reading'; if (b.data.pages && np >= b.data.pages) { o.status = 'done'; o.data.finished = today(); } await Items.upd(b.id, o); if (delta > 0) await Met.add({ date: today(), metric: 'reading', value: delta, ref: b.id, note: b.title }); toast(o.status === 'done' ? 'مبروك! أنهيت الكتاب 🎉' : 'تم تحديث التقدم ✅'); route(); } }, 'تحديث')),
    b.body ? h('p', { style: { whiteSpace: 'pre-wrap' } }, b.body) : null),
    h('div', { class: 'card', style: { marginTop: '12px' } }, h('h3', null, '❝ الاقتباسات والملاحظات', h('button', { class: 'more btn s', onclick: () => editItem({ title: 'اقتباس', fields: [{ k: 'body', l: 'النص', t: 'textarea', req: true }, { k: 'page', l: 'الصفحة', t: 'number' }, { k: 'title', l: 'تعليقي (اختياري)' }], base: { type: 'quote', section: 'library', parent_id: b.id }, onSave: route }) }, '+ اقتباس')), qs.length ? qs.map(q => h('div', { class: 'li', onclick: () => editItem({ title: 'اقتباس', fields: [{ k: 'body', l: 'النص', t: 'textarea', req: true }, { k: 'page', l: 'الصفحة', t: 'number' }, { k: 'title', l: 'تعليقي (اختياري)' }], row: q, onSave: route }) }, h('div', { class: 'body' }, h('div', { style: { whiteSpace: 'pre-wrap' } }, '❝ ' + q.body), h('div', { class: 'm' }, q.data.page ? 'ص ' + q.data.page : '', q.title || '')))) : empty('❝', 'لا اقتباسات بعد')));
}

/* ===== KNOWLEDGE + BUCKET ===== */
const NOTE_F = [{ k: 'title', l: 'العنوان', req: true }, { k: 'kind', l: 'النوع', t: 'select', o: [['note', '📝 ملاحظة'], ['link', '🔗 رابط'], ['source', '📚 مصدر'], ['idea', '💡 فكرة']] }, { k: 'url', l: 'الرابط (إن وجد)', t: 'url', ph: 'https://' }, { k: 'body', l: 'المحتوى', t: 'textarea' }, { k: 'tags', l: 'الوسوم', t: 'tags' }, { k: 'fav', l: '⭐ مفضلة', t: 'check' }];
function editNote(row, after) { return editItem({ title: row ? 'تعديل' : 'ملاحظة جديدة', fields: NOTE_F, row, base: { type: 'note', section: 'knowledge' }, onSave: after || refresh }); }
VIEWS.knowledge = async (box, arg) => {
  box.append(setTop('مركز المعرفة', h('button', { class: 'ib', 'aria-label': 'ملاحظة جديدة', onclick: () => editNote(null) }, '+')));
  const notes = await Items.list({ type: 'note' }); let filt = arg[0] || 'all';
  const tags = {}; notes.forEach(n => (n.tags || []).forEach(t => tags[t] = (tags[t] || 0) + 1));
  box.append(h('a', { class: 'card', href: '#/search', style: { display: 'block', textDecoration: 'none', marginBottom: '12px' } }, '🔍 ', h('b', null, 'البحث الشامل'), h('div', { class: 'sm mut' }, 'ابحث في كل الأقسام: المهام، المواعيد، المال، اليوميات، الحفظ، الكتب، الملاحظات…')));
  box.append(chips([['all', 'الكل'], ['fav', '⭐ المفضلة'], ['note', 'ملاحظات'], ['link', 'روابط'], ['source', 'مصادر'], ['idea', 'أفكار'], ...Object.keys(tags).slice(0, 15).map(t => ['#' + t, '#' + t])], filt, v => location.hash = '#/knowledge/' + encodeURIComponent(v)));
  filt = decodeURIComponent(filt);
  const L = notes.filter(n => filt === 'all' || (filt === 'fav' ? n.fav : filt.startsWith('#') ? (n.tags || []).includes(filt.slice(1)) : (n.data.kind || 'note') === filt));
  if (!L.length) box.append(empty('💡', 'لا شيء هنا', 'احفظ الملاحظات والروابط والمصادر ونظّمها بالوسوم'));
  const ic = { note: '📝', link: '🔗', source: '📚', idea: '💡' };
  for (const n of L) box.append(h('div', { class: 'li', onclick: () => editNote(n) }, h('span', { style: { fontSize: '20px' } }, ic[n.data.kind] || '📝'), h('div', { class: 'body' }, h('div', { class: 't' }, (n.fav ? '⭐ ' : '') + n.title), h('div', { class: 'm' }, ...(n.tags || []).map(t => h('span', { class: 'pill' }, '#' + t)), (n.body || '').slice(0, 80))), n.data.url ? h('a', { class: 'btn s', href: n.data.url, target: '_blank', rel: 'noopener', onclick: e => e.stopPropagation() }, 'فتح') : null));
};
VIEWS.bucket = async box => {
  const F = [{ k: 'title', l: 'ماذا تريد أن تجرّب أو تحقق؟', req: true }, { k: 'cat', l: 'التصنيف', t: 'select', o: ['تجربة', 'سفر', 'تعلّم', 'إنجاز', 'روحاني', 'مغامرة', 'أخرى'] }, { k: 'due', l: 'قبل تاريخ (اختياري)', t: 'date' }, { k: 'body', l: 'تفاصيل', t: 'textarea' }];
  box.append(setTop('أشياء أريد تحقيقها', h('button', { class: 'ib', 'aria-label': 'إضافة', onclick: () => editItem({ title: 'أمنية جديدة', fields: F, base: { type: 'bucket', section: 'bucket', status: 'open' }, onSave: refresh }) }, '+')));
  const L = await Items.list({ type: 'bucket' }); const done = L.filter(x => x.status === 'done').length;
  box.append(h('div', { class: 'card', style: { marginBottom: '12px' } }, h('div', { class: 'row' }, ring(L.length ? 100 * done / L.length : 0, 80), h('div', null, h('div', { class: 'b' }, done + ' من ' + L.length + ' تحققت'), h('div', { class: 'sm mut' }, 'قائمة الأشياء التي أريد تجربتها وتحقيقها')))));
  if (!L.length) box.append(empty('🌟', 'القائمة فارغة', 'أضف أول شيء تحلم بتجربته'));
  for (const x of L) box.append(h('div', { class: 'li' + (x.status === 'done' ? ' done' : '') }, h('button', { class: 'ck' + (x.status === 'done' ? ' on' : ''), onclick: async () => { await Items.upd(x.id, x.status === 'done' ? { status: 'open', done_at: null } : { status: 'done', done_at: Date.now() }); refresh(); } }, x.status === 'done' ? '✓' : ''), h('div', { class: 'body', onclick: () => editItem({ title: 'تعديل', fields: F, row: x, onSave: refresh }) }, h('div', { class: 't' }, x.title), h('div', { class: 'm' }, x.data.cat || '', x.due ? '📅 ' + fmtDate(x.due) : ''))));
};
