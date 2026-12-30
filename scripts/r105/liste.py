# which coin-months of 1-minute candles are needed: every month in which the coin was among the 100 most traded on some day, and the month before
import json; from epo import *
from flowlib import *
u=p.top(100); m=p.day.astype('datetime64[M]').astype(int); M0,M1=m[0],m[LAST]; need=set()
for i in range(p.N):
    ms=set(m[np.flatnonzero(u[:,i])])
    for k in ms: need|={(i,k),(i,k-1)}
have={(i,k) for i in range(p.N) for k in set(m[np.flatnonzero(p.any[:,i])])}
L=sorted((nm[i],str(np.datetime64(int(k),'M'))) for i,k in need&have if M0<=k<=M1); json.dump(L,open('ister.json','w'))
print('coin',len({a for a,_ in L}),'coin-ay',len(L),'· ilk 60 için',len({(i,k) for i in range(p.N) for k in set(m[np.flatnonzero(p.top(60)[:,i])])}),'· son gün',p.day[LAST]); print(L[:3],L[-3:])
