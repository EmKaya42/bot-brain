# step 1b of Research 105: how much of the signal is kept against how much volatility is saved (still no mean return, no Sharpe)
import time; t0=time.time(); from epo import *
from flowlib import *
z=np.load(SCR_+'/r69/c2.npz'); C2=cut((z['E']+z['H'])/2); R4=rets(p.C4); Y=p.day.astype('datetime64[Y]').astype(int)+1970; q=(p.day>=np.datetime64('2020-07-01'))&(np.arange(p.D)<=LAST); u=p.top(60)
def pr(W): W=np.where(p.alive,W,0); x=np.zeros(p.D); x[1:]=(W[:-1]*p.r[1:]).sum(1); return x
def turn(W): W=np.where(p.alive,W,0); return np.abs(np.diff(W,axis=0)).sum(1)[q[1:]].mean()
r0=pr(C2); s=np.maximum(np.nan_to_num(p.vol,nan=1.),.03); mu=C2*s*s; ex0=(mu*C2)[q].sum(1); t0_=turn(C2)
print('beklenen kazanç = z × oynaklık varsayımıyla; "oran" = korunan sinyal / kalan oynaklık (Sharpe bu oranla büyürdü)')
for only in (True,False):
    for cone in (True,False):
        for th in (.1,.25,.5,.75):
            W,dr=epo(p,C2,last=LAST,R4=R4,th=th,cone=cone,only=only,uni=u); r=pr(W); v=r[q].std()/r0[q].std(); e=((mu*W)[q].sum(1)/np.maximum(ex0,1e-12)); h=q&(p.day<np.datetime64('2023-07-01')); h2=q&~h
            print(f"{'seçilenler' if only else '60 coin   '} {'taraf sabit' if cone else 'serbest    '} th {th:.2f}: sinyal × {e.mean():.3f} · oynaklık × {v:.3f} (yarılar {r[h].std()/r0[h].std():.3f} / {r[h2].std()/r0[h2].std():.3f}) · oran {e.mean()/v:.3f} · ilişki {np.corrcoef(r[q],r0[q])[0,1]:.3f} · devir × {turn(W)/t0_:.2f} · {time.time()-t0:.0f} sn",flush=True)
