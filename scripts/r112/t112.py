# Research 112: SHORT a coin in the two weeks before many new coins of it start to trade (token unlock), LONG the market against it.
# The day of an unlock is read afterwards from the circulating supply (Coin Metrics' estimated market cap / our close), so this first exam flatters the idea.
#   python3 -W ignore scripts/r112/t112.py say     counts only          python3 -W ignore scripts/r112/t112.py dene    made-up prices with a known answer
#   python3 -W ignore scripts/r112/t112.py         the exam (rule: hipotez112.md, NOTLAR "Araştırma 112")
import os, sys, csv, warnings
ARG = sys.argv[1:]; os.environ.setdefault('SCRATCH', '/tmp/claude-0/s/472949100093/scratchpad'); sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'r54'))
from xs54 import *
warnings.filterwarnings('ignore'); CM = os.environ['SCRATCH'] + '/r65/cm/'; p = drop_tradfi(P('panel_dec.npz')); nm = [str(x) for x in p.names]; di = lambda a: int((np.datetime64(a) - p.day[0]).astype(int))

def supply():
    M = np.full((p.D, p.N), np.nan)
    for i, x in enumerate(nm):
        f = CM + (x[4:] if x.startswith('1000') and len(x) > 4 else x).lower() + '.csv'
        if not os.path.exists(f): continue
        rd = csv.reader(open(f)); h = next(rd)
        if 'CapMrktEstUSD' not in h: continue
        k = h.index('CapMrktEstUSD')
        for r in rd:
            if len(r) > k and r[k] != '' and r[0] >= '2020-01-01': d = di(r[0]); M[d, i] = float(r[k]) if 0 <= d < p.D else np.nan
    return np.log(M / p.Cd)

def jumps(x, lo=np.log(1.03), hi=np.log(4)):   # [(day, log jump)]: the 5-day median against the 5-day median before, the strongest day of each cluster
    c = []
    for t in range(6, len(x) - 5):
        a, b = x[t - 5:t], x[t:t + 5]
        if np.isfinite(a).sum() < 4 or np.isfinite(b).sum() < 4: continue
        J = np.nanmedian(b) - np.nanmedian(a); w = x[max(0, t - 25):t]; q = np.abs(np.diff(w[np.isfinite(w)]))
        if lo <= J <= hi and len(q) > 8 and np.median(q) <= .01: c.append((t, J))
    out = []
    for t, J in sorted(c, key=lambda e: -e[1]):
        if any(abs(t - u) <= 7 for u, _ in out): continue
        k = [u for u in range(t - 3, t + 4) if 0 < u < len(x) and np.isfinite(x[u]) and np.isfinite(x[u - 1])]; out.append((max(k, key=lambda u: x[u] - x[u - 1]) if k else t, J))
    return sorted(out)

rank = np.full((p.D, p.N), 9999)
for d in range(29, p.D): v = np.where(p.ok[d], p.v30[d], -1); o = np.argsort(-v, kind='stable'); k = int((v > 0).sum()); rank[d, o[:k]] = np.arange(1, k + 1)
s = supply(); E = [(t, i, J) for i in range(p.N) if np.isfinite(s[:, i]).any() for t, J in jumps(s[:, i]) if t >= 60 and not (nm[i] in ('LUNA', 'ANC') and di('2022-05-01') <= t < di('2022-07-01'))]; E.sort()

class Market:   # everything that depends on the returns (made anew for made-up returns)
    def __init__(m, r, F):
        m.r, m.F = r, F; z = np.where(p.top(60), 1 / np.maximum(p.vol, .03), 0); m.I = z / np.maximum(z.sum(1, keepdims=True), 1e-9)
        m.x = np.zeros(p.D); m.x[1:] = (m.I[:-1] * r[1:]).sum(1); m.xf = np.zeros(p.D); m.xf[1:] = (m.I[:-1] * F[1:]).sum(1); m.cr, m.cf, m.cx = np.cumsum(r, 0), np.cumsum(F, 0), np.cumsum(m.x - m.xf); m.b = {}
        j = nm.index('BTC'); m.btc = np.cumsum(r[:, j] - F[:, j])
    def beta(m, d, i):   # of the last 60 days, half way to 1
        if (d, i) not in m.b: a, y = m.x[max(0, d - 59):d + 1], m.r[max(0, d - 59):d + 1, i]; q = y != 0; m.b[d, i] = float(np.clip(.5 + .5 * np.cov(a[q], y[q])[0, 1] / max(a[q].var(ddof=1), 1e-9), .5, 2)) if q.sum() >= 25 else 1.
        return m.b[d, i]
    def gain(m, t, i, a=15, b=1, hedge='sepet'):   # of one unit SHORT from the close of day t-a to the close of day t-b, after costs and funding
        u, v = t - a, min(t - b, p.D - 1); k = 1. if hedge != 'sepet' else m.beta(u, i); x = m.btc if hedge == 'btc' else m.cx
        return -(m.cr[v, i] - m.cr[u, i]) + (m.cf[v, i] - m.cf[u, i]) + k * (x[v] - x[u]) - 2 * COST * (1 + k)
    def daily(m, ev, a=15, b=1, hedge='sepet'):   # the day-by-day result of all events together, 5% of the account each
        r = np.zeros(p.D)
        for t, i, _ in ev:
            u, v = t - a, min(t - b, p.D - 1); k = 1. if hedge != 'sepet' else m.beta(u, i); w = .05 * float(np.clip(.045 / max(p.vol[u, i], 1e-3), .3, 1.5)); x = np.diff(m.btc if hedge == 'btc' else m.cx)
            r[u + 1:v + 1] += w * (-m.r[u + 1:v + 1, i] + m.F[u + 1:v + 1, i] + k * x[u:v]); r[u + 1] -= w * COST * (1 + k); r[v] -= w * COST * (1 + k)
        return r

