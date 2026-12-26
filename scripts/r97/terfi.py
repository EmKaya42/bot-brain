# Promotion test for a rule of the lab (CLAUDE.md, "küçük ama kesin"): 0.45 x signals + 0.65 x basket on the wide date ranges, every calendar day once.
# usage: SCRATCH=<scratchpad> python3 -W ignore terfi.py <folder>/<base> <folder>/<candidate>[=][:<folder>/<neighbour>,…] …      "=": the rule lowers the risk, so it is judged at equal volatility
# Research 101: terfi.py r101/s20gsu60 r101/s20gsu60h0:r101/s20gsu60h01,r101/s20gsu60h230 r101/s20gsu60tp25:r101/s20gsu60tp225,r101/s20gsu60tp275 r101/s20gsu60h12
# Research 102: terfi.py r101/s20gsu60 r102/s20gsu60bx r102/s20gsu60bu r102/s20gsu60rj= r102/s20gsu60f1 r102/s20gsu30:r99/s20gsu45
import sys; ARG = sys.argv[1:]; sys.argv = sys.argv[:1]
from pay100 import *
K, G = .45, .65
def get(name): f, v = name.split('/'); return load(f'{f}:Pq{v}', J)
base = get(ARG[0]); ds, a = series(base, K, G); half = np.arange(len(ds)) < len(ds) // 2; per = lambda cv: np.array([np.prod(1 + K * x + G * B4[i]) - 1 for d, x, i in cv]) * 100; pa = per(base)
block = lambda e, n=20: tt(np.array([v.mean() for v in np.array_split(e, len(e) // n)]))      # the same t with blocks of about 20 days
print(f'taban {ARG[0]}: {len(base)} dönem, {len(ds)} gün, 55 günde {a.mean() * 5500:+.2f}, Sharpe {sh55(a):.2f}, düşüş {dd(a):.1f}, kötü 55 gün {w55(ds, a):.1f}')
def one(name, eq=False):
    cv = get(name); d2, c = series(cv, K, G); assert (d2 == ds).all() and len(cv) == len(base), name
    e = (c * a.std() / c.std() if eq else c) - a; pc = per(cv); y = [e[half].mean() * 5500, e[~half].mean() * 5500]; r = dict(m=e.mean() * 5500, plain=(c - a).mean() * 5500, t=tt(e), n=(pc > pa).mean() * 100, y=y, dd=dd(c), w=w55(ds, c))
    print(f'  {name:24s} fark {r["plain"]:+.2f} puan{" · eşit oynaklıkta " + format(r["m"], "+.2f") if eq else ""} (t {r["t"]:+.2f}, 20 günlük bloklarla {block(e):+.2f}; oynaması {e.std() * 100:.3f}) · dönemlerin %{r["n"]:.0f}\'inde iyi, %{(pc < pa).mean() * 100:.0f}\'inde kötü'
          f' · yarılar {y[0]:+.2f} / {y[1]:+.2f} · Sharpe {sh55(c):.2f} · düşüş {r["dd"]:.1f} · kötü 55 gün {r["w"]:.1f} · kötü gün {c.min() * 100:.1f}'); return r
for s in ARG[1:]:
    c, _, nb = s.partition(':'); eq = c.endswith('='); r = one(c.rstrip('='), eq); N = [one(q, eq)['m'] > 0 for q in nb.split(',') if q]
    q = [('1 t ≥ 3', r['t'] >= 3 and r['plain'] >= -.3), ('2 dönemlerin %65\'i', r['n'] >= 65), ('3 iki yarı', min(r['y']) > 0)] + ([('4 komşular', all(N))] if N else []) + [('5 düşüş ve kötü 55 gün', r['dd'] <= dd(a) and r['w'] >= w55(ds, a))]
    print(f'→ {c}:', ' · '.join(f'{n} {"geçti" if x else "KALDI"}' for n, x in q), '→', 'KALDI' if not all(x for _, x in q) else 'GEÇTİ' if N else 'komşuları da dene')
