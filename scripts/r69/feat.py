# Research 69: Qlib's Alpha158 feature list, written from its definitions, on our daily Binance panel (2020-01 .. 2026-12). Output: f158.npz (ranks per day, int16) for the coins of the top 100
# KBAR 9: KMID KLEN KMID2 KUP KUP2 KLOW KLOW2 KSFT KSFT2 · PRICE 4: OPEN0 HIGH0 LOW0 VWAP0 (over close) · ROLLING 29 x 5 windows
import os, sys, time; os.environ.setdefault('SCRATCH','/tmp/claude-0/s/472949100093/scratchpad'); os.environ.setdefault('OMP_NUM_THREADS','1')
import numpy as np; t0=time.time()
from numpy.lib.stride_tricks import sliding_window_view as sw
sys.path.insert(0,os.environ['SCRATCH']+'/r55'); from lib55 import *
D,N=p.D,p.N; live=p.any
C=np.where(live,p.Cd,np.nan); H=np.where(live,p.Hd,np.nan); L=np.where(live,p.Ld,np.nan)
z=np.load(B+'/panel_dec.npz'); O4=z['O'][:D*6].reshape(D,6,N).astype(float); C4=z['C'][:D*6].reshape(D,6,N).astype(float); V4=z['V'][:D*6].reshape(D,6,N).astype(float); H4_=z['H'][:D*6].reshape(D,6,N).astype(float); L4_=z['L'][:D*6].reshape(D,6,N).astype(float)
fi=np.argmax(np.isfinite(O4),1); O=np.take_along_axis(O4,fi[:,None,:],1)[:,0,:]; O=np.where(live,O,np.nan)
V=np.where(live,p.Vd,np.nan)                                                      # dollar volume of the day
tp=(H4_+L4_+C4)/3; q=np.where(np.isfinite(tp),V4/np.maximum(tp,1e-12),0); BV=q.sum(1); VW=np.where(BV>0,np.where(np.isfinite(tp),V4,0).sum(1)/np.maximum(BV,1e-12),np.nan); VW=np.where(live,VW,np.nan)   # average traded price from the 4h bars
BV=np.where(live&(BV>0),BV,np.nan)                                                # coin volume, as in Qlib ($volume)
e=1e-12; F={}
rg=H-L+e
F['KMID']=(C-O)/O; F['KLEN']=(H-L)/O; F['KMID2']=(C-O)/rg; F['KUP']=(H-np.maximum(O,C))/O; F['KUP2']=(H-np.maximum(O,C))/rg; F['KLOW']=(np.minimum(O,C)-L)/O; F['KLOW2']=(np.minimum(O,C)-L)/rg; F['KSFT']=(2*C-H-L)/O; F['KSFT2']=(2*C-H-L)/rg
for k,x in (('OPEN0',O),('HIGH0',H),('LOW0',L),('VWAP0',VW)): F[k]=x/C
ref=lambda X,n:np.vstack([np.full((n,N),np.nan),X[:-n]])
lv=np.log(BV+1); dc=C/ref(C,1); dv=np.log(BV/ref(BV,1)+1); dC=C-ref(C,1); dV=BV-ref(BV,1); awr=np.abs(dc-1)*BV
def R(X,n,f):   # rolling over n days; a coin needs all n days
    o=np.full((D,N),np.nan)
    for a in range(0,N,96): o[n-1:,a:a+96]=f(sw(X[:,a:a+96],n,axis=0))
    return o
def corr(X,Y,n):
    o=np.full((D,N),np.nan)
    for a in range(0,N,96):
        x=sw(X[:,a:a+96],n,axis=0); y=sw(Y[:,a:a+96],n,axis=0); mx=x.mean(-1); my=y.mean(-1); c=(x*y).mean(-1)-mx*my; s=x.std(-1)*y.std(-1); o[n-1:,a:a+96]=np.where(s>1e-12,c/np.maximum(s,1e-12),np.nan)
    return o
