# Research 80: audit of the live bot's two sides on the 43 past periods: cost margin, concentration, block bootstrap, good and bad markets, the edge over random entries.
# usage: SCRATCH=<scratchpad> python3 denetim.py <run43 folder with s20gs, s20gsc5, c10, c20 and EQ curves> [folder with the random entries s20gsC1…B10]
# Writes the daily results (0.7 x signals, 0.5 x basket, both) for the second calculation (kanit.py).
import os,sys,time; os.environ.setdefault('SCRATCH','/tmp/claude-0/s/472949100093/scratchpad'); FD=sys.argv[1]; RN=sys.argv[2] if len(sys.argv)>2 else ''; os.environ['CURVES']=f'{FD}:Pqs20gs'
HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,os.environ['SCRATCH']+'/r65'); os.chdir(os.environ['SCRATCH']+'/r65'); t0=time.time()
from t66 import *; import l, combo54 as cb
KS,KB=.7,.5; z=np.load(os.environ['SCRATCH']+'/r69/c2.npz'); C2=(z['E']+z['H'])/2; A0=int((np.datetime64('2024-02-25')-o.day[0]).astype(int)); uo=o.top(60); Co=(ls3(o,score(o),uo)+ls3(o,l.flow(10),uo))/2; PA=sh+A0
W=fb.cut(C2); W[PA:]=0; Wo=l.cut(Co); L=min(o.D,p.D-sh)
for i,n in enumerate(onm):
    if MAP[n]: W[PA:sh+L,IDX[MAP[n]]]+=Wo[A0:L,i]
def curves_of(v): os.environ['CURVES']=f'{FD}:Pq{v}'; return {(s,off):(t,x) for s,off,t,x in cb.curves()}
base=curves_of('s20gs'); cost={c:curves_of(f's20gsc{c}') for c in (5,10,20)}
XB=(0,5,10,20,40,80); BK={x:r4of(p,W,cb.COST+x/1e4) for x in XB}; b=BK[0]
ret=lambda y:(np.prod(1+y)-1)*100
def daily(t,y): d=(t-1)//86400000; u=np.unique(d); return u,np.array([np.prod(1+y[d==k])-1 for k in u])
def per(sig,bas,ks=KS,kb=KB):   # average result per period (shifted windows of a period averaged)
    D={}
    for (s,off),(t,x) in sig.items():
        i=(t-p.t0)//H4-1; ok=(i>=0)&(i<p.D*6)
        if ok.mean()<.95: continue
        D.setdefault(s,[]).append(ret(ks*x[ok]+kb*bas[i[ok]]))
    return {s:np.mean(v) for s,v in D.items()}
A=per(base,b); names=sorted(A); m=lambda d:np.mean([d[s] for s in names])
print(f'{len(names)} dönem · bütün bot ort {m(A):+.2f}, orta {np.median([A[s] for s in names]):+.2f}, kârda {sum(A[s]>0 for s in names)} · sadece sinyal {m(per(base,b,KS,0)):+.2f} · sadece sepet {m(per(base,b,0,KB)):+.2f}')
print('\n1. MASRAF PAYI (her alış ve satışta ek masraf, baz puan; bugünkü sayım: 5 ücret + 3 kayma)')
sg=[(c,m(per(cost[c] if c else base,b,KS,0))) for c in (0,5,10,20)]; bs=[(x,m(per(base,BK[x],0,KB))) for x in XB]; mx=[(c,m(per(cost[c] if c else base,BK[c],KS,KB))) for c in (0,5,10,20)]
def zero(v):   # where the average reaches zero: straight line through the points
    X=np.array([a for a,_ in v],float); Y=np.array([y for _,y in v]); k,q=np.polyfit(X,Y,1); return -q/k,k
for nm_,v in (('sinyal',sg),('sepet',bs),('bütün bot',mx)): print(f'  {nm_:10}',' '.join(f'+{a}: {y:+.2f}' for a,y in v),f'→ kazanç +{zero(v)[0]:.0f} bp\'de sıfır')
print('\n2. YOĞUNLUK')
DAY={}; SD={}; BD={}
for (s,off),(t,x) in base.items():
    i=(t-p.t0)//H4-1; ok=(i>=0)&(i<p.D*6)
    if ok.mean()<.95: continue
    for Q,y in ((DAY,KS*x[ok]+KB*b[i[ok]]),(SD,KS*x[ok]),(BD,KB*b[i[ok]])):
        for k,v in zip(*daily(t[ok],y)): Q.setdefault(int(k),[]).append(v)
