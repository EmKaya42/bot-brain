# the real market for kural.py: OKX's index, curves from its real option trades, strikes that had already traded, settlement = mean of the last 30 minutes
import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); import numpy as np, bs, kural as k, iv, datetime as D, os, pickle
O, HR, DAY = iv.O, k.HR, k.DAY; hour = lambda *a: int(D.datetime(*a, tzinfo=D.timezone.utc).timestamp() // 3600); H1, HM, H2 = hour(2023, 1, 8), hour(2025, 1, 1), hour(2026, 12, 24, 16)
def market(c):
    f = f'{O}/pazar_{c}.pkl'
    if os.path.exists(f) and os.path.getmtime(f) > os.path.getmtime(f'{O}/yuzey_{c}.npz'): return pickle.load(open(f, 'rb'))
    ix = iv.IX[c]; h0 = int(ix[0, 0] // HR); assert (np.diff(ix[:, 0]) == HR).all(); S = ix[:, 1]; ck = iv.CK[c]; at = {int(t): o for t, o in ck}; Y = np.load(f'{O}/yuzey_{c}.npz')['y']; Y = Y[np.lexsort((Y[:, 1], Y[:, 0]))]; rows, st, se = {}, {}, {}
    e = np.r_[0, np.flatnonzero(np.diff(Y[:, 0]) != 0) + 1, len(Y)]
    for a, b in zip(e, e[1:]):
        y = Y[a:b]; E, f0 = int(y[0, 0]), int(y[0, 1]); n = int(E // HR) - f0
        if n < 1: continue
        i = np.searchsorted(y[:, 1], np.arange(f0, f0 + n), side='right') - 1; rows[E] = (f0, y[i])
        q = [at.get(E - 1800000 + j * 300000, np.nan) for j in range(7)]; se[E] = (q[0] / 2 + sum(q[1:6]) + q[6] / 2) / 6
    A = np.load(f'{O}/isl_{c}.npz')['a'][:, :4]; key = np.round(A[:, 1] / HR) * 1e8 + A[:, 2] * 10 + (A[:, 3] > 0); u, i = np.unique(key, return_index=True); G = A[i]; G = G[np.lexsort((G[:, 2], G[:, 1]))]; e = np.r_[0, np.flatnonzero(np.diff(G[:, 1]) != 0) + 1, len(G)]
    for a, b in zip(e, e[1:]):
        g = G[a:b]; Ks = np.unique(g[:, 2]); fc, fp = np.full(len(Ks), 1e12), np.full(len(Ks), 1e12); j = np.searchsorted(Ks, g[:, 2]); m = g[:, 3] > 0; fc[j[m]] = g[m, 0] // HR; fp[j[~m]] = g[~m, 0] // HR; st[int(g[0, 1])] = (Ks, fc, fp)
    m = k.Market(S, np.exp(np.zeros(20)), {E: r for E, r in rows.items() if E in st}, st, se, h0); d0 = h0 * HR // DAY; K5 = iv.K5[c]; o = K5[::288, 1]; d5 = int(K5[0, 0] // DAY); lr = np.diff(np.log(o)); m.rv = np.array([lr[D_ - d5 - 14:D_ - d5].std(ddof=1) * 365 ** .5 for D_ in range(d0, d5 + len(o))]); pickle.dump(m, open(f, 'wb')); return m
if __name__ == '__main__':
    import subprocess, json, time
    for c in ('BTC', 'ETH'):
        t0 = time.time(); m = market(c); print(c, len(m.rows), 'vade ·', len(m.S), 'saat ·', round(time.time() - t0, 1), 'sn · bugünkü 14 günlük oynaklık', round(m.rv[-1] * 100, 1))
        j = json.loads(subprocess.run(['curl', '-s', '--max-time', '20', f'https://www.okx.com/api/v5/public/delivery-exercise-history?instType=OPTION&instFamily={c}-USD&limit=100'], capture_output=True, text=True).stdout)['data']; d = []
        for g in j:
            E = int(g['ts']); p = [float(x['px']) for x in g['details'] if float(x['px']) > 0]
            if p and np.isfinite(m.settle.get(E, np.nan)): d.append((m.settle[E] / p[0] - 1) * 1e4)
        print('  kapanış fiyatı borsanınkiyle:', len(d), 'vade · ortanca |fark|', round(float(np.median(np.abs(d))), 1), 'bp · en çok', round(float(np.max(np.abs(d))), 1), 'bp')
        R = {**k.RULE}; w = hour(2024, 3, 6, 12); p, why = k.choose(m, w, R); print('  örnek 6 Mar 2024 12:00:', {x: (round(float(y), 4) if isinstance(y, (float, np.floating)) else y) for x, y in p.items() if x not in ('legs', 'op')} if p else why, p and [(float(a), b, s) for a, b, s in p['legs']], p and [round(float(x), 1) for x in p['op']])
