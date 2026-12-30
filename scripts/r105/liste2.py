import json; from epo import *
from flowlib import *
u=p.top(60); m=p.day.astype('datetime64[M]').astype(int); L=[tuple(x) for x in json.load(open('ister.json'))]; first=set()
for i in range(p.N):
    for k in set(m[np.flatnonzero(u[:,i])]): first|={(nm[i],str(np.datetime64(int(k),'M'))),(nm[i],str(np.datetime64(int(k)-1,'M')))}
A=[x for x in L if x in first and x[1]<='2026-11']; B=[x for x in L if x not in first and x[1]<='2026-11']; json.dump(A,open('ister60.json','w')); json.dump(B,open('ister100.json','w')); print(len(A),len(B),'coin',len({a for a,_ in A}))
