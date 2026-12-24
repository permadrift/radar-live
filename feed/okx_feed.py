"""儀表板自動更新用：從 OKX 公開資料算觀察名單、多時區訊號、強平地圖、實際強平、K 線。
只讀公開行情，不下單、不需要任何金鑰。雲端約每 10 分鐘跑一次，輸出 feed_out/*.csv 再上傳到儀表板。

注意：回測（增補 111～113）用的是幣安資料。這裡用 OKX（雲端連不到幣安），OKX 的持倉量只有幣安的一部分，
強平地圖是「OKX 持倉估計」。訊號標示照增補 113：只有「1h 空單回補→順勢做多」通過預登記的回測門檻，但還沒通過完整驗證，只供觀察；其他都只是提醒。
用法：python okx_feed.py [輸出資料夾]
"""
import concurrent.futures as cf
import csv
import datetime as dt
import json
import math
import os
import sys
import threading
import time
import urllib.error
import urllib.request

import numpy as np

API = "https://www.okx.com/api/v5/"
UA = {"User-Agent": "Mozilla/5.0 (dash-feed)"}
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "feed_out")
TFS = [("5m", "5m"), ("15m", "15m"), ("1h", "1H"), ("4h", "4H"), ("1d", "1Dutc")]   # 日線從 UTC 0 點（台灣早上 8 點）開始，和 K 線圖一致
G = math.log(1.0025)
LEV = [(10, 0.35), (25, 0.30), (50, 0.20), (100, 0.15)]
MIN_USD = 1e6                              # 24h 成交額 ≥ 100 萬美元才做詳細掃描（更小的幣只提供 K 線）
N_SCAN, N_MAP, N_CAND = 170, 80, 24        # 詳細掃描、強平地圖、附 K 線備份檔的幣數
RUBIK_GAP = 0.09                           # 每個 rubik 端點各自的最短間隔（秒）
_last, _lk = {}, threading.Lock()


def get(path, rubik=False):
    for a in range(5):
        if rubik:   # 每個端點分開限速（可多執行緒）
            ep = path.split("?")[0]
            with _lk:
                at = max(time.time(), _last.get(ep, 0) + RUBIK_GAP)
                _last[ep] = at
            time.sleep(max(0, at - time.time()))
        try:
            with urllib.request.urlopen(urllib.request.Request(API + path, headers=UA), timeout=20) as r:
                d = json.loads(r.read().decode())
            if d.get("code") == "0":
                return d["data"]
            if d.get("code") in ("50011", "50061"):
                time.sleep(2 + 2 * a)
                continue
            return None
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(2 + 2 * a)
                continue
            if 400 <= e.code < 500:
                return None
            time.sleep(1 + a)
        except Exception:
            time.sleep(1 + a)
    return None


def candles(inst, bar, limit=300):
    d = get(f"market/candles?instId={inst}&bar={bar}&limit={limit}") or []
    live = [x for x in d if x[8] != "1"]
    d = [x for x in d if x[8] == "1"][::-1]     # 訊號只用已收盤，由舊到新
    if not d:
        return None
    a = np.array([[float(v) for v in x[:8]] for x in d])
    lv = [float(v) for v in live[0][:8]] if live else None   # 還沒收盤的那根，只拿來畫圖
    return {"t": a[:, 0].astype(np.int64), "o": a[:, 1], "h": a[:, 2], "l": a[:, 3], "c": a[:, 4], "usd": a[:, 7], "live": lv}


def rubik_series(ep, inst, period, pages=1, col=1):
    out, end = [], None
    for _ in range(pages):
        q = f"rubik/stat/contracts/{ep}?instId={inst}&period={period}&limit=100" + (f"&end={end}" if end else "")
        d = get(q, rubik=True)
        if not d:
            break
        out += d
        end = d[-1][0]
        if len(d) < 100:
            break
    m = {}
    for x in out:
        m[int(x[0])] = float(x[col])
    t = np.array(sorted(m), dtype=np.int64)
    return t, np.array([m[k] for k in t])


