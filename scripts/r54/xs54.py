# Research 54: slow, market-neutral portfolios on the continuous 2020-2026 history (bt/long/panel.npz)
import numpy as np, sys, os, glob
SC=os.environ.get('SCRATCH','/tmp/claude-0/s/472949100093/scratchpad')   # work folder of the research data (ARASTIRMA.md)
B=SC+'/bt/long'; H4=14400000; DAY=6
def build():
    fs=sorted(f for f in glob.glob(B+'/*.npz') if not f.endswith('panel.npz')); t0=1577836800000; t1=1796083200000   # 2020-01-01 .. 2026-12-01
    n=(t1-t0)//H4; names=[os.path.basename(f)[:-4] for f in fs]; N=len(fs)
    C=np.full((n,N),np.nan,np.float32); Hi=C.copy(); Lo=C.copy(); V=np.zeros((n,N),np.float32); F=np.zeros((n,N),np.float32); O=C.copy()
    for j,f in enumerate(fs):
        z=np.load(f); k=z['k']; i=((k[:,0]-t0)//H4).astype(int); ok=(i>=0)&(i<n); i=i[ok]; k=k[ok]
        O[i,j]=k[:,1]; Hi[i,j]=k[:,2]; Lo[i,j]=k[:,3]; C[i,j]=k[:,4]; V[i,j]=k[:,5]
        q=z['f']
        if len(q):   # a rate stamped at time t is paid at t: it belongs to the bar that ends at t (index of the bar start = t-4h)
            fi=((q[:,0]-t0)//H4).astype(int)-1; ok=(fi>=0)&(fi<n); np.add.at(F[:,j],fi[ok],q[ok,1].astype(np.float32))
    np.savez(B+'/panel.npz',names=np.array(names),O=O,H=Hi,L=Lo,C=C,V=V,F=F,t0=t0); print('panel',C.shape,'son mum',np.isfinite(C).sum(0).max())
if __name__=='__main__' and sys.argv[1:]==['build']: build()

COST=0.0008
class P:   # daily panel
    def __init__(s,f='panel.npz',off=0):   # off: the day starts off x 4 hours after 00:00 UTC
        z={k:v for k,v in np.load(B+'/'+f).items()}; z['t0']=int(z['t0'])+off*H4
        for k in ('O','H','L','C','V','F'): z[k]=z[k][off:]
        s.names=z['names']; C=z['C']; n,N=C.shape; D=n//6; s.D,s.N=D,N; s.t0=int(z['t0'])
        s.C4,s.H4,s.L4,s.V4,s.F4=C,z['H'],z['L'],z['V'],z['F']
        # last known close at the end of each day (forward-filled while the coin lives), alive = has a bar in the last 4h of the day
        cl=C[:D*6].reshape(D,6,N); s.alive=np.isfinite(cl[:,5,:]); s.any=np.isfinite(cl).any(1)
        ff=C.copy(); idx=np.where(np.isfinite(ff),np.arange(n)[:,None],0); np.maximum.accumulate(idx,axis=0,out=idx); ff=ff[idx,np.arange(N)[None,:]]
        s.Cd=ff[5::6].astype(np.float64); s.Hd=np.nanmax(np.where(np.isfinite(s.H4),s.H4,-np.inf)[:D*6].reshape(D,6,N),1); s.Ld=np.nanmin(np.where(np.isfinite(s.L4),s.L4,np.inf)[:D*6].reshape(D,6,N),1)
        s.Hd[~np.isfinite(s.Hd)]=np.nan; s.Ld[~np.isfinite(s.Ld)]=np.nan
        s.Vd=s.V4[:D*6].reshape(D,6,N).sum(1).astype(np.float64); s.Fd=s.F4[:D*6].reshape(D,6,N).sum(1).astype(np.float64)
        s.r=np.zeros((D,N)); s.r[1:]=np.where(np.isfinite(s.Cd[1:])&np.isfinite(s.Cd[:-1]),s.Cd[1:]/s.Cd[:-1]-1,0)   # after the last bar the forward-filled close gives 0
        s.lr=np.log1p(np.clip(s.r,-.99,None)); s.day=np.array([np.datetime64(s.t0,'ms')+np.timedelta64(d,'D') for d in range(D)]).astype('datetime64[D]')
        cs=np.cumsum(np.vstack([np.zeros(N),s.Vd]),0); s.v30=np.full((D,N),np.nan); s.v30[29:]=(cs[30:]-cs[:-30])/30
        ca=np.cumsum(np.vstack([np.zeros(N),s.any]),0); s.age=ca[1:]; c30=np.zeros((D,N)); c30[29:]=ca[30:]-ca[:-30]; s.ok=(c30>=30)&s.alive
        s.vol=np.full((D,N),np.nan); a=np.cumsum(np.vstack([np.zeros(N),s.lr]),0); b=np.cumsum(np.vstack([np.zeros(N),s.lr**2]),0)
        m=(a[30:]-a[:-30])/30; s.vol[29:]=np.sqrt(np.maximum((b[30:]-b[:-30])/30-m*m,1e-10))
        s.uni={}
    def top(s,N):
        if N not in s.uni:
            v=np.where(s.ok,s.v30,-1); o=np.argsort(-v,1); rk=np.empty_like(o); np.put_along_axis(rk,o,np.arange(s.N)[None,:].repeat(s.D,0),1); s.uni[N]=(rk<N)&s.ok
        return s.uni[N]
    def roll(s,x,n,f):   # rolling max / min / mean over n days, including the day itself
        out=np.full(x.shape,np.nan)
        from numpy.lib.stride_tricks import sliding_window_view as sw
        for a in range(0,s.N,64): out[n-1:,a:a+64]=f(sw(x[:,a:a+64],n,axis=0),axis=-1)
        return out
def ls(p,sig,uni,q=.2,H=5,iv=True):   # long the top q of the signal, short the bottom q, held in H daily tranches; gross 1
    W=np.zeros((p.D,p.N)); S=np.where(uni&np.isfinite(sig),sig,np.nan)
    for d in range(p.D):
        j=np.flatnonzero(np.isfinite(S[d])); k=int(round(len(j)*q))
        if len(j)<15 or k<2: continue
        o=j[np.argsort(S[d,j],kind='stable')]; lo,hi=o[:k],o[-k:]; z=1/np.maximum(p.vol[d],.01) if iv else np.ones(p.N)
        W[d,hi]=.5*z[hi]/z[hi].sum(); W[d,lo]=-.5*z[lo]/z[lo].sum()
    c=np.cumsum(np.vstack([np.zeros(p.N),W]),0); T=np.zeros_like(W); T[H-1:]=(c[H:]-c[:-H])/H
    return T
def sim(p,W,cost=COST):   # W[d] = target at the end of day d, held through day d+1
    W=np.where(p.alive,W,0); r=np.zeros(p.D); prev=np.zeros(p.N); to=0; pr=0; fr=0
    for d in range(p.D-1):
        w=W[d]; tr=np.abs(w-prev).sum(); g=(w*p.r[d+1]).sum(); fu=(w*p.Fd[d+1]).sum(); x=g-fu-cost*tr; r[d+1]=x; to+=tr; pr+=g; fr-=fu
        prev=w*(1+p.r[d+1])/(1+x)
    return r,to/p.D
YRS=range(2020,2027)
def stats(p,r,a,b):
    q=(p.day>=np.datetime64(a))&(p.day<np.datetime64(b)); x=r[q]; nz=np.flatnonzero(x); x=x[nz[0]:] if len(nz) else x; s=x.std()*365**.5; sh=x.mean()*365/s if s else 0
    e=np.cumsum(x)/ (s if s else 1)*.1; dd=(np.maximum.accumulate(np.r_[0,e])-np.r_[0,e]).max()*100   # drawdown at 10% yearly volatility
    return sh,x.mean()*365*100,s*100,dd,sh*(len(x)/365)**.5
def line(p,n,r,to):
    a=stats(p,r,'2020-01-01','2023-01-01'); b=stats(p,r,'2023-01-01','2027-01-01'); c=stats(p,r,'2020-01-01','2027-01-01')
    y=[r[(p.day.astype('datetime64[Y]').astype(int)+1970)==k].sum()*100 for k in YRS]
    print(f'{n:14} tasarım S {a[0]:+5.2f} | SINAV S {b[0]:+5.2f} yıl {b[1]:+6.1f}% oyn {b[2]:4.0f}% dd10 {b[3]:4.1f} | hepsi S {c[0]:+5.2f} t {c[4]:+4.1f} dd10 {c[3]:4.1f} | devir {to:4.2f} | '+' '.join(f'{v:+5.0f}' for v in y),flush=True)

def drop_tradfi(p):   # tokenised stocks, ETFs, metals: OKX's own category, or hardly moving at weekends (2025-06 →); reused tickers only from 2025-12
    import json
    T={x['instId'].split('-')[0] for x in json.load(open(SC+'/okxinst/i.json'))['data'] if x.get('instCategory') not in ('1','',None)}-{'BB','ON','QNT'}
    wk=(p.day.astype(int)+3)%7; we=wk>=5; q=p.day>=np.datetime64('2025-06-01'); X=set(T)|{'PAXG','XAUT'}
    for j,n in enumerate(p.names):
        a=p.lr[q&we,j]; b=p.lr[q&~we,j]; a=a[a!=0]; b=b[b!=0]
        if len(a)>=6 and len(b)>=12 and np.abs(a).mean()/np.abs(b).mean()<.45: X.add(str(n))
    j=[i for i,n in enumerate(p.names) if str(n) in X]; young=[i for i in j if p.day[np.flatnonzero(p.any[:,i])[0]]>=np.datetime64('2025-03-01')]
    p.ok[:,young]=False; late=p.day>=np.datetime64('2025-12-01'); p.ok[np.ix_(late,j)]=False; p.uni={}; p.trad=X
    return p
def rngs(p,n): hi,lo=p.roll(p.Cd,n,np.max),p.roll(p.Cd,n,np.min); w=hi-lo; return np.where(w>0,(p.Cd-lo)/np.where(w>0,w,1),np.where(np.isfinite(w),.5,np.nan))
def mret(p,r,a,b): q=(p.day>=np.datetime64(a))&(p.day<np.datetime64(b)); return ((1+r[q]).prod()-1)*100
