# Research 92, inputs: Binance's volatility index (BTC, ETH; every second, 20 Jun 2023 – 24 Dec 2026) at every 5th minute, the real option chain of 2023 (hourly), BTC/ETH 5-minute candles
import sys, os, subprocess, zipfile, datetime as D, numpy as np
from concurrent.futures import ThreadPoolExecutor
O = sys.argv[1]; B = 'https://s3-ap-northeast-1.amazonaws.com/data.binance.vision/data/'; UTC = D.timezone.utc; MS5 = 300000
def get(url, p):
    for k in range(5):
        r = subprocess.run(['curl', '-s', '--max-time', '60', '-o', p, '-w', '%{http_code}', B + url], capture_output=True, text=True).stdout.strip()
        if r == '200': return True
        if r in ('404', '403'):
            if os.path.exists(p): os.remove(p)
            return False
    raise RuntimeError(url + ' ' + r)
def text(p):
    with zipfile.ZipFile(p) as z: return z.read(z.namelist()[0]).decode()
days = lambda a, b: [(a + D.timedelta(days=i)) for i in range((b - a).days + 1)]
def bvol(a):
    s, d = a; p = f'{O}/tmp/{s}-{d}.zip'
    if not get(f'option/daily/BVOLIndex/{s}/{s}-BVOLIndex-{d}.zip', p): return s, d, None
    t0 = int(D.datetime(d.year, d.month, d.day, tzinfo=UTC).timestamp() * 1000); v = np.full(288, np.nan); n = 0; lo, hi = 1e9, 0
    for l in text(p).split('\n')[1:]:
        if not l: continue
        n += 1; t = int(l[:13]); i, r = divmod(t - t0, MS5)
        if r < 60000 and 0 <= i < 288 and np.isnan(v[i]): v[i] = float(l.rsplit(',', 1)[1])       # the first value of the 5-minute span, at most a minute late
    os.remove(p); return s, d, (v, n)
def main_bvol():
    D0, D1 = D.date(2023, 6, 20), D.date(2026, 12, 24); L = days(D0, D1); out = {}; miss = []
    with ThreadPoolExecutor(16) as ex:
        for s, d, r in ex.map(bvol, [(s, d) for s in ('BTCBVOLUSDT', 'ETHBVOLUSDT') for d in L]):
            if r is None: miss.append(f'{s} {d}'); r = (np.full(288, np.nan), 0)
            out.setdefault(s[:3], []).append(r)
    np.savez(f'{O}/bvol.npz', t=np.array([int(D.datetime(d.year, d.month, d.day, tzinfo=UTC).timestamp() * 1000) + i * MS5 for d in L for i in range(288)]), **{c: np.concatenate([v for v, _ in r]) for c, r in out.items()}, **{c + '_n': np.array([n for _, n in r]) for c, r in out.items()})
    print('bvol', len(L), 'gün · eksik dosya', len(miss), miss[:5], flush=True)
def eoh(a):
    s, d = a; p = f'{O}/eoh/{s}-{d}.zip'; return 1 if os.path.exists(p) else int(get(f'option/daily/EOHSummary/{s}/{s}-EOHSummary-{d}.zip', p))
def main_eoh():
    L = days(D.date(2023, 5, 18), D.date(2023, 10, 23))
    with ThreadPoolExecutor(8) as ex: r = list(ex.map(eoh, [(s, d) for s in ('BTCUSDT', 'ETHUSDT') for d in L]))
    print('eoh', len(L), 'gün ·', sum(r), 'dosya', flush=True)
def kl(a):
    s, kind, x = a; p = f'{O}/tmp/{s}-{x}.zip'
    if not get(f'futures/um/{kind}/klines/{s}/5m/{s}-5m-{x}.zip', p): return s, None, x
    R = [[float(y) for y in l.split(',')[:6]] for l in text(p).split('\n') if l and l[0].isdigit()]; os.remove(p); return s, np.array(R), x
def main_kl():
    M = [f'{y}-{m:02}' for y in (2021, 2022, 2023, 2024, 2025, 2026) for m in range(1, 13) if (y, m) < (2026, 12)]; J = [(s, 'monthly', m) for s in ('BTCUSDT', 'ETHUSDT') for m in M] + [(s, 'daily', f'2026-12-{d:02}') for s in ('BTCUSDT', 'ETHUSDT') for d in range(1, 25)]; out = {}; miss = []
    with ThreadPoolExecutor(8) as ex:
        for s, r, x in ex.map(kl, J):
            if r is None: miss.append(f'{s} {x}'); continue
            out.setdefault(s[:3], []).append(r)
    A = {c: np.concatenate(r) for c, r in out.items()}; np.savez(f'{O}/mum5.npz', **A); print('mum', {c: (len(a), D.datetime.fromtimestamp(a[0, 0] / 1000, UTC).isoformat(), D.datetime.fromtimestamp(a[-1, 0] / 1000, UTC).isoformat(), int((np.diff(a[:, 0]) != MS5).sum())) for c, a in A.items()}, 'eksik', miss, flush=True)
for w in sys.argv[2:]: {'bvol': main_bvol, 'eoh': main_eoh, 'kl': main_kl}[w]()
