# Research 68b: how likely is the account to be above 1,000 $ after 30 / 60 / 90 days? Block bootstrap of the daily results of today's rules (0.7 x SHORT signals + 0.5 x basket C2) over the past periods
import os,sys,time; os.environ.setdefault('SCRATCH','/tmp/claude-0/s/472949100093/scratchpad'); sys.path.insert(0,os.environ['SCRATCH']+'/r65'); os.chdir(os.environ['SCRATCH']+'/r65'); t0=time.time()
from t66 import *; import l
EQ0=float(sys.argv[1]) if len(sys.argv)>1 else 962.44
z=np.load(os.environ['SCRATCH']+'/r69/c2.npz'); C2=(z['E']+z['H'])/2; A0=int((np.datetime64('2024-02-25')-o.day[0]).astype(int)); uo=o.top(60); Co=(ls3(o,score(o),uo)+ls3(o,l.flow(10),uo))/2; PA=sh+A0
W=fb.cut(C2); W[PA:]=0; Wo=l.cut(Co); L=min(o.D,p.D-sh)
for i,n in enumerate(onm):
    if MAP[n]: W[PA:sh+L,IDX[MAP[n]]]+=Wo[A0:L,i]
b=r4of(p,W); days={}
for s,off,t,x in curves():
    i=(t-p.t0)//H4-1; ok=(i>=0)&(i<p.D*6)
    if ok.mean()<.95: continue
    y=.7*x[ok]+.5*b[i[ok]]; d=(t[ok]-1)//86400000; r=np.array([np.prod(1+y[d==k])-1 for k in np.unique(d)]); days.setdefault(s,[]).append(r)
per=[r for v in days.values() for r in v]; tot=np.concatenate(per); print(len(days),'dönem,',len(per),'parça,',len(tot),'gün · günlük ort %+.3f%% sapma %.2f%% · Sharpe %.2f'%(tot.mean()*100,tot.std()*100,tot.mean()/tot.std()*365**.5),round(time.time()-t0),'sn')
np.savez(os.environ['SCRATCH']+'/r68/days.npz',tot=tot,len=np.array([len(r) for r in per])); rng=np.random.default_rng(68); B=10; N=20000; H=90; per=[r for r in per if len(r)>=B+5]; wt=np.array([len(r)-B+1 for r in per],float); wt/=wt.sum()
def paths(shift):
    k=rng.choice(len(per),size=(N,H//B),p=wt); u=rng.random((N,H//B)); X=np.zeros((N,H))
    for a in range(len(per)):
        i,j=np.nonzero(k==a); st=(u[i,j]*(len(per[a])-B+1)).astype(int)
        for q in range(B): X[i,j*B+q]=per[a][st+q]
    return EQ0*np.cumprod(1+X-shift,1)
for nm_,sf in (('geçmişteki gibi',0),('kazanç yarıya inerse',tot.mean()/2),('hiç üstünlük kalmazsa',tot.mean())):
    P_=paths(sf); print(f'{nm_:24}',' · '.join(f'{h} gün: 1.000 $ üstü %{(P_[:,h-1]>=1000).mean()*100:.0f} (yolda bir kez %{(P_[:,:h].max(1)>=1000).mean()*100:.0f}), orta {np.median(P_[:,h-1]):.0f} $, kötü %5 {np.quantile(P_[:,h-1],.05):.0f} $, iyi %5 {np.quantile(P_[:,h-1],.95):.0f} $' for h in (30,60,90)))
