# Research 85: the funding rate the exchange showed at every moment for the next charge, rebuilt from Binance's 5-minute premium index (public archive, no key).
# → <set>/<COIN>_fre.json { t0, step: 300000, f: [rate × 1e7 as shown at t0 + i × step, or null] }, read by the variants s20gsfrL and s20gsfrS of backtest.mjs
# usage: python3 -I scripts/fetch-premium.py <bn folder> <set> [<set> …]     (42 sets: ~15 minutes, nothing left behind but the small files)
# The rate: the premiums since the last charge, weighted 1, 2, 3 …, give P; rate = (P + clamp(0.01% − P, ±0.05%)) / (8 / hours between two charges). Checked against the
# rates that were charged: at the end of a period half of them differ by less than 0.002 to 0.006 points of a percent, and 92–99.9% lie on the same side of −0.01%
import sys, os, json, zipfile, subprocess, datetime as D
from concurrent.futures import ThreadPoolExecutor
BASE = 'https://s3-ap-northeast-1.amazonaws.com/data.binance.vision/data/futures/um/monthly/premiumIndexKlines'
BN, sets = sys.argv[1], sys.argv[2:]; UTC = D.timezone.utc; STEP = 300000; DAY = 86400000; RAW = os.path.join(BN, 'raw_prim'); os.makedirs(RAW, exist_ok=True)
clamp = lambda x, a: max(-a, min(a, x))
def get(s, sym, mo):
    p = os.path.join(RAW, f'{s}-{sym}-{mo}.zip')   # its own name: two sets can ask for the same month at once
    for _ in range(4):
        r = subprocess.run(['curl', '-s', '--max-time', '60', '-o', p, '-w', '%{http_code}', f'{BASE}/{sym}/5m/{sym}-5m-{mo}.zip'], capture_output=True, text=True).stdout.strip()
        if r == '200':
            with zipfile.ZipFile(p) as z: t = z.read(z.namelist()[0]).decode()
            os.remove(p); return [l.split(',') for l in t.splitlines() if l and l[0].isdigit()]
        if r in ('404', '403'):
            if os.path.exists(p): os.remove(p)
            return []
    raise RuntimeError(f'{sym} {mo} {r}')
def one(a):
    s, coin = a; d = os.path.join(BN, s); read = lambda n: json.load(open(os.path.join(d, f'{coin}_{n}.json'))); fund, k5 = read('funding'), read('5m')
    if len(fund) < 3 or not k5: return coin, None
    start = D.datetime.fromisoformat(json.load(open(os.path.join(BN, f'{s}.meta.json')))['start']).replace(tzinfo=UTC).timestamp() * 1000; t1 = k5[-1]['t'] + STEP; t0 = max(k5[0]['t'], int(start) - 2 * DAY)
    months, x = [], D.datetime.fromtimestamp((t0 - DAY) / 1000, UTC).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    while x.timestamp() * 1000 < t1: months.append(x.strftime('%Y-%m')); x = (x + D.timedelta(days=32)).replace(day=1)
    P = {}
    for mo in months:
        for r in get(s, coin + 'USDT', mo): t = int(r[0]); P[t // 1000 if t > 1e14 else t] = sum(map(float, r[1:5])) / 4
    if not P: return coin, None
    rate = {round(f['t'] / 3600000) * 3600000: f['f'] for f in fund}; edges = sorted(rate); n = (t1 - t0) // STEP; f = [None] * (n + 1); err = []
    for a, b in zip(edges, edges[1:]):
        h = (b - a) / 3600000; num = den = 0.0; i = 0
        if h > 8.5 or b < t0: continue
        for t in range(a, b, STEP):
            if t in P: i += 1; num += i * P[t]; den += i
            if not den: continue
            p = num / den; e = (p + clamp(0.0001 - p, 0.0005)) / (8 / h); j = (t + STEP - t0) // STEP
            if 0 <= j <= n and t + STEP < b: f[j] = round(e * 1e7)     # at b itself the next period begins
        if den and i > 0.9 * (b - a) / STEP: err.append((e, rate[b]))
        j = (a - t0) // STEP
        if 0 <= j < n: f[j] = f[j + 1]     # right after a charge: the first candle of the new period
    json.dump({'t0': t0, 'step': STEP, 'f': f}, open(os.path.join(d, f'{coin}_fre.json'), 'w'), separators=(',', ':'))
    return coin, err
for s in sets:
    coins = [c['coin'] for c in json.load(open(os.path.join(BN, f'{s}.meta.json')))['coins'] if os.path.exists(os.path.join(BN, s, f"{c['coin']}_funding.json"))]
    with ThreadPoolExecutor(12) as ex: r = list(ex.map(one, [(s, c) for c in coins]))
    no = [c for c, x in r if x is None]; two = [y for _, x in r if x for y in x]; e = sorted(abs(a - b) for a, b in two); q = lambda k: e[int(k * (len(e) - 1))] * 100 if e else 0
    print(f"{s}: {len(r)} coin, prim yok {len(no)} {' '.join(no[:12])} · {len(e)} dönem sonu: ortanca fark %{q(.5):.4f}, %95'i %{q(.95):.4f} altında · −%0,01 sınırının aynı yanında %{sum((a < -0.0001) == (b < -0.0001) for a, b in two) / max(1, len(two)) * 100:.1f}", flush=True)
