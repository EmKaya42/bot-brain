# Research 99: conditions A – E of hipotez99.md. Wide lists (36 date ranges + 3 never seen ones), the live rules with money flow, signals at live size (x 0.7) + basket x 0.5, every calendar day once
# usage: SCRATCH=<scratchpad> python3 -W ignore t99.py [result folder] [prefix] [job list]
import os, sys, numpy as np; S0 = os.environ['SCRATCH']; sys.path.insert(0, S0 + '/r97'); DIR, PRE, JL = (sys.argv[1:] + ['r99', 'Pq', S0 + '/bt/r99_jobs7.txt'][len(sys.argv) - 1:])[:3]
from t98 import *
NEW = {'x2606', 'x2608', 'x2610'}
def get(v): os.environ['CURVES'] = f'{DIR}:{PRE}s20gs{v}'; os.environ['CURVEJOBS'] = JL; return cb.curves()
def boot(a, c, B=20, N=4000):   # stationary block bootstrap of the paired days: chance that the short list has the higher Sharpe
    r = np.random.default_rng(99); n = len(a); k = 0
    for _ in range(N):
        s = np.where(r.random(n) < 1 / B, r.integers(0, n, n), -1); s[0] = r.integers(n) if s[0] < 0 else s[0]; q = np.flatnonzero(s >= 0); i = (s[q][np.searchsorted(q, np.arange(n), side='right') - 1] + np.arange(n) - q[np.searchsorted(q, np.arange(n), side='right') - 1]) % n; k += shp(c[i]) > shp(a[i])
    return k / N
base = get(''); sets = [s for s, *_ in base]; have = NEW & set(sets); print(len(sets), 'dönem · hiç bakılmamış', sorted(have)); OK = {}
for kb, title in ((.5, 'bütün bot'), (0, 'yalnız sinyaller')):
    D, a, pa = daily(base, kb); fr = np.isin(D, daily(base, kb, have)[0]) if have else D < 0; P = {'2021–22': D < Y23, '2023–Mar 24': (D >= Y23) & (D < A24), 'Nis 24+': D >= A24, 'yeni günler': fr, 'hepsi': D > 0}; P = {k: m for k, m in P.items() if m.any()}
    say = lambda n, c, pc: print(f'  {n:12s}', ' · '.join(f'{k} {c[m].mean() * 5500:+.2f}/{shp(c[m]):.2f}/{dd(c[m]):.0f}' for k, m in P.items()), f'· dönem içi {np.mean([x[1] for x in pc.values()]):.2f} · kârda {sum(x[0] > 0 for x in pc.values())}/{len(pc)} · en kötü gün {c.min() * 100:.1f}')
    print(f'{title}: {len(D)} gün, yeni {fr.sum()} (ortalama 55 günde / Sharpe / en büyük düşüş)'); say('geniş liste', a, pa)
    for v in ('u100', 'u75', 'u60', 'u45', 'u60d30'):
        _, c, pc = daily(get(v), kb); assert len(c) == len(a); e = c - a; say(v, c, pc); print('      fark    ', ' · '.join(f'{k} {e[m].mean() * 5500:+.2f} (t {tt(e[m]):+.1f}) / {shp(c[m]) - shp(a[m]):+.2f}' for k, m in P.items()), f'· iyi {sum(pc[s][0] > pa[s][0] for s in pa)}/{len(pa)} · Sharpe’ın yüksek olma olasılığı %{boot(a, c) * 100:.0f}')
        if kb: OK[v] = dict(ds={k: shp(c[m]) - shp(a[m]) for k, m in P.items()}, dm={k: e[m].mean() * 5500 for k, m in P.items()}, dd=(dd(a), dd(c)), dn=(dd(a[fr]), dd(c[fr])) if fr.any() else None, inn=(np.mean([x[1] for x in pa.values()]), np.mean([x[1] for x in pc.values()])))
u = OK['u60']; q = [u['ds'][k] for k in ('2021–22', '2023–Mar 24', 'Nis 24+')]
R = {'A': u['ds']['hepsi'] >= .15 and u['dm']['hepsi'] >= -.3, 'B': u['dd'][1] < u['dd'][0] and u['inn'][1] <= .9 * u['inn'][0], 'C': bool(have) and u['dm']['yeni günler'] >= -2 and u['dn'][1] <= u['dn'][0], 'D': sum(x > 0 for x in q) >= 2 and min(q) >= -.25, 'E': all(OK[v]['ds']['hepsi'] > 0 for v in ('u45', 'u75', 'u100', 'u60d30'))}
print('ŞARTLAR (ilk 60, bütün bot):', ' · '.join(f'{k} {"geçti" if x else "KALDI"}' for k, x in R.items()), '→', 'HEPSİ GEÇTİ' if all(R.values()) else 'KALDI')
