// Permadrift Radar: watchlist, interactive liquidation chart, multi-timeframe grid, liquidation ranking.
// Data: data/*.csv written about every 10 minutes by dash_feed/okx_feed.py (OKX public market data).
{
  const RED = '#ec4647', BLUE = '#338ced';
  const TFS = ['5m', '15m', '1h', '4h', '1d'];
  const LIVE = !!window.RADAR_LIVE;   // 即時網頁版：可直接連 OKX，任何幣都能看圖
  // every candle length the chart can show: [id, length, label on the bar, name in the list]; '1mo' is a month ('1m' is a minute)
  const TFL = [['1m', 6e4, '1m', '1 分鐘'], ['3m', 18e4, '3m', '3 分鐘'], ['5m', 3e5, '5m', '5 分鐘'], ['15m', 9e5, '15m', '15 分鐘'], ['30m', 18e5, '30m', '30 分鐘'],
    ['1h', 36e5, '1h', '1 小時'], ['2h', 72e5, '2h', '2 小時'], ['4h', 144e5, '4h', '4 小時'], ['6h', 216e5, '6h', '6 小時'], ['12h', 432e5, '12h', '12 小時'],
    ['1d', 864e5, '1D', '1 天'], ['2d', 1728e5, '2D', '2 天'], ['3d', 2592e5, '3D', '3 天'], ['1w', 6048e5, '週', '週線'], ['1mo', 31 * 864e5, '月', '月線'], ['3mo', 92 * 864e5, '季', '季線']];
  const TFMS = Object.fromEntries(TFL.map((x) => [x[0], x[1]])), TFN = Object.fromEntries(TFL.map((x) => [x[0], x[2]])), isD = (tf) => TFMS[tf] >= 864e5;
  // when this candle closes (months are not all the same length)
  const barEnd = (t, tf) => { if (tf !== '1mo' && tf !== '3mo') return t + TFMS[tf]; const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + (tf === '1mo' ? 1 : 3), 1); };
  // date of a day-or-longer candle: they start at 00:00 UTC (8:00 in Taiwan), so read the date in UTC; weeks and months also show the year
  const fday = (t, tf) => { const d = new Date(+t), y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, w = TFMS[tf] >= 6048e5; return tf === '1mo' ? y + '/' + m : tf === '3mo' ? y + ' 第' + Math.ceil(m / 3) + '季' : (w ? y + '/' : '') + m + '/' + d.getUTCDate(); };
  const $ = (id) => document.getElementById(id);
  const n = (v) => (v === '' || v == null ? NaN : +v);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const money = (v) => { v = +v; if (!isFinite(v)) return '—'; const a = Math.abs(v);
    return a >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : a >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : a >= 1e3 ? (v / 1e3).toFixed(0) + 'K' : v.toFixed(0); };
  const pct = (v, d = 1) => { if (!isFinite(v)) return '—'; const s = Math.abs(v).toFixed(d); return (+s ? (v > 0 ? '+' : '−') : '') + s + '%'; };
  const ud = (v) => (v > 0 ? 'u' : v < 0 ? 'd' : '');
  const fp = (v) => (isFinite(v) ? d3.format(',.6~g')(v) : '—');
  const pad = (x) => String(x).padStart(2, '0');
  const ft = (t, tf) => { if (isD(tf)) return fday(t, tf); const d = new Date(+t); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const WK = '日一二三四五六';
  const fdt = (t, tf) => { const d = new Date(+t); if (isD(tf)) return fday(t, tf) + (tf === '1w' ? ' 起一週' : TFMS[tf] > 6048e5 ? '' : '（' + WK[d.getUTCDay()] + '）'); return (d.getMonth() + 1) + '/' + d.getDate() + '（' + WK[d.getDay()] + '） ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const ftick = (t, tf, far) => { const d = new Date(+t); if (far) return d.getMonth() ? (d.getMonth() + 1) + '月' : String(d.getFullYear()); return isD(tf) || (d.getHours() === 0 && d.getMinutes() === 0) ? (d.getMonth() + 1) + '/' + d.getDate() : pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const press = (box, attr, val) => box.querySelectorAll('button[data-' + attr + ']').forEach((b) => b.setAttribute('aria-pressed', b.dataset[attr] === String(val) ? 'true' : 'false'));

  // ---------- major coins first (rough market-cap order), then 24h volume ----------
  const MAJ = ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'ADA', 'TRX', 'LINK', 'AVAX', 'SUI', 'TON', 'LTC', 'BCH', 'DOT', 'HYPE', 'NEAR', 'APT', 'UNI', 'AAVE', 'ETC', 'FIL', 'ARB', 'OP', 'PEPE', 'SHIB', 'WLD', 'ONDO', 'ENA', 'TIA'];
  const mrank = (s) => { const i = MAJ.indexOf(s); return i < 0 ? 999 : i; };
  const volOf = (s) => { const h = coinOf(s) || (D.hot && D.hot.find((r) => r.symbol === s)); return h ? n(h.vol24_m) || 0 : 0; };
  const byMajor = (x, y) => (mrank(x) - mrank(y)) || (volOf(y) - volOf(x));

  // ---------- state ----------
  const store = { get(k, d) { try { const v = localStorage.getItem('radar.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('radar.' + k, JSON.stringify(v)); } catch {} } };
  // liquidation strip: 0 off, 1 narrow, 2 wide, or a share of the chart width chosen by dragging
  const okStrip = (v) => ([0, 1, 2].includes(v) || typeof v === 'number' && v >= 0.04 && v <= 0.36 ? v : 1);
  const S = { coin: /^[A-Z0-9]{1,20}$/.test(store.get('coin', 'BTC')) ? String(store.get('coin', 'BTC')) : 'BTC', tf: store.get('tf', '1h'), layer: 0, zt: null,
    f: 'all', sort: ['major', 'score', 'up', 'dn'].includes(store.get('sort', 'major')) ? store.get('sort', 'major') : 'major', max: 30, dots: store.get('dots', false), heatOn: store.get('heat', true), lsOn: store.get('ls', true), ema: store.get('ema', false) === true, hl: store.get('hl', false) === true, tags: store.get('tags', false) === true, sess: store.get('sess', true) !== false, lvl: store.get('lvl', true) !== false, slv: store.get('slv', false) === true, nyl: store.get('nyl', true) !== false, wml: store.get('wml', true) !== false, strip: okStrip(store.get('strip', 1)), mag: store.get('mag', true), q: '', mf: 'flag', lf: 'real', fav: new Set([].concat(store.get('fav', [])).filter((s) => typeof s === 'string' && /^[A-Z0-9]{1,20}$/.test(s))) };
  if (store.get('ui', 0) < 17) { S.hl = false; store.set('hl', false); store.set('ui', 17); }
  const D = {};
  const mapCoins = new Set();
  const coinIx = new Map(); const coinOf = (s) => coinIx.get(s);
  const canChart = (s) => (LIVE ? mapCoins.has(s) || coinIx.has(s) : D.candles ? D.candles.some((r) => r.sym === s) : mapCoins.has(s));

  // ---------- data ----------
  // CSV → objects without code generation (d3.csvParse uses new Function, which a strict CSP blocks)
  const parseCSV = (txt) => { const rows = d3.csvParseRows(txt); const h = rows.shift() || []; return rows.map((r) => { const o = {}; h.forEach((k, i) => { o[k] = r[i] ?? ''; }); return o; }); };
  let oldFiles = 0;   // how many files came from the copy kept on this device
  const csv = (name) => fetch('data/' + name + '.csv', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(name); if (r.headers.get('X-Radar-Old')) oldFiles++; return r.text(); }).then(parseCSV);
  // ---------- top clock: today's date and time, plus how old the cloud data is ----------
  let DATA_AT = null;
  const tick = () => {
    const d = new Date(), c = $('clock');
    if (c) { c.replaceChildren(el('small', null, (d.getMonth() + 1) + '/' + d.getDate() + '（' + WK[d.getDay()] + '）'), pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds())); }
    if (DATA_AT && !isNaN(DATA_AT)) { const age = Math.round((d - DATA_AT) / 6e4), late = age >= 60; $('asof').classList.toggle('late', late); $('asof').title = late ? '雲端資料超過 1 小時沒更新：強平地圖、觀察名單可能過時；K 線和現價不受影響。' : '';
      $('asof').textContent = '資料 ' + pad(DATA_AT.getHours()) + ':' + pad(DATA_AT.getMinutes()) + '・' + (age < 1 ? '剛剛' : age < 60 ? age + ' 分鐘前' : age < 1440 ? Math.floor(age / 60) + ' 小時前' : (DATA_AT.getMonth() + 1) + '/' + DATA_AT.getDate()); }
  };
  tick(); setInterval(tick, 1000);
  let again_ = null;
  const loadAll = async () => {
    oldFiles = 0; clearTimeout(again_);
    const meta = await fetch('data/meta.json', { cache: 'no-cache' }).then((r) => r.json()).catch(() => null);
    if (meta && meta.at) {
      const last = store.get('dataAt', null); DATA_AT = new Date(last && !D.hot ? last : meta.at); tick();
    }
    const [hot, mtf, liqsheet, liqmap] = await Promise.all(['hot', 'mtf', 'liqsheet', 'liqmap'].map(csv));
    const coins = await csv('coins').catch(() => []);
    Object.assign(D, { hot, mtf, liqsheet, liqmap, coins: coins.length ? coins : hot.map((r) => ({ symbol: r.symbol, price: r.price, chg24: r.chg24, vol24_m: r.vol24_m, r7: '' })) });
    mapCoins.clear(); liqsheet.forEach((r) => mapCoins.add(r.symbol));
    coinIx.clear(); D.coins.forEach((r) => coinIx.set(r.symbol, r));
    if (!canChart(S.coin)) S.coin = liqsheet.length ? liqsheet[0].symbol : 'BTC';
    if ($('load')) $('load').remove();
    renderChips(); renderPick(); renderPulse(); renderCards(); renderMtf(); renderRank(); renderCoinHead();
    if (LIVE && !D.candles) D.candles = [];
    route();
    const [candles, heat, liqreal, lsr] = await Promise.all(['candles', 'heat', 'liqreal', 'lsr'].map((x) => (LIVE && x === 'candles' ? D.candles : csv(x).catch(() => []))));
    Object.assign(D, LIVE ? { heat, liqreal, lsr } : { candles, heat, liqreal, lsr });   // live candles may have arrived while these files were loading: never put the old list back
    // the time in the header must never be newer than the data: if any file is the kept copy, show the time of the last complete load and try again soon
    if (meta && meta.at) { if (!oldFiles) store.set('dataAt', meta.at); const at = oldFiles ? store.get('dataAt', null) || meta.at : meta.at; DATA_AT = new Date(at); tick(); }
    if (oldFiles) again_ = setTimeout(() => { if (!(CH.busy && CH.busy())) loadAll().catch(() => {}); }, 60000);
    drawChart();
  };

  const CH = { redraw: null, def: null, last: 0, span0: 0 };   // handles into the chart that is on screen

  // ---------- day / night ----------
  const SUN = '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>';
  const MOON = '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>';
  const setMode = (m) => {
    if (m === 'day') document.documentElement.dataset.mode = 'day'; else delete document.documentElement.dataset.mode;
    // the button shows the mode you switch TO
    $('mode-ic').innerHTML = m === 'day' ? MOON : SUN;
    $('mode-tx').textContent = m === 'day' ? '夜晚' : '白天';
    store.set('mode', m); if (CH.recolor) CH.recolor();
  };
  setMode(store.get('mode', 'night'));
  $('mode').addEventListener('click', () => setMode(document.documentElement.dataset.mode === 'day' ? 'night' : 'day'));

  // ---------- routing ----------
  const TABS = ['chart', 'watch', 'mtf', 'liq', 'info'];
  const route = () => {
    let t = location.hash.slice(1);
    if (!TABS.includes(t)) t = 'watch';
    document.querySelectorAll('section.tab').forEach((s) => s.classList.toggle('on', s.dataset.tab === t));
    document.querySelectorAll('nav.tabs a').forEach((a) => (a.dataset.to === t ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
    if (t === 'chart') requestAnimationFrame(drawChart);
  };
  window.addEventListener('hashchange', () => { route(); window.scrollTo(0, 0); });
  const go = (t) => { if (location.hash === '#' + t) route(); else location.hash = t; };

  const openCoin = (sym) => {
    if (canChart(sym)) {
      S.coin = sym; S.zt = null; store.set('coin', sym);
      renderChips(); renderCoinHead(); go('chart'); drawChart();
    } else {
      S.mf = 'all'; press($('mtf-f'), 'f', 'all'); S.mark = sym; renderMtf(); go('mtf');
      requestAnimationFrame(() => { const r = document.querySelector('[data-row="' + CSS.escape(sym) + '"]'); if (r) r.scrollIntoView({ block: 'center' }); });
    }
  };
  const toggleFav = (sym) => { S.fav.has(sym) ? S.fav.delete(sym) : S.fav.add(sym); store.set('fav', [...S.fav]); renderChips(); renderCards(); if (S.mf === 'fav') renderMtf(); };

  // ---------- coin chips ----------
  const renderChips = () => {
    const box = $('coins'), keep = box.dataset.on === S.coin ? box.scrollLeft : null; box.replaceChildren();
    const pick = el('button', 'chip pick'); pick.type = 'button'; pick.id = 'pick-open'; pick.setAttribute('aria-expanded', $('picker').hidden ? 'false' : 'true');
    pick.append(el('b', null, '全部幣'), el('span', null, D.coins.length + ' 個 ▾'));
    pick.addEventListener('click', () => { const pk = $('picker'); pk.hidden = !pk.hidden; pick.setAttribute('aria-expanded', pk.hidden ? 'false' : 'true'); if (!pk.hidden) { renderPick(); if (window.innerWidth > 700) $('pk-q').focus(); } });
    box.appendChild(pick);
    const syms = new Set([...mapCoins].sort(byMajor).slice(0, 40)); [...S.fav, S.coin].forEach((s) => { if (canChart(s)) syms.add(s); });
    const rows = [...syms].map((s) => coinOf(s) || D.liqsheet.find((r) => r.symbol === s)).filter(Boolean).sort((a, b) => (S.fav.has(b.symbol) - S.fav.has(a.symbol)) || byMajor(a.symbol, b.symbol));
    rows.forEach((r) => {
      const b = el('button', 'chip'); b.type = 'button';
      b.setAttribute('aria-pressed', r.symbol === S.coin ? 'true' : 'false');
      const chg = el('span', ud(n(r.chg24)), pct(100 * n(r.chg24))); chg.dataset.chg = r.symbol;
      b.append(el('b', null, (S.fav.has(r.symbol) ? '★ ' : '') + r.symbol), chg);
      b.addEventListener('click', () => openCoin(r.symbol));
      box.appendChild(b);
    });
    box.dataset.on = S.coin; const on = box.querySelector('[aria-pressed=true]'); if (keep != null) box.scrollLeft = keep; else if (on) box.scrollLeft = on.offsetLeft - box.offsetLeft - (box.clientWidth - on.clientWidth) / 2;
  };

  // ---------- picker: every USDT perpetual on OKX ----------
  const PK = { sort: 'vol', q: '' };
  const renderPick = () => {
    const box = $('pk-list'); if ($('picker').hidden) return; box.replaceChildren();
    const key = { vol: (r) => -n(r.vol24_m), up: (r) => -n(r.chg24), dn: (r) => n(r.chg24), s7: (r) => -n(r.r7), w7: (r) => n(r.r7) }[PK.sort];
    const rows = D.coins.filter((r) => (!PK.q || r.symbol.includes(PK.q)) && (!/7$/.test(PK.sort) || (isFinite(n(r.r7)) && r.r7 !== '' && n(r.vol24_m) >= 5))).sort((a, b) => key(a) - key(b));
    if (!rows.length) { box.appendChild(el('p', 'empty', '找不到這個幣。')); return; }
    rows.forEach((r) => {
      const b = el('button', 'pkrow'); b.type = 'button'; if (r.symbol === S.coin) b.setAttribute('aria-current', 'true');
      const c = el('span', ud(n(r.chg24)), pct(100 * n(r.chg24)));
      b.append(el('b', null, (S.fav.has(r.symbol) ? '★ ' : '') + r.symbol), el('span', null, fp(n(r.price))), c, el('span', ud(n(r.r7)), r.r7 === '' ? '—' : pct(100 * n(r.r7), 0)), el('span', 'm', money(1e6 * n(r.vol24_m))));
      b.disabled = !canChart(r.symbol);
      b.addEventListener('click', () => { $('picker').hidden = true; openCoin(r.symbol); });
      box.appendChild(b);
    });
  };
  $('pk-q').addEventListener('input', (e) => { PK.q = e.target.value.trim().toUpperCase(); renderPick(); });
  $('pk-sort').addEventListener('click', (e) => { const b = e.target.closest('button[data-s]'); if (!b) return; PK.sort = b.dataset.s; press($('pk-sort'), 's', PK.sort); renderPick(); });
  $('pk-x').addEventListener('click', () => { $('picker').hidden = true; const o = $('pick-open'); if (o) o.setAttribute('aria-expanded', 'false'); });

  // ---------- chart tab ----------
  // 24h change next to the coin name: same row as the coin chips, so the two never disagree (live.js calls this after each ticker update)
  const headChg = () => {
    const r = coinOf(S.coin) || D.liqsheet.find((x) => x.symbol === S.coin); if (!r) return;
    const e = $('c-chg'); e.textContent = '24h ' + pct(100 * n(r.chg24)); e.className = 'pill ' + ud(n(r.chg24));
  };
  const renderCoinHead = () => {
    const r = D.liqsheet.find((x) => x.symbol === S.coin), c7 = coinOf(S.coin);
    const w7 = $('c-r7'); w7.hidden = !c7 || c7.r7 === '' || !isFinite(n(c7.r7)); if (!w7.hidden) { w7.textContent = '7 日 ' + pct(100 * n(c7.r7)); w7.className = 'pill ' + ud(n(c7.r7)); }
    if (!r) {
      if (!c7) return;
      $('c-name').textContent = c7.symbol; $('c-px').textContent = fp(n(c7.price));
      headChg();
      $('c-oi').textContent = '24h 成交 ' + money(1e6 * n(c7.vol24_m)); $('c-kpis').replaceChildren();
      const hh = D.hot.find((x) => x.symbol === S.coin), pn = el('div', 'panel'); pn.style.marginTop = '16px';
      if (hh && hh.reasons) pn.append(tagList(hh.reasons), advBox(hh.reasons, 99, ranOf(hh))); else pn.append(el('p', 'hint', '這個幣沒有異常訊號。'));
      pn.append(el('p', 'hint', '成交量較小，沒有算強平地圖和多空比，只有即時 K 線。流動性差，滑價會比大幣多。'));
      $('c-why').replaceChildren(pn); return;
    }
    $('c-name').textContent = r.symbol;
    $('c-px').textContent = fp(n(r.price));
    headChg();
    const o = $('c-oi'); o.textContent = 'OI ' + money(1e6 * n(r.oi_m)) + '（24h ' + pct(100 * n(r.oi24)) + '）'; o.className = 'pill';
    const k = $('c-kpis'); k.replaceChildren();
    const kpi = (lab, val, cls, sub) => { const d = el('div', 'kpi ' + (cls || '')); d.append(el('small', null, lab), el('b', val.length > 9 ? 'sm' : null, val)); if (sub) d.append(el('small', null, sub)); k.appendChild(d); };
    kpi('下方 5% 多單強平', money(1e6 * n(r.long_dn)), 'red', isFinite(n(r.long_peak)) ? '最大堆在 ' + pct(n(r.long_peak)) : '');
    kpi('上方 5% 空單強平', money(1e6 * n(r.short_up)), 'blue', isFinite(n(r.short_peak)) ? '最大堆在 ' + pct(n(r.short_peak)) : '');
    const rh = n(r.real_hours); kpi(isFinite(rh) && rh < 23.5 ? `實際強平（近 ${rh.toFixed(0)} 小時）` : '24h 實際強平', '多 ' + money(1e6 * n(r.real_long24)) + '／空 ' + money(1e6 * n(r.real_short24)), '', n(r.real_long24) > n(r.real_short24) ? '多單被洗較多' : '空單被洗較多');
    kpi('大戶持倉多空比', isFinite(n(r.top_pos)) ? n(r.top_pos).toFixed(2) : '—', '', '24h ' + pct(100 * n(r.top_pos24)));
    const w = $('c-why'); w.replaceChildren();
    const h = D.hot.find((x) => x.symbol === S.coin);
    const p = el('div', 'panel'); p.style.marginTop = '16px';
    const h3 = el('h3', null, '現在發生什麼、怎麼做'); h3.style.cssText = 'font:700 19px var(--fh);margin:0 0 12px;letter-spacing:-.01em';
    p.append(h3);
    if (h && h.reasons) { p.appendChild(tagList(h.reasons)); const b = advBox(h.reasons, 99, ranOf(h)); b.style.marginTop = '14px'; p.appendChild(b); }
    else p.appendChild(el('p', 'hint', '這個幣現在沒有異常訊號。'));
    w.appendChild(p);
  };
  if (!TFMS[S.tf] || !LIVE && !TFS.includes(S.tf)) S.tf = '1h';
  document.querySelectorAll('[data-live]').forEach((x) => { x.hidden = !LIVE; });
  // ---------- time frames: the bar shows the ones you starred; ▾ opens the full list ----------
  const TFDEF = ['1m', '5m', '15m', '1h', '4h', '1d'], tfAll = TFL.filter((x) => LIVE || TFS.includes(x[0]));
  const pins = () => { const a = store.get('tfs', null), r = tfAll.map((x) => x[0]).filter((t) => (Array.isArray(a) ? a : TFDEF).includes(t)); return r.length ? r : tfAll.map((x) => x[0]).filter((t) => TFDEF.includes(t)); };
  const tfBar = () => {
    const box = $('seg-tf'), P = pins(), show = tfAll.map((x) => x[0]).filter((t) => P.includes(t) || t === S.tf);   // the one on screen is always in the bar
    if (box.dataset.k !== show.join()) { box.dataset.k = show.join(); box.replaceChildren(...show.map((t) => { const b = el('button', null, TFN[t]); b.type = 'button'; b.dataset.tf = t; b.setAttribute('aria-label', TFL.find((x) => x[0] === t)[3]); return b; })); }
    press(box, 'tf', S.tf); const on = box.querySelector('[aria-pressed=true]'); if (on) { const l = on.offsetLeft - box.offsetLeft; if (l < box.scrollLeft || l + on.offsetWidth > box.scrollLeft + box.clientWidth) box.scrollLeft = l - box.clientWidth / 2 + on.offsetWidth / 2; }
  };
  const tfList = () => { const P = pins(), box = $('tfp-list'); box.replaceChildren();
    [['分鐘', 0, 36e5], ['小時', 36e5, 864e5], ['日線以上', 864e5, 1e12]].forEach(([h, a, b]) => { const g = tfAll.filter((x) => x[1] >= a && x[1] < b); if (!g.length) return; box.append(el('h4', null, h)); const w = el('div', 'tfg');
      g.forEach(([t, , , name]) => { const c = el('span', 'tfc'), go = el('button', 'tfn', name), st = el('button', 'tfs-star', P.includes(t) ? '★' : '☆'); go.type = st.type = 'button'; go.dataset.go = t; st.dataset.pin = t; go.setAttribute('aria-pressed', t === S.tf ? 'true' : 'false'); st.setAttribute('aria-pressed', P.includes(t) ? 'true' : 'false'); st.setAttribute('aria-label', '把' + name + '放到上排'); c.append(go, st); w.append(c); }); box.append(w); }); };
  const setTf = (t) => { if (!TFMS[t]) return; S.tf = t; store.set('tf', t); tfBar(); drawChart(); };
  tfBar(); $('tf-more').hidden = !LIVE;
  $('seg-tf').addEventListener('click', (e) => { const b = e.target.closest('button[data-tf]'); if (b) setTf(b.dataset.tf); });
  $('tfp').addEventListener('click', (e) => { const g = e.target.closest('[data-go]'), p = e.target.closest('[data-pin]');
    if (g) { popClose(); setTf(g.dataset.go); return; }
    if (p) { const t = p.dataset.pin, P = pins(); if (P.includes(t) && P.length === 1) { $('tfp-msg').textContent = '上排至少要留一個。'; return; } $('tfp-msg').textContent = ''; store.set('tfs', P.includes(t) ? P.filter((x) => x !== t) : [...P, t]); tfBar(); const y = $('tfp').scrollTop; tfList(); $('tfp').scrollTop = y; return; }
    if (e.target.closest('#tfp-def')) { store.set('tfs', TFDEF); $('tfp-msg').textContent = ''; tfBar(); tfList(); } });
  // ---------- layers panel: everything that can be shown on the chart, and templates ----------
  const narrow = window.matchMedia('(max-width:899px),(max-height:560px)');
  const HOME = ['lay', 'tfp', 'dr-more', 'dr-pal'].map((id) => { const e = $(id), m = document.createComment(id); e.before(m); return [e, m]; });
  const sheetOn = () => { $('shade').hidden = !(narrow.matches && (!$('lay').hidden || !$('tfp').hidden || !$('dr-pal').hidden || $('dr-more').classList.contains('open'))); };
  const dock = () => { HOME.forEach(([e, m]) => { e.removeAttribute('style'); if (narrow.matches) $('sheet').append(e); else m.after(e); }); sheetOn(); };
  const popClose = () => { $('tfp').hidden = true; $('tf-more').setAttribute('aria-expanded', 'false'); $('lay').hidden = true; $('lay-btn').setAttribute('aria-expanded', 'false'); $('dr-more').classList.remove('open'); $('dr-more-b').setAttribute('aria-expanded', 'false'); };
  // open a panel next to its button, on the side with more room
  const place = (pop, btn) => {
    pop.scrollTop = 0; if (narrow.matches) return;   // phones: the style sheet puts it at the bottom of the screen
    const P = document.querySelector('.chartpanel').getBoundingClientRect(), B = btn.getBoundingClientRect(), y = pop.style; y.top = y.bottom = y.left = y.right = y.maxHeight = '';
    const full = document.body.classList.contains('chartfull'), below = P.bottom - B.bottom - 16, above = B.top - P.top - 16;
    if (below >= 300 || below >= above) { y.top = B.bottom - P.top + 8 + 'px'; if (full) y.maxHeight = below + 'px'; } else { y.bottom = P.bottom - B.top + 8 + 'px'; if (full) y.maxHeight = above + 'px'; }
  };
  const LAY = { heat: 'heatOn', dots: 'dots', ls: 'lsOn', ema: 'ema', hl: 'hl', tags: 'tags', sess: 'sess', lvl: 'lvl', slv: 'slv', wml: 'wml', nyl: 'nyl' };
  const T0 = { heat: false, dots: false, ls: false, ema: false, hl: false, tags: false, sess: false, lvl: false, slv: false, wml: false, nyl: false, strip: 0, layer: 0 };
  const PRE = [['預設', { ...T0, heat: true, ls: true, sess: true, lvl: true, wml: true, nyl: true, strip: 1 }], ['乾淨', T0], ['看盤別', { ...T0, sess: true, lvl: true, slv: true, wml: true, nyl: true }],
    ['看強平', { ...T0, heat: true, dots: true, ls: true, strip: 2 }], ['看趨勢', { ...T0, ema: true, lvl: true, wml: true }]];
  const nowTpl = () => { const o = { strip: S.strip, layer: S.layer }; Object.keys(LAY).forEach((k) => { o[k] = S[LAY[k]]; }); return o; };
  // saved templates are checked every time they are read (they can come from an imported backup)
  const tplOk = (v) => { const o = v && typeof v === 'object' ? v : {}, r = { strip: o.strip === undefined ? 1 : okStrip(o.strip), layer: [0, 1, 8, 24].includes(o.layer) ? o.layer : 0 }; Object.keys(LAY).forEach((k) => { r[k] = o[k] === true; }); if (TFMS[o.tf]) r.tf = o.tf;
    const c = {}, y = {}; Object.keys(TCOL).forEach((k) => { if (o.col && isCol(o.col[k])) c[k] = o.col[k].toLowerCase(); }); STYLED.forEach((k) => { if (o.sty && o.sty[k]) y[k] = okSty(o.sty[k]); }); r.col = c; r.sty = y; return r; };
  const tpls = () => { const a = store.get('tpl', []); return (Array.isArray(a) ? a : []).filter((x) => x && typeof x.n === 'string' && x.n.trim()).slice(0, 12).map((x) => ({ n: x.n.trim().slice(0, 12), v: tplOk(x.v) })); };
  const same = (v) => { const q = nowTpl(); return Object.keys(q).every((k) => q[k] === v[k]) && (!v.tf || v.tf === S.tf); };
  const layUI = () => {
    $('seg-show').querySelectorAll('[data-show]').forEach((b) => b.setAttribute('aria-pressed', S[LAY[b.dataset.show]] ? 'true' : 'false'));
    $('strip-seg').querySelectorAll('[data-strip]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.strip === S.strip ? 'true' : 'false')); $('layer-sel').value = String(S.layer);
    const box = $('tpls'); box.replaceChildren(); let hit = false;
    const chip = (n, v, own) => { const w = el('span', 'tpl'), b = el('button', null, n), on = !hit && same(v); hit = hit || on; b.type = 'button'; b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.addEventListener('click', () => useTpl(v)); w.append(b);
      if (own != null) { const x = el('button', 'x', '✕'); x.type = 'button'; x.setAttribute('aria-label', '刪除範本 ' + n); x.addEventListener('click', () => { if (!confirm('刪除範本「' + n + '」？')) return; const a = tpls(); a.splice(own, 1); store.set('tpl', a); layUI(); }); w.append(x); } box.append(w); };
    PRE.forEach(([n, v]) => chip(n, v)); tpls().forEach((t, i) => chip(t.n, t.v, i));
  };
  const saveLay = () => { Object.keys(LAY).forEach((k) => store.set(k, S[LAY[k]])); store.set('strip', S.strip); };
  const useTpl = (v) => { Object.keys(LAY).forEach((k) => { S[LAY[k]] = v[k]; }); S.strip = v.strip; S.layer = v.layer; if (v.tf) { S.tf = v.tf; store.set('tf', S.tf); tfBar(); }
    if (v.col && Object.keys(v.col).length) { Object.assign(TCOL, v.col); store.set('toolColor', TCOL); } if (v.sty && Object.keys(v.sty).length) { Object.assign(TSTY, v.sty); store.set('toolStyle', TSTY); } saveLay(); drUI(); layUI(); drawChart(); };
  $('lay-btn').addEventListener('click', () => { const on = $('lay').hidden; popClose(); $('dr-pal').hidden = true; if (on) { layUI(); $('lay-msg').textContent = ''; $('lay').hidden = false; $('lay-btn').setAttribute('aria-expanded', 'true'); place($('lay'), $('lay-btn')); } });
  $('tf-more').addEventListener('click', () => { const on = $('tfp').hidden; popClose(); $('dr-pal').hidden = true; if (on) { tfList(); $('tfp-msg').textContent = ''; $('tfp').hidden = false; $('tf-more').setAttribute('aria-expanded', 'true'); place($('tfp'), $('tf-more')); } });
  $('lay-x').addEventListener('click', popClose); $('tfp-x').addEventListener('click', popClose); $('dr-more-x').addEventListener('click', popClose);
  const allClose = () => { popClose(); $('dr-pal').hidden = true; };
  $('shade').addEventListener('click', allClose);
  narrow.addEventListener('change', () => { allClose(); dock(); });
  { const mo = new MutationObserver(sheetOn); HOME.forEach(([e]) => mo.observe(e, { attributes: true, attributeFilter: ['hidden', 'class'] })); }
  $('layer-sel').addEventListener('change', (e) => { S.layer = +e.target.value; layUI(); drawChart(); });
  $('seg-show').addEventListener('click', (e) => { const b = e.target.closest('button[data-show]'); if (!b) return; const k = LAY[b.dataset.show]; S[k] = !S[k]; saveLay(); layUI(); drawChart(); });
  $('strip-seg').addEventListener('click', (e) => { const b = e.target.closest('[data-strip]'); if (!b) return; S.strip = +b.dataset.strip; saveLay(); layUI(); drawChart(); });
  $('tpl-form').addEventListener('submit', (e) => { e.preventDefault(); const n = $('tpl-n').value.trim().slice(0, 12), a = tpls(), i = a.findIndex((x) => x.n === n); if (!n) { $('lay-msg').textContent = '先幫範本取個名字。'; $('tpl-n').focus(); return; }
    if (PRE.some(([q]) => q === n)) { $('lay-msg').textContent = '「' + n + '」是內建的名字，換一個。'; return; } if (i < 0 && a.length >= 12) { $('lay-msg').textContent = '最多存 12 個，先刪掉一個。'; return; }
    const v = { ...nowTpl(), tf: S.tf, col: { ...TCOL }, sty: JSON.parse(JSON.stringify(TSTY)) }; if (i >= 0) a[i].v = v; else a.push({ n, v }); store.set('tpl', a); $('tpl-n').value = ''; $('tpl-n').blur(); layUI(); $('lay-msg').textContent = (i >= 0 ? '已更新' : '已存成') + '「' + n + '」。'; });
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#lay,#lay-btn,#tfp,#tf-more,#dr-more,#dr-more-b,#shade')) popClose(); }, true);
  // view state (kept while coin+tf stay the same): time window [a,b], price range when not auto-fit
  const VW = { key: null, a: 0, b: 0, auto: true, lo: 0, hi: 0 };
  const autoBtn = () => { const b = $('z-auto'); if (b) b.setAttribute('aria-pressed', VW.auto ? 'true' : 'false'); };
  const shiftT = (f) => { if (!CH.redraw) return; const sp = VW.b - VW.a; VW.a += sp * f; VW.b += sp * f; CH.redraw(); };
  const scaleT = (k) => { if (CH.zoom) CH.zoom(CH.last <= VW.b && CH.last >= VW.a ? CH.last : (VW.a + VW.b) / 2, k); };
  $('z-in').addEventListener('click', () => scaleT(1 / 1.4));
  $('z-out').addEventListener('click', () => scaleT(1.4));
  $('z-left').addEventListener('click', () => shiftT(-0.3));
  $('z-right').addEventListener('click', () => shiftT(0.3));
  $('z-reset').addEventListener('click', () => { if (!CH.def || !CH.redraw) return; VW.a = CH.def[0]; VW.b = CH.def[1]; VW.auto = true; autoBtn(); CH.redraw(); });
  // full screen: the style sheet lays everything out; the chart gets all the room that is left
  let fullY = 0;
  const fitFull = () => { $('kc').style.height = document.body.classList.contains('chartfull') ? '100%' : '';
    // iPhone home-screen app: the page is reported one status bar shorter than the screen, which left an empty band at the bottom
    const land = window.innerWidth > window.innerHeight, scr = land ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height), gap = scr - window.innerHeight;
    document.querySelector('.chartpanel').style.height = document.body.classList.contains('chartfull') && navigator.standalone === true && gap >= 18 && gap <= 80 ? scr + 'px' : ''; };
  window.addEventListener('resize', () => { if (document.body.classList.contains('chartfull')) fitFull(); });
  let fullAuto = false;   // true when turning the phone sideways opened it, so turning back closes it
  const isFull = () => document.body.classList.contains('chartfull');
  const setFull = (on, auto) => {
    if (on === isFull()) return;
    if (on) fullY = window.scrollY; fullAuto = !!(on && auto);
    document.body.classList.toggle('chartfull', on); document.documentElement.classList.toggle('chartfull', on); document.body.classList.remove('fullpos'); popClose();
    [['z-full', '✕', '⛶'], ['z-full2', '✕ 離開', '⛶ 全螢幕']].forEach(([id, a, b]) => { const x = $(id); x.setAttribute('aria-pressed', on ? 'true' : 'false'); x.textContent = on ? a : b; x.setAttribute('aria-label', on ? '離開全螢幕' : '全螢幕'); });
    // hide the browser's own bars too, where the browser allows it (Android, computers; iPhone needs the home-screen app)
    const de = document.documentElement;
    if (on && !auto && de.requestFullscreen) { try { const q = de.requestFullscreen({ navigationUI: 'hide' }); if (q && q.catch) q.catch(() => {}); } catch (e) { /* not allowed here */ } }
    if (!on && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    fitFull(); requestAnimationFrame(() => { drawChart(); if (!on) window.scrollTo(0, fullY); });
  };
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && isFull()) setFull(false); });
  const land = window.matchMedia('(orientation:landscape) and (max-height:560px) and (pointer:coarse)');
  land.addEventListener('change', () => {
    if (land.matches && !isFull() && !$('chart-tab').hidden && $('chart-tab').offsetParent !== null) setFull(true, true);
    else if (!land.matches && isFull() && fullAuto) setFull(false);
  });
  ['z-full', 'z-full2', 'z-exit'].forEach((id) => $(id).addEventListener('click', () => setFull(!isFull())));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('chartfull') && !DR.tool && !DR.sel) setFull(false); });
  $('z-auto').addEventListener('click', () => { if (!CH.redraw) return; VW.auto = true; autoBtn(); CH.redraw(); });
  $('golast').addEventListener('click', () => { if (!CH.def || !CH.redraw) return; const sp = VW.b - VW.a; VW.b = CH.def[1]; VW.a = VW.b - sp; VW.auto = true; autoBtn(); CH.redraw(); });

  // ---------- drawing tools: horizontal line, trend line, rectangle; saved on this device only, per coin ----------
  const DCOL = ['#cfa95c', '#f2c94c', '#f2994a', '#e8913a', '#e5534b', '#c0392b', '#ff7f6e', '#b5651d',
    '#4fc28b', '#27ae60', '#a3d65c', '#1abc9c', '#2dd4bf', '#38bdf8', '#4a90e2', '#2f5bea',
    '#6366f1', '#a78bfa', '#8e44ad', '#5b7083', '#ecebe6', '#c9c6be', '#9b9994', '#55534f'];
  const isCol = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
  // every tool remembers its own colour; the icon in the toolbar shows it
  const TCOL = { h: '#cfa95c', trend: '#38bdf8', ray: '#2dd4bf', rect: '#a78bfa', fib: '#f2994a', vp: '#4a90e2', long: '#4fc28b', short: '#e5534b' };
  const TDEF = { ...TCOL };
  { const s = store.get('toolColor', null) || {}; Object.keys(TCOL).forEach((k) => { if (isCol(s[k])) TCOL[k] = s[k].toLowerCase(); }); }
  // default thickness and dash of every line tool
  const TSTY = {}; const okSty = (o) => ({ w: [1, 2, 3, 4].includes(o && o.w) ? o.w : 2, ds: !!(o && o.ds) }); const STYLED = ['h', 'trend', 'ray', 'rect'];
  { const s = store.get('toolStyle', null) || {}; STYLED.forEach((k) => { TSTY[k] = okSty(s[k]); }); }
  const DR = { tool: null, sel: null, list: [], coin: null, pend: null, color: isCol(store.get('drawColor', '')) ? store.get('drawColor', '') : DCOL[0] };
  // dark or white text, whichever is easier to read on that colour
  const inkOn = (c) => { if (!isCol(c)) return 'var(--bg)'; const v = [1, 3, 5].map((i) => { const x = parseInt(c.slice(i, i + 2), 16) / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2] > 0.22 ? '#121214' : '#ffffff'; };
  const colOf = (d) => (isCol(d.c) ? d.c : DR.color);
  const curCol = () => { const cs = DR.list.find((d) => d.id === DR.sel); return cs ? colOf(cs) : DR.tool ? TCOL[DR.tool] : DR.color; };
  const setCol = (c) => {
    if (!isCol(c)) return; c = c.toLowerCase();
    const cs = DR.list.find((d) => d.id === DR.sel);
    if (cs) { cs.c = c; drSave(); }
    else if (DR.tool) { TCOL[DR.tool] = c; store.set('toolColor', TCOL); }
    else { DR.color = c; store.set('drawColor', c); Object.keys(TCOL).forEach((k) => { if (k !== 'long' && k !== 'short') TCOL[k] = c; }); store.set('toolColor', TCOL); }
    drUI(); if (CH.redraw) CH.redraw();
  };
  // style buttons: change the selected line, or the default of the current tool, or of every line tool
  const styOf = () => { const cs = DR.list.find((d) => d.id === DR.sel); return cs ? (STYLED.includes(cs.type) ? okSty(cs) : null) : DR.tool ? TSTY[DR.tool] || null : TSTY.trend; };
  const setSty = (o) => { const cs = DR.list.find((d) => d.id === DR.sel); if (cs) { Object.assign(cs, o); drSave(); } else { (DR.tool ? [DR.tool] : STYLED).forEach((k) => { if (TSTY[k]) Object.assign(TSTY[k], o); }); store.set('toolStyle', TSTY); } drUI(); if (CH.redraw) CH.redraw(); };
  const isPos = (d) => !!d && (d.type === 'long' || d.type === 'short');
  const TYPES = ['h', 'trend', 'ray', 'rect', 'fib', 'vp', 'long', 'short'];
  const num = (v) => typeof v === 'number' && isFinite(v);
  // only known shapes with real numbers are accepted (stored or imported data)
  const clean = (v) => (Array.isArray(v) ? v : []).filter((d) => d && TYPES.includes(d.type) && num(d.p1) && (d.type === 'h' || (num(d.t1) && num(d.t2) && (isPos(d) ? num(d.tp) && num(d.sl) : num(d.p2)))))
    .map((d) => { const o = { id: String(d.id || Math.random().toString(36).slice(2)).slice(0, 24), type: d.type, p1: d.p1 }; ['t1', 't2', 'p2', 'tp', 'sl'].forEach((k) => { if (num(d[k])) o[k] = d[k]; }); if (isCol(d.c)) o.c = d.c; if (STYLED.includes(d.type)) Object.assign(o, okSty(d)); return o; }).slice(-200);
  const UN = { st: [], i: 0 };   // undo / redo history of the current coin
  const drLoad = (c) => { if (DR.coin === c) return; DR.coin = c; DR.sel = null; DR.pend = null; DR.list = clean(store.get('draw.' + c, [])); UN.st = [JSON.stringify(DR.list)]; UN.i = 0; };
  const drSave = () => { DR.list = DR.list.slice(-200); store.set('draw.' + DR.coin, DR.list); const j = JSON.stringify(DR.list); if (j === UN.st[UN.i]) return; UN.st = UN.st.slice(0, UN.i + 1).concat(j).slice(-60); UN.i = UN.st.length - 1; };
  const undo = (k) => { const i = UN.i + k; if (i < 0 || i >= UN.st.length) return; UN.i = i; DR.list = JSON.parse(UN.st[i]); DR.pend = null; if (!DR.list.some((d) => d.id === DR.sel)) DR.sel = null; store.set('draw.' + DR.coin, DR.list); drUI(); if (CH.redraw) CH.redraw(); };
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const flipPos = (d) => { const e = d.p1; d.type = d.type === 'long' ? 'short' : 'long'; d.tp = 2 * e - d.tp; d.sl = 2 * e - d.sl; };
  const drUI = () => {
    document.querySelectorAll('#drawbar [data-tool],#dr-more [data-tool]').forEach((b) => b.setAttribute('aria-pressed', DR.tool === b.dataset.tool ? 'true' : 'false'));
    $('dr-del').disabled = !DR.sel; $('dr-clear').disabled = !DR.list.length;
    $('dr-undo').disabled = UN.i <= 0; $('dr-redo').disabled = UN.i >= UN.st.length - 1; $('dr-mag').setAttribute('aria-pressed', S.mag ? 'true' : 'false');
    const cs = DR.list.find((d) => d.id === DR.sel); $('selbar').hidden = !cs; $('sb-flip').hidden = !isPos(cs); $('sb-calc').hidden = !isPos(cs); if (!isPos(cs)) document.body.classList.remove('fullpos'); $('sb-calc').textContent = document.body.classList.contains('fullpos') ? '收起試算' : '試算'; renderPos(); $('dr-col').style.setProperty('--sw', curCol());
    document.querySelectorAll('#dr-pal [data-c]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.c === curCol() ? 'true' : 'false')); $('dr-own').value = curCol();
    $('pal-for').textContent = cs ? '改選取的圖形' : DR.tool ? '這個工具的顏色' : '全部畫線工具的顏色';
    document.querySelectorAll('#drawbar [data-tool],#dr-more [data-tool]').forEach((b) => b.style.setProperty('--tc', TCOL[b.dataset.tool]));
    const tip = { h: '點一下要畫線的價位', trend: '按住拖曳，或點起點再點終點', rect: '按住拖曳對角，或點兩個角', ray: '按住拖曳，或點兩個點（會往右延伸）', fib: '從波段起點拖到終點', long: '點一下要進場做多的價位', short: '點一下要進場做空的價位', vp: '按住左右拖曳選時間範圍，或點起點再點終點' };
    $('dr-more-b').setAttribute('aria-pressed', DR.tool && $('dr-more').querySelector(`[data-tool="${DR.tool}"]`) ? 'true' : 'false');
    const st = styOf(); $('pal-sty').hidden = !st; if (st) $('pal-sty').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', (b.dataset.w ? +b.dataset.w === st.w : (b.dataset.ds === '1') === st.ds) ? 'true' : 'false'));
    $('drhint-t').textContent = DR.pend ? '再點一下終點' : DR.tool ? tip[DR.tool] : ''; $('drhint').hidden = !DR.tool;
    $('kc').classList.toggle('drawing', !!DR.tool);
  };
  DCOL.forEach((c) => { const b = el('button'); b.type = 'button'; b.dataset.c = c; b.setAttribute('aria-label', '顏色 ' + c); b.style.setProperty('--sw', c); $('pal-sw').append(b); });
  $('dr-pal').addEventListener('click', (e) => { const y = e.target.closest('#pal-sty button'); if (y) { setSty(y.dataset.w ? { w: +y.dataset.w } : { ds: y.dataset.ds === '1' }); return; }
    if (e.target.closest('#pal-def')) { const cs = DR.list.find((d) => d.id === DR.sel); if (cs) { cs.c = TDEF[cs.type]; Object.assign(cs, STYLED.includes(cs.type) ? okSty() : {}); drSave(); } else { (DR.tool ? [DR.tool] : Object.keys(TCOL)).forEach((k) => { TCOL[k] = TDEF[k]; if (TSTY[k]) TSTY[k] = okSty(); }); DR.color = DCOL[0]; store.set('drawColor', DR.color); store.set('toolColor', TCOL); store.set('toolStyle', TSTY); } drUI(); if (CH.redraw) CH.redraw(); return; }
    const b = e.target.closest('[data-c]'); if (b) { setCol(b.dataset.c); $('dr-pal').hidden = true; } else if (e.target.closest('#pal-x')) $('dr-pal').hidden = true; });
  $('dr-own').addEventListener('input', (e) => setCol(e.target.value));
  $('dr-cancel').addEventListener('click', () => { DR.tool = null; DR.pend = null; drUI(); if (CH.redraw) CH.redraw(); });
  const onTool = (e) => {
    const b = e.target.closest('button'); if (!b || b.id === 'dr-more-x') return;
    if (b.id === 'dr-more-b') { const m = $('dr-more'), on = !m.classList.contains('open'); popClose(); if (on) { m.classList.add('open'); place(m, b); } b.setAttribute('aria-expanded', on ? 'true' : 'false'); return; }
    if (b.closest('#dr-more') && !/^dr-(mag|redo)$/.test(b.id)) popClose();
    if (b.id === 'dr-col') { $('dr-pal').hidden = !$('dr-pal').hidden; return; }
    if (b.id === 'dr-undo' || b.id === 'dr-redo') { undo(b.id === 'dr-undo' ? -1 : 1); return; }
    if (b.id === 'dr-mag') { S.mag = !S.mag; store.set('mag', S.mag); drUI(); return; }
    if (b.dataset.tool) { DR.tool = DR.tool === b.dataset.tool ? null : b.dataset.tool; DR.pend = null; DR.sel = null; }
    else if (b.id === 'dr-del' && DR.sel) { DR.list = DR.list.filter((d) => d.id !== DR.sel); DR.sel = null; drSave(); }
    else if (b.id === 'dr-clear' && DR.list.length && confirm('清除 ' + DR.coin + ' 的全部畫線？')) { DR.list = []; DR.sel = null; drSave(); }
    drUI(); if (CH.redraw) CH.redraw();
  };
  $('drawbar').addEventListener('click', onTool); $('sheet').addEventListener('click', (e) => { if (e.target.closest('#dr-more')) onTool(e); });
  dock();
  // computers: the four numbers go to the empty column on the right, so the chart starts higher
  { const wide = window.matchMedia('(min-width:1000px)'), mark = document.createComment('kpis'); $('c-kpis').before(mark); const put = () => (wide.matches ? $('c-why').before($('c-kpis')) : mark.after($('c-kpis'))); put(); wide.addEventListener('change', put); }
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'Delete' || e.key === 'Backspace') && DR.sel && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); $('dr-del').click(); }
    if (e.key === 'Escape' && (DR.tool || DR.sel)) { DR.tool = null; DR.sel = null; DR.pend = null; drUI(); if (CH.redraw) CH.redraw(); }
  });

  document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) && $('chart-tab').classList.contains('on')) {
    const k = e.key.toLowerCase(); if (k === 'z') { e.preventDefault(); undo(e.shiftKey ? 1 : -1); } else if (k === 'y') { e.preventDefault(); undo(1); } } });
  $('selbar').addEventListener('click', (e) => {
    const b = e.target.closest('button'), d = DR.list.find((x) => x.id === DR.sel); if (!b || !d) return;
    if (b.id === 'sb-del') { $('dr-del').click(); return; }
    if (b.id === 'sb-calc') { document.body.classList.toggle('fullpos'); drUI(); return; }
    if (b.id === 'sb-flip') flipPos(d);
    if (b.id === 'sb-dup') { const c = { ...d, id: newId() }; const off = (VW.hi - VW.lo) * 0.06; ['p1', 'p2', 'tp', 'sl'].forEach((k) => { if (num(c[k])) c[k] -= off; }); DR.list.push(c); DR.sel = c.id; }
    drSave(); drUI(); if (CH.redraw) CH.redraw();
  });

  // ---------- position calculator: size, fees, liquidation; settings stay on this device ----------
  const COST = 0.0014;   // round trip fees + slippage, the same figure the back-tests use
  const PS = { cap: 30, risk: 2, lev: 5 }; { const o = store.get('pos', null) || {}; Object.keys(PS).forEach((k) => { if (num(o[k]) && o[k] > 0 && o[k] < 1e9) PS[k] = o[k]; }); }   // a damaged setting falls back to the default
  const posCalc = (d) => {
    const L = d.type === 'long', e = d.p1, dist = Math.abs(e - d.sl) / e, gain = Math.abs(d.tp - e) / e;
    const want = PS.cap * PS.risk / 100 / (dist + COST), max = PS.cap * PS.lev, notional = Math.min(want, max);
    const loss = notional * (dist + COST), win = notional * (gain - COST), rr = win / loss, liq = L ? e * (1 - 1 / PS.lev + 0.005) : e * (1 + 1 / PS.lev - 0.005);
    return { L, e, dist, gain, notional, capped: want > max * 1.0001, loss, win, rr, raw: gain / dist, be: win > 0 ? 1 / (1 + rr) : 1, liq, liqBad: L ? liq >= d.sl : liq <= d.sl, maxLev: Math.max(1, Math.floor(1 / (dist + 0.01))), qty: notional / e, margin: notional / PS.lev };
  };
  const u2 = (v) => (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(2)) + ' U';
  const setIn = (id, v) => { const i = $(id); if (document.activeElement !== i) i.value = v; };
  const renderPos = () => {
    const box = $('pospanel'), d = DR.list.find((x) => x.id === DR.sel);
    box.hidden = !isPos(d); if (box.hidden) return;
    const c = posCalc(d);
    $('ps-t').textContent = (c.L ? '做多 ' : '做空 ') + DR.coin; $('ps-t').className = c.L ? 'u' : 'd';
    $('ps-st').textContent = CH.posState ? CH.posState(d).txt : '';
    setIn('ps-e', +d.p1.toPrecision(6)); setIn('ps-tp', +d.tp.toPrecision(6)); setIn('ps-sl', +d.sl.toPrecision(6));
    setIn('ps-cap', PS.cap); setIn('ps-risk', PS.risk); setIn('ps-lev', PS.lev);
    const out = $('ps-out'); out.replaceChildren();
    const kv = (a, b, cls) => { const q = el('div', cls || null); q.append(el('small', null, a), el('b', null, b)); out.appendChild(q); };
    kv('打到止損', '−' + u2(c.loss), 'd'); kv('打到止盈', (c.win >= 0 ? '+' : '−') + u2(Math.abs(c.win)), c.win >= 0 ? 'u' : 'd');
    kv('盈虧比（扣費後）', c.rr.toFixed(2)); kv('打平要的勝率', Math.min(100, 100 * c.be).toFixed(0) + '%');
    kv('倉位大小', u2(c.notional)); kv('數量', d3.format(',.4~g')(c.qty) + ' ' + DR.coin);
    kv('保證金', u2(c.margin)); kv('估計強平價', fp(+c.liq.toPrecision(5)));
    const w = $('ps-warn'); w.replaceChildren(); const warn = (t) => w.appendChild(el('li', null, t));
    if (c.liqBad) warn('止損在強平價外面，會先被強平。這個止損距離，槓桿最多用 ' + c.maxLev + ' 倍。');
    if (c.capped) warn('本金 × 槓桿不夠開到你要的風險，倉位已縮到 ' + u2(c.notional) + '，實際最多虧 ' + u2(c.loss) + '。');
    if (COST / c.dist > 0.25) warn('止損只有 ' + (100 * c.dist).toFixed(2) + '%，來回手續費約佔風險的 ' + Math.round(100 * COST / (c.dist + COST)) + '%，太近了。');
    if (c.notional < 5) warn('倉位不到 5 U，很多交易所下不了這麼小的單。');
    if (c.rr < 1) warn('扣費後賺的比虧的少，勝率要超過 ' + Math.min(100, 100 * c.be).toFixed(0) + '% 才不會虧。');
    // stop sitting inside a big estimated liquidation pile
    const mp = (D.liqmap || []).filter((r) => r.sym === DR.coin).map((r) => ({ p: n(r.price), v: n(c.L ? r.long : r.short) || 0 }));
    if (mp.length) { const mx = Math.max(...mp.map((r) => r.v)), at = mp.filter((r) => Math.abs(r.p / d.sl - 1) < 0.002 && r.v >= mx * 0.5); if (at.length) warn('止損剛好放在大的' + (c.L ? '多' : '空') + '單強平堆（約 ' + money(d3.max(at, (r) => r.v)) + '）上，插針容易掃到，可以往外移一點。'); }
  };
  ['ps-cap', 'ps-risk', 'ps-lev'].forEach((id) => $(id).addEventListener('input', (e) => { const v = +e.target.value, k = id.slice(3), lim = { cap: [1, 1e7], risk: [0.1, 100], lev: [1, 125] }[k]; if (!(v >= lim[0] && v <= lim[1])) return; PS[k] = v; store.set('pos', PS); renderPos(); if (CH.redraw) CH.redraw(); }));
  ['ps-e', 'ps-tp', 'ps-sl'].forEach((id) => $(id).addEventListener('change', (e) => {
    const d = DR.list.find((x) => x.id === DR.sel), v = +e.target.value; if (!isPos(d) || !(v > 0)) { e.target.blur(); renderPos(); return; }
    const o = { ...d }; if (id === 'ps-e') o.p1 = v; else o[id.slice(3)] = v;
    const okk = d.type === 'long' ? o.tp > o.p1 && o.p1 > o.sl : o.tp < o.p1 && o.p1 < o.sl;
    if (okk) { Object.assign(d, o); drSave(); $('ps-bad').hidden = true; } else $('ps-bad').hidden = false;
    e.target.blur(); renderPos(); if (CH.redraw) CH.redraw(); }));

  // ---------- backup: move favourites, drawings and settings to another device or address ----------
  const KEEP = /^radar\.(draw\.[A-Z0-9]{1,20}|fav|pos|mode|drawColor|toolColor|toolStyle|ls|heat|dots|mag|ema|hl|tags|sess|lvl|slv|wml|nyl|strip|tpl|tfs|quiz)$/;
  $('bk-out').addEventListener('click', () => {
    const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (KEEP.test(k)) o[k] = localStorage.getItem(k); }
    const a = el('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'radar', v: 1, data: o })], { type: 'application/json' })); a.download = 'radar-backup.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    $('bk-msg').textContent = '已下載備份檔。';
  });
  $('bk-in').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      if (f.size > 5e6) throw 0; const j = JSON.parse(await f.text()); if (j.app !== 'radar' || !j.data) throw 0; let c = 0;
      for (const [k, v] of Object.entries(j.data)) { if (!KEEP.test(k) || typeof v !== 'string') continue; let x = JSON.parse(v);
        if (k.startsWith('radar.draw.')) x = clean(x); if (k === 'radar.fav') x = (Array.isArray(x) ? x : []).filter((s) => /^[A-Z0-9]{1,20}$/.test(s));
        if (k === 'radar.pos') x = { cap: num(x.cap) ? x.cap : 30, risk: num(x.risk) ? x.risk : 2, lev: num(x.lev) ? x.lev : 5 };
        localStorage.setItem(k, JSON.stringify(x)); c++; }
      $('bk-msg').textContent = '已匯入 ' + c + ' 項，重新整理中…'; setTimeout(() => location.reload(), 700);
    } catch (_) { $('bk-msg').textContent = '這不是 Radar 的備份檔，沒有匯入。'; }
  });

  // ---------- trading sessions and day highs / lows ----------
  // New York clock: summer time runs from the 2nd Sunday of March to the 1st Sunday of November
  const nyOff = (t) => { const y = new Date(t).getUTCFullYear(), sun = (m, n) => { const d = new Date(Date.UTC(y, m, 1)); return Date.UTC(y, m, 1 + (7 - d.getUTCDay()) % 7 + 7 * (n - 1)); }; return t >= sun(2, 2) + 7 * 36e5 && t < sun(10, 1) + 6 * 36e5 ? -4 : -5; };
  const LVC = '--lv', LVW = '--lvw';   // colour names, so both the light and the dark theme fit
  const DAY = 864e5, SES = [['ASIA', '#4f86e0'], ['LDN', '#d99a3d'], ['NY AM', '#3fae7c'], ['NY PM', '#9a7be0']];
  // sessions of the UTC day that starts at D (weekdays only): Asia 20-24 (evening before), London 02-05, New York 07-10, afternoon 13:30-16 New York time
  const sesOf = (D) => { const w = new Date(D).getUTCDay(); if (!w || w === 6) return []; const o = nyOff(D + 12 * 36e5); return [[-4 - o, -o], [2 - o, 5 - o], [9.5 - o, 11 - o], [13.5 - o, 16 - o]].map(([a, b], i) => ({ i, a: D + a * 36e5, b: D + b * 36e5 })); };
  // previous week (Monday to Sunday) and previous calendar month, from daily candles that start 00:00 UTC
  const bigLevels = (rows, now) => {
    const D = Math.floor(now / DAY) * DAY, W = D - (new Date(D).getUTCDay() + 6) % 7 * DAY, y = new Date(now).getUTCFullYear(), m = new Date(now).getUTCMonth(), M = Date.UTC(y, m, 1), M0 = Date.UTC(y, m - 1, 1), out = [];
    for (const [a, b, h, l, c] of [[W - 7 * DAY, W, 'PWH', 'PWL', LVW], [M0, M, 'PMH', 'PML', LVW]]) {
      const z = rows.filter((r) => r.t >= a && r.t < b); if (z.length !== Math.round((b - a) / DAY)) continue;   // incomplete history: show nothing rather than a wrong price
      const H = d3.greatest(z, (r) => r.h), L = d3.least(z, (r) => r.l); out.push({ n: h, day: 1, c, p: H.h, t: b }, { n: l, day: 1, c, p: L.l, t: b });
    }
    return out;
  };
  // highest / lowest price of today and yesterday (day starts 00:00 UTC = 08:00 Taipei) and of the latest four sessions, from 15-minute candles
  const levels = (rows, px, now) => {
    const D = Math.floor(now / DAY) * DAY, out = { day: [], ses: [], ny: [] }, Q = 9e5;
    const hi = (a, b) => { let H = null, L = null; for (const r of rows) if (r.t >= a && r.t < b) { if (!H || r.h > H.p) H = { p: r.h, t: r.t }; if (!L || r.l < L.p) L = { p: r.l, t: r.t }; } return H && [H, L]; };
    const full = (a, b) => rows.length && rows[0].t <= a && rows[rows.length - 1].t >= Math.min(b, now) - 2 * Q;
    const y = full(D - DAY, D) && hi(D - DAY, D), d = full(D, now) && hi(D, now + Q);
    if (y) out.day.push({ n: 'PDH', day: 1, c: LVC, p: y[0].p, t: D }, { n: 'PDL', day: 1, c: LVC, p: y[1].p, t: D });
    if (d) { const op = rows.find((r) => r.t === D); if (px > d[0].p) d[0] = { p: px, t: now }; out.day.push({ n: 'HOD', day: 1, c: LVC, ...d[0] }, ...(op && op.o > 0 ? [{ n: 'D OPEN', day: 1, c: LVC, p: op.o, t: D }] : [])); }
    // opening prices at three New York times, each kept until the same time a day later
    for (const [nm, h, c] of [['NY OPEN', 9.5, LVC], ['MIDDAY', 12, '--lvm'], ['CLOSE', 16, '--lvc']]) for (const k of [0, 1]) {
      const d0 = D - k * DAY, w = new Date(d0).getUTCDay(), t = d0 + (h - nyOff(d0 + 12 * 36e5)) * 36e5; if (!w || w === 6 || t > now || now - t >= DAY) continue;
      const r = rows.find((q) => q.t === t); if (r && r.o > 0) out.ny.push({ n: nm, dash: 1, c, p: r.o, t });
    }
    const last = {}; for (let k = 4; k >= 0; k--) for (const q of sesOf(D - k * DAY)) if (q.a <= now) last[q.i] = q;
    for (const q of Object.values(last)) { const z = full(q.a, q.b) && hi(q.a, q.b); if (!z) continue;
      z.forEach((e, lo) => { const hit = rows.find((r) => r.t >= q.b && (lo ? r.l < e.p : r.h > e.p)); out.ses.push({ n: SES[q.i][0] + (lo ? ' L' : ' H'), c: LVC, p: e.p, t: e.t, end: hit ? hit.t + Q : null }); }); }
    return out;
  };

  let lastW = 0, lastH = 0, CV = [];
  // back from another app: iOS may have thrown the canvas picture away, so start with fresh ones
  const wake = () => { if (document.hidden) return; CV.forEach((c) => { c.width = c.height = 0; }); CV = []; if (D.candles && $('chart-tab').classList.contains('on')) drawChart(); };
  document.addEventListener('visibilitychange', wake); window.addEventListener('pageshow', (e) => { if (e.persisted) wake(); });
  // Chart, trading-terminal style: time-only zoom with auto-fit price axis, OHLC legend top-left,
  // volume pane at the bottom, crosshair with price and time labels, liquidation map to the right.
  const drawChart = () => {
    const box = $('kc'), ov = $('ov');
    if (!$('chart-tab').classList.contains('on')) return;
    const coin = S.coin, tf = S.tf, lay = S.layer;
    if (CH.stop) CH.stop(); CH.redraw = CH.live = CH.prepend = CH.posState = CH.recolor = CH.stop = CH.zoom = null; $('golast').hidden = true;
    if (!D.candles) { box.replaceChildren(el('p', 'empty', 'K 線載入中…')); return; }
    if (window.RADAR_onDraw) window.RADAR_onDraw(coin, tf);
    box.replaceChildren();
    const info = D.liqsheet.find((r) => r.symbol === coin) || coinOf(coin);
    const bins = D.liqmap.filter((r) => r.sym === coin).map((r) => ({ p: n(r.price), l: n(lay ? r['long_new' + lay] : r.long) || 0, s: n(lay ? r['short_new' + lay] : r.short) || 0, L: n(r.long) || 0, S: n(r.short) || 0 })).sort((a, b) => a.p - b.p);
    const cd = D.candles.filter((r) => r.sym === coin && r.tf === tf).map((r) => ({ t: n(r.t), o: n(r.o), h: n(r.h), l: n(r.l), c: n(r.c), v: n(r.usd), live: r.live === '1' })).sort((a, b) => a.t - b.t);
    if (!info || !cd.length) { box.appendChild(el('p', 'empty', navigator.onLine === false || (LIVE && CH.fail === 'net') ? '現在連不上行情，連上後會自動載入 K 線。' : LIVE && !CH.fail ? 'K 線載入中…' : '這個幣在這個時區抓不到 K 線資料。')); ov.textContent = ''; return; }
    const heat = S.heatOn && D.heat && TFMS[tf] <= 864e5 ? D.heat.filter((r) => r.sym === coin).map((r) => ({ t: n(r.t), p: n(r.price), l: n(r.long), s: n(r.short) })) : [];
    const real = S.dots && D.liqreal && TFMS[tf] <= 864e5 ? D.liqreal.filter((r) => r.sym === coin).map((r) => ({ t: n(r.t), p: n(r.price), side: r.side, u: n(r.usd) })) : [];
    let px = LIVE ? cd[cd.length - 1].c : n(info.price); const bar = TFMS[tf];
    const W = box.clientWidth || 360, H = box.clientHeight || 420; lastW = W; lastH = H;
    const phone = W < 520, compact = W < 640 || H < 360;   // compact: short legend
    const mw = !bins.length || !S.strip ? 0 : S.strip === 2 ? Math.max(52, Math.round(W * (phone ? 0.17 : 0.2))) : S.strip === 1 ? Math.max(28, Math.round(W * (phone ? 0.08 : 0.07))) : Math.max(20, Math.round(W * S.strip)), ax = phone ? 54 : 64, cw = W - mw - ax, mt = (H < 360 ? 28 : 40) + (S.ema ? 15 : 0), mb = 22;
    const lsPer = bar <= 9e5 ? '5m' : '1H';   // the ratio and the heat map only cover some days: on week and month charts they would be a sliver
    const lsr = S.lsOn && D.lsr && bar <= 864e5 ? D.lsr.filter((r) => r.sym === coin && r.period === lsPer).map((r) => ({ t: n(r.t), a: n(r.acct), p: n(r.top_pos) })).sort((a, b) => a.t - b.t) : [];
    const lsH = lsr.length ? Math.round((H - mt - mb) * 0.17) : 0;
    const volH = Math.round((H - mt - mb) * (lsH ? 0.11 : 0.15)), pBot = H - mb - volH - lsH - 6;
    const lsTop = pBot + 22, lsBot = pBot + lsH - 2;
    const yl = d3.scaleLinear().range([lsBot, lsTop]);
    const nv = Math.max(36, Math.min(160, Math.round(cw / (phone ? 5.4 : 6.6) * (isD(tf) ? 0.75 : 1))));
    const first = cd[Math.max(0, cd.length - nv)];
    let lastT = cd[cd.length - 1].t; const def = [first.t - bar, lastT + bar * Math.max(4, Math.ceil(62 * nv / (cw - 62)) + 1)];   // room to the right of the last candle for the names of the levels
    const key = coin + '|' + tf;
    if (VW.key !== key) { VW.key = key; VW.a = def[0]; VW.b = def[1]; VW.auto = true; }
    else if (VW.cw && VW.cw !== cw) VW.a = VW.b - (VW.b - VW.a) * cw / VW.cw;   // wider chart = more candles, not fatter candles
    else if (VW.end && VW.b >= VW.end && lastT > VW.end) { VW.a += lastT - VW.end; VW.b += lastT - VW.end; }
    VW.cw = cw; VW.end = lastT;
    CH.def = def; CH.last = lastT;
    const minSpan = bar * 12;
    const okSpan = (sp) => Math.max(minSpan, Math.min(bar * 1200, Math.max(def[1] - def[0], (lastT - cd[0].t) * 1.3), sp));
    const clampV = () => {
      const sp = okSpan(VW.b - VW.a);
      const mid = (VW.a + VW.b) / 2; VW.a = mid - sp / 2; VW.b = mid + sp / 2;
      const lo = cd[0].t - sp * 0.6, hi = lastT + bar + sp * 0.7;
      if (VW.a < lo) { VW.a = lo; VW.b = lo + sp; }
      if (VW.b > hi) { VW.b = hi; VW.a = hi - sp; }
    };
    autoBtn();
    $('golast').style.right = (mw + ax + 10) + 'px'; $('golast').style.bottom = (mb + volH + 14) + 'px';
    const zy = d3.scaleLinear().range([pBot, mt]);
    const yv = d3.scaleLinear().range([H - mb, H - mb - volH]);
    // Layers, back to front: canvas (grid, heat) → svg (volume profile) → canvas (candles, volume, map) → svg (axes, drawings, crosshair).
    // Everything with many pieces is painted on canvas; only what is on screen is painted, at most once per frame.
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    // the same two canvases are used again and again: iPhones only allow a limited total, and past it a new canvas stays blank
    const layer = (i) => { let c = CV[i]; if (!c) { c = CV[i] = document.createElement('canvas'); c.setAttribute('aria-hidden', 'true'); } const w = Math.round(W * dpr), h = Math.round(H * dpr); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } box.appendChild(c); return c.getContext('2d'); };
    const gA = layer(0), svgB = d3.select(box).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('class', 'back').attr('aria-hidden', 'true'), gB = layer(1);
    let COL = {};
    const colors = () => { const q = el('i'); q.style.display = 'none'; box.appendChild(q); const get = (v) => { q.style.color = `var(${v})`; return getComputedStyle(q).color; };
      COL = { up: get('--up'), dn: get('--dn'), edge: get('--edge'), panel: get('--panel'), mute: get('--mute'), lsa: get('--lsa'), line: get('--line'), hot: get('--hot'), '--lv': get('--lv'), '--lvw': get('--lvw'), '--lvm': get('--lvm'), '--lvc': get('--lvc'), f: getComputedStyle(box).fontFamily }; q.remove(); };
    colors();
    const svg = d3.select(box).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('class', 'front');
    const uid = 'c' + Math.random().toString(36).slice(2, 7);
    const defs = svg.append('defs');
    defs.append('clipPath').attr('id', uid + 'p').append('rect').attr('width', cw).attr('height', pBot);
    svg.append('rect').attr('width', W).attr('height', H).style('fill', 'transparent');
    const gVp = svgB.append('g').attr('clip-path', `url(#${uid}p)`);   // volume profile bars sit behind the candles
    const gDraw = svg.append('g').attr('clip-path', `url(#${uid}p)`);
    svg.append('line').attr('x1', 0).attr('x2', cw).attr('y1', pBot + 3).attr('y2', pBot + 3).attr('class', 'sep');
    if (lsH) svg.append('line').attr('x1', 0).attr('x2', cw).attr('y1', lsBot + 4).attr('y2', lsBot + 4).attr('class', 'sep');
    const lsLab = lsH ? svg.append('text').attr('x', 6).attr('y', pBot + 16).attr('class', 'lslab') : null;
    svg.append('line').attr('x1', cw).attr('x2', cw).attr('y1', 0).attr('y2', H - mb).attr('class', 'sep');
    if (mw) {   // name of the strip, and the line shown while its width is being dragged
      const g = svg.append('g').attr('class', 'stripl').attr('transform', `translate(${cw + ax + mw / 2},${pBot + 16})`); g.append('text').attr('text-anchor', 'middle').text('強平');
    }
    const stripG = svg.append('line').attr('y1', 0).attr('y2', H - mb).attr('class', 'stripg').style('display', 'none');
    const gNow = svg.append('g');
    const gDrAx = svg.append('g');
    const gX = svg.append('g').style('pointer-events', 'none').style('display', 'none');
    const hl = gX.append('line').attr('x1', 0).attr('x2', cw).attr('class', 'cross');
    const vl = gX.append('line').attr('y1', mt).attr('y2', H - mb).attr('class', 'cross');
    const pl = gX.append('g');
    pl.append('rect').attr('x', cw + 1).attr('width', ax - 2).attr('height', 18).attr('rx', 3).attr('class', 'crbg');
    const plt = pl.append('text').attr('x', cw + ax / 2).attr('y', 13).attr('text-anchor', 'middle').attr('class', 'crtx');
    const tlg = gX.append('g');
    tlg.append('rect').attr('x', -56).attr('y', H - mb + 2).attr('width', 112).attr('height', 18).attr('rx', 3).attr('class', 'crbg');
    const tlt = tlg.append('text').attr('y', H - mb + 15).attr('text-anchor', 'middle').attr('class', 'crtx');
    const hmax = d3.max(heat, (d) => Math.max(d.l, d.s)) || 1;
    const heatK = heat.filter((d) => Math.max(d.l, d.s) >= hmax * 0.15);
    const rmax = d3.max(real, (d) => d.u) || 1;
    let zx = d3.scaleTime().range([0, cw]), vis = cd;
    // first candle whose time is ≥ t (candles are sorted)
    const ixAt = d3.bisector((d) => d.t).left;
    const sync = () => { clampV(); zx.domain([VW.a, VW.b]); zy.domain([VW.lo, VW.hi]); };
    let ease = false;   // while the chart is being moved, the price scale glides to its new range instead of jumping
    // exponential moving averages, only shown once enough candles are loaded
    const EMA = [[20, '#f2c94c'], [50, '#38bdf8'], [200, '#e8913a']], EC = {};
    const emaOf = (q) => { const L = cd[cd.length - 1], k = cd.length + '|' + cd[0].t + '|' + L.t + '|' + L.c; if (EC[q] && EC[q].k === k) return EC[q].m; const m = new Map(), a = 2 / (q + 1); let e = 0; cd.forEach((d, i) => { if (i < q) { e += d.c / q; if (i === q - 1) m.set(d.t, e); } else { e = d.c * a + e * (1 - a); m.set(d.t, e); } }); EC[q] = { k, m }; return m; };
    const fit = () => {
      clampV(); zx.domain([VW.a, VW.b]);
      const a = VW.a, b = VW.b;
      vis = cd.slice(ixAt(cd, a - bar), Math.max(0, ixAt(cd, b + 1)));
      if (!vis.length) vis = cd.slice(-5);
      let lo = d3.min(vis, (d) => d.l), hi = d3.max(vis, (d) => d.h), vm = d3.max(vis, (d) => d.v) || 1, more = false;
      if (cd[cd.length - 1].t <= b) { lo = Math.min(lo, px); hi = Math.max(hi, px); }
      const pad = (hi - lo) * 0.08 || hi * 0.01; lo -= pad; hi += pad;
      const v0 = yv.domain()[1];
      if (ease) {
        const g = (from, to, unit) => { if (Math.abs(to - from) < unit * 0.002) return to; more = true; return from + (to - from) * 0.4; };
        if (VW.auto) { VW.lo = g(VW.lo, lo, hi - lo); VW.hi = g(VW.hi, hi, hi - lo); }
        vm = g(v0, vm, vm);
      } else if (VW.auto) { VW.lo = lo; VW.hi = hi; }
      if (!VW.auto || !isFinite(VW.lo) || !isFinite(VW.hi) || VW.hi <= VW.lo) {
        const r = hi - lo; if (!isFinite(VW.lo) || !isFinite(VW.hi) || VW.hi <= VW.lo) { VW.lo = lo; VW.hi = hi; }
        const m = (VW.lo + VW.hi) / 2, sp = Math.max(r * 0.05, Math.min(r * 10, VW.hi - VW.lo)); VW.lo = m - sp / 2; VW.hi = m + sp / 2;
        const need = Math.min(sp, r) * 0.35, up = lo + need - VW.hi, dn = VW.lo - (hi - need);
        if (up > 0) { VW.lo += up; VW.hi += up; } else if (dn > 0) { VW.lo -= dn; VW.hi -= dn; }
      }
      zy.domain([VW.lo, VW.hi]); yv.domain([0, vm]);
      $('golast').hidden = lastT <= b;
      return more;
    };
    // lowest and highest price since the cloud worked out the map: piles inside that range are already gone
    const swept = () => { let lo = px, hi = px; const rows = window.RADAR_15m ? window.RADAR_15m(coin) : null, t0 = DATA_AT ? Math.floor(+DATA_AT / 36e5) * 36e5 : Infinity; if (rows) for (let i = rows.length - 1; i >= 0 && rows[i].t >= t0; i--) { if (rows[i].l < lo) lo = rows[i].l; if (rows[i].h > hi) hi = rows[i].h; } return [lo, hi]; };
    const paint = (ya, yb, yt) => {
      const bw = (VW.b - VW.a) / cw, X = (t) => (t - VW.a) / bw, kY = (pBot - mt) / (VW.hi - VW.lo), Y = (p) => pBot - (p - VW.lo) * kY;
      const cwid = Math.max(1.5, bar / bw * 0.72), px1 = 1 / dpr, sn = (v) => Math.round(v * dpr) / dpr;   // snap to device pixels: crisp edges
      const ww = Math.max(1, Math.round(dpr * Math.min(1, cwid / 2.2))); let bwd = Math.max(ww, Math.round(cwid * dpr)); if ((bwd - ww) % 2) bwd--;   // in device pixels
      const clear = (g) => { g.setTransform(dpr, 0, 0, dpr, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, W, H); };
      const clip = (g, x, y, w, h, f) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); f(); g.restore(); };
      // the second canvas is only needed when a volume profile has to sit between the heat map and the candles
      const two = DR.list.some((d) => d.type === 'vp'), g1 = gA, g2 = two ? gB : gA;
      gB.canvas.style.display = svgB.node().style.display = two ? 'block' : 'none';
      clear(gA); if (two) clear(gB);
      clip(g1, 0, 0, cw, pBot, () => {
        sesN = drawSes(g1);
        g1.globalAlpha = 0.6; g1.fillStyle = COL.edge; for (const v of yt) g1.fillRect(0, sn(Y(v)), cw, Math.max(px1, 1));
        for (const q of lvShow()) {
          const y = Y(q.p), x2 = q.end ? Math.min(cw, X(q.end)) : lineEnd(), x1 = Math.max(0, Math.min(X(q.t), x2 - (q.end ? 0 : 16))); if (y < mt || y > pBot || x2 <= x1) continue;
          g1.save(); g1.strokeStyle = COL[q.c]; g1.globalAlpha = q.end ? 0.35 : 0.85; g1.lineWidth = 1; g1.setLineDash(q.dash ? [6, 5] : [1.2, 2.8]); g1.beginPath(); g1.moveTo(x1, sn(y)); g1.lineTo(x2, sn(y)); g1.stroke(); g1.restore();
        }
        for (const d of heatK) {
          const x = X(d.t), w = Math.max(1, 36e5 / bw); if (x + w < 0 || x > cw) continue;
          const y = Y(d.p * 1.0025), h = Math.max(1, Y(d.p / 1.0025) - y); if (y > pBot || y + h < 0) continue;
          g1.globalAlpha = 0.02 + 0.2 * (Math.max(d.l, d.s) / hmax); g1.fillStyle = d.l >= d.s ? RED : BLUE; g1.fillRect(x, y, w, h);
        }
      });
      const volY = H - mb, vk = volH / yv.domain()[1];
      clip(g2, 0, pBot, cw, H - mb - pBot, () => {
        g2.globalAlpha = 0.35;
        for (const up of [true, false]) { g2.fillStyle = up ? COL.up : COL.dn; g2.beginPath();
          for (const d of vis) if ((d.c >= d.o) === up) { const h = d.v * vk; if (h > 0) g2.rect((Math.round(X(d.t + bar / 2) * dpr - ww / 2) - (bwd - ww) / 2) / dpr, volY - h, bwd / dpr, h); } g2.fill(); }
      });
      clip(g2, 0, 0, cw, pBot, () => {
        for (const up of [true, false]) { g2.fillStyle = up ? COL.up : COL.dn; g2.beginPath();
          for (const d of vis) if ((d.c >= d.o) === up && !d.live) candle(d); g2.fill(); }
        if (S.ema) for (const [q, c] of EMA) { const e = emaOf(q); g2.beginPath(); let on = false; for (const d of vis) { const v = e.get(d.t); if (v == null) continue; const x = X(d.t + bar / 2), y = Y(v); if (on) g2.lineTo(x, y); else { g2.moveTo(x, y); on = true; } } g2.strokeStyle = c; g2.lineWidth = 1.4; g2.lineJoin = 'round'; g2.stroke(); }
        const L = vis[vis.length - 1]; if (L && L.live) { g2.globalAlpha = 0.75; g2.fillStyle = L.c >= L.o ? COL.up : COL.dn; g2.beginPath(); candle(L); g2.fill(); g2.globalAlpha = 1; }
        g2.strokeStyle = COL.panel; g2.lineWidth = 1; g2.globalAlpha = 0.75;
        for (const d of real) { const x = X(d.t + 45e4), y = Y(d.p); if (x < -8 || x > cw + 8 || y < -8 || y > pBot + 8) continue;
          g2.fillStyle = d.side === 'long' ? RED : BLUE; g2.beginPath(); g2.arc(x, y, 1.5 + 4 * Math.sqrt(d.u / rmax), 0, 7); g2.fill(); g2.stroke(); }
      });
      function candle(d) {
        const yh = Y(d.h), yl2 = Y(d.l), y1 = sn(Y(Math.max(d.o, d.c))), h = Math.max(1, sn(Y(Math.min(d.o, d.c))) - y1), xw = Math.round(X(d.t + bar / 2) * dpr - ww / 2);
        g2.rect(xw / dpr, yh, ww / dpr, Math.max(1, yl2 - yh));
        if (bwd > ww) g2.rect((xw - (bwd - ww) / 2) / dpr, y1, bwd / dpr, h);
      }
      if (mw) clip(g2, cw + ax, 0, mw, pBot, () => {
        const [sLo, sHi] = swept(), inR = bins.filter((q) => q.p >= ya && q.p <= yb && !(q.l > 0 ? q.p > sLo : q.p < sHi)), mmax = d3.max(inR, (q) => Math.max(q.l, q.s)) || 1; g2.globalAlpha = 0.85;
        for (const q of inR) { const y = Y(q.p * 1.00125); g2.fillStyle = q.l > 0 ? RED : BLUE; g2.fillRect(cw + ax + 2, y, (mw - 6) * Math.max(q.l, q.s) / mmax, Math.max(1, Y(q.p / 1.00125) - y - 0.5)); }
      });
      CH.stats = { cw, candles: vis.length, painted: (CH.stats ? CH.stats.painted : 0) + 1 };
    };
    // time left until this candle closes
    const left = () => { const L = cd[cd.length - 1], r = Math.floor((barEnd(L.t, tf) - Date.now()) / 1000); if (r < 0 || r > bar / 1000) return null; if (r >= 172800) return Math.floor(r / 86400) + '天' + Math.floor(r % 86400 / 3600) + '時'; const h = Math.floor(r / 3600), m = Math.floor(r % 3600 / 60); return h ? pad(h) + ':' + pad(m) + ':' + pad(r % 60) : pad(m) + ':' + pad(r % 60); };
    let nowH = 18, nowK = '', sesN = 0; const cdT = setInterval(() => { if (!svg.node().isConnected) { clearInterval(cdT); return; } const e = gNow.select('.nowcd'), v = left(); if (!e.empty() && v) e.text(v); }, 1000);
    let LV = { day: [], ses: [], ny: [] }, lvK = '', BIG = [], bigK = '';
    const getLv = () => {
      const dr = S.wml && window.RADAR_1d ? window.RADAR_1d(coin) : null, dk = dr ? dr.at + '|' + dr.length + '|' + Math.floor(Date.now() / DAY) : ''; if (dk !== bigK) { bigK = dk; BIG = dr ? bigLevels(dr, Date.now()) : []; }
      if (!S.lvl && !S.slv && !S.nyl || isD(tf)) return LV = { day: [], ses: [], ny: [] };
      const rows = window.RADAR_15m ? window.RADAR_15m(coin) : D.candles.filter((r) => r.sym === coin && r.tf === '15m').map((r) => ({ t: n(r.t), o: n(r.o), h: n(r.h), l: n(r.l) })).sort((a, b) => a.t - b.t);
      if (!rows || !rows.length) return LV; const now = Date.now(), k = rows.length + '|' + rows[rows.length - 1].t + '|' + rows.at + '|' + px + '|' + Math.floor(now / 6e4); if (k !== lvK) { lvK = k; LV = levels(rows, px, now); } return LV;
    };
    const lvShow = () => [...(S.lvl ? LV.day : []), ...(S.wml && bar < 6048e5 ? BIG : []), ...(S.nyl && bar <= 36e5 ? LV.ny : []), ...(S.slv ? LV.ses : [])];
    const lineEnd = () => Math.min(cw, zx(lastT + bar));
    // numbers, time axis, session ribbon and ratio lines are painted too: rebuilding them as page elements on every frame made phones stutter
    const type = (g, size, w, col, al) => { g.font = `${w} ${size}px ${COL.f}`; g.fillStyle = col; g.textAlign = al; };
    // each session as a pale box from its lowest to its highest price, behind the candles; only where the candles cover it exactly
    const drawSes = (g) => {
      let k = 0; if (!S.sess || bar > 36e5) return k; const src = bar <= 9e5 ? cd : window.RADAR_15m ? window.RADAR_15m(coin) : null; if (!src || !src.length) return k;
      type(g, 9, 600, COL.mute, 'left'); const ly = lvShow().map((q) => zy(q.p));
      for (let d = Math.floor(VW.a / DAY) * DAY - DAY; d <= VW.b + DAY; d += DAY) for (const q of sesOf(d)) {
        if (q.b < VW.a || q.a > VW.b || src[0].t > q.a) continue; let hi = -Infinity, lo = Infinity, e = 0;
        for (let i = ixAt(src, q.a); i < src.length && src[i].t < q.b; i++) { const r = src[i]; if (r.h > hi) hi = r.h; if (r.l < lo) lo = r.l; e = r.t; }
        if (!e) continue; const x = zx(q.a), w = zx(Math.min(q.b, Math.max(e, lastT) + (bar < 9e5 ? bar : 9e5))) - x, y = zy(hi), h = Math.max(2, zy(lo) - y), [nm, c] = SES[q.i]; k++;
        g.fillStyle = g.strokeStyle = c; g.globalAlpha = 0.13; g.fillRect(x, y, w, h); g.globalAlpha = 0.4; g.lineWidth = 1; g.strokeRect(x, y, w, h);
        if (w >= nm.length * 6 + 4) { const ok = [y - 4, y + h + 11, y + 11].find((v) => v > mt + 8 && v < pBot - 2 && !ly.some((l) => l > v - 10 && l < v + 3)); if (ok) { g.globalAlpha = 0.8; g.fillText(nm, x + 2, ok); } }
      }
      g.globalAlpha = 1; return k;
    };
    const drawAx = (g, yt, busy) => {
      const out = []; g.save(); type(g, 11, 400, COL.mute, 'left');
      for (const v of yt) { const y = zy(v); if (busy.some((b) => Math.abs(b - y) < 16)) continue; const t = fp(v); g.fillText(t, cw + 6, y + 3.6); out.push({ x: cw + 6, y, t }); }
      // time axis: the first tick and every new day show the date
      let prev = null; g.textAlign = 'center'; const y0 = H - mb, tk = zx.ticks(Math.max(3, Math.floor(cw / (phone ? 62 : 74)))), far = tk.length > 1 && tk[1] - tk[0] > 20 * 864e5;   // months apart: show year and month
      for (const d of tk) {
        const day = d.getMonth() * 32 + d.getDate(), l = ftick(+d, tf, far), t = prev === null && !l.includes('/') && !isD(tf) ? (d.getMonth() + 1) + '/' + d.getDate() + ' ' + l : l; prev = day;
        const x = zx(d), w = t.length * 3; if (x < w || x > cw + ax - w) continue;
        g.fillStyle = COL.line; g.fillRect(Math.round(x * dpr) / dpr, y0, 1, 4); g.fillStyle = COL.mute; g.fillText(t, x, y0 + 15);
      }
      g.restore(); return out;
    };
    const draw = () => {
      const more = fit();
      if (window.RADAR_more && VW.a < cd[0].t + (VW.b - VW.a) * 0.2) window.RADAR_more(coin, tf, cd[0].t);
      LV = getLv();
      const [ya, yb] = zy.domain();
      const yt = zy.ticks(Math.max(5, Math.floor((pBot - mt) / 42)));
      paint(ya, yb, yt);
      const g = DR.list.some((d) => d.type === 'vp') ? gB : gA, ses = sesN;
      drawLs(g);
      drawShapes(g);
      const on = px >= ya && px <= yb; gNow.style('display', on ? null : 'none');
      if (on) {
        const L = cd[cd.length - 1], cdn = L.live && left() != null, h = cdn ? 30 : 18, k = (L.c >= L.o ? 'u' : 'd') + h + fp(px);
        gNow.attr('transform', `translate(0,${zy(px)})`);
        if (k !== nowK) {
          nowK = k; gNow.selectAll('*').remove(); const q = gNow.append('g').attr('class', 'nowg ' + k[0]);
          q.append('line').attr('x1', 0).attr('x2', cw).attr('class', 'now');
          q.append('rect').attr('x', cw + 1).attr('y', -9).attr('width', ax - 2).attr('height', h).attr('rx', 4).attr('class', 'nowbg');
          q.append('text').attr('x', cw + ax / 2).attr('y', 4).attr('text-anchor', 'middle').attr('class', 'nowtx').text(fp(px));
          if (cdn) q.append('text').attr('x', cw + ax / 2).attr('y', 16.5).attr('text-anchor', 'middle').attr('class', 'nowcd').text(left());
        }
        nowH = h;
      }
      CH.stats.ax = drawAx(g, yt, layoutAx(on ? zy(px) : null)); CH.stats.ses = ses;
      return more;
    };
    // one repaint per screen frame, no matter how many finger moves arrive in between
    let raf = 0, fling = null, crossAt = null, zq = null, hard = false;
    // zoom by factor k while the time t stays exactly where it is on screen
    const zoomBy = (t, k) => { const sp = VW.b - VW.a, q = okSpan(sp * k) / sp; VW.a = t - (t - VW.a) * q; VW.b = t + (VW.b - t) * q; };
    const frame = (now) => {
      raf = 0; if (!svg.node().isConnected) return;
      if (fling) {   // keep gliding after the finger lets go, slowing down smoothly
        const dt = Math.min(48, now - fling.t); fling.t = now; const sp = VW.b - VW.a, a0 = VW.a, dx = fling.v * dt; VW.a -= dx * sp / cw; VW.b -= dx * sp / cw;
        fling.v *= Math.exp(-dt / 325); clampV(); if (Math.abs(fling.v) < 0.02 || Math.abs(VW.a - a0) < sp * 1e-7) fling = null;
      }
      if (zq) {   // buttons and mouse wheel: spread the zoom over a few frames
        const dt = Math.min(48, Math.max(8, now - zq.at)); zq.at = now; let q = zq.l * (1 - Math.exp(-dt / 55)); if (Math.abs(zq.l) < 0.004) q = zq.l;
        zoomBy(zq.t, Math.exp(q)); zq.l -= q; hard = true; if (!zq.l) zq = null;
      }
      // while zooming the price scale follows at once, so no candle ever leaves the chart; while panning it glides
      ease = !hard; hard = false; const more = draw(); ease = false;
      if (crossAt) { const q = crossAt; crossAt = null; cross(q); }
      if (fling || zq || more) raf = requestAnimationFrame(frame);
    };
    const sched = () => { sync(); if (!raf) raf = requestAnimationFrame(frame); };
    CH.zoom = (t, k) => { fling = null; zq = { t, l: (zq ? zq.l : 0) + Math.log(k), at: performance.now() }; if (!raf) raf = requestAnimationFrame(frame); };
    CH.stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; fling = zq = null; };
    CH.recolor = () => { colors(); draw(); }; CH.view = () => [VW.a, VW.b, VW.lo, VW.hi];
    drLoad(coin); drUI();
    // ---- long/short ratio pane (top traders' positions vs all accounts) ----
    const lsAt = (t) => { let r = null; for (const d of lsr) { if (d.t <= t) r = d; else break; } return r; };
    let lsK = ''; const lsText = (r) => { if (!lsLab) return; const k = r ? r.p + '|' + r.a : ''; if (k === lsK) return; lsK = k; lsLab.selectAll('*').remove(); if (!r) return;
      lsLab.append('tspan').text('多空比 '); lsLab.append('tspan').attr('class', 'lsp').text('大戶持倉 ' + (isFinite(r.p) ? r.p.toFixed(2) : '—'));
      lsLab.append('tspan').text('　'); lsLab.append('tspan').attr('class', 'lsa').text('全體帳戶 ' + (isFinite(r.a) ? r.a.toFixed(2) : '—')); };
    const drawLs = (g) => {
      if (!lsH) return;
      const a = VW.a, b = VW.b, vis = lsr.filter((d) => d.t >= a - 36e5 && d.t <= b + 36e5);
      let lo = Infinity, hi = -Infinity; for (const d of vis) for (const v of [d.a, d.p]) if (isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
      if (lo > hi) { lsText(null); return; }
      const pd = (hi - lo) * 0.12 || 0.05; yl.domain([lo - pd, hi + pd]);
      g.save(); g.beginPath(); g.rect(0, pBot, cw, H - mb - pBot); g.clip(); g.lineJoin = 'round';
      if (yl.domain()[0] < 1 && yl.domain()[1] > 1) { g.globalAlpha = 0.6; g.strokeStyle = COL.mute; g.lineWidth = 1; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(0, yl(1)); g.lineTo(cw, yl(1)); g.stroke(); g.setLineDash([]); }
      for (const [k, c, w, al] of [['a', COL.lsa, 1.3, 0.9], ['p', COL.hot, 1.5, 1]]) { g.globalAlpha = al; g.strokeStyle = c; g.lineWidth = w; g.beginPath(); let on = false; for (const d of vis) { if (!isFinite(d[k])) { on = false; continue; } if (on) g.lineTo(zx(d.t), yl(d[k])); else { g.moveTo(zx(d.t), yl(d[k])); on = true; } } g.stroke(); }
      g.restore(); g.save(); type(g, 10, 400, COL.mute, 'left');
      for (const v of yl.ticks(2).filter((v, i, z) => !i || Math.abs(yl(v) - yl(z[i - 1])) >= 12)) g.fillText(v.toFixed(2), cw + 6, yl(v) + 4);
      g.restore(); lsText(vis[vis.length - 1]);
    };
    const tX = (t) => zx(t), pY = (p) => zy(p);
    // fixed-range volume profile: spread each candle's volume over its high-low range, split by candle colour
    const VPC = new WeakMap();
    const vpCalc = (d) => {
      const a = Math.min(d.t1, d.t2), b = Math.max(d.t1, d.t2), Lk = cd[cd.length - 1], key = [a, b, cd.length, b >= Lk.t ? Lk.v : 0].join(), old = VPC.get(d);
      if (old && old.key === key) return old;
      const ks = cd.filter((k) => k.t + bar > a && k.t <= b);
      if (!ks.length) return null;
      const lo = d3.min(ks, (k) => k.l), hi = d3.max(ks, (k) => k.h), N = 28, step = (hi - lo) / N || 1;
      const up = new Array(N).fill(0), dn = new Array(N).fill(0);
      for (const k of ks) {
        const r = Math.max(k.h - k.l, step * 0.01), arr = k.c >= k.o ? up : dn;
        const i0 = Math.max(0, Math.floor((k.l - lo) / step)), i1 = Math.min(N - 1, Math.floor((k.h - lo) / step));
        for (let i = i0; i <= i1; i++) { const bl = lo + i * step, ov = Math.min(k.h, bl + step) - Math.max(k.l, bl); arr[i] += k.v * Math.max(ov, 0) / r || (i0 === i1 ? k.v : 0); }
      }
      const tot = up.map((u, i) => u + dn[i]), sum = d3.sum(tot); const poc = tot.indexOf(d3.max(tot));
      let va = tot[poc], i = poc, j = poc;   // 70% value area grown around the point of control
      while (va < sum * 0.7 && (i > 0 || j < N - 1)) { const l = i > 0 ? tot[i - 1] : -1, h = j < N - 1 ? tot[j + 1] : -1; if (h >= l) va += tot[++j]; else va += tot[--i]; }
      const r = { key, lo, hi, step, up, dn, tot, poc, vaL: i, vaH: j, sum, n: ks.length };
      VPC.set(d, r); return r;
    };
    // price tags of the drawing tools: collected first, then laid out together so none covers another
    // rank 0 = selected shape, 1 = horizontal line / entry price, 2+ = others (dropped when there is no room nearby)
    let axT = [], labT = [];
    const GAP = 18;
    const axLab = (p, col, rank) => { if (rank > 1 && !S.tags) return; const y = pY(p); if (y >= mt && y <= pBot) axT.push({ y0: y, t: fp(+(+p).toPrecision(6)), col, rank }); };
    // keep the price order, at least GAP apart, inside [lo, hi], each as close as possible to its own price
    const spread = (it, lo, hi, G = GAP) => {
      const n = it.length; if (!n) return true; if ((n - 1) * G > hi - lo) return false; const bl = [];
      it.forEach((g, k) => { bl.push([g.y0 - k * G, 1]); while (bl.length > 1 && bl[bl.length - 2][0] / bl[bl.length - 2][1] > bl[bl.length - 1][0] / bl[bl.length - 1][1]) { const q = bl.pop(), r = bl[bl.length - 1]; r[0] += q[0]; r[1] += q[1]; } });
      let k = 0; for (const [a, c] of bl) for (let m = 0; m < c; m++, k++) it[k].ny = Math.max(lo, Math.min(hi - (n - 1) * G, a / c)) + k * G; return true;
    };
    const layoutAx = (yn) => {
      let ok = []; const pin = yn != null && yn >= mt - GAP && yn <= pBot + GAP;
      for (const g of axT.sort((a, b) => a.rank - b.rank)) {
        if (ok.some((q) => q.t === g.t)) continue;
        const all = [...ok, g].sort((a, b) => a.y0 - b.y0), up = pin ? all.filter((q) => q.y0 <= yn) : all, dn = pin ? all.filter((q) => q.y0 > yn) : [];
        if (!spread(up, mt, pin ? Math.min(pBot, yn - GAP) : pBot) || !spread(dn, pin ? Math.max(mt, yn + nowH) : mt, pBot)) continue;
        if (all.some((q) => q.rank > 1 && Math.abs(q.ny - q.y0) > 30)) continue;
        ok = all;
        ok.forEach((q) => { q.y = q.ny; });
      }
      for (const g of ok) {
        const full = g.rank < 2, e = gDrAx.append('g').attr('class', 'drt' + (full ? ' f' : '')).style('--c', g.col).style('--t', inkOn(g.col));
        if (Math.abs(g.y - g.y0) > 1.5) e.append('path').attr('d', `M${cw - 7},${g.y0}L${cw + 1},${g.y}`);
        e.append('rect').attr('x', cw + 1.5).attr('y', g.y - 8.5).attr('width', ax - 3).attr('height', 17).attr('rx', 4);
        e.append('text').attr('x', cw + ax / 2).attr('y', g.y + 4).attr('text-anchor', 'middle').attr('class', 'drtx').text(g.t);
      }
      // grid numbers step aside for the tags
      const busy = ok.map((g) => g.y); if (pin) { busy.push(yn); if (nowH > 18) busy.push(yn + 12); }
      return busy;
    };
    // text written on the chart next to a shape: tries each spot in turn, and is left out if every spot is taken
    const lab = (rank, spots, t, cl, col, clear) => labT.push({ rank, spots, t, cl, col, clear });
    const onCandle = (r) => vis.some((d) => { const x = tX(d.t + bar / 2), w = tX(bar) - tX(0); return x + w / 2 > r[0] - 1 && x - w / 2 < r[2] + 1 && pY(d.h) < r[3] + 1 && pY(d.l) > r[1] - 1; });
    const layoutLab = () => {
      const used = [], hy = DR.list.filter((d) => d.type === 'h').map((d) => pY(d.p1));
      for (const g of labT.sort((a, b) => a.rank - b.rank)) {
        const w = [...g.t].reduce((q, ch) => q + (ch.charCodeAt(0) > 255 ? 10.8 : /[A-Z]/.test(ch) ? 7.6 : 6.2), 0), chip = /ptg/.test(g.cl);
        for (const [x0, y, end] of g.spots) {
          const wide = w + (chip ? 12 : 0), x = Math.max(2, Math.min(cw - wide - 2, end ? x0 - wide : x0)), r = chip ? [x, y - 12, x + wide, y + 4] : [x, y - 10, x + wide, y + 3];
          if (r[1] < 0 || r[3] > pBot || used.some((q) => q[0] < r[2] + 3 && q[2] > r[0] - 3 && q[1] < r[3] && q[3] > r[1]) || g.clear && (hy.some((q) => q > r[1] - 1 && q < r[3] + 1) || onCandle(r))) continue;
          used.push(r);
          if (chip) { const e = gDraw.append('g').attr('class', g.cl).attr('transform', `translate(${x},${y - 12})`); e.append('rect').attr('width', wide).attr('height', 16).attr('rx', 5); e.append('text').attr('x', 6).attr('y', 11.8).attr('class', 'ptx').text(g.t); }
          else gDraw.append('text').attr('x', x).attr('y', y).attr('class', g.cl).style('fill', g.col).text(g.t);
          break;
        }
      }
    };
    // every draggable dot of a shape: id, x, y
    const handles = (d) => {
      if (d.type === 'h') return [];
      if (isPos(d)) { const xa = tX(d.t1), xb = tX(d.t2), xm = (xa + xb) / 2; return [{ k: 'tp', x: xm, y: pY(d.tp) }, { k: 'sl', x: xm, y: pY(d.sl) }, { k: 'e', x: xa, y: pY(d.p1) }, { k: 'w', x: xb, y: pY(d.p1) }]; }
      const hs = d.type === 'vp' ? [['t1', 'p1'], ['t2', 'p1']] : d.type === 'rect' ? [['t1', 'p1'], ['t2', 'p2'], ['t1', 'p2'], ['t2', 'p1']] : [['t1', 'p1'], ['t2', 'p2']];
      return hs.map((k) => ({ k, x: tX(d[k[0]]), y: pY(d[k[1]]) }));
    };
    const dots = (d) => handles(d).forEach((h) => gDraw.append('circle').attr('cx', h.x).attr('cy', h.y).attr('r', 6).attr('class', 'drh' + (typeof h.k === 'string' ? ' h' + h.k : '')));
    // ---- long / short position: green = profit zone, red = loss zone ----
    // what happened after the entry price was touched; the entry candle itself is not judged, both hit in one candle = stop
    CH.posState = (d) => {
      const L = d.type === 'long', t0 = d.t1 - bar; if (cd[0].t > d.t1) return { txt: '這個時區的 K 線還沒載入到進場時間' };
      let ent = null;
      for (const k of cd) {
        if (k.t <= t0) continue;
        if (!ent) { if (k.l <= d.p1 && k.h >= d.p1) ent = k; continue; }
        const sl = L ? k.l <= d.sl : k.h >= d.sl, tp = L ? k.h >= d.tp : k.l <= d.tp;
        if (sl || tp) return { ent, end: k, win: !sl, txt: (sl ? '已先碰到止損' : '已先碰到止盈') + '（' + ft(k.t, tf) + '）' };
      }
      if (!ent) return { txt: '還沒到進場價' };
      return { ent, open: true, txt: '進場後目前 ' + pct(100 * (L ? px / d.p1 - 1 : 1 - px / d.p1), 2) };
    };
    const drawPos = (d, sel) => {
      const c = posCalc(d), xa = Math.min(tX(d.t1), tX(d.t2)), xb = Math.max(tX(d.t1), tX(d.t2)), w = Math.max(2, xb - xa), ye = pY(d.p1), yt = pY(d.tp), ys = pY(d.sl), st = CH.posState(d);
      const zone = (y1, y2, cl) => gDraw.append('rect').attr('x', xa).attr('width', w).attr('y', Math.min(y1, y2)).attr('height', Math.max(1, Math.abs(y1 - y2))).attr('class', 'pz ' + cl + (sel ? ' sel' : ''));
      zone(ye, yt, 'tp'); zone(ye, ys, 'sl');
      if (st.ent) { const x1 = Math.max(xa, tX(st.ent.t)), x2 = Math.min(xb, st.end ? tX(st.end.t + bar) : tX(lastT + bar)), yy = st.end ? (st.win ? yt : ys) : pY(px);
        if (x2 > x1) { const up_ = c.L ? yy < ye : yy > ye; gDraw.append('rect').attr('x', x1).attr('width', x2 - x1).attr('y', Math.max(mt, Math.min(ye, yy))).attr('height', Math.max(0, Math.abs(ye - yy))).attr('class', 'pz run ' + (up_ ? 'tp' : 'sl')); } }
      gDraw.append('line').attr('x1', xa).attr('x2', xa + w).attr('y1', ye).attr('y2', ye).attr('class', 'pe');
      // quiet one-line labels: small text on a faint chip, kept inside the box edges and the chart
      const tx = (y, below, t, cl, rk) => { const a = y + 15, b = y - 7; lab((sel ? 0 : 10) + rk, below ? [[xa, a], [xa, b]] : [[xa, b], [xa, a]], t, 'ptg ' + (cl || '')); };
      if (sel) {
        tx(yt, !c.L, pct(100 * (d.tp / d.p1 - 1), 2) + '　+' + u2(Math.max(0, c.win)), 'u', 0);
        tx(ys, c.L, pct(100 * (d.sl / d.p1 - 1), 2) + '　−' + u2(c.loss), 'd', 0);
        tx(ye, !c.L, (c.L ? '多' : '空') + ' ' + c.raw.toFixed(2) + ' R', '', 1);
        dots(d);
      } else tx(ye, !c.L, (c.L ? '多 ' : '空 ') + c.raw.toFixed(1) + ' R', '', 1);
      if (sel) { axLab(d.tp, 'var(--up)', 0); axLab(d.sl, 'var(--dn)', 0); }
      axLab(d.p1, 'var(--ink)', sel ? 0 : 1);
    };
    const drawShapes = (g) => {
      gDraw.selectAll('*').remove(); gVp.selectAll('*').remove(); gDrAx.selectAll('*').remove(); axT = []; labT = [];
      for (const d of DR.list) {
        const sel = d.id === DR.sel, cls = 'dr' + (sel ? ' sel' : ''), rk = sel ? 0 : 3, col = colOf(d);
        const L = (sel2) => { sel2.style('stroke', col); if (STYLED.includes(d.type)) sel2.style('stroke-width', [1, 1.6, 2.6, 4][(d.w || 2) - 1] + (sel ? 0.8 : 0)).style('stroke-dasharray', d.ds ? '7 5' : null); return sel2; };
        if (!sel && (d.type === 'h' || d.type === 'trend' || d.type === 'ray' || d.type === 'rect')) {   // plain lines and boxes: painted; only the selected one is a page element
          const x1 = tX(d.t1), y1 = pY(d.p1), x2 = tX(d.t2), y2 = pY(d.p2); g.save(); g.beginPath(); g.rect(0, 0, cw, pBot); g.clip(); g.strokeStyle = col; g.lineWidth = [1, 1.6, 2.6, 4][(d.w || 2) - 1]; g.lineCap = 'round'; if (d.ds) { g.setLineDash([7, 5]); g.lineCap = 'butt'; } g.beginPath();
          if (d.type === 'h') { g.moveTo(0, y1); g.lineTo(cw, y1); axLab(d.p1, col, 1); }
          else if (d.type === 'rect') { g.rect(Math.min(x1, x2), Math.min(y1, y2), Math.max(1, Math.abs(x2 - x1)), Math.max(1, Math.abs(y2 - y1))); g.globalAlpha = 0.12; g.fillStyle = col; g.fill(); g.globalAlpha = 1; axLab(d.p1, col, rk); axLab(d.p2, col, rk); }
          else if (d.type === 'trend') { g.moveTo(x1, y1); g.lineTo(x2, y2); axLab(d.p1, col, rk); axLab(d.p2, col, rk); }
          else { const k = x2 !== x1 ? (y2 - y1) / (x2 - x1) : 0, xe = x2 >= x1 ? cw + 5 : -5; g.moveTo(x1, y1); g.lineTo(xe, x2 !== x1 ? y1 + k * (xe - x1) : y2); if (xe > cw) axLab(zy.invert(y1 + k * (cw - x1)), col, 2); }
          g.stroke(); g.restore(); continue;
        }
        if (d.type === 'vp') {
          const v = vpCalc(d); const xa = tX(Math.min(d.t1, d.t2)), xb = tX(Math.max(d.t1, d.t2)) + 1;
          if (!v) continue;
          const wmax = Math.max(24, (xb - xa) * 0.7), mx = d3.max(v.tot) || 1;
          L(gVp.append('rect').attr('x', xa).attr('y', pY(v.hi)).attr('width', Math.max(1, xb - xa)).attr('height', Math.max(1, pY(v.lo) - pY(v.hi))).attr('class', 'vpbox' + (sel ? ' sel' : '')));
          for (let i = 0; i < v.tot.length; i++) {
            const y1 = pY(v.lo + (i + 1) * v.step), hgt = Math.max(1, pY(v.lo + i * v.step) - y1 - 1), inVA = i >= v.vaL && i <= v.vaH;
            const wu = wmax * v.up[i] / mx, wd = wmax * v.dn[i] / mx;
            gVp.append('rect').attr('x', xa).attr('y', y1).attr('width', wu).attr('height', hgt).attr('class', 'vpu' + (inVA ? '' : ' out'));
            gVp.append('rect').attr('x', xa + wu).attr('y', y1).attr('width', wd).attr('height', hgt).attr('class', 'vpd' + (inVA ? '' : ' out'));
          }
          const pp = v.lo + (v.poc + 0.5) * v.step, vah = v.lo + (v.vaH + 1) * v.step, val = v.lo + v.vaL * v.step;
          // POC (most traded price), VAH / VAL (edges of the 70% value area), each labelled on the chart and on the price axis
          for (const [pv, nm, cl] of [[vah, 'VAH', 'vpva'], [val, 'VAL', 'vpva'], [pp, 'POC', 'vppoc']]) {
            L(gDraw.append('line').attr('x1', xa).attr('x2', xb).attr('y1', pY(pv)).attr('y2', pY(pv)).attr('class', cl));
            const xr = Math.min(xb, cw) - 4, xl = Math.max(xa, 0) + 4, y = pY(pv); if (xb > 40 && xa < cw - 20) lab((sel ? 0 : 10) + (nm === 'POC' ? 1 : 3), [[xr, y - 4, 1], [xr, y + 12, 1], [xl, y - 4], [xl, y + 12]], nm + ' ' + fp(+pv.toPrecision(6)), 'vplab', col);
          }
          axLab(pp, col, sel ? 0 : 2); axLab(vah, col, sel ? 0 : 4); axLab(val, col, sel ? 0 : 4);
          if (sel) [['t1', 'p1'], ['t2', 'p1']].forEach(([t, p]) => gDraw.append('circle').attr('cx', tX(d[t])).attr('cy', pY(d[p])).attr('r', 6).attr('class', 'drh'));
          continue;
        }
        if (isPos(d)) { drawPos(d, sel); continue; }
        if (d.type === 'fib') {
          const xa = Math.min(tX(d.t1), tX(d.t2)), xb = Math.max(tX(d.t1), tX(d.t2), xa + 60);
          L(gDraw.append('line').attr('x1', tX(d.t1)).attr('y1', pY(d.p1)).attr('x2', tX(d.t2)).attr('y2', pY(d.p2)).attr('class', 'fibd'));
          for (const f of [0, 0.236, 0.382, 0.5, 0.618, 0.705, 0.786, 1]) {
            const pv = d.p2 + (d.p1 - d.p2) * f, key = f === 0.5 || f === 0.618 || f === 0.705;
            L(gDraw.append('line').attr('x1', xa).attr('x2', xb).attr('y1', pY(pv)).attr('y2', pY(pv)).attr('class', 'fibl' + (key ? ' k' : '')));
            const xl = Math.max(xa, 0) + (sel ? 12 : 4), xr = Math.min(xb, cw) - 4, y = pY(pv); if (xb > 40 && xa < cw - 20) lab((sel ? 0 : 10) + (key ? 2 : f === 0 || f === 1 ? 2.5 : 4), [[xl, y - 3], [xr, y - 3, 1]], f + '　' + fp(+pv.toPrecision(6)), 'vplab', col);
          }
          if (sel) { axLab(d.p1, col, rk); axLab(d.p2, col, rk); dots(d); }
          continue;
        }
        if (d.type === 'ray') {
          const x1 = tX(d.t1), y1 = pY(d.p1), x2 = tX(d.t2), y2 = pY(d.p2), k = x2 !== x1 ? (y2 - y1) / (x2 - x1) : 0, xe = x2 >= x1 ? cw + 5 : -5, ye = x2 !== x1 ? y1 + k * (xe - x1) : y2;
          L(gDraw.append('line').attr('x1', x1).attr('y1', y1).attr('x2', xe).attr('y2', ye).attr('class', cls));
          if (xe > cw) axLab(zy.invert(y1 + k * (cw - x1)), col, sel ? 0 : 2);
          if (sel) dots(d);
          continue;
        }
        if (d.type === 'h') {
          const y = pY(d.p1);
          L(gDraw.append('line').attr('x1', 0).attr('x2', cw).attr('y1', y).attr('y2', y).attr('class', cls));
          axLab(d.p1, col, sel ? 0 : 1);
          if (sel) gDraw.append('circle').attr('cx', cw / 2).attr('cy', y).attr('r', 6).attr('class', 'drh');
        } else if (d.type === 'trend') {
          L(gDraw.append('line').attr('x1', tX(d.t1)).attr('y1', pY(d.p1)).attr('x2', tX(d.t2)).attr('y2', pY(d.p2)).attr('class', cls));
          axLab(d.p1, col, rk); axLab(d.p2, col, rk);
          if (sel) [[d.t1, d.p1], [d.t2, d.p2]].forEach(([t, p]) => { const pct2 = pct(100 * (p / px - 1), 2); lab(0, [[tX(t) + 8, pY(p) - 8], [tX(t) + 8, pY(p) + 18]], fp(+p.toPrecision(6)) + '（' + pct2 + '）', 'drpt', col); });
          if (sel) [[d.t1, d.p1], [d.t2, d.p2]].forEach(([t, p]) => gDraw.append('circle').attr('cx', tX(t)).attr('cy', pY(p)).attr('r', 6).attr('class', 'drh'));
        } else {
          const x1 = Math.min(tX(d.t1), tX(d.t2)), x2 = Math.max(tX(d.t1), tX(d.t2)), y1 = Math.min(pY(d.p1), pY(d.p2)), y2 = Math.max(pY(d.p1), pY(d.p2));
          L(gDraw.append('rect').attr('x', x1).attr('y', y1).attr('width', Math.max(1, x2 - x1)).attr('height', Math.max(1, y2 - y1)).attr('class', 'drr ' + cls)).style('fill', col).style('fill-opacity', 0.12);
          axLab(d.p1, col, rk); axLab(d.p2, col, rk);
          if (sel) { const top = Math.max(d.p1, d.p2), bot = Math.min(d.p1, d.p2); lab(0, [[Math.max(x1, 0) + 8, y1 - 9], [Math.max(x1, 0) + 8, y2 + 17]], '高 ' + fp(+top.toPrecision(6)) + '　低 ' + fp(+bot.toPrecision(6)) + '　差 ' + pct(100 * (top / bot - 1), 2), 'drpt', col); }
          if (sel) [[d.t1, d.p1], [d.t2, d.p2], [d.t1, d.p2], [d.t2, d.p1]].forEach(([t, p]) => gDraw.append('circle').attr('cx', tX(t)).attr('cy', pY(p)).attr('r', 6).attr('class', 'drh'));
        }
      }
      const xe = lineEnd(), rkOf = (q) => (q.day ? (q.c === LVW ? 1.4 : q.n === 'HOD' ? 1.2 : 1.1) : q.dash ? 1.3 : 1.8);
      // names in a tidy column in price order; if they do not fit near their lines, the least important one goes first
      let col = null; if (xe + 60 <= cw) { col = lvShow().filter((q) => !q.end && pY(q.p) >= mt && pY(q.p) <= pBot).map((q) => ({ q, y0: pY(q.p), rank: rkOf(q) })).sort((a, b) => a.y0 - b.y0); while (col.length && (!spread(col, mt + 6, pBot - 4, 13) || col.some((g) => Math.abs(g.ny - g.y0) > 24))) col.splice(col.indexOf(d3.greatest(col, (g) => g.rank)), 1); }
      for (const q of lvShow()) {
        if (q.end) continue; const y = pY(q.p), x0 = Math.max(0, tX(q.t)); if (y < mt || y > pBot || xe < 20) continue; const sp = [];
        if (col) { const e = col.find((g) => g.q === q); if (e) for (const o of [0, -6, 6, -12, 12]) sp.push([xe + 7, e.ny + 3.5 + o]); }
        else for (let x = cw - 3; x > x0 + 24 && sp.length < 40; x -= 14) sp.push([x, y - 3, 1], [x, y + 11, 1]);
        if (sp.length) lab(rkOf(q), sp, q.n, 'lvt', `var(${q.c})`, true); if (q.day) axLab(q.p, `var(${q.c})`, 3);
      }
      // levels outside the picture: the nearest one above and below, written at the edge with an arrow
      const far = S.tags ? lvShow().filter((q) => q.day) : [], up = d3.least(far.filter((q) => pY(q.p) < mt), (q) => q.p), dn = d3.greatest(far.filter((q) => pY(q.p) > pBot), (q) => q.p);
      for (const [q, y, a] of [[up, mt + 8, '↑ '], [dn, pBot - 5, '↓ ']]) if (q) { const sp = []; for (let x = cw - 4; x > 100 && sp.length < 14; x -= 24) sp.push([x, y, 1]); lab(1.9, sp, a + q.n + ' ' + fp(+q.p.toPrecision(6)), 'lvt', `var(${q.c})`, true); }
      if (S.hl && vis.length > 3) {   // highest and lowest price on screen, like trading terminals show
        const mid = (d) => tX(d.t + bar / 2), a = d3.greatest(vis, (d) => d.h), b = d3.least(vis, (d) => d.l);
        for (const [d, v, below] of [[a, a.h, 0], [b, b.l, 1]]) { const x = mid(d), y = pY(v) + (below ? 11 : -3); if (x > 0 && x < cw) lab(1.5, x > cw / 2 ? [[x - 5, y, 1], [x + 5, y]] : [[x + 5, y], [x - 5, y, 1]], fp(v), 'hltx', x > cw / 2 ? 'var(--mute)' : 'var(--mute)'); }
      }
      layoutLab();
      if (DR.pend) gDraw.append('circle').attr('cx', tX(DR.pend.t1)).attr('cy', pY(DR.pend.p1)).attr('r', 4).attr('class', 'drh');
    };
    const segD = (x, y, x1, y1, x2, y2) => { const dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy || 1; const u = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / L)); return Math.hypot(x - x1 - u * dx, y - y1 - u * dy); };
    const hitShape = (d, x, y, tol) => {
      if (d.type === 'vp') { const v = VPC.get(d) || vpCalc(d); if (!v) return false; const xa = tX(Math.min(d.t1, d.t2)), xb = tX(Math.max(d.t1, d.t2));
        return x >= xa - tol && x <= xb + tol && y >= pY(v.hi) - tol && y <= pY(v.lo) + tol; }
      if (d.type === 'h') return Math.abs(y - pY(d.p1)) <= tol;
      if (isPos(d)) { const xa = Math.min(tX(d.t1), tX(d.t2)), xb = Math.max(tX(d.t1), tX(d.t2)), a = Math.min(pY(d.tp), pY(d.sl)), b = Math.max(pY(d.tp), pY(d.sl)); return x >= xa - tol && x <= xb + tol && y >= a - 4 && y <= b + 4; }
      if (d.type === 'ray') { const x1 = tX(d.t1), x2 = tX(d.t2), k = x2 !== x1 ? (pY(d.p2) - pY(d.p1)) / (x2 - x1) : 0, xe = x2 >= x1 ? cw : 0; return segD(x, y, x1, pY(d.p1), xe, pY(d.p1) + k * (xe - x1)) <= tol; }
      if (d.type === 'trend') return segD(x, y, tX(d.t1), pY(d.p1), tX(d.t2), pY(d.p2)) <= tol;
      const x1 = Math.min(tX(d.t1), tX(d.t2)), x2 = Math.max(tX(d.t1), tX(d.t2)), y1 = Math.min(pY(d.p1), pY(d.p2)), y2 = Math.max(pY(d.p1), pY(d.p2));
      return x >= x1 - tol && x <= x2 + tol && y >= y1 - tol && y <= y2 + tol;
    };
    const hitAny = (x, y, tol) => { for (let i = DR.list.length - 1; i >= 0; i--) if (hitShape(DR.list[i], x, y, tol)) return DR.list[i]; return null; };
    // the nearest dot of the selected shape under (x,y)
    const hitHandle = (d, x, y, tol) => { if (!d) return null; const h = d3.least(handles(d), (q) => Math.hypot(x - q.x, y - q.y)); return h && Math.hypot(x - h.x, y - h.y) <= tol ? h.k : null; };
    const setHandle = (d, k, t, p) => {
      if (!isPos(d)) { d[k[0]] = t; d[k[1]] = p; return; }
      const L = d.type === 'long', g = Math.max(d.p1 * 1e-5, (VW.hi - VW.lo) * 0.004), mn = Math.min, mxx = Math.max;
      if (k === 'tp') d.tp = L ? mxx(p, d.p1 + g) : mn(p, d.p1 - g);
      else if (k === 'sl') d.sl = L ? mn(p, d.p1 - g) : mxx(p, d.p1 + g);
      else if (k === 'w') d.t2 = mxx(t, d.t1 + bar);
      else { const lo = mn(d.tp, d.sl) + g, hi = mxx(d.tp, d.sl) - g; d.p1 = mxx(lo, mn(hi, p)); d.t1 = mn(t, d.t2 - bar); }
    };
    // magnet: jump to the nearest open/high/low/close of the candle under the finger, or to the last price
    const snap = (t, p, touch) => {
      if (!S.mag) return p; const k = vis.find((q) => t >= q.t && t < barEnd(q.t, tf)); const c = k ? [k.h, k.l, k.o, k.c] : []; c.push(px);
      const best = d3.least(c, (v) => Math.abs(pY(v) - pY(p))); return Math.abs(pY(best) - pY(p)) <= (touch ? 12 : 8) ? best : p;
    };
    const DRG = { h: null, d: null, t0: 0, p0: 0, orig: null };
    // legend (top-left of chart)
    const V = (txt, cls) => el('b', cls || null, txt);
    const legend = (k, p) => {
      const ch = k.c / k.o - 1, cl = ch >= 0 ? 'u' : 'd';
      const l1 = el('div', 'l1');
      if (compact) l1.append(el('span', 'sym', `${ft(k.t, tf)}·${TFN[tf]}${k.live ? '未收' : ''}`), ' 收', V(fp(k.c), cl), V(pct(100 * ch, 2), cl));
      else l1.append(el('span', 'sym', `${coin} · ${TFN[tf]}${k.live ? '（未收）' : ''}`), el('span', 'dt', ' ' + fdt(k.t, tf)), ' 開', V(fp(k.o), cl), ' 高', V(fp(k.h), cl), ' 低', V(fp(k.l), cl), ' 收', V(fp(k.c), cl), ' ', V(pct(100 * ch, 2), cl));
      const l2 = el('div', 'l2'); let l3 = null;
      if (S.ema) { l3 = el('div', 'l3'); for (const [q, c] of EMA) { const v = emaOf(q).get(k.t); if (v == null) continue; const e = el('span', 'ema', '均線' + q + ' ' + fp(+v.toPrecision(6))); e.style.color = c; l3.append(e); } }
      if (p != null) {
        const b = bins.reduce((a, c) => (Math.abs(Math.log(c.p / p)) < Math.abs(Math.log(a.p / p)) ? c : a), bins[0] || { p, L: 0, S: 0 });
        const below = p < px;
        const cum = below ? d3.sum(bins, (q) => (q.p >= p && q.p < px ? q.L : 0)) : d3.sum(bins, (q) => (q.p <= p && q.p > px ? q.S : 0));
        l2.append(`價位 ${fp(+p.toPrecision(6))}（${pct(100 * (p / px - 1), 2)}）${below ? '多單' : '空單'}強平：這格 `, V(money(below ? b.L : b.S)), '・到現價累積 ', V(money(cum)));
      } else if (compact) l2.append('高 ', V(fp(k.h), cl), '　低 ', V(fp(k.l), cl), `　成交 ${money(k.v)}`);
      else l2.append(`成交 ${money(k.v)}` + (W > 900 ? '　滾輪縮放、拖曳移動、拖右邊價格軸拉伸' : ''));
      ov.replaceChildren(l1, l2, ...(l3 && l3.childNodes.length ? [l3] : []));
    };
    const near = (t) => { const i = Math.max(0, Math.min(cd.length - 1, ixAt(cd, t - bar / 2))), a = cd[i], b = cd[i - 1]; return b && Math.abs(b.t + bar / 2 - t) < Math.abs(a.t + bar / 2 - t) ? b : a; };
    CH.redraw = () => { hard = true; sched(); };
    const cross = (e) => {
      const [mx, my] = Array.isArray(e) ? e : d3.pointer(e, svg.node());
      if (my < mt || my > H - mb || mx > cw + ax) return;
      const k = near(+zx.invert(Math.min(mx, cw)));
      const xx = zx(k.t + bar / 2);
      gX.style('display', null);
      vl.attr('x1', xx).attr('x2', xx);
      tlg.attr('transform', `translate(${Math.max(56, Math.min(cw - 56, xx))},0)`); tlt.text(fdt(k.t, tf));
      const inPrice = my <= pBot;
      hl.style('display', inPrice ? null : 'none'); pl.style('display', inPrice ? null : 'none');
      let p = null;
      if (inPrice) { hl.attr('y1', my).attr('y2', my); pl.attr('transform', `translate(0,${my - 9})`); p = zy.invert(my); plt.text(fp(+p.toPrecision(5))); }
      legend(k, p);
      if (lsH) lsText(lsAt(k.t + bar - 1));
    };
    const hideX = () => { gX.style('display', 'none'); legend(cd[cd.length - 1], null); };
    // pointer handling: drag the chart (time + price), drag the price axis to stretch it,
    // drag the time axis to zoom, pinch with two fingers, wheel to zoom, long-press for the crosshair
    const node = svg.node(), P = new Map();
    const TR = [];   // last finger positions, used for the glide after letting go
    let mode = null, lp = null, moved = 0, sx = 0, sy = 0, lx = 0, ly = 0, pinch = null, lastTap = 0;
    let box0 = null;   // chart position, measured once per touch
    const loc = (e) => { const r = box0 || node.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
    const region = (x, y) => (mw && x > cw + ax && y <= pBot + 34 ? 'strip' : y > H - mb ? 'xaxis' : x > cw && x <= cw + ax && y <= pBot ? 'yaxis' : 'plot');
    const freeze = () => { if (VW.auto) { VW.auto = false; autoBtn(); } };
    const panXY = (dx, dy) => {
      const sp = VW.b - VW.a; VW.a -= dx * sp / cw; VW.b -= dx * sp / cw;
      if (dy) { freeze(); const r = (VW.hi - VW.lo) / (pBot - mt); VW.lo += dy * r; VW.hi += dy * r; }
      sched();
    };
    const stretchY = (dy) => { freeze(); const m = (VW.lo + VW.hi) / 2, k = Math.exp(dy * 0.006); VW.lo = m - (m - VW.lo) * k; VW.hi = m + (VW.hi - m) * k; sched(); };
    const tAt = (x) => VW.a + Math.max(0, Math.min(cw, x)) / cw * (VW.b - VW.a);
    node.addEventListener('pointerdown', (e) => {
      box0 = null; const [x, y] = loc(e); fling = zq = null; TR.length = 0; if (e.pointerType !== 'mouse') box0 = node.getBoundingClientRect();
      P.set(e.pointerId, [x, y]);
      try { node.setPointerCapture(e.pointerId); } catch (_) {}
      clearTimeout(lp);
      if (P.size === 2) { const [p1, p2] = [...P.values()]; const mx = (p1[0] + p2[0]) / 2; pinch = { d: Math.max(24, Math.hypot(p1[0] - p2[0], p1[1] - p2[1])), t: tAt(mx), sp: VW.b - VW.a, my: (p1[1] + p2[1]) / 2 }; mode = 'pinch'; hideX(); return; }
      mode = region(x, y); moved = 0; sx = lx = x; sy = ly = y;
      const tol = e.pointerType === 'mouse' ? 7 : 16;
      if (mode === 'strip') { hideX(); stripG.style('display', null).attr('x1', cw + ax).attr('x2', cw + ax); return; }
      if (mode === 'plot' && x <= cw && y <= pBot) {
        const t = +zx.invert(x), pr = DR.tool ? snap(t, zy.invert(y), e.pointerType !== 'mouse') : zy.invert(y);
        if (DR.tool) {
          hideX();
          if (DR.tool === 'long' || DR.tool === 'short') {
            const L = DR.tool === 'long', pp = (VW.hi - VW.lo) / (pBot - mt), ks = vis.slice(-15), tr = d3.mean(ks, (k, i) => (i ? Math.max(k.h, ks[i - 1].c) - Math.min(k.l, ks[i - 1].c) : k.h - k.l)) || pr * 0.005;
            const r = Math.min(Math.max(1.5 * tr, 30 * pp), 0.25 * (VW.hi - VW.lo)), wd = Math.max(bar * 8, (VW.b - VW.a) * (phone ? 0.34 : 0.22));
            const d = { id: newId(), type: DR.tool, t1: t, t2: t + wd, p1: pr, sl: L ? pr - r : pr + r, tp: L ? pr + 2 * r : Math.max(pr - 2 * r, pr * 0.02), c: TCOL[DR.tool] };
            DR.list.push(d); DR.sel = d.id; DR.tool = null; drSave(); drUI(); draw(); mode = 'drawn'; return;
          }
          if (DR.tool === 'h') { const d = { id: newId(), type: 'h', p1: pr, c: TCOL.h, ...TSTY.h }; DR.list.push(d); DR.sel = d.id; DR.tool = null; drSave(); drUI(); draw(); mode = 'drawn'; return; }
          if (DR.pend) { Object.assign(DR.pend, { t2: t, p2: pr }); DR.sel = DR.pend.id; DR.pend = null; DR.tool = null; drSave(); drUI(); draw(); mode = 'drawn'; return; }
          const d = { id: newId(), type: DR.tool, t1: t, p1: pr, t2: t, p2: pr, c: TCOL[DR.tool], ...(TSTY[DR.tool] || {}) }; DR.list.push(d); DRG.d = d; mode = 'draw'; return;
        }
        const cur = DR.list.find((d) => d.id === DR.sel);
        const hh = hitHandle(cur, x, y, tol);
        if (hh) { DRG.d = cur; DRG.h = hh; mode = 'handle'; hideX(); return; }
        if (cur && hitShape(cur, x, y, tol)) { DRG.d = cur; DRG.t0 = t; DRG.p0 = pr; DRG.orig = { ...cur }; mode = 'move'; hideX(); return; }
      }
      if (mode === 'plot') {
        if (e.pointerType === 'mouse') mode = 'pan';
        else lp = setTimeout(() => { if (moved < 8) { mode = 'cross'; cross([lx, ly]); if (navigator.vibrate) navigator.vibrate(8); } }, 380);
      }
    });
    node.addEventListener('pointermove', (e) => {
      const [x, y] = loc(e);
      if (!P.has(e.pointerId)) { if (e.pointerType === 'mouse') cross([x, y]); return; }
      P.set(e.pointerId, [x, y]);
      if (mode === 'pinch' && P.size === 2) {
        // the time under the fingers when they landed stays under them; any direction of pinching counts
        const [p1, p2] = [...P.values()], d = Math.max(24, Math.hypot(p1[0] - p2[0], p1[1] - p2[1])), mx = Math.max(0, Math.min(cw, (p1[0] + p2[0]) / 2)), my = (p1[1] + p2[1]) / 2;
        const sp = okSpan(pinch.sp * pinch.d / d); VW.a = pinch.t - mx / cw * sp; VW.b = VW.a + sp;
        if (!VW.auto) { const r = (VW.hi - VW.lo) / (pBot - mt); VW.lo += (my - pinch.my) * r; VW.hi += (my - pinch.my) * r; }
        pinch.my = my; hard = true; sched(); return;
      }
      const dx = x - lx, dy = y - ly; lx = x; ly = y; moved = Math.max(moved, Math.hypot(x - sx, y - sy));
      if (mode === 'draw' || mode === 'handle' || mode === 'move') {
        const t = +zx.invert(Math.max(0, Math.min(cw, x))), pr0 = zy.invert(Math.max(mt, Math.min(pBot, y))), pr = mode === 'move' ? pr0 : snap(t, pr0, e.pointerType !== 'mouse'), d = DRG.d;
        if (mode === 'draw') { d.t2 = t; d.p2 = pr; }
        else if (mode === 'handle') { setHandle(d, DRG.h, t, pr); renderPos(); }
        else { const o = DRG.orig, dt = t - DRG.t0, dp = pr - DRG.p0; d.p1 = o.p1 + dp; if (d.type !== 'h') { d.t1 = o.t1 + dt; d.t2 = o.t2 + dt; if (isPos(d)) { d.tp = o.tp + dp; d.sl = o.sl + dp; renderPos(); } else d.p2 = o.p2 + dp; } }
        sched(); return;
      }
      if (mode === 'strip') { const q = Math.max(W * 0.64, Math.min(W - 6, cw + ax + x - sx)); stripG.attr('x1', q).attr('x2', q); return; }
      if ((mode === 'plot' || mode === 'after') && moved >= 8) { clearTimeout(lp); mode = 'pan'; hideX(); }
      if (mode === 'pan') {
        // price follows the finger once the drag is clearly vertical, or once auto-fit is already off
        const vert = !VW.auto || Math.abs(y - sy) > 34 && Math.abs(y - sy) > 1.2 * Math.abs(x - sx);
        TR.push([e.timeStamp, x]); while (TR.length > 2 && e.timeStamp - TR[0][0] > 90) TR.shift();
        panXY(dx, vert ? dy : 0);
      } else if (mode === 'cross') cross([x, y]);
      else if (mode === 'yaxis') stretchY(dy);
      else if (mode === 'xaxis') { zoomBy(VW.b - (VW.b - VW.a) * 0.1, Math.exp(-dx * 0.006)); hard = true; sched(); }
      if (mode === 'pan' && e.pointerType === 'mouse') crossAt = [x, y];
    });
    const up = (e) => {
      if (!P.has(e.pointerId)) return;
      P.delete(e.pointerId); clearTimeout(lp); if (!P.size) box0 = null;
      if (mode === 'pinch') { if (!P.size) mode = null; else { const [q] = [...P.values()]; mode = 'after'; lx = q[0]; ly = q[1]; sx = lx; sy = ly; moved = 0; } return; }   // the finger left behind only pans once it really moves
      if (mode === 'pan' && e.type === 'pointerup' && moved >= 8 && TR.length > 1 && e.timeStamp - TR[TR.length - 1][0] < 60 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const q = TR[0], z = TR[TR.length - 1], v = (z[1] - q[1]) / Math.max(8, z[0] - q[0]);
        if (Math.abs(v) > 0.12) { fling = { v: Math.max(-4, Math.min(4, v)), t: performance.now() }; if (gX.style('display') !== 'none') hideX(); sched(); }
      }
      if (mode === 'draw') {
        const d = DRG.d;
        if (moved < 8) { DR.pend = d; }   // tap-tap mode: wait for the second point
        else { DR.sel = d.id; DR.tool = null; drSave(); }
        drUI(); draw(); mode = null; return;
      }
      if (mode === 'handle' || mode === 'move') { if (moved >= 3) drSave(); else if (mode === 'move') { /* tap on the selected shape keeps it selected */ } drUI(); draw(); mode = null; return; }
      if (mode === 'strip') {   // drag = new width (dragged shut = off), tap = what is this
        mode = null; stripG.style('display', 'none'); if (e.type !== 'pointerup') return;
        if (moved >= 8) { const w = mw - (lx - sx); S.strip = w < 14 ? 0 : Math.max(0.04, Math.min(0.36, w / W)); saveLay(); layUI(); drawChart(); }
        else { $('lay-btn').click(); if (!$('lay').hidden) $('strip-seg').previousElementSibling.scrollIntoView({ block: 'start' }); }
        return;
      }
      if (mode === 'drawn') { mode = null; return; }
      if (moved < 8 && e.type === 'pointerup' && (mode === 'plot' || mode === 'pan') && lx <= cw) {
        const hit = hitAny(lx, ly, e.pointerType === 'mouse' ? 7 : 14);
        if (hit || DR.sel) { DR.sel = hit ? hit.id : null; drUI(); draw(); if (hit) { lastTap = 0; mode = null; return; } }
      }
      if (moved < 8 && e.type === 'pointerup') {
        const now = Date.now();
        if (mode === 'yaxis') { if (now - lastTap < 350) { VW.auto = true; autoBtn(); draw(); } }
        else if (mode === 'plot' || mode === 'pan') { if (now - lastTap < 300 && e.pointerType !== 'mouse') { $('z-reset').click(); } else cross([lx, ly]); }
        lastTap = now;
      }
      mode = null;
    };
    node.addEventListener('pointerup', up); node.addEventListener('pointercancel', up);
    // in the page, #kc has touch-action:pan-y: a vertical swipe scrolls the page, a sideways drag moves the chart.
    // Gestures that need both directions (crosshair after long-press, price/time axis, drawing, editing, two fingers) keep the page still.
    node.addEventListener('touchmove', (e) => { if (['cross', 'yaxis', 'xaxis', 'strip', 'draw', 'handle', 'move', 'pinch', 'after'].includes(mode) || e.touches.length > 1 || document.body.classList.contains('chartfull')) e.preventDefault(); }, { passive: false });
    node.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !P.size) hideX(); });
    node.addEventListener('dblclick', (e) => { if (DR.tool || DR.sel) return; const [x, y] = loc(e); if (region(x, y) === 'yaxis') { VW.auto = true; autoBtn(); draw(); } else $('z-reset').click(); });
    node.addEventListener('wheel', (e) => {
      e.preventDefault(); const [x, y] = loc(e), un = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 300 : 1, wy = Math.max(-150, Math.min(150, e.deltaY * un)), wx = e.deltaX * un;
      if (e.ctrlKey) { zoomBy(tAt(x), Math.exp(wy * 0.01)); hard = true; sched(); return; }   // pinching on a trackpad
      if (region(x, y) === 'yaxis') { stretchY(wy * 0.4); return; }
      if (e.shiftKey || Math.abs(wx) > Math.abs(wy)) { panXY(-(wx || wy), 0); return; }
      CH.zoom(tAt(x), Math.exp(wy * 0.0016));
    }, { passive: false });
    // Safari has its own pinch events: stop the page from zooming, and use them for the trackpad on a Mac
    let gs = 1; node.addEventListener('gesturestart', (e) => { e.preventDefault(); gs = 1; });
    node.addEventListener('gesturechange', (e) => { e.preventDefault(); if (P.size || !e.scale) return; zoomBy(tAt(loc(e)[0]), gs / e.scale); gs = e.scale; hard = true; sched(); });
    // live updates (used by the always-on web version): merge the newest candle and price without rebuilding the chart
    CH.live = (k, p) => {
      if (p > 0) px = p;
      if (k) {
        const L = cd[cd.length - 1];
        if (k.t === L.t) Object.assign(L, k);
        else if (k.t > L.t) { L.live = false; const atEnd = $('golast').hidden; const st = k.t - L.t; cd.push(k); lastT = k.t; CH.last = VW.end = lastT; if (atEnd) { VW.a += st; VW.b += st; } }
      }
      if (P.size) return;
      sched(); if (k && !$('pospanel').hidden) renderPos();
      if (gX.style('display') === 'none') legend(cd[cd.length - 1], null);
    };
    // older candles arrived while scrolling back
    CH.prepend = (rows) => { const add = rows.filter((r) => r.t < cd[0].t); if (!add.length) return; cd.unshift(...add); if (!P.size || mode === 'pan' || mode === 'pinch') sched(); };
    CH.busy = () => P.size > 0; CH.tail = (k) => cd.slice(-k).map((d) => ({ ...d }));
    draw();
    legend(cd[cd.length - 1], null); renderPos();
  };
  // redraw whenever the chart box really changes size: rotating, full screen, browser bars sliding away
  let rz = 0; const refit = () => { rz = 0; const k = $('kc'), w = k.clientWidth, h = k.clientHeight; if (!w || !h || Math.abs(w - lastW) <= 1 && Math.abs(h - lastH) <= 1) return; if (CH.busy && CH.busy()) { rz = setTimeout(refit, 150); return; } drawChart(); };
  if (window.ResizeObserver) new ResizeObserver(() => { if (!rz) rz = requestAnimationFrame(refit); }).observe($('kc')); else window.addEventListener('resize', refit);

  // ---------- what to do with a signal (based on backtest results, addenda 13/51/66/67/111/113) ----------
  const advise = (reasons, ran) => {
    const R = String(reasons || '');
    const has = (re) => re.test(R);
    const out = [];
    let lv = 'watch';
    if (R.includes('★')) {
      lv = 'try';
      out.push('★ 1h 空單回補（還沒通過完整驗證，只供觀察）：回測做法是下一根 1h 開盤做多、抱 12 小時到時平倉。2024–26 年平均每筆 +1.7%～+2.7%（扣費後），但 2022 年是虧的、賺錢靠少數大行情，目前只在模擬，不是進場建議。');
    }
    if (ran > 0.2) {
      if (lv !== 'try') lv = 'no';
      out.push('24 小時已漲 ' + Math.round(ran * 100) + '%，不要追：2021～2026 年的熱門幣漲超過 20% 後，再過 24 小時只有 36% 續漲，一半的情況跌超過 4.4%。也不要因此放空，偶爾會再暴漲。');
    } else if (has(/異常漲/)) {
      if (lv !== 'try') lv = 'no';
      out.push('急漲後不要追多：回測追漲、賭回落都沒有優勢。真的想做，等回踩到前面突破位或結構低點守住再進，止損放在那個低點外。');
    }
    if (has(/異常跌/)) {
      if (lv !== 'try') lv = 'no';
      out.push('急跌後不要追空：回測強平潮、急跌後順勢空平均是虧的。也先別急著接，等不再破低、收回關鍵位再考慮做多。');
    }
    if (has(/多單平倉/) && !has(/異常跌/)) out.push('價格跌＋OI 大降＝多單被迫平倉：回測順勢空是虧的，不追空。');
    if (has(/空單回補/) && !R.includes('★')) out.push('非 1h 的空單回補沒回測過，只當參考；以 1h 出現★為準。');
    if (has(/新多進場|新空進場/)) out.push('OI 大增＝有人加槓桿進場：回測沒有方向優勢。要注意反向插針會掃到這批新倉的強平價。');
    if (has(/爆量/) && !has(/異常/)) out.push('爆量只代表大資金進出，回測方向沒優勢：看爆量那根 K 收在高位還是低位，再配合結構判斷。');
    if (has(/力極強/) && out.length < 2) out.push('主動買／賣單極端：回測兩個方向都沒優勢，只當情緒參考。');
    const m = R.match(/(上方|下方) ([\d.]+)% 有(多|空)單強平堆 ([\d.]+M)/);
    if (m) out.push(`${m[1]} ${m[2]}% 有${m[3]}單強平堆（${m[4]}）：價格可能去掃這裡。止損不要放在堆裡面，放到堆的外側；回測「磁吸」沒有優勢，不要拿它當進場理由。`);
    if (!out.length) out.push('沒有特別狀況，照你原本的計畫。');
    const name = { try: '只供觀察（模擬中）', no: '別追', watch: '觀察就好' }[lv];
    return { lv, name, lines: out };
  };
  const advBox = (reasons, max = 99, ran = 0) => {
    const A = advise(reasons, ran);
    const box = el('div', 'adv');
    A.lines.slice(0, max).forEach((t, i) => {
      const p = el('p');
      if (i === 0) { const b = el('b', 'lv ' + A.lv, A.name); p.append(b); }
      p.append(t);
      box.appendChild(p);
    });
    if (A.lines.length > max) box.appendChild(el('small', null, '完整說明：點「看圖」。'));
    return box;
  };

  // ---------- watch tab ----------
  const tagList = (reasons, max = 99) => {
    const box = el('div', 'tags');
    const rank = (x) => (x.includes('★') ? 9 : TFS.indexOf(x.split(' ')[0]));
    const all = String(reasons || '').split('；').filter(Boolean).sort((x, y) => rank(y) - rank(x));
    const put = (list) => list.forEach((s) => box.appendChild(el('span', 'tag' + (s.includes('★') ? ' s' : s.includes('強平堆') ? ' liq' : ''), s.trim())));
    put(all.slice(0, max));
    if (all.length > max) {
      const m = el('button', 'more', '還有 ' + (all.length - max) + ' 項'); m.type = 'button';
      m.addEventListener('click', () => { m.remove(); put(all.slice(max)); });
      box.appendChild(m);
    }
    return box;
  };
  const FILT = { all: () => true, fav: (r) => S.fav.has(r.symbol), star: (r) => r.reasons.includes('★'), abn: (r) => r.reasons.includes('異常'),
    vol: (r) => r.reasons.includes('爆量'), oi: (r) => /回補|平倉|進場/.test(r.reasons), near: (r) => r.reasons.includes('強平堆') };
  // market mood: how many of all coins are up over 24h (live.js refreshes this with every ticker update)
  const renderPulse = () => {
    const box = $('pulse'); if (!box || !D.coins) return;
    const v = D.coins.map((r) => (r.chg24 === '' ? NaN : n(r.chg24))).filter(isFinite); box.hidden = v.length < 20; if (box.hidden) return;
    const up = v.filter((x) => x > 0).length, dn = v.filter((x) => x < 0).length, sh = up / Math.max(1, up + dn), mid = 100 * d3.median(v);
    const sum = (k) => 1e6 * d3.sum(D.liqsheet, (r) => n(r[k]) || 0), l = sum('real_long24'), s = sum('real_short24');
    $('pl-mood').textContent = sh >= 0.65 ? '多數幣在漲' : sh <= 0.35 ? '多數幣在跌' : '漲跌各半';
    $('pl-up').textContent = '漲 ' + up; $('pl-dn').textContent = '跌 ' + dn; $('pl-bar').style.width = (100 * sh).toFixed(1) + '%';
    const m = $('pl-mid'); m.textContent = pct(mid); m.className = ud(mid);
    $('pl-long').textContent = money(l); $('pl-short').textContent = money(s);
  };
  // hot coin (score ≥ 1, ≥ 5M traded) that already ran: same definition as the study behind the warning
  const ranOf = (r) => { const c = coinOf(r.symbol) || r; return n(r.score) >= 1 && n(c.vol24_m) >= 5 ? n(c.chg24) || 0 : 0; };
  const renderCards = () => {
    const box = $('cards'); box.replaceChildren();
    let rows = D.hot.filter((r) => n(r.score) > 0 || S.fav.has(r.symbol) || (S.sort === 'major' && mrank(r.symbol) < 999)).filter(FILT[S.f]);
    if (S.q) { rows = D.hot.filter((r) => r.symbol.includes(S.q)); const have = new Set(rows.map((r) => r.symbol));
      rows = rows.concat(D.coins.filter((r) => r.symbol.includes(S.q) && !have.has(r.symbol)).map((r) => ({ symbol: r.symbol, price: r.price, chg24: r.chg24, score: '0', reasons: '', tf_flags: '00000' }))); }
    rows = [...rows].sort(S.sort === 'up' ? (a, b) => n(b.chg24) - n(a.chg24) : S.sort === 'dn' ? (a, b) => n(a.chg24) - n(b.chg24)
      : S.sort === 'major' ? (a, b) => byMajor(a.symbol, b.symbol) : (a, b) => n(b.score) - n(a.score));
    const top = Math.max(1, ...D.hot.map((r) => n(r.score)));
    if (!rows.length) { $('cards-more').hidden = true; $('cards-n').textContent = '掃描 ' + D.hot.length + ' 個幣'; box.appendChild(el('p', 'empty', S.f === 'fav' ? '還沒有收藏。在卡片上按「☆ 收藏」。' : '目前沒有符合的幣。')); return; }
    const all = rows.length, rows0 = rows.filter((r) => r.reasons).length; if (all > S.max) rows = rows.slice(0, S.max);
    $('cards-n').textContent = '掃描 ' + D.hot.length + ' 個幣，下面列出 ' + all + ' 個，其中 ' + rows0 + ' 個有狀況';
    $('cards-more').hidden = all <= S.max; $('cards-more').textContent = '再顯示 ' + Math.min(30, all - S.max) + ' 個（還有 ' + (all - S.max) + ' 個）';
    rows.forEach((r) => {
      const quiet = !r.reasons || (n(r.score) < 1 && !/★|異常|強平堆/.test(r.reasons)), ran = ranOf(r), c = el('article', 'card' + (quiet ? ' slim' : r.reasons.includes('★') ? ' star' : ''));
      const row = el('div', 'crow');
      const lv = coinOf(r.symbol) || r, pxe = el('span', 'px', fp(n(lv.price))), che = el('span', 'chg ' + ud(n(lv.chg24)), pct(100 * n(lv.chg24)));
      pxe.dataset.px = r.symbol; che.dataset.chg = r.symbol; row.append(el('h3', null, r.symbol), pxe, che);
      const fav = (long) => { const on = S.fav.has(r.symbol), f = el('button', 'fav', long ? (on ? '★ 已收藏' : '☆ 收藏') : on ? '★' : '☆'); f.type = 'button'; if (!long) f.setAttribute('aria-label', (on ? '取消收藏 ' : '收藏 ') + r.symbol); f.setAttribute('aria-pressed', on ? 'true' : 'false'); f.addEventListener('click', () => toggleFav(r.symbol)); return f; };
      const go_ = () => { const g = el('button', 'go', canChart(r.symbol) ? '看圖 →' : '看多時區 →'); g.type = 'button'; g.addEventListener('click', () => openCoin(r.symbol)); return g; };
      if (quiet) { const a = el('div', 'acts'); a.append(fav(false), go_()); row.append(a); c.append(row); if (r.reasons) c.append(el('p', 'mini', r.reasons.replace(/；/g, '・'))); box.appendChild(c); return; }   // nothing or only a weak sign: one line is enough
      const sc = el('div', 'score'); const bar = el('div', 'bar'); const fill = el('i'); fill.style.width = Math.round(100 * n(r.score) / top) + '%'; bar.appendChild(fill);
      sc.append(el('span', null, '分數 ' + n(r.score).toFixed(1)), bar);
      const tfs = el('div', 'tfs'); String(r.tf_flags || '00000').split('').forEach((f, i) => tfs.appendChild(el('span', f === '1' ? 'on' : '', TFS[i])));
      sc.appendChild(tfs);
      const acts = el('div', 'acts');
      acts.append(go_(), fav(true));
      c.append(row, sc, tagList(r.reasons, 2), advBox(r.reasons, 1, ran), acts);
      box.appendChild(c);
    });
  };
  $('filters').addEventListener('click', (e) => { const b = e.target.closest('button[data-f]'); if (!b) return; S.f = b.dataset.f; S.max = 30; press($('filters'), 'f', S.f); renderCards(); });
  $('sorts').addEventListener('click', (e) => { const b = e.target.closest('button[data-s]'); if (!b) return; S.sort = b.dataset.s; S.max = 30; store.set('sort', S.sort); press($('sorts'), 's', S.sort); renderCards(); });
  press($('sorts'), 's', S.sort);
  $('cards-more').addEventListener('click', () => { S.max += 30; renderCards(); });
  $('q').addEventListener('input', (e) => { S.q = e.target.value.trim().toUpperCase(); renderCards(); });

  // ---------- mtf tab ----------
  const cellBg = (ret, tf) => {
    const k = { '5m': 0.006, '15m': 0.01, '1h': 0.02, '4h': 0.04, '1d': 0.08 }[tf];
    const a = Math.min(1, Math.abs(ret) / k);
    return `color-mix(in srgb, ${ret >= 0 ? 'var(--up)' : 'var(--dn)'} ${Math.round(8 + 42 * a)}%, transparent)`;
  };
  const renderMtf = () => {
    const tb = $('mtf-body'); tb.replaceChildren();
    const by = {}; D.mtf.forEach((r) => { (by[r.symbol] = by[r.symbol] || {})[r.tf] = r; });
    let order = D.hot.map((r) => r.symbol).filter((s) => by[s]).sort(byMajor);
    if (S.mf === 'flag') order = order.filter((s) => TFS.some((t) => by[s][t] && by[s][t].labels));
    if (S.mf === 'fav') order = order.filter((s) => S.fav.has(s));
    if (!order.length) { const td = tb.insertRow().insertCell(); td.colSpan = 6; td.className = 'empty'; td.textContent = S.mf === 'fav' ? '還沒有收藏。' : '沒有符合的幣。'; return; }
    order.forEach((s) => {
      const tr = tb.insertRow(); tr.dataset.row = s;
      if (S.mark === s) tr.style.outline = '2px solid var(--hot)';
      const c0 = tr.insertCell(); c0.className = 'c'; const b = el('button', null, (S.fav.has(s) ? '★ ' : '') + s); b.type = 'button'; b.addEventListener('click', () => openCoin(s)); c0.appendChild(b);
      TFS.forEach((t) => {
        const r = by[s][t], td = tr.insertCell();
        if (!r) { td.textContent = '—'; return; }
        const d = el('div', 'cell'); d.style.background = cellBg(n(r.ret), t);
        if (r.labels && r.labels.includes('★')) d.style.boxShadow = 'inset 0 0 0 2px var(--hot)';
        d.append(el('b', null, pct(100 * n(r.ret), 2)));
        if (r.labels) { d.title = r.labels; r.labels.split('、').forEach((x) => d.append(el('small', null, x.replace(/ z\s*[-−+]?[\d.]+/, '')))); }   // one short line each; the full text shows on hover
        td.appendChild(d);
      });
    });
  };
  $('mtf-f').addEventListener('click', (e) => { const b = e.target.closest('button[data-f]'); if (!b) return; S.mf = b.dataset.f; S.mark = null; press($('mtf-f'), 'f', S.mf); renderMtf(); });

  // ---------- liquidation ranking ----------
  const renderRank = () => {
    const box = $('rank'); box.replaceChildren();
    const real = S.lf === 'real';
    $('rk-l').textContent = real ? '多單被強平' : '下方 5% 多單強平堆';
    $('rk-r').textContent = real ? '空單被強平' : '上方 5% 空單強平堆';
    const L = (r) => n(real ? r.real_long24 : r.long_dn) || 0, R = (r) => n(real ? r.real_short24 : r.short_up) || 0;
    const rows = [...D.liqsheet].sort((a, b) => L(b) + R(b) - L(a) - R(a));
    const mx = Math.max(1e-9, ...rows.map((r) => Math.max(L(r), R(r))));
    rows.forEach((r) => {
      const d = el('div', 'rk');
      const b = el('b', null, r.symbol); b.setAttribute('role', 'button'); b.tabIndex = 0; b.style.cursor = 'pointer';
      b.addEventListener('click', () => openCoin(r.symbol)); b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openCoin(r.symbol); } });
      const l = el('div', 'l'), ri = el('div', 'r');
      const li = el('i'); li.style.width = (100 * L(r) / mx * 0.7) + '%';
      const rr = el('i'); rr.style.width = (100 * R(r) / mx * 0.7) + '%';
      l.append(el('span', null, money(1e6 * L(r))), li); ri.append(rr, el('span', null, money(1e6 * R(r))));
      const rh = n(r.real_hours);
      if (real && isFinite(rh) && rh < 23.5) { b.textContent = r.symbol; const sm = el('small', null, '近 ' + rh.toFixed(0) + 'h'); sm.style.cssText = 'display:block;font:12px var(--f);color:var(--mute);text-decoration:none'; b.appendChild(sm); }
      d.append(b, l, ri); box.appendChild(d);
    });
  };
  $('liq-f').addEventListener('click', (e) => { const b = e.target.closest('button[data-f]'); if (!b) return; S.lf = b.dataset.f; press($('liq-f'), 'f', S.lf); renderRank(); });

  addEventListener('claude:export', (e) => {
    if (!D.hot) return;
    e.detail.setRows('#cards', D.hot.map((r) => ({ '幣': r.symbol, '價格': r.price, '24h 漲跌': pct(100 * n(r.chg24)), '分數': r.score, '狀況': r.reasons, '怎麼做': advise(r.reasons, ranOf(r)).name + '：' + advise(r.reasons, ranOf(r)).lines.join(' ') })));
  });

  // first load: keep trying by itself, and offer a button
  const first = () => loadAll().catch(() => { const l = $('load'); if (!l) return; const b = el('button', 'morebtn', '再試一次'); b.type = 'button'; let done = false;
    const again = () => { if (done) return; done = true; clearTimeout(t); window.removeEventListener('online', again); l.textContent = '資料載入中…'; first(); }; const t = setTimeout(again, 10000);
    b.addEventListener('click', again); window.addEventListener('online', again); l.replaceChildren(el('p', null, navigator.onLine === false ? '現在沒有網路，連上後會自動載入。' : '資料暫時連不上，會自動再試。'), b); });
  first();
  window.RADAR = { levels, bigLevels, nyOff, sesOf, D, S, CH, TFMS, coinOf, ud, drawChart, loadAll, renderCoinHead, headChg, renderPick, renderPulse, fp, pct, n };
}
