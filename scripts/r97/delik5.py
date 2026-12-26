# holes in the 5-minute files of every past-data set (own files only): set, coin, from, to, price before and after
import json, glob, os, sys, datetime as D
from multiprocessing import Pool
f = lambda t: D.datetime.fromtimestamp(t / 1000, D.timezone.utc).strftime('%Y-%m-%d %H:%M')
def one(p):
    s, c = p.split('/')[-2], os.path.basename(p)[:-8]; k = json.load(open(p)); return [(s, c, a['t'], b['t'], a['c'], b['o']) for a, b in zip(k, k[1:]) if b['t'] - a['t'] != 300000]
if __name__ == '__main__':
    seen = {}; ps = []
    for p in sorted(glob.glob('bn/*/*_5m.json')):
        q = os.stat(p); key = (q.st_dev, q.st_ino)
        if key in seen: seen[key].append(p.split('/')[1]); continue
        seen[key] = [p.split('/')[1]]; ps.append(p)
    print(len(ps), 'dosya', flush=True)
    with Pool(4) as P: R = [x for r in P.imap_unordered(one, ps, chunksize=16) for x in r]
    json.dump(R, open(sys.argv[1], 'w')); big = {}
    for s, c, a, b, x, y in sorted(R, key=lambda r: (r[2], r[0], r[1])): big.setdefault((s, f(a), f(b)), []).append((c, round((y / x - 1) * 100, 1)))
    for k, v in sorted(big.items(), key=lambda q: q[0][1]): print(*k, len(v), 'coin', v[:4])
