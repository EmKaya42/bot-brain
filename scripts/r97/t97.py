# Research 97: the same 12 date ranges with the 60 coins of the narrow sets (h) and the 150 coins of the wide ones (x, about what the live bot looks at); signals at live size (x 0.7), basket x 0.5 (the same on both sides)
import os, sys, numpy as np; S0 = os.environ['SCRATCH']; HERE = os.path.dirname(os.path.abspath(__file__))
os.environ['CURVES'] = 'r97:Nqs20gs'; os.environ['CURVEJOBS'] = S0 + '/bt/r97_jobs7.txt'; sys.path.insert(0, S0 + '/r65'); os.chdir(S0 + '/r65')
from t66 import *; import l, combo54 as cb
z = np.load(S0 + '/r69/c2.npz'); C2 = (z['E'] + z['H']) / 2; A0 = int((np.datetime64('2024-02-25') - o.day[0]).astype(int)); uo = o.top(60); Co = (ls3(o, score(o), uo) + ls3(o, l.flow(10), uo)) / 2; PA = sh + A0; W = fb.cut(C2); W[PA:] = 0; Wo = l.cut(Co); L = min(o.D, p.D - sh)
for i, n in enumerate(onm):
    if MAP[n]: W[PA:sh + L, IDX[MAP[n]]] += Wo[A0:L, i]
b = r4of(p, W); CV = cb.curves(); print(len(CV), 'eğri')
def daily(kind, ks, kb):
    out = {}; per = {}
    for (s, off, t, x) in CV:
        if not s.startswith(kind): continue
        i = (t - p.t0) // H4 - 1; ok = (i >= 0) & (i < p.D * 6); assert ok.mean() > .95, (s, ok.mean()); d = (t[ok] - 1) // 86400000; y = ks * x[ok] + kb * b[i[ok]]; r = {int(q): np.prod(1 + y[d == q]) - 1 for q in np.unique(d)}; per[s[1:]] = cb.stat(t[ok], y); assert not set(r) & set(out) or len(set(r) & set(out)) <= 1; out.update(r)
    return out, per
dd = lambda r: (1 - np.cumprod(1 + r) / np.maximum.accumulate(np.r_[1, np.cumprod(1 + r)])[1:]).max() * 100; tt = lambda v: v.mean() / v.std(ddof=1) * len(v) ** .5; shp = lambda v: v.mean() / v.std() * 365 ** .5
def blocks(v, n=11): q = np.array([v[i:i + n].sum() for i in range(0, len(v) - n + 1, n)]); return tt(q)
for name, ks, kb in (('sinyaller, canlı büyüklük', .7, 0), ('bütün bot', .7, .5)):
    (H, ph), (X, px) = daily('h', ks, kb), daily('x', ks, kb); D = np.array(sorted(set(H) & set(X))); h, x = (np.array([q[int(d)] for d in D]) for q in (H, X)); e = x - h; m = D < 20089      # 1 Jan 2025
    print(f'{name}: {len(D)} gün · 55 günde dar {h.mean() * 5500:+.2f} geniş {x.mean() * 5500:+.2f} · fark {e.mean() * 5500:+.2f} ± {e.std(ddof=1) / len(e) ** .5 * 5500:.2f} (t {tt(e):+.2f}, 11 günlük bloklarla {blocks(e):+.2f}; 2024 {e[m].mean() * 5500:+.2f}, sonrası {e[~m].mean() * 5500:+.2f}) · Sharpe {shp(h):.2f} → {shp(x):.2f} · günlük sapma {h.std() * 100:.2f} → {x.std() * 100:.2f} · bütün günlerin düşüşü {dd(h):.1f} → {dd(x):.1f} · en kötü gün {h.min() * 100:.1f} → {x.min() * 100:.1f} · ilişki {np.corrcoef(h, x)[0, 1]:.2f}')
    q = sorted(ph); a, c = (np.array([w[k][:3] for k in q], float) for w in (ph, px)); print('   dönem dönem dar → geniş:', ' · '.join(f'{k} {u[0]:+.1f} → {v[0]:+.1f}' for k, u, v in zip(q, a, c))); print(f'   ortalama {a[:, 0].mean():+.2f} → {c[:, 0].mean():+.2f} · kârda {(a[:, 0] > 0).sum()} → {(c[:, 0] > 0).sum()} / {len(q)} · dönem içi düşüş {a[:, 1].mean():.1f} → {c[:, 1].mean():.1f} (en çok {a[:, 1].max():.1f} → {c[:, 1].max():.1f})')
