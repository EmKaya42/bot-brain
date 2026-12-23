# Research 37: long history from Binance's public archive (data.binance.vision through its S3 endpoint; no key)
# → a backtest set in the bt/d3 format: <COIN>_5m/_15m/_1h/_4h.json [{t,o,h,l,c,v}] (t = open ms, v = base volume)
#   and <COIN>_funding.json [{t,f}]. 15m/1h/4h are built from the 5m candles (same numbers as Binance's own bars).
# Universe: the N USDT perpetuals with the most quote volume in the calendar month before the start,
# delisted ones included (no survivorship bias); stablecoins and index contracts left out.
# usage (from scratchpad/bt; writes bn/<name> under the current folder):
#   python3 -I /home/user/bot-brain/scripts/fetch-binance.py <name> <start YYYY-MM-DD> <end YYYY-MM-DD> [N=60] [warm days=25]
import sys, os, json, zipfile, re, subprocess, shutil, datetime as D
from concurrent.futures import ThreadPoolExecutor

HERE = os.getcwd()   # the data goes next to the other sets (scratchpad bt/), never into the repo
BASE = 'https://s3-ap-northeast-1.amazonaws.com/data.binance.vision'
name, s0, e0 = sys.argv[1], sys.argv[2], sys.argv[3]
N = int(sys.argv[4]) if len(sys.argv) > 4 else 60
WARM = int(sys.argv[5]) if len(sys.argv) > 5 else 25
UTC = D.timezone.utc
start = D.datetime.fromisoformat(s0).replace(tzinfo=UTC); end = D.datetime.fromisoformat(e0).replace(tzinfo=UTC)
t0 = int((start - D.timedelta(days=WARM)).timestamp() * 1000); t1 = int(end.timestamp() * 1000)
OUT = os.path.join(HERE, 'bn', name); RAW = os.path.join(HERE, 'bn', 'raw', name)
os.makedirs(OUT, exist_ok=True); os.makedirs(RAW, exist_ok=True)
STABLE = {'USDC', 'BUSD', 'TUSD', 'USDP', 'FDUSD', 'DAI', 'EUR', 'GBP', 'AEUR', 'USD1', 'XUSD', 'RLUSD', 'USDE', 'PYUSD', 'BFUSD', 'UST', 'USTC', 'SUSD'}
INDEX = {'BTCDOM', 'DEFI', 'FOOTBALL', 'BLUEBIRD', 'ALL'}

def get(url, path):
    """download to path; True if 200, False if 404/absent"""
    if os.path.exists(path) and os.path.getsize(path) > 0: return True
    for _ in range(4):
        r = subprocess.run(['curl', '-s', '--max-time', '120', '-o', path, '-w', '%{http_code}', url], capture_output=True, text=True)
        code = r.stdout.strip()
        if code == '200': return True
        if code in ('404', '403'):
            if os.path.exists(path): os.remove(path)
            return False
    raise RuntimeError(f'download failed {code} {url}')

def rows(path):
    """CSV rows of the single member of a zip (header line skipped when present)"""
    with zipfile.ZipFile(path) as z:
        txt = z.read(z.namelist()[0]).decode()
    out = []
    for line in txt.splitlines():
        if not line or not line[0].isdigit(): continue
        out.append(line.split(','))
    return out

# 1. every symbol the archive has (cached)
symf = os.path.join(HERE, 'bn', 'symbols.json')
if os.path.exists(symf): syms = json.load(open(symf))
else:
    syms, marker = [], ''
    while True:
        p = os.path.join(HERE, 'bn', 'raw', 'list.xml')
        get(f'{BASE}?delimiter=/&prefix=data/futures/um/monthly/klines/' + (f'&marker={marker}' if marker else ''), p)
        x = open(p).read(); os.remove(p)
        syms += re.findall(r'<Prefix>data/futures/um/monthly/klines/([^/<]+)/</Prefix>', x)
        m = re.search(r'<NextMarker>([^<]+)</NextMarker>', x)
        if '<IsTruncated>true</IsTruncated>' not in x or not m: break
        marker = m.group(1)
    syms = sorted(set(syms)); json.dump(syms, open(symf, 'w'))
cand = [s for s in syms if s.endswith('USDT') and '_' not in s and s[:-4] not in STABLE and s[:-4] not in INDEX and re.fullmatch(r'[A-Z0-9]+', s)]

