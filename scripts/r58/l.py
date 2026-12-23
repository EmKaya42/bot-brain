# Research 58c-B: the same flow rule with OKX's own taker volumes on OKX's own prices
from okxflow import *
import time; t0=time.time(); y=o.day.astype('datetime64[Y]').astype(int)+1970; YR=(2023,2024,2025,2026); D0=60
cs_=lambda x:np.cumsum(np.vstack([np.zeros(o.N),x]),0)
def win(x,n): c=cs_(np.nan_to_num(x)); q=np.full((o.D,o.N),np.nan); q[n-1:]=c[n:]-c[:-n]; return q
rank=lambda v:np.argsort(np.argsort(v,kind='stable'),kind='stable')/(len(v)-1)-.5
has=OV>0
def flow(n): c=win(has.astype(float),n); F=win(OB-OS,n)/(win(OV,n)+1); F[(c<n)|(o.age<n+1)]=np.nan; F[OL+1:]=np.nan; return F
def resid(F,u,*fs):
    q=np.full_like(F,np.nan)
    for d in range(OL+1):
        j=u[d]&np.isfinite(F[d])
        for f in fs: j=j&np.isfinite(f[d])
        j=np.flatnonzero(j)
        if len(j)<20: continue
        X=np.column_stack([np.ones(len(j))]+[rank(f[d,j]) for f in fs]); z=rank(F[d,j]); q[d,j]=z-X@np.linalg.lstsq(X,z,rcond=None)[0]
    return q
def comb(u,*sg):
    q=np.full((o.D,o.N),np.nan)
    for d in range(OL+1):
        j=u[d].copy()
        for s in sg: j&=np.isfinite(s[d])
        j=np.flatnonzero(j)
        if len(j)>=15: q[d,j]=np.mean([rank(s[d,j]) for s in sg],0)
    return q
def cut(W): W=W.copy(); W[OL+1:]=0; return W
def S(x): x=x[D0:OL+1]; return x.mean()/x.std()*365**.5 if x.std() else 0
def ddn(r,g=.5): e=np.cumprod(1+g*r); m=np.maximum.accumulate(e); return ((m-e)/m).max()*100
def desc(r): x=.5*r; w=np.array([np.prod(1+x[i:i+55])-1 for i in range(D0,OL-55)]); return f'maxDD {ddn(r):4.1f} kötü gün {r.min()*50:5.1f} kötü 55g {w.min()*100:5.1f} 55g kârda {np.mean(w>0)*100:3.0f}%'
def show(n,W,rE=None,pr=True):
    W=cut(W); r,to=sim(o,W); s=S(r); yr=[r[y==k].sum()*100 for k in YR]
    if pr: print(f'{n:22} S {s:+.2f} t {s*((OL-D0)/365)**.5:+.1f} yıl {r[D0:OL+1].mean()*36500:+6.1f}% oyn {r[D0:OL+1].std()*365**.5*100:3.0f}% devir {to:.2f} | '+' '.join(f'{v:+5.0f}' for v in yr)+(f' | E ile kor. {np.corrcoef(r[D0:OL],rE[D0:OL])[0,1]:+.2f}' if rE is not None else '')+f' | (brüt 0.5) {desc(r)}',flush=True)
    return r
if __name__=='__main__':
    u=o.top(60); sc=score(o); R={n:win(o.lr,n) for n in (3,5,10,20,40)}; rE=show('E (canlı sepet)',ls3(o,sc,u)); print('60 coinin akış verisi olan payı',{k:round(float(np.mean([(u[d]&np.isfinite(flow10[d])).sum()/max(u[d].sum(),1) for d in range(D0,OL) if y[d]==k])),2) for k in YR} if (flow10:=flow(10)) is not None else '')
    # agreement with Binance's futures flow for the same coins
    Z=dict(np.load('taker.npz')); sy={s:i for i,s in enumerate(Z['sym'])}; of=(o.t0-int(Z['t0']))//86400000; BB=np.zeros((o.D,o.N)); BV=np.zeros((o.D,o.N))
    for i,n in enumerate(onm):
        if MAP[n] and MAP[n] in sy: L=min(o.D,Z['tb'].shape[0]-of); BB[:L,i]=Z['tb'][of:of+L,sy[MAP[n]]]; BV[:L,i]=Z['qv'][of:of+L,sy[MAP[n]]]
    def bflow(n): c=win((BV>0).astype(float),n); F=win(2*BB-BV,n)/(win(BV,n)+1); F[c<n]=np.nan; F[OL+1:]=np.nan; return F
    def rc(A,B):
        q=[]
        for d in range(D0,OL,3):
            j=np.flatnonzero(u[d]&np.isfinite(A[d])&np.isfinite(B[d]))
            if len(j)>=20: q.append(np.corrcoef(rank(A[d,j]),rank(B[d,j]))[0,1])
        return round(float(np.mean(q)),2)
    print('OKX – Binance vadeli akış sıra korelasyonu',{n:rc(flow(n),bflow(n)) for n in (1,5,10,20)})
    for n in (3,5,10,20,40): F=flow(n); show(f'OKX ham{n}',ls3(o,F,u),rE); show(f'OKX kalan{n}',ls3(o,resid(F,u,R[n]),u),rE)
    print('aynı OKX coinleri ve fiyatları, BINANCE akışı'); 
    for n in (5,10,20): F=bflow(n); show(f'BN ham{n}',ls3(o,F,u),rE); show(f'BN kalan{n}',ls3(o,resid(F,u,R[n]),u),rE)
    print('iki borsanın akışı birlikte (toplam alış / toplam hacim)')
    for n in (5,10,20): F=win(OB-OS+2*BB-BV,n)/(win(OV+BV,n)+1); F[~np.isfinite(flow(n))]=np.nan; show(f'OKX+BN ham{n}',ls3(o,F,u),rE)
    print(round(time.time()-t0),'sn')
