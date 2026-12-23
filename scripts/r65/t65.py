# Research 65: growth of the circulating supply (dilution) and on-chain value as basket signals
import os,sys; os.environ.setdefault('SCRATCH','/tmp/claude-0/s/472949100093/scratchpad'); sys.path.insert(0,'/home/user/bot-brain/scripts/r58')
from t60mix import *
import csv,time
CM=os.environ['SCRATCH']+'/r65/cm/'; t0=time.time()
def load(p_,col):
    M=np.full((p_.D,p_.N),np.nan)
    for i,x in enumerate(p_.names):
        x=str(x); f=CM+(x[4:] if x.startswith('1000') and len(x)>4 else x).lower()+'.csv'
        if not os.path.exists(f): continue
        rd=csv.reader(open(f)); h=next(rd)
        if col not in h: continue
        k=h.index(col)
        for r in rd:
            if len(r)>k and r[0]>='2019-10-01' and r[k]!='':
                d=int((np.datetime64(r[0])-p_.day[0]).astype(int))
                if 0<=d<p_.D: M[d,i]=float(r[k])
    return M
def med(X,n=5):
    Y=np.full_like(X,np.nan); from numpy.lib.stride_tricks import sliding_window_view as sw
    Y[n-1:]=np.nanmedian(sw(X,n,axis=0),-1); return Y
def lag(X,k=1): Y=np.full_like(X,np.nan); Y[k:]=X[:-k]; return Y
def growth(p_,M,n):   # log growth of the implied supply over n days, known one day later; only where the series is clean (a wrong ticker jumps with the price)
    s=np.log(M/p_.Cd); m=med(s); g=np.full_like(m,np.nan); g[n:]=m[n:]-m[:-n]
    dl=np.abs(np.diff(s,axis=0,prepend=np.nan)); bad=np.nan_to_num((dl>.08).astype(float)); c=np.cumsum(np.vstack([np.zeros(p_.N),bad]),0); b=np.zeros_like(m); b[n-1:]=c[n:]-c[:-n]
    g[b>n*.12]=np.nan; return lag(g)
END=int((np.datetime64('2026-05-23')-p.day[0]).astype(int))
def cutE(W,e=END): W=W.copy(); W[e+1:]=0; return W
if __name__=='__main__':
    M=load(p,'CapMrktEstUSD'); u=p.top(60); G={n:growth(p,M,n) for n in (30,60,90,180)}; g=G[90]
    for y_ in range(2020,2027):
        q=(p.day>=np.datetime64(f'{y_}-01-01'))&(p.day<np.datetime64(f'{y_+1}-01-01'))&(np.arange(p.D)<=END); c=[(np.isfinite(g[d])&u[d]).sum() for d in np.flatnonzero(q)]; v=np.concatenate([g[d][np.isfinite(g[d])&u[d]] for d in np.flatnonzero(q)]) if sum(c) else np.array([0.]); print(f'  {y_}: ilk 60 içinde verili coin ort {np.mean(c):.0f} · 90 günlük arz artışı %20 / %50 / %80: '+' / '.join(f'{(np.exp(x)-1)*100:+.1f}%' for x in np.quantile(v,[.2,.5,.8])))
    Wm=cutE(ls3(p,-g,u)); r,to=sim(p,Wm); print('H1 arz artışı'); line(p,'H1 90g',r,to)
    ln=lambda n,W:(lambda z:(line(p,n,z[0],z[1]),z[0])[1])(sim(p,cutE(W))); ex=lambda r:stats(p,r,'2023-01-01','2026-05-24')[0]; s0=ex(r); print(f'   sınav (May 2026\'ya kadar) S {s0:.2f} · brüt 0.5 maxDD {ddn(r[:END+1]):.1f} kötü gün {r.min()*50:.1f}')
    nb=[]
    for n in (30,60,90,180):
        for q_ in (.2,.3):
            for N in (60,100): v=ex(sim(p,cutE(ls3(p,-G[n],p.top(N),q=q_)))[0]); nb.append(v); print(f'   {n}g %{q_*100:.0f} N{N}: {v:+.2f}',end=' |')
    print(f'\n   komşu ≥0.7×ana: {sum(v>=.7*s0 for v in nb)} / {len(nb)}')
    for a,b in (('LONG',1),('SHORT',-1)): W=Wm.copy(); W[W*b<0]=0; mk=np.where(u,1/np.maximum(p.vol,.03),0); mk=mk/np.maximum(mk.sum(1,keepdims=True),1e-9)*.5*-b; z,_=sim(p,cutE(W+mk),cost=0); print(f'   {a} tarafı – evren: S {ex(z):+.2f}, yıl {z[(p.day>=np.datetime64("2023-01-01"))&(np.arange(p.D)<=END)].mean()*36500:+.1f}%')
    E=cutE(ls3(p,score(p),u)); H=cutE(ls3(p,fb.flow(10),u)); rE,rH=sim(p,E)[0],sim(p,H)[0]; rC,_=sim(p,.5*E+.5*H); k=(np.arange(p.D)<=END)&(p.day>=np.datetime64('2020-10-01'))
    X=np.c_[np.ones(k.sum()),rE[k],rH[k]]; b,*_=np.linalg.lstsq(X,r[k],rcond=None); e=r[k]-X@b; se=(e.var()*np.linalg.inv(X.T@X)[0,0]*k.sum())**.5/ k.sum()**.5; al=b[0]
    print(f'   korelasyon E {np.corrcoef(r[k],rE[k])[0,1]:+.2f} H {np.corrcoef(r[k],rH[k])[0,1]:+.2f} C2 {np.corrcoef(r[k],rC[k])[0,1]:+.2f} · C2 dışında kalan yıllık {al*36500:+.1f}% t {al/((e.var()*np.linalg.inv(X.T@X)[0,0])**.5):+.2f}')
    for lab,W in (('C2 (May 26\'ya kadar)',.5*E+.5*H),('(E+H+G)/3',(E+H+Wm)/3)): z,to=sim(p,W); line(p,lab,z,to); print(f'      brüt 0.5 maxDD {ddn(z[:END+1]):.1f}')
    print('H2–H4 (57 eski coin)'); mc=load(p,'CapMrktCurUSD'); mc=np.where(np.isfinite(mc),mc,M); ad=load(p,'AdrActCnt'); mv=load(p,'CapMVRVCur'); ub=p.ok&np.isfinite(lag(ad)); 
    a30=np.full_like(ad,np.nan); a90=a30.copy(); c0=lambda x,n:(np.cumsum(np.vstack([np.zeros(p.N),np.nan_to_num(x)]),0)[n:]-np.cumsum(np.vstack([np.zeros(p.N),np.nan_to_num(x)]),0)[:-n])/n
    a30[29:]=c0(ad,30); a90[89:]=c0(ad,90); a30[~np.isfinite(ad)]=np.nan; print('   verili coin sayısı',[int((ub[int((np.datetime64(f'{y_}-05-01')-p.day[0]).astype(int))]).sum()) for y_ in range(2020,2027)])
    ln('H2 değer',ls3(p,lag(np.log(a30/mc)),ub)); ln('H3 ağ büyümesi',ls3(p,lag(np.log(a30/a90)),ub)); ln('H4 MVRV düşük',ls3(p,-lag(np.log(mv)),p.ok&np.isfinite(lag(mv))))
    print(round(time.time()-t0),'sn')
