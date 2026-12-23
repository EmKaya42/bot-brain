# Research 60: a third part (crowd / top traders) for the live basket C2 = half price range + half 10-day flow. Rule: bt/r41/hipotez60.md
import sys
from t59 import *
import t59c as b9, flowlib as fb
t0=time.time(); A0=i0('2024-04-15'); MID=(A0+OL+1)//2; u=o.top(60); sc=score(o); f10=flow(10)
def Sx(r,a,b): x=r[a:b]; return x.mean()/x.std()*365**.5
def ev(n,W,pr=True):
    W=cut(W); r,to=sim(o,W); x=.5*r; w=np.array([np.prod(1+x[i:i+55])-1 for i in range(A0,OL-55)]); a,b,c=Sx(r,A0,MID),Sx(r,MID,OL+1),Sx(r,A0,OL+1); dd=ddn(r[A0:OL+1])
    if pr: print(f'{n:30} S {c:+.2f} ({a:+.2f}/{b:+.2f}) t {c*((OL-A0)/365)**.5:.1f} · yılda {x[A0:OL+1].mean()*36500:+.1f}% düşüş {dd:4.1f} kötü gün {x[A0:].min()*100:.1f} kötü 55g {w.min()*100:5.1f} kârlı 55g {np.mean(w>0)*100:3.0f}% devir {to:.2f} brüt {.5*np.abs(W).sum(1)[A0:OL].mean():.2f}',flush=True)
    return dict(S=c,a=a,b=b,dd=dd,wd=x[A0:].min()*100,w=np.mean(w>0)*100,r=r)
def third(kind,n,U):
    if kind=='L4': return ls3(o,comb(U,sg('L1',n),sg('L2',n)),U)
    return ls3(o,sg(kind,n),U)
if __name__=='__main__':
    print('a) OKX',o.day[A0],'→',o.day[OL],'· yarı',o.day[MID]); E=ls3(o,sc,u); H=ls3(o,f10,u); C2=.5*E+.5*H; W={'C2 (canlı)':C2}
    for k,n in (('L4','K4 1/3 kalabalık+büyük'),('L1','K1 1/3 kalabalık'),('L2','K2 1/3 büyük hesap')): W[n]=(E+H+third(k,5,u))/3
    W['K3 1/4+1/4']=(E+H+third('L1',5,u)+third('L2',5,u))/4; R_={n:ev(n,w) for n,w in W.items()}; b=R_['C2 (canlı)']
    ev('sadece kalabalık+büyük',third('L4',5,u))
    for n in list(W)[1:]:
        x=R_[n]; print(f"   {n}: a şartı",dict(S=bool(x['S']>=b['S']+.1),yarılar=bool(x['a']>=b['a']-.05 and x['b']>=b['b']-.05),dd=bool(x['dd']<=b['dd']),gün=bool(x['wd']>=b['wd']-.2),pencere=bool(x['w']>=b['w'])))
    rng=np.random.default_rng(1); d=.5*(R_['K4 1/3 kalabalık+büyük']['r']-b['r'])[A0:OL+1]; blk=20; m=len(d); bs=[]
    x1,x0=R_['K4 1/3 kalabalık+büyük']['r'][A0:OL+1],b['r'][A0:OL+1]
    for _ in range(3000):
        i=(rng.integers(0,m-blk,m//blk+1)[:,None]+np.arange(blk)).ravel()[:m]; bs.append(x1[i].mean()/x1[i].std()-x0[i].mean()/x0[i].std())
    print('   K4 − C2 Sharpe farkı ≤ 0 olasılığı (20 günlük bloklar)',round(float(np.mean(np.array(bs)<=0)),3))
    print('d) komşular'); g={k:[0,0] for k in ('L4','L1','L2')}
    for N in (40,60):
        U=o.top(N); e=ls3(o,sc,U); h=ls3(o,f10,U); c0=ev('',.5*e+.5*h,False)['S']; s=f'  {N} coin, C2 {c0:+.2f}:'
        for k in g:
            for n in (3,5,10,20):
                T3=third(k,n,U)
                for w in (.2,1/3,.5): v=ev('',(1-w)*.5*(e+h)+w*T3,False)['S']; g[k][0]+=v>c0; g[k][1]+=1; s+=f' {k}/{n}g/{w:.2f} {v:+.2f}'
        print(s,flush=True)
    print('   C2\'den iyi:',{k:f'{a}/{c}' for k,(a,c) in g.items()})
    print('b) Binance 2022 →'); ub=p.top(60); Eb=ls3(p,score(p),ub); Hb=ls3(p,fb.flow(10),ub); L1b,L2b=b9.sgb('L1',5),b9.sgb('L2',5); X4=ls3(p,fb.comb(ub,L1b,L2b),ub); X1,X2=ls3(p,L1b,ub),ls3(p,L2b,ub)
    WB={'C2':.5*Eb+.5*Hb,'K4':(Eb+Hb+X4)/3,'K1':(Eb+Hb+X1)/3,'K2':(Eb+Hb+X2)/3,'K3':(Eb+Hb+X1+X2)/4}
    for n,w in WB.items(): b9.stb(w,n)
    b9.stb(X4,'sadece kalab.+büyük')
    print('c) SHORT sinyalleriyle karışım (2022 →)'); from t60mix import mix; WO=dict(zip(WB,W.values())); mix({k:(WB[k],WO[k]) for k in WB},A0); print(round(time.time()-t0),'sn')
