# Research 88: does a growing average trade size (quote volume per trade) rank the coins for the basket? The sign (growing = LONG) was fixed before the test.
# SCRATCH=<scratchpad> python3 t88.py (after count.py)
import os,sys; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[HERE+'/../r65',HERE+'/../r58']
from t66 import *
from t60mix import mix
Zc=np.load(os.environ['SCRATCH']+'/r88/count.npz'); sy={str(s):i for i,s in enumerate(Zc['sym'])}; OFF=(p.t0-int(Zc['t0']))//86400000
def panel(k):
    X=np.zeros((p.D,p.N)); L=min(p.D,Zc[k].shape[0]-OFF); A_=Zc[k]
    for i,n in enumerate(nm):
        if n in sy: X[:L,i]=A_[OFF:OFF+L,sy[n]]
    return X
def total(X,n): c=np.cumsum(np.vstack([np.zeros(X.shape[1]),X]),0); o_=np.full(X.shape,np.nan); o_[n-1:]=c[n:]-c[:-n]; return o_
def size(QV,CT,n,m,age=None):   # log of the average trade of the last n days over that of the last m days
    a=total(QV,n)/np.maximum(total(CT,n),1); b=total(QV,m)/np.maximum(total(CT,m),1)
    with np.errstate(divide='ignore',invalid='ignore'): F=np.log(a/b)
    F[~np.isfinite(F)]=np.nan
    if age is not None: F[age<m+1]=np.nan
    return F
def check():   # known answers: nothing changes -> 0 whatever the volume does; twice as large for ten days, the same volume -> ln(2/(60/55))
    rng=np.random.default_rng(1); v=rng.uniform(1e5,9e5,(90,2)); c=v/50; assert np.nanmax(np.abs(size(v,c,10,60)))<1e-9
    v=np.full((90,1),1e5); c=np.full((90,1),2000.); c[80:]=1000; assert abs(size(v,c,10,60)[89,0]-np.log(2/(60/55)))<1e-9
if __name__=='__main__':
    check(); QV,CT=panel('qv'),panel('n'); u=p.top(60); LASTD=fb.LAST; f=lambda n,m:(lambda F:(F.__setitem__(slice(LASTD+1,None),np.nan),F)[1])(size(QV,CT,n,m,p.age)); F=f(10,60)
    print('verili coin (ilk 60 içinde, her yılın mayısı):',[int((np.isfinite(F[d])&u[d]).sum()) for d in [int((np.datetime64(f'{y_}-05-01')-p.day[0]).astype(int)) for y_ in range(2020,2027)]],'· son gün',str(p.day[LASTD]))
    ex=lambda r:stats(p,r,'2023-01-01','2027-01-01')[0]; E=ls3(p,score(p),u); H=ls3(p,fb.flow(10),u); W=ls3(p,F,u); R={k:sim(p,cut(w)) for k,w in (('E',E),('H',H),('B',W))}
    for k,(r,to) in R.items(): line(p,k,r,to)
    s0=ex(R['B'][0]); r=R['B'][0]; print(f'   B sınav S {s0:.2f} · brüt 0.5 maxDD {ddn(r[:LASTD+1]):.1f} kötü gün {r.min()*50:.1f}')
    k=(np.arange(p.D)<=LASTD)&(p.day>=np.datetime64('2020-07-01')); X=np.c_[np.ones(k.sum()),R['E'][0][k],R['H'][0][k]]; y=r[k]
    def al(X,y): b,*_=np.linalg.lstsq(X,y,rcond=None); e=y-X@b; return b[0]*36500,b[0]/((e.var()*np.linalg.inv(X.T@X)[0,0])**.5)
    h=len(y)//2; print('   ilişki E %+.2f H %+.2f · E ve H dışında kalan yıllık %+.1f%% t %+.2f · yarılar t %+.2f / %+.2f'%(np.corrcoef(y,X[:,1])[0,1],np.corrcoef(y,X[:,2])[0,1],*al(X,y),al(X[:h],y[:h])[1],al(X[h:],y[h:])[1]))
    nb=[]
    for n,m in ((10,60),(5,60),(20,60),(10,30),(10,120)):
        for q_ in (.2,.3):
            for N in (60,100): v=ex(sim(p,cut(ls3(p,f(n,m),p.top(N),q=q_)))[0]); nb.append(v); print(f'   {n}/{m} %{q_*100:.0f} N{N}: {v:+.2f}',end=' |')
    print(f'\n   komşu ≥0.7×ana: {sum(v>=.7*s0 for v in nb)} / {len(nb)} · artı {sum(v>0 for v in nb)}')
    with np.errstate(divide='ignore',invalid='ignore'): lv=np.log(total(QV,10)/np.maximum(total(CT,10),1))
    lv[~np.isfinite(lv)]=np.nan; lv[p.age<11]=np.nan; lv[LASTD+1:]=np.nan
    for a,G in (('düzey',lv),('düzey, hacimden arınmış',fb.resid(lv,u,np.log(np.maximum(p.v30,1))))): z,to=sim(p,cut(ls3(p,G,u))); line(p,a[:10],z,to); print('      sınav',round(ex(z),2))
    print(round(time.time()-t0),'sn')
