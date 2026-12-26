# Research 99: hourly open interest for the coins of the wide lists (Binance's daily "metrics" files, from Dec 2021 on), in the form scripts/r79/akis.mjs reads: <COIN>_met.json [[t = usable from, null, open interest, null, null]]
# usage (from bt/): python3 -I met99.py <part> <parts> <set …>      coins that have the file already are left alone
import sys, json, io, zipfile, os, time, threading, queue, calendar, bisect, datetime as D, urllib3
part, parts, sets = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3:]; H, M5, DAY = 3600000, 300000, D.timedelta(days=1); FIRST = D.date(2021, 12, 1)
B = 'https://s3-ap-northeast-1.amazonaws.com/data.binance.vision/data/futures/um/daily/metrics'
P = urllib3.ProxyManager(os.environ['HTTPS_PROXY'], maxsize=40, num_pools=4, ca_certs='/root/.ccr/ca-bundle.crt', timeout=urllib3.Timeout(connect=10, read=20), retries=urllib3.Retry(5, backoff_factor=.5, status_forcelist=[500, 502, 503, 504]))
ts = lambda s: calendar.timegm((int(s[:4]), int(s[5:7]), int(s[8:10]), int(s[11:13]), int(s[14:16]), int(s[17:19]))) * 1000
def day(c, d):
    r = P.request('GET', f'{B}/{c}USDT/{c}USDT-metrics-{d}.zip')
    if r.status in (403, 404): return []
    if r.status != 200: raise OSError(r.status)
    z = zipfile.ZipFile(io.BytesIO(r.data)); o = []
    for l in z.read(z.namelist()[0]).decode().splitlines()[1:]:
        q = l.replace('"', '').split(',')
        try: v = float(q[2]); o.append((ts(q[0]), v))
        except (ValueError, IndexError): continue
    return o
want = {}; need = set()
for s in sets:
    m = json.load(open(f'bn/{s}.meta.json')); a, e = max(D.date.fromisoformat(m['start']) - DAY, FIRST), D.date.fromisoformat(m['end'])
    if e <= FIRST: continue
    for c in m['coins']:
        c = c['coin']
        if sum(map(ord, c)) % parts != part or os.path.exists(f'bn/{s}/{c}_met.json'): continue
        ds = [a + DAY * i for i in range((e - a).days)]; want[(s, c)] = ds; need |= {(c, d) for d in ds}
Q = queue.Queue(); [Q.put(x) for x in sorted(need)]; R = {}; bad = []; n = [0]; t0 = time.time(); tot = len(need); print(len(want), 'coin-dönem ·', tot, 'dosya', flush=True)
def work():
    while True:
        try: c, d = Q.get_nowait()
        except queue.Empty: return
        try: R[(c, d)] = day(c, d)
        except Exception as x: bad.append((c, str(d), str(x)[:80]))
        n[0] += 1
        if n[0] % 5000 == 0: print(n[0], '/', tot, f'{n[0] / (time.time() - t0):.0f}/sn · hata', len(bad), flush=True)
T = [threading.Thread(target=work) for _ in range(24)]; [t.start() for t in T]; [t.join() for t in T]
if bad: print('HATA', len(bad), bad[:5]); sys.exit(1)      # nothing is written with half of the answers
w = none = 0
for (s, c), ds in want.items():
    r = sorted(x for d in ds for x in R[(c, d)])
    if not r: none += 1; continue
    t = [x[0] for x in r]; out = []
    for h in range((t[0] // H + 1) * H, (t[-1] // H + 2) * H, H):      # the last value stamped at least five minutes before the full hour, not older than two hours
        i = bisect.bisect_right(t, h - M5) - 1
        if i < 0 or h - t[i] > 2 * H: continue
        out.append([h, None, round(r[i][1], 5), None, None])
    f = f'bn/{s}/{c}_met.json'; open(f + '.tmp', 'w').write(json.dumps(out, separators=(',', ':'))); os.replace(f + '.tmp', f); w += 1
print('bitti', w, 'yazıldı ·', none, 'coin-dönemin verisi yok ·', round(time.time() - t0), 'sn', flush=True)
