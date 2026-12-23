# Research 69: does the factor library + LightGBM add anything to the live basket? Daily panel, same portfolio rules and costs as the basket
import os,sys; os.environ.setdefault('SCRATCH','/tmp/claude-0/s/472949100093/scratchpad'); sys.path.insert(0,os.environ['SCRATCH']+'/r55'); W9=os.environ['SCRATCH']+'/r69/'
os.chdir(os.environ['SCRATCH']+'/r55'); from flowlib import *
SUF=''
def pred(h,seeds,m='L'):   # mean of the seeds' daily ranks
    T=np.zeros((p.D,p.N)); n=np.zeros((p.D,p.N))
    for s in seeds:
        for y in range(2021,2027):
            z=np.load(W9+f'p_{h}_{s}_{y}{SUF}.npz'); I,J,v=z['I'],z['J'],z[m]
            for d in np.unique(I): k=I==d; T[d,J[k]]+=rank(v[k]); n[d,J[k]]+=1
    return np.where(n>0,T/np.maximum(n,1),np.nan)
ex=lambda r:stats(p,r,'2023-01-01','2027-01-01')[0]
xd=lambda r:ddn(r[(p.day>=np.datetime64('2023-01-01'))&(np.arange(p.D)<=LAST)])
def resid_t(r,*b,a='2022-01-01'):
    k=(np.arange(p.D)<=LAST)&(p.day>=np.datetime64(a)); X=np.column_stack([np.ones(k.sum())]+[x[k] for x in b]); f=r[k]
    def al(X,f): c,*_=np.linalg.lstsq(X,f,rcond=None); e=f-X@c; return c[0]*36500,c[0]/((e.var()*np.linalg.inv(X.T@X)[0,0])**.5)
    n=len(f)//2; return al(X,f),al(X[:n],f[:n])[1],al(X[n:],f[n:])[1],[np.corrcoef(f,x[k])[0,1] for x in b]
if __name__=='__main__':
    SUF=sys.argv[1] if len(sys.argv)>1 else ''; cf=W9+'c2.npz'; u=p.top(60)
    if not os.path.exists(cf): np.savez(cf,E=ls3(p,score(p),u),H=ls3(p,flow(10),u))
    z=np.load(cf); E,Hh=z['E'],z['H']; C2=(E+Hh)/2; rE,rH,r2=[sim(p,cut(w))[0] for w in (E,Hh,C2)]
    line(p,'C2 (canlı)',r2,sim(p,cut(C2))[1]); print(f'   sınav maxDD {xd(r2):.1f}')
    for m,nm_ in (('L','LightGBM'),('R','ridge')):
        P5=pred(5,(1,2,3) if m=='L' else (1,),m); w=ls3(p,P5,u); r,to=sim(p,cut(w)); line(p,nm_,r,to); a=resid_t(r,rE,rH); M=(C2+w)/2; rm,tm=sim(p,cut(M)); M3=(E+Hh+w)/3; r3,t3=sim(p,cut(M3))
        print(f'   sınav maxDD {xd(r):.1f} · C2 dışında kalan yıllık {a[0][0]:+.1f}% t {a[0][1]:+.2f} (yarılar {a[1]:+.2f} / {a[2]:+.2f}) · korelasyon E {a[3][0]:+.2f} akış {a[3][1]:+.2f}')
        line(p,f'(C2+{nm_[:5]})/2',rm,tm); print(f'   sınav maxDD {xd(rm):.1f}'); line(p,f'(E+H+{nm_[:5]})/3',r3,t3); print(f'   sınav maxDD {xd(r3):.1f}')
