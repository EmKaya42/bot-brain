# the live condor rule of lib/optbook.js on a market given as: hours H (ms), index S, daily closes, for every expiry the volatility rows by hour, the strikes traded so far, and the settlement price.
# Prices in $ per 1 coin. All decisions at hour h use rows fitted before h and the index at h.
import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); import numpy as np, bs
HR = 3600000; DAY = 86400000
RULE = dict(delta=.15, wing=.05, days=(4, 11.5), aim=7, tp=.5, sl=2., vrp=1., minc=.1, fee=.0003, cap=.125, ex=.0002, cost=1.)
def half(p, d, dmeas):
    # half spread in coin: what the trades paid (dmeas) or the quoted one on 25 Dec 2026 by delta, whichever is larger; at least 0.00015 coin
    q = np.where(d >= .2, .02, np.where(d >= .1, .025, np.where(d >= .05, .03, .05))); return np.maximum(np.maximum(p * q, dmeas), .00015)
class Market:
    def __init__(m, S, daily, rows, strikes, settle, h0):
        m.S, m.h0, m.rows, m.strikes, m.settle = S, h0, rows, strikes, settle      # S[i] = index at hour h0+i · rows[E] = (first hour, array hours × 31) · strikes[E] = (sorted strikes, first hour seen C, first hour seen P) · settle[E]
        lr = np.diff(np.log(daily)); m.rv = np.r_[np.full(14, np.nan), [lr[i - 14:i].std(ddof=1) * 365 ** .5 for i in range(14, len(lr) + 1)]]      # rv[d] = last 14 finished daily returns, known on day d (daily[0] = close of day −1)
        m.E = np.array(sorted(rows))
    def row(m, E, h):
        f, A = m.rows[E]; i = int(h - f); return None if i < 0 or not len(A) else A[min(i, len(A) - 1)]
    def quote(m, E, h, K, cp, side, cost):
        # side +1: we buy (ask), −1: we sell (bid), 0: middle; h may be an array. $ per coin, delta, and the middle in $
        h = np.atleast_1d(h); f, A = m.rows[E]; Y = A[np.clip((h - f).astype(int), 0, len(A) - 1)]; s = m.S[(h - m.h0).astype(int)]; T = np.maximum((E / HR - h) / 8760, 1e-7); v = bs.curve(Y, s, K, cp, 0, T); p = bs.price(s, K, v, T, cp) / s; d = np.abs(bs.delta(s, K, v, T, cp))
        if side == 0: return p * s, d, p * s, s
        dv = np.maximum(Y[:, 8], 0); meas = np.abs(bs.price(s, K, v + dv, T, cp) - bs.price(s, K, v, T, cp)) / s; x = half(p, d, meas) * cost; q = np.maximum(p + side * x, 0); return q * s, d, p * s, s
