# Research 103: what a limit order first, a market order after W minutes, would have saved in the basket's daily trades. Rule: bt/r41/hipotez103.md
# usage: python3 -I olc.py <out.jsonl of indir.py> …        python3 -I olc.py uydurma   (made-up prices with a known answer)
# P = price at 00:05 (the bot decides at 00:04). A resting order at P counts as filled only when a 1-minute candle goes one price step THROUGH it (fee 2 bp, no slippage); if not, market at 00:05 + W (8 bp).
import sys, json, numpy as np
FEE, TAKER = 2.0, 8.0; dec = lambda s: len(s.partition('.')[2])
def one(r):   # → side, share of the equity, price step in bp, path of (minute → [o, h, l, c]) or None
    k = {q[0]: q[1:] for q in r['k']}
    if 5 not in k or 20 not in k or 35 not in k or 95 not in k: return None
    step = 10.0 ** -max(dec(x) for q in r['k'] for x in q[1:]); a = np.full((100, 4), np.nan)
    for m, q in k.items(): a[m] = [float(x) for x in q]
    return np.sign(r['usd']), abs(r['usd']) / r['eq'], step, a
def cost(s, step, a, W, x):   # bp of P: what the trade costs against the price at the decision; filled?
    P = a[5, 0]; lvl = x(P, step)
    if lvl is None: return TAKER, 0
    w = a[5:5 + W]; hit = np.nanmin(w[:, 2]) <= P - lvl + 1e-12 * P if s > 0 else np.nanmax(w[:, 1]) >= P + lvl - 1e-12 * P
    return (FEE, 1) if hit else (s * (a[5 + W, 0] / P - 1) * 1e4 + TAKER, 0)
RULES = [('A: 3 dk, 1 adım', 3, lambda P, t: t), ('  2 dk', 2, lambda P, t: t), ('  5 dk', 5, lambda P, t: t), ('  3 dk, 2 adım', 3, lambda P, t: 2 * t),
         ('B: 15 dk, 1 adım', 15, lambda P, t: t), ('  30 dk', 30, lambda P, t: t), ('  15 dk, 2 adım', 15, lambda P, t: 2 * t), ('  15 dk, 3 bp', 15, lambda P, t: max(t, 3e-4 * P)),
         ('C: B, adım ≤ 5 bp', 15, lambda P, t: t if t <= 5e-4 * P else None)]
tt = lambda v: v.mean() / v.std(ddof=1) * len(v) ** .5
def report(R):
    R = sorted(R, key=lambda r: r['t']); Q = [(r, one(r)) for r in R]; lost = sum(q is None for _, q in Q); Q = [(r, q) for r, q in Q if q is not None]; D = np.array([r['t'] for r, _ in Q]); w = np.array([q[1] for _, q in Q]); bp = np.array([q[2] / q[3][5, 0] * 1e4 for _, q in Q]); days = np.unique(D); half = days < days[len(days) // 2]
    turn = w.sum() / len(days); print(f'{len(Q)} işlem ({lost} eksik mumlu), {len(days)} gün · günde sermayenin %{turn * 100:.1f}\'i · fiyat adımı ortanca {np.median(bp):.1f} bp, ağırlıklı {np.average(bp, weights=w):.1f}'); out = {}
    for name, W, x in RULES:
        c = np.array([cost(q[0], q[2], q[3], W, x) for _, q in Q]); s = TAKER - c[:, 0]; day = np.array([(w * s)[D == d].sum() for d in days]) / 1e4; f = c[:, 1] == 1; pt = day.mean() * 5500
        out[name] = (np.average(s, weights=w), tt(day), day[half].mean() * 5500, day[~half].mean() * 5500, pt, day.min() * 100)
        print(f'  {name:22s} dolan %{np.average(f, weights=w) * 100:.1f} · dolmayanın bedeli {np.average(c[~f, 0], weights=w[~f]) if (~f).any() else 0:.0f} bp · tasarruf {out[name][0]:+.2f} bp (günlere göre t {tt(day):+.1f}) · 55 günde {pt:+.3f} puan (yarılar {out[name][2]:+.3f} / {out[name][3]:+.3f}) · günlük oynama {day.std() * 100:.3f} · en kötü gün {day.min() * 100:+.3f}')
    a = np.array([[q[0] * (q[3][m, 0] / q[3][5, 0] - 1) * 1e4 for m in (0, 1, 2, 3, 4, 10, 20, 35, 65, 95)] for _, q in Q]); dd = np.array([[np.average(a[D == d, j], weights=w[D == d]) for j in range(a.shape[1])] for d in days])
    print('  işlem yönünde fiyat, 00:05\'e göre (bp ± hata):', ' · '.join(f'00:{m:02d} {dd[:, j].mean():+.1f} ± {dd[:, j].std() / len(days) ** .5:.1f}' if m < 60 else f'01:{m - 60:02d} {dd[:, j].mean():+.1f} ± {dd[:, j].std() / len(days) ** .5:.1f}' for j, m in enumerate((0, 1, 2, 3, 4, 10, 20, 35, 65, 95))))
    c = np.array([cost(q[0], q[2], q[3], 3, RULES[0][2])[0] for _, q in Q]); print('  A, fiyat adımına göre tasarruf:', ' · '.join(f'{lo}–{hi} bp: {np.average(TAKER - c[m], weights=w[m]):+.1f} (payı %{w[m].sum() / w.sum() * 100:.0f})' for lo, hi in ((0, 1), (1, 3), (3, 6), (6, 99)) if (m := (bp >= lo) & (bp < hi)).any()))
    return out
if __name__ != '__main__': pass
elif sys.argv[1] == 'uydurma':   # random walks: by optional stopping the saving is (share filled) x (6 bp − one price step); a drift of the price in the trade's direction takes the drift away from it
    rng = np.random.default_rng(3)
    for step, drift in ((1, 0), (4, 0), (1, 1.0)):
        R = []
        for d in range(300):
            for i in range(30):
                s = 1 if rng.random() < .5 else -1; z = rng.normal(s * drift / 60, 6 / 60 ** .5, 6000); p = 10000 * np.exp(np.r_[0, np.cumsum(z)] / 1e4); p = np.round(p / step) * step; k = [[m, *(f'{v:.0f}' for v in (p[60 * m], p[60 * m:60 * m + 61].max(), p[60 * m:60 * m + 61].min(), p[60 * m + 60]))] for m in range(100)]
                if step != 1: k = [[m, *(f'{float(v) / 1e4 * 1e4 / step:.0f}' for v in q)] for m, *q in k]   # whole numbers of steps
                R.append({'t': d * 86400000, 'coin': 'X', 'usd': 3 * s, 'eq': 1000, 'k': k})
        print(f'— uydurma: fiyat adımı {step} bp, dakikada {drift} bp sürüklenme'); report(R)
else: report([json.loads(l) for f in sys.argv[1:] for l in open(f)])
