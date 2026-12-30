# Research 108, before the fresh years are downloaded: which mixtures have the same daily swing as today's 0.45 + 0.65 on the known 2,160 days
import sys,os; sys.path.insert(0,'/home/user/bot-brain/scripts/r97'); os.environ['SCRATCH']
from pay100 import *
b=series(U,.45,.65)[1]; F=load('r83:Pqs20gs',S0+'/bt/r83/jobs.txt'); d0,b0=series(F,.45,.65); q0=d0>=dn('2020-04-01')
print('gun',len(ds),'sapma',round(b.std()*100,3),'sinyal 1,0 sapma',round(sig.std()*100,3),'sepet brut 1 sapma',round(bas.std()*100,3),'iliski',round(np.corrcoef(sig,bas)[0,1],3))
for k in (.35,.25,.15,0):
    lo,hi=.65,1.3
    for _ in range(12):
        g=(lo+hi)/2; r=series(U,k,g)[1]
        if r.std()<b.std(): lo=g
        else: hi=g
    r=series(U,k,g)[1]; x=r*b.std()/r.std()-b; r0=series(F,k,g)[1][q0]; y=r0*b0[q0].std()/r0.std()-b0[q0]
    print(f'{k:.2f} + {g:.3f}: sapma {r.std()*100:.3f} · 55 gunde {r.mean()*5500:+.2f} ↔ {b.mean()*5500:+.2f} · t {tt(x):+.2f} · dusus {dd(r):.1f} ↔ {dd(b):.1f} · kotu 55 gun {w55(ds,r):.1f} ↔ {w55(ds,b):.1f} · kotu gun {r.min()*100:.1f} ↔ {b.min()*100:.1f} · 2020 Nis-Ara: fark {y.mean()*5500:+.2f} (t {tt(y):+.2f}), dusus {dd(r0):.1f} ↔ {dd(b0[q0]):.1f}',flush=True)
