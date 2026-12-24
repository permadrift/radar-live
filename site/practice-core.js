// 盲測練習場的計算核心（不碰畫面，方便單獨測試）
(function (g) {
  const COST = 0.0014, Q = 900, PRE = 960;
  // 題目解碼：價格以出題當下＝100
  function rows(a, t0, step) {
    const out = []; let c = 0;
    for (let i = 0; i < a.length; i += 5) { const o = c + a[i], k = o + a[i + 1]; out.push({ t: t0 + (i / 5) * step, o: o / 200, h: (Math.max(o, k) + a[i + 2]) / 200, l: (Math.min(o, k) - a[i + 3]) / 200, c: k / 200, v: a[i + 4] / 100 }); c = k; }
    return out;
  }
  const decode = (q) => ({ s: q.s, t: q.t, h1: rows(q.h1, q.h0, 3600), m15: rows(q.m15, q.t - PRE * Q, Q) });
  // 把 K 線合成較大的時區（UTC 對齊，跟交易所一樣）；tf＝900 直接用 15 分
  function agg(P, tf, cur) {
    const m = P.m15.slice(0, cur); if (tf === 900) return m;
    const src = P.h1.map((x) => [x, 4]).concat(m.map((x) => [x, 1])), out = []; let b = null;
    const vh = P.h1.length ? P.h1.reduce((s, x) => s + x.v, 0) / P.h1.length : 1;
    for (const [x, w] of src) { const k = Math.floor(x.t / tf) * tf, v = w === 4 ? (x.v / vh) * 4 : x.v; if (!b || b.t !== k) out.push(b = { t: k, o: x.o, h: x.h, l: x.l, c: x.c, v }); else { b.h = Math.max(b.h, x.h); b.l = Math.min(b.l, x.l); b.c = x.c; b.v += v; } }
    return out;
  }
  function atr(b, n) { let s = 0, k = 0; for (let i = Math.max(1, b.length - n); i < b.length; i++) { s += Math.max(b[i].h, b[i - 1].c) - Math.min(b[i].l, b[i - 1].c); k++; } return k ? s / k : 1; }
  // 走一根 15 分 K。同一根同時碰到止損和止盈，一律算止損（保守）
  function step(o, x, i) {
    const s = o.side; let fresh = false;
    if (o.st === 'wait') { if (!(x.l <= o.entry && x.h >= o.entry)) { return o; } o.st = 'open'; o.i0 = i; fresh = true; }
    if (o.st !== 'open') return o;
    if (s * ((s > 0 ? x.l : x.h) - o.sl) <= 0) { const gap = !fresh && s * (x.o - o.sl) < 0; return close(o, gap ? x.o : o.sl, i, '止損'); }
    if (fresh ? s * (x.c - o.tp) >= 0 : s * ((s > 0 ? x.h : x.l) - o.tp) >= 0) return close(o, o.tp, i, '止盈');
    return o;
  }
  function close(o, px, i, why) { o.st = 'done'; o.exit = px; o.i1 = i; o.why = why; o.r = R(o, px); return o; }
  const R = (o, px) => (o.side * (px - o.entry) - COST * o.entry) / o.risk;
  const open = (side, entry, sl, tp, mkt, i) => ({ side, entry, sl, tp, risk: Math.abs(entry - sl), st: mkt ? 'open' : 'wait', i0: i, i1: null });
  const valid = (side, e, sl, tp) => side * (e - sl) > e * 0.0005 && side * (tp - e) > 0;
  // 對照組：同一時間、同樣距離，方向相反會怎樣（用來分辨是看對方向，還是剛好）
  function mirror(o, m15) { const z = open(-o.side, o.entry, 2 * o.entry - o.sl0, 2 * o.entry - o.tp0, true, o.i0); for (let i = o.i0 + (o.pend ? 1 : 0); i < m15.length && z.st !== 'done'; i++) step(z, m15[i], i); if (z.st !== 'done') close(z, m15[m15.length - 1].c, m15.length - 1, ''); return z.r; }
  // 重抽 4000 次算 95% 範圍（固定種子，重開結果不變）
  function ci(v, nb) { if (v.length < 2) return [NaN, NaN]; let s = 1234567; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296), m = []; for (let k = 0; k < (nb || 4000); k++) { let z = 0; for (let i = 0; i < v.length; i++) z += v[Math.floor(rnd() * v.length)]; m.push(z / v.length); } m.sort((a, b) => a - b); return [m[Math.floor(m.length * 0.025)], m[Math.floor(m.length * 0.975)]]; }
  const mean = (v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN);
  function stats(T) { const r = T.map((x) => x.r), e = T.map((x) => (x.r - x.m) / 2), w = r.filter((x) => x > 0), l = r.filter((x) => x <= 0); let c = 0, pk = 0, dd = 0; const eq = r.map((x) => { c += x; pk = Math.max(pk, c); dd = Math.min(dd, c - pk); return c; }); return { n: r.length, win: w.length / r.length, avg: mean(r), ci: ci(r), edge: mean(e), eci: ci(e), sum: c, dd, eq, aw: mean(w), al: mean(l) }; }
  function verdict(s) {
    if (!s.n) return ['還沒有紀錄', '先做幾題看看。'];
    if (s.n < 30) return [`再做 ${30 - s.n} 單才看得出方向`, '單數太少，現在的輸贏大多是運氣。'];
    const ok = s.ci[0] > 0, bad = s.ci[1] < 0;
    if (s.n < 100) return [ok ? '目前是好的跡象，還不能下結論' : bad ? '目前偏虧，先找出最常虧的型態' : '目前分不出是實力還是運氣', `做滿 100 單再看，還差 ${100 - s.n} 單。`];
    if (ok && s.eci[0] > 0) return ['有優勢的跡象', '平均有賺，而且方向比亂猜準。下一步是用很小的真錢或模擬盤確認。'];
    if (ok) return ['有賺，但不確定是看對方向', '可能是這批題目剛好順著你的做法，再多做一些。'];
    if (bad) return ['目前的做法會虧錢', '先看下面哪種型態虧最多，停掉那一種。'];
    return ['還看不出優勢', '賺賠差不多，扣掉運氣後分不出來。'];
  }
  g.QuizCore = { COST, Q, PRE, decode, agg, atr, step, close, R, open, valid, mirror, ci, stats, verdict };
})(typeof window === 'undefined' ? module.exports : window);
