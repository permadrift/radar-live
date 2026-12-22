import sys, json, pandas as pd, numpy as np
D=sys.argv[1]
m=json.load(open(f'{D}/meta.json')); at=pd.Timestamp(m['at']).value//10**6
hot=pd.read_csv(f'{D}/hot.csv'); ls=pd.read_csv(f'{D}/liqsheet.csv'); mtf=pd.read_csv(f'{D}/mtf.csv')
cd=pd.read_csv(f'{D}/candles.csv'); cd['live']=cd['live'] if 'live' in cd else 0; lm=pd.read_csv(f'{D}/liqmap.csv'); lr=pd.read_csv(f'{D}/liqreal.csv')
P=[]; ok=lambda c,msg: P.append(('OK ' if c else 'BAD ')+msg)
j=ls.merge(hot[['symbol','price','chg24']],on='symbol',suffixes=('','_h'))
d=(j.price/j.price_h-1).abs()
ok(d.max()<0.01, f'liqsheet 現價 vs 觀察卡現價 最大差 {d.max():.2%}（{j.loc[d.idxmax(),"symbol"]}）')
ok((j.chg24-j.chg24_h).abs().max()<1e-6, '24h 漲跌兩張表一致')
ok(set(ls.symbol)<=set(hot.symbol), '有圖的幣都在觀察表')
TF={'5m':3e5,'15m':9e5,'1h':36e5,'4h':144e5,'1d':864e5}
bad=[]
for (s,tf),g in cd.groupby(['sym','tf']):
    c=g[g.live==0]; L=g[g.live==1]; b=TF[tf]
    last_end=c.t.max()+b
    if not (at-b*1.05 <= last_end <= at+1000): bad.append(f'{s}/{tf} 最後收盤K結束於 {(at-last_end)/6e4:.0f} 分鐘前')
    if len(L) and L.t.iloc[0]!=c.t.max()+b: bad.append(f'{s}/{tf} 未收盤K時間不接')
    if ((c.h<c[['o','c']].max(axis=1))|(c.l>c[['o','c']].min(axis=1))).any(): bad.append(f'{s}/{tf} 高低價不合理')
ok(not bad, 'K 線時間、高低價：'+('全部正常' if not bad else '; '.join(bad[:6])))
ok(True, f'K 線根數最少 {cd.groupby(["sym","tf"]).size().min()}（新上市的幣比較少，正常）')
# mtf ret vs candles
err=[]
for _,r in mtf.iterrows():
    c=cd[(cd.sym==r.symbol)&(cd.tf==r.tf)&(cd.live==0)].sort_values('t')
    if len(c)>2:
        rr=c.c.iloc[-1]/c.c.iloc[-2]-1
        if abs(rr-r.ret)>1e-4 and abs(np.log1p(rr)-r.ret)>1e-4: err.append(f'{r.symbol}/{r.tf} {r.ret:.4f} vs {rr:.4f}')
ok(not err, '多時區漲跌 = 最新收盤 K：'+('一致' if not err else '; '.join(err[:5])))
# tf flags
fl=[]
for _,h in hot.iterrows():
    g=mtf[mtf.symbol==h.symbol]
    if len(g)==0: continue
    for i,tf in enumerate(TF):
        lab=g[g.tf==tf].labels
        has=len(lab) and isinstance(lab.iloc[0],str) and lab.iloc[0]!=''
        if str(h.tf_flags).zfill(5)[i]!=('1' if has else '0'): fl.append(f'{h.symbol}/{tf}')
ok(not fl, '時區燈號 = 多時區標籤：'+('一致' if not fl else ', '.join(fl[:8])))
# real liq sums
rl=lr.groupby(['sym','side']).usd.sum().unstack(fill_value=0)/1e6
x=ls.set_index('symbol')[['real_long24','real_short24']].join(rl)
dl=(x.real_long24-x.get('long',0)).abs().max(); dsh=(x.real_short24-x.get('short',0)).abs().max()
ok(max(dl,dsh)<0.05, f'實際強平合計 = 強平點加總（最大差 {max(dl,dsh):.3f}M）')
if 'real_hours' in ls: ok(True, '強平涵蓋時數：'+', '.join(f'{a} {b}h' for a,b in zip(ls.symbol,ls.real_hours) if b<23.5) if (ls.real_hours<23.5).any() else 'OK 所有幣都涵蓋滿 24 小時')
# liq map side sanity
w=[]
for s,g in lm.groupby('sym'):
    px=ls.set_index('symbol').price[s]
    wl=(g.long*(g.price>px)).sum()/max(g.long.sum(),1); ws=(g.short*(g.price<px)).sum()/max(g.short.sum(),1)
    if wl>0.05 or ws>0.05: w.append(f'{s} 多單堆在現價上方 {wl:.0%}、空單堆在下方 {ws:.0%}')
    up=g[(g.price>px)&(g.price<=px*1.05)].short.sum()/1e6; dn=g[(g.price<px)&(g.price>=px*0.95)].long.sum()/1e6
    r=ls.set_index('symbol').loc[s]
    if abs(up-r.short_up)>0.02+0.02*r.short_up or abs(dn-r.long_dn)>0.02+0.02*r.long_dn: w.append(f'{s} 上下5%合計不符 {up:.2f}/{r.short_up:.2f} {dn:.2f}/{r.long_dn:.2f}')
ok(not w, '強平地圖方向與 5% 合計：'+('正常' if not w else '; '.join(w[:6])))
ok(hot[['symbol','price','chg24','score']].notna().all().all(), '觀察表沒有空值')
print(f"資料時間 {m['at']}，掃 {m['coins_scanned']} 幣、細看 {m['coins_detail']}、地圖 {m['coins_map']}，耗時 {m['secs']}s")
print('\n'.join(P))
# 多空比走勢
import os
if os.path.exists(f'{D}/lsr.csv'):
    l = pd.read_csv(f'{D}/lsr.csv'); v = l[['acct', 'top_acct', 'top_pos']]
    badv = int(((v <= 0) | (v > 50)).sum().sum()); miss = sorted(set(ls.symbol) - set(l.sym))
    print('OK' if badv == 0 and not miss else 'BAD', f'lsr rows {len(l)} coins {l.sym.nunique()} out-of-range {badv} missing {miss[:5]}')
else:
    print('BAD lsr.csv missing')

# 全部幣清單
if os.path.exists(f'{D}/coins.csv'):
    c = pd.read_csv(f'{D}/coins.csv')
    good = len(c) >= 150 and c.symbol.is_unique and (c.price > 0).all() and set(ls.symbol) <= set(c.symbol) and c.r7.notna().mean() > 0.9
    print('OK' if good else 'BAD', f'coins rows {len(c)}, scan {c.scan.sum()}, map {c["map"].sum()}, r7 missing {c.r7.isna().sum()}')
else:
    print('BAD coins.csv missing')
