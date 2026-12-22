// 讓雷達可以像 App 一樣秒開：畫面檔案整組存在裝置裡，一次換整組，不會新舊混用。
// 發布時 feed/stamp_sw.py 會填入每個檔案的指紋；下載後指紋不對就不換版，繼續用舊的。
// 雲端資料先連網拿新的，連不上才用上次存的（頁首會寫資料時間）。即時行情直接連 OKX，不經過這裡。
const V = 'dev', FILES = {};
const C = 'radar-app-' + V, DC = 'radar-data';
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(C).then((c) => Promise.all(Object.entries(FILES).map(async ([f, sha]) => {
    const r = await fetch(f + '?v=' + V, { cache: 'no-store' }); if (!r.ok) throw new Error(f);
    const b = await r.arrayBuffer(); if (hex(await crypto.subtle.digest('SHA-256', b)) !== sha) throw new Error('指紋不符 ' + f);
    await c.put(f, new Response(b, { headers: { 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream' } }));
  }))).catch((err) => caches.delete(C).then(() => { throw err; })));
});
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== C && k !== DC).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
const data = async (req, path) => {
  const c = await caches.open(DC), old = await c.match(path);
  const net = fetch(req).then(async (r) => { if (r.ok) await c.put(path, r.clone()); return r; });
  if (!old) return net;
  const kept = async () => { const h = new Headers(old.headers); h.set('X-Radar-Old', '1'); return new Response(await old.blob(), { headers: h }); };   // 標記成「上次存的」，頁面才不會寫錯資料時間
  net.catch(() => {});
  const slow = new Promise((ok) => setTimeout(ok, 6000, null));
  const r = await Promise.race([net.catch(() => null), slow]);
  return r && r.ok ? r : kept();
};
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url), base = new URL('./', self.location).pathname;
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(base)) return;
  const f = u.pathname.slice(base.length) || 'index.html';
  if (f.startsWith('data/')) { e.respondWith(data(e.request, f)); return; }
  if (FILES[f]) e.respondWith(caches.open(C).then((c) => c.match(f)).then((r) => r || fetch(e.request)));
});
