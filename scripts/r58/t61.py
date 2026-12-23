# Research 61: how large should the signals and the basket be? rule: bt/r41/hipotez61.md. usage: t61.py [name of the basket in z61.npz]
import sys; NEW=sys.argv[1] if len(sys.argv)>1 else 'C2'
from t59 import *
import t59c as b9, flowlib as fb
from t60mix import *
A0=int((np.datetime64('2024-02-25')-o.day[0]).astype(int)) if NEW=='C2' else i0('2024-04-15'); PA=sh+A0
def merge(Wb,Wo):
    W=fb.cut(Wb); W[PA:]=0; Wo=cut(Wo); L=min(o.D,p.D-sh)
    for i,n in enumerate(onm):
        if MAP[n]: W[PA:sh+L,IDX[MAP[n]]]+=Wo[A0:L,i]
    return W
u=o.top(60); ub=p.top(60); E=ls3(o,score(o),u); H=ls3(o,flow(10),u); Eb=ls3(p,score(p),ub); Hb=ls3(p,fb.flow(10),ub); W={'E':(Eb,E),'C2':(.5*Eb+.5*Hb,.5*E+.5*H)}
if NEW in ('K4','K1','K2'):
    if NEW=='K4': X=ls3(o,comb(u,sg('L1',5),sg('L2',5)),u); Xb=ls3(p,fb.comb(ub,b9.sgb('L1',5),b9.sgb('L2',5)),ub)
    else: k={'K1':'L1','K2':'L2'}[NEW]; X=ls3(o,sg(k,5),u); Xb=ls3(p,b9.sgb(k,5),ub)
    b0=int((np.datetime64('2022-01-15')-p.day[0]).astype(int)); w=(Eb+Hb+Xb)/3; w[:b0]=W['C2'][0][:b0]; W[NEW]=(w,(E+H+X)/3)   # before the crowd data start: C2
z={k:r4of(p,merge(a,b)) for k,(a,b) in W.items()}; cv=curves(); late=[c for c in cv if c[2][0]>=p.t0+PA*86400000]
def summ(c,k,g,n):
    res={}
    for s,o_,t,x in c:
        i=(t-p.t0)//H4-1; ok=(i>=0)&(i<p.D*6)
        if ok.mean()>=.95: res.setdefault(s,[]).append(stat(t[ok],k*x[ok]+g*z[n][i[ok]]))
    a=np.array([[np.mean([q[0] for q in v]),np.mean([q[1] for q in v]),min(q[2] for q in v)] for v in res.values()]); return a[:,0].mean(),int((a[:,0]>0).sum()),a[:,1].mean(),a[:,1].max(),a[:,2].min(),len(a)
def solo(g,n):
    r,_=sim(o,cut(W[n][1])); x=g*r; w=np.array([np.prod(1+x[i:i+55])-1 for i in range(A0,OL-55)]); return ddn(r[A0:OL+1],g),w.min()*100,x[A0:OL+1].mean()*36500
old=summ(cv,.7,.5,'E'); oldl=summ(late,.7,.5,'E'); now=summ(cv,.7,.5,NEW); nowl=summ(late,.7,.5,NEW); f=lambda a:f'{a[0]:+.2f} / {a[1]} / {a[2]:.1f} (en {a[3]:.1f}) / gün {a[4]:.1f}'
print('ort / kârda / maxDD (en kötü) / kötü gün ·',now[5],'dönem,',nowl[5],'OKX dönemi'); print('eski karışım 0.7+0.5E',f(old),'| OKX dönemleri',f(oldl)); print('canlı 0.7+0.5',NEW,f(now),'| OKX dönemleri',f(nowl),'| sepet tek',*[round(v,1) for v in solo(.5,NEW)])
K,G=(.4,.55,.7,.85),(.5,.65,.8,1.); T={(k,g):(summ(cv,k,g,NEW),summ(late,k,g,NEW),solo(g,NEW)) for k in K for g in G}
for (k,g),(a,l,s) in T.items():
    c1=a[2]<=old[2]+.05 and a[3]<=old[3]+.05 and a[4]>=old[4]-.05 and a[1]>=now[1] and a[0]>=now[0]+.5; c2=l[0]>=nowl[0] and l[2]<=oldl[2]+.05; c3=s[0]<=8.8 and s[1]>=-7.0; i,j=K.index(k),G.index(g); nb=[(K[x],G[y]) for x,y in ((i-1,j),(i+1,j),(i,j-1),(i,j+1)) if 0<=x<4 and 0<=y<4]; c4=all(T[n][0][0]>=now[0]-.005 for n in nb)
    print(f'k {k:.2f} g {g:.2f}: {f(a)} | OKX {f(l)} | sepet tek dd {s[0]:.1f} 55g {s[1]:.1f} yıl {s[2]:+.0f}% | ort/DD {a[0]/a[2]:.2f} | 1:{"✓" if c1 else "–"} 2:{"✓" if c2 else "–"} 3:{"✓" if c3 else "–"} 4:{"✓" if c4 else "–"}{"  <<< GEÇTİ" if c1 and c2 and c3 and c4 else ""}')