for n in (5,10,20,30,60):
    t=np.arange(n)-(n-1)/2; st=(t*t).sum()
    F[f'ROC{n}']=ref(C,n)/C; ma=R(C,n,lambda w:w.mean(-1)); F[f'MA{n}']=ma/C; sd=R(C,n,lambda w:w.std(-1,ddof=1)); F[f'STD{n}']=sd/C
    be=R(C,n,lambda w:(w@t)/st); F[f'BETA{n}']=be/C; F[f'RSQR{n}']=np.clip(be**2*st/np.maximum(sd**2*(n-1),1e-30),0,1); F[f'RESI{n}']=(C-(ma+be*(n-1)/2))/C
    hh=R(H,n,lambda w:w.max(-1)); ll=R(L,n,lambda w:w.min(-1)); F[f'MAX{n}']=hh/C; F[f'MIN{n}']=ll/C
    F[f'QTLU{n}']=R(C,n,lambda w:np.quantile(w,.8,axis=-1))/C; F[f'QTLD{n}']=R(C,n,lambda w:np.quantile(w,.2,axis=-1))/C
    F[f'RANK{n}']=R(C,n,lambda w:((w<w[...,-1:]).sum(-1)+.5*((w==w[...,-1:]).sum(-1)+1))/n+0*w.sum(-1)); F[f'RSV{n}']=(C-ll)/(hh-ll+e)
    ih=R(H,n,lambda w:np.argmax(w,-1)+1+0*w.sum(-1))/n; il=R(L,n,lambda w:np.argmin(w,-1)+1+0*w.sum(-1))/n; F[f'IMAX{n}']=ih; F[f'IMIN{n}']=il; F[f'IMXD{n}']=ih-il
    F[f'CORR{n}']=corr(C,lv,n); F[f'CORD{n}']=corr(dc,dv,n)
    up=np.where(np.isfinite(dC),(dC>0)*1.,np.nan); dn=np.where(np.isfinite(dC),(dC<0)*1.,np.nan); cp=R(up,n,lambda w:w.mean(-1)); cn=R(dn,n,lambda w:w.mean(-1)); F[f'CNTP{n}']=cp; F[f'CNTN{n}']=cn; F[f'CNTD{n}']=cp-cn
    a=R(np.abs(dC),n,lambda w:w.sum(-1))+e; sp=R(np.maximum(dC,0),n,lambda w:w.sum(-1))/a; F[f'SUMP{n}']=sp; F[f'SUMN{n}']=1-sp; F[f'SUMD{n}']=2*sp-1
    F[f'VMA{n}']=R(BV,n,lambda w:w.mean(-1))/(BV+e); F[f'VSTD{n}']=R(BV,n,lambda w:w.std(-1,ddof=1))/(BV+e); F[f'WVMA{n}']=R(awr,n,lambda w:w.std(-1,ddof=1))/(R(awr,n,lambda w:w.mean(-1))+e)
    b=R(np.abs(dV),n,lambda w:w.sum(-1))+e; vp=R(np.maximum(dV,0),n,lambda w:w.sum(-1))/b; F[f'VSUMP{n}']=vp; F[f'VSUMN{n}']=1-vp; F[f'VSUMD{n}']=2*vp-1
    print(n,'gün tamam',round(time.time()-t0),'sn',flush=True)
names=list(F); print(len(names),'özellik'); assert len(names)==158
u=p.top(100); I,J=np.nonzero(u); X=np.full((len(I),158),-1,np.int16)
for k,nn in enumerate(names):
    M=np.where(u&np.isfinite(F[nn]),F[nn],np.nan)
    for d in np.unique(I):
        j=np.flatnonzero(np.isfinite(M[d]))
        if len(j)<15: continue
        v=M[d,j]; _,inv,cnt=np.unique(v,return_inverse=True,return_counts=True); r=(np.cumsum(cnt)-(cnt-1)/2-.5)/len(j); M[d,j]=r[inv]   # ties share their mean rank
        M[d,j]=np.round(M[d,j]*10000)
    x=M[I,J]; X[:,k]=np.where(np.isfinite(x),x,-1)
np.savez(os.environ['SCRATCH']+'/r69/f158.npz',I=I.astype(np.int32),J=J.astype(np.int32),X=X,names=np.array(names)); print('satır',X.shape,'boş oran %.3f'%(X<0).mean(),round(time.time()-t0),'sn')
