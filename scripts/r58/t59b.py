# 59b-1: late signals, other controls, robustness
from t59 import *
u=o.top(60); sc=score(o); rE,_=sim(o,cut(ls3(o,sc,u))); rH,_=sim(o,cut(ls3(o,flow(10),u)))
def late(F,k): G=np.full_like(F,np.nan); G[k:]=F[:-k]; return G
for k in ('L1','L2'):
    a=i0(ST[k]); F=sg(k,5); print('##',k)
    for L in (1,2,3,5): st(ls3(o,late(F,L),u),a,rE,rH,f'{L} gün geç')
    # stricter: also trade a day later than the price used (weights moved by one day)
    W=ls3(o,F,u); W2=np.zeros_like(W); W2[1:]=W[:-1]; st(W2,a,rE,rH,'ağırlık 1 gün geç')
    D=F-late(F,20); st(ls3(o,D,u),a,rE,rH,'20 günlük değişimi')
    lv=np.log(np.maximum(o.v30,1)); st(ls3(o,resid(F,u,lv,o.vol,win(o.lr,10),win(o.lr,60)),u),a,rE,rH,'kalan: boy, oyn, 10g, 60g'); st(ls3(o,resid(F,u,sc,flow(10)),u),a,rE,rH,'kalan: aralık+akış')
    W=cut(ls3(o,F,u)); g=np.zeros(o.N); g[:]=np.nansum(W[:-1]*np.nan_to_num(o.r[1:]),0) if o.r.shape==W.shape else 0; b=np.argsort(-g)[:5]; Wx=W.copy(); Wx[:,b]=0; st(Wx,a,rE,rH,'en iyi 5 coin yok'); print('   en çok kazandıran',[(onm[i],round(g[i]*100,1)) for i in b],'en çok kaybettiren',[(onm[i],round(g[i]*100,1)) for i in np.argsort(g)[:5]])
    L=np.where(W>0,W,0); Sx=np.where(W<0,W,0); mk=np.nanmean(np.where(u[:-1],np.nan_to_num(o.r[1:]),np.nan),1); 
    rl,_=sim(o,L); rs,_=sim(o,Sx); print('   LONG tarafı yılda %+.1f, SHORT tarafı %+.1f (piyasa dahil), 60 coin ort. %+.1f'%(rl[a:OL].mean()*36500,rs[a:OL].mean()*36500,mk[a:OL].mean()*18250))
def rc(A,B,a):
    q=[]
    for d in range(a,OL,3):
        j=np.flatnonzero(u[d]&np.isfinite(A[d])&np.isfinite(B[d]))
        if len(j)>=20: q.append(np.corrcoef(rank(A[d,j]),rank(B[d,j]))[0,1])
    return round(float(np.mean(q)),2)
a=i0('2024-04-15'); X={'aralık':sc,'akış10':flow(10),'L1':sg('L1',5),'L2':sg('L2',5),'getiri10':win(o.lr,10),'getiri60':win(o.lr,60),'hacim':np.log(np.maximum(o.v30,1)),'oynaklık':o.vol}
print('sıra korelasyonları'); K=list(X)
for i in K: print(f'  {i:9}',' '.join(f'{rc(X[i],X[j],a):+.2f}' for j in K))