def legfee(S, px, R): return np.minimum(R['fee'] * S, R['cap'] * px) * R['cost']
def choose(m, h, R):
    S = m.S[int(h - m.h0)]; now = h * HR; L = (m.E - now) / DAY; o = np.flatnonzero((L >= R['days'][0]) & (L <= R['days'][1])); o = o[np.argsort(np.abs(L[o] - R['aim']), kind='stable')]
    for j in o:                                                            # the live book takes the nearest listed expiry; here: the nearest one whose curve is known
        E = m.E[j]; y = m.row(E, h)
        if y is None: continue
        Ks, fc, fp = m.strikes[E]; T = (E / HR - h) / 8760; fwd = S * (1 + y[7] * T); C = Ks[(fc < h) & (Ks > fwd)]; P = Ks[(fp < h) & (Ks < fwd)]
        if not len(C) or not len(P): return None, 'uygun kullanım fiyatı yok'
        q = lambda K, cp: (lambda v: (np.abs(bs.delta(fwd, K, v, T, cp)), v))(bs.curve(y[None], np.full(len(K), S), K, cp, 0, np.full(len(K), T)))
        dc, _ = q(C, 1); dp, _ = q(P, -1); sc, sp = C[np.argmin(np.abs(dc - R['delta']))], P[np.argmin(np.abs(dp - R['delta']))]; lc, lp = C[C >= sc + R['wing'] * S], P[P <= sp - R['wing'] * S]
        if not len(lc) or not len(lp): return None, 'koruma opsiyonu bulunamadı'
        legs = [(sc, 1, -1), (sp, -1, -1), (lc.min(), 1, 1), (lp.max(), -1, 1)]; op = [m.quote(E, h, k, cp, sd, R['cost'])[0][0] for k, cp, sd in legs]
        if op[0] <= 0 or op[1] <= 0: return None, 'satılacak opsiyonda alıcı yok'
        cr = op[0] + op[1] - op[2] - op[3]; w = max(legs[2][0] - sc, sp - legs[3][0]); ka = Ks[np.argmin(np.abs(Ks - fwd))]; iv = np.mean([bs.curve(y[None], np.array([S]), np.array([ka]), c, 0, np.array([T]))[0] for c in (1, -1)]); rv = m.rv[int(now // DAY - m.h0 * HR // DAY)]
        if not cr > R['minc'] * w: return None, 'prim az'
        if not np.isfinite(rv): return None, 'gerçekleşen oynaklık bilinmiyor'
        if iv < rv * R['vrp']: return None, 'opsiyonlar ucuz'
        return dict(E=E, legs=legs, op=op, credit=cr, width=w, iv=iv, rv=rv, S=S, h=h), None
    return None, 'uygun vade yok'
def run(m, h1, h2, R, retry=1):
    # one book on one coin: always at most one condor open. Returns the trades; every trade has its value path (middle prices) for the daily curve
    out, skip, h = [], {}, h1
    while h < h2:
        p, why = choose(m, h, R)
        if p is None: skip[why] = skip.get(why, 0) + 1; h += retry; continue
        E = p['E']; he = int(E // HR); n = np.arange(h + 1, min(he, h2)); S0 = p['S']; fee0 = sum(legfee(S0, o, R) for o in p['op']); mx = p['width'] - p['credit'] + fee0 + 2 * R['ex'] * S0 * R['cost']; p['max'] = mx
        X = [m.quote(E, n, k, cp, -sd, R['cost']) for k, cp, sd in p['legs']]; per = sum(sd * (x[0] - o) for (k, cp, sd), o, x in zip(p['legs'], p['op'], X)); mid = sum(sd * (x[2] - o) for (k, cp, sd), o, x in zip(p['legs'], p['op'], X))
        tp = per >= R['tp'] * p['credit']; sl = (per <= -R['sl'] * p['credit']) & (per >= -(p['width'] - p['credit'])); z = np.flatnonzero(tp | sl)
        if len(z) and n[z[0]] < h2:
            i = z[0]; fee = sum(legfee(x[3][i], x[0][i], R) for x in X); p.update(end=int(n[i]), pnl=per[i] - fee0 - fee, why='kâr al' if tp[i] else 'zarar durdur', cl=[x[0][i] for x in X])
        elif he < h2 and np.isfinite(m.settle.get(E, np.nan)):
            P = m.settle[E]; ex = [max(0, cp * (P - k)) for k, cp, sd in p['legs']]; i = len(n); p.update(end=he, pnl=sum(sd * (x - o) for (k, cp, sd), o, x in zip(p['legs'], p['op'], ex)) - fee0 - sum(min(R['ex'] * P, R['cap'] * x) * R['cost'] for x in ex), why='vade doldu', cl=ex, P=P)
        else: p.update(end=h2, pnl=mid[min(len(mid), h2 - h - 1) - 1] - fee0 if len(mid) else -fee0, why='hâlâ açık', cl=None); i = min(len(n), h2 - h - 1)
        p['path'] = (n[:i], np.maximum(mid[:i], -(p['width'] - p['credit'])) - fee0); out.append(p); h = max(p['end'], h + 1)
    return out, skip
def daily(tr, d1, d2, size=1.):
    # daily change of the book in units of "maximum loss at opening = size", marked at 00:00 UTC; day index = UTC day number; result[i] = change during day d1 + i
    v = np.zeros(d2 - d1 + 1)
    for p in tr:
        f = size / p['max']; n, y = p['path']; last = 0.; a = p['h'] // 24
        for D in range(int(a), int(p['end'] - 1) // 24 + 1):
            e = (D + 1) * 24; now = p['pnl'] if e >= p['end'] else (y[e - p['h'] - 1] if 0 < e - p['h'] <= len(y) else last)
            if d1 <= D <= d2: v[D - d1] += (now - last) * f
            last = now
        if last != p['pnl']: v[min(max(int(p['end']) // 24, d1), d2) - d1] += (p['pnl'] - last) * f
    return v
