# the size factor of hipotez95.md per UTC day, from BTC and ETH daily closes (Binance spot); f[d] is known at 00:00 UTC of day d
import json, numpy as np
S = __import__('os').environ['SCRATCH']; K = .93
P = {c: np.array(json.load(open(f'{S}/r95/ham/{c}_1d.json'))) for c in ('BTC', 'ETH')}; T = P['BTC'][:, 0].astype(int) // 86400000; assert (P['ETH'][:, 0].astype(int) // 86400000 == T).all(); LR = np.stack([np.diff(np.log(P[c][:, 1])) for c in ('BTC', 'ETH')], 1)      # LR[k] = return of day T[k + 1]
def vol(win):          # V[d]: standard deviation of the last `win` finished days before day d, mean of the two coins; index = day number
    out = {}
    for k in range(win, len(LR) + 1): out[int(T[0]) + 1 + k] = LR[k - win:k].std(0, ddof=1).mean() * 365 ** .5       # returns of days … T0 + k, so known at 00:00 of T0 + k + 1
    return out
def rank(V, look):
    d = np.array(sorted(V)); v = np.array([V[x] for x in d]); return {int(d[i]): float(np.mean(v[i - look:i] < v[i])) for i in range(look, len(d))}
def size(win=14, look=180, lo=.5, hi=1.5, k=K): r = rank(vol(win), look); return {d: k * (hi - (hi - lo) * x) for d, x in r.items()}
SET = {'vm': size(), 'vm7': size(win=7), 'vm30': size(win=30), 'vm90': size(look=90), 'vm365': size(look=365), 'vmhalf': size(lo=.75, hi=1.25), 'vmdbl': size(lo=0, hi=2), 'vmdown': {d: min(1, f / K) for d, f in size().items()}}
if __name__ == '__main__':
    json.dump({n: {str(d * 86400000): round(f, 5) for d, f in s.items()} for n, s in SET.items()}, open(f'{S}/r95/boyut.json', 'w')); import datetime as D
    for n, s in SET.items(): d = np.array(sorted(s)); f = np.array([s[x] for x in d]); q = (d >= 18628) & (d < 20809); print(f'{n:7s} {len(d)} gün, ilk {D.date.fromordinal(719163 + int(d[0]))} son {D.date.fromordinal(719163 + int(d[-1]))} · 2021–2026 ortalama {f[q].mean():.3f}, en az {f[q].min():.2f}, en çok {f[q].max():.2f}, günlük değişim ort {np.abs(np.diff(f[q])).mean():.3f} · bugün {f[-1]:.2f}')
    from t94 import vola, rank as rk; a = rk(vola(14, 'ikisi'), 180); b = np.array([1.5 - SET['vm'][18628 + i] / K for i in range(len(a))]); print('94 ile aynı mı: ilişki', round(np.corrcoef(a, b)[0, 1], 5), 'en büyük fark', round(np.abs(a - b).max(), 3), 'ortalama', round(np.abs(a - b).mean(), 4))
