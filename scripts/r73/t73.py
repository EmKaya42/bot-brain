# Research 73: trade the basket less. A no-trade band around the daily target (a: trade to the target, a2: to the edge of the band) and a buy/hold spread
# (b: enter the list in the top 20%, leave it outside the top x%). Everything at gross 1; live = 0.5 of it, live band today 0.002 (= BASKET.minTrade / share).
import sys,os,time; T0=time.time(); _h=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[_h+'/../r58',_h+'/../r54']
from t60mix import *
import l
def band(P_,W,b,edge=False,cost=COST):   # weights really held after each day's trades; feeding them to sim() gives the same costs
    W=np.where(P_.alive,W,0); T=np.zeros_like(W); h=np.zeros(P_.N)
    for d in range(P_.D-1):
        w=W[d]; df=w-h; t=np.where(np.abs(df)>=b,w-np.sign(df)*b if edge else w,h); t[w==0]=0
        x=(t*P_.r[d+1]).sum()-(t*P_.Fd[d+1]).sum()-cost*np.abs(t-h).sum(); T[d]=t; h=t*(1+P_.r[d+1])/(1+x)
    return T
def lsh(P_,sig,uni,q=.2,qx=.3,H=5):   # ls() of xs54 with a buy/hold spread: in at the top q, out below the top qx (the volatility floor of ls3 = 3%)
    W=np.zeros((P_.D,P_.N)); S_=np.where(uni&np.isfinite(sig),sig,np.nan); A=[set(),set()]
    for d in range(P_.D):
        j=np.flatnonzero(np.isfinite(S_[d])); k=int(round(len(j)*q)); kx=int(round(len(j)*qx))
        if len(j)<15 or k<2: A=[set(),set()]; continue
        o_=j[np.argsort(S_[d,j],kind='stable')]; A[0]=(A[0]&set(o_[:kx]))|set(o_[:k]); A[1]=(A[1]&set(o_[-kx:]))|set(o_[-k:]); z=1/np.maximum(P_.vol[d],.03)
        for s,X in ((-.5,A[0]),(.5,A[1])): i=np.array(sorted(X)); W[d,i]=s*z[i]/z[i].sum()
    c=np.cumsum(np.vstack([np.zeros(P_.N),W]),0); T=np.zeros_like(W); T[H-1:]=(c[H:]-c[:-H])/H
    return T
BS=(.004,.006,.008,.010,.012,.016)
def variants(P_,E,H,cutf,mk):
    C=cutf((E+H)/2); V={'canlı 0.002':band(P_,C,.002),'bantsız':C}
    for b in BS: V[f'a {b:.3f}']=band(P_,C,b)
    for b in BS: V[f'a2 {b:.3f}']=band(P_,C,b,True)
    for qx in (.25,.30,.35,.40): V[f'b 20/{qx*100:.0f}']=band(P_,cutf(mk(qx)),.002)
    V['a+b 0.008, 20/30']=band(P_,cutf(mk(.30)),.008)
    return V
if __name__=='__main__':
    u=p.top(60); Ep,Hp=ls3(p,score(p),u),ls3(p,fb.flow(10),u); chk=np.abs(lsh(p,score(p),u,.2,.2)-Ep).max(); print('denetim: lsh(20/20) = canlı sıralama, en büyük fark',f'{chk:.1e}')
    V=variants(p,Ep,Hp,fb.cut,lambda qx:(lsh(p,score(p),u,.2,qx)+lsh(p,fb.flow(10),u,.2,qx))/2)
    A0=int((np.datetime64('2024-02-25')-o.day[0]).astype(int)); uo=o.top(60); Eo,Ho=ls3(o,score(o),uo),ls3(o,l.flow(10),uo)
    Vo=variants(o,Eo,Ho,l.cut,lambda qx:(lsh(o,score(o),uo,.2,qx)+lsh(o,l.flow(10),uo,.2,qx))/2)
    # same average gross as live, factor from 2020-22
    q0=(p.day>=np.datetime64('2020-04-01'))&(p.day<np.datetime64('2023-01-01')); G={k:np.abs(W).sum(1)[q0].mean() for k,W in V.items()}; g0=G['canlı 0.002']; K={k:(g0/g if abs(g/g0-1)>.02 else 1.) for k,g in G.items()}
    V={k:K[k]*W for k,W in V.items()}; Vo={k:K[k]*W for k,W in Vo.items()}
    H1=(p.day>=np.datetime64('2020-04-01'))&(p.day<np.datetime64('2023-01-01')); H2=(p.day>=np.datetime64('2023-01-01'))&(np.arange(p.D)<=fb.LAST); q3=(np.arange(o.D)>=A0)&(np.arange(o.D)<=l.OL)
    R={k:sim(p,W) for k,W in V.items()}; Ro={k:sim(o,W) for k,W in Vo.items()}; b0,bo=R['canlı 0.002'][0],Ro['canlı 0.002'][0]
    sh_=lambda x:x.mean()/x.std()*365**.5; tt=lambda x:x.mean()/x.std()*len(x)**.5 if x.std() else 0
    print(f"{'kural':18} katsayı | Binance devir masraf/yıl | Sharpe 20–22 / 23–26 | fark %/yıl 20–22 / 23–26, t | düşüş(brüt .5) | OKX devir Sharpe fark %/yıl t düşüş kötü gün kârlı 55g | net açık poz.")
    for k in V:
        r,to=R[k]; ro,too=Ro[k]; d=r-b0; do=ro-bo; a=H1|H2; x=.5*ro; w=np.array([np.prod(1+x[i:i+55])-1 for i in range(A0,l.OL-55)])
        print(f'{k:18} {K[k]:.2f} | {to:.3f} {to*COST*36500:4.1f}% | {sh_(r[H1]):.2f} / {sh_(r[H2]):.2f} | {d[H1].mean()*36500:+.1f} / {d[H2].mean()*36500:+.1f}, t {tt(d[a]):+.1f} | {ddn(r):.1f} | {too:.3f} {sh_(ro[q3]):.2f} {do[q3].mean()*36500:+.1f} t {tt(do[q3]):+.1f} · {l.ddn(ro[q3]):.1f} · {x[q3].min()*100:.1f} · {np.mean(w>0)*100:.0f}% | {np.abs(Vo[k].sum(1))[q3].mean():.3f}',flush=True)
    print('\n43 dönem'); ks=['canlı 0.002','a 0.006','a 0.008','a 0.010','a 0.012','b 20/30','a+b 0.008, 20/30']; mix({k:(V[k],Vo[k]) for k in ks},A0); print(round(time.time()-T0),'sn')
