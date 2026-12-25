# daily closes of BTC and ETH from Binance spot since 2018 (public)
import json, urllib.request, sys, time
out = sys.argv[1]
for c in ('BTC', 'ETH'):
    t, rows = 1514764800000, []
    while True:
        k = json.load(urllib.request.urlopen(f'https://data-api.binance.vision/api/v3/klines?symbol={c}USDT&interval=1d&startTime={t}&limit=1000', timeout=60))
        if not k: break
        rows += [[r[0], float(r[4])] for r in k]; t = k[-1][0] + 86400000
        if len(k) < 1000: break
        time.sleep(.2)
    assert all(b[0] - a[0] == 86400000 for a, b in zip(rows, rows[1:])), 'gap'
    json.dump(rows, open(f'{out}/{c}_1d.json', 'w')); print(c, len(rows), rows[0], rows[-1])
