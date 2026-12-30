# the 0.82 of dogrula108.py: is it the coin list (futures had 25-76 coins then) or a mistake in the candles? Same coins on both sides
import os,sys; sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','r105')); from epo import *
from flowlib import *
import xs54
q=xs54.P('panel_spot.npz'); q.names=np.array([str(x) for x in q.names]); d0=int((q.day[0]-p.day[0]).astype(int)); A,Bz=np.datetime64('2020-07-01'),np.datetime64('2020-12-31'); al={'BCHABC':'BCH'}; ix={n:i for i,n in enumerate(nm)}
J=[(j,ix[al.get(n,n)]) for j,n in enumerate(q.names) if al.get(n,n) in ix]; jq=np.array([a for a,_ in J]); jp=np.array([b for _,b in J]); p.Fd=p.Fd*0; up=p.top(60)
dq=np.arange(q.D)[(np.arange(q.D)+d0>=0)&(np.arange(q.D)+d0<p.D)]; dp=dq+d0; uq=np.zeros((q.D,q.N),bool); u2=np.zeros((p.D,p.N),bool); both=np.zeros((q.D,len(jq)),bool); both[dq]=up[np.ix_(dp,jp)]&q.ok[np.ix_(dq,jq)]; uq[:,jq]=both; u2[np.ix_(dp,jp)]=both[dq]
kq=(q.day>=A)&(q.day<=Bz); kp=(p.day>=A)&(p.day<=Bz); sq,sp=score(q),score(p); rq=sim(q,ls3(q,sq,uq))[0][kq]; rp=sim(p,ls3(p,sp,u2))[0][kp]
print('ayni coin listesiyle (ortak coin %d): iliski %.4f · oynaklik %.4f ↔ %.4f · toplam %+.1f ↔ %+.1f puan · en buyuk gunluk fark %.2f puan'%(both[kq].sum(1).mean(),np.corrcoef(rq,rp)[0,1],rq.std(),rp.std(),rq.sum()*100,rp.sum()*100,np.abs(rq-rp).max()*100))
for a,b in (('2020-07-01','2020-09-01'),('2020-09-01','2020-11-01'),('2020-11-01','2021-01-01')):
    k=(q.day>=np.datetime64(a))&(q.day<np.datetime64(b)); k2=(p.day>=np.datetime64(a))&(p.day<np.datetime64(b)); w=sim(q,ls3(q,sq,q.top(60)))[0][k]; f=sim(p,ls3(p,sp,up))[0][k2]; print(a,'kendi listeleriyle iliski %.3f · vadelide uygun coin %d'%(np.corrcoef(w,f)[0,1],int(p.ok[k2].sum(1).mean())))
fin=np.zeros((q.D,len(jq)),bool); fin[dq]=np.isfinite(sp[np.ix_(dp,jp)])&np.isfinite(sq[np.ix_(dq,jq)]); u3=np.zeros_like(uq); u3[:,jq]=both&fin; u4=np.zeros_like(u2); u4[np.ix_(dp,jp)]=(both&fin)[dq]
a=sim(q,ls3(q,sq,u3))[0][kq]; b=sim(p,ls3(p,sp,u4))[0][kp]; m=np.isfinite(sq[np.ix_(dq,jq)])&np.isfinite(sp[np.ix_(dp,jp)])&both[dq]; print('ikisinde de 60 gunluk gecmisi olan coinlerle: iliski %.4f · toplam %+.1f ↔ %+.1f · en buyuk gunluk fark %.2f puan · puanlarin farki ortanca %.4f'%(np.corrcoef(a,b)[0,1],a.sum()*100,b.sum()*100,np.abs(a-b).max()*100,np.median(np.abs(sq[np.ix_(dq,jq)]-sp[np.ix_(dp,jp)])[m])))
