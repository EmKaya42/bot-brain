# Research 104: every SHORT the live rules opened in the 39 wide sets, each once with its share of the account (days covered by several sets are averaged). Rule: bt/r41/hipotez104.md
# First the trades: cd <bt> && DUMP=Pqs20gsu60 JOBS=r99_jobs.txt sh …/scripts/run43.sh r102d s20gsu60
# usage: python3 -I liste.py <bt folder> <out.json> [share of the signals, default .45]      out: {trades: [[T, coin, share of the account, entry, sets]], days: [every covered day (UTC day number)]}
import sys, json, os
BT, OUT = sys.argv[1:3]; K = float((sys.argv[3:] + ['.45'])[0]); DAY = 86400000; cover, L = {}, {}
for ln in open(f'{BT}/r99_jobs.txt'):
    if not ln.strip(): continue
    s = os.path.basename(ln.split()[0]); T = json.load(open(f'{BT}/bn/trades_{s}_Pqs20gsu60.json')); assert T, s
    days = {t['openedAt'] // DAY for t in T}
    for d in range(min(days), max(days) + 1): cover[d] = cover.get(d, 0) + 1
    for t in T:
        assert t['dir'] == 'SHORT' and t['sizePct'] > 0; x = L.setdefault((t['openedAt'], t['coin']), [0, t['entry'], 0]); assert abs(x[1] / t['entry'] - 1) < 1e-3, (s, t['coin'], x[1], t['entry']); x[0] += t['sizePct'] / 100 * K; x[2] += 1
R = [[T, c, x[0] / cover[T // DAY], x[1], x[2]] for (T, c), x in sorted(L.items())]; D = sorted(cover)
json.dump({'trades': R, 'days': D}, open(OUT, 'w')); w = sum(r[2] for r in R)
print(f'{sum(r[4] for r in R)} kayıt, {len(R)} ayrı işlem, {len({r[1] for r in R})} coin, {len(D)} gün · 55 günde girişlerin toplamı hesabın {w / len(D) * 55:.1f} katı · dakikaya göre:', {m: sum(1 for r in R if r[0] // 60000 % 15 == m) for m in range(15) if any(r[0] // 60000 % 15 == m for r in R)})
