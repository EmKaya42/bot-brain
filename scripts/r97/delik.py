# holes in the four-hour history (monthly files of the archive): every coin, every missing stretch between its first and last candle; days that the daily files could give
import os, numpy as np, datetime as D, collections, glob, json
B = os.environ['SCRATCH'] + '/bt/long'; z = np.load(B + '/panel_dec.npz'); t0 = int(z['t0']); C = z['C']; nm = [str(x) for x in z['names']]; H4 = 14400000
f = lambda i: D.datetime.fromtimestamp((t0 + i * H4) / 1000, D.timezone.utc).strftime('%Y-%m-%d %H')
g = collections.Counter(); who = collections.defaultdict(list); n = 0
for j, s in enumerate(nm):
    i = np.flatnonzero(np.isfinite(C[:, j]))
    if len(i) < 2: continue
    for a, b in zip(i[:-1], i[1:]):
        if b - a > 1: g[(a, b)] += 1; who[(a, b)].append(s); n += b - a - 1
print(len(nm), 'coin ·', n, 'eksik mum ·', len(g), 'ayrı aralık')
for (a, b), k in sorted(g.items(), key=lambda x: -x[1])[:25]: print(f(a), '→', f(b), k, 'coin', who[(a, b)][:8])
json.dump([[s, int(t0 + (a + 1) * H4), int(t0 + (b - 1) * H4)] for (a, b), v in who.items() for s in v], open(os.environ['SCRATCH'] + '/r97/delik.json', 'w'))
L = collections.Counter(b - a - 1 for (a, b), v in who.items() for _ in v); print('uzunluk (mum): kaç kez', sorted(L.items())[:12], '…', sorted(L.items())[-8:])
