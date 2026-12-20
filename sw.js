// Service worker: shows each test alert and records when it arrived and when it was tapped.
function openDb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('pt', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('log', { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function put(rec) {
  const db = await openDb();
  return new Promise((res) => { const tx = db.transaction('log', 'readwrite'); tx.objectStore('log').put(rec); tx.oncomplete = res; });
}
async function get(id) {
  const db = await openDb();
  return new Promise((res) => { const r = db.transaction('log').objectStore('log').get(id); r.onsuccess = () => res(r.result); });
}
async function tellPages() {
  const all = await self.clients.matchAll({ includeUncontrolled: true });
  all.forEach((c) => c.postMessage('log'));
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  const receivedAt = Date.now();
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) {}
  const sentAt = data.sentAt || receivedAt;
  const id = data.id || String(receivedAt);
  const late = Math.round((receivedAt - sentAt) / 1000);
  const t = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });
  event.waitUntil((async () => {
    await put({ id, sentAt, receivedAt, clickedAt: null });
    await self.registration.showNotification('Test alert', {
      body: `Sent ${t(sentAt)}, arrived ${t(receivedAt)} (${late < 120 ? late + ' s' : Math.round(late / 60) + ' min'} late). Tap to log it.`,
      tag: id, data: { id }, icon: 'icon-192.png',
    });
    await tellPages();
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const id = event.notification.data && event.notification.data.id;
  event.waitUntil((async () => {
    if (id) { const rec = await get(id); if (rec) { rec.clickedAt = Date.now(); await put(rec); } }
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (all.length) { await all[0].focus(); all[0].postMessage('log'); } else { await self.clients.openWindow('./'); }
  })());
});
