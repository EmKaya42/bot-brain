# condition 1 of hipotez95.md: April – December 2020, never looked at for this question
import os, sys, numpy as np; S0 = os.environ['SCRATCH']; BT0 = S0 + '/bt'; os.environ['CURVES'] = 'r83:Pqs20gs'; os.environ['CURVEJOBS'] = BT0 + '/r83/jobs.txt'; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); from f95 import SET; sys.path.insert(0, S0 + '/r65'); os.chdir(S0 + '/r65')
from t66 import *; import l, combo54 as cb
z = np.load(S0 + '/r69/c2.npz'); C2 = (z['E'] + z['H']) / 2; W = fb.cut(C2); B4 = r4of(p, W); cv = cb.curves(); day0 = int(p.day[0].astype('datetime64[D]').astype(int))
def series(k, g, fs=None):
    out = {}
    for (s, off, t, x) in cv:
        i = (t - p.t0) // H4 - 1; ok = (i >= 0) & (i < p.D * 6); d = (t[ok] - 1) // 86400000; y = k * x[ok] + g * B4[i[ok]]
        for q in np.unique(d): out.setdefault(int(q), []).append(np.prod(1 + y[d == q]) - 1)
    ds = np.array(sorted(out)); return ds, np.array([np.mean(out[q]) for q in ds])
d, now = series(.7, .5); q = d >= int(np.datetime64('2020-04-01').astype(int)); d, now = d[q], now[q]; sg = series(.7, 0)[1][q]; bs = series(0, .5)[1][q]; np.savez(S0 + '/r95/g2020.npz', d=d, now=now, sg=sg, bs=bs)
dd = lambda r: (1 - np.cumprod(1 + r) / np.maximum.accumulate(np.r_[1, np.cumprod(1 + r)])[1:]).max() * 100; sh = lambda v: v.mean() / v.std() * 365 ** .5
def nw(x, y, L):
    q = np.isfinite(x) & np.isfinite(y); x, y = x[q], y[q]; x = (x - x.mean()) / x.std(); e = x * (y - y.mean()); s = (e ** 2).mean() + 2 * sum((1 - l / (L + 1)) * (e[l:] * e[:-l]).mean() for l in range(1, L + 1)); return e.mean() / (s / len(e)) ** .5
f = np.array([SET['vm'][int(x)] for x in d]); y5 = np.array([now[a:a + 5].sum() if a + 5 <= len(now) else np.nan for a in range(len(now))]); r = 1.5 - f / .93
print(f'2020: {len(d)} gün, {d[0]} … {d[-1]} (kesintisiz: {bool((np.diff(d) == 1).all())}) · boyut ortalama {f.mean():.3f} · sıra ile sonraki 5 gün t {nw(r, y5, 5):+.2f}, ertesi gün {nw(r, now, 1):+.2f}')
for nm, a in (('ikisi', now), ('yalnız sinyaller', sg), ('yalnız sepet', bs)): b = a * f; print(f'  {nm:18s} Sharpe {sh(a):.2f} → {sh(b):.2f} · toplam {a.sum() * 100:+.1f} → {b.sum() * 100:+.1f} · düşüş {dd(a):.1f} → {dd(b):.1f} · en kötü gün {a.min() * 100:.1f} → {b.min() * 100:.1f}')
rk = [round(now[(r >= k / 5) & (r < (k + 1) / 5 + (k == 4))].mean() * 100, 3) for k in range(5)]; print('  sıraya göre beşte birler, günlük ort %', rk, 'gün', [int(((r >= k / 5) & (r < (k + 1) / 5 + (k == 4))).sum()) for k in range(5)]); print('  komşular Sharpe:', {n: round(sh(now * np.array([s[int(x)] for x in d])) - sh(now), 2) for n, s in SET.items()})
