# the rule on made-up markets with a known answer: flat volatility, strikes every 1%, weekly expiries; realised volatility chosen by us
import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); import numpy as np, bs, kural as k
from concurrent.futures import ProcessPoolExecutor
HR, DAY = k.HR, k.DAY
def market(seed, sold, real, weeks):
    r = np.random.default_rng(seed); h0 = 24 * 7 * 2800 + 24; n = weeks * 168; S = 50000 * np.exp(np.r_[0, np.cumsum(r.normal(-real ** 2 / 2 / 8760, real / 8760 ** .5, n))]); pre = 50000 * np.exp(np.cumsum(r.normal(0, real / 365 ** .5, 15)))[::-1]; days = np.r_[pre / pre[-1] * 50000, S[24::24]]; rows, st, se = {}, {}, {}
    for w in range(1, weeks):
        he = h0 + w * 168 + 8; E = he * HR; f = max(h0, he - 14 * 24); y = np.zeros((he - f, 31)); y[:, 0], y[:, 1], y[:, 2], y[:, 3] = E, np.arange(f, he), 2, sold; rows[E] = (f, y); s = S[f - h0]; Ks = np.arange(np.floor(s * .4 / 500) * 500, s * 2, 500.); st[E] = (Ks, np.full(len(Ks), -1), np.full(len(Ks), -1)); se[E] = S[he - h0]
    return k.Market(S, days, rows, st, se, h0), h0, h0 + n - 200
def one(a):
    seed, sold, real, R = a; m, h1, h2 = market(seed, sold, real, 220); t, s = k.run(m, h1, h2, {**k.RULE, **R}); t = [p for p in t if p['why'] != 'hâlâ açık']; T = [(p['E'] / HR - p['h']) / 8760 for p in t]
    exp = [sum(sd * (bs.price(p['S'], K, real, x, cp) - o) for (K, cp, sd), o in zip(p['legs'], p['op'])) / p['max'] for p, x in zip(t, T)]; d = k.daily(t, h1 // 24, h2 // 24)
    return np.array([p['pnl'] / p['max'] for p in t]), np.array(exp), abs(d.sum() - sum(p['pnl'] / p['max'] for p in t)), [p['why'] for p in t], s
if __name__ == '__main__':
    free, hold = dict(cost=0.), dict(tp=9., sl=99., vrp=0.)
    for nm, sold, real, R in (('aynı oynaklık, masrafsız, vade sonuna kadar', .5, .5, {**free, **hold}), ('gerçekleşen %80, masrafsız, vade sonuna kadar', .5, .4, {**free, **hold}), ('aynı oynaklık, masrafsız, çıkışlı', .5, .5, {**free, 'vrp': 0.}), ('aynı oynaklık, masrafsız, çıkışlı + süzgeç', .5, .5, free), ('aynı oynaklık, masraflı, vade sonuna kadar', .5, .5, hold), ('aynı oynaklık, masraflı, çıkışlı', .5, .5, dict(vrp=0.)), ('gerçekleşen %80, masraflı, çıkışlı + süzgeç', .5, .4, {})):
        with ProcessPoolExecutor(4) as ex: r = list(ex.map(one, [(i, sold, real, R) for i in range(24)]))
        x, e = np.concatenate([a[0] for a in r]), np.concatenate([a[1] for a in r]); w = sum((a[3] for a in r), []); import collections; c = collections.Counter(w)
        print(f'{nm}: {len(x)} işlem · sonuç {x.mean() * 100:+.2f}% (± {x.std() / len(x) ** .5 * 100:.2f}) of en büyük zarar · vade sonuna kadar formülün dediği {e.mean() * 100:+.2f}% · günlük toplam farkı en çok {max(a[2] for a in r):.1e} · {dict(c)}', flush=True)
