# Research 58d, measurement 3: the candidates in the 43-period mix; OKX weights and OKX flow from 2024-02-25 on, Binance's before
from l import *
import flowlib as fb
t0=time.time(); A0=int((np.datetime64('2024-02-25')-o.day[0]).astype(int)); PA=sh+A0
def merge(Wb,Wo):   # Wb: weights on the Binance panel, Wo: weights on the OKX panel
    W=Wb.copy(); W[PA:]=0; L=min(o.D,p.D-sh)
    for i,n in enumerate(onm):
        if MAP[n]: W[PA:sh+L,IDX[MAP[n]]]+=Wo[A0:L,i]
    return W
u=o.top(60); sc=score(o); ub=p.top(60); sb=score(p); Eo,Eb=cut(ls3(o,sc,u)),fb.cut(ls3(p,sb,ub)); lost=[np.abs(Eo[d][[i for i,n in enumerate(onm) if not MAP[n]]]).sum() for d in range(A0,OL)]; print('Binance fiyatı olmayan OKX coinlerinin brüt payı (atıldı):',round(float(np.mean(lost)),3))
W={'E':merge(Eb,Eo)}
for n in (5,10,20):
    F=flow(n); K=resid(F,u,win(o.lr,n)); Fb=fb.flow(n); Kb=fb.resid(Fb,ub,fb.win(p.lr,n)); H=merge(fb.cut(ls3(p,Fb,ub)),cut(ls3(o,F,u))); Q_=merge(fb.cut(ls3(p,Kb,ub)),cut(ls3(o,K,u)))
    W[f'C1 ham{n}']=merge(fb.cut(ls3(p,fb.comb(ub,sb,Fb),ub)),cut(ls3(o,comb(u,sc,F),u))); W[f'C1k kalan{n}']=merge(fb.cut(ls3(p,fb.comb(ub,sb,Kb),ub)),cut(ls3(o,comb(u,sc,K),u)))
    W[f'C2 ham{n}']=.5*W['E']+.5*H; W[f'C3 kalan{n}']=.5*W['E']+.5*Q_; W[f'C4 kalan{n}']=.8*W['E']+.4*Q_
z={k:r4of(p,w) for k,w in W.items()}; np.savez('z58d.npz',**z); cv=curves(); mx=[('0.7 s + 0.5 E (canlı)',.7,{'E':.5})]+[(f'0.7 s + 0.5 {k}',.7,{k:.5}) for k in W if k!='E']
res=table(p,cv,z,mx)
late=[c for c in cv if c[2][0]>=p.t0+PA*86400000]; print('\nsadece OKX akışlı dönemler',len({c[0] for c in late})); table(p,late,z,mx,groups=False); print(round(time.time()-t0),'sn')
