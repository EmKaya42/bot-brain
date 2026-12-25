# Research 58: taker flow (who buys at market) as a cross-sectional signal; helpers shared by the test scripts
from lib55 import *
Z=dict(np.load(os.environ.get('TAKER','taker.npz'))); sy={s:i for i,s in enumerate(Z['sym'])}; OFF=(p.t0-int(Z['t0']))//86400000
TB=np.zeros((p.D,p.N)); QV=np.zeros((p.D,p.N))
for i,n in enumerate(nm):
    if n in sy: j=sy[n]; L=min(p.D,Z['tb'].shape[0]-OFF); TB[:L,i]=Z['tb'][OFF:OFF+L,j]; QV[:L,i]=Z['qv'][OFF:OFF+L,j]
LAST=int(np.flatnonzero(QV.sum(1)>0)[-1]); DD=np.arange(p.D); Q20=(p.day<np.datetime64('2023-01-01')); Q23=(p.day>=np.datetime64('2023-01-01'))&(DD<=LAST)
def win(x,n): c=cs(np.nan_to_num(x)); o=np.full((p.D,p.N),np.nan); o[n-1:]=c[n:]-c[:-n]; return o
_c={}
def flow(n):
    if n not in _c: F=win(2*TB-QV,n)/(win(QV,n)+1); F[age<n+1]=np.nan; F[LAST+1:]=np.nan; _c[n]=F
    return _c[n]
rank=lambda v:np.argsort(np.argsort(v,kind='stable'),kind='stable')/(len(v)-1)-.5
def resid(F,u,*facs):   # the part of the flow rank that the ranks of the given factors do not explain, inside that day's universe
    o=np.full_like(F,np.nan)
    for d in range(LAST+1):
        j=u[d]&np.isfinite(F[d])
        for f in facs: j=j&np.isfinite(f[d])
        j=np.flatnonzero(j)
        if len(j)<20: continue
        X=np.column_stack([np.ones(len(j))]+[rank(f[d,j]) for f in facs]); z=rank(F[d,j]); o[d,j]=z-X@np.linalg.lstsq(X,z,rcond=None)[0]
    return o
def comb(u,*sg):   # mean of the ranks inside the universe
    o=np.full((p.D,p.N),np.nan)
    for d in range(LAST+1):
        j=u[d].copy()
        for s in sg: j&=np.isfinite(s[d])
        j=np.flatnonzero(j)
        if len(j)>=15: o[d,j]=np.mean([rank(s[d,j]) for s in sg],0)
    return o
def S_(r,q): x=r[q]; nz=np.flatnonzero(x); x=x[nz[0]:] if len(nz) else x; return x.mean()/x.std()*365**.5 if x.std() else 0
def cut(W): W=W.copy(); W[LAST+1:]=0; return W
def ddn(r,g=.5): e=np.cumprod(1+g*r); m=np.maximum.accumulate(e); return ((m-e)/m).max()*100
def desc(r,st=90): x=.5*r; w=np.array([np.prod(1+x[i:i+55])-1 for i in range(st,LAST-55)]); return f'(brüt 0.5) maxDD {ddn(r):4.1f} kötü gün {r.min()*50:5.1f} kötü 55g {w.min()*100:5.1f} 55g kârda {np.mean(w>0)*100:3.0f}%'
