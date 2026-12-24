// Saha PWA: tüm dosyaları indirir, ilerlemeyi sayfaya bildirir; sonra tamamen çevrimdışı çalışır.
// Uygulama dosyaları (html/js/json) önce AĞDAN (güncel kalsın), ağ yoksa önbellekten gelir.
// v12: yazı hizası. v11: katmanlar simgesi. v10: simge araç çubuğu, mesafe ölçme. v9: tüm katmanlar aç/kapat. v8: varsayılan görünüm ayarları. v7: çalışma ölçeği (yazı/nokta görünürlüğü). v6: GPS takip (konum ortada). v5: lib/geotiff/geotiff.js eklendi (GeoTIFF altlık).
const V = 'nczweb-v12';
const say = async m => (await self.clients.matchAll({includeUncontrolled: true})).forEach(c => c.postMessage(m));
const STALE = /^lib\/(pyodide|wheels)/;          // eski sürümden kalan, artık gerekmeyen dosyalar
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(V);
    const all = await (await fetch('filelist.json', {cache: 'no-store'})).json();
    const list = all.filter(f => !STALE.test(f));
    let n = 0;
    for (const f of list) {
      let ok = false;
      for (let t = 0; t < 3 && !ok; t++) { try { await c.add(new Request(f, {cache: 'reload'})); ok = true; } catch (_) {} }
      if (!ok) { await say({t: 'fail', f}); throw new Error('indirilemedi: ' + f); }
      await say({t: 'prog', n: ++n, total: list.length});
    }
    await c.put('__ready', new Response(String(Date.now())));
    await say({t: 'ready'});
    self.skipWaiting();
  })());
});
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;   // harita karoları: doğrudan ağ
  const path = u.pathname.replace(/^.*\//, '');
  const appFile = e.request.mode === 'navigate' || /\.(html|js|json|webmanifest)$/.test(path) && !/\/lib\//.test(u.pathname);
  if (appFile) {                                  // önce ağ, olmazsa önbellek
    e.respondWith(fetch(e.request).then(r => {
      if (r.ok) { const cp = r.clone(); caches.open(V).then(c => c.put(e.request, cp)); }
      return r;
    }).catch(() => caches.match(e.request, {ignoreSearch: true}).then(r => r || caches.match('index.html'))));
    return;
  }
  e.respondWith(caches.match(e.request, {ignoreSearch: true}).then(r => r ||
    fetch(e.request).catch(() => Response.error())));
});
