# names on Binance futures that are not crypto (shares, funds, metals, oil), as the basket research leaves them out: OKX's own category or hardly any movement at weekends
import os, sys, io, contextlib, warnings; warnings.filterwarnings('ignore'); S0 = os.environ['SCRATCH']; sys.path.insert(0, S0 + '/r55'); os.chdir(S0 + '/r55')
with contextlib.redirect_stdout(io.StringIO()): from lib55 import p
X = sorted(p.trad | {'NATGAS', 'COPPER'}); open(S0 + '/r97/hisse.txt', 'w').write('\n'.join(X) + '\n'); nm = set(map(str, p.names)); print(len(X), 'ad, Binance’te olan', sum(x in nm for x in X)); print(' '.join(x for x in X if x in nm))
