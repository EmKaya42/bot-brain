# the neighbours named in the hypothesis: delta × term × wings × exits × filter, BTC and ETH in equal parts; entry looked for every 3 hours
import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); import numpy as np, kural as k, gercek as g, itertools, time
from concurrent.futures import ProcessPoolExecutor
D1, DM, D2 = g.H1 // 24, g.HM // 24, g.H2 // 24 - 1; sh = lambda x: x.mean() / x.std() * 365 ** .5 if x.std() > 0 else float('nan'); M = {}
def one(a):
    c, R = a
    if c not in M: M[c] = g.market(c)
    t, s = k.run(M[c], g.H1, g.H2, {**k.RULE, **R}, retry=3); return k.daily(t, D1, D2), len(t), float(np.mean([p['pnl'] / p['max'] for p in t])) if t else 0.
TERM = {'7': dict(days=(4, 11.5), aim=7), '14': dict(days=(9, 20), aim=14), '30': dict(days=(22, 35.9), aim=30)}
if __name__ == '__main__':
    t0 = time.time(); V = [(d, t, w, x, f) for d, t, w, x, f in itertools.product((.10, .15, .25, .35), TERM, (.05, .10), (1, 0), (1, 0))]; J = [(c, {'delta': d, 'wing': w, **TERM[t], **({} if x else dict(tp=9., sl=99.)), **({} if f else dict(vrp=0.))}) for d, t, w, x, f in V for c in ('BTC', 'ETH')]; J += [(c, {'delta': d, 'cost': z}) for z in (0., 2.) for d in (.15, .25) for c in ('BTC', 'ETH')]
    with ProcessPoolExecutor(4) as ex: r = list(ex.map(one, J, chunksize=4))
    A = [(v, (r[2 * i][0] + r[2 * i + 1][0]) / 2, r[2 * i], r[2 * i + 1]) for i, v in enumerate(V)]; S = [sh(a[1]) for a in A]; ok = [s for s in S if s == s]; print(len(ok), 'komşu (hiç işlem açamayan', len(S) - len(ok), 'ayar sayılmadı) · artı', sum(s > 0 for s in ok), '· en iyi', round(max(ok), 2), 'ortanca', round(float(np.median(ok)), 2))
    for q, s in sorted(((a, s) for a, s in zip(A, S) if s == s), key=lambda z: -z[1])[:12]: v, d, b, e = q; print(f'  Δ{v[0]:.2f} {v[1]:>2s} gün koruma %{v[2] * 100:.0f} {"çıkışlı" if v[3] else "vadeye"} {"süzgeçli" if v[4] else "süzgeçsiz"}: Sharpe {s:+.2f} (ilk {sh(d[:DM - D1]):+.2f} son {sh(d[DM - D1:]):+.2f}) · işlem başına BTC {b[2] * 100:+.1f}% ({b[1]}) ETH {e[2] * 100:+.1f}% ({e[1]})')
    for nm, j in (('delta', 0), ('gün', 1), ('koruma', 2), ('çıkış', 3), ('süzgeç', 4)): print('  ' + nm, {str(u): round(float(np.mean([s for v, s in zip(V, S) if v[j] == u and s == s])), 2) for u in dict.fromkeys(v[j] for v in V)})
    for i, z in enumerate((0, 2)): q = r[2 * len(V) + 4 * i:][:4]; m = sum(x[0] for x in q) / 4; print(f'  canlı kural, masraf × {z}: Sharpe {sh(m):+.2f} · işlem başına ' + ' '.join(f'{x[2] * 100:+.1f}%' for x in q))
    print(round(time.time() - t0), 'sn')
