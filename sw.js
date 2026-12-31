// Speichert die App auf dem Handy, damit sie ohne Internet startet.
// VERSION wird von "node tools/version.mjs" gesetzt; nur eine neue VERSION bringt Änderungen aufs Handy.
const VERSION = 'mochi-sos-783a8a59db';
const DATEIEN = ['./', 'app.js', 'logik.js', 'style.css', 'kontakte.json', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION)
    .then((c) => c.addAll(DATEIEN.map((d) => new Request(d, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('mochi-sos-') && k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const ziel = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(caches.open(VERSION).then((c) => c.match(ziel)).then((r) => r || fetch(e.request)));
});