# 2. universe: quote volume in the calendar month before the start
pm = (start.replace(day=1) - D.timedelta(days=1)).strftime('%Y-%m')
def vol(s):
    p = os.path.join(RAW, f'{s}-1d-{pm}.zip')
    if not get(f'{BASE}/data/futures/um/monthly/klines/{s}/1d/{s}-1d-{pm}.zip', p): return (s, 0, 0)
    r = rows(p); return (s, sum(float(x[7]) for x in r), len(r))
with ThreadPoolExecutor(16) as ex: vols = list(ex.map(vol, cand))
ranked = sorted([v for v in vols if v[1] > 0], key=lambda v: -v[1])
uni = [v[0] for v in ranked[:N]]
print(f'{name}: {len(cand)} candidates, {len(ranked)} traded in {pm}, top {len(uni)}: {" ".join(s[:-4] for s in uni)}', flush=True)

# 3. months that cover [start - WARM, end)
months, m = [], D.datetime.fromtimestamp(t0 / 1000, UTC).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
while m < end:
    months.append(m.strftime('%Y-%m')); m = (m + D.timedelta(days=32)).replace(day=1)

def agg(k5, ms):
    out = []
    for c in k5:
        b = c['t'] // ms * ms
        if out and out[-1]['t'] == b:
            o = out[-1]; o['h'] = max(o['h'], c['h']); o['l'] = min(o['l'], c['l']); o['c'] = c['c']; o['v'] = round(o['v'] + c['v'], 8)
        else: out.append({'t': b, 'o': c['o'], 'h': c['h'], 'l': c['l'], 'c': c['c'], 'v': c['v']})
    return out

def one(s):
    coin = s[:-4]; k5, fund = {}, {}
    for mo in months:
        p = os.path.join(RAW, f'{s}-5m-{mo}.zip')
        if get(f'{BASE}/data/futures/um/monthly/klines/{s}/5m/{s}-5m-{mo}.zip', p):
            for x in rows(p):
                t = int(x[0]); t = t // 1000 if t > 1e14 else t
                if t0 <= t < t1: k5[t] = {'t': t, 'o': float(x[1]), 'h': float(x[2]), 'l': float(x[3]), 'c': float(x[4]), 'v': float(x[5])}
            os.remove(p)
        p = os.path.join(RAW, f'{s}-fundingRate-{mo}.zip')
        if get(f'{BASE}/data/futures/um/monthly/fundingRate/{s}/{s}-fundingRate-{mo}.zip', p):
            for x in rows(p):
                t = int(x[0]); t = t // 1000 if t > 1e14 else t
                if t0 - 864e5 <= t < t1: fund[t] = {'t': t, 'f': float(x[-1])}
            os.remove(p)
    k5 = [k5[t] for t in sorted(k5)]
    if len(k5) < 288: return (coin, 0, None, None)
    J = lambda f, v: open(os.path.join(OUT, f'{coin}_{f}.json'), 'w').write(json.dumps(v, separators=(',', ':')))
    J('5m', k5); J('15m', agg(k5, 900000)); J('1h', agg(k5, 3600000)); J('4h', agg(k5, 14400000))
    J('funding', [fund[t] for t in sorted(fund)])
    return (coin, len(k5), k5[0]['t'], k5[-1]['t'])

with ThreadPoolExecutor(8) as ex: res = list(ex.map(one, uni))
full = (t1 - t0) // 300000
for coin, n, a, b in res:
    note = '' if n >= full * 0.98 else f'  eksik: {n}/{full} mum, {D.datetime.fromtimestamp(a/1000, UTC):%Y-%m-%d} → {D.datetime.fromtimestamp((b or 0)/1000, UTC):%Y-%m-%d %H:%M}' if n else '  veri yok'
    if note: print(f'  {coin}{note}')
shutil.rmtree(RAW, ignore_errors=True)
meta = {'name': name, 'start': s0, 'end': e0, 'days': (end - start).days, 'warm': WARM, 'universeMonth': pm,
        'coins': [{'coin': c, 'bars': n, 'vol': round(next(v[1] for v in ranked if v[0] == c + 'USDT'))} for c, n, a, b in res if n]}
json.dump(meta, open(os.path.join(HERE, 'bn', f'{name}.meta.json'), 'w'), indent=1)
print(f'{name}: {sum(1 for r in res if r[1])} coins written to bn/{name} ({meta["days"]} days + {WARM} warm-up)', flush=True)
