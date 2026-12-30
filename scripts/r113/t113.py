# Research 113: does the price of a coin go on in the direction of its news (LONG after good, SHORT after bad), hedged with the market basket?
# The archive was gathered coin by coin, months after the news: only coins that were still popular then have headlines. So the exam subtracts what the same
# coin did on its other days (+-60 days). Rule, power, reasons: hipotez113.md, NOTLAR "Araştırma 113".
#   python3 -W ignore scripts/r113/t113.py say     counts only          python3 -W ignore scripts/r113/t113.py dene    made-up prices with a known answer
#   python3 -W ignore scripts/r113/t113.py         the exam
import os, sys, json, collections, warnings
ARG = sys.argv[1:]; os.environ.setdefault('SCRATCH', '/tmp/claude-0/s/472949100093/scratchpad'); S = os.environ['SCRATCH']; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'r54'))
from xs54 import *
warnings.filterwarnings('ignore'); p = drop_tradfi(P('panel_dec.npz')); nm = [str(x) for x in p.names]; ix = {n: i for i, n in enumerate(nm)}; di = lambda a: int((np.datetime64(a) - p.day[0]).astype(int))
A0, A1 = di('2021-11-01'), di('2025-12-03'); MID = di('2023-11-16'); NB = p.D * 6
ALIAS = {'GRAM': ['GRAM', 'TON'], 'S': ['S', 'FTM'], 'A': ['A', 'EOS'], 'SKY': ['SKY', 'MKR'], 'POL': ['POL', 'MATIC'], 'RENDER': ['RENDER', 'RNDR'], 'LUNA': ['LUNA2', 'LUNA'], 'BEAM': ['BEAMX', 'BEAM'], 'NEIRO': ['NEIRO', 'NEIROETH'], 'RON': ['RONIN', 'RON']}
cand = lambda c: [ix[x] for x in ALIAS.get(c, [c]) + ['1000' + c, '1000000' + c, '1M' + c] if x in ix]
rank = np.full((p.D, p.N), 9999)
for d in range(29, p.D): v = np.where(p.ok[d], p.v30[d], -1); o = np.argsort(-v, kind='stable'); k = int((v > 0).sum()); rank[d, o[:k]] = np.arange(1, k + 1)
RAW = {f: json.load(open(f'{S}/r116/{f}.json')) for f in ('olay', 'olay3')}

