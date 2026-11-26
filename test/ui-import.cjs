
const { chromium } = require('playwright-core'); const fs = require('fs');
const [B, fp, U, PW] = process.argv.slice(2);
(async () => { const b = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] }); const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await p.goto(B + '/'); await p.waitForTimeout(1500); const i = p.locator('input'); await i.nth(0).fill(U); await i.nth(1).fill(PW); await p.click('button:has-text("دخول")'); await p.waitForTimeout(2500);
  await p.evaluate(() => location.hash = '#/reports/data'); await p.waitForTimeout(1500);
  const resp = p.waitForResponse(r => r.url().includes('/api/import'), { timeout: 20000 });
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('text=اختر ملف JSON')]); await fc.setFiles(fp);
  const r = await resp; const j = await r.json(); await p.waitForTimeout(400); const t = await p.locator('.toast').allInnerTexts();
  console.log(r.status(), JSON.stringify(j), JSON.stringify(t)); await b.close(); })();
