# coin names of the Binance panel → possible Coin Metrics file names
import os,sys; os.environ.setdefault('SCRATCH','/tmp/claude-0/s/472949100093/scratchpad'); sys.path.insert(0,'/home/user/bot-brain/scripts/r54')
from xs54 import *
p=P(); n=[str(x) for x in p.names]; out=sorted({(x[4:] if x.startswith('1000') and len(x)>4 else x).lower() for x in n}); open('names.txt','w').write('\n'.join(out)); print(len(n),len(out),out[:12])
