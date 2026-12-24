# Research 78: reads the files of dakika.mjs. Same trades, other ways out: result per period in % of the account (sum of risk share x R after fees).
# usage: python3 -I dakika.py <out1.json> [out2.json ...]
import json, sys, math
R = [r for f in sys.argv[1:] for r in json.load(open(f))]
print(f'{len(R)} işlem · 5 dakikalık adım listedeki sonucu tekrar etmiyor: {sum(abs(r[7]["adim5"][1] - r[5]) > 0.01 for r in R)}')
P = {}
for r in R: P.setdefault(r[0], []).append(r)
new = [k for k in P if k.startswith('h')]
def per(n): return {k: sum(x[4] * x[7][n][0] for x in v) * 100 for k, v in P.items()}
def t(v): m = sum(v) / len(v); s = math.sqrt(sum((x - m) ** 2 for x in v) / (len(v) - 1)); return m, m / (s / math.sqrt(len(v))) if s else 0
D = {n: per(n) for n in R[0][7]}; mean = lambda v: sum(v) / len(v)
print(f'{len(P)} dönem ({len(new)} temiz)'); print('yol        dönem ort   işlem ort R   kârlı dönem')
for n, v in D.items(): print(f'{n:9s} {mean(v.values()):+8.2f} {mean([r[7][n][0] for r in R]):+12.4f} {sum(x > 0 for x in v.values()):8d}')
print('karşılaştırma      fark/dönem    t   iyi dönem   temiz / eski')
for a, b in [('adim1', 'adim5'), ('adim1g5', 'adim1'), ('adim1g10', 'adim1'), ('adim1g15', 'adim1'), ('d1', 'adim1'), ('d5s', 'd5'), ('d5', 'd1'), ('d15', 'd1'), ('d15', 'd5'), ('d30', 'd5'), ('d60', 'd5'), ('d5', 'adim5'), ('d5g10', 'd5')]:
    d = {k: D[a][k] - D[b][k] for k in P}; m, x = t(list(d.values())); print(f'{a + " − " + b:20s} {m:+6.2f} {x:+6.1f} {sum(y > 0 for y in d.values()):4d}/{len(d)}   {mean([d[k] for k in new]):+.2f} / {mean([d[k] for k in d if k not in new]):+.2f}')
