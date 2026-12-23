# Research 59b-2: the same crowd rules on Binance's own archive (Dec 2021 - Dec 2026, delisted coins included)
from flowlib import *
import json,glob
A=np.full((p.D,p.N),np.nan); T=A.copy(); TA=A.copy(); AM=A.copy(); TM=A.copy(); OIb=A.copy(); d0=p.day[0]; n=0
for f in glob.glob('../r59/met/*.json'):
    s=os.path.basename(f)[:-5]
    if s not in IDX: continue
    i=IDX[s]; n+=1
    for k,v in json.load(open(f)).items():
        d=int((np.datetime64(k)-d0).astype(int))
        if 0<=d<p.D:
            for M,x in ((A,v[0]),(AM,v[1]),(T,v[3]),(TM,v[4]),(TA,v[6]),(OIb,v[9])):
                if x and x>0: M[d,i]=x
LA,LT,LTA,LAM,LTM=map(np.log,(A,T,TA,AM,TM))
def mean(X,n,need=.6):
    k=np.isfinite(X).astype(float); c=win(k,n); m=win(np.where(k>0,X,0),n)/np.maximum(c,1); m[~(c>=need*n)]=np.nan; return m
def sgb(kind,n):
    F={'L1':lambda:-mean(LA,n),'L2':lambda:mean(LT,n),'L1m':lambda:-mean(LAM,n),'L2m':lambda:mean(LTM,n),'L3':lambda:mean(LTA,n)}[kind](); F[LAST+1:]=np.nan; return F
A0=int((np.datetime64('2022-01-01')-d0).astype(int)); YB=p.day.astype('datetime64[Y]').astype(int)+1970; YL=(2022,2023,2024,2025,2026)
def stb(W,nm_=None,refs=(),a=A0):
    r,to=sim(p,cut(W)); x=r[a:LAST+1]; s=x.mean()/x.std()*365**.5; yr=[x[YB[a:LAST+1]==k].sum()*100 for k in YL]; h=(LAST+1-a)//2; hs=[z.mean()/z.std()*365**.5 for z in (x[:h],x[h:])]
    w=np.array([np.prod(1+.5*x[i:i+55])-1 for i in range(len(x)-55)])
    if nm_: print(f'{nm_:20} S {s:+.2f} t {s*(len(x)/365)**.5:+.1f} ({hs[0]:+.2f}/{hs[1]:+.2f}) yıl {x.mean()*36500:+6.1f}% devir {to:.2f} | '+' '.join(f'{v:+4.0f}' for v in yr)+''.join(f' | {n} {np.corrcoef(x,q[a:LAST+1])[0,1]:+.2f}' for n,q in refs)+f' | (0.5) maxDD {ddn(x):.1f} kötü gün {x.min()*50:.1f} 55g kârda {np.mean(w>0)*100:.0f}%',flush=True)
    return s,yr,r
if __name__=='__main__':
    U={n:p.top(n) for n in (40,60)}; u=U[60]; print('coin',n,'· 60 coinin verisi olan payı',{k:round(float(np.mean([(u[d]&np.isfinite(LA[d])).sum()/u[d].sum() for d in range(A0,LAST) if YB[d]==k])),2) for k in YL})
    sc=score(p); R10,R60=win(p.lr,10),win(p.lr,60); H=flow(10); _,_,rE=stb(ls3(p,sc,u),'E aralık'); RF=[('E',rE)]; _,_,rH=stb(ls3(p,H,u),'H akış10',RF); RF.append(('akış',rH))
    for k in ('L1','L2','L1m','L2m','L3'): F=sgb(k,5); stb(ls3(p,F,u),f'{k} ham5',RF); stb(ls3(p,resid(F,u,R10,R60),u),f'{k} kalan5',RF)
    for k in ('L1','L2'):
        v={(n_,N):stb(ls3(p,sgb(k,n_),U[N])) for n_ in (3,5,10,20) for N in (40,60)}; print(k,'komşular',' '.join(f'{a}g/{b}: {s[0]:+.2f}' for (a,b),s in v.items()))
        F=sgb(k,5); G=np.full_like(F,np.nan); G[2:]=F[:-2]; stb(ls3(p,G,u),f'{k} 2 gün geç',RF)
