// 盲測練習場：畫面、手勢、下單流程。成績只存在這台裝置
(() => {
  const C = QuizCore, $ = (i) => document.getElementById(i), KEY = 'radar.quiz', PRE = C.PRE, WAIT = 192;
  const TAGS = ['順勢突破', '回踩續走', '掃高低點反轉', '區間上下緣', '頸線型態', '趨勢線', '憑感覺'], WK = '日一二三四五六';
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  // 讀進來的成績只留認得的欄位（可能來自匯入的檔案）
  const WHY = ['止損', '止盈', '自己平倉', '題目結束'], num = (x) => typeof x === 'number' && isFinite(x), clean = (d) => ({ used: d.used.filter((x) => Number.isInteger(x) && x >= 0 && x < 1000), skip: Number.isInteger(d.skip) ? d.skip : 0, trades: d.trades.slice(0, 5000).filter((t) => t && ['q', 'r', 'm', 'rr', 'sl', 'bars', 'd', 'at'].every((k) => num(t[k])) && (t.side === 1 || t.side === -1) && TAGS.includes(t.tag) && WHY.includes(t.why) && /^[A-Z0-9]{1,20}$/.test(t.s)) });
  const load = () => { try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && Array.isArray(d.trades) && Array.isArray(d.used)) return clean(d); } catch (e) {} return { trades: [], used: [], skip: 0 }; };
  let D = load(), N = 0, P = null, id = null, cur = PRE, st = 'load', ord = null, tag = null, tf = 900, bars = [], timer = null, draws = [], tool = null, sel = null, lv = false, ma = false, bad = false;
  const V = {}; const view = () => (V[tf] = V[tf] || { bw: tf === 900 ? 5 : 7, off: 0, y: null });
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(D)); bad = false; } catch (e) { bad = true; } };
  const pct = (x, d = 2) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(d) + '%', rr = (x) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(2) + 'R', cls = (x) => (x > 0 ? 'up' : x < 0 ? 'dn' : '');
  const px = (x) => x.toFixed(2), last = () => P.m15[cur - 1].c, tw = (t) => new Date((t + 28800) * 1000), p2 = (n) => String(n).padStart(2, '0');
  const dayNo = (t) => Math.floor((t + 28800) / 86400) - Math.floor((P.t + 28800) / 86400);
  const when = (t) => { const d = tw(t), n = dayNo(t); return `${n === 0 ? '出題日' : n < 0 ? `${-n} 天前` : `${n} 天後`}（${WK[d.getUTCDay()]}）` + (tf < 86400 ? ` ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}` : ''); };

  /* ───── 圖 ───── */
  const cv = $('cv'), g = cv.getContext('2d'); let W = 0, H = 0, AX = 58, BT = 24, col = {}, Y = { lo: 0, hi: 1 }, cross = null, raf = 0;
  const pal = () => { col = { ink: css('--ink'), mute: css('--mute'), line: css('--line'), up: css('--up'), dn: css('--dn'), hot: css('--hot'), blue: css('--blue'), panel: css('--panel'), on: css('--on') }; };
  const size = () => { const r = $('box').getBoundingClientRect(), k = Math.min(3, window.devicePixelRatio || 1); W = r.width; H = r.height; cv.width = Math.round(W * k); cv.height = Math.round(H * k); g.setTransform(k, 0, 0, k, 0, 0); draw(); };
  const pw = () => W - AX, ph = () => H - BT;
  const RIGHT = 6, xOf = (i) => pw() - (bars.length - 1 - i + RIGHT - view().off) * view().bw, iOf = (x) => bars.length - 1 + RIGHT - view().off - (pw() - x) / view().bw;
  const yOf = (p) => ((Y.hi - p) / (Y.hi - Y.lo)) * ph(), pOf = (y) => Y.hi - (y / ph()) * (Y.hi - Y.lo);
  const tOf = (i) => { const n = bars.length - 1; if (i <= 0) return bars[0].t + i * tf; if (i >= n) return bars[n].t + (i - n) * tf; const a = Math.floor(i); return bars[a].t + (i - a) * (bars[a + 1].t - bars[a].t); };
  const iT = (t) => { const n = bars.length - 1; if (t <= bars[0].t) return (t - bars[0].t) / tf; if (t >= bars[n].t) return n + (t - bars[n].t) / tf; let a = 0, b = n; while (b - a > 1) { const m = (a + b) >> 1; if (bars[m].t <= t) a = m; else b = m; } return a + (t - bars[a].t) / (bars[a + 1].t - bars[a].t); };
  function draw() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); }); }
  function label(y, txt, bg, fg) { g.font = '600 11px ' + css('--f'); g.fillStyle = bg; const yy = Math.max(9, Math.min(ph() - 9, y)); g.beginPath(); g.roundRect(pw() + 2, yy - 9, AX - 4, 18, 4); g.fill(); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, pw() + AX / 2, yy + 0.5); }
  function levels() {
    const t = P.m15[cur - 1].t, d0 = Math.floor(t / 86400) * 86400, w0 = Math.floor((t - 345600) / 604800) * 604800 + 345600, s = P.h1.concat(P.m15.slice(0, cur)), pick = (a, b) => s.filter((x) => x.t >= a && x.t < b), hi = (z) => Math.max(...z.map((x) => x.h)), lo = (z) => Math.min(...z.map((x) => x.l)), o = [];
    const a = pick(d0 - 86400, d0), w = pick(w0 - 604800, w0), n = pick(d0, t + 1);
    if (a.length) o.push(['PDH', hi(a)], ['PDL', lo(a)]); if (n.length) o.push(['D OPEN', n[0].o]); if (w.length) o.push(['PWH', hi(w)], ['PWL', lo(w)]); return o;
  }
  const ema = (n) => { const k = 2 / (n + 1), o = []; let e = bars[0].c; for (const b of bars) o.push(e += (b.c - e) * k); return o; };
  function paint() {
    if (!P || W < 40) { g.clearRect(0, 0, W, H); return; }
    const v = view(), w = pw(), h = ph(), a = Math.max(0, Math.floor(iOf(0)) - 1), b = Math.min(bars.length - 1, Math.ceil(iOf(w)) + 1); g.clearRect(0, 0, W, H);
    if (v.y) Y = v.y; else { let lo = Infinity, hi = -Infinity; for (let i = a; i <= b; i++) { lo = Math.min(lo, bars[i].l); hi = Math.max(hi, bars[i].h); } if (lo === Infinity) { lo = 99; hi = 101; } if (ord && st !== 'done') for (const k of ['entry', 'sl', 'tp']) { lo = Math.min(lo, ord[k]); hi = Math.max(hi, ord[k]); } const m = (hi - lo || 1) * 0.08; Y = { lo: lo - m * 2, hi: hi + m + ((hi - lo || 1) * 30) / h }; }
    g.save(); g.beginPath(); g.rect(0, 0, w, h); g.clip();
    // 格線與價格
    const sp = Y.hi - Y.lo, raw = sp / Math.max(3, h / 60), e = 10 ** Math.floor(Math.log10(raw)), stp = [1, 2, 5, 10].map((x) => x * e).find((x) => x >= raw), dec = Math.max(stp < 0.1 ? 2 : stp < 1 ? 1 : 0, 0), tick = []; for (let p = Math.ceil(Y.lo / stp) * stp; p < Y.hi; p += stp) tick.push(p);
    g.strokeStyle = col.line; g.lineWidth = 1; g.beginPath(); for (const p of tick) { const y = Math.round(yOf(p)) + 0.5; g.moveTo(0, y); g.lineTo(w, y); } g.stroke();
    // 量
    let mv = 0; for (let i = a; i <= b; i++) mv = Math.max(mv, bars[i].v); const bw = Math.max(1, v.bw * 0.7); g.globalAlpha = 0.28; for (let i = a; i <= b; i++) { const x = bars[i]; g.fillStyle = x.c >= x.o ? col.up : col.dn; const z = (x.v / (mv || 1)) * h * 0.14; g.fillRect(xOf(i) - bw / 2, h - z, bw, z); } g.globalAlpha = 1;
    // K 棒
    for (const s of [1, -1]) { g.fillStyle = g.strokeStyle = s > 0 ? col.up : col.dn; g.beginPath(); for (let i = a; i <= b; i++) { const x = bars[i]; if ((x.c >= x.o ? 1 : -1) !== s) continue; const X = xOf(i); g.moveTo(X, yOf(x.h)); g.lineTo(X, yOf(x.l)); } g.lineWidth = Math.min(1.5, Math.max(1, v.bw * 0.14)); g.stroke(); if (v.bw > 2) for (let i = a; i <= b; i++) { const x = bars[i]; if ((x.c >= x.o ? 1 : -1) !== s) continue; const y1 = yOf(Math.max(x.o, x.c)), y2 = yOf(Math.min(x.o, x.c)); g.fillRect(xOf(i) - bw / 2, y1, bw, Math.max(1, y2 - y1)); } }
    if (ma) for (const [n, c] of [[20, col.hot], [100, col.blue]]) { const m = ema(n); g.strokeStyle = c; g.lineWidth = 1.4; g.beginPath(); for (let i = a; i <= b; i++) i === a ? g.moveTo(xOf(i), yOf(m[i])) : g.lineTo(xOf(i), yOf(m[i])); g.stroke(); }
    if (lv) { g.font = '600 10px ' + css('--f'); g.textAlign = 'left'; for (const [n, p] of levels()) { const y = yOf(p); g.strokeStyle = col.blue; g.globalAlpha = 0.65; g.setLineDash([5, 4]); g.lineWidth = 1; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; g.fillStyle = col.blue; g.textBaseline = y < 44 ? 'top' : 'bottom'; g.fillText(n, 8, y < 44 ? Math.max(y + 3, 28) : y - 2); } }
    // 出題那一刻
    if (cur > PRE) { const X = xOf(iT(P.t) - (tf === 900 ? 0.5 : 0)); g.strokeStyle = col.mute; g.globalAlpha = 0.5; g.setLineDash([2, 4]); g.beginPath(); g.moveTo(X, 0); g.lineTo(X, h); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; }
    // 畫線
    draws.forEach((d, k) => { const on = k === sel; g.strokeStyle = col.hot; g.lineWidth = on ? 2.4 : 1.6; const y1 = yOf(d.p1); g.beginPath(); if (d.k === 'h') { g.moveTo(0, y1); g.lineTo(w, y1); g.stroke(); } else { const x1 = xOf(iT(d.t1)), x2 = xOf(iT(d.t2)), y2 = yOf(d.p2); if (d.k === 'r') { g.globalAlpha = 0.13; g.fillStyle = col.hot; g.fillRect(x1, y1, x2 - x1, y2 - y1); g.globalAlpha = 1; g.strokeRect(x1, y1, x2 - x1, y2 - y1); } else { g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); } if (on) for (const [X, Z] of [[x1, y1], [x2, y2]]) { g.fillStyle = col.panel; g.beginPath(); g.arc(X, Z, 5, 0, 7); g.fill(); g.stroke(); } } });
    // 多空倉位
    if (ord) { const x1 = Math.max(0, st === 'order' || ord.st === 'wait' ? xOf(bars.length - 1) : xOf(iT(P.m15[ord.i0].t))), x2 = st === 'done' ? Math.max(x1 + 6, xOf(iT(P.m15[ord.i1].t))) : w, ye = yOf(ord.entry), box = (p, c) => { g.globalAlpha = 0.16; g.fillStyle = c; g.fillRect(x1, Math.min(ye, yOf(p)), x2 - x1, Math.abs(yOf(p) - ye)); g.globalAlpha = 1; }; box(ord.tp, col.up); box(ord.sl0 != null && st === 'done' ? ord.sl0 : ord.sl, col.dn); for (const [p, c] of [[ord.tp, col.up], [ord.sl, col.dn], [ord.entry, col.ink]]) { g.strokeStyle = c; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x1, yOf(p)); g.lineTo(x2, yOf(p)); g.stroke(); } if (st === 'done') { g.fillStyle = ord.r > 0 ? col.up : col.dn; g.beginPath(); g.arc(x2, yOf(ord.exit), 4.5, 0, 7); g.fill(); } }
    if (cross) { const i = Math.round(iOf(cross.x)); g.strokeStyle = col.mute; g.lineWidth = 1; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(xOf(i), 0); g.lineTo(xOf(i), h); g.moveTo(0, cross.y); g.lineTo(w, cross.y); g.stroke(); g.setLineDash([]); }
    g.restore();
    g.fillStyle = col.mute; g.font = '11px ' + css('--f'); g.textAlign = 'center'; g.textBaseline = 'middle'; const busy = [last(), ...(ord && st !== 'done' ? [ord.sl, ord.tp, ord.entry] : []), ...(cross ? [pOf(cross.y)] : [])].map(yOf); for (const p of tick) { const y = yOf(p); if (y > 8 && y < h - 8 && busy.every((z) => Math.abs(z - y) > 15)) g.fillText(p.toFixed(dec), w + AX / 2, y); }
    // 時間（台灣時間，只寫第幾天，不寫日期）
    const dx = tf >= 14400 ? 74 : 62; let lx = -99; for (let i = a; i <= b; i++) { const d = tw(bars[i].t), X = xOf(i), m0 = d.getUTCHours() === 0 && d.getUTCMinutes() === 0; if (X < 26 || X > w - 26 || X - lx < dx) continue; const big = tf < 14400 ? d.getUTCMinutes() === 0 && d.getUTCHours() % (v.bw * (86400 / tf) > 400 ? 3 : v.bw * (86400 / tf) > 200 ? 6 : 12) === 0 : true; if (!big) continue; lx = X; const n = dayNo(bars[i].t); g.fillText(m0 || tf >= 14400 ? (n === 0 ? '當天' : (n > 0 ? '+' : '−') + Math.abs(n) + '天') : p2(d.getUTCHours()) + ':00', X, h + BT / 2); }
    const L = last(); label(yOf(L), px(L), col.ink, col.panel); if (ord && st !== 'done') { label(yOf(ord.tp), px(ord.tp), col.up, col.on); label(yOf(ord.sl), px(ord.sl), col.dn, col.on); if (Math.abs(ord.entry - L) > 1e-9) label(yOf(ord.entry), px(ord.entry), col.mute, col.panel); } if (cross) label(cross.y, px(pOf(cross.y)), col.mute, col.panel);
    const i = cross ? Math.max(0, Math.min(bars.length - 1, Math.round(iOf(cross.x)))) : bars.length - 1, x = bars[i]; $('ohlc').textContent = W < 350 ? `${when(x.t)}　收 ${px(x.c)}` : W < 520 ? `${when(x.t)}　高 ${px(x.h)}　低 ${px(x.l)}　收 ${px(x.c)}` : `${when(x.t)}　開 ${px(x.o)}　高 ${px(x.h)}　低 ${px(x.l)}　收 ${px(x.c)}　${pct((x.c / x.o - 1) * 100)}`;
    $('auto').hidden = !(Math.abs(v.off - home()) > 25 || v.y);
  }
  const rebuild = () => { bars = C.agg(P, tf, cur); draw(); };

  /* ───── 手勢 ───── */
  const pt = new Map(); let act = null, hold = 0, lastTap = 0;
  const xy = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const seg = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); };
  const pts = (d) => ({ a: { x: xOf(iT(d.t1)), y: yOf(d.p1) }, b: { x: xOf(iT(d.t2)), y: yOf(d.p2) } });
  function hitDraw(p, tol) { for (let k = draws.length - 1; k >= 0; k--) { const d = draws[k]; if (d.k === 'h') { if (Math.abs(p.y - yOf(d.p1)) < tol) return { k, m: 'all' }; continue; } const { a, b } = pts(d); if (Math.hypot(p.x - a.x, p.y - a.y) < tol + 4) return { k, m: 1 }; if (Math.hypot(p.x - b.x, p.y - b.y) < tol + 4) return { k, m: 2 }; const c = { x: b.x, y: a.y }, e = { x: a.x, y: b.y }; if (d.k === 't' ? seg(p, a, b) < tol : Math.min(seg(p, a, c), seg(p, c, b), seg(p, b, e), seg(p, e, a)) < tol) return { k, m: 'all' }; } return null; }
  function hitOrd(p, tol) { if (!ord || st === 'done') return null; let best = null; for (const k of ['sl', 'tp', 'entry']) { if (st === 'live' && k === 'entry') continue; const d = Math.abs(p.y - yOf(ord[k])); if (d < tol && (!best || d < best.d)) best = { k, d }; } return best && best.k; }
  const snap = () => { const v = view(); if (!v.y) v.y = { ...Y }; };
  cv.addEventListener('pointerdown', (e) => {
    if (!P) return; cv.setPointerCapture(e.pointerId); const p = xy(e), touch = e.pointerType !== 'mouse', tol = touch ? 15 : 7; pt.set(e.pointerId, p); clearTimeout(hold);
    if (pt.size === 2) { const [a, b] = [...pt.values()]; if (act && act.m === 'new') draws.pop(); act = { m: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y), bw: view().bw, i: iOf((a.x + b.x) / 2), x: (a.x + b.x) / 2 }; cross = null; return draw(); }
    if (pt.size > 2) return; cross = null;
    if (p.x > pw()) { act = { m: 'yscale', y: p.y, r: { ...Y } }; return; }
    if (tool) { const t = tOf(iOf(p.x)), v = pOf(p.y); draws.push({ k: tool, t1: t, p1: v, t2: t, p2: v }); sel = draws.length - 1; act = { m: 'new', d: draws[sel], s: p }; snap(); return draw(); }
    const o = hitOrd(p, tol); if (o) { snap(); act = { m: 'ord', k: o, dy: p.y - yOf(ord[o]) }; return; }
    const h = hitDraw(p, tol); if (h) { sel = h.k; const d = draws[h.k]; act = { m: 'mv', h, d, o: { ...d }, i: iOf(p.x), v: pOf(p.y) }; snap(); tools(); return draw(); }
    if (sel !== null) { sel = null; tools(); } act = { m: 'pan', x: p.x, y: p.y, off: view().off, r: { ...Y }, s: p, moved: false };
    if (touch) hold = setTimeout(() => { if (act && act.m === 'pan' && !act.moved) { act = { m: 'cross' }; cross = p; draw(); } }, 320); draw();
  });
  cv.addEventListener('pointermove', (e) => {
    const p = xy(e); if (!pt.has(e.pointerId)) { if (e.pointerType === 'mouse' && P) { cross = p.x < pw() && p.y < ph() ? p : null; cv.style.cursor = p.x > pw() ? 'ns-resize' : hitOrd(p, 7) ? 'ns-resize' : hitDraw(p, 7) ? 'move' : 'crosshair'; draw(); } return; }
    pt.set(e.pointerId, p); if (!act) return; const v = view();
    if (act.m === 'pinch' && pt.size >= 2) { const [a, b] = [...pt.values()], d = Math.hypot(a.x - b.x, a.y - b.y), x = (a.x + b.x) / 2; v.bw = Math.max(1.2, Math.min(40, (act.bw * d) / (act.d || 1))); v.off = bars.length - 1 + RIGHT - act.i - (pw() - x) / v.bw; clampX(); }
    else if (act.m === 'yscale') { const k = Math.exp((p.y - act.y) / 180), m = (act.r.hi + act.r.lo) / 2, s = ((act.r.hi - act.r.lo) / 2) * k; v.y = { lo: m - s, hi: m + s }; }
    else if (act.m === 'pan') { if (!act.moved && Math.hypot(p.x - act.s.x, p.y - act.s.y) < 4) return; act.moved = true; clearTimeout(hold); v.off = act.off + (p.x - act.x) / v.bw; clampX(); if (v.y) { const d = ((p.y - act.y) / ph()) * (act.r.hi - act.r.lo); v.y = { lo: act.r.lo + d, hi: act.r.hi + d }; } }
    else if (act.m === 'cross') cross = { x: Math.min(p.x, pw() - 1), y: Math.min(p.y, ph() - 1) };
    else if (act.m === 'new') { act.d.t2 = tOf(iOf(p.x)); act.d.p2 = pOf(p.y); if (act.d.k === 'h') act.d.p1 = act.d.p2; }
    else if (act.m === 'mv') { const { d, o, h } = act, di = iOf(p.x) - act.i, dp = pOf(p.y) - act.v; if (h.m !== 2) { d.p1 = o.p1 + dp; d.t1 = tOf(iT(o.t1) + di); } if (h.m !== 1) { d.p2 = o.p2 + dp; d.t2 = tOf(iT(o.t2) + di); } }
    else if (act.m === 'ord') moveOrd(act.k, pOf(p.y - act.dy));
    draw();
  });
  const up = (e) => {
    if (!pt.has(e.pointerId)) return; const p = pt.get(e.pointerId); pt.delete(e.pointerId); clearTimeout(hold); const a = act; if (pt.size) { act = null; return; } act = null; if (!a) return;
    if (a.m === 'new') { if (a.d.k !== 'h' && Math.hypot(p.x - a.s.x, p.y - a.s.y) < 8) { draws.pop(); sel = null; tip('按住拖出線段，再放開'); } tool = null; tools(); }
    if (a.m === 'cross') cross = null;
    if (a.m === 'pan' && !a.moved) { const n = Date.now(); if (n - lastTap < 320) reset(); lastTap = n; } draw();
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !pt.size) { cross = null; draw(); } });
  cv.addEventListener('wheel', (e) => { if (!P) return; e.preventDefault(); const v = view(), p = xy(e), i = iOf(p.x); if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) v.off -= e.deltaX / v.bw; else { v.bw = Math.max(1.2, Math.min(40, v.bw * Math.exp(-e.deltaY * 0.0015))); v.off = bars.length - 1 + RIGHT - i - (pw() - p.x) / v.bw; } clampX(); draw(); }, { passive: false });
  function clampX() { const v = view(), n = pw() / v.bw; v.off = Math.max(-n * 0.7, Math.min(bars.length + RIGHT - Math.min(10, n / 2), v.off)); }
  const home = () => (ord && st !== 'done' ? -Math.min(24, 84 / view().bw) : 0);   // 有單時右邊多留空間放倉位圖
  function reset() { const v = view(); v.off = home(); v.y = null; draw(); }
  $('auto').onclick = reset;

  /* ───── 工具列 ───── */
  let tipT = 0; const tip = (s) => { $('tip').textContent = s; $('tip').hidden = false; clearTimeout(tipT); tipT = setTimeout(() => { $('tip').hidden = true; }, 2600); };
  function tools() { document.querySelectorAll('[data-tf]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.tf === tf)); document.querySelectorAll('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tool === tool)); $('b-lv').setAttribute('aria-pressed', lv); $('b-ma').setAttribute('aria-pressed', ma); $('b-del').textContent = sel !== null ? '刪這條' : '清除畫線'; }
  document.querySelectorAll('[data-tf]').forEach((b) => (b.onclick = () => { tf = +b.dataset.tf; view().y = null; tools(); if (P) rebuild(); }));
  document.querySelectorAll('[data-tool]').forEach((b) => (b.onclick = () => { tool = tool === b.dataset.tool ? null : b.dataset.tool; sel = null; if (tool) tip(tool === 'h' ? '在圖上點一下' : '在圖上按住拖拉'); tools(); draw(); }));
  $('b-del').onclick = () => { if (sel !== null) draws.splice(sel, 1); else draws = []; sel = null; tools(); draw(); };
  $('b-lv').onclick = () => { lv = !lv; tools(); draw(); }; $('b-ma').onclick = () => { ma = !ma; tools(); draw(); if (ma) tip('金色 20 根、藍色 100 根'); };

  /* ───── 流程 ───── */
  const el = (h) => { $('panel').innerHTML = h; }, on = (i, f) => { const b = $(i); if (b) b.onclick = f; };
  const kv = (a) => '<div class="kv">' + a.map(([k, v, c]) => `<div>${k}<b class="${c || ''}">${v}</b></div>`).join('') + '</div>';
  const count = () => { $('cnt').textContent = `已做 ${D.trades.length} 單`; };
  function moveOrd(k, p) {
    const s = ord.side, e = ord.entry; p = Math.max(1, p);
    if (st === 'live') { const L = last(); if (k === 'sl') ord.sl = s > 0 ? Math.min(p, L * 0.9995) : Math.max(p, L * 1.0005); if (k === 'tp') ord.tp = s > 0 ? Math.max(p, L * 1.0005) : Math.min(p, L * 0.9995); return panel(); }
    if (k === 'entry') { const L = last(); if (Math.abs(p / L - 1) < 0.0008) p = L; const d = p - e; ord.entry = p; ord.sl += d; ord.tp += d; }
    if (k === 'sl') ord.sl = s > 0 ? Math.min(p, e * 0.999) : Math.max(p, e * 1.001);
    if (k === 'tp') ord.tp = s > 0 ? Math.max(p, e * 1.0005) : Math.min(p, e * 0.9995);
    ord.risk = Math.abs(ord.entry - ord.sl); panel();
  }
  function begin(side) { const L = last(), a = Math.max(L * 0.003, 1.5 * C.atr(C.agg(P, 3600, cur), 14)); ord = C.open(side, L, L - side * a, L + side * a * 2, true, cur); tag = null; st = 'order'; view().off = home(); view().y = null; panel(); draw(); }
  function send() {
    const mkt = Math.abs(ord.entry - last()) < 1e-9; if (!C.valid(ord.side, ord.entry, ord.sl, ord.tp)) return tip('止損或止盈的位置不對');
    ord = Object.assign(C.open(ord.side, ord.entry, ord.sl, ord.tp, mkt, cur), { sl0: ord.sl, tp0: ord.tp, pend: !mkt, tag: tag || '憑感覺', at: cur }); st = 'live'; view().y = null; view().off = home(); panel(); play(true);
  }
  function fwd(n) {
    for (let i = 0; i < n; i++) {
      if (cur >= P.m15.length || (st === 'look' && cur >= PRE + WAIT)) break; const x = P.m15[cur];
      if (st === 'live') C.step(ord, x, cur); cur++;
      if (st === 'live' && ord.st === 'wait' && cur - ord.at >= WAIT) { play(false); ord = null; st = 'look'; tip('掛單等了兩天沒成交，已取消'); break; }
      if (st === 'live' && ord.st === 'done') { finish(); break; }
      if (cur >= P.m15.length && st === 'live') { if (ord.st === 'open') { C.close(ord, last(), cur - 1, '題目結束'); finish(); } else { ord = null; st = 'look'; } break; }
    }
    rebuild(); panel();
  }
  function play(v) { clearInterval(timer); timer = null; if (v && st === 'live') timer = setInterval(() => { if (document.hidden) return; fwd(1); if (st !== 'live') play(false); }, 170); panel(); }
  function finish() {
    play(false); st = 'done'; view().off = 0; view().y = null; const m = C.mirror(ord, P.m15), o = ord;
    D.trades.push({ q: id, side: o.side, tag: o.tag, r: +o.r.toFixed(4), m: +m.toFixed(4), rr: +(Math.abs(o.tp0 - o.entry) / o.risk).toFixed(2), sl: +((o.risk / o.entry) * 100).toFixed(2), why: o.why, bars: o.i1 - o.i0, s: P.s, d: P.t, at: Date.now() }); use(); save(); count();
  }
  const use = () => { if (!D.used.includes(id)) D.used.push(id); };
  function panel() {
    if (st === 'look') {
      const left = PRE + WAIT - cur; el(`<p class="msg"><b>看圖決定。</b>可以先畫線、切時區，或往前走幾根再下單。沒把握就跳過。</p><div class="row act"><button class="b long" id="p-l" type="button">做多</button><button class="b short" id="p-s" type="button">做空</button></div><div class="row act"><button class="b" id="p-1" type="button" ${left < 1 ? 'disabled' : ''}>走 1 根</button><button class="b" id="p-4" type="button" ${left < 1 ? 'disabled' : ''}>走 1 小時</button><button class="b" id="p-k" type="button">跳過這題</button></div>`);
      on('p-l', () => begin(1)); on('p-s', () => begin(-1)); on('p-1', () => fwd(1)); on('p-4', () => fwd(4)); on('p-k', () => { D.skip++; use(); save(); next(); });
    } else if (st === 'order') {
      const s = ord.risk / ord.entry, usd = Math.min(1 / s, 999), mk = Math.abs(ord.entry - last()) < 1e-9; const sc = $('panel').querySelector('.chips'), keep = sc ? sc.scrollLeft : 0;
      el(`<p class="msg"><b>${ord.side > 0 ? '做多' : '做空'}・${mk ? '現價進場' : '掛單等價格到'}</b>　拖圖上的線調整進場、止損、止盈</p>` + kv([['止損', pct(-s * 100), 'dn'], ['止盈', pct((Math.abs(ord.tp - ord.entry) / ord.entry) * 100), 'up'], ['盈虧比', (Math.abs(ord.tp - ord.entry) / ord.risk).toFixed(1)], ['賠 1U 的倉位', `${usd.toFixed(0)}U`]]) + `<div class="chips" role="group" aria-label="進場理由">` + TAGS.map((t) => `<button type="button" data-tag="${t}" aria-pressed="${t === tag}">${t}</button>`).join('') + `</div><div class="row act"><button class="b" id="o-x" type="button">取消</button><button class="b go" id="o-go" type="button" ${tag ? '' : 'disabled'}>${tag ? '送出' : '先選進場理由'}</button></div>`);
      $('panel').querySelector('.chips').scrollLeft = keep; $('panel').querySelectorAll('[data-tag]').forEach((b) => (b.onclick = () => { tag = b.dataset.tag; panel(); })); on('o-x', () => { ord = null; st = 'look'; view().y = null; panel(); draw(); }); on('o-go', send);
    } else if (st === 'live') {
      const w = ord.st === 'wait', r = w ? 0 : C.R(ord, last()); if (timer && $('l-r') && $('l-p').textContent === '暫停') { $('l-r').textContent = w ? '等成交' : rr(r); $('l-r').className = w ? '' : cls(r); $('l-t').textContent = `${((cur - (w ? ord.at : ord.i0)) / 4).toFixed(1)} 小時`; $('l-x').textContent = w ? '取消掛單' : '平倉'; return; }
      el(kv([['現在', `<span id="l-r" class="${w ? '' : cls(r)}">${w ? '等成交' : rr(r)}</span>`], ['經過', `<span id="l-t">${((cur - (w ? ord.at : ord.i0)) / 4).toFixed(1)} 小時</span>`], ['方向', ord.side > 0 ? '做多' : '做空'], ['理由', ord.tag]]) + `<div class="row act"><button class="b go" id="l-p" type="button">${timer ? '暫停' : '播放'}</button><button class="b" id="l-1" type="button">走 1 根</button><button class="b" id="l-e" type="button">看結果</button><button class="b" id="l-x" type="button">${w ? '取消掛單' : '平倉'}</button></div>`);
      on('l-p', () => play(!timer)); on('l-1', () => { play(false); fwd(1); }); on('l-e', () => { play(false); fwd(9999); }); on('l-x', () => { play(false); if (ord.st === 'wait') { ord = null; st = 'look'; panel(); return draw(); } C.close(ord, last(), cur - 1, '自己平倉'); finish(); rebuild(); panel(); });
    } else if (st === 'done') {
      const t = D.trades[D.trades.length - 1], d = tw(P.t);
      el(`<p class="big ${cls(t.r)}">${rr(t.r)}　<small style="font-size:15px;font-weight:600">${t.why}</small></p><p class="msg">如果每單最多賠 1U，這單${t.r >= 0 ? '賺' : '賠'} ${Math.abs(t.r).toFixed(2)}U（已扣成本）。同時間反方向做會是 ${rr(t.m)}。<br>答案：<b>${P.s}</b>，${d.getUTCFullYear()}/${d.getUTCMonth() + 1}/${d.getUTCDate()}${bad ? '<br><b class="dn">這台裝置存不了成績，請離開無痕模式。</b>' : ''}</p><div class="row act"><button class="b" id="d-f" type="button" ${cur >= P.m15.length ? 'disabled' : ''}>看後面走勢</button><button class="b go" id="d-n" type="button">下一題</button></div>`);
      on('d-f', () => { cur = P.m15.length; rebuild(); panel(); }); on('d-n', next);
    }
  }
  async function next() {
    play(false); st = 'load'; P = null; ord = null; draws = []; sel = tool = null; cross = null; Object.keys(V).forEach((k) => delete V[k]); tools(); el('<p class="msg">出題中…</p>'); draw();
    try {
      if (!N) N = (await (await fetch('quiz/index.json')).json()).n; let left = [...Array(N).keys()].filter((i) => !D.used.includes(i)); if (!left.length) { D.used = []; save(); left = [...Array(N).keys()]; tip('全部題目做完一輪，重新開始'); }
      id = left[crypto.getRandomValues(new Uint32Array(1))[0] % left.length]; const r = await fetch(`quiz/${String(id).padStart(3, '0')}.json`); if (!r.ok) throw new Error(r.status); P = C.decode(await r.json()); cur = PRE; st = 'look'; rebuild(); panel();
    } catch (e) { el('<p class="msg"><b>題目下載失敗。</b>請確認網路後再試一次。</p><div class="row act"><button class="b go" id="n-r" type="button">重試</button></div>'); on('n-r', next); }
  }

  /* ───── 成績與說明 ───── */
  let back = null; const dlg = (h) => { play(false); back = document.activeElement; $('dlg').innerHTML = '<button class="x" id="x-c" type="button">關閉</button>' + h; $('dlg').hidden = $('shade').hidden = false; $('dlg').scrollTop = 0; on('x-c', shut); $('dlg').focus(); }, shut = () => { $('dlg').hidden = $('shade').hidden = true; if (back) back.focus(); };
  $('shade').onclick = shut; document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!$('dlg').hidden) shut(); else { tool = null; sel = null; tools(); draw(); } } if ((e.key === 'Delete' || e.key === 'Backspace') && sel !== null) { draws.splice(sel, 1); sel = null; tools(); draw(); } if (e.key === 'ArrowRight' && $('dlg').hidden && (st === 'look' || st === 'live') && !timer) fwd(1); });
  function group(name, f) { const G = {}; D.trades.forEach((t) => { const k = f(t); (G[k] = G[k] || []).push(t); }); return `<h3>${name}</h3><div class="tbl"><table><thead><tr><th>${name.slice(1)}</th><th>單數</th><th>勝率</th><th>平均</th><th>合計</th></tr></thead><tbody>` + Object.entries(G).map(([k, v]) => [k, C.stats(v)]).sort((a, b) => b[1].sum - a[1].sum).map(([k, s]) => `<tr><td>${k}${s.n < 20 ? ' <small style="color:var(--mute)">太少</small>' : ''}</td><td>${s.n}</td><td>${(s.win * 100).toFixed(0)}%</td><td class="${cls(s.avg)}">${rr(s.avg)}</td><td class="${cls(s.sum)}">${rr(s.sum)}</td></tr>`).join('') + '</tbody></table></div>'; }
  $('b-stat').onclick = () => {
    const s = C.stats(D.trades), [a, b] = C.verdict(s); if (!s.n) { return dlg(`<h2>成績</h2><div class="verdict"><b>${a}</b><span>${b}</span></div>`); }
    const e = [0, ...s.eq], lo = Math.min(...e), hi = Math.max(...e), sp = hi - lo || 1, X = (i) => (i / (e.length - 1)) * 584 + 8, Z = (v) => 108 - ((v - lo) / sp) * 96, f = (x) => rr(x);
    dlg(`<h2>成績</h2><div class="verdict"><b>${a}</b><span>${b}</span></div>` + kv([['單數', s.n], ['勝率', (s.win * 100).toFixed(0) + '%'], ['平均每單', f(s.avg), cls(s.avg)], ['合計', f(s.sum), cls(s.sum)], ['賺的平均', s.aw ? f(s.aw) : '—', 'up'], ['賠的平均', s.al ? f(s.al) : '—', 'dn'], ['最大回落', f(s.dd), 'dn'], ['跳過', D.skip + ' 題']])
      + `<svg class="eq" viewBox="0 0 600 120" preserveAspectRatio="none" role="img" aria-label="累積成績"><path d="M8 ${Z(0)}H592" stroke="var(--mute)" stroke-dasharray="4 4" opacity=".5" vector-effect="non-scaling-stroke"/><path d="M${e.map((v, i) => X(i).toFixed(1) + ' ' + Z(v).toFixed(1)).join('L')}" fill="none" stroke="var(--hot)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`
      + (s.n >= 5 ? `<h3>是實力還是運氣</h3><p>平均每單的可能範圍：<b>${f(s.ci[0])} 到 ${f(s.ci[1])}</b>。整段都大於 0，才比較像真的會賺。<br>比亂選方向多賺：<b>${f(s.edge)}</b>（可能範圍 ${f(s.eci[0])} 到 ${f(s.eci[1])}）。</p>` : '')
      + group('按進場理由', (t) => t.tag) + group('按方向', (t) => (t.side > 0 ? '做多' : '做空')) + group('按盈虧比', (t) => (t.rr < 1.5 ? '1.5 以下' : t.rr < 2.5 ? '1.5～2.5' : '2.5 以上')) + group('按出場', (t) => t.why)
      + `<p style="margin-top:12px">少於 20 單的列先不要當真。1R＝你設的止損距離；每單賠 1U 的話，1R 就是 1U。</p><div class="row"><button class="b" id="s-o" type="button">匯出成績</button><button class="b" id="s-c" type="button">清空重來</button></div>`);
    on('s-o', () => { const u = URL.createObjectURL(new Blob([JSON.stringify(D)], { type: 'application/json' })), k = document.createElement('a'); k.href = u; k.download = 'radar-practice.json'; k.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); });
    let sure = false; on('s-c', () => { if (!sure) { sure = true; $('s-c').textContent = `再按一次，刪掉 ${D.trades.length} 單`; return; } D = { trades: [], used: D.used, skip: 0 }; save(); count(); shut(); });
  };
  const help = () => dlg(`<h2>怎麼練習</h2><p>每題是一段<b>真實發生過</b>的幣圈走勢，幣名和日期都蓋住，價格換成「出題當下＝100」。</p><ol><li>切時區、畫線，看懂現在的狀況。</li><li>有把握就按做多或做空，沒把握就跳過。</li><li>在圖上拖線，調整進場、止損、止盈，再選進場理由。</li><li>送出後 K 線會自己往後走，到止損或止盈就結束，才公布答案。</li></ol><h3>想測得準，要遵守</h3><ul><li>照你平常真的會做的方式下單，不要亂按。</li><li>不要因為輸了就清空重來，那會讓成績變假。</li><li>滿 100 單再看結論。前 30 單的輸贏大多是運氣。</li></ul><h3>規則</h3><ul><li>題目隨機抽，沒有挑漂亮的圖。每題最多往後走 5 天，掛單最多等 2 天。</li><li>每單扣 0.14% 成本，沒有算資金費。</li><li>同一根 K 同時碰到止損和止盈，算止損。</li><li>成績只存在這台裝置，不會上傳。</li></ul><p>練習做得好不代表真錢一定會賺，但練習都賺不到，真錢多半也賺不到。</p>`);
  $('b-help').onclick = help;
  new ResizeObserver(size).observe($('box')); pal(); tools(); count(); size(); next(); if (!D.trades.length && !D.skip) help();
  if (new URLSearchParams(location.search).has('test')) window.__quiz = { get s() { return { st, cur, ord, id, tf, draws, n: D.trades.length, lines: ord ? { sl: yOf(ord.sl), tp: yOf(ord.tp), entry: yOf(ord.entry) } : null, y: Y, v: view() }; } };
})();
