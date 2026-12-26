# Research 104: what a limit order first (3 full minutes, then market) would have saved at the entries of the bot's SHORT signals. Rule and the nine conditions: bt/r41/hipotez104.md
# usage: python3 -I olc.py <liste.json> <out.jsonl of indir.py> [out.json of the daily savings]        python3 -I olc.py uydurma   (made-up prices with a known answer)
# T = the decision (close of the 15-minute candle), the bot looks at T+4:12. A sell order at P = open of minute T+5 counts as filled only when a candle goes one price step THROUGH it (2 bp, no slippage);
# if not, sold at the close of the last waiting minute (5 + 3 bp). Saving = against a market order at P (8 bp). canlı = the same, minus what the price moved in the trade's direction between T+4:12 and T+5:00.
import sys, json, numpy as np
FEE, TAKER, B0 = 2.0, 8.0, 5; dec = lambda s: len(s.partition('.')[2])
def one(r):   # → price step, (100 minutes × o h l c) or None when a needed minute is missing
    if not r['k']: return None
    a = np.full((100, 4), np.nan)
    for q in r['k']: a[q[0]] = [float(v) for v in q[1:]]
    if np.isnan(a[:40]).any() or (a[:40] <= 0).any(): return None
    return 10.0 ** -max(dec(v) for q in r['k'] for v in q[1:]), a
def cost(step, a, W, lvl, b=B0):   # bp against P; filled?
    P = a[b, 0]; hit = a[b:b + W, 1].max() >= P + lvl(P, step) - 1e-9 * P
    return (FEE, 1) if hit else (-(a[b + W - 1, 3] / P - 1) * 1e4 + TAKER, 0)
