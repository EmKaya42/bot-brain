# the live book "yon" on the past: a 0.40-delta option ~10 days out bought with each BTC / ETH trade of the bot's rules, sold when that trade closes, at +100% or a day before expiry
import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); import numpy as np, bs, kural as k, gercek as g, json, glob, os
HR = k.HR; R = k.RULE; M = {c: g.market(c) for c in ('BTC', 'ETH')}; seen, out = set(), []
for f in sorted(glob.glob(__import__('os').environ['SCRATCH'] + '/bt/bn/trades_*_Nqs20.json')):
    for t in json.load(open(f)):
        if t['coin'] not in M or (t['coin'], t['openedAt'], t['dir']) in seen: continue
        seen.add((t['coin'], t['openedAt'], t['dir'])); m = M[t['coin']]; h = int(np.ceil(t['openedAt'] / HR)); hc = max(h + 1, int(np.ceil(t['t'] / HR)))
        if h < g.H1 or hc >= g.H2: continue
        L = m.E / HR / 24 - h / 24; o = np.flatnonzero((L >= 7) & (L <= 16))
        if not len(o): continue
        E = m.E[o[np.argmin(np.abs(L[o] - 10))]]; y = m.row(E, h); cp = 1 if t['dir'] == 'LONG' else -1; Ks, fc, fp = m.strikes[E]; Ks = Ks[(fc if cp > 0 else fp) < h]
        if y is None or not len(Ks): continue
        S0 = m.S[h - m.h0]; T = (E / HR - h) / 8760; v = bs.curve(np.repeat(y[None], len(Ks), 0), np.full(len(Ks), S0), Ks, cp, 0, np.full(len(Ks), T)); K = Ks[np.argmin(np.abs(np.abs(bs.delta(S0, Ks, v, T, cp)) - .4))]; ask = m.quote(E, h, K, cp, 1, 1.)[0][0]; n = np.arange(h + 1, min(hc, int(E // HR) - 24) + 1); bid, _, mid, s = m.quote(E, n, K, cp, -1, 1.); z = np.flatnonzero(bid - ask >= ask); i = z[0] if len(z) else len(n) - 1; fee = k.legfee(S0, ask, R) + k.legfee(s[i], bid[i], R); m0 = m.quote(E, h, K, cp, 0, 1.)[0][0]
        out.append((h, cp, (bid[i] - ask - fee) / ask, (mid[i] - m0) / m0, t['R'], t['coin'] == 'ETH', (n[i] - h) / 24))
a = np.array(out); yr = (a[:, 0] * HR).astype('datetime64[ms]').astype('datetime64[Y]').astype(int) + 1970; print(len(a), 'işlem')
for nm, q in (('SHORT → satım opsiyonu', a[:, 1] < 0), ('LONG → alım opsiyonu', a[:, 1] > 0)):
    x = a[q]; t = lambda v: v.mean() / v.std() * len(v) ** .5; print(f'{nm}: {len(x)} işlem · ödenen primin {x[:, 2].mean() * 100:+.1f}%\'i (ortanca {np.median(x[:, 2]) * 100:+.1f}, t {t(x[:, 2]):+.1f}, kazanan %{(x[:, 2] > 0).mean() * 100:.0f}) · masrafsız {x[:, 3].mean() * 100:+.1f}% (t {t(x[:, 3]):+.1f}) · aynı işlemlerin vadelideki sonucu {x[:, 4].mean():+.3f}R (t {t(x[:, 4]):+.1f}) · süre ortanca {np.median(x[:, 6]):.1f} gün · yıllar ' + ' '.join(f'{y}:{x[yr[q] == y, 2].mean() * 100:+.0f}%({(yr[q] == y).sum()})' for y in range(2023, 2027) if (yr[q] == y).any()))
