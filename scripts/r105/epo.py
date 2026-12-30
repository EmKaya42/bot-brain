# Research 105: the same basket (same coins, same ranking), but the weights also know which coins move together
# w = S^-1 R^-1 z   with z = w0 * sigma (what the present rule wants per unit of risk) and R = (1-th) * correlation + th * identity.
# th = 1 gives the present rule exactly.  Correlations: 4-hour returns of the last L bars, all known at the moment of the decision.
import os,sys; os.environ['SCRATCH']; SCR_=os.environ['SCRATCH']; sys.path[:0]=['/home/user/bot-brain/scripts/r58','/home/user/bot-brain/scripts/r54']
import numpy as np
def rets(C4):   # 4-hour log returns, nan where one of the two closes is missing
    with np.errstate(all='ignore'): l=np.log(C4.astype(np.float64)); r=np.full_like(l,np.nan); r[1:]=l[1:]-l[:-1]
    return r
def corr(X,clip=4):   # pairwise correlation of the columns; coins with too little common history: the mean correlation
    m=np.isfinite(X); Y=np.where(m,X,0.); s=np.sqrt((Y**2).sum(0)/np.maximum(m.sum(0),1)); s[s==0]=1; Y=np.clip(Y/s,-clip,clip); M=m.astype(float)
    a=Y.T@Y; b=(Y**2).T@M; n=M.T@M; R=a/np.sqrt(np.maximum(b*b.T,1e-12)); bad=n<60; off=~np.eye(len(R),dtype=bool)
    if bad.any(): g=R[off&~bad].mean() if (off&~bad).any() else .5; R[bad]=g
    np.fill_diagonal(R,1); return R
def solve(w0,sig,R,th,cone=True,only=True):   # the best risk-adjusted weights in the direction z, dollar neutral, no coin changes its side
    n=len(w0); z=w0*sig; Rt=(1-th)*R+th*np.eye(n); Sg=Rt*np.outer(sig,sig); mu=sig*z; sd=np.sign(w0); act=(sd!=0) if only else np.ones(n,bool); fix=np.zeros(n,bool)
    for it in range(60):
        j=np.flatnonzero(act&~fix); k=len(j); A=np.zeros((k+1,k+1)); A[:k,:k]=Sg[np.ix_(j,j)]; A[:k,k]=A[k,:k]=1; b=np.r_[mu[j],0]; x=np.linalg.solve(A,b); w=np.zeros(n); w[j]=x[:k]; nu=x[k]
        if not cone: break
        bad=(w*sd<-1e-12)&(sd!=0)
        if bad.any(): fix|=bad; continue
        g=mu-Sg@w-nu; back=fix&(g*sd>1e-9)        # a dropped coin that would help again comes back (one at a time)
        if not back.any(): break
        i=np.argmax(np.where(back,g*sd*np.where(sig>0,1/sig,0),-1)); fix[i]=False
    else: print('cozulmedi',it)
    return w
def epo(p,W0,L=300,th=.5,cone=True,only=True,uni=None,vf=.03,last=None,R4=None):
    R4=rets(p.C4) if R4 is None else R4; W=np.zeros_like(W0); drop=[]
    for d in range(p.D if last is None else last+1):
        a=W0[d]!=0
        if not only: a=a|uni[d]
        j=np.flatnonzero(a&np.isfinite(p.vol[d]))
        if len(j)<6 or not (W0[d]!=0).any(): continue
        sig=np.maximum(p.vol[d,j],vf); i=6*d+6; R=corr(R4[max(0,i-L):i,j]); w0=W0[d,j]; w=solve(w0,sig,R,th,cone,only)
        g=np.abs(w).sum(); W[d,j]=w*np.abs(W0[d]).sum()/g if g>0 else w0; drop.append(((w==0)&(w0!=0)).mean())
    return W,(np.mean(drop) if drop else 0)
