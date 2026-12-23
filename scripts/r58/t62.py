# Research 62: scale the two sides of the basket so that their market betas cancel
from t60mix import *
def betas(P_,uni,n=60,sh_=.5,mk='eq',last=None):
    r=np.nan_to_num(P_.r); D,N=r.shape
    if mk=='btc': m=r[:,[i for i,x in enumerate(P_.names) if str(x)=='BTC'][0]].copy()
    else: m=np.zeros(D); m[1:]=[(r[d][uni[d-1]&P_.any[d]]).mean() if (uni[d-1]&P_.any[d]).any() else 0 for d in range(1,D)]   # yesterday's list
    c=lambda x:np.cumsum(np.vstack([np.zeros((1,)+x.shape[1:]),x]),0) if x.ndim>1 else np.cumsum(np.r_[0,x])
    w=lambda q:q[n:]-q[:-n]; M=w(c(m)); MM=w(c(m*m)); X=w(c(r)); XM=w(c(r*m[:,None])); v=MM-M*M/n; b=np.full((D,N),np.nan); b[n-1:]=(XM-X*M[:,None]/n)/np.maximum(v,1e-9)[:,None]
    b[P_.age<n]=np.nan; b=np.where(np.isfinite(b),sh_+(1-sh_)*b,1.); return np.clip(b,.3,2.5)
def neutral(W,b,lim=(.5,1.5)):
    W=W.copy(); A=np.ones(len(W)); B_=np.ones(len(W)); nb=np.zeros(len(W))
    for d in range(len(W)):
        w=W[d]; l=w>0; s=w<0
        if not l.any() or not s.any(): continue
        GL,GS=w[l].sum(),-w[s].sum(); BL,BS=(w[l]*b[d,l]).sum(),-(w[s]*b[d,s]).sum(); nb[d]=(BL-BS)/(GL+GS); a=(GL+GS)/(GL+GS*BL/BS); k=a*BL/BS; a,k=np.clip(a,*lim),np.clip(k,*lim); W[d,l]*=a; W[d,s]*=k; A[d],B_[d]=a,k
    return W,A,B_,nb
if __name__=='__main__':
    t0=time.time(); ub=p.top(60); Eb=ls3(p,score(p),ub); bb=betas(p,ub); En,A,B_,nb=neutral(Eb,bb); q=p.day>=np.datetime64('2020-04-01')
    print('1) Binance E · net beta (toplam tutara oranı) ort %.2f, en düşük %.2f, en yüksek %.2f · a ort %.2f (%%5 %.2f, %%95 %.2f)'%(nb[q].mean(),nb[q].min(),nb[q].max(),A[q].mean(),*np.quantile(A[q],[.05,.95])))
    def ln(n,W): r,to=sim(p,W); line(p,n,r,to); e=[ddn(r[(p.day>=np.datetime64(a))&(p.day<np.datetime64(z))]) for a,z in (('2020-01-01','2023-01-01'),('2023-01-01','2027-01-01'))]; print(f'      brüt 0.5: maxDD tasarım {e[0]:.1f} sınav {e[1]:.1f} · en kötü gün {r.min()*50:.1f}'); return r
    r0=ln('E taban',Eb); r1=ln('E beta dengeli',En); m=np.zeros(p.D); m[1:]=[np.nan_to_num(p.r[d])[ub[d-1]].mean() if ub[d-1].any() else 0 for d in range(1,p.D)]
    for n,r in (('taban',r0),('dengeli',r1)): k=q&(np.arange(p.D)<fb.LAST); print(f'      {n}: piyasayla günlük korelasyon {np.corrcoef(r[k],m[k])[0,1]:+.2f}; piyasanın en iyi 30 gününde ort {r[k][np.argsort(-m[k])[:30]].mean()*50:+.2f}, en kötü 30 gününde {r[k][np.argsort(m[k])[:30]].mean()*50:+.2f}')
    ex=lambda r:stats(p,r,'2023-01-01','2027-01-01')[0]; s0=ex(r0); g=[]
    for n in (30,60,90):
        for s_ in (0,.5):
            for mk in ('eq','btc'): v=ex(sim(p,neutral(Eb,betas(p,ub,n,s_,mk))[0])[0]); g.append(v); print(f'      komşu {n}g çekme {s_} {mk}: {v:.2f}',end=' |')
    print(f'\n   komşu: tabandan ({s0:.2f}) iyi {sum(x>s0 for x in g)} / {len(g)}')
    A0=int((np.datetime64('2024-02-25')-o.day[0]).astype(int)); u=o.top(60); E=ls3(o,score(o),u); H=ls3(o,flow(10),u); C2=.5*E+.5*H; bo=betas(o,u); Cn,Ao,Bo,no=neutral(C2,bo)
    def ev(n,W):
        W=cut(W); r,to=sim(o,W); x=.5*r; w=np.array([np.prod(1+x[i:i+55])-1 for i in range(A0,OL-55)]); y_=r[A0:OL+1]; print(f'   {n:18} S {y_.mean()/y_.std()*365**.5:.2f} yıl {x[A0:OL+1].mean()*36500:+.1f}% maxDD {ddn(y_):.1f} kötü gün {x[A0:].min()*100:.1f} kötü 55g {w.min()*100:.1f} kârlı 55g {np.mean(w>0)*100:.0f}% ·',' '.join(f'{k}: {x[(y==k)&(np.arange(o.D)>=A0)].sum()*100:+.1f}' for k in (2024,2025,2026)))
    print('2) OKX · net beta C2 ort %.2f, son 30 gün %.2f'%(no[A0:OL].mean(),no[OL-30:OL+1].mean())); ev('C2 canlı',C2); ev('C2 beta dengeli',Cn); ev('E taban',E); ev('E beta dengeli',neutral(E,bo)[0]); ev('H akış',H); ev('H beta dengeli',neutral(H,bo)[0])
    Hb=ls3(p,fb.flow(10),ub); CB=.5*Eb+.5*Hb; print('   Binance C2 (2020 →)'); r=ln('C2 taban',fb.cut(CB)); r=ln('C2 beta dengeli',fb.cut(neutral(CB,bb)[0]))
    print('3) SHORT sinyalleriyle'); PA=sh+A0
    def merge(Wb,Wo):
        W=fb.cut(Wb); W[PA:]=0; Wo=cut(Wo); L=min(o.D,p.D-sh)
        for i,n in enumerate(onm):
            if MAP[n]: W[PA:sh+L,IDX[MAP[n]]]+=Wo[A0:L,i]
        return W
    z={'C2':r4of(p,merge(CB,C2)),'C2 beta dengeli':r4of(p,merge(neutral(CB,bb)[0],Cn))}; table(p,curves(),z,[(f'0.7 s + 0.5 {k}',.7,{k:.5}) for k in z]); print(round(time.time()-t0),'sn')
