# Research 104, information only: what became of the trades whose waiting order was filled and of those it was not (R of the past test, with a market entry), and how many trades the "another coin" limit leaves out.
# usage: python3 -I bilgi.py <bt folder> <liste.json> <out.jsonl of indir.py>
import sys, os, json, glob, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from olc import one, cost, one_step, TAKER
R = {}
for f in glob.glob(f'{sys.argv[1]}/bn/trades_x*_Pqs20gsu60.json'):
    for t in json.load(open(f)): R.setdefault((t['openedAt'], t['coin']), []).append(t['R'])
Q, far = [], []
for r in map(json.loads, open(sys.argv[3])):
    if (q := one(r)) is None: continue
    x = abs(q[1][0, 0] * r['m'] / r['e'] - 1); far.append((x, r['coin'], r['t']))
    if x <= .015: c = cost(q[0], q[1], 3, one_step); Q.append((r['w'], c[1], TAKER - c[0], np.mean(R[(r['t'], r['coin'])]), r['t'] // 86400000))
w, hit, s, y, d = map(np.array, zip(*Q)); hit = hit == 1; days = np.unique(d)
def err(v, m): b = [np.average(v[m & (d == u)], weights=w[m & (d == u)]) for u in days if (m & (d == u)).any()]; return np.std(b, ddof=1) / len(b) ** .5
for n, m in (('dolan', hit), ('dolmayan', ~hit)): print(f'{n:9s} {m.sum():6d} işlem (%{w[m].sum() / w.sum() * 100:.0f}) · geçmiş testindeki sonucu {np.average(y[m], weights=w[m]):+.3f}R ± {err(y, m):.3f} · beklemek işlem başına {np.average(s[m], weights=w[m]):+.1f} bp')
far.sort(reverse=True); print(f'fiyatı %1,5\'ten çok ayrılan {sum(x[0] > .015 for x in far)}, %3\'ten çok {sum(x[0] > .03 for x in far)}, %10\'dan çok {sum(x[0] > .1 for x in far)} · coinleri', sorted({x[1] for x in far if x[0] > .015}))
