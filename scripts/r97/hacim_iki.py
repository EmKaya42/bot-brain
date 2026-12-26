# how alike are "the 60 most traded coins" on the exchange the bot uses (OKX) and on the one the tests use (Binance)? Daily volumes of both, coins that both list
import os, sys, io, contextlib, warnings, numpy as np; warnings.filterwarnings('ignore'); S0 = os.environ['SCRATCH']; sys.path.insert(0, S0 + '/r65'); os.chdir(S0 + '/r65')
with contextlib.redirect_stdout(io.StringIO()):
    from t66 import *
i = [k for k, n in enumerate(onm) if MAP[n]]; j = [IDX[MAP[onm[k]]] for k in i]; L = min(o.D, p.D - sh); VO, VB = o.Vd[:L][:, i], p.Vd[sh:sh + L][:, j]; both = o.alive[:L][:, i] & p.alive[sh:sh + L][:, j]; day = o.day[:L]
print('iki borsada da olan coin (son gün)', int(both[-3].sum()), '· OKX toplam', int(o.alive[L - 3].sum()))
for a, b in (('2023-03-01', '2024-01-01'), ('2024-01-01', '2025-01-01'), ('2025-01-01', '2026-01-01'), ('2026-01-01', '2026-12-20')):
    out = []
    for d in np.flatnonzero((day >= np.datetime64(a)) & (day < np.datetime64(b)))[::7]:
        k = np.flatnonzero(both[d] & (VO[d] > 0) & (VB[d] > 0)); vo, vb = VO[d, k], VB[d, k]; ro, rb = np.argsort(np.argsort(-vo)), np.argsort(np.argsort(-vb)); out.append((len(k), ((ro < 60) & (rb < 60)).sum(), ((ro < 60) & (rb >= 100)).sum(), np.corrcoef(ro, rb)[0, 1], np.sort(vo)[::-1][59] / 1e6, np.sort(vb)[::-1][59] / 1e6))
    m = np.array(out, float).mean(0); print(a[:4], f'ortak coin {m[0]:.0f} · ilk 60ların ortağı {m[1]:.0f} · OKX ilk 60ta olup Binance 100 dışı {m[2]:.1f} · sıra ilişkisi {m[3]:.2f} · 60. coinin günlük hacmi OKX {m[4]:.1f} M$, Binance {m[5]:.1f} M$')
