# A: were options dear? at-the-money volatility of an expiry d days before it ↔ what the price then really did until the expiry (hourly returns, and close to close)
import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); import numpy as np, bs, kural as k, gercek as g
HR = k.HR
for c in ('BTC', 'ETH'):
    m = g.market(c); lr = np.r_[0, np.diff(np.log(m.S))]; cs = np.cumsum(lr ** 2); print('==', c)
    for d, step in ((2.5, 1), (5, 7), (7, 7), (14, 7), (28, 28)):
        R = []
        for E in m.E:
            he = int(E // HR); h = he - int(d * 24); wk = (he // 24 + 3) % 7
            if step >= 7 and wk != 4 or h < g.H1 or he > g.H2 - 1: continue        # fridays only for the weekly ones
            f, A = m.rows[E]
            if h < f: continue
            y = A[h - f]; s = m.S[h - m.h0]; T = d / 365; v = np.mean([bs.curve(y[None], np.array([s]), np.array([s]), cp, 0, np.array([T]))[0] for cp in (1, -1)]); i, j = h - m.h0, he - m.h0; rv = np.sqrt((cs[j] - cs[i]) / (j - i) * 8760); st = bs.price(s, s, v, T, 1) + bs.price(s, s, v, T, -1); P = m.settle[E]; R.append((h, v, rv, (st - abs(P - s)) / s, st / s))
        R = np.array(R)
        if len(R) < 20: print(d, 'gün: az', len(R)); continue
        yr = (R[:, 0] * HR).astype('datetime64[ms]').astype('datetime64[Y]').astype(int) + 1970; x = R[:, 1] - R[:, 2]; o = max(1, int(np.ceil(d / (7 if step >= 7 else 1)))); t = lambda z: z.mean() / z.std() * (len(z) / o) ** .5
        print(f'  {d:4.1f} gün önce ({len(R)} vade): satılan oynaklık {R[:, 1].mean() * 100:.1f} · gerçekleşen {R[:, 2].mean() * 100:.1f} · fark {x.mean() * 100:+.1f} puan (ortanca {np.median(x) * 100:+.1f}, t {t(x):+.1f}, artı %{(x > 0).mean() * 100:.0f}) · varyans oranı {np.sqrt((R[:, 2] ** 2).mean() / (R[:, 1] ** 2).mean()):.2f} · straddle satışı masrafsız {R[:, 3].mean() / R[:, 4].mean() * 100:+.1f}% primin (t {t(R[:, 3] / R[:, 4]):+.1f}) · yıllar ' + ' '.join(f'{q}:{x[yr == q].mean() * 100:+.1f}/{(R[yr == q, 3] / R[yr == q, 4]).mean() * 100:+.0f}%' for q in range(2023, 2027)))
