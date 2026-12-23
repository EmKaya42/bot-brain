# Research 58d, measurement 1: candidates against the live basket on OKX data, the same days for all (2024-02-25 ->)
from l import *
A0=int((np.datetime64('2024-02-25')-o.day[0]).astype(int)); MID=int((np.datetime64('2025-07-01')-o.day[0]).astype(int)); t0=time.time()
def Sx(r,a,b): x=r[a:b]; return x.mean()/x.std()*365**.5
def ev(n,W,g=1.,base=None):
    W=cut(W); r,to=sim(o,W); x=.5*r; w=np.array([np.prod(1+x[i:i+55])-1 for i in range(A0,OL-55)]); e=np.cumprod(1+x[A0:OL+1]); dd=((np.maximum.accumulate(e)-e)/np.maximum.accumulate(e)).max()*100
    a,b,c=Sx(r,A0,MID),Sx(r,MID,OL+1),Sx(r,A0,OL+1); T[n]=(a,b,c,dd,w.min()*100,np.mean(w>0)*100,r)
    print(f'{n:28} S ilk yarı {a:+.2f} ikinci {b:+.2f} hepsi {c:+.2f} t {c*((OL-A0)/365)**.5:.1f} · yılda {x[A0:OL+1].mean()*36500:+.1f}% oyn {x[A0:OL+1].std()*365**.5*100:.0f}% düşüş {dd:4.1f} kötü gün {x[A0:].min()*100:.1f} kötü 55g {w.min()*100:5.1f} kârlı 55g {np.mean(w>0)*100:3.0f}% ort55 {w.mean()*100:.1f} devir {to:.2f} brüt {.5*np.abs(W).sum(1)[A0:OL].mean():.2f}',flush=True); return r
T={}; sc=score(o); R={n:win(o.lr,n) for n in (3,5,10,20,40)}; FL={n:flow(n) for n in (3,5,10,20,40)}
print('brüt 0.5 üstünden; 2024-02-25 →'); u=o.top(60); E=ls3(o,sc,u); ev('canlı sepet E',E)
for n in (5,10,20):
    K=resid(FL[n],u,R[n]); ev(f'C1 tek puan ham{n}',ls3(o,comb(u,sc,FL[n]),u)); ev(f'C1k tek puan kalan{n}',ls3(o,comb(u,sc,K),u)); ev(f'C2 yarı E yarı ham{n}',.5*E+.5*ls3(o,FL[n],u)); ev(f'C3 yarı E yarı kalan{n}',.5*E+.5*ls3(o,K,u)); ev(f'C4 .4E + .2 kalan{n}',.8*E+.4*ls3(o,K,u))
print('komşular: N ve q (aynı N ve q ile canlı sepete karşı)'); win_=[0,0]
for N in (40,60,100):
    for q in (.15,.2,.3):
        U=o.top(N); e=ls3(o,sc,U,q=q); r,_=sim(o,cut(e)); be=(Sx(r,A0,MID),Sx(r,MID,OL+1),Sx(r,A0,OL+1)); s=f'  N{N:3} q{q:.0%}: E {be[2]:+.2f} ({be[0]:+.2f}/{be[1]:+.2f}) |'
        for n in (5,10,20):
            r,_=sim(o,cut(ls3(o,comb(U,sc,FL[n]),U,q=q))); c=Sx(r,A0,OL+1); r2,_=sim(o,cut(.5*e+.5*ls3(o,FL[n],U,q=q))); c2=Sx(r2,A0,OL+1); win_[0]+=c>=be[2]; win_[1]+=c2>=be[2]; s+=f' n{n:2}: C1 {c:+.2f} ({Sx(r,A0,MID):+.2f}/{Sx(r,MID,OL+1):+.2f}) C2 {c2:+.2f} |'
        print(s,flush=True)
print('komşu: C1 ≥ E',win_[0],'/27 · C2 ≥ E',win_[1],'/27')
print('masraf 2 katı'); 
for n,W in (('E',E),('C1 ham10',ls3(o,comb(u,sc,FL[10]),u))): r,_=sim(o,cut(W),cost=.0016); print('  ',n,round(Sx(r,A0,OL+1),2))
C=ls3(o,comb(u,sc,FL[10]),u); L=np.zeros_like(C); L[1:]=C[:-1]; r,_=sim(o,cut(L)); print('   C1 bir gün geç',round(Sx(r,A0,OL+1),2))
y=o.day.astype('datetime64[M]').astype(int); 
for n in ('canlı sepet E','C1 tek puan ham10'): r=T[n][6]*.5; ms=[r[y==m].sum()*100 for m in np.unique(y[A0:OL+1])]; print(n,'aylar % ',' '.join(f'{v:+.0f}' for v in ms),'· artı ay',sum(v>0 for v in ms),'/',len(ms))
print(round(time.time()-t0),'sn')
