
const { chromium } = require('playwright-core');
(async () => {
  const B = process.argv[2] || 'http://localhost:8788'; const out = process.argv[3] || '/tmp/hy';
  const b = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ar-SA', timezoneId: 'Asia/Riyadh' });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  await p.goto(B + '/'); await p.waitForTimeout(800);
  const user = process.argv[4] || 'tester', pass = process.argv[5] || 'secret123';
  if (await p.$('text=إنشاء حسابك')) { const ins = await p.$$('input'); await ins[0].fill(user); await ins[1].fill(pass); await ins[2].fill(pass); await p.click('text=إنشاء الحساب'); }
  else if (await p.$('text=تسجيل الدخول')) { const ins = await p.$$('input'); await ins[0].fill(user); await ins[1].fill(pass); await p.click('button:has-text("دخول")'); }
  await p.waitForTimeout(1500);
  const routes = (process.argv[6] || 'today,tasks,tasks/projects,tasks/focus,calendar,goals,habits,money,money/tx,money/budget,money/bills,money/savings,money/debts,health,health/trends,health/meds,quran,quran/review,quran/mistakes,quran/wird,quran/zad,halaqa,journal,journal/all,journal/letters,library,library/quotes,knowledge,bucket,assistant,assistant/week,assistant/money,assistant/habits,assistant/split,reports,reports/month,reports/data,settings,search,more,soon/study').split(',');
  for (const r of routes) { await p.evaluate(h => location.hash = '#/' + h, r); await p.waitForTimeout(700); const t = await p.evaluate(() => document.querySelector('#view') ? document.querySelector('#view').innerText.slice(0, 80).replace(/\n/g, ' | ') : document.body.innerText.slice(0, 80)); const ov = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1); console.log(r.padEnd(18), ov ? 'OVERFLOW' : '', t); await p.screenshot({ path: out + '-' + r.replace(/\//g, '_') + '.png' }); }
  console.log('ERRORS', JSON.stringify(errs, null, 1)); await b.close();
})();
