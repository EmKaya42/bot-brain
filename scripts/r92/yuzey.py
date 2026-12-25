# volatility curve of every expiry at every hour, only from the trades of the hours BEFORE it.
# v = s + a·q + b₋·φ(q) (q<0) + b₊·φ(q) (q>0) + g·cp·M(|z|)·√T (carry of the forward) ± d (taker bought / sold); q = ln(K/S)/√T / 0.5, φ(q) = √(1+q²) − 1;
# on top a slow table of what the curve keeps getting wrong at each distance (z = −2.5 … 2.5), shrunk to zero while there is little of it
import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); import numpy as np, bs, time
from concurrent.futures import ProcessPoolExecutor
O = __import__('os').environ['SCRATCH'] + '/r92'; HR = 3600000; HL = (2, 6, 18, 60); C = {}; P = 6; Z = np.arange(-2.5, 2.51, .25); NEED = float(sys.argv[1]) if len(sys.argv) > 1 else 40.; SLOW = float(sys.argv[2]) if len(sys.argv) > 2 else 24.
phi = lambda q: np.sqrt(1 + q * q) - 1
def acc(q, w, G, y, n):
    M = np.zeros((n, P, P)); V = np.zeros((n, P)); np.add.at(M, q, w[:, None, None] * G[:, :, None] * G[:, None, :]); np.add.at(V, q, w[:, None] * G * y[:, None]); return M, V
def decay(M, V, h):
    l = .5 ** (1 / h); A, B = np.zeros_like(M), np.zeros_like(V); a, b = np.zeros(M.shape[1:]), np.zeros(V.shape[1:])
    for i in range(len(M)): a = a * l + M[i]; b = b * l + V[i]; A[i], B[i] = a, b                      # the state after hour i, used from the start of hour i + 1
    return A, B
def solve(A, B):
    W = A[:, 0, 0]; s = B[:, 0] / np.maximum(W, 1e-9); R = np.zeros_like(A); r = np.zeros_like(B)      # weak prior for the shape
    for j, m, u in ((1, 0 * s, 0 * s + 3.), (2, .22 * s, 0 * s + 3.), (3, .22 * s, 0 * s + 3.), (4, 0 * s + .06, 0 * s + 2.), (5, .01 * s, 0 * s + 4.)): R[:, j, j] = u; r[:, j] = u * m
    ok = W > 0; T = np.full(B.shape, np.nan)
    if ok.any(): T[ok] = np.linalg.solve(A[ok] + R[ok] + np.eye(P) * 1e-9, (B[ok] + r[ok])[:, :, None])[:, :, 0]
    return T, W
def one(a):
    c, i, j = a; X = C[c][i:j]; E = X[0, 0]; h0 = X[0, 1]; n = int(E // HR - h0); q = (X[:, 1] - h0).astype(int); m = q < n; X, q = X[m], q[m]
    if n < 2 or len(X) < 10: return None
    o = np.argsort(q, kind='stable'); X, q = X[o], q[o]; y, x, cp, sd, w = X[:, 5], X[:, 6], X[:, 3], X[:, 4], X[:, 7]; L = np.maximum((E / HR - X[:, 1] - .5) / 24 / 365, 1e-5); u = x / .5; G = np.c_[np.ones(len(x)), u, phi(u) * (u < 0), phi(u) * (u > 0), cp * bs.mills(np.abs(x) / y) * np.sqrt(L), sd]; far = np.abs(x) > 2.6 * y
    T, _ = solve(*decay(*acc(q, np.where(far, 0, w), G, y, n), 6)); fit = (G * np.nan_to_num(T[q])).sum(1); r = y / np.maximum(fit, .05) - 1; g = ~far & (np.abs(r - np.median(r[~far])) < .3) if (~far).any() else ~far
    if g.sum() < 5: return None
    rb = np.where(g, np.minimum(1, .04 / np.maximum(np.abs(r - np.median(r[g])), 1e-6)), 0); w = w * rb; M = acc(q[g], w[g], G[g], y[g], n); out = np.full((n, P + 2), np.nan)
    for h in HL[::-1]:
        T, W = solve(*decay(*M, h)); k = (W >= NEED) if h != 60 else (W >= 6); out[k] = np.c_[np.full(k.sum(), h), T[k], W[k]]
    b = np.r_[np.full((1, P + 2), np.nan), out[:-1]]; use = g & np.isfinite(b[q, 1]); D0, D1 = np.zeros((n, len(Z))), np.zeros((n, len(Z)))                      # what the curve of the hour before got wrong
    cor = np.zeros((n, len(Z)))
    if use.any():
        Q = b[q[use]]; f = np.maximum((G[use] * Q[:, 1:7]).sum(1), .05); e = np.clip(y[use] / f - 1, -.4, .4); z = x[use] / np.maximum(Q[:, 1], .05); Kz = np.maximum(1 - np.abs(z[:, None] - Z[None]) / .3, 0) * w[use][:, None]; qu = q[use]; cut = np.searchsorted(qu, np.arange(n + 1)); l = .5 ** (1 / SLOW); st, N = np.zeros(len(Z)), np.full(len(Z), 8.)
        for i in range(n):
            a_, b_ = cut[i], cut[i + 1]; N = 8 + (N - 8) * l; st = st * (1 - 8 * (1 - l) / N)      # with little new evidence the table slowly forgets
            if b_ > a_: k = Kz[a_:b_]; n1 = k.sum(0); st = st + (k * np.clip(e[a_:b_, None] - st[None], -.06, .06)).sum(0) / (N + n1); N = N + n1
            cor[i] = st
    return np.c_[np.full(n, E), np.arange(n) + h0 + 1, out, cor], int(len(X) - g.sum())
if __name__ == '__main__':
    for c in ('BTC', 'ETH'):
        t0 = time.time(); C[c] = np.load(f'{O}/hucre_{c}.npz')['c']; e = np.r_[0, np.flatnonzero(np.diff(C[c][:, 0]) != 0) + 1, len(C[c])]
        with ProcessPoolExecutor(4) as ex: R = [r for r in ex.map(one, [(c, a, b) for a, b in zip(e, e[1:])], chunksize=16) if r]
        Y = np.concatenate([r[0] for r in R]); Y = Y[np.isfinite(Y[:, 3])]; np.savez(f'{O}/yuzey_{c}.npz', y=Y); print(c, len(R), 'vade', len(Y), 'eğri-saat · kullanılmayan hücre', sum(r[1] for r in R), '/', len(C[c]), '· yarı ömür', {h: int((Y[:, 2] == h).sum()) for h in HL}, round(time.time() - t0), 'sn', flush=True)
