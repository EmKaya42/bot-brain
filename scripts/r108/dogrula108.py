# Research 108, check BEFORE any result of 2018-2019 is looked at: the basket's price half from the dollar candles of the spot pairs against the futures panel, Jul - Dec 2020
import os,sys; sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','r105')); from epo import *
from flowlib import *
import xs54
q=xs54.P('panel_spot.npz'); q.names=np.array([str(x) for x in q.names]); print('spot paneli',q.day[0],q.day[-1],'coin',q.N)
uq,up=q.top(60),p.top(60); d0=int((q.day[0]-p.day[0]).astype(int)); A,Bz=np.datetime64('2020-07-01'),np.datetime64('2020-12-31')
Wq=ls3(q,score(q),uq); f=p.Fd.copy(); p.Fd=p.Fd*0; Wp=ls3(p,score(p),up); rq=sim(q,Wq)[0]; rp=sim(p,Wp)[0]; p.Fd=f
kq=(q.day>=A)&(q.day<=Bz); kp=(p.day>=A)&(p.day<=Bz); a,b=rq[kq],rp[kp]; print('gun',len(a),len(b),'· E gunluk getiri iliskisi spot ↔ vadeli %.3f · oynaklik %.4f ↔ %.4f · toplam %+.1f ↔ %+.1f puan'%(np.corrcoef(a,b)[0,1],a.std(),b.std(),a.sum()*100,b.sum()*100))
ix={n:i for i,n in enumerate(nm)}; al={'BCHABC':'BCH'}; jq=[(j,ix[al.get(n,n)]) for j,n in enumerate(q.names) if al.get(n,n) in ix]
C=[]; 
for j,i in jq:
    x=q.lr[kq,j]; y=p.lr[kp,i]; k=(x!=0)&(y!=0)
    if k.sum()>60: C.append((np.corrcoef(x[k],y[k])[0,1],np.abs(x[k]-y[k]).mean()*1e4,str(q.names[j]),nm[i]))
C.sort(); print('ortak coin',len(C),'· gunluk getiri iliskisi: en dusuk',[(round(c,3),round(m),n) for c,m,n,_ in C[:6]],'ortanca %.4f'%np.median([c for c,*_ in C]),'· ortalama fark ortanca %.0f bp'%np.median([m for _,m,*_ in C]))
o=[len({al.get(str(q.names[j]),str(q.names[j])) for j in np.flatnonzero(uq[dq])}&{nm[i] for i in np.flatnonzero(up[dq+d0])}) for dq in np.flatnonzero(kq)[::15]]; print('ilk 60 listesinin ortaklari (15 gunde bir):',o,'· vadelide uygun coin',[int(p.ok[dq+d0].sum()) for dq in np.flatnonzero(kq)[::45]])
s2=ls3(q,np.where(np.isin(q.names,[al2 for al2 in q.names if al.get(str(al2),str(al2)) in ix])[None,:],score(q),np.nan),uq); c=sim(q,s2)[0][kq]; print('spot, yalniz vadelisi olan coinler: iliski %.3f'%np.corrcoef(c,b)[0,1])