pick = lambda n=100, lo=1.03, a=15: [e for e in E if e[2] >= np.log(lo) and e[0] - a >= 30 and rank[e[0] - a, e[1]] <= n]
tt = lambda x: x.mean() / x.std() * len(x) ** .5 if len(x) and x.std() else 0.
def show(m, name, ev, **k):
    g = np.array([m.gain(t, i, **k) for t, i, _ in ev]); r = m.daily(ev, **k); q = slice(ev[0][0] - 30, di('2026-05-24')); print(f'{name:34} olay {len(ev):4} · olay başına net {g.mean() * 100:+5.2f}% ortanca {np.median(g) * 100:+5.2f}% artıda %{(g > 0).mean() * 100:.0f} (t {tt(g):+.1f}) · günlük t {tt(r[q]):+.2f} · yılda {r[q].mean() * 36500:+.1f} puan', flush=True); return g, r

def exam(m, extra=True):
    ev = pick(); g, r = show(m, 'ANA: 15→1, ≥%3, ilk 100', ev); yr = np.array([int(str(p.day[t])[:4]) for t, _, _ in ev])
    print('   yıl yıl olay başına:', ' '.join(f'{y}: {g[yr == y].mean() * 100:+.1f}% ({(yr == y).sum()})' for y in range(2020, 2027) if (yr == y).any())); h = [r[di(a):di(b)] for a, b in (('2020-02-01', '2023-01-01'), ('2023-01-01', '2026-05-24'))]; print(f'   iki yarı (puan): {h[0].sum() * 100:+.1f} (t {tt(h[0]):+.1f}) · {h[1].sum() * 100:+.1f} (t {tt(h[1]):+.1f})')
    print(f'   en iyi %5 olay çıkınca olay başına {np.sort(g)[:-max(1, len(g) // 20)].mean() * 100:+.2f}% · ham (karşılıksız) SHORT {np.mean([-(m.cr[t - 1, i] - m.cr[t - 15, i]) for t, i, _ in ev]) * 100:+.2f}% · fonlamadan {np.mean([m.cf[t - 1, i] - m.cf[t - 15, i] for t, i, _ in ev]) * 100:+.2f}% · beta ort. {np.mean([m.beta(t - 15, i) for t, i, _ in ev]):.2f}')
    if not extra: return g, r
    near = {}; [near.setdefault(i, []).append(t) for t, i, _ in E]; rng = np.random.default_rng(112); D = np.zeros((200, len(ev)))
    for k, (t, i, _) in enumerate(ev):
        u = t - 15; c = [j for j in np.flatnonzero((np.abs(rank[u] - rank[u, i]) <= 10) & p.ok[u]) if j != i and all(abs(t - x) > 20 for x in near.get(j, []))]; z = np.array([m.gain(t, j) for j in c]); D[:, k] = z[rng.integers(0, len(c), 200)]
    print(f'   aynı günler, benzer hacimli olaysız coin (200 çekiliş): ort {D.mean() * 100:+.2f}% · gerçek sonuç çekilişlerin %{(D.mean(1) < g.mean()).mean() * 100:.1f}\'inden iyi · fark {100 * (g.mean() - D.mean()):+.2f}%')
    print('komşular'); n = [show(m, a, e, **k)[1] for a, e, k in (('30→1', pick(a=30), dict(a=30)), ('21→1', pick(a=21), dict(a=21)), ('7→1', pick(a=7), dict(a=7)), ('14→7 gün sonra', pick(), dict(a=15, b=-7)), ('artış ≥%5', pick(lo=1.05), {}), ('artış ≥%10', pick(lo=1.1), {}), ('ilk 60', pick(60), {}), ('ilk 200', pick(200), {}), ('karşılığı BTC', ev, dict(hedge='btc')), ('betasız', ev, dict(hedge='düz')))]
    k = [tt(x[ev[0][0] - 30:di('2026-05-24')]) for x in n]; print(f'   t ≥ 2 olan komşu {sum(x >= 2 for x in k)} / {len(k)}'); return g, r

if ARG == ['say']:
    ev = pick(); print('olay', len(ev), '· coin', len({i for _, i, _ in ev}), '· yıl', ' '.join(f"{y}:{sum(str(p.day[t])[:4] == str(y) for t, _, _ in ev)}" for y in range(2020, 2027)), '· artış ortancası %.1f%%' % (100 * (np.exp(np.median([J for *_, J in ev])) - 1)))
elif ARG == ['dene']:
    rng = np.random.default_rng(5); live = p.r != 0
    for what, add in (('etki yok', 0.), ('14 günde −%3 ekili', -.03)):
        f = rng.normal(0, .03, p.D); b = rng.uniform(.7, 1.3, p.N); r = np.where(live, f[:, None] * b + rng.normal(0, .045, p.r.shape), 0)
        for t, i, _ in pick(): r[t - 14:t, i] += np.where(live[t - 14:t, i], add / 14, 0)
        print('---', what); exam(Market(r, np.zeros_like(r)), extra=add != 0)
elif not ARG: exam(Market(p.r, p.Fd))
