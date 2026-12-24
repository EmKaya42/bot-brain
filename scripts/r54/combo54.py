# Mix of the main bot (s20gs hourly curves of the 43 periods) and a daily portfolio given as 4-hourly returns
import sys,json,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from xs54 import *
BT=SC+'/bt'; R=BT+'/r39'
CLEAN=[l.split()[0] for l in open(f'{R}/jobs_h.txt')]; LONG=['bull21','crash21','luna22','ftx22','calm23','bull24','aug24','chop25','oct25']
def r4of(p,W,cost=COST):   # W[d] = target at the end of day d; return of every 4H bar, costs in the first bar of the day
    W=np.where(p.alive,W,0); n=p.D*6; C=p.C4[:n].astype(np.float64); idx=np.where(np.isfinite(C),np.arange(n)[:,None],0); np.maximum.accumulate(idx,axis=0,out=idx); C=C[idx,np.arange(p.N)[None,:]]
    out=np.zeros(n); prev=np.zeros(p.N)
    for d in range(p.D-1):
        w=W[d].copy(); c=cost*np.abs(w-prev).sum(); j=np.flatnonzero(w)
        if not len(j): prev=w; continue
        e=1.0; base=C[6*d+5,j]; w0=w[j]; last=1.0
        for b in range(6):
            i=6*(d+1)+b; g=(w0*(np.where(np.isfinite(C[i,j]),C[i,j],base)/base-1)).sum(); fu=(w0*np.nan_to_num(p.F4[i,j])).sum(); c+=fu; e=1+g-c; out[i]=e/last-1; last=e
        prev=np.zeros(p.N); prev[j]=w0*(C[6*(d+1)+5,j]/base)/e
    return out
def curves(var=None):   # [(set, off, times, returns)] 4-hourly
    # CURVES=<folder under bt>:<variant with prefix>: which measurement to read. r79:Pqs20gsm30 = the live rules (corrected half close, money flow of the last 30
    # minutes; Research 78, 79). The older ones (r78f:, r52: …) had no money flow in 39 of the 43 periods, and before r78f they were about one point per period too good.
    out=[]; dir_,full=(os.environ.get('CURVES') or 'r79:Pqs20gsm30').split(':') if var is None else ('r52','')
    var=var or 's20gs'
    for l in open(os.environ.get('CURVEJOBS') or f'{R}/jobs_n.txt'):   # CURVEJOBS: another list of periods (Research 83: r83/jobs.txt = 2020)
        S,o,D,F,V,T,E=l.split(); s=os.path.basename(S)
        fs=[f"{BT}/{dir_}/eq/{s}_{o}_{full or V+var}.json"]+([f'{BT}/{x}/eq/{s}_{o}_{V}{var}.json' for x in ('r53c','r53b')] if dir_=='r52' else [])   # a missing curve stops here: another measurement must not fill the gap unseen
        f=next(x for x in fs if os.path.exists(x))
        c=dict(json.load(open(f))); t=np.array(sorted(x for x in c if x%H4==0)); e=np.array([c[x] for x in t])/1000; out.append((s,o,t[1:],e[1:]/e[:-1]-1))
    return out
def stat(t,x):
    e=np.cumprod(1+x); pk=np.maximum.accumulate(np.r_[1,e])[1:]; dd=((pk-e)/pk).max()*100; day=(t-1)//86400000; w=0
    for k in np.unique(day): i=np.flatnonzero(day==k); a=e[i[0]-1] if i[0] else 1; w=min(w,(e[i].min()/a-1)*100)
    return (e[-1]-1)*100,dd,w
def table(p,cv,sides,mixes,groups=True):   # sides: name → r4 array; mixes: [(label, k, {side: g})]
    res={m[0]:{} for m in mixes}
    for s,o,t,x in cv:
        i=(t-p.t0)//H4-1; ok=(i>=0)&(i<p.D*6)
        if ok.mean()<.95: continue
        for lab,k,g in mixes: res[lab].setdefault(s,[]).append(stat(t[ok],k*x[ok]+sum(v*sides[n][i[ok]] for n,v in g.items())))
    b=mixes[0][0]; A={m:{s:np.mean([x[0] for x in v]) for s,v in r.items()} for m,r in res.items()}; DD={m:{s:np.mean([x[1] for x in v]) for s,v in r.items()} for m,r in res.items()}; WD={m:{s:min(x[2] for x in v) for s,v in r.items()} for m,r in res.items()}
    for gname,f in ((('temiz',lambda s:s in CLEAN),('uzun',lambda s:s in LONG),('eski',lambda s:s not in CLEAN and s not in LONG)) if groups else ())+(('HEPSİ',lambda s:True),):
        q=[s for s in A[b] if f(s)]; print(f'{gname} ({len(q)})'.ljust(34)+'  ort medyan kârda  iyi  fark    t  maxDD (en) kötü gün ort/DD')
        for m in A:
            v=np.array([A[m][s] for s in q]); d=v-np.array([A[b][s] for s in q]); sd=d.std(ddof=1); dd=[DD[m][s] for s in q]
            print(f'  {m:31} {v.mean():+5.1f} {np.median(v):+5.1f} {(v>0).sum():5} {(d>.05).sum():4} {d.mean():+5.1f} {d.mean()/(sd/len(d)**.5) if sd else 0:+5.1f}  {np.mean(dd):5.1f} {max(dd):4.0f}  {min(WD[m][s] for s in q):5.1f}  {v.mean()/np.mean(dd):.2f}')
    return res
