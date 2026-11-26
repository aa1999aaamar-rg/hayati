/* views: habits, money, health */
'use strict';
/* ===== HABITS ===== */
function editHabit(row, after) {
  return editItem({ title: row ? 'تعديل العادة' : 'عادة جديدة', row, base: { type: 'habit', section: 'habits', status: 'active' }, onSave: after, fields: [
    { k: 'title', l: 'العادة', req: true, ph: 'مثال: المشي ٢٠ دقيقة / ترك السكر' },
    { k: 'kind', l: 'النوع', t: 'select', o: [['build', '✅ بناء عادة جيدة'], ['quit', '🚫 الإقلاع عن عادة']], def: 'build' },
    { k: 'challenge', l: 'تحدٍّ', t: 'select', o: [['0', 'بدون تحدٍّ'], ['7', 'تحدي ٧ أيام'], ['30', 'تحدي ٣٠ يوماً'], ['90', 'تحدي ٩٠ يوماً']], def: '0' },
    { k: 'start_at', l: 'تاريخ البداية', t: 'date', def: today },
    { k: 'cue', l: 'المحفّز / الوقت المناسب', ph: 'مثال: بعد صلاة الفجر' },
    { k: 'body', l: 'لماذا؟ وخطتك العملية', t: 'textarea' }] });
}
VIEWS.habits = async (box, arg) => {
  box.append(setTop('العادات والانضباط', h('button', { class: 'ib', 'aria-label': 'عادة جديدة', onclick: () => editHabit(null, refresh) }, '+')));
  const [habits, logs] = await Promise.all([Items.list({ type: 'habit' }), HLog.list({ from: addD(today(), -120) })]);
  if (arg[0]) { const hb = habits.find(x => x.id === arg[0]); if (hb) return habitDetail(box, hb, logs); }
  const d = today(); const act = habits.filter(x => x.status !== 'archived');
  const doneToday = act.filter(hb => { const st = habitStats(hb, logs); return st.quit ? !st.todayRel : st.todayDone; }).length;
  box.append(h('div', { class: 'card', style: { marginBottom: '12px' } }, h('div', { class: 'row' }, ring(act.length ? 100 * doneToday / act.length : 0, 90), h('div', { class: 'sp' }, h('div', { class: 'b' }, 'انضباط اليوم'), h('div', { class: 'sm mut' }, doneToday + ' من ' + act.length + ' عادات على المسار'), h('div', { class: 'xs mut' }, 'عادات الإقلاع تُحسب ناجحة ما لم تسجّل انتكاسة اليوم')))));
  if (!act.length) box.append(empty('🔁', 'لا عادات بعد', 'ابدأ بعادة صغيرة جداً — دقيقتان تكفي للبداية'));
  for (const hb of act) {
    const st = habitStats(hb, logs);
    const dots = h('div', { class: 'dots7' }, ...Array.from({ length: 7 }, (_, i) => { const x = addD(d, i - 6); return h('i', { class: st.rel.has(x) ? 'rl' : (!st.quit && st.done.has(x)) || (st.quit && x >= (hb.start_at || '').slice(0, 10) && !st.rel.has(x)) ? 'on' : '', title: x }); }));
    box.append(h('div', { class: 'li' + (!st.quit && st.todayDone ? ' done' : '') },
      st.quit ? h('button', { class: 'btn s d', onclick: e => { e.stopPropagation(); relapse(hb); } }, 'انتكاسة') : h('button', { class: 'ck' + (st.todayDone ? ' on' : ''), 'aria-label': 'تم اليوم', onclick: async e => { e.stopPropagation(); await toggleHabit(hb, logs); refresh(); } }, st.todayDone ? '✓' : ''),
      h('div', { class: 'body', onclick: () => location.hash = '#/habits/' + hb.id }, h('div', { class: 't' }, (st.quit ? '🚫 ' : '') + hb.title), h('div', { class: 'm' }, st.quit ? '🛡️ ' + st.streak + ' يوم نظيف' : '🔥 ' + st.streak + ' متتالي', st.ch ? h('span', { class: 'pill' }, 'تحدي ' + st.ch + ': ' + st.chDone + '/' + st.ch) : null), dots)));
  }
};
function relapse(hb) {
  const fm = form([{ k: 'date', l: 'التاريخ', t: 'date', def: today }, { k: 'trigger', l: 'المحفّز (ماذا سبقها؟)', t: 'select', o: ['ملل', 'توتر', 'وحدة', 'تعب', 'سهر', 'أصدقاء', 'الجوال', 'جوع', 'أخرى'] }, { k: 'note', l: 'ماذا ستفعل بشكل مختلف؟', t: 'textarea' }]);
  const s = sheet('تسجيل انتكاسة — ' + hb.title, h('div', null, h('p', { class: 'sm mut' }, 'لا بأس — التسجيل الصادق يكشف المحفزات. العدّاد يبدأ من جديد.'), fm.el), [h('button', { class: 'btn p', onclick: async () => { const v = fm.values(); await HLog.add({ habit_id: hb.id, date: v.date, kind: 'relapse', value: 1, trigger: v.trigger, note: v.note }); s.close(); toast('سُجّلت. ابدأ من جديد 💪'); refresh(); } }, 'تسجيل')]);
}
function habitDetail(box, hb, logs) {
  const st = habitStats(hb, logs); const d = today(); const mine = logs.filter(l => l.habit_id === hb.id);
  box.append(h('a', { class: 'btn s', href: '#/habits', style: { marginBottom: '10px' } }, '→ كل العادات'));
  const heat = h('div', { class: 'heat' }); for (let i = 89; i >= 0; i--) { const x = addD(d, -i); heat.append(h('i', { class: st.rel.has(x) ? 'rl' : st.done.has(x) ? 'on' : '', title: x })); }
  const trig = {}; mine.filter(l => l.kind === 'relapse').forEach(l => trig[l.trigger || 'أخرى'] = (trig[l.trigger || 'أخرى'] || 0) + 1);
  box.append(h('div', { class: 'card stack' }, h('h3', null, (st.quit ? '🚫 ' : '🔁 ') + hb.title), h('div', { class: 'kpis' }, h('div', { class: 'kpi' }, h('div', { class: 'v' }, num(st.streak)), h('div', { class: 'l' }, st.quit ? 'يوم نظيف' : 'يوم متتالي')), h('div', { class: 'kpi' }, h('div', { class: 'v' }, num(st.quit ? st.rel.size : st.done.size)), h('div', { class: 'l' }, st.quit ? 'انتكاسة مسجلة' : 'يوم إنجاز')), st.ch ? h('div', { class: 'kpi' }, h('div', { class: 'v' }, st.chDone + '/' + st.ch), h('div', { class: 'l' }, 'التحدي')) : null),
    st.ch ? bar(100 * st.chDone / st.ch) : null, h('div', { class: 'sm mut' }, 'آخر ٩٠ يوماً (اضغط يوماً لتسجيله/إلغائه)'), heat, hb.data && hb.data.cue ? h('div', { class: 'sm' }, '⏰ المحفّز: ' + hb.data.cue) : null, hb.body ? h('p', { style: { whiteSpace: 'pre-wrap' } }, hb.body) : null,
    Object.keys(trig).length ? h('div', null, h('div', { class: 'b sm' }, 'أكثر المحفزات:'), ...Object.entries(trig).sort((a, b) => b[1] - a[1]).map(([k, v]) => h('span', { class: 'pill', style: { margin: '3px' } }, k + ' × ' + v))) : null,
    h('div', { class: 'row wrap' }, st.quit ? h('button', { class: 'btn d', onclick: () => relapse(hb) }, 'تسجيل انتكاسة') : h('button', { class: 'btn p', onclick: async () => { await toggleHabit(hb, logs); refresh(); } }, st.todayDone ? 'إلغاء إنجاز اليوم' : '✓ أنجزتها اليوم'), h('button', { class: 'btn', onclick: () => editHabit(hb, () => location.hash = '#/habits') }, 'تعديل'), h('button', { class: 'btn', onclick: async () => { await Items.upd(hb.id, { status: hb.status === 'archived' ? 'active' : 'archived' }); location.hash = '#/habits'; } }, 'أرشفة'))));
  $$('i', heat).forEach((el, i) => { if (st.quit) return; el.style.cursor = 'pointer'; el.addEventListener('click', async () => { await toggleHabit(hb, logs, el.title); refresh(); }); });
  const lg = mine.filter(l => l.kind === 'relapse' || l.note);
  box.append(h('div', { class: 'card', style: { marginTop: '12px' } }, h('h3', null, '📒 سجل الانتكاسات والملاحظات'), lg.length ? lg.map(l => h('div', { class: 'li' }, h('span', null, l.kind === 'relapse' ? '⚠️' : '📝'), h('div', { class: 'body' }, h('div', { class: 't' }, (l.trigger || '') + (l.note ? ' — ' + l.note : '')), h('div', { class: 'm' }, fmtDate(l.date))), h('button', { class: 'btn s', 'aria-label': 'حذف', onclick: async () => { await HLog.del(l.id); refresh(); } }, '✕'))) : empty('📒', 'لا سجلات', st.quit ? 'سجّل الانتكاسات لتكتشف محفزاتك' : '')));
}

