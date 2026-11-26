
const { chromium } = require('playwright-core');
const B = process.argv[2]; const out = process.argv[3]; const U = process.argv[4], PW = process.argv[5];
const log = (...a) => console.log(...a); const res = []; const ok = (n, c, i) => { res.push([n, !!c]); log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' -> ' + (i || ''))); };
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ar-SA', timezoneId: 'Asia/Riyadh', isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1' });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  const W = ms => p.waitForTimeout(ms); const go = async h => { await p.evaluate(x => location.hash = x, h); await W(1200); };
  const sheetBtn = t => p.locator('.sheet button', { hasText: t }).first();
  const fillLabel = async (label, v) => { const l = p.locator('.sheet label.f', { hasText: label }).first(); const i = l.locator('input,textarea,select').first(); const tag = await i.evaluate(e => e.tagName); if (tag === 'SELECT') await i.selectOption(v); else await i.fill(String(v)); };
  await p.goto(B + '/'); await W(1500);
  ok('first visit shows «إنشاء حسابك»', await p.locator('text=إنشاء حسابك').count());
  const ins = p.locator('input'); await ins.nth(0).fill(U); await ins.nth(1).fill(PW); await ins.nth(2).fill(PW); await p.click('text=إنشاء الحساب'); await W(2500);
  ok('dashboard after register', await p.locator('text=مهام ومواعيد اليوم').count());
  ok('bottom tab bar visible on mobile', await p.locator('#tabs').isVisible());
  ok('footer credit', await p.locator('text=صُنع بواسطة عمار الشمري').count());
  // quick add task via FAB
  await p.click('#fab'); await W(400); await p.locator('.sheet .tile', { hasText: 'مهمة' }).click(); await W(800);
  await fillLabel('المهمة', 'تجهيز عرض المشروع'); await fillLabel('الأولوية', '3'); await sheetBtn('إضافة').click(); await W(1500);
  ok('task created via quick add appears on dashboard', await p.locator('.li', { hasText: 'تجهيز عرض المشروع' }).count());
  // complete it
  await p.locator('.li', { hasText: 'تجهيز عرض المشروع' }).locator('.ck').click(); await W(1500);
  await go('#/tasks/done'); ok('completed task in «المنجزة»', await p.locator('.li', { hasText: 'تجهيز عرض المشروع' }).count());
  // task with subtask
  await go('#/tasks/all'); await p.click('text=+ مهمة'); await W(800); await fillLabel('المهمة', 'مذاكرة الفقه'); await sheetBtn('إضافة').click(); await W(1500);
  await p.locator('.li .body', { hasText: 'مذاكرة الفقه' }).click(); await W(1200); await p.locator('.sheet input[placeholder="أضف مهمة فرعية…"]').fill('باب الطهارة'); await sheetBtn('إضافة').click(); await W(1500);
  ok('subtask added', await p.locator('.sheet .li', { hasText: 'باب الطهارة' }).count()); await p.keyboard.press('Escape'); await W(300);
  // edit task title
  await p.locator('.li .body', { hasText: 'مذاكرة الفقه' }).click(); await W(1000); await sheetBtn('تعديل').click(); await W(900); await fillLabel('المهمة', 'مذاكرة الفقه — الطهارة'); await sheetBtn('حفظ').click(); await W(1500);
  ok('task edited', await p.locator('.li', { hasText: 'مذاكرة الفقه — الطهارة' }).count());
  // event with reminder
  await go('#/calendar'); await p.locator('.top .ib[aria-label="موعد جديد"]').click(); await W(800); await fillLabel('العنوان', 'زيارة الوالدة'); await fillLabel('وقت البداية', '20:00'); await fillLabel('تذكير بإشعار', '30'); await sheetBtn('إضافة').click(); await W(1800);
  await go('#/calendar'); const segs = p.locator('.seg button'); await segs.nth(2).click(); await W(1500);
  ok('event shows in day view with reminder bell', await p.locator('.li', { hasText: 'زيارة الوالدة' }).count());
  await p.screenshot({ path: out + '-calendar-day.png' });
  await segs.nth(0).click(); await W(1200); await p.screenshot({ path: out + '-calendar.png' });
  // expense + income
  await go('#/money/tx'); await p.locator('.top .ib[aria-label="عملية جديدة"]').click(); await W(800); await fillLabel('المبلغ', '37.5'); await fillLabel('التصنيف', 'مطاعم ومقاهي'); await fillLabel('ملاحظة', 'قهوة مع الأصدقاء'); await sheetBtn('إضافة').click(); await W(1500);
  await p.locator('.top .ib[aria-label="عملية جديدة"]').click(); await W(800); await p.locator('.sheet .seg button', { hasText: 'دخل' }).click(); await W(300); await fillLabel('المبلغ', '6000'); await fillLabel('ملاحظة', 'الراتب'); await sheetBtn('إضافة').click(); await W(1500);
  ok('expense listed', await p.locator('.li', { hasText: 'قهوة مع الأصدقاء' }).count());
  for (const [t, a, c] of [['بقالة الأسبوع', 240, 'طعام'], ['بنزين', 90, 'مواصلات ووقود'], ['اشتراك نتفلكس', 45, 'اشتراكات']]) { await p.locator('.top .ib[aria-label="عملية جديدة"]').click(); await W(700); await fillLabel('المبلغ', a); await fillLabel('التصنيف', c); await fillLabel('ملاحظة', t); await sheetBtn('إضافة').click(); await W(1200); }
  // edit expense amount, then delete one
  await p.locator('.li', { hasText: 'بنزين' }).click(); await W(800); await fillLabel('المبلغ', '95'); await sheetBtn('حفظ').click(); await W(1300);
  ok('expense edited', await p.locator('.li', { hasText: '95' }).count());
  await p.locator('.li', { hasText: 'بنزين' }).click(); await W(800); await sheetBtn('حذف').click(); await W(500); await p.locator('.sheet button', { hasText: 'حذف' }).last().click(); await W(1300);
  ok('expense deleted', !(await p.locator('.li', { hasText: 'بنزين' }).count()));
  await go('#/money/budget'); await p.locator('label.f', { hasText: 'ميزانية الشهر الكلية' }).locator('input').fill('3000'); await p.click('text=حفظ الميزانية'); await W(1500);
  await go('#/money/bills'); await p.click('text=+ فاتورة/اشتراك'); await W(800); await fillLabel('الاسم', 'فاتورة الكهرباء'); await fillLabel('المبلغ', '180'); await sheetBtn('إضافة').click(); await W(1500);
  ok('bill added', await p.locator('.li', { hasText: 'فاتورة الكهرباء' }).count());
  await go('#/money'); await W(800); await p.screenshot({ path: out + '-money.png' }); ok('money overview shows budget', await p.locator('text=الميزانية الشهرية').count());
  // habits
  await go('#/habits'); for (const [t, k] of [['المشي ٢٠ دقيقة', 'build'], ['قراءة ١٠ صفحات', 'build'], ['ترك المشروبات الغازية', 'quit']]) { await p.locator('.top .ib[aria-label="عادة جديدة"]').click(); await W(700); await fillLabel('العادة', t); await fillLabel('النوع', k); if (k === 'build') await fillLabel('تحدٍّ', '30'); await sheetBtn('إضافة').click(); await W(1300); }
  await p.locator('.li', { hasText: 'المشي ٢٠ دقيقة' }).locator('.ck').click(); await W(1500);
  ok('habit checked today (streak 1)', await p.locator('.li', { hasText: 'المشي ٢٠ دقيقة' }).locator('text=1 متتالي').count());
  await p.screenshot({ path: out + '-habits.png' });
  // quran hifz
  await go('#/quran'); await p.locator('.top .ib[aria-label="إضافة محفوظ"]').click(); await W(1200); await fillLabel('السورة', '67'); await W(300); await sheetBtn('إضافة').click(); await W(1500);
  await p.locator('.top .ib[aria-label="إضافة محفوظ"]').click(); await W(1000); await fillLabel('السورة', '78'); await fillLabel('إلى الآية', '20'); await fillLabel('الحالة', 'weak'); await sheetBtn('إضافة').click(); await W(1500);
  ok('hifz progress shows 50 ayat', await p.locator('.big', { hasText: '50' }).count(), await p.locator('.big').first().innerText().catch(() => ''));
  await p.screenshot({ path: out + '-quran.png' });
  await go('#/quran/wird'); await p.locator('button', { hasText: '+5' }).click(); await W(1300); ok('wird logged 5 pages', await p.locator('text=5 من 5 صفحات اليوم').count());
  // journal
  await go('#/journal'); await p.locator('input[placeholder="عنوان اليوم (اختياري)"]').fill('يوم مثمر'); await p.locator('.emo button').nth(3).click(); await p.locator('.chip', { hasText: /^8$/ }).click(); await p.locator('textarea').nth(0).fill('أنهيت مهام كثيرة وزرت الوالدة.'); await p.locator('textarea').nth(1).fill('الصحة\nالعائلة\nالوقت'); await p.click('button:has-text("حفظ")'); await W(1500);
  await go('#/journal/all'); ok('journal entry saved', await p.locator('.li', { hasText: 'يوم مثمر' }).count());
  await go('#/journal'); await W(800); await p.screenshot({ path: out + '-journal.png' });
  // library book
  await go('#/library'); await p.locator('.top .ib[aria-label="كتاب جديد"]').click(); await W(800); await fillLabel('عنوان الكتاب', 'العادات الذرية'); await fillLabel('المؤلف', 'جيمس كلير'); await fillLabel('الحالة', 'reading'); await fillLabel('عدد الصفحات', '320'); await fillLabel('وصلت إلى صفحة', '80'); await sheetBtn('إضافة').click(); await W(1500);
  ok('book in «أقرأه الآن» with 25%', await p.locator('text=25%').count());
  // health
  await go('#/health'); await p.locator('label.f', { hasText: 'النوم' }).locator('input').fill('7'); await p.locator('label.f', { hasText: 'الوزن' }).locator('input').fill('74'); await p.click('text=حفظ'); await W(2500);
  // goal + split
  await go('#/goals'); await p.locator('.top .ib[aria-label="هدف جديد"]').click(); await W(700); await fillLabel('الهدف', 'حفظ سورة النبأ كاملة'); await fillLabel('الموعد النهائي', '2026-11-30'); await sheetBtn('إضافة').click(); await W(1500);
  await p.click('text=✨ قسّمه بخطوات'); await W(2000); await p.locator('label.f', { hasText: 'القالب' }).locator('select').selectOption('hifz'); await W(300); await p.locator('label.f', { hasText: 'السورة' }).locator('select').selectOption('78'); await W(800);
  ok('split preview: surah ranges from ayah count', await p.locator('.li', { hasText: /حفظ سورة النب(أ|إ) من الآية 1 إلى/ }).count());
  await p.click('text=أضفها كمهام مرتبطة بالهدف'); await W(2500); ok('goal now has linked steps', await p.locator('text=خطوات').count());
  // assistant plan
  await go('#/assistant'); ok('assistant label honest', await p.locator('text=مساعد ذكي يعتمد على بياناتك').count()); ok('daily plan generated', await p.locator('.tl .s').count() >= 2, await p.locator('.tl .s').count());
  await p.screenshot({ path: out + '-assistant.png' });
  // search
  await go('#/search'); await p.locator('input[type=search]').fill('الوالدة'); await W(2200); ok('global search finds event + journal', (await p.locator('.li').count()) >= 2, await p.locator('.li').count());
  // dashboard final
  await go('#/today'); await W(800); await p.screenshot({ path: out + '-today.png', fullPage: false }); await p.screenshot({ path: out + '-today-full.png', fullPage: true });
  await go('#/tasks/all'); await W(500); await p.screenshot({ path: out + '-tasks.png' });
  // offline write queue
  await ctx.setOffline(true); await go('#/money/tx'); await W(500);
  await p.locator('.top .ib[aria-label="عملية جديدة"]').click(); await W(700); await fillLabel('المبلغ', '12'); await fillLabel('ملاحظة', 'ماء — دون اتصال'); await sheetBtn('إضافة').click(); await W(1200);
  ok('offline banner shown with queued write', await p.locator('#banner:not(.hide)').count() && /غير متصل/.test(await p.locator('#banner').innerText()), await p.locator('#banner').innerText().catch(() => ''));
  await p.screenshot({ path: out + '-offline.png' });
  await ctx.setOffline(false); await p.evaluate(() => dispatchEvent(new Event('online'))); await W(3500);
  await go('#/money/tx'); ok('queued write synced after reconnect', await p.locator('.li', { hasText: 'ماء — دون اتصال' }).count());
  // PIN via settings then lock screen on reopen
  await go('#/settings'); await p.click('text=ضبط رمز قفل (PIN)'); await W(700); const pi = p.locator('.sheet input'); await pi.nth(0).fill(PW); await pi.nth(1).fill('1357'); await pi.nth(2).fill('1357'); await sheetBtn('حفظ').click(); await W(1800);
  const p2 = await ctx.newPage(); await p2.goto(B + '/'); await p2.waitForTimeout(2500); ok('reopen shows PIN lock screen', await p2.locator('text=التطبيق مقفل').count());
  await p2.screenshot({ path: out + '-lock.png' });
  for (const d of '0000') await p2.locator('.pinpad button', { hasText: d }).first().click(); await p2.locator('.pinpad button[aria-label="فتح"]').click(); await p2.waitForTimeout(1500); ok('wrong PIN rejected', await p2.locator('text=الرمز غير صحيح').count());
  for (const d of '1357') await p2.locator('.pinpad button', { hasText: d }).first().click(); await p2.locator('.pinpad button[aria-label="فتح"]').click(); await p2.waitForTimeout(2500); ok('right PIN opens app', await p2.locator('text=مهام ومواعيد اليوم').count());
  // desktop
  const d = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-SA', timezoneId: 'Asia/Riyadh' }); const dp = await d.newPage(); await dp.goto(B + '/');
  await dp.waitForTimeout(1500); const di = dp.locator('input'); await di.nth(0).fill(U); await di.nth(1).fill(PW); await dp.click('button:has-text("دخول")'); await dp.waitForTimeout(2500);
  for (const k of '1357') await dp.keyboard.press(k); await dp.keyboard.press('Enter'); await dp.waitForTimeout(2500);
  ok('desktop sidebar visible', await dp.locator('#side').isVisible()); ok('desktop dashboard', await dp.locator('text=مهام ومواعيد اليوم').count());
  await dp.screenshot({ path: out + '-desktop-today.png' }); await dp.evaluate(() => location.hash = '#/money'); await dp.waitForTimeout(2000); await dp.screenshot({ path: out + '-desktop-money.png' });
  const ovm = await p2.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1); ok('no horizontal overflow at 390', !ovm);
  log('ERRORS', JSON.stringify(errs)); log('SUMMARY', res.filter(r => r[1]).length + '/' + res.length);
  await b.close();
})().catch(e => { console.log('CRASH', e.message); process.exit(2); });
