# the range by number of days that the panel shows (PAST in public/index.html), from the daily results that mc.py leaves in r68/days.npz
import os, sys, numpy as np
z = np.load(sys.argv[1] if len(sys.argv) > 1 else os.environ['SCRATCH'] + '/r68/days.npz'); per = np.split(z['tot'], np.cumsum(z['len'])[:-1]); out = []
for n in (1, 2, 3, 5, 7, 10, 14, 21, 30, 45, 60, 90, 120):
    x = np.array([np.prod(1 + r[i:i + n]) - 1 for r in per for i in range(len(r) - n + 1)]) * 100
    out.append([n] + [round(float(np.quantile(x, q)), 1) for q in (.05, .5, .95)] + [len(x)])
print('PAST = [' + ', '.join('[' + ', '.join(f'{v:g}' for v in r[:4]) + ']' for r in out) + ']'); print('pencere sayısı', [r[4] for r in out], '· artı tek gün %', round(float((z['tot'] > 0).mean() * 100), 1))
