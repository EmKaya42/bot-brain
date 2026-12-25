# OKX still answers for the options that expired today: their hourly mark prices, back to the listing. Kept because the exchange deletes them soon.
# usage: python3 -I okx_gecmis.py <out> <coin> <yymmdd> <days back> <strike from> <to> <step>
import sys, subprocess, json, time, os, threading
from concurrent.futures import ThreadPoolExecutor
B = os.environ.get("BAR", "4H"); O, c, e, back = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]); lo, hi, st = map(int, sys.argv[5:8]); os.makedirs(O, exist_ok=True); L = threading.Lock(); last = [0.0]
def ask(u):
    for k in range(6):
        with L: w = last[0] + .215 - time.time(); time.sleep(max(0, w)); last[0] = time.time()
        r = subprocess.run(['curl', '-s', '--max-time', '20', 'https://www.okx.com/api/v5' + u], capture_output=True, text=True).stdout
        try: j = json.loads(r)
        except Exception: continue
        if j.get('code') == '50011': time.sleep(1); continue
        return j
    return {'code': 'x', 'data': []}
def one(a):
    k, t = a; i = f'{c}-USD-{e}-{k}-{t}'; p = f'{O}/{i}.json'
    if os.path.exists(p): return i, len(json.load(open(p)))
    R, aft = [], ''; end = time.time() * 1000 - back * 864e5
    while True:
        j = ask(f'/market/history-mark-price-candles?instId={i}&bar={B}&limit=100{aft}')
        if j['code'] != '0' or not j['data']: break
        R += [[int(x[0]), float(x[1]), float(x[4])] for x in j['data']]
        if R[-1][0] < end: break
        aft = f'&after={R[-1][0]}'
    if R: json.dump(R, open(p, 'w'))
    return i, len(R)
with ThreadPoolExecutor(4) as ex:
    r = [x for x in ex.map(one, [(k, t) for k in range(lo, hi + 1, st) for t in 'CP'])]
print(c, e, sum(n > 0 for _, n in r), 'sözleşme var,', sum(n for _, n in r), 'satır; en uzun', max(n for _, n in r)); print([i.split('-', 3)[3] for i, n in r if n == 0][:40])
