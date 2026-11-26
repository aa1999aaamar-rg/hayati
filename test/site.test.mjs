import { test } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const SITE = new URL('../site/', import.meta.url).pathname; const read = f => fs.readFileSync(path.join(SITE, f), 'utf8');
test('index: Arabic RTL, title, viewport, manifest, local assets only', () => {
  const h = read('index.html');
  assert.match(h, /<html lang="ar" dir="rtl">/); assert.match(h, /<title>حياتي/); assert.match(h, /name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"/);
  assert.match(h, /rel="manifest" href="manifest.webmanifest"/); assert.match(h, /apple-touch-icon/);
  for (const m of h.matchAll(/(?:src|href)="([^"]+)"/g)) { const u = m[1].split('?')[0]; if (/^https?:/.test(u)) assert.fail('remote asset ' + u); assert.ok(fs.existsSync(path.join(SITE, u)), 'missing ' + u); }
  assert.doesNotMatch(h, /TODO|lorem|PLACEHOLDER/i);
});
test('manifest + icons are valid for install', () => {
  const m = JSON.parse(read('manifest.webmanifest')); assert.equal(m.dir, 'rtl'); assert.equal(m.display, 'standalone');
  for (const i of m.icons) assert.ok(fs.statSync(path.join(SITE, i.src)).size > 1000, i.src);
});
test('all scripts parse and every phase-1 view is registered', () => {
  for (const f of ['_worker.js', 'core.js', 'v1.js', 'v2.js', 'v3.js', 'v4.js', 'v5.js', 'sw.js']) execFileSync(process.execPath, ['--check', path.join(SITE, f)]);
  const all = ['core.js', 'v1.js', 'v2.js', 'v3.js', 'v4.js', 'v5.js'].map(read).join('\n');
  for (const v of ['today', 'tasks', 'calendar', 'goals', 'habits', 'money', 'health', 'quran', 'halaqa', 'journal', 'library', 'knowledge', 'bucket', 'reports', 'assistant', 'settings', 'search', 'custom', 's', 'more', 'item']) assert.match(all, new RegExp('VIEWS\\.' + v + ' = '), v);
  assert.match(all, /صُنع بواسطة عمار الشمري/); assert.match(all, /مساعد ذكي يعتمد على بياناتك/); assert.match(all, /islamic-umalqura/);
  assert.match(all, /amar-muslim\.sites\.tab\.bot/);
});
test('no secrets or API keys shipped to the client; server stores only token hashes', () => {
  const w = read('_worker.js'); assert.match(w, /const TICK_HASH = '[0-9a-f]{64}'/); assert.match(w, /PBKDF2/); assert.match(w, /owner_id INTEGER NOT NULL/);
  const client = ['core.js', 'v1.js', 'v2.js', 'v3.js', 'v4.js', 'v5.js', 'index.html'].map(read).join('\n');
  assert.doesNotMatch(client, /sk-[A-Za-z0-9]{20}|api[_-]?key\s*[:=]|Bearer [A-Za-z0-9]{20}/i);
  assert.match(read('sw.js'), /addEventListener\('push'/);
});
test('every owner table carries owner_id', () => {
  const w = read('_worker.js'); for (const t of ['sections', 'items', 'links', 'transactions', 'habit_logs', 'metrics', 'hifz_progress', 'journal', 'halaqa_logs', 'push_subs']) assert.match(w, new RegExp('CREATE TABLE IF NOT EXISTS ' + t + ' \\([^)]*owner_id INTEGER NOT NULL'), t);
});
