# Black's formula with a table for the normal distribution (no scipy here); F = K units, v = volatility a year, T = years, cp = +1 call / −1 put
import numpy as np, math
_x = np.linspace(-9, 9, 180001); _n = np.array([0.5 * math.erfc(-x / math.sqrt(2)) for x in _x]); N = lambda x: np.interp(x, _x, _n)
def price(F, K, v, T, cp):
    s = np.maximum(v * np.sqrt(T), 1e-9); d1 = np.log(F / K) / s + s / 2; return cp * (F * N(cp * d1) - K * N(cp * (d1 - s)))
def delta(F, K, v, T, cp):
    s = np.maximum(v * np.sqrt(T), 1e-9); return cp * N(cp * (np.log(F / K) / s + s / 2))
mills = lambda z: N(-z) / np.maximum(np.exp(-z * z / 2) / 2.5066282746, 1e-30)
def implied(P, F, K, T, cp, n=40):
    lo, hi = np.full(P.shape, .03), np.full(P.shape, 6.0); bad = (P <= price(F, K, lo, T, cp)) | (P >= price(F, K, hi, T, cp))
    for _ in range(n):
        m = np.sqrt(lo * hi); up = price(F, K, m, T, cp) < P; lo = np.where(up, m, lo); hi = np.where(up, hi, m)
    v = np.sqrt(lo * hi); v[bad] = np.nan; return v
Z = np.arange(-2.5, 2.51, .25); phi = lambda q: np.sqrt(1 + q * q) - 1
def curve(Y, S, K, cp, side, T):
    # volatility of a contract from rows of yuzey_<coin>.npz: [expiry, hour, half life, s, a, b−, b+, g, d, weight, 21 slow corrections]; the carry's share depends on the volatility itself → a few rounds
    x = np.log(K / S) / np.sqrt(T); u = x / .5; f = phi(u); base = Y[..., 3] + Y[..., 4] * u + np.where(u < 0, Y[..., 5], Y[..., 6]) * f; v = np.maximum(base, .05)
    for _ in range(4): v = np.maximum(base + Y[..., 7] * cp * mills(np.abs(x) / v) * np.sqrt(T), .05)
    i = np.clip((x / np.maximum(Y[..., 3], .05) - Z[0]) / .25, 0, len(Z) - 1.0001); k = i.astype(int); w = i - k; R = Y[..., 10:]; c = np.take_along_axis(R, k[..., None], -1)[..., 0] * (1 - w) + np.take_along_axis(R, k[..., None] + 1, -1)[..., 0] * w
    return np.maximum((v + side * Y[..., 8]) * (1 + c), .05)
if __name__ == '__main__':
    F, K, v, T = 100., np.array([80., 95, 100, 110, 150]), .55, 7 / 365
    from statistics import NormalDist; q = NormalDist().cdf; s = v * T ** .5; ref = [F * q(math.log(F / k) / s + s / 2) - k * q(math.log(F / k) / s - s / 2) for k in K]; p = price(F, K, v, T, 1); assert np.allclose(p, ref, atol=1e-7), (p, ref)
    assert np.allclose(price(F, K, v, T, 1) - price(F, K, v, T, -1), F - K, atol=1e-7); w = implied(price(F, K, v, T, np.where(K > F, 1, -1)), np.full(5, F), K, np.full(5, T), np.where(K > F, 1, -1)); assert np.allclose(w[1:4], .55, atol=1e-5), w; print('formül doğru', np.round(w, 4))
