# Research 66: an equal-weight mix of eight weak signals whose signs come from the literature, not from our own tests
from t65 import *
import json,glob; win=fb.win; cut=fb.cut   # the names without fb. belong to the OKX panel
A=np.full((p.D,p.N),np.nan); OI=A.copy()
for f in glob.glob(os.environ['SCRATCH']+'/r59/met/*.json'):
    s=os.path.basename(f)[:-5]
    if s not in IDX: continue
    for k,v in json.load(open(f)).items():
        d=int((np.datetime64(k)-p.day[0]).astype(int))
        if 0<=d<p.D:
            if v[0] and v[0]>0: A[d,IDX[s]]=v[0]
            if v[9] and v[9]>0: OI[d,IDX[s]]=v[9]
def mean(X,n,need=.6):
    k=np.isfinite(X).astype(float); c=win(k,n); m=win(np.where(k>0,X,0),n)/np.maximum(c,1); m[~(c>=need*n)]=np.nan; return m
def ranks(F,u):
    R=np.full_like(F,np.nan)
    for d in range(p.D):
        j=np.flatnonzero(u[d]&np.isfinite(F[d]))
        if len(j)>=15: R[d,j]=(np.argsort(np.argsort(F[d,j],kind='stable'),kind='stable')+.5)/len(j)
    return R
M=load(p,'CapMrktEstUSD'); M=np.where(np.isfinite(M),M,np.nan)
lc=np.log(p.Cd); y1=np.full_like(lc,np.nan); y1[365:]=lc[365:]-lc[:-365]; y1[p.age<366]=np.nan
mx=p.roll(np.where(p.any,p.r,np.nan),20,np.nanmax)
SG={'fonlama':-mean(np.where(p.any,p.Fd,np.nan),7),'oynaklık':-p.vol,'MAX':-mx,'arz':-growth(p,M,90),'kalabalık':-mean(np.log(A),5),'açık poz.':-(np.log(mean(OI,5))-np.log(np.r_[np.full((20,p.N),np.nan),mean(OI,5)[:-20]])),'devir':-(np.log(np.maximum(p.v30,1))-lag(med(np.log(M)))),'1 yıl':-y1}
def comp(u,drop=()):
    R=np.stack([ranks(F,u) for k,F in SG.items() if k not in drop]); n=np.isfinite(R).sum(0); m=np.nanmean(R,0); m[n<4-(len(drop)>0)]=np.nan; return m
if __name__=='__main__':
    u=p.top(60); LASTD=fb.LAST; print('sinyal başına ilk 60 içinde verili coin (2020…2026 Mayıs):'); 
    for k,F in SG.items(): print(f'  {k:10}',[int((np.isfinite(F[d])&u[d]).sum()) for d in [int((np.datetime64(f"{y_}-05-01")-p.day[0]).astype(int)) for y_ in range(2020,2027)]])
    ex=lambda r:stats(p,r,'2023-01-01','2027-01-01')[0]; R={}
    for k,F in SG.items(): R[k],to=sim(p,cut(ls3(p,F,u))); line(p,k,R[k],to)
    Z=comp(u); r,to=sim(p,cut(ls3(p,Z,u))); print(); line(p,'TOPLAM',r,to); s0=ex(r); print(f'   brüt 0.5 maxDD {ddn(r[:LASTD+1]):.1f} kötü gün {r.min()*50:.1f}')
    nb=[]
    for q_ in (.2,.3):
        for N in (60,100): v=ex(sim(p,cut(ls3(p,comp(p.top(N)),p.top(N),q=q_)))[0]); nb.append(v); print(f'   %{q_*100:.0f} N{N}: {v:+.2f}',end=' |')
    for k in SG: v=ex(sim(p,cut(ls3(p,comp(u,(k,)),u)))[0]); nb.append(v); print(f'   −{k}: {v:+.2f}',end=' |')
    print(f'\n   komşu ≥0.7×ana: {sum(v>=.7*s0 for v in nb)} / {len(nb)}')
    rE,rH=sim(p,cut(ls3(p,score(p),u)))[0],sim(p,cut(ls3(p,fb.flow(10),u)))[0]; k=(np.arange(p.D)<=LASTD)&(p.day>=np.datetime64('2020-07-01')); X=np.c_[np.ones(k.sum()),rE[k],rH[k]]; b,*_=np.linalg.lstsq(X,r[k],rcond=None); e=r[k]-X@b
    print(f'   korelasyon E {np.corrcoef(r[k],rE[k])[0,1]:+.2f} akış {np.corrcoef(r[k],rH[k])[0,1]:+.2f} · C2 dışında kalan yıllık {b[0]*36500:+.1f}% t {b[0]/((e.var()*np.linalg.inv(X.T@X)[0,0])**.5):+.2f}'); print(round(time.time()-t0),'sn')
