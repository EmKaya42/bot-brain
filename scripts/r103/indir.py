# Research 103: OKX's 1-minute candles 00:00–01:39 UTC for the trades in liste.json, every STEP-th day (offset OFF), at most 9 requests a second. Can be stopped and started again.
# usage: STEP=3 OFF=0 python3 -I indir.py <liste.json> <out.jsonl>      one line per trade: {t, coin, usd, eq, k: [[minute, o, h, l, c], …]} with the prices as the exchange writes them (their decimals give the price step)
import os, sys, json, time, threading, urllib3
SRC, OUT = sys.argv[1:3]; STEP, OFF = int(os.environ.get('STEP', 3)), int(os.environ.get('OFF', 0)); L = json.load(open(SRC)); days = sorted({x[0] for x in L}); want = set(days[OFF::STEP])
done = {(r['t'], r['coin']) for r in map(json.loads, open(OUT))} if os.path.exists(OUT) else set(); todo = [x for x in L if x[0] in want and (x[0], x[1]) not in done]
h = urllib3.ProxyManager(os.environ['HTTPS_PROXY'], ca_certs='/root/.ccr/ca-bundle.crt', maxsize=8); lock = threading.Lock(); out = open(OUT, 'a'); nxt = [time.time()]; it = iter(todo); bad = [0]; n = [0]
def slot():
    with lock: w = max(nxt[0], time.time()); nxt[0] = w + 1 / 9
    time.sleep(max(0, w - time.time()))
def work():
    while True:
        with lock: x = next(it, None)
        if x is None: return
        for i in range(6):
            slot()
            try:
                r = h.request('GET', 'https://www.okx.com/api/v5/market/history-candles', fields={'instId': f'{x[1]}-USDT-SWAP', 'bar': '1m', 'after': str(x[0] + 100 * 60000), 'limit': '100'}, timeout=20); j = json.loads(r.data)
                if r.status == 200 and j.get('code') == '0': break
            except Exception: pass
            time.sleep(1 + i)
        else:
            with lock: bad[0] += 1
            continue
        k = sorted([(int(c[0]) - x[0]) // 60000, c[1], c[2], c[3], c[4]] for c in j['data'] if 0 <= int(c[0]) - x[0] < 100 * 60000)
        with lock: out.write(json.dumps({'t': x[0], 'coin': x[1], 'usd': x[2], 'eq': x[3], 'k': k}) + '\n'); n[0] += 1; (n[0] % 500 == 0) and (out.flush(), print(n[0], '/', len(todo), 'okunamayan', bad[0], flush=True))
T = [threading.Thread(target=work) for _ in range(6)]; [q.start() for q in T]; [q.join() for q in T]; out.close(); print('bitti', n[0], 'okunamayan', bad[0], flush=True)
