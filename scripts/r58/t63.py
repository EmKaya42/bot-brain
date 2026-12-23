# Research 63: does the coin's 10-day taker flow (known at the entry) separate the SHORT trades of the 43 periods?
from flowlib import *
u=p.top(60); FR={}
for n in (3,10,20):
    F=flow(n); Q=np.full_like(F,np.nan)
    for d in range(LAST+1):
        a=np.sort(F[d][u[d]&np.isfinite(F[d])])
        if len(a)>=20: Q[d]=np.where(np.isfinite(F[d]),np.searchsorted(a,F[d])/len(a),np.nan)
    FR[n]=Q
rows=[]
for l in open(f'{BT}/r39/jobs_n.txt'):
    S0,o_,D,F_,V,T_,E_=l.split(); s=os.path.basename(S0)
    if s in('d6','w1'): continue
    f=f'{BT}/{os.path.dirname(S0)+"/" if "/" in S0 else ""}trades_{s}_{V}s20.json'
    if not os.path.exists(f): continue
    for x in json.load(open(f)) if 'json' in globals() else __import__('json').load(open(f)):
        if x['dir']!='SHORT' or x.get('nR') is None: continue
        c=x['coin']; c=c if c in IDX else ('1000'+c if '1000'+c in IDX else None)
        if c is None: continue
        d=(x['openedAt']-p.t0)//86400000-1
        if 0<=d<=LAST: rows.append((s,x['nR'],*[FR[n][d,IDX[c]] for n in (3,10,20)]))
per=np.array([r[0] for r in rows]); R_=np.array([r[1] for r in rows]); print(len(rows),'SHORT işlem,',len(set(per)),'dönem')
for k,n in enumerate((3,10,20)):
    Z=np.array([r[2+k] for r in rows]); print(f'akış {n} gün:',' | '.join(f'{a:.1f}–{b:.1f}: {((Z>=a)&(Z<b)).sum()} işlem {R_[(Z>=a)&(Z<b)].mean():+.3f}R' for a,b in ((0,.2),(.2,.4),(.4,.6),(.6,.8),(.8,1.01))))
    for nm_,lo,hi in (('alt 1/3 − üst 1/3',Z<1/3,Z>2/3),('alt yarı − üst yarı',Z<.5,Z>=.5)):
        d=np.array([R_[(per==s)&lo].mean()-R_[(per==s)&hi].mean() for s in dict.fromkeys(per) if ((per==s)&lo).sum()>=8 and ((per==s)&hi).sum()>=8]); print(f'   {nm_}: {len(d)} dönem fark {d.mean():+.3f}R t {d.mean()/(d.std(ddof=1)/len(d)**.5):+.2f} aynı yönde %{(d>0).mean()*100:.0f} · toplu {R_[lo].mean():+.3f} / {R_[hi].mean():+.3f}')
