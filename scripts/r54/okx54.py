# the basket rule on OKX's own daily candles (okxd.mjs) next to the Binance panel; ls3 / score = the rule of lib/basket.js
import sys,json,glob,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from xs54 import *
class Q:   # OKX daily panel with the same fields
    top=P.top; roll=P.roll
    def __init__(s):
        fs=sorted(glob.glob(SC+'/bt/okxd/*.json')); s.names=np.array([os.path.basename(f)[:-5] for f in fs]); t0=1673654400000; D=(1797984000000-t0)//86400000; N=len(fs); s.D,s.N,s.t0=int(D),N,t0
        C=np.full((D,N),np.nan); V=np.zeros((D,N))
        for j,f in enumerate(fs):
            for r in json.load(open(f)):
                i=(r[0]-t0)//86400000
                if 0<=i<D: C[i,j]=r[4]; V[i,j]=r[5]
        s.alive=np.isfinite(C); s.any=s.alive; s.Cd=C; s.Vd=V; s.Fd=np.zeros((D,N)); s.r=np.zeros((D,N)); s.r[1:]=np.where(np.isfinite(C[1:])&np.isfinite(C[:-1]),C[1:]/C[:-1]-1,0); s.lr=np.log1p(s.r)
        s.day=np.array([np.datetime64(t0,'ms')+np.timedelta64(int(d),'D') for d in range(D)]).astype('datetime64[D]')
        cs=np.cumsum(np.vstack([np.zeros(N),V]),0); s.v30=np.full((D,N),np.nan); s.v30[29:]=(cs[30:]-cs[:-30])/30; ca=np.cumsum(np.vstack([np.zeros(N),s.any]),0); c30=np.zeros((D,N)); c30[29:]=ca[30:]-ca[:-30]; s.ok=(c30>=30)&s.alive; s.age=ca[1:]
        a=np.cumsum(np.vstack([np.zeros(N),s.lr]),0); b=np.cumsum(np.vstack([np.zeros(N),s.lr**2]),0); m=(a[30:]-a[:-30])/30; s.vol=np.full((D,N),np.nan); s.vol[29:]=np.sqrt(np.maximum((b[30:]-b[:-30])/30-m*m,1e-10)); s.uni={}
def ls3(p,sig,uni,q=.2,H=5,vf=.03):
    W=np.zeros((p.D,p.N)); X=np.where(uni&np.isfinite(sig),sig,np.nan)
    for d in range(p.D):
        a=np.flatnonzero(np.isfinite(X[d])); k=int(round(len(a)*q))
        if len(a)<15 or k<2: continue
        x=X[d,a]; s=np.sort(x); z=1/np.maximum(p.vol[d,a],vf)   # equal scores at the cut share the places that are left (Research 74; until then the order of the names decided)
        for g,cut,i in ((.5,s[-k],x>s[-k]),(-.5,s[k-1],x<s[k-1])): m=i+(x==cut)*(k-i.sum())/(x==cut).sum(); W[d,a]+=g*m*z/(m*z).sum()
    c=np.cumsum(np.vstack([np.zeros(p.N),W]),0); T=np.zeros_like(W); T[H-1:]=(c[H:]-c[:-H])/H; return T
score=lambda p:(rngs(p,20)+rngs(p,40)+rngs(p,60))/3
if __name__=='__main__':
    o=Q(); o.ok[:,[i for i,n in enumerate(o.names) if n in ('XAUT','PAXG','USDC','NATGAS','COPPER')]]=False
    So=score(o); print('OKX',o.D,'gün',o.day[0],o.day[-1],'uygun coin son gün',int(o.ok[-1].sum())); ro={}
    for N in (30,50,80): ro[N],to=sim(o,ls3(o,So,o.top(N))); a=stats(o,ro[N],'2023-03-01','2027-01-01'); y=o.day.astype('datetime64[Y]').astype(int)+1970; print(f'OKX E N{N} (fonlamasız): S {a[0]:.2f} yıl {a[1]:+.1f}% oyn {a[2]:.0f}% dd10 {a[3]:.1f} devir {to:.2f} |',' '.join(f'{k}: {ro[N][y==k].sum()*100:+.0f}' for k in (2023,2024,2025,2026)),'| Eki %+.1f Kas %+.1f Ara %+.1f'%tuple(mret(o,ro[N],a,b) for a,b in (('2026-10-01','2026-11-01'),('2026-11-01','2026-12-01'),('2026-12-01','2026-12-23'))))
    p=drop_tradfi(P('panel_dec.npz')); p.ok[:,[i for i,n in enumerate(p.names) if n in ('NATGAS','COPPER')]]=False; p.Fd=p.Fd*0; Sb=score(p)
    for N in (50,):
        rb,_=sim(p,ls3(p,Sb,p.top(N))); a=stats(p,rb,'2023-03-01','2027-01-01'); print(f'Binance E N{N} (fonlamasız): S {a[0]:.2f} yıl {a[1]:+.1f}%'); m={d:i for i,d in enumerate(p.day)}; i=np.array([m[d] for d in o.day if d in m]); x=ro[N][:len(i)]; y=rb[i]; k=(o.day[:len(i)]>=np.datetime64('2023-05-01')); print('günlük korelasyon OKX ↔ Binance',round(np.corrcoef(x[k],y[k])[0,1],2),'son 1 yıl',round(np.corrcoef(x[-365:],y[-365:])[0,1],2))
    W=ls3(o,So,o.top(50)); d=o.D-1; j=np.flatnonzero(W[d]); q=j[np.argsort(-W[d,j])]; print(o.day[d],'sepet:',' '.join(f'{o.names[k]}{W[d,k]*100:+.1f}' for k in q)); print('ilk 50 hacim eşiği M$',round(np.sort(np.where(o.ok[d],o.v30[d],0))[-50]/1e6,1))