one_step = lambda P, t: t
RULES = [('3 dk, 1 adım', 3, one_step, B0), ('2 dk', 2, one_step, B0), ('5 dk', 5, one_step, B0), ('3 dk, 2 adım', 3, lambda P, t: 2 * t, B0), ('3 dk, 3 bp', 3, lambda P, t: max(t, 3e-4 * P), B0), ('10 dk', 10, one_step, B0), ('15 dk', 15, one_step, B0), ('30 dk', 30, one_step, B0), ("3 dk, T anında", 3, one_step, 0)]
tt = lambda v: v.mean() / v.std(ddof=1) * len(v) ** .5
gap = lambda a: -(a[5, 0] / (a[4, 0] + .2 * (a[5, 0] - a[4, 0])) - 1) * 1e4   # the way from T+4:12 to T+5:00 in the trade's (falling) direction, bp
def report(R, days, near=.015, say=True):
    Q, lost, other = [], 0, 0
    for r in R:
        q = one(r)
        if q is None: lost += 1; continue
        if r['e'] and abs(q[1][0, 0] * r['m'] / r['e'] - 1) > near: other += 1; continue   # another coin under the same name (or another price scale)
        Q.append((r, *q))
    D = np.array([r['t'] // 86400000 for r, _, _ in Q]); w = np.array([r['w'] for r, _, _ in Q]); days = np.array(sorted(days)); at = {d: i for i, d in enumerate(days)}; ix = np.array([at[d] for d in D]); half = np.arange(len(days)) < len(days) // 2; bp = np.array([s / a[B0, 0] * 1e4 for _, s, a in Q]); out = {}
    if say: print(f'{len(Q)} işlem ({lost} mumu yok, {other} fiyatı başka), {len(days)} gün · 55 günde girişler hesabın {w.sum() / len(days) * 55:.1f} katı · fiyat adımı ortanca {np.median(bp):.1f} bp, ağırlıklı {np.average(bp, weights=w):.1f}')
    g = np.array([gap(a) for _, _, a in Q])
    for name, W, x, b in RULES:
        c = np.array([cost(s, a, W, x, b) for _, s, a in Q]); s = TAKER - c[:, 0]; f = c[:, 1] == 1; res = []
        for v in (s, s - g):
            d = np.bincount(ix, w * v, len(days)) / 1e4; res.append((np.average(v, weights=w), tt(d), d[half].mean() * 5500, d[~half].mean() * 5500, d.mean() * 5500, d.min() * 100, d))
        out[name] = res; m, l = res
        if say: print(f'  {name:14s} dolan %{np.average(f, weights=w) * 100:.1f} · dolmayanın bedeli {np.average(c[~f, 0], weights=w[~f]) if (~f).any() else 0:.0f} bp · tasarruf {m[0]:+.2f} bp (t {m[1]:+.1f}) · 55 günde {m[4]:+.3f} puan (yarılar {m[2]:+.3f} / {m[3]:+.3f}) · en kötü gün %{m[5]:+.3f}' + (f' · canlı hali {l[0]:+.2f} bp (t {l[1]:+.1f}; {l[2]:+.3f} / {l[3]:+.3f})' if b == B0 else ''))
    if say:
        mins = (0, 1, 2, 3, 4, 6, 8, 10, 15, 20, 35); dd = [np.average([-(a[m, 0] / a[5, 0] - 1) * 1e4 for _, _, a in Q], weights=w) for m in mins]; print('  işlem yönünde fiyat, T+5\'e göre (bp):', ' · '.join(f'T+{m} {v:+.1f}' for m, v in zip(mins, dd)), f'· T+4:12 → T+5:00 arası {np.average(g, weights=w):+.2f}')
        s = np.array([TAKER - cost(st, a, 3, one_step)[0] for _, st, a in Q]); y = np.array([np.datetime64(int(r['t']), 'ms').astype('datetime64[Y]').astype(int) + 1970 for r, _, _ in Q]); print('  yıllar:', ' · '.join(f'{Y} {np.average(s[y == Y], weights=w[y == Y]):+.1f} ({(y == Y).sum()})' for Y in np.unique(y)))
        print('  fiyat adımına göre:', ' · '.join(f'{lo}–{hi} bp {np.average(s[m], weights=w[m]):+.1f} (payı %{w[m].sum() / w.sum() * 100:.0f})' for lo, hi in ((0, 1), (1, 3), (3, 6), (6, 99)) if (m := (bp >= lo) & (bp < hi)).any()))
    return out, Q, days
if __name__ != '__main__': pass
elif sys.argv[1] == 'uydurma':   # random walks: by optional stopping the saving is (share filled) × (6 bp − half a price step − the ~0.45 bp one second's move goes beyond it); a price that falls (the trade's direction) takes its own way off
    rng = np.random.default_rng(3)
    for step, drift in ((1, 0), (4, 0), (1, 1.0)):
        R = []
        for d in range(300):
            for i in range(20):
                z = rng.normal(-drift / 60, 6 / 60 ** .5, 6000); p = 1e4 * np.exp(np.r_[0, np.cumsum(z)] / 1e4); p = np.round(p / step); R.append({'t': d * 86400000, 'coin': 'X', 'w': .03, 'e': 0, 'm': 1, 'k': [[m, *(f'{v:.0f}' for v in (p[60 * m], p[60 * m:60 * m + 61].max(), p[60 * m:60 * m + 61].min(), p[60 * m + 60]))] for m in range(100)]})
        print(f'— uydurma: fiyat adımı {step} bp, dakikada {drift} bp düşüş (T+4:12 → T+5 beklenen {drift * .8:+.1f})'); report(R, range(300))
else:
    L = json.load(open(sys.argv[1])); R = [json.loads(l) for l in open(sys.argv[2])]; print(f'{len(R)} / {len(L["trades"])} işlem okundu'); out, Q, days = report(R, L['days'])
    if len(sys.argv) > 3: json.dump({'days': [int(d) for d in days], 'gun': list(out['3 dk, 1 adım'][0][6]), 'canli_gun': list(out['3 dk, 1 adım'][1][6]), 'mum': {k: v[0][:6] for k, v in out.items()}, 'canli': {k: v[1][:6] for k, v in out.items()}, 'n': len(Q)}, open(sys.argv[3], 'w'))
