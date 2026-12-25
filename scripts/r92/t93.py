# hipotez93.md: do the option market's measures at 00:00 UTC say anything about the bot's result of the day that begins?
import numpy as np, datetime as D
O = __import__('os').environ['SCRATCH'] + '/r92'; z = np.load(f'{O}/olcu.npz'); D1 = int(z['d1']); tot = np.load(f'{O}/../r68/days.npz')['tot']; d0 = (D.date(2021, 1, 1) - D.date(1970, 1, 1)).days; day = lambda i: D.date(1970, 1, 1) + D.timedelta(days=int(i)); top = np.argsort(-tot)[:4]; print('botun en iyi günleri:', [(str(day(d0 + i)), round(tot[i] * 100, 1)) for i in top], '· en kötü', [(str(day(d0 + i)), round(tot[i] * 100, 1)) for i in np.argsort(tot)[:3]])
C = ('BTC', 'ETH'); m = lambda f: np.mean([f(c) for c in C], 0); g = lambda c, dy, dl, j: z[f'{c}_{dy}_{dl}'][:, j]; n = len(z['BTC_flow'])
def lag(x, k): return np.r_[np.full(k, np.nan), x[:-k]]
def roll(x, k): return np.array([np.nanmean(x[max(0, i - k + 1):i + 1]) if i >= k - 1 else np.nan for i in range(len(x))])
def ref(x, k): return np.array([np.nanmedian(x[max(0, i - k):i]) if i >= 30 and np.isfinite(x[max(0, i - k):i]).sum() > 20 else np.nan for i in range(len(x))])
def feats(dy=14, dl=.25, av=1, sh=7):
    rr = m(lambda c: (g(c, dy, dl, 1) - g(c, dy, dl, 2)) / g(c, dy, dl, 0)); a7 = m(lambda c: g(c, sh, .25, 0)); a28 = m(lambda c: g(c, 28, .25, 0)); fl = m(lambda c: z[c + '_flow']); F = {'korku farkı': rr, 'farkın 3 günlük değişimi': rr - lag(rr, 3), 'opsiyon akışı': fl, 'vade eğimi': a7 / a28 - 1, 'korku primi': a7 - m(lambda c: z[c + '_rv']), 'oynaklık düzeyi': a7 / ref(a7, 90) - 1}
    return {k: roll(v, av) if av > 1 else v for k, v in F.items()}
def tst(x, y):
    q = np.isfinite(x) & np.isfinite(y); x, y = x[q], y[q]; lo, hi = np.percentile(x, (1, 99)); x = np.clip(x, lo, hi); r = np.corrcoef(x, y)[0, 1]; return r * ((len(x) - 2) / (1 - r * r)) ** .5, len(x)
def nw(x, y, L):
    q = np.isfinite(x) & np.isfinite(y); x, y = x[q], y[q]; x = (np.clip(x, *np.percentile(x, (1, 99))) - x.mean()) / x.std(); e = x * (y - y.mean()); s = (e ** 2).mean() + 2 * sum((1 - l / (L + 1)) * (e[l:] * e[:-l]).mean() for l in range(1, L + 1)); return e.mean() / (s / len(e)) ** .5
i = np.arange(D1, D1 + n) - d0; ok = i < len(tot); y1 = np.full(n, np.nan); y1[ok] = tot[i[ok]]; y5 = np.array([tot[a:a + 5].sum() if a + 5 <= len(tot) else np.nan for a in i]); S = z['BTC_S']; b1 = np.r_[S[1:] / S[:-1] - 1, np.nan]; H = np.arange(n) < (D.date(2025, 1, 1) - day(D1)).days
if __name__ == '__main__':
    F = feats(); print(f'{int(ok.sum())} gün · botun ortalaması bu dönemde {np.nanmean(y1) * 100:+.3f}% bir günde, Sharpe {np.nanmean(y1) / np.nanstd(y1) * 365 ** .5:.2f}')
    for k, x in F.items():
        t, nn = tst(x, y1); th = tst(x[H], y1[H])[0], tst(x[~H], y1[~H])[0]; nb = [tst(feats(dy, dl, av)[k], y1)[0] for dy in (7, 14, 28) for dl in (.15, .25, .35) for av in (1, 3, 7)]
        print(f'  {k:26s} ertesi gün t {t:+.2f} ({nn} gün; ilk yarı {th[0]:+.2f}, son yarı {th[1]:+.2f}) · 5 gün t {nw(x, y5, 5):+.2f} · komşuların %{np.mean(np.sign(nb) == np.sign(t)) * 100:.0f}\'i aynı yönde · BTC ertesi gün t {tst(x, b1)[0]:+.2f} · bugünkü değer {x[np.isfinite(x)][-1]:+.3f} (ortanca {np.nanmedian(x):+.3f})')
