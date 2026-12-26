# Research 103, check of the method on single trades: is "fills at the last price once a minute candle goes one step beyond it" (olc.py) as good as what a real resting order gets?
# A buy order is put at the best bid (the price of the last trade a seller made), a sell order at the best ask, at 00:05:00 UTC. Two ways to say it was filled:
#   geçince  = a later trade went THROUGH that price (everybody who stood there before us was served: our order was surely filled)
#   değince  = a later trade happened AT that price (we would have had to stand near the front)
# What is left after W minutes (default 15) is bought or sold at market (last price, 3 bp + 5 bp). All costs in bp of the last price at 00:05, as in olc.py; saving against 8 bp.
# usage: [W=3] python3 -I kiyas.py <liste.json> <mum.jsonl> <folder of islem.sh>
import sys, os, json, bisect, datetime as D, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
M, out, W = 60000, [], int(os.environ.get('W', 15)); E = 5 + W
C = {}
for l in open(sys.argv[2]):
    r = json.loads(l); C[(r['t'], r['coin'])] = r
for f in sorted(x for x in os.listdir(sys.argv[3]) if x.endswith('.csv')):
    T = int(D.datetime.strptime(f[:8], '%Y%m%d').replace(tzinfo=D.timezone.utc).timestamp() * 1000); want = {c for t, c in C if t == T}; tr = {}
    for l in open(f'{sys.argv[3]}/{f}'):
        x = l.rstrip('\r\n').split(',')
        if x[0].endswith('-USDT-SWAP') and x[0][:-10] in want: tr.setdefault(x[0][:-10], []).append((int(x[5]), x[2] == 'buy', float(x[3]), float(x[4])))
    for c in sorted(want):
        r = C[(T, c)]; k = {q[0]: [float(v) for v in q[1:]] for q in r['k']}; a = sorted(tr.get(c, [])); t = [x[0] for x in a]; i = bisect.bisect_left(t, T + 5 * M); j = bisect.bisect_left(t, T + E * M)
        if not a or 5 not in k or E not in k or i == 0 or j == len(a): out.append((T, c, None)); continue
        s = 1 if r['usd'] > 0 else -1; w = abs(r['usd']) / r['eq']; bid = next((x[2] for x in reversed(a[:i]) if not x[1]), None); ask = next((x[2] for x in reversed(a[:i]) if x[1]), None); last = a[i - 1][2]; end = a[j][2]
        if bid is None or ask is None: out.append((T, c, None)); continue
        L = min(bid, last) if s > 0 else max(ask, last); step = 10.0 ** -max(len(v.partition('.')[2]) for q in r['k'] for v in q[1:]); P = k[5][0]
        thr = any(s * (x[2] - L) < -step / 2 for x in a[i:j]); tou = any(s * (x[2] - L) < step / 2 and x[1] == (s < 0) for x in a[i:j]); late = s * (end / last - 1) * 1e4 + 8; at = s * (L / last - 1) * 1e4 + 2
        w5 = [k[m] for m in range(5, E) if m in k]; hit = min(x[2] for x in w5) <= P - step * .999 if s > 0 else max(x[1] for x in w5) >= P + step * .999
        out.append((T, c, w, 8 - (at if thr else late), 8 - (at if tou else late), 8 - (2 if hit else s * (k[E][0] / P - 1) * 1e4 + 8), thr, tou, hit, (ask - bid) / last * 1e4, s * (end / last - 1) * 1e4))
Q = [x for x in out if x[2] is not None]; w = np.array([x[2] for x in Q]); day = np.array([x[0] for x in Q]); print(f'{W} dakika · {len(Q)} emir, {len(set(day))} gece, eksik {len(out) - len(Q)} · alış–satış aralığı ortanca {np.median([x[9] for x in Q]):.1f} bp, ağırlıklı {np.average([x[9] for x in Q], weights=w):.1f}')
for n, i, h in (('gerçek emir, geçince', 3, 6), ('gerçek emir, değince', 4, 7), ('mumla ölçü (olc.py)', 5, 8)):
    v = np.array([x[i] for x in Q]); f = np.array([x[h] for x in Q]); d = np.array([np.average(v[day == q], weights=w[day == q]) for q in np.unique(day)])
    print(f'  {n:22s} dolan %{np.average(f, weights=w) * 100:.1f} · tasarruf {np.average(v, weights=w):+.2f} bp · gecelere göre {d.mean():+.2f} ± {d.std(ddof=1) / len(d) ** .5:.2f}')
v = np.array([x[3] - x[5] for x in Q]); d = np.array([np.average(v[day == q], weights=w[day == q]) for q in np.unique(day)]); print(f'  fark (geçince − mum): {np.average(v, weights=w):+.2f} bp · gecelere göre {d.mean():+.2f} ± {d.std(ddof=1) / len(d) ** .5:.2f}')
