# Research 97: downloads the days that are missing in the monthly 4-hour files (list of delik.py) from the exchange's daily files into long/fill; then panel.py puts them into the panel
# usage: SCRATCH=<scratchpad> python3 -I doldur.py
import json, os, subprocess, datetime as D
S = os.environ['SCRATCH']; B = S + '/bt/long/fill'; BASE = 'https://s3-ap-northeast-1.amazonaws.com/data.binance.vision/data/futures/um/daily/klines'; os.makedirs(B, exist_ok=True); L = []
for s, a, b in json.load(open(S + '/r97/delik.json')):
    if (b - a) // 14400000 + 1 > 150 and s != 'BNX': continue      # another contract years later (ANT, NU) or a long halt (ICP, TLM), not a hole
    L += [(s, D.datetime.fromtimestamp(d * 86400, D.timezone.utc).strftime('%Y-%m-%d')) for d in range(a // 86400000, b // 86400000 + 1)]
subprocess.run(['curl', '-s', '-f', '--retry', '3', '-Z', '--parallel-max', '12', '-K', '-'], text=True, input=''.join(f'url = "{BASE}/{s}USDT/4h/{s}USDT-4h-{d}.zip"\noutput = "{B}/{s}USDT-4h-{d}.zip"\n' for s, d in L))
have = [x for x in L if os.path.exists(f'{B}/{x[0]}USDT-4h-{x[1]}.zip')]; print(len(L), 'gün istendi,', len(have), 'indi; olmayanlar:', [x for x in L if x not in have])
