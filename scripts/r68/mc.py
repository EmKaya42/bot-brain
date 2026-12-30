# Research 68b: how likely is the account to be above 1,000 $ after 30 / 60 / 90 days? Block bootstrap of the daily results of today's rules (0.45 x SHORT signals + 0.65 x basket C2 since Research 100; K= and G= in the environment for others) over the past periods
import os,sys,time; ARG=sys.argv[1:]; sys.argv=sys.argv[:1]; os.environ.setdefault('SCRATCH','/tmp/claude-0/s/472949100093/scratchpad'); sys.path.insert(0,os.environ['SCRATCH']+'/r65'); os.chdir(os.environ['SCRATCH']+'/r65'); t0=time.time()
from t66 import *; import l
EQ0=float(ARG[0]) if ARG else 964; K_,G_=float(os.environ.get('K','.45')),float(os.environ.get('G','.65'))
z=np.load(os.environ['SCRATCH']+'/r69/c2.npz'); C2=(z['E']+z['H'])/2; A0=int((np.datetime64('2024-02-25')-o.day[0]).astype(int)); uo=o.top(60); Co=(ls3(o,score(o),uo)+ls3(o,l.flow(10),uo))/2; PA=sh+A0
W=fb.cut(C2); W[PA:]=0; Wo=l.cut(Co); L=min(o.D,p.D-sh)
for i,n in enumerate(onm):
    if MAP[n]: W[PA:sh+L,IDX[MAP[n]]]+=Wo[A0:L,i]
b=r4of(p,W); days={}   # every calendar day once: the periods overlap, and most of the overlaps are the big falls in which the bot earns (Research 80; counting them two or three times gave +0.109% a day instead of +0.081%)
for s,off,t,x in curves():
    i=(t-p.t0)//H4-1; ok=(i>=0)&(i<p.D*6)
    if ok.mean()<.95: continue
    y=K_*x[ok]+G_*b[i[ok]]; d=(t[ok]-1)//86400000
    for k in np.unique(d): days.setdefault(int(k),[]).append(np.prod(1+y[d==k])-1)
D_=np.array(sorted(days)); tot=np.array([np.mean(days[k]) for k in D_]); per=np.split(tot,np.flatnonzero(np.diff(D_)!=1)+1); print(f'hesap {EQ0:.0f} $ · paylar {K_} + {G_} ·',len(tot),'ayrı gün,',len(per),'kesintisiz parça · günlük ort %+.3f%% sapma %.2f%% · Sharpe %.2f'%(tot.mean()*100,tot.std()*100,tot.mean()/tot.std()*365**.5),round(time.time()-t0),'sn')
dd=lambda r:(1-np.cumprod(1+r)/np.maximum.accumulate(np.r_[1,np.cumprod(1+r)])[1:]).max()*100   # the honest expectation: every 55-day window of the calendar
w=[r[i:i+55] for r in per for i in range(len(r)-54)]; v=np.array([np.prod(1+x)-1 for x in w])*100; f=np.array([dd(x) for x in w])
print(f'55 günlük {len(v)} pencere: ort {v.mean():+.1f} ortanca {np.median(v):+.1f} · kârda %{(v>0).mean()*100:.0f} · en kötü {v.min():+.1f}, kötü %5 {np.quantile(v,.05):+.1f}, iyi %5 {np.quantile(v,.95):+.1f} · pencere içi düşüş ort {f.mean():.1f} en çok {f.max():.1f} · bütün günlerde en büyük düşüş %{max(dd(r) for r in per):.1f}')
yr=D_.astype('datetime64[D]').astype('datetime64[Y]').astype(int)+1970; print('yıl yıl toplam %:',' · '.join(f'{y} {tot[yr==y].sum()*100:+.1f}' for y in np.unique(yr)))
np.savez(os.environ['SCRATCH']+'/r68/days.npz',tot=tot,len=np.array([len(r) for r in per])); rng=np.random.default_rng(68); B=10; N=20000; H=90; per=[r for r in per if len(r)>=B+5]; wt=np.array([len(r)-B+1 for r in per],float); wt/=wt.sum()
def paths(shift):
    k=rng.choice(len(per),size=(N,H//B),p=wt); u=rng.random((N,H//B)); X=np.zeros((N,H))
    for a in range(len(per)):
        i,j=np.nonzero(k==a); st=(u[i,j]*(len(per[a])-B+1)).astype(int)
        for q in range(B): X[i,j*B+q]=per[a][st+q]
    return EQ0*np.cumprod(1+X-shift,1)
for nm_,sf in (('geçmişteki gibi',0),('dörtte bir eksiği (80)',tot.mean()/4),('kazanç yarıya inerse',tot.mean()/2),('hiç üstünlük kalmazsa',tot.mean())):
    P_=paths(sf); print(f'{nm_:24}',' · '.join(f'{h} gün: 1.000 $ üstü %{(P_[:,h-1]>=1000).mean()*100:.0f} (yolda bir kez %{(P_[:,:h].max(1)>=1000).mean()*100:.0f}), orta {np.median(P_[:,h-1]):.0f} $, kötü %5 {np.quantile(P_[:,h-1],.05):.0f} $, iyi %5 {np.quantile(P_[:,h-1],.95):.0f} $' for h in (30,60,90)))
