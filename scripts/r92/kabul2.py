# second source: the exchange's own mark prices of the 25 Dec 2026 expiry (4-hour bars) against the curve built from trades. No strategy result here.
import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); import numpy as np, bs, glob, json, os, datetime as D
O = __import__('os').environ['SCRATCH'] + '/r92'; HR = 3600000; K5 = np.load(f'{O}/mum5.npz')
for c in ('BTC', 'ETH'):
    Y = np.load(f'{O}/yuzey_{c}.npz')['y']; E = int(D.datetime(2026, 12, 25, 8, tzinfo=D.timezone.utc).timestamp() * 1000); Y = Y[Y[:, 0] == E]; row = {int(r[1]): r for r in Y}; k = K5[c]; px = {int(t): o for t, o in np.load(f"{O}/endeks.npz")[c][-3000:, :2]}; R = []
    for f in glob.glob(f'{O}/gec4/{c}-USD-261225-*.json'):
        n = os.path.basename(f)[:-5].split('-'); K, cp = float(n[3]), 1 if n[4] == 'C' else -1
        for t, op, cl in json.load(open(f)):
            if t % HR or t // HR not in row or t not in px: continue
            S, T = px[t], (E - t) / 864e5
            if T < .5 or T > 36 or op <= 0: continue
            y = row[t // HR]; v = bs.curve(y[None], np.array([S]), K, cp, 0, T / 365)[0]; p = bs.price(S, K, v, T / 365, cp) / S; R.append((T, abs(bs.delta(S, K, v, T / 365, cp)), op, p, cp, t))
    R = np.array(R, float); e = R[:, 3] / R[:, 2] - 1; print(f'== {c}: {len(R)} gösterge fiyatı')
    for a, b in ((2, 12), (2, 5), (5, 8), (8, 12), (12, 20), (20, 35)):
        for da, db in ((.1, .3), (.03, .1), (.3, .6)):
            m = (R[:, 0] > a) & (R[:, 0] < b) & (R[:, 1] > da) & (R[:, 1] < db) & (R[:, 2] > .0008)
            if m.sum(): print(f'  {a:2d}-{b:2d} gün, delta {da:.2f}-{db:.2f}: n {m.sum():4d} · ortanca |fark| {np.median(np.abs(e[m])) * 100:4.1f}% · yan {np.median(e[m]) * 100:+5.1f}% (alım {np.median(e[m & (R[:, 4] > 0)]) * 100 if (m & (R[:, 4] > 0)).any() else float("nan"):+.1f}, satım {np.median(e[m & (R[:, 4] < 0)]) * 100 if (m & (R[:, 4] < 0)).any() else float("nan"):+.1f})')
