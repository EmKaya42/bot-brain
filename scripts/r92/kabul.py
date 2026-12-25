# is the curve good enough? The real trades of the NEXT hour, priced with the curve known before it. No strategy result here.
import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); import numpy as np, bs
O = __import__('os').environ['SCRATCH'] + '/r92'; HR = 3600000
def join(c):
    C, Y = np.load(f'{O}/hucre_{c}.npz')['c'], np.load(f'{O}/yuzey_{c}.npz')['y']; key = lambda e, h: (e // HR).astype(np.int64) * 1000003 + h.astype(np.int64); ky = key(Y[:, 0], Y[:, 1]); o = np.argsort(ky); ky, Y = ky[o], Y[o]; k = key(C[:, 0], C[:, 1]); i = np.clip(np.searchsorted(ky, k), 0, len(ky) - 1); m = ky[i] == k; return C[m], Y[i[m]]
if __name__ == '__main__':
    for c in ('BTC', 'ETH'):
        X, Y = join(c); T = (X[:, 0] - (X[:, 1] + .5) * HR) / 864e5; m = T > .1; X, Y, T = X[m], Y[m], T[m]; x, sd, cp = X[:, 6], X[:, 4], X[:, 3]; yr = (X[:, 1] * HR).astype('datetime64[ms]').astype('datetime64[Y]').astype(int) + 1970; t = T / 365; K = np.exp(x * np.sqrt(t))
        v, mid = bs.curve(Y, 1., K, cp, sd, t), bs.curve(Y, 1., K, cp, 0, t); pa, pp, pm = bs.price(1., K, X[:, 5], t, cp), bs.price(1., K, v, t, cp), bs.price(1., K, mid, t, cp); D = np.abs(bs.delta(1., K, mid, t, cp)); e = pp / pa - 1; big = pa > .0008; near = (D > .1) & (D < .3) & (T > 2) & (T < 12) & big; q = lambda m: f'{np.median(np.abs(e[m])) * 100:4.1f}/{np.median(e[m]) * 100:+.1f}'
        print(f'== {c} · 0,10–0,30 delta, 2–12 gün: ortanca |hata| {np.median(np.abs(e[near])) * 100:.1f}% · yanlılık {np.median(e[near]) * 100:+.1f}% · alım {q(near & (cp > 0))} · satım {q(near & (cp < 0))} · hücre {near.sum()}')
        for y in range(2023, 2027):
            w = yr == y; s = lambda a, b: (D > a) & (D < b) & w & (T > 2) & (T < 12) & big; h = lambda m: (np.median((pa / pm)[m & (sd > 0)]) - np.median((pa / pm)[m & (sd < 0)])) / 2 * 100
            print(f'  {y}: hepsi {q(near & w)} alım {q(near & w & (cp > 0))} satım {q(near & w & (cp < 0))} · kanat delta .03-.10 alım {q(s(.03, .1) & (cp > 0))} satım {q(s(.03, .1) & (cp < 0))} · .3-.6 {q(s(.3, .6))} · ödenen yarım makas % (.03-.08 .08-.12 .12-.18 .20-.30 .40-.60): ' + ' '.join(f'{h(s(a, b)):.1f}' for a, b in ((.03, .08), (.08, .12), (.12, .18), (.2, .3), (.4, .6))))
        print('  gün sayısına göre (delta .1–.3):', ' '.join(f'{a}-{b}g:{q((D > .1) & (D < .3) & (T > a) & (T < b))}' for a, b in ((.1, .5), (.5, 1), (1, 2), (2, 4), (4, 8), (8, 12), (12, 20), (20, 35))))
