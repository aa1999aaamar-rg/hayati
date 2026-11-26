
const { chromium } = require('playwright-core');
const [B, out, U, PW, PIN] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  for (const [vw, vh, tag, dsf] of [[390, 844, 'm', 3], [1440, 900, 'd', 1]]) {
    const ctx = await b.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: dsf, locale: 'ar-SA', timezoneId: 'Asia/Riyadh', isMobile: tag === 'm', hasTouch: tag === 'm' });
    const p = await ctx.newPage(); await p.goto(B + '/'); await p.waitForTimeout(1500);
    const i = p.locator('input'); await i.nth(0).fill(U); await i.nth(1).fill(PW); await p.click('button:has-text("دخول")'); await p.waitForTimeout(2500);
    if (await p.locator('.pinpad').count()) { for (const k of PIN) await p.locator('.pinpad button', { hasText: k }).first().click(); await p.locator('.pinpad button[aria-label="فتح"]').click(); await p.waitForTimeout(2500); }
    for (const r of (tag === 'm' ? ['today', 'tasks/all', 'money', 'quran', 'habits', 'journal', 'calendar', 'assistant', 'more', 'settings'] : ['today', 'money', 'calendar', 'quran'])) {
      await p.evaluate(h => location.hash = '#/' + h, r); await p.waitForTimeout(2200); await p.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
      await p.screenshot({ path: out + '-' + tag + '-' + r.replace('/', '_') + '.png' });
    }
    await ctx.close();
  }
  await b.close();
})().catch(e => { console.log('CRASH', e.message); process.exit(2); });
