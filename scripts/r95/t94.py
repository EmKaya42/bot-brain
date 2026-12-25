# hipotez94.md: smaller after two very restless weeks? V = realised volatility of BTC and ETH over the last 14 finished days, rank among the last 180 days, size = 1.5 − rank
import numpy as np, datetime as D, warnings, sys; warnings.simplefilter('ignore')
S = __import__('os').environ['SCRATCH']; z = np.load(S + '/bt/long/panel_dec.npz', allow_pickle=True); nm = [str(x) for x in z['names']]; t0 = int(z['t0']) if np.issubdtype(z['t0'].dtype, np.number) else int(np.datetime64(str(z['t0'])).astype('datetime64[ms]').astype(int)); t0 = t0 if t0 > 1e12 else t0 * 1000; assert t0 % 86400000 == 0, t0
C = z['C'][5::6].astype(float); VOL = z['V'].reshape(-1, 6, len(nm)).sum(1).astype(float); d0 = t0 // 86400000; lr = np.vstack([np.full(len(nm), np.nan), np.diff(np.log(C), axis=0)])       # lr[k] = return of day d0 + k
tot = np.load(S + '/r68/days.npz')['tot']; dA = (D.date(2021, 1, 1) - D.date(1970, 1, 1)).days; n = len(tot); day = dA + np.arange(n); X = (D.date(2023, 1, 8) - D.date(1970, 1, 1)).days; exam = day < X
B, E = nm.index('BTC'), nm.index('ETH')
def vola(win, src):
    # known at 00:00 UTC of every day of `day`: only finished days
    out = np.full(n + 400, np.nan); first = dA - 400
    for i in range(n + 400):
        k = first + i - d0                                        # day being started; finished days: … k − 1
        if k - win < 1: continue
        w = lr[k - win:k]; s = lambda j: w[:, j].std(ddof=1) * 365 ** .5 if np.isfinite(w[:, j]).all() else np.nan
        if src == 'ikisi': out[i] = np.nanmean([s(B), s(E)])
        elif src in ('BTC', 'ETH'): out[i] = s(nm.index(src))
        else:
            v = VOL[max(0, k - 30):k].sum(0); v[~np.isfinite(w).all(0)] = -1; o = np.argsort(-v)[:60]; out[i] = np.median(w[:, o].std(0, ddof=1)) * 365 ** .5
    return out
def rank(v, k): return np.array([np.nan if np.isfinite(v[max(0, i - k):i]).sum() < 60 or not np.isfinite(v[i]) else np.mean(v[max(0, i - k):i][np.isfinite(v[max(0, i - k):i])] < v[i]) for i in range(400, n + 400)])
def nw(x, y, L):
    q = np.isfinite(x) & np.isfinite(y); x, y = x[q], y[q]; x = (x - x.mean()) / x.std(); e = x * (y - y.mean()); s = (e ** 2).mean() + 2 * sum((1 - l / (L + 1)) * (e[l:] * e[:-l]).mean() for l in range(1, L + 1)); return e.mean() / (s / len(e)) ** .5
y5 = np.array([tot[a:a + 5].sum() if a + 5 <= n else np.nan for a in range(n)]); sh = lambda v: v.mean() / v.std() * 365 ** .5; dd = lambda v: (np.maximum.accumulate(np.r_[0, np.cumsum(v)]) - np.r_[0, np.cumsum(v)]).max() * 100
gain = lambda w, q: sh((tot * w)[q]) - sh(tot[q])
if __name__ == '__main__':
    V = vola(14, 'ikisi'); r = rank(V, 180); w = 1.5 - r; ok = np.isfinite(r); print('boş gün', int((~ok).sum()), '· V bugün', round(V[-1] * 100, 1), 'sırası', round(r[-1], 2), '· ortalama büyüklük sınavda', round(w[exam & ok].mean(), 3), 'sonrası', round(w[~exam & ok].mean(), 3)); w = np.where(ok, w, 1.)
    for a, q in (('SINAV 2021 – 7 Oca 2023', exam), ('2023–2026 (işaretin görüldüğü yer)', ~exam), ('hepsi', exam | True)): print(f'  {a:36s} 5 gün t {nw(r[q], y5[q], 5):+.2f} · ertesi gün t {nw(r[q], tot[q], 1):+.2f} · Sharpe {sh(tot[q]):.2f} → {sh((tot * w)[q]):.2f} · toplam {tot[q].sum() * 100:+.0f} → {(tot * w)[q].sum() * 100:+.0f} · düşüş {dd(tot[q]):.1f} → {dd((tot * w)[q]):.1f} · en kötü gün {tot[q].min() * 100:.1f} → {(tot * w)[q].min() * 100:.1f} · beşte birler {[round(tot[q & ok & (r >= k / 5) & (r < (k + 1) / 5 + (k == 4))].mean() * 100, 3) for k in range(5)]}')