def events(z=2, top=100, btc=False, late=0, src='olay'):   # [(bar of the entry, coin, +1/-1)]: the first 4-hour close at or after the check that saw |score| >= z; one per coin and direction in 24 hours
    out, last = [], {}
    for t, c, s in RAW[src]:
        if abs(s) < z: continue
        k = -(-(t - p.t0) // H4) + late; d = k // 6 - 1
        if not A0 <= d + 1 < A1: continue
        q = [i for i in cand(c) if rank[d, i] <= top]
        if not q: continue
        i = min(q, key=lambda i: rank[d, i]); g = 1 if s > 0 else -1
        if (not btc and nm[i] in ('BTC', 'ETH')) or last.get((i, g), -99) > k - 6: continue
        last[i, g] = k; out.append((k, i, g))
    return sorted(out)

ff = p.C4.astype(float).copy(); idx = np.where(np.isfinite(ff), np.arange(len(ff))[:, None], 0); np.maximum.accumulate(idx, axis=0, out=idx); ff = ff[idx, np.arange(p.N)[None, :]]
R4 = np.zeros((NB, p.N)); R4[1:] = np.where(np.isfinite(ff[1:NB]) & np.isfinite(ff[:NB - 1]), ff[1:NB] / ff[:NB - 1] - 1, 0); F4 = p.F4[:NB].astype(float)
z_ = np.where(p.top(60), 1 / np.maximum(p.vol, .03), 0); I = z_ / np.maximum(z_.sum(1, keepdims=True), 1e-9); DAYOF = np.arange(NB) // 6

class Market:   # everything that depends on the returns (made anew for made-up returns)
    def __init__(m, r):
        m.n = r - F4; m.x = np.zeros(NB); m.x[6:] = (I[DAYOF[6:] - 1] * m.n[6:]).sum(1); m.cn, m.cx = np.vstack([np.zeros(p.N), np.cumsum(m.n, 0)]), np.r_[0, np.cumsum(m.x)]; m.b = {}
        m.rd, m.xd = r.reshape(p.D, 6, p.N).sum(1), m.x.reshape(p.D, 6).sum(1)
    def beta(m, d, i):   # of the last 60 days, half way to 1
        if (d, i) not in m.b: a, y = m.xd[max(0, d - 59):d + 1], m.rd[max(0, d - 59):d + 1, i]; q = y != 0; m.b[d, i] = float(np.clip(.5 + .5 * np.cov(a[q], y[q])[0, 1] / max(a[q].var(ddof=1), 1e-9), .5, 2)) if q.sum() >= 25 else 1.
        return m.b[d, i]
    def own(m, k, i, b, w=360):   # what the hedged coin did per bar on its other days (+-60 days, the two days around the event left out)
        lo, hi = max(1, k - w), min(NB, k + w); a = m.cn[hi, i] - m.cn[lo, i] - b * (m.cx[hi] - m.cx[lo]); c0, c1 = max(lo, k - 6), min(hi, k + 12); e = m.cn[c1, i] - m.cn[c0, i] - b * (m.cx[c1] - m.cx[c0]); return (a - e) / (hi - lo - (c1 - c0))
    def move(m, k, i, h=6, hedge=True, own=True, a=0):   # hedged move of the coin over bars k+a .. k+h-1 (a < 0: before the entry), minus its usual one
        b = m.beta(k // 6 - 1, i) if hedge else 1.; return m.cn[min(k + h, NB), i] - m.cn[k + a, i] - b * (m.cx[min(k + h, NB)] - m.cx[k + a]) - (m.own(k, i, b) * (h - a) if own else 0)
    def daily(m, ev, h=6, hedge=True, own=True, hc=0.):   # result per day of all events together: 5% of the account each, scaled by the coin's volatility; hc = cost of trading the netted hedge (0: the daily basket takes it over)
        r, B = np.zeros(NB + 1), np.zeros(NB + 1)
        for k, i, g in ev:
            d = k // 6 - 1; b = m.beta(d, i) if hedge else 1.; w = .05 * float(np.clip(.045 / max(p.vol[d, i], 1e-3), .3, 1.5)); e = min(k + h, NB); u = m.own(k, i, b) if own else 0.
            r[k:e] += w * g * (m.n[k:e, i] - u); B[k:e] += w * g * b; r[k] -= w * COST; r[e - 1] -= w * COST
        r[:NB] -= B[:NB] * m.x; r[1:] -= hc * np.abs(np.diff(B)); return r[:NB].reshape(p.D, 6).sum(1)

tt = lambda x: x.mean() / x.std() * len(x) ** .5 if len(x) and x.std() else 0.
Q = slice(A0, A1)
def show(m, name, ev, **k):
    kk = {a: b for a, b in k.items() if a != 'own'}; g = np.array([e[2] * m.move(e[0], e[1], **kk) for e in ev]); r, r0 = m.daily(ev, **kk)[Q], m.daily(ev, own=False, **kk)[Q]
    print(f'{name:40} olay {len(ev):4} · olay başına masrafsız {g.mean() * 100:+5.2f}% ortanca {np.median(g) * 100:+5.2f}% doğru yönde %{(g > 0).mean() * 100:.0f} (t {tt(g):+.1f}) · günlük net t {tt(r):+.2f} (coinin kendi gidişi çıkarılmadan {tt(r0):+.2f}; karşılık da ayrıca alınıp satılsa {tt(m.daily(ev, hc=COST, **kk)[Q]):+.2f}) · 55 günde {r.mean() * 5500:+.2f} puan', flush=True); return r
def draws(m, ev, how, n=200, seed=1):   # mean signed move of events moved to another time of the same coin / to a coin of similar rank at the same time
    rg = np.random.default_rng(seed); busy = collections.defaultdict(list); out = []
    for k, i, _ in ev: busy[i].append(k)
    busy = {i: np.array(v) for i, v in busy.items()}
    for _ in range(n):
        s = []
        for k, i, g in ev:
            for _t in range(20):
                if how == 'zaman': k2, i2 = k + int(rg.integers(-360, 361)), i
                else: rr = rank[k // 6 - 1, i] + int(rg.integers(-10, 11)); c = np.flatnonzero(rank[k // 6 - 1] == rr); k2, i2 = k, int(c[0]) if len(c) else -1
                if i2 < 0 or not 31 * 6 < k2 < NB - 20 or not p.ok[k2 // 6 - 1, i2] or nm[i2] in ('BTC', 'ETH') or (i2 in busy and (np.abs(busy[i2] - k2) < 12).any()): continue
                s.append(g * m.move(k2, i2, own=False)); break
        out.append(np.mean(s))
    return np.array(out)

NEI = [('8 saat tut', {}, dict(h=2)), ('48 saat tut', {}, dict(h=12)), ('72 saat tut', {}, dict(h=18)), ('puan ≥ 1', dict(z=1), {}), ('puan ≥ 3', dict(z=3), {}), ('ilk 60 coin', dict(top=60), {}), ('ilk 150 coin', dict(top=150), {}), ('4 saat geç gir', dict(late=1), {}), ('BTC ve ETH de', dict(btc=True), {}), ('betasız', {}, dict(hedge=False))]
if ARG[:1] == ['say']:
    yr = lambda k: int(str(p.day[k // 6])[:4])
    for n, a, _ in [('ANA', {}, {})] + [x for x in NEI if x[1]] + [('yalnız botun üç kaynağı', dict(src='olay3'), {})]:
        e = events(**a); w = [.05 * float(np.clip(.045 / max(p.vol[k // 6 - 1, i], 1e-3), .3, 1.5)) for k, i, _ in e]
        print(f'{n:26} olay {len(e):5} · iyi {sum(x[2] > 0 for x in e)} kötü {sum(x[2] < 0 for x in e)} · coin {len({x[1] for x in e})} · yılda ciro {2 * sum(w) / (A1 - A0) * 365:.1f} kat · yıllar', dict(sorted(collections.Counter(yr(x[0]) for x in e).items())))
elif ARG[:1] == ['dene']:   # made-up returns with the real volatilities and one market factor; planted: 0 or +1% over 24 h in the direction of the news
    ev = events(); v4 = np.repeat(np.nan_to_num(p.vol, nan=.05), 6, 0) / 6 ** .5; live = R4 != 0
    for eff in (0., .01):
        T, M = [], []
        for seed in range(6):
            rg = np.random.default_rng(seed); f = rg.standard_normal(NB); r = np.where(live, np.clip(v4, .002, .1) * (.6 * f[:, None] + .8 * rg.standard_normal((NB, p.N))), 0)
            for k, i, g in ev: r[k:k + 6, i] += g * eff / 6
            m = Market(r); M.append(np.mean([g * m.move(k, i) for k, i, g in ev]) * 100); T.append(tt(m.daily(ev)[Q]))
        print(f'ekilen %{eff * 100:.0f}: ölçülen {np.mean(M):+.2f} ± {np.std(M):.2f} · günlük net t {np.mean(T):+.2f} ± {np.std(T):.2f}')
else:
    m = Market(R4); ev = events(); print('GEÇERLİLİK: puan gerçekten olan bir şeyi mi söylüyor? Girişten önceki 24 saat, puanın yönünde:', f"{np.mean([g * m.move(k, i, h=0, a=-6) for k, i, g in ev]) * 100:+.2f}%")
    r = show(m, 'ANA (puan ≥ 2, ilk 100, 24 saat)', ev); g = np.array([x[2] * m.move(x[0], x[1]) for x in ev]); print('  yarılar', [f'{r[a:b].sum() * 100:+.1f} puan (t {tt(r[a:b]):+.1f})' for a, b in ((0, MID - A0), (MID - A0, A1 - A0))])
    for n, s in (('iyi haber → LONG', 1), ('kötü haber → SHORT', -1)): show(m, '  ' + n, [e for e in ev if e[2] == s])
    y = p.day[Q].astype('datetime64[Y]').astype(int) + 1970; print('  yıllar', {int(k): round(float(r[y == k].sum() * 100), 1) for k in np.unique(y)})
    keep = np.argsort(-g)[int(.05 * len(g)):]; print(f"  en iyi %5 olay çıkınca 55 günde {m.daily([ev[j] for j in keep])[Q].mean() * 5500:+.2f} puan")
    a0 = np.mean([e[2] * m.move(e[0], e[1], own=False) for e in ev])
    for h in ('zaman', 'coin'): q = draws(m, ev, h); print(f'  rastgele ({"aynı coin, başka gün" if h == "zaman" else "aynı an, benzer hacimli başka coin"}): gerçek {a0 * 100:+.3f}% · rastgele {q.mean() * 100:+.3f} ± {q.std() * 100:.3f} · gerçek, çekilişlerin %{(q < a0).mean() * 100:.0f} kadarından iyi')
    show(m, 'yalnız botun üç kaynağı', events(src='olay3')); print('KOMŞULAR'); c = 0
    for n, a, b in NEI: c += tt(show(m, '  ' + n, events(**a), **b)) >= 2
    print(f'  t ≥ 2 olan komşu {c} / {len(NEI)}')
