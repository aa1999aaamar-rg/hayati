/* «حياتي» service worker — caches the app shell; API reads fall back to the app's own local copy */
const V = 'hayati-v1-0-3';
const SHELL = ['./', './index.html', './app.css?v=1.0.3', './core.js?v=1.0.3', './v1.js?v=1.0.3', './v2.js?v=1.0.3', './v3.js?v=1.0.3', './v4.js?v=1.0.3', './v5.js?v=1.0.3', './fonts/pa400.woff2', './fonts/pa700.woff2', './fonts/pl400.woff2', './fonts/pl700.woff2', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './manifest.webmanifest'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return; // API: network only (the app keeps its own offline copy)
  if (e.request.mode === 'navigate') { e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(V).then(x => x.put('./', c)); return r; }).catch(() => caches.match('./'))); return; }
  e.respondWith(caches.match(e.request).then(m => m || fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); } return r; })));
});
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: 'حياتي', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'حياتي', { body: d.body || '', icon: './icons/icon-192.png', badge: './icons/icon-192.png', tag: d.tag || undefined, dir: 'rtl', lang: 'ar', data: { url: d.url || './' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); const url = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => { for (const c of cs) { if ('focus' in c) { c.postMessage({ url }); return c.focus(); } } return self.clients.openWindow(url); }));
});
self.addEventListener('pushsubscriptionchange', e => {
  e.waitUntil((async () => { try { const k = await (await fetch('/api/push/key')).json(); const raw = atob(k.key.replace(/-/g, '+').replace(/_/g, './') + '==='.slice((k.key.length + 3) % 4)); const sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: new Uint8Array([...raw].map(c => c.charCodeAt(0))) }); await fetch('/api/push/subscribe', { method: 'POST', headers: { 'content-type': 'application/json', 'x-h': '1' }, credentials: 'include', body: JSON.stringify({ sub: sub.toJSON() }) }); } catch (x) {} })());
});
