# implied volatility of every trade (out of the money or close to it, up to 36 days), then cells: expiry × hour × strike × type × side
import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); import numpy as np, bs, time
from concurrent.futures import ProcessPoolExecutor
O = __import__('os').environ['SCRATCH'] + '/r92'; K5 = np.load(f'{O}/mum5.npz'); HR = 3600000; YR = 365 * 864e5; IX = np.load(f'{O}/endeks.npz'); A = {}
def usd(c):
    # futures price every 5 minutes, moved onto OKX's own dollar index (their ratio at every full hour, in between a straight line)
    k = K5[c][:, :2].copy(); g = {int(t): o for t, o in k}; x = [(t, o / g[int(t)]) for t, o in IX[c][:, :2] if int(t) in g]; x = np.array(x); k[:, 1] *= np.interp(k[:, 0], x[:, 0], x[:, 1]); return k[k[:, 0] >= x[0, 0]]
CK = {c: usd(c) for c in ('BTC', 'ETH')}
def part(a):
    c, i, j = a; X = A[c][i:j]; k = CK[c]; q = (X[:, 0] - k[0, 0]) / 3e5; n = q.astype(int); ok = n < len(k) - 1; X, q, n = X[ok], q[ok], n[ok]; F = k[n, 1] + (k[n + 1, 1] - k[n, 1]) * (q - n)
    t, E, K, cp, sd, p, sz = X.T; L = (E - t) / 864e5; m = (L > .02) & (L < 36) & np.where(cp > 0, K >= F * .995, K <= F * 1.005) & (p >= .0002); t, E, K, cp, sd, p, sz, F, L = (y[m] for y in (t, E, K, cp, sd, p, sz, F, L)); T = L / 365
    v = bs.implied(p * F, F, K, T, cp); g = np.isfinite(v) & (v < 4) & (v > .08); x = np.log(K / F) / np.sqrt(T)
    return np.c_[E, t // HR, K, cp, sd, v, x, sz, p, F, t][g], len(X), int(m.sum()), int(g.sum())
def cells(R):
    o = np.lexsort((R[:, 4], R[:, 3], R[:, 2], R[:, 1], R[:, 0])); R = R[o]; k = R[:, :5]; s = np.r_[0, np.flatnonzero((np.diff(k, axis=0) != 0).any(1)) + 1]; w = np.sqrt(R[:, 7]); add = lambda y: np.add.reduceat(y, s); W = add(w); n = np.diff(np.r_[s, len(R)])
    return np.c_[R[s, :5], add(w * R[:, 5]) / W, add(w * R[:, 6]) / W, np.minimum(np.sqrt(n), 4), n]
if __name__ == '__main__':
    for c in ('BTC', 'ETH'):
        t0 = time.time(); A[c] = np.load(f'{O}/isl_{c}.npz')['a']; n = len(A[c]); e = np.linspace(0, n, 33).astype(int)
        with ProcessPoolExecutor(4) as ex: R = list(ex.map(part, [(c, a, b) for a, b in zip(e, e[1:])]))
        P = np.concatenate([r[0] for r in R]); C = cells(P); np.savez(f'{O}/iv_{c}.npz', p=P.astype(np.float64)); np.savez(f'{O}/hucre_{c}.npz', c=C); A.pop(c)
        print(c, n, 'işlem →', sum(r[2] for r in R), 'uygun →', len(P), 'oynaklığı bulunan →', len(C), 'hücre ·', len(np.unique(C[:, 0])), 'vade ·', round(time.time() - t0), 'sn', flush=True)