PMS = {"5m": 3e5, "1H": 36e5, "1Dutc": 864e5}
TFMS = {"5m": 3e5, "15m": 9e5, "1h": 36e5, "4h": 144e5, "1d": 864e5}


def oi_at_close(k_t, tf, s, period):
    """每根已收盤 K 收盤當下的 OI。OKX 時間戳 t 的 OI 是 [t, t+週期) 結束時的值，最新一點還在變動，
    所以收盤時間 T 要用時間戳 T−週期 那一點，不能直接拿最新一點（那會偷看到收盤後的變化）。"""
    m = dict(zip((s[0] + PMS[period]).astype(np.int64).tolist(), s[1].tolist()))
    v = np.array([m.get(int(x + TFMS[tf]), np.nan) for x in k_t])
    ok = np.isfinite(v) & (v > 0)
    if not ok.any() or not ok[-1]:
        return None
    i = len(v)
    while i > 0 and ok[i - 1]:      # 只用從最新往回連續的一段，中間缺資料就停
        i -= 1
    return v[i:]


def taker_by_bar(k_t, tf, s):
    """把主動買賣量加總到每根已收盤 K（邊界和 K 線相同）；沒湊滿的 K 不算。"""
    t, b, sl = s
    w, per = TFMS[tf], np.diff(t).min() if len(t) > 1 else TFMS[tf]
    need, last = round(w / per), int(k_t[-1])
    g = {}
    for x, bb, ss in zip(t, b, sl):
        q = g.setdefault(int(x // w * w), [0.0, 0.0, 0])
        q[0] += bb
        q[1] += ss
        q[2] += 1
    ks = [x for x in sorted(g) if g[x][2] == need and x <= last]
    if not ks or ks[-1] != last:
        return None
    return np.array([g[x][0] for x in ks]), np.array([g[x][1] for x in ks])


def taker(inst, period):
    d = get(f"rubik/stat/taker-volume-contract?instId={inst}&period={period}&limit=100", rubik=True) or []
    now_ms = time.time() * 1000
    d = [x for x in d[::-1] if int(x[0]) + PMS[period] <= now_ms]     # 去掉還沒結束的那一根
    t = np.array([int(x[0]) for x in d], dtype=np.int64)
    sell = np.array([float(x[1]) for x in d])
    buy = np.array([float(x[2]) for x in d])
    return t, buy, sell


def prank(hist, v, minp=20):
    h = hist[np.isfinite(hist)]
    if len(h) < minp or not np.isfinite(v):
        return np.nan
    return float(((h < v).sum() + 0.5 * (h == v).sum()) / len(h))


def tf_feat(k, oi=None, tk=None):
    """一個時區的特徵。k＝K 線；oi＝每根 K 收盤當下的 OI；tk＝每根 K 的主動買、賣量（都已對齊到 K 線）。"""
    c = k["c"]
    if len(c) < 40:
        return None
    lc = np.log(c)
    r = np.diff(lc)
    sd = np.std(r[:-1][-299:])
    z = r[-1] / sd if sd > 0 else np.nan
    r4 = lc[-1] - lc[-5]
    a4 = np.abs(lc[4:] - lc[:-4])
    v = k["usd"]
    med = np.median(v[-49:-1])
    f = {"ret": float(np.exp(r[-1]) - 1), "z": float(z), "ret4": float(np.exp(r4) - 1),
         "p_ar4": prank(a4[:-1], abs(r4)), "volx": float(v[-1] / med) if med > 0 else np.nan}
    f["oi4"] = f["p_oi4"] = f["tb"] = f["p_tb"] = np.nan
    if oi is not None and len(oi) > 25:
        lo = np.log(oi)
        d4 = lo[4:] - lo[:-4]
        f["oi4"], f["p_oi4"] = float(np.exp(d4[-1]) - 1), prank(d4[:-1], d4[-1])
    if tk is not None and len(tk[0]) > 21:
        b, s = tk
        ratio = np.where(b + s > 0, b / np.where(b + s > 0, b + s, 1), np.nan)
        f["tb"], f["p_tb"] = float(ratio[-1]), prank(ratio[:-1], ratio[-1])
    lab = []
    if np.isfinite(f["z"]) and abs(f["z"]) >= 4:
        lab.append(("異常漲" if f["z"] > 0 else "異常跌") + f" z{f['z']:+.1f}")
    if np.isfinite(f["volx"]) and f["volx"] >= 5:
        lab.append(f"爆量 {f['volx']:.0f} 倍")
    if np.isfinite(f["p_oi4"]) and np.isfinite(f["p_ar4"]) and f["p_ar4"] >= 0.8:
        up = f["ret4"] > 0
        if f["p_oi4"] <= 0.05:
            lab.append("空單回補" if up else "多單平倉")
        elif f["p_oi4"] >= 0.95:
            lab.append("新多進場" if up else "新空進場")
    if np.isfinite(f["p_tb"]):
        if f["p_tb"] >= 0.975:
            lab.append("買力極強")
        elif f["p_tb"] <= 0.025:
            lab.append("賣力極強")
    f["labels"] = "、".join(lab)
    return f


def liqmap(k, oi_t, oi_v, rr_t, rr_v, snap_from=None):
    """增補 111 的估計模型（1h 高低點版）。回傳格價、多空強平量、新增量、逐小時快照（熱圖用）。"""
    t = k["t"]
    oi = np.interp(t, oi_t, oi_v, left=np.nan) if len(oi_t) else np.full(len(t), np.nan)
    oi[t < oi_t.min()] = np.nan if len(oi_t) else np.nan
    rr = np.interp(t, rr_t, rr_v) if len(rr_t) else np.ones(len(t))
    o, h, l, c = k["o"], k["h"], k["l"], k["c"]
    base = int(math.floor(math.log(np.nanmin(l) * 0.85) / G))
    nb = int(math.ceil(math.log(np.nanmax(h) * 1.15) / G)) - base + 2
    SL, SS = np.zeros(nb), np.zeros(nb)
    liqL, liqS = np.zeros(len(c)), np.zeros(len(c))
    hist = {}
    snaps = []
    for i in range(1, len(c)):
        bl = int(math.floor(math.log(l[i]) / G)) - base
        bh = int(math.floor(math.log(h[i]) / G)) - base
        liqL[i] = SL[bl:].sum()
        SL[bl:] = 0
        liqS[i] = SS[:bh + 1].sum()
        SS[:bh + 1] = 0
        a, b = oi[i], oi[i - 1]
        if np.isfinite(a) and np.isfinite(b) and b > 0:
            d = a - b
            p = (o[i] + h[i] + l[i] + c[i]) / 4
            if d > 0:
                r = rr[i] if np.isfinite(rr[i]) and rr[i] > 0 else 1.0
                sh = r / (1 + r)
                for lev, w in LEV:
                    i1 = int(math.floor(math.log(p * (1 - 1 / lev)) / G)) - base
                    i2 = int(math.floor(math.log(p * (1 + 1 / lev)) / G)) - base
                    if 0 <= i1 < nb:
                        SL[i1] += d * sh * w
                    if 0 <= i2 < nb:
                        SS[i2] += d * (1 - sh) * w
            else:
                f = max(0.0, 1 + d / b)
                SL *= f
                SS *= f
        back = len(c) - 1 - i
        if back in (1, 8, 24):
            hist[back] = (SL.copy(), SS.copy())
        if snap_from is not None and i >= len(c) - snap_from:
            snaps.append((int(t[i]), SL.copy(), SS.copy()))
    prices = np.exp((np.arange(nb) + base + 0.5) * G)
    new = {kk: (np.clip(SL - hist[kk][0], 0, None), np.clip(SS - hist[kk][1], 0, None)) for kk in hist}
    return prices, SL, SS, liqL, liqS, new, snaps


def real_liqs(fam, ctval, pages):
    """OKX 實際強平單（公開）。回傳 [(ts, 價格, 'long'/'short', 美元)]。"""
    out, after = [], None
    for _ in range(pages):
        d = get(f"public/liquidation-orders?instType=SWAP&uly={fam}&state=filled&limit=100" + (f"&after={after}" if after else ""))
        if not d or not d[0].get("details"):
            break
        det = d[0]["details"]
        for x in det:
            px = float(x["bkPx"])
            out.append((int(x["ts"]), px, x["posSide"], float(x["sz"]) * ctval * px))
        after = det[-1]["ts"]
        if len(det) < 100 or int(det[-1]["ts"]) < (time.time() - 86400) * 1000:
            break
        time.sleep(0.12)
    else:
        # 頁數用完還沒涵蓋 24 小時：回傳實際涵蓋的時數
        if out:
            hrs = (time.time() * 1000 - min(x[0] for x in out)) / 36e5
            return [x for x in out if x[0] >= (time.time() - 86400) * 1000], min(24.0, hrs)
    return [x for x in out if x[0] >= (time.time() - 86400) * 1000], 24.0


def wcsv(name, cols, rows):
    with open(os.path.join(OUT, name), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(cols)
        for r in rows:
            w.writerow(["" if (isinstance(v, float) and not math.isfinite(v)) else
                        (float(f"{v:.7g}") if isinstance(v, float) else v) for v in r])   # 有效位數，小幣價格不會被四捨五入成 0


def main():
    t0 = time.time()
    os.makedirs(OUT, exist_ok=True)
    now = dt.datetime.now(dt.timezone.utc)
    inst = {x["instId"]: x for x in (get("public/instruments?instType=SWAP") or []) if x["instId"].endswith("-USDT-SWAP") and x["state"] == "live"
            and str(x.get("instCategory", "1")) == "1"}   # 只要加密貨幣，不要股票／商品合約
    tick = get("market/tickers?instType=SWAP") or []
    uni = []
    for x in tick:
        if x["instId"] in inst and x["last"]:
            usd = float(x["volCcy24h"]) * float(x["last"])
            if usd >= MIN_USD:
                op = float(x["open24h"])
                uni.append((x["instId"], usd, float(x["last"]), float(x["last"]) / op - 1 if op else np.nan))
    uni.sort(key=lambda u: -u[1])
    info = {u[0]: u for u in uni}
    # 全部 USDT 永續（給「全部幣」清單）：現價、24h、成交額、7 日漲跌
    every = sorted([(x["instId"], float(x["volCcy24h"]) * float(x["last"]), float(x["last"]),
                     float(x["last"]) / float(x["open24h"]) - 1 if float(x["open24h"] or 0) else np.nan)
                    for x in tick if x["instId"] in inst and x["last"] and float(x["last"]) > 0], key=lambda u: -u[1])

    def r7(e):
        d = get(f"market/candles?instId={e[0]}&bar=4H&limit=43") or []
        return e[2] / float(d[42][4]) - 1 if len(d) >= 43 else np.nan     # 42 根 4h 前的收盤
    with cf.ThreadPoolExecutor(8) as ex:
        R7 = dict(zip([e[0] for e in every], ex.map(r7, every)))
    say = lambda m: print(f"{time.time() - t0:5.0f}s {m}", file=sys.stderr, flush=True)
    say("清單與 7 日漲跌")
    # A：全部掃 1h（看異常、爆量）
    with cf.ThreadPoolExecutor(6) as ex:
        k1 = dict(zip([u[0] for u in uni], ex.map(lambda i: candles(i, "1H"), [u[0] for u in uni])))
    say("1h K 線")
    pre = []
    for i, k in k1.items():
        if k is None or len(k["c"]) < 60:
            continue
        f = tf_feat(k)
        lc = np.log(k["c"])
        r24 = lc[24:] - lc[:-24]
        z24 = r24[-1] / np.std(r24[:-1][-276:]) if len(r24) > 60 else np.nan
        sc = max(abs(f["z"]) if np.isfinite(f["z"]) else 0, abs(z24) if np.isfinite(z24) else 0, (f["volx"] or 0) / 2)
        pre.append((i, sc, z24))
    top_vol = [u[0] for u in uni]
    flagged = [p[0] for p in sorted(pre, key=lambda p: -p[1]) if p[1] >= 3 and info[p[0]][1] >= 5e6][:40]
    S = list(dict.fromkeys(["BTC-USDT-SWAP", "ETH-USDT-SWAP"] + flagged + top_vol))[:N_SCAN]
    z24m = {p[0]: p[2] for p in pre}
    # B：選出的幣，五個時區＋OI＋主動量
    def kset(i):
        return {tf: (k1[i] if bar == "1H" else candles(i, bar)) for tf, bar in TFS}
    with cf.ThreadPoolExecutor(6) as ex:
        K = dict(zip(S, ex.map(kset, S)))
    say("五時區 K 線")
    M = list(dict.fromkeys(["BTC-USDT-SWAP", "ETH-USDT-SWAP"] + flagged[:10] + top_vol))[:N_MAP]
    EPS = ("long-short-account-ratio-contract", "long-short-account-ratio-contract-top-trader", "long-short-position-ratio-contract-top-trader")

    def fetch(i):
        big, r = i in M, {}
        r["oi5"] = rubik_series("open-interest-history", i, "5m", 1, col=3)
        r["oi1"] = rubik_series("open-interest-history", i, "1H", 4 if big else 2, col=3)
        r["oi1d"] = rubik_series("open-interest-history", i, "1Dutc", 1, col=3)
        r["tk"] = taker(i, "5m"), taker(i, "1H"), taker(i, "1Dutc")
        if big:
            r["ls1"] = [rubik_series(ep, i, "1H", 4 if n == 0 else 1) for n, ep in enumerate(EPS)]
            r["ls5"] = [rubik_series(ep, i, "5m", 1) for ep in EPS]
            r["liq"] = real_liqs(i.replace("-SWAP", ""), float(inst[i]["ctVal"]), 90 if i[:4] in ("BTC-", "ETH-") else 40)
        return r
    with cf.ThreadPoolExecutor(10) as ex:
        F = dict(zip(S, ex.map(fetch, S)))
    say("OI、多空比、主動量、強平單")
    mtf, watch, maps, sheet, cand, heat, liqr = [], [], [], [], [], [], []
    lsr = []
    tflag = {"5m": 1, "15m": 1, "1h": 1.5, "4h": 2, "1d": 2}
    for i in S:
        sym = i.replace("-USDT-SWAP", "")
        oi5, oi1, oi1d = F[i]["oi5"], F[i]["oi1"], F[i]["oi1d"]
        tk5, tk1, tkd = F[i]["tk"]
        src = {"5m": (oi5, "5m", tk5), "15m": (oi5, "5m", tk5), "1h": (oi1, "1H", tk1), "4h": (oi1, "1H", tk1), "1d": (oi1d, "1Dutc", tkd)}
        score, reasons, cells = 0.0, [], {}
        for tf, _ in TFS:
            k = K[i].get(tf)
            if not k:
                continue
            so, per, tk = src[tf]
            f = tf_feat(k, oi_at_close(k["t"], tf, so, per) if len(so[0]) else None, taker_by_bar(k["t"], tf, tk) if len(tk[0]) else None)
            if not f:
                continue
            star = tf == "1h" and "空單回補" in f["labels"]
            if star:
                f["labels"] = f["labels"].replace("空單回補", "空單回補★")
            cells[tf] = f
            mtf.append([sym, tf, k["c"][-1], f["ret"], f["z"], f["ret4"], f["p_ar4"], f["volx"], f["oi4"], f["p_oi4"],
                        f["tb"], f["p_tb"], f["labels"]])
            if f["labels"]:
                strong = [x for x in f["labels"].split("、") if not (tf in ("5m", "15m") and "力極強" in x)]
                score += tflag[tf] * len(strong) + 0.3 * (len(f["labels"].split("、")) - len(strong)) + (3 if star else 0)
                reasons.append(f"{tf} {f['labels']}")
        z24 = z24m.get(i, np.nan)
        if np.isfinite(z24) and abs(z24) >= 3:
            score += 2
            reasons.append(f"24h 異常{'漲' if z24 > 0 else '跌'} z{z24:+.1f}")
        u = info[i]
        if i in M:
            k = K[i]["1h"]
            (rt, rv), (ta_t, ta_v), (tp_t, tp_v) = F[i]["ls1"]
            # 多空比走勢（圖下方的多空比副圖用）：1H 和 5m 兩種週期
            for per, ser in (("1H", F[i]["ls1"]), ("5m", F[i]["ls5"])):
                lsmaps = [dict(zip(a.tolist(), b.tolist())) for a, b in ser]
                ts = sorted(set().union(*[set(m) for m in lsmaps]))[-200:]
                for t_ in ts:
                    lsr.append([sym, per, t_] + [round(m[t_], 4) if t_ in m else "" for m in lsmaps])
            ot, ov = oi1
            if len(ot) > 50:
                big = sym in ("BTC", "ETH")
                prices, SL, SS, lL, lS, new, snaps = liqmap(k, ot, ov, rt, rv, snap_from=120 if big else None)
                px = u[2]   # 現價用最新成交價（強平模型本身只用已收盤 K）
                # 現價已經穿過的強平價一定已經被強平：空單強平價在現價下方、多單強平價在現價上方的都清掉
                # 還沒收盤的這一小時插針掃過的也算（模型只用已收盤 K，不補這段會留下已經爆掉的堆）
                lv1 = k.get("live") if k.get("live") and int(k["live"][0]) == int(k["t"][-1] + TFMS["1h"]) else None
                hi_, lo_ = (max(px, lv1[2]), min(px, lv1[3])) if lv1 else (px, px)
                SS = np.where(prices < hi_, 0.0, SS)
                SL = np.where(prices > lo_, 0.0, SL)
                for kk in new:
                    new[kk] = (np.where(prices > lo_, 0.0, new[kk][0]), np.where(prices < hi_, 0.0, new[kk][1]))
                up = (prices > px) & (prices <= px * 1.05)
                dn = (prices < px) & (prices >= px * 0.95)
                S5, L5 = SS[up].sum(), SL[dn].sum()
                bS = prices[up][np.argmax(SS[up])] / px - 1 if S5 > 0 else np.nan
                bL = prices[dn][np.argmax(SL[dn])] / px - 1 if L5 > 0 else np.nan
                mk = (prices > px * 0.85) & (prices < px * 1.15) & ((SL > 0) | (SS > 0))
                for j in np.where(mk)[0]:
                    maps.append([sym, float(f"{prices[j]:.6g}"), round(SL[j]), round(SS[j])] +
                                [round(new[kk][x][j]) if kk in new else "" for kk in (1, 8, 24) for x in (0, 1)])
                if big:
                    bins = np.floor(np.log(prices / px) / math.log(1.005)).astype(int)
                    keep = np.abs(bins) <= 30
                    for ts_, sl, ss in snaps:
                        L_ = np.bincount(bins[keep] + 30, weights=sl[keep], minlength=61)
                        S_ = np.bincount(bins[keep] + 30, weights=ss[keep], minlength=61)
                        for b in np.where((L_ + S_) > 0)[0]:
                            heat.append([sym, ts_, round(px * 1.005 ** (b - 30 + 0.5), 6), round(L_[b]), round(S_[b])])
                near = [(abs(bL), "下方", bL, SL[dn].max()), (abs(bS), "上方", bS, SS[up].max())]
                for d_, side, pos, amt in near:
                    if np.isfinite(d_) and d_ <= 0.02 and amt >= 5e4:   # 太小的堆（< 5 萬美元）不算
                        score += 1
                        reasons.append(f"{side} {abs(pos) * 100:.1f}% 有{'多' if side == '下方' else '空'}單強平堆 {amt / 1e6:.2f}M")
                rl, rl_h = F[i]["liq"]
                rlL = sum(x[3] for x in rl if x[2] == "long")
                rlS = sum(x[3] for x in rl if x[2] == "short")
                agg = {}
                for ts_, p_, sd, usd in rl:
                    key = (ts_ // 900000 * 900000, round(math.log(p_ / px) / math.log(1.0025)), sd)
                    a = agg.setdefault(key, [0.0, 0.0])
                    a[0] += usd
                    a[1] = p_
                for (ts_, _, sd), (usd, p_) in agg.items():
                    liqr.append([sym, ts_, p_, sd, round(usd)])
                def ch(tv, n=24):
                    t_, v_ = tv
                    return v_[-1] / v_[-1 - n] - 1 if len(v_) > n and v_[-1 - n] else np.nan
                oi24 = ch(oi1)
                sheet.append([sym, px, u[3], ov[-1] / 1e6, oi24, S5 / 1e6, bS * 100 if np.isfinite(bS) else np.nan,
                              L5 / 1e6, bL * 100 if np.isfinite(bL) else np.nan, lL[-24:].sum() / 1e6, lS[-24:].sum() / 1e6,
                              rlL / 1e6, rlS / 1e6, ta_v[-1] if len(ta_v) else np.nan, ch((ta_t, ta_v)),
                              tp_v[-1] if len(tp_v) else np.nan, ch((tp_t, tp_v)), "大盤" if big else "觀察", round(rl_h, 1)])
                for tf, _ in (TFS if i in M[:N_CAND] else []):
                    kk = K[i].get(tf)
                    if kk:
                        n = 120
                        for j in range(max(0, len(kk["c"]) - n), len(kk["c"])):
                            cand.append([sym, tf, int(kk["t"][j]), kk["o"][j], kk["h"][j], kk["l"][j], kk["c"][j], round(kk["usd"][j]), 0])
                        if kk.get("live"):
                            lv = kk["live"]
                            cand.append([sym, tf, int(lv[0]), lv[1], lv[2], lv[3], lv[4], round(lv[7]), 1])
        watch.append([sym, u[2], u[3], u[1] / 1e6, round(score, 1), "；".join(reasons), int(i in M),
                      "".join("1" if cells.get(tf, {}).get("labels") else "0" for tf, _ in TFS), now.strftime("%Y-%m-%d %H:%M")])
    watch.sort(key=lambda w: -w[4])
    wcsv("hot.csv", ["symbol", "price", "chg24", "vol24_m", "score", "reasons", "has_map", "tf_flags", "asof"], watch)
    wcsv("mtf.csv", ["symbol", "tf", "price", "ret", "z", "ret4", "p_ar4", "volx", "oi4", "p_oi4", "tb", "p_tb", "labels"], mtf)
    wcsv("liqmap.csv", ["sym", "price", "long", "short", "long_new1", "short_new1", "long_new8", "short_new8",
                        "long_new24", "short_new24"], maps)
    wcsv("liqsheet.csv", ["symbol", "price", "chg24", "oi_m", "oi24", "short_up", "short_peak", "long_dn", "long_peak",
                          "liq_long24", "liq_short24", "real_long24", "real_short24", "top_acc", "top_acc24", "top_pos",
                          "top_pos24", "group", "real_hours"], sheet)
    wcsv("candles.csv", ["sym", "tf", "t", "o", "h", "l", "c", "usd", "live"], cand)
    wcsv("heat.csv", ["sym", "t", "price", "long", "short"], heat)
    wcsv("liqreal.csv", ["sym", "t", "price", "side", "usd"], liqr)
    wcsv("lsr.csv", ["sym", "period", "t", "acct", "top_acct", "top_pos"], lsr)
    wcsv("coins.csv", ["symbol", "price", "chg24", "vol24_m", "r7", "scan", "map"],
         [[e[0].replace("-USDT-SWAP", ""), e[2], e[3], round(e[1] / 1e6, 3), R7[e[0]], int(e[0] in S), int(e[0] in M)] for e in every])
    meta = {"at": now.strftime("%Y-%m-%dT%H:%M:%SZ"), "source": "OKX", "coins_all": len(every), "coins_scanned": len(uni), "coins_detail": len(S),
            "coins_map": len(M), "secs": round(time.time() - t0)}
    json.dump(meta, open(os.path.join(OUT, "meta.json"), "w"))
    print(json.dumps(meta, ensure_ascii=False))
    for w in watch[:12]:
        print(w[0], w[4], w[5][:150])


if __name__ == "__main__":
    main()
