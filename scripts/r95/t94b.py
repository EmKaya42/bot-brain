# conditions 3 and 4 of hipotez94.md: neighbours and chance
from t94 import *
r0 = rank(vola(14, 'ikisi'), 180); base = {}; res = []
for src in ('ikisi', 'BTC', 'ETH', '60'):
    for win in (7, 14, 21, 30):
        v = vola(win, src)
        for k in (90, 180, 365):
            r = rank(v, k); w = np.where(np.isfinite(r), 1.5 - r, 1.); a = tot * w; res.append((src, win, k, gain(w, exam), gain(w, ~exam), sh(a) - sh(tot), dd(a), dd(a / a.std() * tot.std())))
g1, g2, g, d1, d2 = (np.array([x[j] for x in res]) for j in (3, 4, 5, 6, 7)); print(f'{len(res)} komşu · sınavda Sharpe artan {np.mean(g1 > 0) * 100:.0f}% · 2023–26 {np.mean(g2 > 0) * 100:.0f}% · ikisinde de {np.mean((g1 > 0) & (g2 > 0)) * 100:.0f}% · bütün dönem artışı ortanca {np.median(g):+.2f} ({g.min():+.2f} … {g.max():+.2f}) · düşüş ortanca {np.median(d1):.1f} (aynı oynaklıkta {np.median(d2):.1f}; bugünkü {dd(tot):.1f})')
for nm, j in (('kaynak', 0), ('pencere', 1), ('sıra', 2)): print('  ' + nm, {u: (round(float(np.mean([x[3] for x in res if x[j] == u])), 2), round(float(np.mean([x[4] for x in res if x[j] == u])), 2), round(float(np.mean([x[7] for x in res if x[j] == u])), 1)) for u in dict.fromkeys(x[j] for x in res)}, '(sınav, 2023–26, aynı oynaklıkta düşüş)')
rng = np.random.default_rng(94); w = 1.5 - r0; real = sh(tot * w) - sh(tot); sim = []; real1 = gain(w, exam)
for _ in range(2000): s = rng.integers(30, n - 30); sim.append(sh(tot * np.roll(w, s)) - sh(tot))
sim = np.array(sim); print(f'şans: gerçek artış {real:+.3f} · rastgele kaydırılanların ortalaması {sim.mean():+.3f}, %95\'i {np.percentile(sim, 95):+.3f}, en büyüğü {sim.max():+.3f} · gerçeğin üstünde kalan %{np.mean(sim >= real) * 100:.2f}')
a = tot * w; c = tot.std() / a.std(); print(f'aynı günlük oynaklıkta (× {c:.3f}): toplam {tot.sum() * 100:.0f} → {(a * c).sum() * 100:.0f} · düşüş {dd(tot):.1f} → {dd(a * c):.1f} · en kötü gün {tot.min() * 100:.1f} → {(a * c).min() * 100:.1f}')
H = 55; f = lambda x: np.array([x[i:i + H].sum() for i in range(0, n - H + 1)]) * 100; A, Bq = f(tot), f(a * c); print(f'55 günlük pencereler: ort {A.mean():+.1f} → {Bq.mean():+.1f} · kârda {np.mean(A > 0) * 100:.0f}% → {np.mean(Bq > 0) * 100:.0f}% · kötü %5 {np.percentile(A, 5):.1f} → {np.percentile(Bq, 5):.1f} · en kötü {A.min():.1f} → {Bq.min():.1f} · yeni daha iyi {np.mean(Bq > A) * 100:.0f}%')
yr = (day.astype('datetime64[D]').astype('datetime64[Y]').astype(int) + 1970); print('yıllar', {int(y): (round(tot[yr == y].sum() * 100), round((a * c)[yr == y].sum() * 100)) for y in np.unique(yr)})
df = a * c - tot; m = df.reshape(-1)[: n // 27 * 27].reshape(-1, 27).sum(1); print(f'fark (aynı oynaklıkta) günlük t {df.mean() / df.std() * n ** .5:+.2f} · 27 günlük bloklarla t {m.mean() / m.std(ddof=1) * len(m) ** .5:+.2f}')
