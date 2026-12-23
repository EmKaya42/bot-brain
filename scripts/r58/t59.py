# Research 59: OKX's crowd measures per coin (long/short accounts, top traders' positions, open interest growth) as a ranking
from l import *
def load(dr,col):
    X=np.full((o.D,o.N),np.nan)
    for i,n in enumerate(onm):
        f=f'../r58/{dr}/{n}.json'
        if not os.path.exists(f): continue
        for r in json.load(open(f)):
            d=(r[0]-o.t0)//86400000
            if 0<=d<o.D and r[col] and r[col]>0: X[d,i]=r[col]
    return X
def mean(X,n,need=.8):
    k=np.isfinite(X).astype(float); c=win(k,n); m=win(np.where(k>0,X,0),n)/np.maximum(c,1); m[~(c>=need*n)]=np.nan; return m
LS=np.log(load('okxls',1)); LP=np.log(load('okxlp',1)); OI=load('okxoi',3)
def sg(kind,n):
    if kind=='L1': F=-mean(LS,n)
    elif kind=='L2': F=mean(LP,n)
    else:
        a=mean(OI,n); b=np.full_like(a,np.nan); b[n:]=mean(OI,30)[:-n]; F=-np.log(a/b)
    F[OL+1:]=np.nan; return F
ST={'L1':'2024-02-25','L2':'2024-04-15','O1':'2024-03-25'}; NM={'L1':'kalabalığın tersi (hesap oranı)','L2':'büyük hesapların pozisyonu','O1':'açık pozisyonu çok büyüyen SHORT'}
i0=lambda s:int((np.datetime64(s)-o.day[0]).astype(int))
def st(W,a,rE,rH,nm=None):
    W=cut(W); r,to=sim(o,W); x=r[a:OL+1]; s=x.mean()/x.std()*365**.5; t=s*(len(x)/365)**.5; yr=[r[a:OL+1][y[a:OL+1]==k].sum()*100 for k in (2024,2025,2026)]
    if nm: print(f'{nm:14} S {s:+.2f} t {t:+.1f} yıl {x.mean()*36500:+6.1f}% devir {to:.2f} | '+' '.join(f'{v:+5.0f}' for v in yr)+f' | kor. E {np.corrcoef(x,rE[a:OL+1])[0,1]:+.2f} akış {np.corrcoef(x,rH[a:OL+1])[0,1]:+.2f} | maxDD(0.5) {ddn(r[a:OL+1]):.1f}',flush=True)
    return s,t,yr,r
if __name__=='__main__':
    U={n:o.top(n) for n in (40,60,100)}; u=U[60]; sc=score(o); rE,_=sim(o,cut(ls3(o,sc,u))); rH,_=sim(o,cut(ls3(o,flow(10),u))); R10,R60=win(o.lr,10),win(o.lr,60)
    print('veri olan pay (60 coin, son yıl)',{k:round(float(np.mean([(u[d]&np.isfinite(sg(k,5)[d])).sum()/u[d].sum() for d in range(OL-300,OL,30)])),2) for k in ST})
    for k in ('L1','L2','O1'):
        a=i0(ST[k]); print('\n##',k,NM[k],'·',ST[k],'→',o.day[OL]); F=sg(k,5)
        raw=st(ls3(o,F,u),a,rE,rH,'ham5'); res=st(ls3(o,resid(F,u,R10,R60),u),a,rE,rH,'kalan5')
        for nm,fn in (('ham',lambda F,uu:F),('kalan',lambda F,uu:resid(F,uu,R10,R60))):
            v={(n,N):st(ls3(o,fn(sg(k,n),U[N]),U[N]),a,rE,rH)[0] for n in (3,5,10,20) for N in (40,60,100)}
            print(f'  {nm} komşular (gün×coin):',' '.join(f'{n}g/{N}: {s:+.2f}' for (n,N),s in v.items()),'| ≥0.6:',sum(s>=.6 for s in v.values()),'/ 12')
