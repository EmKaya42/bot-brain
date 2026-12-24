# Research 78: what does the price do in the minutes after a signal? From the trade lists of today's signal rule (gelecek/dump43.sh) and the
# 5-minute candles: move of the price 5, 10, 15 minutes after each entry and after each "signal turned" exit, in basis points; + = the later price is worse.
# usage: python3 -I kayma.py <folder with the lists> <bt folder>
import json, sys, os, glob, math
from multiprocessing import Pool
OUT, BT = sys.argv[1:3]
def job(f):
    name = os.path.basename(f)[:-5]; ds, off = name.rsplit('_', 1)
    d = next(p for p in (f'{BT}/bn/{ds}', f'{BT}/{ds}', f'{BT}/w/{ds}') if os.path.isdir(p))
    tr = json.load(open(f)); by = {}
    for t in tr: by.setdefault(t['coin'], []).append(t)
    ent, flip = [], []
    for c, ts in by.items():
        px = {k['t'] + 300000: k['c'] for k in json.load(open(f'{d}/{c}_5m.json'))}
        for t in ts:
            s = 1 if t['dir'] == 'SHORT' else -1; T = t['openedAt']; p0 = px.get(T)
            m = [px.get(T + k * 300000) for k in (-1, 1, 2, 3)]
            if p0 and all(m): ent.append([t['sizePct']] + [-s * math.log(x / p0) * 1e4 for x in m] + [t['R']])
            if t['why'] == 'sinyal döndü':
                T = t['t']; p0 = px.get(T); m = [px.get(T + k * 300000) for k in (-1, 1, 2, 3)]
                if p0 and all(m): flip.append([t['sizePct']] + [s * math.log(x / p0) * 1e4 for x in m] + [t['R']])
    return name, len(tr), ent, flip
def mean(v): return sum(v) / len(v) if v else 0
def se(v): m = mean(v); return (sum((x - m) ** 2 for x in v) / max(1, len(v) - 1) / max(1, len(v))) ** .5
if __name__ == '__main__':
    fs = sorted(glob.glob(OUT + '/*.json'))
    with Pool(int(os.environ.get('N', '4'))) as p: res = p.map(job, fs, chunksize=1)
    for what, i in (('giriş', 2), ('"sinyal döndü" çıkışı', 3)):
        al = [e for r in res for e in r[i]]
        print(f'{what}: {len(al)} işlem')
        for k, lab in ((1, '−5 dk'), (2, '+5 dk'), (3, '+10 dk'), (4, '+15 dk')):
            v = [e[k] for e in al]; per = [sum(e[k] * e[0] / 100 for e in r[i]) / 100 for r in res]   # per period: % of the account
            sh = [mean([e[k] for e in r[i]]) for r in res if r[i]]
            print(f'  {lab}: ort {mean(v):+6.2f} bp (±{se(v):.2f}), dönemlerin {sum(x > 0 for x in sh)}/{len(sh)}\'inde kötü · hesaba etkisi dönem başına {-mean(per):+.2f} puan (t {-mean(per) / (se(per) or 1):+.1f})')
