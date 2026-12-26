# Research 102, extra information (no rule comes from it): the result R of the live rules' past trades by market breadth at entry = share of the coins whose charts agree in the trade's direction,
# and whether that share was rising or falling against 4 hours before. Every calendar day once (days covered by several date ranges are averaged). Standard errors by day (trades of one day are not independent).
# First the trades: cd <bt> && DUMP=Pqs20gsu60 JOBS=r99_jobs.txt sh …/scripts/run43.sh r102d s20gsu60      then: python3 -I pay_grup.py <bt folder> [variant]
import sys, json, glob, os, numpy as np
BT, V = sys.argv[1], (sys.argv[2:] + ['Pqs20gsu60'])[0]; DAY = 86400000; G = ['%5 altı', '%5–20', '%20+ artan', '%20+ azalan']; rng = np.random.default_rng(1)
cover, S, N = {}, {}, {}
for ln in open(f'{BT}/r99_jobs.txt'):
    if not ln.strip(): continue
    s = ln.split()[0]; m = json.load(open(f'{BT}/{s}.meta.json')); T = json.load(open(f'{BT}/bn/trades_{os.path.basename(s)}_{V}.json')); assert T, s
    days = {t['openedAt'] // DAY for t in T}; lo, hi = min(days), max(days)
    for d in range(lo, hi + 1): cover[d] = cover.get(d, 0) + 1
    for t in T:
        b, x, d = t['brS'], t['brD'], t['openedAt'] // DAY; g = 0 if b < .05 else 1 if b < .2 else 3 if x is not None and x < 0 else 2
        S.setdefault(d, np.zeros(4))[g] += t['R']; N.setdefault(d, np.zeros(4))[g] += 1
D = np.array(sorted(S)); w = np.array([1 / cover[d] for d in D])[:, None]; s = np.array([S[d] for d in D]) * w; n = np.array([N[d] for d in D]) * w
def rep(s, n): return s.sum(0) / n.sum(0), s.sum() / n.sum()
m, al = rep(s, n); B = [rep(s[i], n[i]) for i in (rng.integers(0, len(D), len(D)) for _ in range(2000))]; e = np.std([b[0] for b in B], 0)
print(f'{V}: {n.sum():.0f} işlem (her gün bir kez), {len(D)} gün, ortalama {al:+.3f}R ± {np.std([b[1] for b in B]):.3f}')
for i, g in enumerate(G): print(f'  {g:12s} {n.sum(0)[i]:6.0f} işlem (%{n.sum(0)[i] / n.sum() * 100:.0f}) · ortalama {m[i]:+.3f}R ± {e[i]:.3f} · toplam {s.sum(0)[i]:+.0f}R')
for a, b in ((1, 0), (1, 2), (3, 2)): d = [q[0][a] - q[0][b] for q in B]; print(f'  {G[a]} − {G[b]}: {m[a] - m[b]:+.3f}R ± {np.std(d):.3f} (t {(m[a] - m[b]) / np.std(d):+.1f})')
half = np.arange(len(D)) < len(D) // 2
for q, lab in ((half, 'ilk yarı'), (~half, 'ikinci yarı')): print(f'  {lab}:', ' · '.join(f'{g} {x:+.3f}' for g, x in zip(G, rep(s[q], n[q])[0])))
