# Research 98: conditions 1 – 4 of hipotez98.md. Wide lists (x sets, 36 date ranges), signals at live size (x 0.7, no money flow) + basket x 0.5, every calendar day once
import os, sys, json, numpy as np; S0 = os.environ['SCRATCH']; os.environ['CURVEJOBS'] = J = S0 + '/bt/r98_jobs7.txt'; os.environ['CURVES'] = 'r98:Nqs20gs'; sys.path.insert(0, S0 + '/r65'); os.chdir(S0 + '/r65')
from t66 import *; import l, combo54 as cb
z = np.load(S0 + '/r69/c2.npz'); C2 = (z['E'] + z['H']) / 2; A0 = int((np.datetime64('2024-02-25') - o.day[0]).astype(int)); uo = o.top(60); Co = (ls3(o, score(o), uo) + ls3(o, l.flow(10), uo)) / 2; PA = sh + A0; W = fb.cut(C2); W[PA:] = 0; Wo = l.cut(Co); L = min(o.D, p.D - sh)
for i, n in enumerate(onm):
    if MAP[n]: W[PA:sh + L, IDX[MAP[n]]] += Wo[A0:L, i]
b = r4of(p, W); OLD = {f'x{k}' for k in '2404 2405 2409 2410 2412 2502 2504 2506 2511 2601 2603 2604'.split()}; Y23, A24 = 19358, 19814      # 1 Jan 2023, 1 Apr 2024
def load(v):
    os.environ['CURVES'] = f'r98:Nqs20gs{v}'; return cb.curves()
def daily(cv, kb, sets=None):
    out = {}; per = {}
    for (s, off, t, x) in cv:
        if sets is not None and s not in sets: continue
        i = (t - p.t0) // H4 - 1; ok = (i >= 0) & (i < p.D * 6); assert ok.mean() > .9, (s, ok.mean()); d = (t[ok] - 1) // 86400000; y = .7 * x[ok] + kb * b[i[ok]]
        for q in np.unique(d): out.setdefault(int(q), []).append(np.prod(1 + y[d == q]) - 1)
        per[s] = cb.stat(t[ok], y)[:3]
    D = np.array(sorted(out)); return D, np.array([np.mean(out[q]) for q in D]), per
dd = lambda r: (1 - np.cumprod(1 + r) / np.maximum.accumulate(np.r_[1, np.cumprod(1 + r)])[1:]).max() * 100; tt = lambda v: v.mean() / v.std(ddof=1) * len(v) ** .5; shp = lambda v: v.mean() / v.std() * 365 ** .5
if __name__ == '__main__':
    base = load(''); names = [s for s, *_ in base]; fresh = {s for s in names if s not in OLD}; print(len(names), 'dönem,', len(fresh), 'yeni')
    for kb, title in ((.5, 'bütün bot'), (0, 'yalnız sinyaller')):
        D, a, pa = daily(base, kb); fr = np.isin(D, daily(base, kb, fresh)[0]); P = {'yeni 24': fr, 'eski 12': ~fr, '2021–22': D < Y23, '2023–Mar 24': (D >= Y23) & (D < A24), 'Nis 24+': D >= A24, 'hepsi': D > 0}; print(f'{title}: {len(D)} gün')
        print('  geniş liste     ', ' · '.join(f'{k} {a[m].mean() * 5500:+.2f} / {shp(a[m]):.2f}' for k, m in P.items()), f'· en büyük düşüş {dd(a):.1f} · dönem içi {np.mean([x[1] for x in pa.values()]):.2f}')
        for v in ('u100', 'u75', 'u60', 'u45'):
            _, c, pc = daily(load(v), kb); assert len(c) == len(a); e = c - a
            print(f'  ilk {v[1:]:>3s}          ', ' · '.join(f'{k} {c[m].mean() * 5500:+.2f} / {shp(c[m]):.2f}' for k, m in P.items()), f'· en büyük düşüş {dd(c):.1f} · dönem içi {np.mean([x[1] for x in pc.values()]):.2f}')
            print(f'      fark          ', ' · '.join(f'{k} {e[m].mean() * 5500:+.2f} (t {tt(e[m]):+.1f}) / {shp(c[m]) - shp(a[m]):+.2f}' for k, m in P.items()), f'· iyi {sum(pc[s][0] > pa[s][0] for s in pa)}/{len(pa)} · en kötü gün {a.min() * 100:.1f} → {c.min() * 100:.1f}')
