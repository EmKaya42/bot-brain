# Research 89: do resting orders (dollars waiting below against above the price, Binance bookDepth, first ~20 minutes of a day) rank the coins for the
# basket? More buyers waiting = LONG, fixed before the test. The measure of day d enters at the close of day d. SCRATCH=<scratchpad> python3 t89.py (after want.py, depth.mjs)
import os,sys,time; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[HERE+'/../r65',HERE+'/../r58']
from t60mix import *
t0=time.time(); cut=fb.cut; LASTD=fb.LAST; BAND={'5':(0,5),'2':(1,4),'1':(2,3)}; Q=np.full((6,p.D,p.N),np.nan)
for l in open(os.environ['SCRATCH']+'/r89/depth.txt'):
    a=l.split()
    if len(a)!=9 or a[0] not in IDX: continue
    d=int((np.datetime64(a[1])-p.day[0]).astype(int))
    if 0<=d<p.D and int(a[2])>=10: Q[:,d,IDX[a[0]]]=[float(x) for x in a[3:]]
Q[~(Q>0)]=np.nan
def imb(b): lo,hi=BAND[b]; return (Q[lo]-Q[hi])/(Q[lo]+Q[hi])
def mean(X,n,need=.6):
    c0=lambda x:np.cumsum(np.vstack([np.zeros(X.shape[1]),x]),0); k=np.isfinite(X).astype(float); c=c0(k); s=c0(np.where(k>0,X,0)); o_=np.full(X.shape,np.nan); w=c[n:]-c[:-n]
    o_[n-1:]=np.where(w>=need*n,(s[n:]-s[:-n])/np.maximum(w,1),np.nan); return o_
def al(X,y): b,*_=np.linalg.lstsq(X,y,rcond=None); e=y-X@b; return b[0]*36500,b[0]/((e.var()*np.linalg.inv(X.T@X)[0,0])**.5)
def cutF(F): F=F.copy(); F[LASTD+1:]=np.nan; return F
if __name__=='__main__':
    x=np.array([[1.],[np.nan],[3.],[5.]]); assert np.allclose(mean(x,2,.5)[1:,0],[1,3,4]) and np.isnan(mean(x,2,.6)[1,0])   # by hand
    A0=int((np.datetime64('2023-01-15')-p.day[0]).astype(int)); MID=int((np.datetime64('2025-01-01')-p.day[0]).astype(int)); u=p.top(60); I=imb('5'); F=cutF(mean(I,10))
    d_=[int((np.datetime64(f'{y_}-{m_}-15')-p.day[0]).astype(int)) for y_ in range(2023,2027) for m_ in ('02','08')]; print('verili coin (ilk 60 içinde):',[int((np.isfinite(F[d])&u[d]).sum()) for d in d_],'· son gün',str(p.day[LASTD]))
    v=I[u&np.isfinite(I)]; print('dengesizlik ±%%5: ortalama %+.3f, orta yarısı %+.3f … %+.3f · bir gün sonrayla ilişki %.2f · on gün sonrayla %.2f'%(v.mean(),*np.quantile(v,[.25,.75]),*[np.corrcoef(*(lambda a,b,k:(a[k],b[k]))(I[:-n],I[n:],np.isfinite(I[:-n])&np.isfinite(I[n:])&u[n:]))[0,1] for n in (1,10)]))
    q=(np.arange(p.D)>=A0)&(np.arange(p.D)<=LASTD); S=lambda r,k=q:r[k].mean()/r[k].std()*365**.5; T=lambda r,k=q:r[k].mean()/r[k].std()*k.sum()**.5; h1=q&(np.arange(p.D)<MID); h2=q&(np.arange(p.D)>=MID); yr=p.day.astype('datetime64[Y]').astype(int)+1970
    def show(n,W):
        r,to=sim(p,cut(W)); print(f'{n:22} S {S(r):+.2f} t {T(r):+.1f} · 2023–24 {S(r,h1):+.2f} · 2025–26 {S(r,h2):+.2f} · yıl {r[q].mean()*36500:+.1f}% · devir {to[q].mean() if hasattr(to,"__len__") else to:.2f} ·',' '.join(f'{y_}: {r[q&(yr==y_)].sum()*100:+.0f}' for y_ in range(2023,2027))); return r
    E=ls3(p,score(p),u); H=ls3(p,fb.flow(10),u); rE,rH=show('E fiyat gücü',E),show('H alıcı ağırlığı',H); W=ls3(p,F,u)
    d=A0+400; j=np.flatnonzero(u[d]&np.isfinite(F[d])); 
    r=show('B bekleyen emirler',W); s0=S(r); print(f'   brüt 0.5 maxDD {ddn(r[q]):.1f} kötü gün {r[q].min()*50:.1f}')
    X=np.c_[np.ones(q.sum()),rE[q],rH[q]]; y=r[q]; h=int(h1.sum()); print('   ilişki E %+.2f H %+.2f · E ve H dışında kalan yıllık %+.1f%% t %+.2f · yarılar t %+.2f / %+.2f'%(np.corrcoef(y,X[:,1])[0,1],np.corrcoef(y,X[:,2])[0,1],*al(X,y),al(X[:h],y[:h])[1],al(X[h:],y[h:])[1]))
    nb=[]
    for b in ('5','2','1'):
        for n in (5,10,20):
            for q_ in (.2,.3):
                for N in (60,100): v=S(sim(p,cut(ls3(p,cutF(mean(imb(b),n)),p.top(N),q=q_)))[0]); nb.append(v); print(f'   ±%{b} {n}g %{q_*100:.0f} N{N}: {v:+.2f}',end=' |')
        print()
    print(f'   komşu ≥0.7×ana: {sum(v>=.7*s0 for v in nb)} / {len(nb)} · artı {sum(v>0 for v in nb)}')
    L=np.full_like(F,np.nan); L[:-1]=mean(I,10)[1:]; show('üst sınır (20 dk ileri)',ls3(p,cutF(L),u)); print(round(time.time()-t0),'sn')
