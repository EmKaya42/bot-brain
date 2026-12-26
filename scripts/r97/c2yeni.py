# the basket's weights once more: today's ranking code (ties share their places, Research 74) on the panel with or without the missing days. usage: python3 c2yeni.py <panel file> <taker file> <out>
import os, sys, numpy as np, warnings; warnings.filterwarnings('ignore')
S0 = os.environ['SCRATCH']; os.environ['TAKER'] = sys.argv[2]; sys.path.insert(0, S0 + '/r55'); os.chdir(S0 + '/r55')
import builtins; src = open(S0 + '/r55/lib55.py').read(); assert src.count("'panel_dec.npz'") == 1
import types; m = types.ModuleType('lib55'); m.__file__ = S0 + '/r55/lib55.py'; sys.modules['lib55'] = m; exec(compile(src.replace("'panel_dec.npz'", repr(sys.argv[1])), 'lib55', 'exec'), m.__dict__)
from flowlib import *
u = p.top(60); E = ls3(p, score(p), u); H = ls3(p, flow(10), u); np.savez(sys.argv[3], E=E, H=H); r, to = sim(p, cut((E + H) / 2)); y = p.day.astype('datetime64[Y]').astype(int) + 1970
print(sys.argv[1], 'yıl yıl %:', ' '.join(f'{a} {r[y == a].sum() * 100:+.1f}' for a in range(2020, 2027)), '· Şub–May 2022 %+.2f' % (r[(p.day >= np.datetime64('2022-02-25')) & (p.day < np.datetime64('2022-05-05'))].sum() * 100))
