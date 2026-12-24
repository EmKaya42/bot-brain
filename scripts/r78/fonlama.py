# Research 78: the paper bot books no funding on its SHORT signal positions (the basket does). How much is that? From the trade lists of today's
# rule and the funding history of every period: rate at every payment while the trade was open x its size; SHORT receives a positive rate.
# usage: python3 -I fonlama.py <folder with the lists> <bt folder>
import json, sys, os, glob
from multiprocessing import Pool
OUT, BT = sys.argv[1:3]
def job(f):
    name = os.path.basename(f)[:-5]; ds, off = name.rsplit('_', 1)
    d = next(p for p in (f'{BT}/bn/{ds}', f'{BT}/{ds}', f'{BT}/w/{ds}') if os.path.isdir(p))
    F, tot, n, k, neg, hours = {}, 0, 0, 0, 0, 0
    for t in json.load(open(f)):
        c = t['coin']
        if c not in F:
            p = f'{d}/{c}_funding.json'; F[c] = json.load(open(p)) if os.path.exists(p) else []
        s = 1 if t['dir'] == 'SHORT' else -1; x = [q['f'] for q in F[c] if t['openedAt'] < q['t'] <= t['t']]
        pay = s * sum(x) * t['sizePct']; tot += pay; n += 1; k += len(x); neg += pay < 0; hours += (t['t'] - t['openedAt']) / 36e5
    return name, tot, n, k, neg, hours
if __name__ == '__main__':
    with Pool(2) as p: r = p.map(job, sorted(glob.glob(OUT + '/*.json')), chunksize=1)
    n = sum(x[2] for x in r); v = sorted(x[1] for x in r)
    print(f'{n} işlem, ortalama {sum(x[5] for x in r) / n:.1f} saat açık, işlem başına {sum(x[3] for x in r) / n:.2f} fonlama ödemesi')
    print(f'dönem başına toplam (hesabın %\'si, + = SHORT alır): ort {sum(v) / len(v):+.3f}, ortanca {v[len(v) // 2]:+.3f}, en az {v[0]:+.3f}, en çok {v[-1]:+.3f}')
    for x in sorted(r, key=lambda x: x[1])[:4] + sorted(r, key=lambda x: x[1])[-3:]: print('  ', x[0], f'{x[1]:+.3f}', x[2], 'işlem')