/* ===== MONEY ===== */
const CATS_OUT = ['طعام', 'مطاعم ومقاهي', 'مواصلات ووقود', 'سكن', 'فواتير', 'اشتراكات', 'تسوق', 'صحة', 'تعليم', 'ترفيه', 'هدايا', 'صدقة', 'عائلة', 'ادخار', 'سداد دين', 'أخرى'];
const CATS_IN = ['راتب', 'مكافأة', 'عمل حر', 'هدية', 'استرداد', 'أخرى'];
const COLORS = ['#7c5cff', '#22c3a6', '#ffc35c', '#ff6b81', '#56ccf2', '#a3e635', '#e05297', '#f2994a', '#9b51e0', '#2f80ed', '#27ae60', '#eb5757', '#bdbdbd'];
function editTx(row, kind, after, preset = {}) {
  kind = row ? row.kind : kind; let k = kind;
  const catSel = () => (k === 'in' ? CATS_IN : CATS_OUT);
  const wrap = h('div');
  const build = () => {
    const fm = form([{ k: 'amount', l: 'المبلغ', t: 'number', req: true, min: 0 }, { k: 'category', l: 'التصنيف', t: 'select', o: catSel() }, { k: 'date', l: 'التاريخ', t: 'date', def: today }, { k: 'note', l: 'ملاحظة', ph: 'مثال: غداء مع الأهل' }], row ? { data: row, ...row } : { data: preset });
    // form reads data.* for non-top keys
    return fm;
  };
  let fm = build();
  const sg = seg([['out', '💸 مصروف'], ['in', '💵 دخل']], k, v => { const vals = fm.values(); k = v; fm = build(); fm.input('amount').value = vals.amount ?? ''; fm.input('date').value = vals.date; fm.input('note').value = vals.note || ''; wrap.replaceChildren(fm.el); });
  wrap.append(fm.el);
  const s = sheet(row ? 'تعديل العملية' : 'عملية جديدة', h('div', null, sg, h('div', { style: { height: '12px' } }), wrap), [
    h('button', { class: 'btn p', onclick: async () => { if (!fm.validate()) return; const v = fm.values(); if (!(v.amount > 0)) { toast('أدخل مبلغاً صحيحاً'); return; } const o = { kind: k, amount: v.amount, category: v.category, date: v.date, note: v.note, item_id: preset.item_id || (row && row.item_id) || null }; row ? await Tx.upd(row.id, o) : await Tx.add(o); s.close(); toast('تم الحفظ ✅'); after && after(); } }, row ? 'حفظ' : 'إضافة'),
    row ? h('button', { class: 'btn d', onclick: async () => { if (await confirmBox('حذف العملية؟')) { await Tx.del(row.id); s.close(); after && after(); } } }, 'حذف') : null]);
}
function donut(parts, size = 170) {
  const tot = parts.reduce((a, p) => a + p.v, 0) || 1; let acc = 0; const r = size / 2 - 16, c = 2 * Math.PI * r;
  const segs = parts.map((p, i) => { const len = c * p.v / tot; const s = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${COLORS[i % COLORS.length]}" stroke-width="22" stroke-dasharray="${len} ${c - len}" stroke-dashoffset="${-acc}"/>`; acc += len; return s; }).join('');
  const w = h('div', { style: { position: 'relative', width: size + 'px', height: size + 'px', flex: 'none' } }); w.innerHTML = `<svg width="${size}" height="${size}" style="transform:rotate(-90deg)"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="rgba(127,127,160,.15)" stroke-width="22"/>${segs}</svg>`; return w;
}
function bars(vals, labels, hgt = 120, color = 'var(--acc)', fmt = num) {
  const mx = Math.max(1, ...vals); const n = vals.length; const W = 100 / n;
  const w = h('div', { style: { width: '100%' } });
  w.innerHTML = `<svg viewBox="0 0 ${n * 10} ${hgt}" preserveAspectRatio="none" style="width:100%;height:${hgt}px">${vals.map((v, i) => `<rect x="${i * 10 + 1.5}" y="${hgt - 4 - (hgt - 18) * v / mx}" width="7" height="${(hgt - 18) * v / mx + 0.5}" rx="2" fill="${color}" opacity="${v ? 0.9 : 0.25}"><title>${esc(labels[i])}: ${esc(fmt(v))}</title></rect>`).join('')}</svg>`;
  return w;
}
function lineChart(points, hgt = 130) {
  if (points.length < 2) return h('div', { class: 'sm mut' }, 'سجّل قيمتين على الأقل لرسم المنحنى');
  const ys = points.map(p => p.v); const mn = Math.min(...ys), mx = Math.max(...ys); const rg = mx - mn || 1; const W = 300;
  const pts = points.map((p, i) => [W - (i * W / (points.length - 1)), hgt - 14 - (hgt - 30) * (p.v - mn) / rg]);
  const w = h('div'); w.innerHTML = `<svg viewBox="0 0 ${W} ${hgt}" style="width:100%;height:${hgt}px"><polyline fill="none" stroke="var(--acc)" stroke-width="2.5" stroke-linejoin="round" points="${pts.map(p => p.join(',')).join(' ')}"/>${pts.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="3.5" fill="var(--acc2)"><title>${esc(points[i].l)}: ${points[i].v}</title></circle>`).join('')}<text x="${W - 2}" y="12" font-size="11" fill="currentColor" opacity=".6" text-anchor="end">${num(mx)}</text><text x="${W - 2}" y="${hgt - 2}" font-size="11" fill="currentColor" opacity=".6" text-anchor="end">${num(mn)}</text></svg>`; return w;
}
VIEWS.money = async (box, arg) => {
  const tab = arg[0] || 'overview';
  box.append(setTop('المال', h('button', { class: 'ib', 'aria-label': 'عملية جديدة', onclick: () => editTx(null, 'out', refresh) }, '+')));
  box.append(chips([['overview', 'نظرة عامة'], ['tx', 'العمليات'], ['budget', 'الميزانية'], ['bills', 'الفواتير والاشتراكات'], ['savings', 'الادخار'], ['debts', 'الديون']], tab, v => location.hash = '#/money/' + v));
  const body = h('div'); box.append(body);
  const mKey = LS.get('moneyMonth', today().slice(0, 7));
  const monthNav = (onChange) => { let mk = mKey; const lab = h('div', { class: 'sp c b' }); const setL = () => lab.textContent = GMONTH.format(parseD(mk + '-01')); setL(); const mv = n => { const d = parseD(mk + '-01'); d.setMonth(d.getMonth() + n); mk = ymd(d).slice(0, 7); LS.set('moneyMonth', mk); setL(); onChange(mk); }; return h('div', { class: 'row', style: { marginBottom: '12px' } }, h('button', { class: 'ib', 'aria-label': 'الشهر السابق', onclick: () => mv(-1) }, '›'), lab, h('button', { class: 'ib', 'aria-label': 'الشهر التالي', onclick: () => mv(1) }, '‹')); };
  const monthRange = mk => { const d = parseD(mk + '-01'); const e = new Date(d.getFullYear(), d.getMonth() + 1, 0); return [mk + '-01', ymd(e)]; };
  if (tab === 'overview' || tab === 'budget') {
    const inner = h('div');
    const draw = async mk => {
      const [from, to] = monthRange(mk); const pd = parseD(from); pd.setMonth(pd.getMonth() - 1); const [pf, pt] = monthRange(ymd(pd).slice(0, 7));
      const [txs, prev] = await Promise.all([Tx.list({ from, to }), Tx.list({ from: pf, to: pt })]);
      const inc = txs.filter(t => t.kind === 'in').reduce((a, t) => a + t.amount, 0), out = txs.filter(t => t.kind === 'out').reduce((a, t) => a + t.amount, 0);
      const pout = prev.filter(t => t.kind === 'out').reduce((a, t) => a + t.amount, 0);
      const byCat = {}; txs.filter(t => t.kind === 'out').forEach(t => byCat[t.category || 'أخرى'] = (byCat[t.category || 'أخرى'] || 0) + t.amount);
      const parts = Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ k, v }));
      const B = S.settings.budget || {}; const btot = Number(B.total) || 0;
      inner.replaceChildren();
      if (tab === 'overview') {
        const days = new Date(parseD(from).getFullYear(), parseD(from).getMonth() + 1, 0).getDate(); const daily = Array(days).fill(0); txs.filter(t => t.kind === 'out').forEach(t => daily[Number(t.date.slice(8, 10)) - 1] += t.amount);
        inner.append(h('div', { class: 'kpis', style: { marginBottom: '12px' } }, h('div', { class: 'kpi' }, h('div', { class: 'v', style: { color: 'var(--ok)' } }, money(inc)), h('div', { class: 'l' }, 'الدخل')), h('div', { class: 'kpi' }, h('div', { class: 'v', style: { color: 'var(--bad)' } }, money(out)), h('div', { class: 'l' }, 'المصروف')), h('div', { class: 'kpi' }, h('div', { class: 'v' }, money(inc - out)), h('div', { class: 'l' }, 'الصافي')), h('div', { class: 'kpi' }, h('div', { class: 'v' }, pout ? (out >= pout ? '↑ ' : '↓ ') + num(Math.abs(Math.round(100 * (out - pout) / pout))) + '%' : '—'), h('div', { class: 'l' }, 'مقارنة بالشهر السابق'))),
          btot ? h('div', { class: 'card', style: { marginBottom: '12px' } }, h('h3', null, '🎯 الميزانية الشهرية', h('span', { class: 'more' }, money(out) + ' / ' + money(btot))), bar(100 * out / btot, out > btot), h('div', { class: 'sm mut', style: { marginTop: '6px' } }, out > btot ? 'تجاوزت الميزانية بـ ' + money(out - btot) : 'المتبقي ' + money(btot - out))) : h('div', { class: 'hint', style: { marginBottom: '12px' } }, 'لم تحدد ميزانية شهرية بعد — ', h('a', { href: '#/money/budget' }, 'حدّدها الآن')),
          h('div', { class: 'grid g2' }, h('div', { class: 'card' }, h('h3', null, '🍩 المصروف حسب التصنيف'), parts.length ? h('div', { class: 'row wrap' }, donut(parts), h('div', { class: 'sp', style: { minWidth: '150px' } }, ...parts.slice(0, 8).map((p, i) => h('div', { class: 'row sm', style: { marginBottom: '4px' } }, h('i', { style: { width: '10px', height: '10px', borderRadius: '3px', background: COLORS[i % COLORS.length], flex: 'none' } }), h('span', { class: 'sp' }, p.k), h('b', null, num(Math.round(100 * p.v / out)) + '%'))))) : empty('🍩', 'لا مصروفات هذا الشهر')),
            h('div', { class: 'card' }, h('h3', null, '📊 المصروف اليومي'), bars(daily, daily.map((_, i) => from.slice(0, 8) + pad(i + 1)), 140, 'var(--acc)', money), h('div', { class: 'row xs mut' }, h('span', null, '١'), h('span', { class: 'sp' }), h('span', null, String(days))))));
      } else {
        const fm = form([{ k: 'total', l: 'ميزانية الشهر الكلية', t: 'number', def: B.total || '' }, ...CATS_OUT.slice(0, 12).map(c => ({ k: 'c_' + c, l: 'حد «' + c + '» (اختياري)', t: 'number', def: (B.cats || {})[c] || '' }))]);
        const rows = CATS_OUT.map(c => ({ c, lim: Number((B.cats || {})[c]) || 0, sp: byCat[c] || 0 })).filter(r => r.lim || r.sp);
        inner.append(h('div', { class: 'card', style: { marginBottom: '12px' } }, h('h3', null, 'الصرف مقابل الميزانية'), btot ? h('div', { style: { marginBottom: '10px' } }, h('div', { class: 'row sm' }, h('b', { class: 'sp' }, 'الإجمالي'), money(out) + ' / ' + money(btot)), bar(100 * out / btot, out > btot)) : null,
          ...rows.map(r => h('div', { style: { marginBottom: '8px' } }, h('div', { class: 'row sm' }, h('span', { class: 'sp' }, r.c), money(r.sp) + (r.lim ? ' / ' + money(r.lim) : '')), r.lim ? bar(100 * r.sp / r.lim, r.sp > r.lim) : null)), !rows.length && !btot ? empty('🎯', 'حدّد ميزانيتك بالأسفل') : null),
          h('div', { class: 'card' }, h('h3', null, '✏️ تعديل الميزانية (تتكرر كل شهر)'), fm.el, h('button', { class: 'btn p', onclick: async () => { const v = fm.values(); const cats = {}; CATS_OUT.slice(0, 12).forEach(c => { if (v['c_' + c]) cats[c] = v['c_' + c]; }); await saveSettings({ budget: { total: v.total || 0, cats } }); toast('حُفظت الميزانية ✅'); draw(mk); } }, 'حفظ الميزانية')));
      }
    };
    body.append(monthNav(draw), inner); await draw(mKey); return;
  }
  if (tab === 'tx') {
    const inner = h('div'); let filt = 'all'; const q = h('input', { class: 'in', placeholder: 'ابحث في الملاحظات والتصنيفات…' });
    let txs = [];
    const drawL = () => { const f = q.value.trim(); let L = txs.filter(t => (filt === 'all' || t.kind === filt) && (!f || ((t.note || '') + ' ' + (t.category || '')).includes(f))); const groups = {}; L.forEach(t => (groups[t.date] = groups[t.date] || []).push(t));
      inner.replaceChildren(...(L.length ? Object.keys(groups).sort().reverse().map(dt => h('div', null, h('div', { class: 'sm mut', style: { margin: '10px 4px 6px' } }, fmtDate(dt) + ' · ' + relDay(dt)), ...groups[dt].map(t => h('div', { class: 'li', onclick: () => editTx(t, t.kind, () => draw(LS.get('moneyMonth', today().slice(0, 7)))) }, h('span', { style: { fontSize: '20px' } }, t.kind === 'in' ? '💵' : '💸'), h('div', { class: 'body' }, h('div', { class: 't' }, t.note || t.category), h('div', { class: 'm' }, t.category)), h('b', { style: { color: t.kind === 'in' ? 'var(--ok)' : 'var(--bad)' } }, (t.kind === 'in' ? '+' : '−') + money(t.amount)))))) : [empty('💸', 'لا عمليات', 'سجّل مصروفاتك ودخلك لترى التحليل')])); };
    const draw = async mk => { const [from, to] = monthRange(mk); txs = await Tx.list({ from, to }); drawL(); };
    q.addEventListener('input', drawL);
    body.append(monthNav(draw), h('div', { class: 'row', style: { marginBottom: '10px' } }, h('div', { class: 'srch sp', style: { margin: 0 } }, q), h('button', { class: 'btn p', onclick: () => editTx(null, 'out', () => draw(LS.get('moneyMonth', today().slice(0, 7)))) }, '+')), seg([['all', 'الكل'], ['out', 'مصروف'], ['in', 'دخل']], 'all', v => { filt = v; drawL(); }), inner);
    await draw(mKey); return;
  }
  if (tab === 'bills') {
    const bills = await Items.list({ type: 'bill' }); const d = today();
    const monthly = bills.reduce((a, b) => a + (b.repeat === 'monthly' ? Number(b.data.amount) || 0 : b.repeat === 'yearly' ? (Number(b.data.amount) || 0) / 12 : 0), 0);
    body.append(h('div', { class: 'row', style: { marginBottom: '12px' } }, h('div', { class: 'kpi sp' }, h('div', { class: 'v' }, money(Math.round(monthly))), h('div', { class: 'l' }, 'التزامات شهرية متكررة')), h('button', { class: 'btn p', onclick: () => editBill(null) }, '+ فاتورة/اشتراك')));
    if (!bills.length) body.append(empty('🧾', 'لا فواتير أو اشتراكات', 'أضف الكهرباء، الجوال، الإنترنت، الاشتراكات… وستصلك تذكيرات قبل الاستحقاق'));
    for (const b of bills.sort((a, c) => (a.due || '9').localeCompare(c.due || '9'))) body.append(h('div', { class: 'li', onclick: () => editBill(b) }, h('span', { style: { fontSize: '20px' } }, b.data.kind === 'sub' ? '🔄' : '🧾'), h('div', { class: 'body' }, h('div', { class: 't' }, b.title), h('div', { class: 'm' }, money(b.data.amount), b.due ? h('span', { class: 'pill' + (b.due < d ? ' r' : b.due <= addD(d, 3) ? ' y' : '') }, '📅 ' + fmtDate(b.due) + ' · ' + relDay(b.due)) : null, b.repeat ? h('span', { class: 'pill' }, (REPEAT_OPTS.find(r => r[0] === b.repeat) || [0, ''])[1]) : null, b.remind_at ? '🔔' : '')), h('button', { class: 'btn s p', onclick: e => { e.stopPropagation(); payBill(b); } }, 'دفعت')));
    return;
  }
  if (tab === 'savings') {
    const sv = await Items.list({ type: 'saving' });
    body.append(h('button', { class: 'btn p', style: { marginBottom: '12px' }, onclick: () => editItem({ title: 'هدف ادخار', fields: SAVING_F, base: { type: 'saving', section: 'money', status: 'active' }, onSave: refresh }) }, '+ هدف ادخار / شراء'));
    if (!sv.length) body.append(empty('🐷', 'لا أهداف ادخار', 'مثال: جوال جديد، سفر، صندوق طوارئ'));
    const g = h('div', { class: 'grid g2' }); body.append(g);
    for (const s of sv) { const t = Number(s.data.target) || 0, v = Number(s.data.saved) || 0; g.append(h('div', { class: 'card' }, h('h3', null, '🐷 ' + s.title, h('button', { class: 'more btn s', onclick: () => editItem({ title: 'تعديل', fields: SAVING_F, row: s, onSave: refresh }) }, 'تعديل')), h('div', { class: 'row sm' }, h('b', { class: 'sp' }, money(v)), 'من ' + money(t)), bar(t ? 100 * v / t : 0), s.due ? h('div', { class: 'xs mut', style: { marginTop: '6px' } }, '📅 ' + fmtDate(s.due) + (t > v && s.due > today() ? ' · تحتاج ' + money(Math.ceil((t - v) / Math.max(1, daysBetween(today(), s.due) / 30))) + ' شهرياً' : '')) : null, h('div', { class: 'row', style: { marginTop: '10px' } }, h('button', { class: 'btn s p', onclick: () => deposit(s, 1) }, '+ إيداع'), h('button', { class: 'btn s', onclick: () => deposit(s, -1) }, '− سحب')))); }
    return;
  }
  if (tab === 'debts') {
    const ds = await Items.list({ type: 'debt' });
    const owe = ds.filter(x => x.data.dir === 'owe' && x.status !== 'done').reduce((a, x) => a + (Number(x.data.amount) - Number(x.data.paid || 0)), 0), lent = ds.filter(x => x.data.dir === 'lent' && x.status !== 'done').reduce((a, x) => a + (Number(x.data.amount) - Number(x.data.paid || 0)), 0);
    body.append(h('div', { class: 'kpis', style: { marginBottom: '12px' } }, h('div', { class: 'kpi' }, h('div', { class: 'v', style: { color: 'var(--bad)' } }, money(owe)), h('div', { class: 'l' }, 'عليّ')), h('div', { class: 'kpi' }, h('div', { class: 'v', style: { color: 'var(--ok)' } }, money(lent)), h('div', { class: 'l' }, 'لي عند الآخرين'))), h('button', { class: 'btn p', style: { marginBottom: '12px' }, onclick: () => editItem({ title: 'دين جديد', fields: DEBT_F, base: { type: 'debt', section: 'money', status: 'open' }, onSave: refresh }) }, '+ دين'));
    if (!ds.length) body.append(empty('🤝', 'لا ديون مسجلة', 'سجّل ما عليك وما لك لتتابع السداد'));
    for (const x of ds) { const rem = Number(x.data.amount) - Number(x.data.paid || 0); body.append(h('div', { class: 'li' + (x.status === 'done' ? ' done' : ''), onclick: () => editItem({ title: 'تعديل الدين', fields: DEBT_F, row: x, onSave: refresh }) }, h('span', { style: { fontSize: '20px' } }, x.data.dir === 'owe' ? '🔻' : '🔺'), h('div', { class: 'body' }, h('div', { class: 't' }, x.title + (x.data.person ? ' — ' + x.data.person : '')), h('div', { class: 'm' }, 'المتبقي ' + money(rem) + ' من ' + money(x.data.amount), x.due ? '· 📅 ' + fmtDate(x.due) : ''), bar(100 * Number(x.data.paid || 0) / (Number(x.data.amount) || 1))), x.status !== 'done' ? h('button', { class: 'btn s', onclick: e => { e.stopPropagation(); payDebt(x); } }, 'سداد') : null)); }
  }
};
const SAVING_F = [{ k: 'title', l: 'الهدف', req: true }, { k: 'target', l: 'المبلغ المستهدف', t: 'number', req: true }, { k: 'saved', l: 'المدّخر حالياً', t: 'number', def: 0 }, { k: 'due', l: 'التاريخ المستهدف', t: 'date' }, { k: 'body', l: 'ملاحظات', t: 'textarea' }];
const DEBT_F = [{ k: 'title', l: 'الوصف', req: true }, { k: 'dir', l: 'النوع', t: 'select', o: [['owe', 'دين عليّ'], ['lent', 'دين لي']] }, { k: 'person', l: 'الشخص/الجهة' }, { k: 'amount', l: 'المبلغ', t: 'number', req: true }, { k: 'paid', l: 'المسدّد', t: 'number', def: 0 }, { k: 'due', l: 'موعد السداد', t: 'date' }, { k: 'body', l: 'ملاحظات', t: 'textarea' }];
function deposit(s, sign) { const fm = form([{ k: 'a', l: 'المبلغ', t: 'number', req: true }, { k: 'tx', l: 'سجّلها كعملية في المصروفات (تصنيف ادخار)', t: 'check', def: sign > 0 ? 1 : 0 }]); const sh = sheet(sign > 0 ? 'إيداع في «' + s.title + '»' : 'سحب من «' + s.title + '»', fm.el, [h('button', { class: 'btn p', onclick: async () => { const v = fm.values(); if (!(v.a > 0)) return; await Items.upd(s.id, { data: { ...s.data, saved: Math.max(0, (Number(s.data.saved) || 0) + sign * v.a) } }); if (v.tx) await Tx.add({ kind: sign > 0 ? 'out' : 'in', amount: v.a, category: sign > 0 ? 'ادخار' : 'أخرى', note: (sign > 0 ? 'إيداع: ' : 'سحب: ') + s.title, date: today(), item_id: s.id }); sh.close(); toast('تم ✅'); refresh(); } }, 'تأكيد')]); }
function payDebt(x) { const rem = Number(x.data.amount) - Number(x.data.paid || 0); const fm = form([{ k: 'a', l: 'مبلغ السداد', t: 'number', def: rem, req: true }, { k: 'tx', l: 'سجّلها كعملية مالية', t: 'check', def: 1 }]); const sh = sheet('سداد — ' + x.title, fm.el, [h('button', { class: 'btn p', onclick: async () => { const v = fm.values(); if (!(v.a > 0)) return; const paid = Math.min(Number(x.data.amount), Number(x.data.paid || 0) + v.a); await Items.upd(x.id, { data: { ...x.data, paid }, status: paid >= Number(x.data.amount) ? 'done' : 'open' }); if (v.tx) await Tx.add({ kind: x.data.dir === 'owe' ? 'out' : 'in', amount: v.a, category: x.data.dir === 'owe' ? 'سداد دين' : 'أخرى', note: 'سداد: ' + x.title, date: today(), item_id: x.id }); sh.close(); toast('تم ✅'); refresh(); } }, 'تأكيد')]); }
function editBill(row) {
  const fm = form([{ k: 'title', l: 'الاسم', req: true, ph: 'مثال: فاتورة الكهرباء' }, { k: 'kind', l: 'النوع', t: 'select', o: [['bill', 'فاتورة'], ['sub', 'اشتراك']] }, { k: 'amount', l: 'المبلغ', t: 'number', req: true }, { k: 'category', l: 'التصنيف', t: 'select', o: CATS_OUT, def: 'فواتير' }, { k: 'due', l: 'تاريخ الاستحقاق القادم', t: 'date', req: true, def: today }, { k: 'repeat', l: 'التكرار', t: 'select', o: [['monthly', 'شهرياً'], ['yearly', 'سنوياً'], ['weekly', 'أسبوعياً'], ['', 'مرة واحدة']], def: 'monthly' }, { k: 'remDays', l: 'التذكير', t: 'select', o: [['none', 'بدون'], ['0', 'يوم الاستحقاق ٩ صباحاً'], ['1', 'قبل يوم'], ['3', 'قبل ٣ أيام'], ['7', 'قبل أسبوع']], def: '1' }], row);
  const s = sheet(row ? 'تعديل' : 'فاتورة / اشتراك', fm.el, [h('button', { class: 'btn p', onclick: async () => { if (!fm.validate()) return; const v = fm.values(); const o = toItem({ title: v.title, due: v.due, repeat: v.repeat || null, kind: v.kind, amount: v.amount, category: v.category, remDays: v.remDays }, row ? { data: row.data } : { type: 'bill', section: 'money', status: 'active' }); o.remind_at = v.remDays === 'none' ? null : remindAt(v.due + 'T09:00', Number(v.remDays) * 1440); row ? await Items.upd(row.id, o) : await Items.add(o); s.close(); toast('تم الحفظ ✅'); refresh(); } }, row ? 'حفظ' : 'إضافة'), row ? h('button', { class: 'btn d', onclick: async () => { if (await confirmBox('حذف؟')) { await Items.del(row.id); s.close(); refresh(); } } }, 'حذف') : null]);
}
async function payBill(b) {
  await Tx.add({ kind: 'out', amount: Number(b.data.amount) || 0, category: b.data.category || 'فواتير', note: b.title, date: today(), item_id: b.id });
  if (b.repeat && b.due) { const d = parseD(b.due); if (b.repeat === 'monthly') d.setMonth(d.getMonth() + 1); else if (b.repeat === 'yearly') d.setFullYear(d.getFullYear() + 1); else d.setDate(d.getDate() + 7); const nd = ymd(d); await Items.upd(b.id, { due: nd, remind_at: b.data.remDays && b.data.remDays !== 'none' ? remindAt(nd + 'T09:00', Number(b.data.remDays) * 1440) : null }); toast('سُجّل الدفع ✅ الاستحقاق القادم ' + fmtDate(nd)); }
  else { await Items.upd(b.id, { status: 'archived', remind_at: null }); toast('سُجّل الدفع ✅'); }
  refresh();
}

/* ===== HEALTH ===== */
const H_METRICS = [['sleep', 'النوم', 'ساعة', '😴'], ['weight', 'الوزن', 'كجم', '⚖️'], ['water', 'الماء', 'كوب', '💧'], ['exercise', 'الرياضة', 'دقيقة', '🏋️'], ['walk', 'المشي', 'دقيقة', '🚶'], ['mood', 'المزاج', '/٥', '🙂'], ['energy', 'الطاقة', '/٥', '⚡'], ['waist', 'محيط الخصر', 'سم', '📏']];
VIEWS.health = async (box, arg) => {
  const tab = arg[0] || 'today';
  box.append(setTop('الصحة والجسم'));
  box.append(chips([['today', 'اليوم'], ['trends', 'التطور'], ['meds', 'الأدوية والمواعيد']], tab, v => location.hash = '#/health/' + v));
  const d = today();
  if (tab === 'today') {
    const mets = await Met.list({ date: d }); const val = k => { const r = mets.find(m => m.metric === k); return r ? r.value : ''; };
    const fm = form(H_METRICS.map(([k, l, u]) => ({ k, l: l + ' (' + u + ')', t: 'number', def: val(k), min: 0 })));
    box.append(h('div', { class: 'card' }, h('h3', null, '📋 سجل اليوم — ' + fmtDate(d)), h('div', { class: 'two' }, ...fm.el.children), h('button', { class: 'btn p w', onclick: async () => { const v = fm.values(); for (const [k] of H_METRICS) { const cur = val(k); if (v[k] !== null && String(v[k]) !== String(cur)) await setMetric(k, v[k]); } toast('حُفظ سجل اليوم ✅'); refresh(); } }, 'حفظ')));
    const ht = Number(S.settings.height) || 0; const wt = Number(val('weight')) || 0;
    if (ht && wt) { const bmi = wt / Math.pow(ht / 100, 2); box.append(h('div', { class: 'card', style: { marginTop: '12px' } }, h('h3', null, '📐 مؤشر كتلة الجسم'), h('div', { class: 'big' }, num(Math.round(bmi * 10) / 10)), h('div', { class: 'sm mut' }, bmi < 18.5 ? 'أقل من الطبيعي' : bmi < 25 ? 'طبيعي' : bmi < 30 ? 'زيادة وزن' : 'سمنة', ' — حسب طولك ' + ht + ' سم (يُعدّل من الإعدادات)'))); }
    else box.append(h('div', { class: 'hint', style: { marginTop: '12px' } }, 'أدخل طولك في ', h('a', { href: '#/settings' }, 'الإعدادات'), ' ليُحسب مؤشر كتلة الجسم.'));
    return;
  }
  if (tab === 'trends') {
    const rows = await Met.list({ from: addD(d, -60) }); const g = h('div', { class: 'grid g2' }); box.append(g);
    for (const [k, l, u, ic] of H_METRICS) {
      const pts = rows.filter(r => r.metric === k).sort((a, b) => b.date.localeCompare(a.date)).map(r => ({ v: Number(r.value), l: r.date }));
      if (!pts.length) continue; const avg = pts.slice(0, 7).reduce((a, p) => a + p.v, 0) / Math.min(7, pts.length);
      g.append(h('div', { class: 'card' }, h('h3', null, ic + ' ' + l, h('span', { class: 'more' }, 'متوسط آخر ٧: ' + num(Math.round(avg * 10) / 10) + ' ' + u)), k === 'weight' || k === 'waist' ? lineChart(pts.slice(0, 30)) : bars(Array.from({ length: 14 }, (_, i) => { const x = addD(d, i - 13); const r = pts.find(p => p.l === x); return r ? r.v : 0; }), Array.from({ length: 14 }, (_, i) => addD(d, i - 13)), 110)));
    }
    if (!g.children.length) box.append(empty('📈', 'لا بيانات بعد', 'سجّل نومك ووزنك ومائك يومياً لترى التطور'));
    const hist = rows.slice(0, 40); if (hist.length) box.append(h('div', { class: 'card', style: { marginTop: '12px' } }, h('h3', null, '🗂️ آخر السجلات'), ...hist.filter(r => H_METRICS.some(m => m[0] === r.metric)).map(r => { const m = H_METRICS.find(x => x[0] === r.metric); return h('div', { class: 'li' }, h('span', null, m[3]), h('div', { class: 'body' }, h('div', { class: 't' }, m[1] + ': ' + num(r.value) + ' ' + m[2]), h('div', { class: 'm' }, fmtDate(r.date))), h('button', { class: 'btn s', 'aria-label': 'حذف', onclick: async () => { await Met.del(r.id); refresh(); } }, '✕')); })));
    return;
  }
  const meds = await Items.list({ type: 'med' }); const evs = (await Items.list({ type: 'event' })).filter(e => e.data && e.data.cat === 'health');
  box.append(h('div', { class: 'row wrap', style: { marginBottom: '12px' } }, h('button', { class: 'btn p', onclick: () => editMed(null) }, '+ دواء'), h('button', { class: 'btn', onclick: () => editEvent({ data: { cat: 'health' }, start_at: '' }, today(), refresh) }, '+ موعد طبي')));
  box.append(h('div', { class: 'card', style: { marginBottom: '12px' } }, h('h3', null, '💊 الأدوية'), meds.length ? meds.map(m => h('div', { class: 'li', onclick: () => editMed(m) }, h('span', null, '💊'), h('div', { class: 'body' }, h('div', { class: 't' }, m.title), h('div', { class: 'm' }, m.data.dose || '', m.data.time ? '⏰ ' + m.data.time : '', m.remind_at ? '🔔 يومياً' : '')))) : empty('💊', 'لا أدوية', 'أضف الدواء ووقته ليصلك تذكير يومي')));
  box.append(h('div', { class: 'card' }, h('h3', null, '🩺 المواعيد الطبية'), evs.length ? occurrences(evs, addD(d, -30), addD(d, 365)).map(e => h('div', { class: 'li', onclick: () => editEvent(evs.find(x => x.id === e.id), e.date, refresh) }, h('span', null, '🩺'), h('div', { class: 'body' }, h('div', { class: 't' }, e.title), h('div', { class: 'm' }, fmtDate(e.date) + ' ' + fmtTime(e.start_at) + ' · ' + relDay(e.date))))) : empty('🩺', 'لا مواعيد طبية')));
};
function editMed(row) {
  const fm = form([{ k: 'title', l: 'اسم الدواء', req: true }, { k: 'dose', l: 'الجرعة', ph: 'مثال: حبة بعد الأكل' }, { k: 'time', l: 'وقت الجرعة اليومي', t: 'time' }, { k: 'rem', l: 'تذكير يومي بإشعار', t: 'check', def: 1 }, { k: 'body', l: 'ملاحظات', t: 'textarea' }], row);
  const s = sheet(row ? 'تعديل الدواء' : 'دواء جديد', fm.el, [h('button', { class: 'btn p', onclick: async () => { if (!fm.validate()) return; const v = fm.values(); const o = toItem({ title: v.title, body: v.body, dose: v.dose, time: v.time }, row ? { data: row.data } : { type: 'med', section: 'health', status: 'active' }); if (v.rem && v.time) { let r = new Date(today() + 'T' + v.time).getTime(); if (r < Date.now()) r += 864e5; o.remind_at = r; o.repeat = 'daily'; } else { o.remind_at = null; o.repeat = null; } row ? await Items.upd(row.id, o) : await Items.add(o); s.close(); toast('تم الحفظ ✅'); refresh(); } }, row ? 'حفظ' : 'إضافة'), row ? h('button', { class: 'btn d', onclick: async () => { if (await confirmBox('حذف الدواء؟')) { await Items.del(row.id); s.close(); refresh(); } } }, 'حذف') : null]);
}
