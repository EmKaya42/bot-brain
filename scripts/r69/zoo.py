# Research 69: each of the 158 formulas alone (same portfolio as the basket: top 60, 20% ends, 5 tranches, inverse volatility, costs, funding), vectorised. usage: zoo.py <part> <parts>
import os,sys,time; os.environ.setdefault('SCRATCH','/tmp/claude-0/s/472949100093/scratchpad'); os.environ['OMP_NUM_THREADS']='1'; W9=os.environ['SCRATCH']+'/r69/'; t0=time.time()
sys.path.insert(0,os.environ['SCRATCH']+'/r55'); os.chdir(os.environ['SCRATCH']+'/r55'); from flowlib import *
z=np.load(W9+'f158.npz'); I,J,X,names=z['I'],z['J'],z['X'],[str(x) for x in z['names']]; u=p.top(60); keep=np.flatnonzero(u.any(0)); pos=np.full(p.N,-1); pos[keep]=np.arange(len(keep)); inU=u[I,J]; I,J,X=I[inU],pos[J[inU]],X[inU]
K=len(keep); al=p.alive[:,keep]; r=p.r[:,keep]; fd=p.Fd[:,keep]; iz=1/np.maximum(p.vol[:,keep],.03); H=5   # .03 = the basket's volatility floor
def fast(sig):   # sig: value per (I,J) row, nan = none
    M=np.full((p.D,K),np.nan); M[I,J]=sig; n=np.isfinite(M).sum(1); k=np.where(n>=15,np.round(n*.2),0).astype(int); o=np.argsort(M,1,kind='stable'); rk=np.empty_like(o); np.put_along_axis(rk,o,np.arange(K)[None,:].repeat(p.D,0),1)   # nan last
    lo=rk<k[:,None]; hi=(rk>=(n-k)[:,None])&(rk<n[:,None]); a=np.where(hi,iz,0); b=np.where(lo,iz,0); sa=a.sum(1,keepdims=True); sb=b.sum(1,keepdims=True); W=np.where(sa>0,.5*a/np.maximum(sa,1e-12),0)-np.where(sb>0,.5*b/np.maximum(sb,1e-12),0)
    c=np.cumsum(np.vstack([np.zeros(K),W]),0); T=np.zeros_like(W); T[H-1:]=(c[H:]-c[:-H])/H; T[LAST+1:]=0; T=np.where(al,T,0)
    out=np.zeros(p.D); d=np.abs(np.diff(np.vstack([np.zeros(K),T]),axis=0)).sum(1); out[1:]=(T[:-1]*(r[1:]-fd[1:])).sum(1)-COST*d[:-1]; return out
if __name__=='__main__':
    a,b=int(sys.argv[1]),int(sys.argv[2]); R={}
    if a==0:
        s=score(p); R['E*']=fast(s[:,keep][I,J]); R['H*']=fast(flow(10)[:,keep][I,J])
    for k in range(a,158,b): x=X[:,k].astype(float); x[x<0]=np.nan; R[names[k]]=fast(x)
    np.savez(W9+f'zoo_{a}.npz',**R); print(a,len(R),round(time.time()-t0),'sn')
