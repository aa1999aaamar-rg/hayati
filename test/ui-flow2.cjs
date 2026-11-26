
const { chromium } = require('playwright-core'); const fs = require('fs');
const [B, out, U, PW, PIN] = process.argv.slice(2);
const res = []; const ok = (n, c, i) => { res.push([n, !!c]); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' -> ' + (i || ''))); };
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ar-SA', timezoneId: 'Asia/Riyadh', isMobile: true, hasTouch: true, acceptDownloads: true });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const W = ms => p.waitForTimeout(ms); const go = async h => { await p.evaluate(x => location.hash = x, h); await W(1300); };
  const sheetBtn = t => p.locator('.sheet button', { hasText: t }).first();
  const fillLabel = async (label, v) => { const l = p.locator('.sheet label.f', { hasText: label }).first(); const i = l.locator('input,textarea,select').first(); const tag = await i.evaluate(e => e.tagName); if (tag === 'SELECT') await i.selectOption(v); else await i.fill(String(v)); };
  await p.goto(B + '/'); await W(1500); const i = p.locator('input'); await i.nth(0).fill(U); await i.nth(1).fill(PW); await p.click('button:has-text("دخول")'); await W(2500);
  if (await p.locator('.pinpad').count()) { for (const k of PIN) await p.locator('.pinpad button', { hasText: k }).first().click(); await p.locator('.pinpad button[aria-label="فتح"]').click(); await W(2500); }
  // halaqa
  await go('#/halaqa'); for (const n of ['عبدالرحمن', 'يوسف']) { await p.locator('.top .ib[aria-label="طالب جديد"]').click(); await W(600); await fillLabel('اسم الطالب', n); await sheetBtn('إضافة').click(); await W(1300); }
  await p.locator('.card', { hasText: 'عبدالرحمن' }).locator('.chip', { hasText: 'حاضر' }).click(); await W(1300);
  await p.locator('.card', { hasText: 'يوسف' }).locator('.chip', { hasText: 'غائب' }).click(); await W(1300);
  await p.locator('.card', { hasText: 'عبدالرحمن' }).locator('.chip', { hasText: 'تسميع' }).click(); await W(700); await fillLabel('التسميع (من)', 'الملك ١'); await fillLabel('إلى', 'الملك ١٥'); await fillLabel('الدرجة', '9'); await sheetBtn('حفظ').click(); await W(1500);
  ok('halaqa attendance 1 of 2 + recitation grade', await p.locator('text=الحضور: 1 من 2').count() && await p.locator('text=الدرجة 9/10').count());
  await p.click('a:has-text("عبدالرحمن")'); await W(1500); ok('student detail shows 100% attendance', await p.locator('.kpi', { hasText: 'نسبة الحضور' }).locator('text=100%').count());
  await p.screenshot({ path: out + '-halaqa.png' });
  // knowledge note
  await go('#/knowledge'); await p.locator('.top .ib[aria-label="ملاحظة جديدة"]').click(); await W(600); await fillLabel('العنوان', 'مصادر السيرة'); await fillLabel('النوع', 'source'); await fillLabel('الوسوم', 'سيرة، تاريخ'); await sheetBtn('إضافة').click(); await W(1300);
  ok('knowledge note with tags', await p.locator('.li', { hasText: 'مصادر السيرة' }).count() && await p.locator('.chip', { hasText: '#سيرة' }).count());
  // link note to a task
  await p.locator('.li', { hasText: 'مصادر السيرة' }).click(); await W(700); await p.locator('.sheet button', { hasText: 'الروابط' }).click(); await W(800); await p.locator('.sheet').last().locator('input').fill('الفقه'); await W(1800);
  await p.locator('.sheet').last().locator('.li', { hasText: 'الفقه' }).first().click(); await W(1500); ok('linked note to a task', await p.locator('.sheet').last().locator('.li', { hasText: 'فك' }).count());
  await p.keyboard.press('Escape'); await W(300); await p.keyboard.press('Escape'); await W(300);
  // basic section: study
  await go('#/s/study'); await p.locator('.top .ib[aria-label="إضافة"]').click(); await W(600); await fillLabel('النوع', 'اختبار'); await fillLabel('العنوان', 'اختبار الرياضيات'); await fillLabel('المادة', 'رياضيات'); await fillLabel('الدرجة', '92'); await sheetBtn('إضافة').click(); await W(1300);
  ok('study section: add', await p.locator('.li', { hasText: 'اختبار الرياضيات' }).count());
  await p.locator('.li', { hasText: 'اختبار الرياضيات' }).click(); await W(600); await fillLabel('العنوان', 'اختبار الرياضيات النهائي'); await sheetBtn('حفظ').click(); await W(1300); ok('study section: edit', await p.locator('.li', { hasText: 'النهائي' }).count());
  await p.locator('input[placeholder^="ابحث في"]').fill('رياضيات'); await W(500); ok('study section: search', await p.locator('.li', { hasText: 'النهائي' }).count());
  await p.locator('.li', { hasText: 'النهائي' }).click(); await W(600); await sheetBtn('حذف').click(); await W(400); await p.locator('.sheet button', { hasText: 'حذف' }).last().click(); await W(1300); ok('study section: delete', !(await p.locator('.li', { hasText: 'النهائي' }).count()));
  for (const k of ['poetry', 'history', 'work', 'fun', 'travel', 'relations', 'self', 'future']) { await go('#/s/' + k); ok('basic section opens: ' + k, await p.locator('button', { hasText: '+ إضافة' }).count()); }
  // custom section
  await go('#/more'); await p.locator('.tile', { hasText: 'قسم مخصص' }).click(); await W(600); await p.locator('.sheet input').nth(1).fill('مفردات إنجليزية'); await p.locator('.sheet .sec-row input').first().fill('المعنى'); await sheetBtn('حفظ').click(); await W(1800);
  await go('#/more'); await p.locator('.tile', { hasText: 'مفردات إنجليزية' }).click(); await W(1300); await p.locator('.top .ib[aria-label="إضافة"]').click(); await W(600); await fillLabel('العنوان', 'Resilience'); await fillLabel('المعنى', 'المرونة'); await sheetBtn('إضافة').click(); await W(1300);
  ok('custom section created + item added', await p.locator('.li', { hasText: 'Resilience' }).count());
  // bucket
  await go('#/bucket'); await p.locator('.top .ib[aria-label="إضافة"]').click(); await W(600); await fillLabel('ماذا تريد', 'أداء العمرة في رمضان'); await sheetBtn('إضافة').click(); await W(1300); await p.locator('.li', { hasText: 'العمرة' }).locator('.ck').click(); await W(1300); ok('bucket item added + achieved', await p.locator('text=1 من 1 تحققت').count());
  // meds
  await go('#/health/meds'); await p.click('text=+ دواء'); await W(600); await fillLabel('اسم الدواء', 'أوميغا ٣'); await fillLabel('وقت الجرعة', '21:00'); await sheetBtn('إضافة').click(); await W(1300); ok('medication with daily reminder', await p.locator('.li', { hasText: 'أوميغا' }).locator('text=🔔 يومياً').count());
  // letter to future + secret journal
  await go('#/journal/letters'); await p.click('text=اكتب رسالة لنفسك'); await W(600); await fillLabel('الرسالة', 'أتمنى أن تكون أنهيت حفظ جزء عم.'); await sheetBtn('إغلاق الرسالة').click(); await W(1500); ok('future letter locked', await p.locator('.li', { hasText: 'مقفلة حتى' }).count());
  await go('#/journal/all'); ok('secret toggle hint present', await p.locator('text=المذكرات السرّية مخفية').count());
  // settings: theme + accent + hide section
  await go('#/settings'); await p.locator('.seg button', { hasText: 'فاتح' }).first().click(); await W(1200); ok('light theme applied', await p.evaluate(() => document.documentElement.dataset.theme === 'light'));
  await p.screenshot({ path: out + '-light-settings.png' });
  await go('#/today'); await W(800); await p.screenshot({ path: out + '-light-today.png' });
  await go('#/settings'); await p.locator('.seg button', { hasText: 'داكن' }).first().click(); await W(800);
  await p.locator('.seg button', { hasText: 'هجري' }).click(); await W(800); await go('#/calendar'); ok('hijri-primary calendar header', /جمادى|ربيع/.test(await p.locator('.cal').evaluate(() => document.querySelector('.top + .seg') ? '' : '') + await p.locator('#view .b').first().innerText()));
  await go('#/settings'); await p.locator('.seg button', { hasText: 'ميلادي' }).click(); await W(800);
  // reports
  await go('#/reports'); ok('weekly report renders comparisons', await p.locator('text=السابق:').count() > 4);
  await go('#/reports/data'); const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), p.click('text=تصدير JSON')]); const fp = out + '-backup.json'; await dl.saveAs(fp); const bj = JSON.parse(fs.readFileSync(fp, 'utf8')); ok('JSON export downloaded with data', bj.app === 'hayati' && bj.tables.items.length > 10, bj.tables && bj.tables.items.length);
  const [dl2] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), p.locator('button', { hasText: 'CSV' }).click()]); const cp = out + '-items.csv'; await dl2.saveAs(cp); ok('CSV export downloaded', fs.readFileSync(cp, 'utf8').split('\n').length > 5);
  const respP = p.waitForResponse(r => r.url().includes('/api/import'), { timeout: 20000 }); const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('text=اختر ملف JSON')]); await fc.setFiles(fp); const ir = await respP; const ij = await ir.json(); await W(300); ok('JSON import via UI', ir.status() === 200 && ij.ok && await p.locator('.toast', { hasText: 'تم استيراد' }).count(), JSON.stringify(ij));
  console.log('ERRORS', JSON.stringify(errs)); console.log('SUMMARY', res.filter(r => r[1]).length + '/' + res.length); await b.close();
})().catch(e => { console.log('CRASH', e.message); process.exit(2); });
