# B, neighbours, doubled costs, C — by the rule written in hipotez92.md
import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); import numpy as np, kural as k, gercek as g, collections, pickle, time
from concurrent.futures import ProcessPoolExecutor
D1, DM, D2 = g.H1 // 24, g.HM // 24, g.H2 // 24 - 1; Y = 365 ** .5; sh = lambda x: x.mean() / x.std() * Y if x.std() > 0 else float('nan'); M = {}
def one(a):
    c, nm, R = a
    if c not in M: M[c] = g.market(c)
    t, s = k.run(M[c], g.H1, g.H2, {**k.RULE, **R}); return c, nm, t, s, k.daily(t, D1, D2)
def book(jobs):
    with ProcessPoolExecutor(4) as ex: return list(ex.map(one, jobs))
if __name__ == '__main__':
    V = {'canlı': {}}; N = {}
    base = [('0.15', {'delta': .15}), ('0.25', {'delta': .25})]; r = book([(c, d, R) for d, R in base for c in ('BTC', 'ETH')])
    print('dönem', D1, D2, D2 - D1 + 1, 'gün'); mix = sum(x[4] for x in r) / 4
    for c, nm, t, s, d in r:
        q = np.array([p['pnl'] / p['max'] for p in t]); w = collections.Counter(p['why'] for p in t); h = np.array([p['end'] - p['h'] for p in t]) / 24
        print(f"  {c} Δ{nm}: {len(t)} işlem · işlem başına {q.mean() * 100:+.2f}% (±{q.std() / len(q) ** .5 * 100:.2f}) of en büyük zarar · kazanan %{(q > 0).mean() * 100:.0f} · süre {h.mean():.1f} gün · Sharpe {sh(d):+.2f} (ilk {sh(d[:DM - D1]):+.2f}, son {sh(d[DM - D1:]):+.2f}) · toplam {d.sum() * 100:+.0f}% · {dict(w)} · beklenen saatler {dict(sorted(s.items(), key=lambda z: -z[1])[:4])}")
    cum = np.cumsum(mix); dd = (np.maximum.accumulate(np.r_[0, cum]) - np.r_[0, cum]).max(); yrs = [(y, mix[(np.arange(D1, D2 + 1).astype('datetime64[D]').astype('datetime64[Y]').astype(int) + 1970) == y].sum() * 100) for y in range(2023, 2027)]
    print(f'B karışım: Sharpe {sh(mix):+.2f} · ilk yarı {mix[:DM - D1].sum() * 100:+.1f}% (Sharpe {sh(mix[:DM - D1]):+.2f}) · son yarı {mix[DM - D1:].sum() * 100:+.1f}% ({sh(mix[DM - D1:]):+.2f}) · en büyük düşüş {dd * 100:.1f}% · yıllar ' + ' '.join(f'{y}:{v:+.1f}' for y, v in yrs) + ' (birim: bir açılışın en büyük zararı = %100)')
    np.savez(f'{g.O}/seri.npz', mix=mix, d1=D1, **{f'{c}_{nm}': d for c, nm, t, s, d in r}); pickle.dump([(c, nm, t, s) for c, nm, t, s, d in r], open(f'{g.O}/islem.pkl', 'wb'))
