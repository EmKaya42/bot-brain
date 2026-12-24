# Research 77: pairs. Every F/3 days the 20 pairs that moved together best over the last F days (distance or cointegration) among the 60 most traded coins; the gap
# between them is sold when it is G deviations wide. 4-hour closes, costs and funding included (Binance; the OKX panel has daily candles only, so a second exchange is asked only if this passes). usage: SCRATCH=<scratchpad> python3 t77.py
import os,sys,time; os.environ.setdefault('SCRATCH','/tmp/claude-0/s/472949100093/scratchpad'); sys.path.insert(0,os.environ['SCRATCH']+'/r65'); os.chdir(os.environ['SCRATCH']+'/r65'); t0=time.time()
from t66 import *
def pairs(P,F,how,G,start,cost=.0008,top=20,maxper=4,zstop=4.):
    """4-hour net returns of the pair book on panel P from day index start on"""
    n=P.D*6; C=P.C4[:n].astype('f8'); F4=np.nan_to_num(P.F4[:n]); U=P.top(60); out=np.zeros(n); gross=np.zeros(n); prev=np.zeros(P.N); step=max(F//3,1); nt=0
    for d in range(start,P.D-1,step):
        i1=6*(d+1); i0=i1-6*F                                   # closes i0 … i1-1 are known at the end of day d
        if i0<0: continue
        j=np.flatnonzero(U[d]&(P.age[d]>=max(120,F+5))); X=C[i0:i1][:,j]; ok=np.isfinite(X).all(0)&(X>0).all(0); j=j[ok]; X=np.log(X[:,ok]); m=len(j)
        if m<10: continue
        Y=X-X.mean(0); S=Y.T@Y; v=np.diag(S)
        if how=='a':
            Z=X-X[0]; d2=((Z**2).sum(0)[:,None]+(Z**2).sum(0)[None,:]-2*Z.T@Z); B=np.ones((m,m)); sc=d2
        else:
            B=S/v[None,:]                                        # slope of a (row) on b (column)
            sc=np.full((m,m),np.inf)
            for b in range(m):
                e=Y-Y[:,[b]]*B[:,b][None,:]; e1=e[:-1]; de=e[1:]-e1; q=(e1**2).sum(0)+1e-18; ph=(de*e1).sum(0)/q; rs=de-ph*e1; se=np.sqrt((rs**2).sum(0)/(len(de)-1)/q)+1e-18; hl=np.where(ph<0,-np.log(2)/np.log(np.clip(1+ph,1e-6,1-1e-9)),np.inf)/6
                good=(B[:,b]>=.5)&(B[:,b]<=2)&(hl>=F/30)&(hl<=F/4); good[b]=False; sc[:,b]=np.where(good,ph/se,np.inf)
        iu=np.array([(a,b) for a in range(m) for b in range(m) if (a<b if how=='a' else a!=b)]); o_=np.argsort(sc[iu[:,0],iu[:,1]],kind='stable'); use=np.zeros(m,int); chosen=[]; seen=set()
        for k in o_:
            a,b=iu[k]
            if not np.isfinite(sc[a,b]) or len(chosen)>=top: break
            if use[a]>=maxper or use[b]>=maxper or (b,a) in seen: continue
            chosen.append((a,b)); seen.add((a,b)); use[a]+=1; use[b]+=1
        if not chosen: continue
        a=np.array([c[0] for c in chosen]); b=np.array([c[1] for c in chosen]); be=B[a,b]; E=X[:,a]-be*X[:,b]; mu=E.mean(0); sd=E.std(0)+1e-12; pos=np.zeros(len(a)); dead=np.zeros(len(a),bool); e1=min(n-1,i1+6*step); LX=C[:,j]
        for t in range(i1-1,e1-1):                               # decide at close t, earn from t to t+1; the last bar closes everything
            x=LX[t]; z=(np.log(x[a])-be*np.log(x[b])-mu)/sd; z=np.where(np.isfinite(z),z,0)
            stop=np.abs(z)>=zstop; dead|=stop&(pos!=0); cl=(pos!=0)&((np.sign(z)==pos)|stop); pos[cl]=0       # pos -1: the gap is sold (z high)
            op=(pos==0)&~dead&(np.abs(z)>=G)&(np.abs(z)<zstop); nt+=int(op.sum()); pos[op]=-np.sign(z[op])
            w=np.zeros(P.N); g=pos/top/(1+be); np.add.at(w,j[a],g); np.add.at(w,j[b],-g*be); r=np.nan_to_num(C[t+1]/C[t]-1); c=cost*np.abs(w-prev).sum(); out[t+1]+=(w*r).sum()-(w*F4[t+1]).sum()-c; gross[t+1]=np.abs(w).sum(); prev=w
        # what is still open at the end of the window is carried into the next selection as "prev" and closed or changed there at cost
    return out,gross,nt
def sh4(r,P,a,b): q=(P.day>=np.datetime64(a))&(P.day<np.datetime64(b)); x=r[:P.D*6].reshape(P.D,6)[q]; d=np.prod(1+x,1)-1; s=d.std(); return (d.mean()/s*365**.5 if s else 0,d.mean()*36500,s*365**.5*100,d.mean()/s*len(d)**.5 if s else 0)
if __name__=='__main__':
    s0=int((np.datetime64('2020-06-01')-p.day[0]).astype(int)); R={}
    for F in (30,90):
        for how in 'ab':
            for G in (1.5,2.,2.5):
                r,g,nt=pairs(p,F,how,G,s0); R[(F,how,G)]=r; a=sh4(r,p,'2020-06-01','2023-01-01'); b=sh4(r,p,'2023-01-01','2027-01-01'); r0,_,_=pairs(p,F,how,G,s0,cost=0); c=sh4(r0,p,'2023-01-01','2027-01-01')
                print(f'F {F} {how} z {G}: tasarım S {a[0]:+.2f} yıl {a[1]:+6.1f}% | SINAV S {b[0]:+.2f} t {b[3]:+.1f} yıl {b[1]:+6.1f}% oyn {b[2]:.0f}% | masrafsız sınav S {c[0]:+.2f} yıl {c[1]:+6.1f}% | brüt ort {g[g>0].mean():.2f} · {nt} işlem ({time.time()-t0:.0f} sn)',flush=True)
    np.savez(os.environ['SCRATCH']+'/r77_ciftler.npz',**{f'{k[0]}{k[1]}{k[2]}':v for k,v in R.items()})
