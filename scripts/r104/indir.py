# Research 104: the 100 minutes after the decision T of every trade in liste.json, as 1-minute candles. Can be stopped and started again.
# usage: python3 -I indir.py okx <liste.json> <out.jsonl>       (OKX's own candles, one request per trade, at most 9 a second)
#        python3 -I indir.py binance <liste.json> <out.jsonl>   (Binance futures archive, daily files)
# one line per trade: {t, coin, w, e, m, k: [[minute, o, h, l, c], …]}, prices as the exchange writes them (their decimals give the price step), m = how many of OKX's coins one Binance contract holds, k = null: not there
import os, sys, json, time, threading, urllib3, zipfile, io, datetime as D
KIND, SRC, OUT = sys.argv[1:4]; L = json.load(open(SRC))['trades']; M, DAY = 60000, 86400000
done = {(r['t'], r['coin']) for r in map(json.loads, open(OUT))} if os.path.exists(OUT) else set(); todo = [x for x in L if (x[0], x[1]) not in done]
h = urllib3.ProxyManager(os.environ['HTTPS_PROXY'], ca_certs='/root/.ccr/ca-bundle.crt', maxsize=20); lock = threading.Lock(); out = open(OUT, 'a'); nxt = [time.time()]; bad, n, none = [0], [0], [0]; gone = set()
def slot():
    with lock: w = max(nxt[0], time.time()); nxt[0] = w + 1 / 9
    time.sleep(max(0, w - time.time()))
def name(c):   # Binance's contract → OKX's coin, coins per contract
    for p, m in (('1000000', 1e6), ('1000', 1e3), ('1M', 1e6)):
        if c.startswith(p) and len(c) > len(p) + 1: return c[len(p):], m
    return ('LUNA', 1) if c == 'LUNA2' else (c, 1)
def put(x, k, m=1):
    with lock:
        out.write(json.dumps({'t': x[0], 'coin': x[1], 'w': x[2], 'e': x[3], 'm': m, 'k': k}) + '\n'); n[0] += 1; none[0] += k is None
        if n[0] % 1000 == 0: out.flush(); print(n[0], '/', len(todo), 'yok', none[0], 'okunamayan', bad[0], D.datetime.utcnow().strftime('%H:%M:%S'), flush=True)
def okx(x):
    c, m = name(x[1])
    if c in gone: return put(x, None, m)
    for i in range(6):
        slot()
        try:
            r = h.request('GET', 'https://www.okx.com/api/v5/market/history-candles', fields={'instId': f'{c}-USDT-SWAP', 'bar': '1m', 'after': str(x[0] + 100 * M), 'limit': '100'}, timeout=20); j = json.loads(r.data)
            if j.get('code') == '51001': gone.add(c); return put(x, None, m)
            if r.status == 200 and j.get('code') == '0': break
        except Exception: pass
        time.sleep(1 + i)
    else:
        with lock: bad[0] += 1
        return
    k = sorted([(int(q[0]) - x[0]) // M, *q[1:5]] for q in j['data'] if 0 <= int(q[0]) - x[0] < 100 * M); put(x, k or None, m)
def day(c, d):   # → rows of one daily file, None = not there
    s = D.datetime.fromtimestamp(d * 86400, D.timezone.utc).strftime('%Y-%m-%d'); u = f'https://s3-ap-northeast-1.amazonaws.com/data.binance.vision/data/futures/um/daily/klines/{c}USDT/1m/{c}USDT-1m-{s}.zip'
    for i in range(6):
        try:
            r = h.request('GET', u, timeout=30)
            if r.status in (403, 404): return None
            if r.status == 200: z = zipfile.ZipFile(io.BytesIO(r.data)); return [q for q in (l.split(',') for l in z.read(z.namelist()[0]).decode().split('\n')) if q[0].isdigit()]
        except Exception: pass
        time.sleep(1 + i)
    raise RuntimeError(u)
def binance(g):   # all trades of one coin on one day
    (c, d), xs = g
    try:
        rows = day(c, d); late = max(x[0] for x in xs) + 100 * M > (d + 1) * DAY; more = day(c, d + 1) if late else []
    except RuntimeError:
        with lock: bad[0] += len(xs)
        return
    if rows is None: return [put(x, None) for x in xs]
    P = {int(q[0]): q[1:5] for q in rows + (more or [])}
    for x in xs: k = [[m, *P[x[0] + m * M]] for m in range(100) if x[0] + m * M in P]; put(x, k or None)
if KIND == 'okx': jobs, f, N = iter(todo), okx, 6
else:
    G = {}
    for x in todo: G.setdefault((x[1], x[0] // DAY), []).append(x)
    jobs, f, N = iter(sorted(G.items(), key=lambda g: g[0][1])), binance, 12
def work():
    while True:
        with lock: x = next(jobs, None)
        if x is None: return
        f(x)
T = [threading.Thread(target=work) for _ in range(N)]; [q.start() for q in T]; [q.join() for q in T]; out.close(); print('bitti', n[0], 'yok', none[0], 'okunamayan', bad[0], flush=True)
