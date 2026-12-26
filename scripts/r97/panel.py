# Research 97: the exchange's monthly files lack 26-28 Feb and 1-2 Apr 2022 for a third of the coins (and a few days of BNX); the daily files have them. Puts those days
# into the four-hour panel (long/panel_dec.npz) and into the buyers' volume (r55/taker.npz). The files as they were are kept as …_eksik.npz.
# first: python3 delik.py (list of holes), doldur.py (download into long/fill)   usage: SCRATCH=<scratchpad> python3 panel.py
import os, re, zipfile, shutil, numpy as np
S = os.environ['SCRATCH']; B = S + '/bt/long'; H4 = 14400000; DAY = 86400000
def rows(f):
    with zipfile.ZipFile(f) as q: return [l.split(',') for l in q.read(q.namelist()[0]).decode().splitlines() if l[:1].isdigit()]
F = {f: rows(f'{B}/fill/{f}') for f in sorted(os.listdir(B + '/fill'))}
for path, key in ((B + '/panel_dec.npz', 'names'), (S + '/r55/taker.npz', 'sym')):
    old = path.replace('.npz', '_eksik.npz')
    if not os.path.exists(old): shutil.copy(path, old)
    z = {k: v for k, v in np.load(old).items()}; t0 = int(z['t0']); ix = {str(s): j for j, s in enumerate(z[key])}; n = same = 0
    for f, R in F.items():
        j = ix.get(re.match(r'([A-Z0-9]+)USDT-4h-', f).group(1))
        if j is None: continue
        if key == 'names':
            for r in R:
                i = (int(r[0]) - t0) // H4; v = [float(r[k]) for k in (1, 2, 3, 4, 7)]
                if np.isfinite(z['C'][i, j]): same += 1; assert abs(z['C'][i, j] / v[3] - 1) < 1e-5, (f, r[0]); continue      # a candle the monthly file has too must be the same one
                for k, x in zip('OHLCV', v): z[k][i, j] = x
                n += 1
        else:
            d = (int(R[0][0]) - t0) // DAY; q, b = sum(float(r[7]) for r in R), sum(float(r[10]) for r in R)
            if z['qv'][d, j] >= q * (1 - 1e-9): same += 1; continue
            z['qv'][d, j], z['tb'][d, j] = q, b; n += 1
    (np.savez if key == 'names' else np.savez_compressed)(path, **z); print(os.path.basename(path), 'eklenen', n, '· zaten olan', same)
