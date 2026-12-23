# which (symbol, day) metrics files are needed: every coin among the 70 with the largest 30-day volume within the next 25 days
import sys; sys.argv=sys.argv[:1]
from lib55 import *
import json
u=p.top(70); need=np.zeros_like(u); a=int((np.datetime64('2021-12-01')-p.day[0]).astype(int))
for d in range(a,p.D): need[max(a,d-25):d+1]|=u[d]
nm=[str(x) for x in p.names]; L={}
for i in np.flatnonzero(need[a:].any(0)): L[nm[i]]=[str(p.day[d]) for d in np.flatnonzero(need[:,i]) if d>=a]
os.makedirs('../r59/met',exist_ok=True); json.dump(L,open('../r59/list.json','w')); print('coin',len(L),'dosya',sum(map(len,L.values())),'örnek adlar',list(L)[:12],'son gün',p.day[-1])
