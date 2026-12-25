# OKX's own index (BTC-USD, ETH-USD), hourly candles since the end of 2022
import json, subprocess, time, numpy as np
O = __import__('os').environ['SCRATCH'] + '/r92'; END = 1672358400000; out = {}
for c in ('BTC', 'ETH'):
    R, aft, bad = {}, '', 0
    while True:
        t0 = time.time(); r = subprocess.run(['curl', '-s', '--max-time', '20', f'https://www.okx.com/api/v5/market/history-index-candles?instId={c}-USD&bar=1H&limit=100{aft}'], capture_output=True, text=True).stdout
        try: j = json.loads(r); assert j['code'] == '0'
        except Exception:
            bad += 1
            if bad > 30: raise SystemExit(f'{c}: olmadı {r[:200]}')
            time.sleep(1); continue
        if not j['data']: break
        for x in j['data']: R[int(x[0])] = [float(v) for v in x[1:5]]
        last = int(j['data'][-1][0]); aft = f'&after={last}'
        if last < END: break
        time.sleep(max(0, .105 - (time.time() - t0)))
    a = np.array([[t, *R[t]] for t in sorted(R)]); out[c] = a; d = np.diff(a[:, 0]); print(c, len(a), 'saat', np.datetime64(int(a[0, 0]), 'ms'), '…', np.datetime64(int(a[-1, 0]), 'ms'), '· boşluk', int((d != 3600000).sum()), 'en uzun', d.max() / 3600000, '· yeniden', bad, flush=True)
np.savez(f'{O}/endeks.npz', **out)
