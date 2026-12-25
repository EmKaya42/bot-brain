# Research 55: newly listed coins SHORT against BTC+ETH or old large coins; attention shocks; BTC against altcoins
import sys,os; sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','r54'))
SCR=os.environ.get('SCRATCH','/tmp/claude-0/s/472949100093/scratchpad'); os.makedirs(SCR+'/r55',exist_ok=True); os.chdir(SCR+'/r55')   # the data paths below are relative to this folder
from combo54 import *
from okx54 import ls3, score
# OFF4: the day starts that many times 4 hours after 00:00 UTC (Research 90)
p=drop_tradfi(P('panel_dec.npz',off=int(os.environ.get('OFF4',0)))); nm=[str(x) for x in p.names]; X=np.array([n in ('NATGAS','COPPER') for n in nm]); p.ok[:,X]=False; p.uni={}
IDX={n:i for i,n in enumerate(nm)}; BTC,ETH=IDX['BTC'],IDX['ETH']
first=np.array([np.flatnonzero(p.any[:,j])[0] if p.any[:,j].any() else 10**6 for j in range(p.N)])
age=p.age.astype(float).copy(); age[:,first<10]+=1000                     # listed before the archive starts: old
trad=np.array([n in p.trad for n in nm]); young=first>=int((np.datetime64('2025-03-01')-p.day[0]).astype(int)); late=p.day>=np.datetime64('2025-12-01')
bad=np.zeros((p.D,p.N),bool); bad[:,trad&young]=True; bad[np.ix_(late,trad)]=True; bad[:,X]=True
bad[:,[IDX[n] for n in ('BTCDOM','DEFI','FOOTBALL','BLUEBIRD','USDC','BUSD','FDUSD','USTC','TUSD','USDP','USDE','EUR') if n in IDX and n!='USTC']]=True
cs=lambda x:np.cumsum(np.vstack([np.zeros(p.N),x]),0)
c=cs(p.any); n10=np.zeros((p.D,p.N)); n10[9:]=c[10:]-c[:-10]
v=cs(p.Vd); v10=np.full((p.D,p.N),np.nan); v10[9:]=(v[10:]-v[:-10])/10
q=cs(p.lr**2); s2=np.full((p.D,p.N),np.nan); s2[29:]=q[30:]-q[:-30]; s2[:29]=q[1:30]; vol=np.sqrt(np.maximum(s2/np.clip(np.minimum(p.age-1,30),1,30),1e-10))
el=p.alive&(n10>=10)&~bad&(vol>.005)
def newshort(a0=10,a1=180,minv=1e7,H=5,hedge='h1',cap=.05,vf=.03,lo_rank=None,sel=None):   # gross 1; every coin at most `cap` of the gross, the side is smaller when there are few coins
    W=np.zeros((p.D,p.N)); n=np.zeros(p.D); u30=p.top(30) if hedge=='h2' else None
    E=(el&(age>=a0)&(age<=a1)&(v10>=minv)) if sel is None else sel
    big=el&(age>=365); rk=np.argsort(-np.where(big,p.v30,-1),1)[:,:30] if hedge=='h2' else None
    for d in range(p.D):
        a=np.flatnonzero(E[d]&(np.arange(p.N)!=BTC)&(np.arange(p.N)!=ETH)); n[d]=len(a)
        if len(a)<3: continue
        z=1/np.maximum(vol[d,a],vf); w=z/z.sum()*.5
        for _ in range(8): w=np.minimum(w,cap); f=w<cap; s=w.sum(); w[f]*=min(1,(.5-w[~f].sum())/max(w[f].sum(),1e-12)) if f.any() and s<.5 and w[f].sum()>0 and False else 1
        W[d,a]-=w; tot=w.sum()
        if hedge=='h1': W[d,BTC]+=tot/2; W[d,ETH]+=tot/2
        elif hedge=='btc': W[d,BTC]+=tot
        elif hedge=='h2': r=rk[d]; r=r[big[d,r]]; W[d,r]+=tot/len(r)
    cc=np.cumsum(np.vstack([np.zeros(p.N),W]),0); T=np.zeros_like(W); T[H-1:]=(cc[H:]-cc[:-H])/H; return T,n
def parts(p,W):   # price part, funding part, cost part per year (sum of simple returns)
    W=np.where(p.alive,W,0); g=np.zeros(p.D); f=np.zeros(p.D); k=np.zeros(p.D); prev=np.zeros(p.N)
    for d in range(p.D-1): w=W[d]; g[d+1]=(w*p.r[d+1]).sum(); f[d+1]=-(w*p.Fd[d+1]).sum(); k[d+1]=-COST*np.abs(w-prev).sum(); prev=w*(1+p.r[d+1])/(1+g[d+1])
    return g,f,k
rE,_=sim(p,ls3(p,score(p),p.top(60))) if False else (None,None)
