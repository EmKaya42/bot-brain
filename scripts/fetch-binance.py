# Research 37: long history from Binance's public archive (data.binance.vision through its S3 endpoint; no key)
# → a backtest set in the bt/d3 format: <COIN>_5m/_15m/_1h/_4h.json [{t,o,h,l,c,v}] (t = open ms, v = base volume)
#   and <COIN>_funding.json [{t,f}]. 15m/1h/4h are built from the 5m candles (same numbers as Binance's own bars).
# Universe: the N USDT perpetuals with the most quote volume in the calendar month before the start,
# delisted ones included (no survivorship bias); stablecoins and index contracts left out.
# usage (from scratchpad/bt; writes bn/<name> under the current folder); EXCLUDE=<file with names>: leave these out, e.g. shares):
#   python3 -I /home/user/bot-brain/scripts/fetch-binance.py <name> <start YYYY-MM-DD> <end YYYY-MM-DD> [N=60] [warm days=25]
#   python3 -I /home/user/bot-brain/scripts/fetch-binance.py mend <name> [<name> …]   (looks for holes and replaced contracts in sets that are already there, 25 Dec 2026)
import sys, os, json, zipfile, re, subprocess, shutil, datetime as D
from concurrent.futures import ThreadPoolExecutor

HERE = os.getcwd()   # the data goes next to the other sets (scratchpad bt/), never into the repo
BASE = 'https://s3-ap-northeast-1.amazonaws.com/data.binance.vision'
MEND = sys.argv[1] == 'mend'
if MEND and len(sys.argv) > 3:   # one process per set: every set has its own dates
    sys.exit(max(subprocess.run([sys.executable, '-I', os.path.abspath(__file__), 'mend', n]).returncode for n in sys.argv[2:]))
M = json.load(open(os.path.join(HERE, 'bn', sys.argv[2] + '.meta.json'))) if MEND else None
name, s0, e0 = (M['name'], M['start'], M['end']) if MEND else sys.argv[1:4]
N = int(sys.argv[4]) if len(sys.argv) > 4 else 60
WARM = M['warm'] if MEND else int(sys.argv[5]) if len(sys.argv) > 5 else 25
UTC = D.timezone.utc
start = D.datetime.fromisoformat(s0).replace(tzinfo=UTC); end = D.datetime.fromisoformat(e0).replace(tzinfo=UTC)
t0 = int((start - D.timedelta(days=WARM)).timestamp() * 1000); t1 = int(end.timestamp() * 1000)
OUT = os.path.join(HERE, 'bn', name); RAW = os.path.join(HERE, 'bn', 'raw', name)
os.makedirs(OUT, exist_ok=True); os.makedirs(RAW, exist_ok=True)
STABLE = {'USDC', 'BUSD', 'TUSD', 'USDP', 'FDUSD', 'DAI', 'EUR', 'GBP', 'AEUR', 'USD1', 'XUSD', 'RLUSD', 'USDE', 'PYUSD', 'BFUSD', 'UST', 'USTC', 'SUSD'}
INDEX = {'BTCDOM', 'DEFI', 'FOOTBALL', 'BLUEBIRD', 'ALL'}
OUTSIDE = set(open(os.environ['EXCLUDE']).read().split()) if os.environ.get('EXCLUDE') else set()   # names to leave out: from 2026 on the exchange also lists shares, metals and oil, which the live bot does not trade (scripts/r97/hisse.py)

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

FIVE, DAY = 300000, 86400000
def gaps(k5):
    """stretches without a candle between the first and the last one: [(first missing, last missing)]"""
    ts = sorted(k5); return [(a + FIVE, b - FIVE) for a, b in zip(ts, ts[1:]) if b - a != FIVE]
