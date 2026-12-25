# third check, before any result is printed: the prices of the legs the rule opened and closed against real trades of the same strike within an hour (moved to the same moment by their volatility)
import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); import numpy as np, bs, kural as k, gercek as g
HR = k.HR
for c in ('BTC', 'ETH'):
    m = g.market(c); P = np.load(f'{g.O}/iv_{c}.npz')['p']; key = np.round(P[:, 0] / HR) * 1e7 + P[:, 2]; o = np.lexsort((P[:, 10], key)); P, key = P[o], key[o]; Z = {'aç sat': [], 'aç al': [], 'kapa geri al': [], 'kapa sat': []}; same = {x: [] for x in Z}; dpnl, tot = [], 0
    for dl in (.15, .25):
        T, _ = k.run(m, g.H1, g.H2, {**k.RULE, 'delta': dl})
        for p in T:
            for when, h, px in (('aç', p['h'], p['op']), ('kapa', p['end'], p['cl'])):
                if px is None or p['why'] == 'vade doldu' and when == 'kapa': continue
                s, t = m.S[h - m.h0], (p['E'] / HR - h) / 8760; diff, seen = 0., 0
                for (K, cp, sd), q in zip(p['legs'], px):
                    side = sd if when == 'aç' else -sd; tot += 1; nm = {('aç', -1): 'aç sat', ('aç', 1): 'aç al', ('kapa', 1): 'kapa geri al', ('kapa', -1): 'kapa sat'}[(when, side)]
                    kk = round(p['E'] / HR) * 1e7 + K; a, b = np.searchsorted(key, kk), np.searchsorted(key, kk, side='right'); X = P[a:b]; X = X[np.abs(X[:, 10] - h * HR) <= HR]
                    if len(X) > 1 and (X[:, 3] == cp).any(): X = X[X[:, 3] == cp]
                    if not len(X): continue
                    mid = m.quote(p['E'], h, K, cp, 0, 1.)[2][0]; w = X[np.argsort(np.abs(X[:, 10] - h * HR))[:5]]; r = np.median(bs.price(s, K, w[:, 5], t, cp)); Z[nm].append((mid / r - 1, r / s)); diff -= side * (r - mid); seen += 1        # buying dearer than the middle price costs, selling dearer earns
                    y = X[X[:, 4] == side]
                    if len(y): y = y[np.argsort(np.abs(y[:, 10] - h * HR))[:5]]; same[nm].append(q / np.median(bs.price(s, K, y[:, 5], t, cp)) - 1)
                if seen >= 3: dpnl.append((0 if when == 'aç' else 1 if p['why'] == 'kâr al' else 2, seen, diff / p['max']))       # what the model's middle prices cost or gave us in this trade, compared with the real trades
    print(f'== {c}: bacakların %{sum(len(v) for v in Z.values()) / tot * 100:.0f}\'inde aynı saat içinde gerçek işlem var ({tot} bacak)')
    for nm, v in Z.items():
        v = np.array(v); e = v[:, 0]; big = v[:, 1] > .0008; print(f'  {nm:12s}: eğrinin ortası / gerçek işlem: ortanca {np.median(e) * 100:+.1f}% · |fark| {np.median(np.abs(e)) * 100:.1f}% · ortalama fark {np.mean(np.clip(e[big], -.5, .5)) * 100:+.1f}% ({len(e)}) · bizim fiyatımız (makaslı) / aynı yöndeki işlem: ortanca {np.median(same[nm]) * 100:+.1f}% ({len(same[nm])})')
    d = np.array(dpnl)
    for q, nm in enumerate(('açılış', 'kâr al', 'zarar durdur')):
        for n in (3, 4):
            x = d[(d[:, 0] == q) & (d[:, 1] >= n), 2]; print(f'  {nm}, en az {n} bacağı bulunan {len(x)}: gerçek işlem fiyatlarıyla (makassız) sonuç modelden {x.mean() * 100:+.2f}% ± {x.std() / max(len(x), 1) ** .5 * 100:.2f} (ortanca {np.median(x) * 100:+.2f}) en büyük zararın')
