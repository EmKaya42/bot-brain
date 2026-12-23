# Research 54: one continuous 4H history of every USDT perpetual of Binance's public archive, delisted ones included (no survivorship bias), 2020 → now.
# → long/<SYM>.npz: k = [t, o, h, l, c, quote volume] per closed 4H bar, f = [t, funding rate]
# usage (from scratchpad/bt): python3 -I /home/user/bot-brain/scripts/fetch-long.py list|get|build
import sys, os, json, re, zipfile, subprocess
from concurrent.futures import ThreadPoolExecutor
import numpy as np
BASE = 'https://s3-ap-northeast-1.amazonaws.com/data.binance.vision'
HERE = os.getcwd(); OUT = os.path.join(HERE, 'long'); RAW = os.path.join(OUT, 'raw'); LIST = os.path.join(OUT, 'keys.json')
STABLE = {'USDC', 'BUSD', 'TUSD', 'USDP', 'FDUSD', 'DAI', 'EUR', 'GBP', 'AEUR', 'USD1', 'XUSD', 'RLUSD', 'USDE', 'PYUSD', 'BFUSD', 'UST', 'USTC', 'SUSD'}
INDEX = {'BTCDOM', 'DEFI', 'FOOTBALL', 'BLUEBIRD', 'ALL'}

def curl(url):
    for _ in range(5):
        r = subprocess.run(['curl', '-s', '--max-time', '60', '-w', '\n%{http_code}', url], capture_output=True, text=True)
        body, _, code = r.stdout.rpartition('\n')
        if code == '200': return body
    raise RuntimeError(f'{code} {url}')

def listing(prefix):
    keys, marker = [], ''
    while True:
        x = curl(f'{BASE}?prefix={prefix}' + (f'&marker={marker}' if marker else ''))
        ks = re.findall(r'<Key>([^<]+)</Key>', x); keys += ks
        if '<IsTruncated>true</IsTruncated>' not in x or not ks: return [k for k in keys if k.endswith('.zip')]
        marker = ks[-1]

def rows(path):
    with zipfile.ZipFile(path) as z: txt = z.read(z.namelist()[0]).decode()
    return [l.split(',') for l in txt.splitlines() if l and l[0].isdigit()]

if sys.argv[1] == 'list':
    syms = json.load(open(os.path.join(HERE, 'bn', 'symbols.json')))
    cand = [s for s in syms if s.endswith('USDT') and '_' not in s and s[:-4] not in STABLE and s[:-4] not in INDEX and re.fullmatch(r'[A-Z0-9]+', s)]
    def one(s): return s, listing(f'data/futures/um/monthly/klines/{s}/4h/'), listing(f'data/futures/um/monthly/fundingRate/{s}/')
    with ThreadPoolExecutor(24) as ex: res = list(ex.map(one, cand))
    json.dump({s: k + f for s, k, f in res}, open(LIST, 'w'))
    print(len(cand), 'symbols', sum(len(k) for _, k, _ in res), 'kline months', sum(len(f) for _, _, f in res), 'funding months')
elif sys.argv[1] == 'get':   # one curl process per worker, many files each (connection reuse)
    keys = [k for ks in json.load(open(LIST)).values() for k in ks]
    todo = [k for k in keys if not (os.path.exists(p := os.path.join(RAW, os.path.basename(k))) and os.path.getsize(p))]
    print(len(keys), 'files,', len(todo), 'to get', flush=True)
    def batch(i):
        cfg = ''.join(f'url = "{BASE}/{k}"\noutput = "{os.path.join(RAW, os.path.basename(k))}"\n' for k in todo[i:i + 200])
        subprocess.run(['curl', '-s', '-f', '--retry', '4', '--retry-all-errors', '-Z', '--parallel-max', '12', '-K', '-'], input=cfg, text=True)
    with ThreadPoolExecutor(4) as ex: list(ex.map(batch, range(0, len(todo), 200)))
    left = [k for k in todo if not os.path.exists(os.path.join(RAW, os.path.basename(k)))]
    print('missing after download:', len(left), left[:5])
elif sys.argv[1] == 'build':
    n = 0
    for s, ks in json.load(open(LIST)).items():
        k, f = {}, {}
        for key in ks:
            p = os.path.join(RAW, os.path.basename(key))
            if not os.path.exists(p): continue
            if '/klines/' in key:
                for r in rows(p): t = int(r[0]); k[t] = [t, *map(float, r[1:5]), float(r[7])]
            else:
                for r in rows(p): t = round(int(r[0]) / 6e4) * 60000; f[t] = [t, float(r[-1])]
        if not k: continue
        np.savez_compressed(os.path.join(OUT, s[:-4] + '.npz'), k=np.array([k[t] for t in sorted(k)]), f=np.array([f[t] for t in sorted(f)]).reshape(-1, 2)); n += 1
    print(n, 'coins built')
