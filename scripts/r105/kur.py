# Research 105-107: the per-day sums of the minute candles as [day, coin] arrays on the panel's grid; and the check against the 4-hour archive
# usage: python3 kur.py            -> dakika.npz + the list of coin-days that differ
import os,glob,numpy as np
from epo import *
from flowlib import *
D0=int(p.day[0].astype(int)); G=SCR_+'/r105/gun/'; ix={n:i for i,n in enumerate(nm)}
first=[0,15,30,45]; five=[a+k for a in first for k in range(5)]
K=('Q','B','Q1','B1','Q5','B5','R','R1','rv','rvp','m3','m4','n','hi5','lo5'); A={k:np.full((p.D,p.N),np.nan) for k in K}; HQ=np.zeros((p.D,p.N,24),np.float32); HB=HQ.copy(); HR=HQ.copy(); nf=0
for f in sorted(glob.glob(G+'*.npy')):
    c=os.path.basename(f).rsplit('_',1)[0]
    if c not in ix: print('panelde yok',c); continue
    z=np.load(f).astype(float); d=z[:,0].astype(int)-D0; ok=(d>=0)&(d<p.D); z=z[ok]; d=d[ok]; i=ix[c]; nf+=1; X=z[:,1:]; q,b,r=X[:,:60],X[:,60:120],X[:,120:180]
    for k,v in (('Q',q.sum(1)),('B',b.sum(1)),('Q1',q[:,first].sum(1)),('B1',b[:,first].sum(1)),('Q5',q[:,five].sum(1)),('B5',b[:,five].sum(1)),('R',r.sum(1)),('R1',r[:,first].sum(1)),('rv',X[:,252]),('rvp',X[:,253]),('m3',X[:,254]),('m4',X[:,255]),('n',X[:,256]),('hi5',X[:,257]),('lo5',X[:,258])): A[k][d,i]=v
    HQ[d,i]=X[:,180:204]; HB[d,i]=X[:,204:228]; HR[d,i]=X[:,228:252]
np.savez(SCR_+'/r105/dakika.npz',**{k:v.astype(np.float32) if k in('rv','rvp','m3','m4','n','hi5','lo5','R','R1') else v for k,v in A.items()}); np.savez(SCR_+'/r105/saatlik.npz',HQ=HQ,HB=HB,HR=HR)
has=np.isfinite(A['Q']); u=p.top(60); u1=p.top(100); print('dosya',nf,'coin-gun',has.sum(),'· ilk 60 coin-gunlerinin dolusu %.4f · ilk 100 %.4f'%((has&u)[:LAST+1].sum()/u[:LAST+1].sum(),(has&u1)[:LAST+1].sum()/u1[:LAST+1].sum()))
m=has&(QV>0); e=A['Q'][m]/QV[m]-1; eb=A['B'][m]/np.maximum(TB[m],1)-1; print('hacim farki: ortanca %.1e · >0.5%%: %d coin-gun (%.4f%%) · alis >0.5%%: %d'%(np.median(np.abs(e)),(np.abs(e)>.005).sum(),100*(np.abs(e)>.005).mean(),(np.abs(eb)>.005).sum()))
b=np.argwhere(m&(np.abs(np.where(m,A['Q']/np.where(QV>0,QV,1)-1,0))>.005)); from collections import Counter
print('farkli gunler:',Counter(str(p.day[d]) for d,_ in b).most_common(12)); print('ornek:',[(nm[i],str(p.day[d]),round(A['Q'][d,i]/QV[d,i],3),int(A['n'][d,i])) for d,i in b[:12]])
z0=has&(QV<=0); print('dakika var, 4 saatlik yok:',z0.sum(),Counter(str(p.day[d])[:7] for d,_ in np.argwhere(z0)).most_common(6)); y0=~has&(QV>0)&u; print('ilk 60da, dakika yok, 4 saatlik var:',y0.sum(),Counter(str(p.day[d]) for d,_ in np.argwhere(y0)).most_common(12))
n=A['n'][has]; print('gunde dakika: 1440 olan %.4f · <1400: %d'%((n==1440).mean(),(n<1400).sum())); r=p.lr; k=has&p.alive&(p.age>1); dd=np.abs(A['R'][k]-r[k]); print('gunluk getiri farki (dakikalar toplami - gunluk kapanis): ortanca %.1e · >%%0.5: %d'%(np.median(dd),(dd>.005).sum()))
