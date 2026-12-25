# daily measures of the option market at 00:00 UTC (only trades before it), for hipotez93.md
import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); import numpy as np, bs, kural as k, gercek as g
HR = k.HR; D1, D2 = g.H1 // 24, g.H2 // 24 - 1; Q = np.linspace(-3, 3, 121)
def smile(m, h, days, dl):
    # volatility at the middle and at delta dl on both sides, expiry closest to `days` with a known curve
    L = m.E / HR / 24 - h / 24; lo, hi = {7: (4, 11.5), 14: (9, 20), 28: (20, 36)}[days]; o = np.flatnonzero((L >= lo) & (L <= hi)); o = o[np.argsort(np.abs(L[o] - days))]
    for j in o:
        y = m.row(m.E[j], h)
        if y is None: continue
        T = L[j] / 365; s = m.S[h - m.h0]; K = s * np.exp(Q * y[3] * np.sqrt(T)); Y = np.repeat(y[None], len(K), 0); r = []
        for cp in (1, -1):
            v = bs.curve(Y, np.full(len(K), s), K, cp, 0, np.full(len(K), T)); d = np.abs(bs.delta(s, K, v, T, cp)); o_ = np.argsort(d); r += [np.interp(dl, d[o_], v[o_]), v[60]]
        return (r[1] + r[3]) / 2, r[0], r[2], L[j]
    return (np.nan,) * 4
def flow(c):
    p = np.load(f'{g.O}/iv_{c}.npz')['p']; E, h, K, cp, sd, v, x, sz, px, F, t = p.T; T = np.maximum((E - t) / 864e5 / 365, 1e-5); d = bs.delta(F, K, v, T, cp); day = (t // 864e5).astype(int) - D1; n = D2 - D1 + 2; ok = (day >= -1) & (day < n - 1); net, tot = np.zeros(n), np.zeros(n); np.add.at(net, day[ok] + 1, (sd * d * sz)[ok]); np.add.at(tot, day[ok] + 1, (np.abs(d) * sz)[ok]); return net / np.maximum(tot, 1e-9), tot      # [i] = the 24 h before day D1 + i begins
if __name__ == '__main__':
    out = {}
    for c in ('BTC', 'ETH'):
        m = g.market(c); H = np.arange(D1, D2 + 1) * 24; out[c + '_flow'] = flow(c)[0][:len(H)]; out[c + '_rv'] = m.rv[np.arange(D1, D2 + 1) - m.h0 // 24]; out[c + '_S'] = m.S[H - m.h0]
        for dy in (7, 14, 28):
            for dl in (.15, .25, .35): out[f'{c}_{dy}_{dl}'] = np.array([smile(m, h, dy, dl) for h in H])
        print(c, {q: np.round(np.nanmean(out[f'{c}_{q}_0.25'], 0), 3).tolist() for q in (7, 14, 28)}, 'eksik', {q: int(np.isnan(out[f'{c}_{q}_0.25'][:, 0]).sum()) for q in (7, 14, 28)}, 'akış', round(float(np.mean(out[c + '_flow'])), 3), round(float(np.std(out[c + '_flow'])), 3))
    np.savez(f'{g.O}/olcu.npz', d1=D1, **out)
