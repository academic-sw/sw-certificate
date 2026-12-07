/* Service worker: เปิดเร็ว + ใช้เน็ตน้อย
 * - ไฟล์ของเว็บ (html/js): network-first (ได้เวอร์ชันใหม่เสมอ, ออฟไลน์ใช้สำเนา)
 * - ไลบรารี/ฟอนต์จาก CDN: cache-first (ระบุเวอร์ชันตายตัวแล้ว)
 * - API (Apps Script) และรูปจาก Drive: ไม่แคช */
const VERSION = 'cert2-2.3.1';
const CDN = /^https:\/\/(cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com)\//;
self.addEventListener('install', e => { self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = req.url;
  if (req.method !== 'GET') return;
  if (CDN.test(url)) {
    e.respondWith(caches.open(VERSION).then(c => c.match(req).then(hit => hit || fetch(req).then(res => { if (res.ok || res.type === 'opaque') c.put(req, res.clone()); return res; }))));
    return;
  }
  if (new URL(url).origin === self.location.origin) {
    e.respondWith(fetch(req).then(res => { if (res.ok) { const cp = res.clone(); caches.open(VERSION).then(c => c.put(req, cp)); } return res; }).catch(() => caches.match(req).then(hit => hit || caches.match('./'))));
  }
});
