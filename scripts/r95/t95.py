# conditions 2 – 4 of hipotez95.md with real position tracking: signals from the backtest (every new trade sized by the day's factor), basket = target weights × factor with the cost of the change
import os, sys, numpy as np; ARG = sys.argv[1:]; S0 = os.environ['SCRATCH']; BT0 = S0 + '/bt'; os.environ['CURVES'] = 'r95:Pqs20gs'; os.environ['CURVEJOBS'] = BT0 + '/r88_jobs.txt'; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); from f95 import SET; sys.path.insert(0, S0 + '/r65'); os.chdir(S0 + '/r65')
from t66 import *; import l, combo54 as cb
z = np.load(S0 + '/r69/c2.npz'); C2 = (z['E'] + z['H']) / 2; A0 = int((np.datetime64('2024-02-25') - o.day[0]).astype(int)); uo = o.top(60); Co = (ls3(o, score(o), uo) + ls3(o, l.flow(10), uo)) / 2; PA = sh + A0; W = fb.cut(C2); W[PA:] = 0; Wo = l.cut(Co); L = min(o.D, p.D - sh)      # Binance futures until 24 Feb 2024, then the live universe of OKX (as in scripts/r68/mc.py)
for i, n in enumerate(onm):
    if MAP[n]: W[PA:sh + L, IDX[MAP[n]]] += Wo[A0:L, i]
D0 = int(p.day[0].astype('datetime64[D]').astype(int)); B = {'': r4of(p, W)}
def basket(k):         # W[d] = target set at the end of day d, i.e. at 00:00 of day d + 1: that day's factor
    if k not in B: B[k] = r4of(p, W * np.array([SET[k].get(D0 + d + 1, 1.) for d in range(p.D)])[:, None])
    return B[k]
def cur(v): os.environ['CURVES'] = f'r95:Pqs20gs{v}'; return cb.curves()
CV = {'': cur('')}
def sig(v):
    if v not in CV: CV[v] = cur(v)
    return CV[v]
OLD = {'h2003', 'h2004', 'h2006', 'h2008', 'h2010', 'h2012'}
def rows(vs, vb, ks=.7, kb=.5):          # per period: result, largest drop, worst day; mean of the offsets of one set
    out = {}; b = basket(vb)
    for (s, off, t, x) in sig(vs):
        i = (t - p.t0) // H4 - 1; ok = (i >= 0) & (i < p.D * 6)
        if ok.mean() < .95: continue
        out.setdefault(s, []).append(cb.stat(t[ok], ks * x[ok] + kb * b[i[ok]]))
    return {s: (np.mean([x[0] for x in v]), np.mean([x[1] for x in v]), min(x[2] for x in v)) for s, v in out.items()}
def days(vs, vb, ks=.7, kb=.5):          # every calendar day once
    out = {}; b = basket(vb)
    for (s, off, t, x) in sig(vs):
        i = (t - p.t0) // H4 - 1; ok = (i >= 0) & (i < p.D * 6); d = (t[ok] - 1) // 86400000; y = ks * x[ok] + kb * b[i[ok]]
        if ok.mean() < .95 and s not in OLD: continue
        for q in np.unique(d): out.setdefault(int(q), []).append(np.prod(1 + y[d == q]) - 1)
    d = np.array(sorted(out)); return d, np.array([np.mean(out[q]) for q in d])
import datetime as DT; ST = {}
for x in open(BT0 + '/r88_jobs.txt'): f = x.split()[0]; ST[os.path.basename(f)] = None
def start(s):          # first day of a period, from its curve
    return min(int(t[0]) // 86400000 for (q, off, t, x) in sig('') if q == s)
tt = lambda v: v.mean() / v.std(ddof=1) * len(v) ** .5; shp = lambda v: v.mean() / v.std() * 365 ** .5; dd = lambda r: (1 - np.cumprod(1 + r) / np.maximum.accumulate(np.r_[1, np.cumprod(1 + r)])[1:]).max() * 100; Y21 = 18628; Y24 = 19723; APR20 = 18353
def compare(name, new, base, say=True):
    q = [s for s in base if s not in OLD]; a = np.array([base[s] for s in q]); b = np.array([new[s] for s in q]); d = b[:, 0] - a[:, 0]; h = np.array([start(s) >= Y24 for s in q]); o_ = [s for s in base if s in OLD]; e = np.array([new[s][0] - base[s][0] for s in o_])
    if say: print(f'  {name:34s} ort {a[:, 0].mean():+.2f} → {b[:, 0].mean():+.2f} · fark {d.mean():+.2f} (t {tt(d):+.2f}, ortanca {np.median(d):+.2f}) · iyi {int((d > .05).sum())}/{len(q)} · 2021–23 {d[~h].mean():+.2f} ({(~h).sum()}), 2024–26 {d[h].mean():+.2f} ({h.sum()}) · düşüş {a[:, 1].mean():.2f} → {b[:, 1].mean():.2f} (en {a[:, 1].max():.1f} → {b[:, 1].max():.1f}) · en kötü gün {a[:, 2].min():.1f} → {b[:, 2].min():.1f} · 2020 (6): {e.mean():+.2f}')
    return d
def calendar(name, A, N):
    (d, a), (_, b) = A, N; q = (d >= Y21); print(f'  {name:34s} 2021–26: Sharpe {shp(a[q]):.2f} → {shp(b[q]):.2f} · toplam {a[q].sum() * 100:+.0f} → {b[q].sum() * 100:+.0f} · sapma {a[q].std() * 100:.2f} → {b[q].std() * 100:.2f} · en büyük düşüş {dd(a[q]):.1f} → {dd(b[q]):.1f} · en kötü gün {a[q].min() * 100:.1f} → {b[q].min() * 100:.1f} · fark t {tt((b - a)[q]):+.2f} (aynı sapmada {tt((b * a[q].std() / b[q].std() - a)[q]):+.2f})')
    r = d >= APR20; r &= ~q; print(f'  {"":34s} 2020 Nis–Ara: Sharpe {shp(a[r]):.2f} → {shp(b[r]):.2f} · toplam {a[r].sum() * 100:+.1f} → {b[r].sum() * 100:+.1f} · düşüş {dd(a[r]):.1f} → {dd(b[r]):.1f}')
if __name__ == '__main__':
    V = ARG or ['vm']; base = rows('', ''); A = days('', ''); print('43 dönem, gerçek pozisyon takibi ve masraf:')
    for v in V: compare(v + ' ikisi de', rows(v, v), base)
    v = V[0]; compare(v + ' yalnız sinyaller', rows(v, ''), base); compare(v + ' yalnız sepet', rows('', v), base); print('her takvim günü bir kez:')
    for v in V: calendar(v, A, days(v, v))
    v = V[0]; calendar(v + ' yalnız sinyaller', A, days(v, '')); calendar(v + ' yalnız sepet', A, days('', v))
    b0, b1 = basket(''), basket(V[0]); n = p.D * 6; g = np.arange(n) >= 6 * (Y21 - D0); print(f'  sepetin kendisi (pay 0,5; 2021–26): Sharpe {b0[g].mean() / b0[g].std() * (365 * 6) ** .5:.2f} → {b1[g].mean() / b1[g].std() * (365 * 6) ** .5:.2f} · yılda {b0[g].mean() * 50 * 6 * 365:+.1f} → {b1[g].mean() * 50 * 6 * 365:+.1f} puan')