dd=np.array(sorted(DAY)); ser={n:np.array([np.mean(Q[k]) for k in dd]) for n,Q in (('bütün bot',DAY),('sinyal',SD),('sepet',BD))}
print(f'  {len(dd)} ayrı gün, {np.datetime64(int(dd[0]),"D")} → {np.datetime64(int(dd[-1]),"D")} (aradaki günlerin %{len(dd)/(dd[-1]-dd[0]+1)*100:.0f}\'i)')
for n,x in ser.items():
    q=np.sort(x)[::-1]; T=x.sum(); e=np.cumprod(1+x); dr=(1-e/np.maximum.accumulate(np.r_[1,e])[1:]).max()*100
    print(f'  {n:10} toplam {T*100:+.0f} puan, günlük ort {x.mean()*100:+.3f}% sapma {x.std(ddof=1)*100:.2f}% Sharpe {x.mean()/x.std(ddof=1)*365**.5:.2f} düşüş %{dr:.1f} · en iyi 5 günün payı %{q[:5].sum()/T*100:.0f}, en iyi 10 %{q[:10].sum()/T*100:.0f} · en iyi 5 gün çıkınca {(T-q[:5].sum())*100:+.0f} · artı gün %{(x>0).mean()*100:.0f} · en kötü gün {x.min()*100:.1f}')
v=np.array([A[s] for s in names]); print(f'  en iyi dönemin payı %{v.max()/v.sum()*100:.0f} ({names[int(v.argmax())]} {v.max():+.1f}), en iyi 3 dönem %{np.sort(v)[-3:].sum()/v.sum()*100:.0f}, onlar çıkınca ort {np.sort(v)[:-3].mean():+.2f}')
print('\n3. ŞANS (durağan blok örneklemesi, 2.000 tekrar)')
rng=np.random.default_rng(80)
def boot(x,L,N=2000):
    n=len(x); out=np.zeros(N)
    for r_ in range(N):
        new=rng.random(n)<1/L; st=rng.integers(0,n,n); idx=np.empty(n,int); c=0
        for i in range(n): c=st[i] if (i==0 or new[i]) else (c+1)%n; idx[i]=c
        out[r_]=x[idx].mean()
    return out
for n,x in ser.items(): print(f'  {n:10} günlük ortalamanın %90 aralığı:',' · '.join(f'blok {L}: {np.quantile(q,.05)*100:+.3f} … {np.quantile(q,.95)*100:+.3f} (≤0 olasılığı {(q<=0).mean():.3f})' for L in (6,12,24) for q in [boot(x,L)]))
if RN:
    import glob,re
    P={}
    for f in glob.glob(f"{os.environ['SCRATCH']}/bt/{RN}/n_*.txt"):
        s=re.match(r'n_(.+)_[\d.]+\.txt',os.path.basename(f)).group(1)
        for ln in open(f).read().splitlines()[2:]:
            q=ln.split()
            if len(q)>8: P.setdefault(re.sub('^[PN]q','',q[0]),{}).setdefault(s,[]).append(float(q[3]))
    g=lambda v_,s:np.mean(P[v_][s])
    for k,nm_ in (('C','aynı an, rastgele coin'),('Z','aynı coin, kaydırılmış saat'),('B','ikisi rastgele')):
        V=[v_ for v_ in P if re.match(rf's20gs{k}\d+$',v_)]; S_=[s for s in P['s20gs'] if all(s in P[v_] for v_ in V)]; r_=np.array([g('s20gs',s) for s in S_]); e=np.array([np.mean([g(v_,s) for v_ in V]) for s in S_]); d=r_-e; q=np.array([d[rng.integers(0,len(d),len(d))].mean() for _ in range(5000)])
        print(f'  gerçek giriş {r_.mean():+.2f} ↔ {nm_} {e.mean():+.2f} ({len(V)} tohum, {len(S_)} dönem): fark {d.mean():+.2f} (t {d.mean()/(d.std(ddof=1)/len(d)**.5):.1f}), %95 alt sınır {np.quantile(q,.05):+.2f}, iyi olduğu dönem {(d>0).sum()}, rastgelelerin en iyisi {max(np.mean([g(v_,s) for s in S_]) for v_ in V):+.2f}')
print('\n6. PİYASA TÜRÜ (bütün bot, % · sinyal / sepet)')
SG=per(base,b,KS,0); BS=per(base,b,0,KB)
for g_,ss in (('yükseliş',['bull21','bull24']),('çöküş',['crash21','luna22','ftx22','aug24','oct25']),('sakin/yatay',['calm23','chop25'])): print(f'  {g_:11}',' · '.join(f'{s} {A[s]:+.1f} ({SG[s]:+.1f} / {BS[s]:+.1f})' for s in ss if s in A))
w=sorted(names,key=lambda s:A[s]); print('  en kötü 6:',' · '.join(f'{s} {A[s]:+.1f} ({SG[s]:+.1f} / {BS[s]:+.1f})' for s in w[:6])); print('  en iyi 6:',' · '.join(f'{s} {A[s]:+.1f} ({SG[s]:+.1f} / {BS[s]:+.1f})' for s in w[-6:]))
print(f'  sinyal ile sepetin dönem sonuçları arasındaki korelasyon {np.corrcoef([SG[s] for s in names],[BS[s] for s in names])[0,1]:+.2f}, günlük {np.corrcoef(ser["sinyal"],ser["sepet"])[0,1]:+.2f}')
np.savez(os.environ['SCRATCH']+'/r80_gunler.npz',day=dd,mix=ser['bütün bot'],sig=ser['sinyal'],bas=ser['sepet'],per=v,names=np.array(names),sg=np.array([SG[s] for s in names]),bs=np.array([BS[s] for s in names])); print(round(time.time()-t0),'sn')
