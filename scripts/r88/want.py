# Research 89: which coin-days of the order-book archive are needed: every coin that is among the 100 largest within the next 25 days -> r89/want.txt
import os,sys; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[HERE+'/../r65',HERE+'/../r58']
from t60mix import *
u=p.top(100); w=np.zeros_like(u)
for k in range(26): w[:p.D-k]|=u[k:]
w&=p.any; d0=int((np.datetime64('2023-01-01')-p.day[0]).astype(int)); w[:d0]=False
os.makedirs(os.environ['SCRATCH']+'/r89',exist_ok=True); L=[(nm[j],str(p.day[d])) for j in range(p.N) for d in np.flatnonzero(w[:,j])]
open(os.environ['SCRATCH']+'/r89/want.txt','w').write('\n'.join(f'{a} {b}' for a,b in L)); print(len(L),'coin-gün',len({a for a,_ in L}),'coin')
