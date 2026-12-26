# Research 103, side measurements (they decide nothing): python3 -I yan.py <out.jsonl of indir.py> …
# 1. a gap between the moment the order's price is read and the minutes it waits · 2. how far prices jump (the live guard against stray prices is 30%)
# 3. how often a real minute has no wick (for the made-up exchange of the tests) · 4. what the live record will show: it also holds the price move from the check's start to the first full minute
import os, sys, json, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from olc import one, cost, RULES, TAKER, FEE, tt
Q = [(r['t'], r['coin'], *q) for f in sys.argv[1:] for l in open(f) if (q := one(r := json.loads(l))) is not None]
D = np.array([q[0] for q in Q]); w = np.array([q[3] for q in Q]); days = np.unique(D); at = {d: i for i, d in enumerate(days)}; I = np.array([at[d] for d in D]); night = lambda s: np.bincount(I, w * s, len(days)) / 100
A = np.array([q[5] for q in Q]); s = np.array([q[2] for q in Q]); step = np.array([q[4] for q in Q]); o, h, l, c = (A[:, :, j] for j in range(4))
print(f'{len(Q)} işlem, {len(days)} gece\n1. emrin fiyatı ile beklemenin başı arasındaki boşluk')
for name, p, lo, hi in (('fiyat 00:05, bekleme 00:05–00:08 (kural)', 5, 5, 8), ('fiyat 00:04, bekleme 00:04–00:07 (boşluk yok)', 4, 4, 7), ('fiyat 00:04, bekleme 00:05–00:08 (1 dk boşluk)', 4, 5, 8), ('fiyat 00:03, bekleme 00:05–00:08 (2 dk boşluk)', 3, 5, 8)):
    P = o[:, p]; hit = np.where(s > 0, l[:, lo:hi].min(1) <= P - step + 1e-12 * P, h[:, lo:hi].max(1) >= P + step - 1e-12 * P); v = np.where(hit, TAKER - FEE, -s * (o[:, hi] / P - 1) * 1e4); n = night(v)
    print(f'   {name:48s} dolan %{np.average(hit, weights=w) * 100:.1f} · {np.average(v, weights=w):+.2f} bp (t {tt(n):+.1f}) · 55 günde {n.mean() * 55:+.3f} puan · en kötü gece %{n.min():+.3f}')
print('2. en büyük sıçramalar')
for name, x in (('00:05 açılışı ↔ 00:04 açılışı', o[:, 5] / o[:, 4]), ('00:07 kapanışı ↔ 00:04 açılışı', c[:, 7] / o[:, 4])):
    x = np.abs(x - 1) * 100; k = np.argsort(-x)[:3]; print(f'   {name}: %50/%99/%99,9/en büyük ' + ' '.join(f'%{v:.2f}' for v in np.r_[np.quantile(x, [.5, .99, .999]), x.max()]), '·', ', '.join(f"{Q[i][1]} {np.datetime64(int(Q[i][0]), 'ms').astype('datetime64[D]')} %{x[i]:.1f}" for i in k))
lo, hi = l == np.minimum(o, c), h == np.maximum(o, c); low3 = np.minimum(np.minimum(l[:, :-2], l[:, 1:-1]), l[:, 2:])
print(f'3. dakikalar: alt fitil yok %{lo.mean() * 100:.0f} · üst fitil yok %{hi.mean() * 100:.0f} · ikisi de yok %{(lo & hi).mean() * 100:.0f} · üç dakikada açılışın altına hiç inmeyen %{(low3 >= o[:, :-2]).mean() * 100:.1f}')
k = np.array([cost(q[2], q[4], q[5], 3, RULES[0][2]) for q in Q]); P4 = o[:, 4]; hit = k[:, 1] == 1; pure = night(TAKER - k[:, 0]); live = night(s * (P4 - np.where(hit, o[:, 5], c[:, 7])) / P4 * 1e4 + np.where(hit, TAKER - FEE, 0)); rng = np.random.default_rng(1)
print('4. gecenin tasarrufu, hesabın yüzdesi')
for name, x in (('kural', pure), ('kayda yazılan', live)): print(f'   {name:14s} ort {x.mean():+.4f} ± {x.std():.4f} · artı geceler %{(x > 0).mean() * 100:.0f} · en kötü {x.min():+.3f}, en iyi {x.max():+.3f} · 30 gecenin toplamı eksi: %{(x[rng.integers(0, len(x), (100000, 30))].sum(1) < 0).mean() * 100:.1f}')
