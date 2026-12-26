# where does 2026 differ: the narrow 60-coin lists all rules were tested on (r88/r80, with flow) against the 24-hour 60 of the wide lists (r99), same days
import os, sys, numpy as np; S0 = os.environ['SCRATCH']; sys.path.insert(0, S0 + '/r97'); from t98 import *
def get(d, v, j): os.environ['CURVES'] = f'{d}:{v}'; os.environ['CURVEJOBS'] = j; return cb.curves()
A = get('r99', 'Pqs20gsu60', S0 + '/bt/r99_jobs7.txt'); G = get('r99', 'Pqs20gs', S0 + '/bt/r99_jobs7.txt')
os.environ.pop('CURVEJOBS'); os.environ['CURVES'] = 'r88:Pqs20gs'; B = cb.curves()
da, a, _ = daily(A, .5); db, b, _ = daily(B, .5); dg, g, _ = daily(G, .5); s0 = daily(A, 0)[1]; n0 = daily(B, 0)[1]
com, ia, ib = np.intersect1d(da, db, return_indices=True); Y = com.astype('datetime64[D]').astype('datetime64[Y]').astype(int) + 1970
print(len(da), len(db), 'ortak gün', len(com)); 
for y in np.unique(Y):
    m = Y == y; print(y, m.sum(), 'gün · dar 60 (sınanmış listeler)', f'{b[ib][m].sum() * 100:+.1f}', '· geniş listede 24 saatin 60’ı', f'{a[ia][m].sum() * 100:+.1f}', '· geniş', f'{g[ia][m].sum() * 100:+.1f}', '· fark t', round(tt(a[ia][m] - b[ib][m]), 1))
print('hepsi', f'{b[ib].mean() * 5500:+.2f}/{shp(b[ib]):.2f}/{dd(b[ib]):.1f} ↔ {a[ia].mean() * 5500:+.2f}/{shp(a[ia]):.2f}/{dd(a[ia]):.1f}', 't', round(tt(a[ia] - b[ib]), 1))
m26 = com.astype('datetime64[D]').astype('datetime64[M]'); 
for M in np.unique(m26[Y == 2026]): m = m26 == M; print(M, m.sum(), f'dar {b[ib][m].sum() * 100:+.1f} · 60 {a[ia][m].sum() * 100:+.1f} · geniş {g[ia][m].sum() * 100:+.1f} | yalnız sinyal dar {n0[ib][m].sum() * 100:+.1f} · 60 {s0[ia][m].sum() * 100:+.1f}')
r = ~np.isin(db, da); q = db[r].astype('datetime64[D]'); print('yalnız darda olan günler', r.sum(), q.min(), q.max(), f'{b[r].sum() * 100:+.1f}'); y = q.astype('datetime64[Y]').astype(int) + 1970; print({int(k): (int((y == k).sum()), round(float(b[r][y == k].sum() * 100), 1)) for k in np.unique(y)})