def fill(s, k5):
    """The monthly files have holes the daily ones do not have (26-28 Feb and 1-2 Apr 2022: a third of the coins). Adds the missing candles to k5; returns their csv rows by time."""
    new = {}
    if not k5: return new
    days = {d for a, b in gaps(k5) for d in range(a // DAY, b // DAY + 1)}; last = max(k5)
    def day(d):
        t = D.datetime.fromtimestamp(d * 86400, UTC).strftime('%Y-%m-%d'); p = os.path.join(RAW, f'{s}-5m-{t}.zip')
        if not get(f'{BASE}/data/futures/um/daily/klines/{s}/5m/{s}-5m-{t}.zip', p): return 0
        r = rows(p); os.remove(p); n = 0
        for x in r:
            t = int(x[0]); t = t // 1000 if t > 1e14 else t
            if t0 <= t < t1 and t not in k5: new[t] = x; k5[t] = {'t': t, 'o': float(x[1]), 'h': float(x[2]), 'l': float(x[3]), 'c': float(x[4]), 'v': float(x[5])}; n += 1
        return n
    for d in sorted(days): day(d)
    d = (last + FIVE) // DAY   # the end cut off as well? a delisted coin has no file for the next day
    while d * DAY < t1 and day(d): d += 1
    return new
def longest(k5):
    """Another contract under the same name (BNX after its 1:100 split, PUMP, LIT): over a halt with a jump of more than half only the longer part is kept"""
    cut = [a for a, b in gaps(k5) if not 2 / 3 < k5[b + FIVE]['o'] / k5[a - FIVE]['c'] < 1.5]; parts = [[] for _ in range(len(cut) + 1)]
    for t in sorted(k5): parts[sum(t >= c for c in cut)].append(t)
    keep = max(parts, key=len); return {t: k5[t] for t in keep}, len(k5) - len(keep)

if not MEND:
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
    cand = [s for s in syms if s.endswith('USDT') and '_' not in s and s[:-4] not in STABLE | INDEX | OUTSIDE and re.fullmatch(r'[A-Z0-9]+', s)]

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
    if all(os.path.exists(os.path.join(OUT, f'{coin}_{f}.json')) for f in ('5m', '15m', '1h', '4h', 'funding')):   # already there (a run that was cut off, or the files of a smaller set of the same dates linked in before)
        k = json.load(open(os.path.join(OUT, f'{coin}_5m.json'))); return (coin, len(k), k[0]['t'], k[-1]['t'])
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
    n = len(fill(s, k5)); k5, off = longest(k5) if k5 else (k5, 0)
    if n or off: print(f'  {coin}: {n} mum günlük dosyalardan tamamlandı, {off} mum başka kontratın', flush=True)
    k5 = [k5[t] for t in sorted(k5)]
    if len(k5) < 288: return (coin, 0, None, None)
    save(coin, k5); J(coin, 'funding', [fund[t] for t in sorted(fund)])
    return (coin, len(k5), k5[0]['t'], k5[-1]['t'])

def J(coin, f, v): open(os.path.join(OUT, f'{coin}_{f}.json'), 'w').write(json.dumps(v, separators=(',', ':')))
def save(coin, k5): J(coin, '5m', k5); J(coin, '15m', agg(k5, 900000)); J(coin, '1h', agg(k5, 3600000)); J(coin, '4h', agg(k5, 14400000))

if MEND:   # sets that are already there; the changed files are kept in bn/onceki/<set>/ as they were
    def mend(coin):
        f = lambda x: os.path.join(OUT, f'{coin}_{x}.json'); k5 = {q['t']: q for q in json.load(open(f('5m')))}; was = set(k5)
        new = fill(coin + 'USDT', k5); k5, off = longest(k5)
        if set(k5) == was: return 0
        new = {t: x for t, x in new.items() if t in k5}; off = len(was - set(k5))
        old = os.path.join(HERE, 'bn', 'onceki', name); os.makedirs(old, exist_ok=True)
        for x in ('5m', '15m', '1h', '4h', 'flow'):
            if os.path.exists(f(x)) and not os.path.exists(os.path.join(old, f'{coin}_{x}.json')): shutil.copy(f(x), old)
        save(coin, [k5[t] for t in sorted(k5)])
        if new and os.path.exists(f('flow')):   # money flow of the added candles: $ bought and sold at market
            w = json.load(open(f('flow'))); n5 = lambda v: float(f'{v:.5g}')
            for key, ms in (('taker', 3600000), ('tk15', 900000)):
                have = {r['t'] for r in w.get(key) or []}; q = {}
                for t, x in new.items():
                    r = q.setdefault(t // ms * ms, [0, 0, 0]); r[0] += float(x[10]); r[1] += float(x[7]) - float(x[10]); r[2] += 1
                if have: w[key] = sorted(w[key] + [{'t': t, 'buy': n5(b), 'sell': n5(v)} for t, (b, v, n) in q.items() if t not in have and t > min(have) and n == ms // FIVE], key=lambda r: r['t'])
            J(coin, 'flow', w)
        print(f'{name} {coin}: +{len(new)} mum, −{off} mum (başka kontrat)', flush=True); return 1
    with ThreadPoolExecutor(4) as ex: n = sum(ex.map(mend, [c['coin'] for c in M['coins']]))
    shutil.rmtree(RAW, ignore_errors=True); print(f'{name}: {n} coin düzeltildi', flush=True); sys.exit(0)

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
