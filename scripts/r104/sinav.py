# Research 104: the nine conditions of bt/r41/hipotez104.md, written before any minute price was there.
# usage: SCRATCH=<scratchpad> python3 -W ignore sinav.py <okx.json> <binance.json of olc.py>
# The eighth condition (the same measure on 16 days of single trades) was not run: the sixth had already decided.
import sys, os, json, numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'r97')); A, B = [os.path.abspath(f) for f in sys.argv[1:3]]; O, X = json.load(open(A)), json.load(open(B))
import pay100 as p
K = '3 dk, 1 adım'; m, l, x = O['mum'][K], O['canli'][K], X['mum'][K]; s = dict(zip(O['days'], O['gun'])); ds, now = p.ds, p.new; add = np.array([s.get(int(d), 0) for d in ds]); w = now + add
three = lambda r: (-r.min() * 100, p.dd(r), r.std() * 100); a, b = three(now), three(w); grow = [v / u - 1 for u, v in zip(a, b)]
print(f'botun günlük sonucu ({len(ds)} gün, {sum(int(d) in s for d in ds)} günü eşleşti): en kötü gün −{a[0]:.3f} → −{b[0]:.3f}, en büyük düşüş {a[1]:.2f} → {b[1]:.2f}, oynama {a[2]:.4f} → {b[2]:.4f} · 55 günde {now.mean() * 5500:+.2f} → {w.mean() * 5500:+.2f} · Sharpe {p.sh55(now):.2f} → {p.sh55(w):.2f}')
g = np.array(O['gun']) * 100; print(f'günler: %{(g[g != 0] > 0).mean() * 100:.0f} kazandı · en kötüleri', ' · '.join(f"{np.datetime64(O['days'][i], 'D')} %{g[i]:+.3f}" for i in np.argsort(g)[:6]))
C = [('1. ortalama ≥ 1,0 bp ve t ≥ 3', m[0] >= 1 and m[1] >= 3, f'{m[0]:+.2f} bp, t {m[1]:+.1f}'), ('2. iki yarıda da artı', m[2] > 0 and m[3] > 0, f'{m[2]:+.3f} / {m[3]:+.3f} puan'), ('3. komşular 2 ve 5 dakika artı', min(O['mum'][k][0] for k in ('2 dk', '5 dk')) > 0, ' / '.join(f"{O['mum'][k][0]:+.2f}" for k in ('2 dk', '5 dk')) + ' bp'),
     ('4. 55 günde ≥ +0,10 puan', m[4] >= .1, f'{m[4]:+.3f}'), ('5. en kötü gün, düşüş, oynama ≤ %1 büyür', max(grow) <= .01, ' '.join(f'%{v * 100:+.2f}' for v in grow)), ('6. hiçbir gün hesabın %0,10\'undan fazlasını götürmez', g.min() >= -.1, f'%{g.min():+.3f}'),
     ('7. Binance: artı ve t ≥ 2', x[0] > 0 and x[1] >= 2, f'{x[0]:+.2f} bp, t {x[1]:+.1f}, {X["n"]} işlem'), ('9. canlıya yazılacak hal ≥ 1,0 bp, t ≥ 3, iki yarı artı', l[0] >= 1 and l[1] >= 3 and l[2] > 0 and l[3] > 0, f'{l[0]:+.2f} bp, t {l[1]:+.1f}, {l[2]:+.3f} / {l[3]:+.3f}')]
for n, ok, t in C: print('  ', 'GEÇTİ ' if ok else 'KALDI ', n, '·', t)
print('SONUÇ:', 'GEÇTİ' if all(ok for _, ok, _ in C) else 'KALDI')
