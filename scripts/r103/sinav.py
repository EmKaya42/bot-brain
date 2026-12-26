# Research 103, second test: the six conditions of bt/r41/hipotez103.md ("İKİNCİ SINAV"), written before the second test's data was there.
# usage: python3 -I sinav.py <basket's daily values: OUT=<file> of basket-test.mjs> <out.jsonl of indir.py> …
# A night's saving belongs to the day that begins with it (setting 00:04, correction 00:19, then the day's prices). The other way round (the day that ends with it) is printed too.
import os, sys, json, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from olc import one, cost, report, RULES, TAKER, tt
R = [json.loads(l) for f in sys.argv[2:] for l in open(f)]; DAY = 86400000
# 1. is the data sound? every trade has its 100 minutes in order, no zero, high and low around open and close; no trade twice
bad = []; jump = []
for r in R:
    k = r['k']; v = np.array([[float(x) for x in q[1:]] for q in k]) if k else np.zeros((0, 4)); name = f"{r['coin']} {np.datetime64(int(r['t']), 'ms').astype('datetime64[D]')}"
    if [q[0] for q in k] != list(range(100)): bad.append(name + f' {len(k)} mum'); continue
    if (v <= 0).any() or (v[:, 1] < v.max(1)).any() or (v[:, 2] > v.min(1)).any(): bad.append(name + ' bozuk')
    x = np.abs(np.log(v[1:, 3] / v[:-1, 3])).max()
    if x > .15: jump.append(f'{name} %{x * 100:.0f}')
twice = len(R) - len({(r['t'], r['coin']) for r in R})
print(f'veri: {len(R)} işlem, {len({r["t"] for r in R})} gece · bozuk ya da eksik {len(bad)} {bad[:5]} · iki kez {twice} · bir dakikada %15 oynayan {len(jump)} {jump[:8]}')
# 2. the rules
out = report(R)
# 3. the account with it
eq = json.load(open(sys.argv[1])); D = np.array([x[0] for x in eq]); e = np.array([x[1] for x in eq]); r0 = e[1:] / e[:-1] - 1; d0 = D[1:]   # return of the UTC day d0
def nights(rule):
    s = {}
    for r in R:
        q = one(r)
        if q is not None: s[r['t']] = s.get(r['t'], 0) + q[1] * (TAKER - cost(q[0], q[2], q[3], RULES[rule][1], RULES[rule][2])[0]) / 1e4
    return s
def three(r): c = np.cumprod(1 + r); return -r.min() * 100, (1 - c / np.maximum.accumulate(np.r_[1, c])[1:]).max() * 100, r.std() * 100
s = nights(0); grow = {}
for name, shift in (('gecenin başlattığı gün', 0), ('gecenin bitirdiği gün', DAY)):
    a = np.array([s.get(d + shift, 0) for d in d0]); hit = sum(d + shift in s for d in d0); x, y = three(r0), three(r0 + a); grow[shift] = [v / u - 1 for u, v in zip(x, y)]
    print(f'sepetin günlük sonucu ({name}, {hit} gece eşleşti): en kötü gün −{x[0]:.3f} → −{y[0]:.3f}, en büyük düşüş {x[1]:.3f} → {y[1]:.3f}, günlük oynama {x[2]:.4f} → {y[2]:.4f} · değişim ' + ' '.join(f'%{g * 100:+.2f}' for g in grow[shift]))
v = np.array([s[t] for t in sorted(s)]) * 100; w = sorted(s, key=s.get)[:6]
print(f'geceler: {(v > 0).mean() * 100:.0f}% kazandı · en kötüleri', ' · '.join(f"{np.datetime64(int(t), 'ms').astype('datetime64[D]')} %{s[t] * 100:+.3f}" for t in w))
A = out['A: 3 dk, 1 adım']; near = [out[k][0] for k in ('  2 dk', '  5 dk', '  3 dk, 2 adım')]
C = [('1. ortalama ≥ 2 bp, t ≥ 3', A[0] >= 2 and A[1] >= 3), ('2. iki yarıda da artı', A[2] > 0 and A[3] > 0), ('3. komşular artı', min(near) > 0), ('4. 55 günde ≥ +0,10 puan', A[4] >= .1), ('5. en kötü gün, düşüş ve oynama ≤ %1 büyür', max(grow[0]) <= .01), ('6. hiçbir gece %0,10\'dan fazla götürmez', v.min() >= -.1)]
for name, ok in C: print('  ', 'GEÇTİ ' if ok else 'KALDI ', name)
print('SONUÇ:', 'GEÇTİ' if all(ok for _, ok in C) and not twice and len(bad) < len(R) * .01 else 'KALDI')
# 4. the live code takes the close of the last waiting minute where this measure takes the open of the minute after it
g = np.array([q[0] * (q[3][7, 3] / q[3][8, 0] - 1) * 1e4 for r in R if (q := one(r)) is not None]); print(f'üçüncü dakikanın kapanışı ile dördüncünün açılışı: işlem yönünde ortalama fark {g.mean():+.2f} bp, ortanca büyüklük {np.median(np.abs(g)):.2f}')
