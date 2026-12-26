# Research 98, information: the 60-coin lists of the month before (h sets, the lists all rules were tested on) against the wide lists on the same days, and the drops per part
import os, sys, numpy as np; S0 = os.environ['SCRATCH']; sys.path.insert(0, S0 + '/r97')
from t98 import *
def loadn():
    os.environ['CURVES'] = 'r98n:Nqs20gs'; os.environ['CURVEJOBS'] = S0 + '/bt/r98n_jobs7.txt'; r = cb.curves(); os.environ['CURVEJOBS'] = J; return r
base = load(''); fresh = {s for s, *_ in base if s not in OLD}
for kb, title in ((.5, 'bütün bot'), (0, 'yalnız sinyaller')):
    D, a, pa = daily(base, kb); fr = np.isin(D, daily(base, kb, fresh)[0]); P = {'yeni 24': fr, 'eski 12': ~fr, '2021–22': D < Y23, '2023–Mar 24': (D >= Y23) & (D < A24), 'Nis 24+': D >= A24, 'hepsi': D > 0}
    X = {'geniş': (a, pa)}; D2, c, pc = daily(loadn(), kb); assert (D2 == D).all(); X['aylık 60 (h)'] = (c, pc)
    for v in ('u100', 'u75', 'u60', 'u45'): X[v] = daily(load(v), kb)[1:]
    print(title, len(D), 'gün')
    for n, (c, pc) in X.items():
        print(f'  {n:13s}', ' · '.join(f'{k} {c[m].mean() * 5500:+.2f}/{shp(c[m]):.2f}/düşüş {dd(c[m]):.0f}' for k, m in P.items()), f'· dönem içi {np.mean([x[1] for x in pc.values()]):.2f} · kârda {sum(x[0] > 0 for x in pc.values())}/36')
    e = X['aylık 60 (h)'][0] - a; print('  aylık 60 − geniş', ' · '.join(f'{k} {e[m].mean() * 5500:+.2f} (t {tt(e[m]):+.1f})' for k, m in P.items()))
    e = X['aylık 60 (h)'][0] - X['u60'][0]; print('  aylık 60 − 24 saatlik 60', ' · '.join(f'{k} {e[m].mean() * 5500:+.2f} (t {tt(e[m]):+.1f})' for k, m in P.items()))
