# Summary of a run43.sh round: every variant against the base, by group. usage: python3 -I sum43.py <folder> <base> [x = one line per period]
# avg/median = result in % per period (30-88 days, w1 and d6 = mean of five 24-day windows) · better/worse than the base in points
import glob, os, re, sys
R, base = sys.argv[1], sys.argv[2]
LONG = ['bull21', 'crash21', 'luna22', 'ftx22', 'calm23', 'bull24', 'aug24', 'chop25', 'oct25']; OLD = ['d4', 'd5', 'd90', 'd3', 'dall', 'd6', 'w1']
P, D, W, N, order = {}, {}, {}, {}, []
for f in sorted(glob.glob(f'{R}/n_*.txt')):
    s = re.match(r'n_(.+)_[\d.]+\.txt', os.path.basename(f)).group(1)
    for l in open(f).read().splitlines()[2:]:
        p = l.split()
        if len(p) < 9 or not re.match(r'^[PN]q', p[0]): continue
        v = p[0][2:]
        if v not in order: order.append(v)
        for d, x in ((N, p[1]), (P, p[3]), (D, p[4]), (W, l.split('|')[-1].split()[-1])): d.setdefault(v, {}).setdefault(s, []).append(float(x))
m = lambda d, v, s: sum(d[v][s]) / len(d[v][s])
sets = sorted({s for v in P for s in P[v]}); clean = [s for s in sets if s not in LONG + OLD]
if len(sys.argv) > 3:
    print('dönem   ' + ''.join(v.rjust(8) for v in order))
    for s in clean + LONG + OLD:
        if s in sets: print(f'{s:8}' + ''.join((f'{m(P, v, s):+.1f}' if s in P[v] else '—').rjust(8) for v in order))
med = lambda a: sorted(a)[len(a) // 2] if len(a) % 2 else sum(sorted(a)[len(a) // 2 - 1:len(a) // 2 + 1]) / 2
for g, ss in (('temiz (h…)', clean), ('uzun geçmiş + eski', LONG + OLD), ('hepsi', clean + LONG + OLD)):
    print(f'\n{g}\nkural    dönem    ort  medyan  kârda  tabandan iyi  fark ort      t  >10 kötü  maxDD  kötü gün ort / en  işlem')
    for v in order:
        q = [s for s in ss if s in P[v] and s in P.get(base, {})]
        if not q: continue
        a = [m(P, v, s) for s in q]; d = [m(P, v, s) - m(P, base, s) for s in q]; k = len(q); md = sum(d) / k
        sd = (sum((x - md) ** 2 for x in d) / (k - 1)) ** .5 if k > 1 else 0
        print(f'{v:8} {k:5} {sum(a)/k:+6.1f}  {med(a):+6.1f}  {sum(x > 0 for x in a):5}  {sum(x > 0 for x in d):12}  {md:+8.1f}  {md / (sd / k ** .5) if sd else 0:+5.1f}  {sum(x < -10 for x in d):8}'
              f'  {sum(m(D, v, s) for s in q)/k:5.1f}  {sum(m(W, v, s) for s in q)/k:+12.1f} / {min(min(W[v][s]) for s in q):+.1f}  {sum(m(N, v, s) for s in q)/k:5.0f}')
