// 即時層：直接連 OKX 公開行情（不需要金鑰），讓目前看的幣每秒更新 K 線和現價；
// 強平地圖、熱圖、觀察名單等由雲端定時重算，這裡每分鐘檢查一次有沒有新資料。
(() => {
  const R = window.RADAR; if (!R) return;
  // 6 小時以上一律用 UTC 0 點（台灣早上 8 點）當開始，和 D OPEN、PDH／PDL、TradingView 的加密貨幣日線一致
  const BAR = { '1m': '1m', '3m': '3m', '5m': '5m', '15m': '15m', '30m': '30m', '1h': '1H', '2h': '2H', '4h': '4H', '6h': '6Hutc', '12h': '12Hutc', '1d': '1Dutc', '2d': '2Dutc', '3d': '3Dutc', '1w': '1Wutc', '1mo': '1Mutc', '3mo': '3Mutc' };
  const inst = (c) => c + '-USDT-SWAP';
  const api = (p) => fetch('https://www.okx.com/api/v5/' + p, { credentials: 'omit' }).then((r) => r.json()).then((j) => { if (j.code !== '0') throw new Error(j.msg); return j.data; });
  const toK = (a) => ({ t: +a[0], o: +a[1], h: +a[2], l: +a[3], c: +a[4], v: +a[7], live: a[8] !== '1' });
  const toRow = (coin, tf, a) => ({ sym: coin, tf, t: a[0], o: a[1], h: a[2], l: a[3], c: a[4], usd: a[7], live: a[8] === '1' ? '0' : '1' });
  let key = null, coin = null, tf = null, metaAt = null, lastMsg = 0, tkOk = 0, price = 0, kBuf = new Map(), timer = null;

  // ---- 狀態小圓點（標題旁） ----
  const badge = document.createElement('span'); badge.className = 'livebadge'; badge.innerHTML = '<i></i><b>連線中</b>';
  const asof = document.getElementById('asofbox'); asof.parentNode.insertBefore(badge, asof);
  // 看圖頁看 K 線連線；其他頁的現價是 15～60 秒更新一次，更新成功就算即時
  const setBadge = () => { const ok = Date.now() - lastMsg < 15000 || !document.getElementById('chart-tab').classList.contains('on') && Date.now() - tkOk < 80000; badge.classList.toggle('on', ok); badge.querySelector('b').textContent = ok ? '即時' : '連線中'; };
  setInterval(setBadge, 2000);

  // ---- 合併更新，最多每秒畫一次 ----
  const flush = () => {
    timer = null;
    if (R.CH.busy && R.CH.busy()) { timer = setTimeout(flush, 300); return; }
    // 收盤那根和下一根常在同一秒到，要照順序全部交給圖，不能只留最後一根（以前會漏畫收盤那根）
    if (R.CH.live) { if (kBuf.size) [...kBuf.values()].sort((a, b) => a.t - b.t).forEach((k) => R.CH.live(k, price)); else R.CH.live(null, price); }
    if (price) { const e = document.getElementById('c-px'); if (e && R.S.coin === coin) e.textContent = R.fp(price); }
    kBuf.clear();
  };
  const queue = () => { if (!timer) timer = setTimeout(flush, 1000); };

  // 斷線期間少掉的 K 線：重新要一次最新 300 根補上
  const refill = () => { if (R.CH.busy && R.CH.busy()) { setTimeout(refill, 500); return; } key = null; if (R.S && document.getElementById('chart-tab').classList.contains('on')) R.drawChart(); };

  // ---- WebSocket ----
  const sockets = {};
  const open = (name, url, onData) => {
    let ws, ping, again = null, tries = 0, seen = 0, opened = false;
    const subs = new Map();
    // 放掉舊連線：先拆掉它的回呼，才不會同時留著兩條
    const drop = () => { clearTimeout(again); again = null; clearInterval(ping); if (ws) { ws.onopen = ws.onmessage = ws.onclose = null; try { ws.close(); } catch (e) { /* 已經關了 */ } } };
    const connect = () => {
      drop(); seen = Date.now(); ws = new WebSocket(url);
      ws.onopen = () => { tries = 0; seen = Date.now(); if (opened) refill(); opened = true; if (subs.size) ws.send(JSON.stringify({ op: 'subscribe', args: [...subs.values()] })); ping = setInterval(() => { if (Date.now() - seen > 50000) { if (!document.hidden) connect(); return; } if (ws.readyState === 1) ws.send('ping'); }, 20000); };   // 50 秒沒任何回應＝線已經斷了但瀏覽器還不知道，直接重連
      ws.onmessage = (m) => { seen = Date.now(); if (m.data === 'pong') return; lastMsg = seen; let j; try { j = JSON.parse(m.data); } catch (e) { return; } if (j.data) onData(j.arg, j.data); };
      ws.onclose = () => { clearInterval(ping); if (!document.hidden) again = setTimeout(connect, Math.min(15000, 1000 * 2 ** tries++)); };
    };
    const S = {
      set(list) {
        const old = [...subs.values()];
        if (ws && ws.readyState === 1 && old.length) ws.send(JSON.stringify({ op: 'unsubscribe', args: old }));
        subs.clear(); list.forEach((a) => subs.set(JSON.stringify(a), a));
        if (ws && ws.readyState === 1 && list.length) ws.send(JSON.stringify({ op: 'subscribe', args: list }));
      },
      wake() { if (!ws || ws.readyState > 1 || Date.now() - seen > 50000) { tries = 0; connect(); } },
    };
    connect(); sockets[name] = S; return S;
  };
  const pub = open('pub', 'wss://ws.okx.com/ws/v5/public', (arg, data) => {
    if (arg.channel === 'tickers' && data[0] && data[0].instId === inst(coin)) { price = +data[0].last; queue(); }
  });
  const biz = open('biz', 'wss://ws.okx.com/ws/v5/business', (arg, data) => {
    if (arg.instId !== inst(coin) || arg.channel !== 'candle' + BAR[tf]) return;
    for (const a of data) {
      const k = toK(a); kBuf.set(k.t, k);
      const rows = R.D.candles; const r = rows && rows.findLast ? rows.findLast((x) => x.sym === coin && x.tf === tf) : null;
      const row = toRow(coin, tf, a);
      if (r && r.t === row.t) Object.assign(r, row); else if (r && +row.t > +r.t) rows.push(row);
    }
    queue();
  });

  // 把新抓的 K 線併進記憶體；中間有斷層就丟掉舊的，避免圖上出現假的空白
  const merge = (c, t, fresh) => {
    if (!fresh.length) return;
    const bar = R.TFMS[t], old = R.D.candles.filter((x) => x.sym === c && x.tf === t && (!x.bk || fresh[0].bk)), first = +fresh[0].t, last = +fresh[fresh.length - 1].t;
    const keep = new Map();
    if (old.length && Math.max(...old.map((x) => +x.t)) + bar >= first && Math.min(...old.map((x) => +x.t)) <= last + bar) old.forEach((x) => keep.set(+x.t, x));
    fresh.forEach((x) => keep.set(+x.t, x));
    R.D.candles = R.D.candles.filter((x) => !(x.sym === c && x.tf === t)).concat([...keep.values()].sort((p, q) => p.t - q.t));
  };

  // ---- 換幣／換時區：先用 REST 補齊最新 300 根，再訂閱 ----
  window.RADAR_onDraw = (c, t) => {
    const k = c + '|' + t; if (k === key) return;
    key = k; coin = c; tf = t; price = 0; kBuf.clear(); R.CH.fail = false;
    pub.set([{ channel: 'tickers', instId: inst(c) }]);
    biz.set([{ channel: 'candle' + BAR[t], instId: inst(c) }]);
    api(`market/candles?instId=${inst(c)}&bar=${BAR[t]}&limit=300`).then((d) => {
      if (key !== k || !R.D.candles) return;
      const fresh = d.slice().reverse().map((a) => toRow(c, t, a));
      if (!fresh.length) R.CH.fail = true;
      merge(c, t, fresh);
      lastMsg = Date.now();
      if (!price && fresh.length) price = +fresh[fresh.length - 1].c;
      if (!(R.CH.busy && R.CH.busy())) R.drawChart();
      queue();
    }).catch(async () => {
      if (key !== k) return;
      // OKX 連不上：退回雲端備份的 K 線（只有前 24 大的幣有）
      const rows = await fetch('data/candles.csv').then((r) => r.text()).then((x) => x.trim().split('\n').slice(1).map((l) => l.split(','))).catch(() => []);
      if (key !== k) return;
      const f = rows.filter((r) => r[0] === c && r[1] === t).map((r) => ({ sym: c, tf: t, t: r[2], o: r[3], h: r[4], l: r[5], c: r[6], usd: r[7], live: r[8], bk: 1 }));
      if (f.length) merge(c, t, f); else R.CH.fail = 'net';
      R.drawChart(); setTimeout(() => { if (key === k) { key = null; R.drawChart(); } }, 15000);
    });
  };

  // ---- 往前捲：自動補更早的 K 線（每次 100～300 根，每張圖最多 3000 根） ----
  const more = { busy: false, done: new Set() };
  window.RADAR_more = (c, t, oldest) => {
    const k = c + '|' + t; if (more.busy || more.done.has(k) || k !== key) return;
    more.busy = true;
    const q = `instId=${inst(c)}&bar=${BAR[t]}&after=${oldest}`;
    api(`market/candles?${q}&limit=300`).then((d) => (d.length ? d : api(`market/history-candles?${q}&limit=100`))).then((d) => {
      if (!d.length) { more.done.add(k); return; }
      const rows = d.slice().reverse().map((a) => toRow(c, t, a));
      merge(c, t, rows);
      if (R.D.candles.filter((x) => x.sym === c && x.tf === t).length > 3000) more.done.add(k);
      if (k === key && R.CH.prepend) R.CH.prepend(d.slice().reverse().map(toK));
    }).catch(() => {}).finally(() => { setTimeout(() => { more.busy = false; }, 250); });
  };

  // ---- 15 分鐘 K 線（算日內／前日高低和各盤高低用）：每個幣一次請求，之後每 90 秒更新 ----
  const Q15 = {};
  window.RADAR_15m = (c) => {
    const q = Q15[c] || (Q15[c] = { rows: null, at: 0, busy: false });
    if (!q.busy && Date.now() - q.at > 90000 && !document.hidden) {
      q.busy = true; q.at = Date.now();
      const T = (d) => d.slice().reverse().map((a) => ({ t: +a[0], o: +a[1], h: +a[2], l: +a[3] })), get = (x) => api(`market/candles?instId=${inst(c)}&bar=15m&limit=300${x}`).then(T);
      const show = () => { if (R.S.coin === c && R.CH.redraw && !(R.CH.busy && R.CH.busy())) R.CH.redraw(); };
      get('').then(async (d) => {
        const join = () => { const m = new Map(); for (const r of [...(q.old || []), ...(q.rows || []), ...d]) m.set(r.t, r); let z = [...m.values()].sort((x, y) => x.t - y.t); for (let i = z.length - 1; i > 0; i--) if (z[i].t - z[i - 1].t !== 9e5) { z = z.slice(i); break; } q.rows = z.slice(-1400); q.rows.at = q.at; };
        join(); show();
        if (!q.old && d.length === 300) { q.old = []; for (let i = 0; i < 2; i++) { const o = await get('&after=' + (q.old.length ? q.old[0].t : d[0].t)).catch(() => []); if (!o.length) break; q.old = [...o, ...q.old]; } join(); q.rows.at++; show(); }   // about 9 days, for the session boxes on 1h
      }).catch(() => { q.at = Date.now() - 75000; }).finally(() => { q.busy = false; });
    }
    return q.rows;
  };

  // ---- 日線（UTC 00:00 開始，算上週、上個月高低用）：每個幣每小時最多一次 ----
  const Q1 = {};
  window.RADAR_1d = (c) => {
    const q = Q1[c] || (Q1[c] = { rows: null, at: 0, busy: false });
    if (!q.busy && Date.now() - q.at > 36e5 && !document.hidden) {
      q.busy = true; q.at = Date.now();
      api(`market/candles?instId=${inst(c)}&bar=1Dutc&limit=70`).then((d) => { q.rows = d.slice().reverse().map((a) => ({ t: +a[0], h: +a[2], l: +a[3] })); q.rows.at = q.at; if (R.S.coin === c && R.CH.redraw && !(R.CH.busy && R.CH.busy())) R.CH.redraw(); }).catch(() => { q.at = Date.now() - 36e5 + 20000; }).finally(() => { q.busy = false; });
    }
    return q.rows;
  };

  // ---- 全部幣的現價、24h 漲跌：一次請求拿全部，看清單時 15 秒、其他時候 60 秒更新 ----
  let lastTk = 0;
  const tickers = () => {
    if (document.hidden || !R.D.coins) return;
    const pick = document.getElementById('picker'), open_ = !pick.hidden || document.getElementById('watch-tab').classList.contains('on');
    if (Date.now() - lastTk < (open_ ? 15000 : 60000)) return;
    lastTk = Date.now();
    api('market/tickers?instType=SWAP').then((d) => {
      tkOk = Date.now(); setBadge();
      for (const x of d) {
        if (!x.instId.endsWith('-USDT-SWAP')) continue;
        const r = R.coinOf(x.instId.slice(0, -10)); if (!r || !(+x.last > 0)) continue;
        if (r.r7 !== '' && +r.price > 0) r.r7 = String((1 + +r.r7) * +x.last / +r.price - 1);
        r.price = x.last; r.chg24 = +x.open24h ? String(+x.last / +x.open24h - 1) : ''; r.vol24_m = String(+x.volCcy24h * +x.last / 1e6);
      }
      const put = (e, r) => { const v = R.n(r.chg24); e.textContent = R.pct(100 * v); e.classList.toggle('u', v > 0); e.classList.toggle('d', v < 0); };
      document.querySelectorAll('[data-chg]').forEach((e) => { const r = R.coinOf(e.dataset.chg); if (r) put(e, r); });
      R.headChg(); R.renderPulse();
      document.querySelectorAll('[data-px]').forEach((e) => { const r = R.coinOf(e.dataset.px); if (r) e.textContent = R.fp(R.n(r.price)); });
      const pl = document.getElementById('pk-list'); if (!pick.hidden) { const y = pl.scrollTop; R.renderPick(); pl.scrollTop = y; }
    }).catch(() => {});
  };
  setInterval(tickers, 3000);

  // ---- 雲端資料（強平地圖、名單）有新版就重新載入 ----
  const checkMeta = () => fetch('data/meta.json', { cache: 'no-cache' }).then((r) => r.json()).then((m) => {
    if (metaAt && m.at !== metaAt) { if (R.CH.busy && R.CH.busy()) return; key = null; R.loadAll().catch(() => {}); }   // 手指正在圖上：先不換，也不記成「看過了」，下一分鐘再試
    metaAt = m.at;
  }).catch(() => {});
  checkMeta(); setInterval(checkMeta, 60000);

  // ---- 手機回到前景：重連、補資料 ----
  const back = () => {
    if (document.hidden) return;
    Object.values(sockets).forEach((s) => s.wake());
    key = null; lastTk = 0; if (R.S && document.getElementById('chart-tab').classList.contains('on')) R.drawChart();
    checkMeta();
  };
  document.addEventListener('visibilitychange', back); addEventListener('online', back);
})();
// 裝成 App、秒開、自動換新版：剛打開就直接換；正在用就顯示小按鈕，或等你切出去再回來時換
if ('serviceWorker' in navigator) (() => {
  const sw = navigator.serviceWorker, had = !!sw.controller; let touched = false, wait = false, last = Date.now();
  addEventListener('pointerdown', () => { touched = true; }, { capture: true, once: true });
  const go = () => location.reload();
  sw.addEventListener('controllerchange', () => {
    if (!had || wait) return; wait = true;
    if (document.hidden || !touched && performance.now() < 15000) { go(); return; }
    const b = document.createElement('button'); b.id = 'newver'; b.type = 'button'; b.textContent = '有新版本，點一下更新'; b.addEventListener('click', go); document.body.append(b);
  });
  addEventListener('load', () => sw.register('sw.js', { updateViaCache: 'none' }).then((r) => {
    document.addEventListener('visibilitychange', () => { if (wait) { go(); return; } if (!document.hidden && Date.now() - last > 6e5) { last = Date.now(); r.update().catch(() => {}); } });
  }).catch(() => {}));
})();
