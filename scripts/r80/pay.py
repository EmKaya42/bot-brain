# Research 81: how large should the signals (k) and the basket (g) be, with the corrected results? rule: bt/r41/hipotez81.md
# usage: SCRATCH=<scratchpad> python3 pay.py [folder:variant of the signal curves, default r80:Pqs20gs]
import os,sys; os.environ.setdefault('SCRATCH','/tmp/claude-0/s/472949100093/scratchpad'); os.environ['CURVES']=sys.argv[1] if len(sys.argv)>1 else 'r80:Pqs20gs'
sys.path.insert(0,os.environ['SCRATCH']+'/r65'); os.chdir(os.environ['SCRATCH']+'/r65')
from t66 import *; import l, combo54 as cb
z=np.load(os.environ['SCRATCH']+'/r69/c2.npz'); C2=(z['E']+z['H'])/2; A0=int((np.datetime64('2024-02-25')-o.day[0]).astype(int)); uo=o.top(60); Co=(ls3(o,score(o),uo)+ls3(o,l.flow(10),uo))/2; PA=sh+A0; W=fb.cut(C2); W[PA:]=0; Wo=l.cut(Co); L=min(o.D,p.D-sh)
for i,n in enumerate(onm):
    if MAP[n]: W[PA:sh+L,IDX[MAP[n]]]+=Wo[A0:L,i]
B4=r4of(p,W); B4x=r4of(p,W,cb.COST+1e-3); cv=[]
for s,off,t,x in cb.curves():
    i=(t-p.t0)//H4-1; ok=(i>=0)&(i<p.D*6)
    if ok.mean()>=.95: cv.append((s,off,t[ok],x[ok],i[ok]))
os.environ['CURVES']='r80:Pqs20gsc10'; cx={(s,off):x for s,off,t,x in cb.curves()}; LATE=p.t0+PA*86400000
DS={}; DB={}
for s,off,t,x,i in cv:
    d=(t-1)//86400000
    for q in np.unique(d): j=d==q; DS.setdefault(int(q),[]).append(x[j]); DB[int(q)]=B4[i[j]]
days=np.array(sorted(DS)); S_=np.array([np.mean([np.prod(1+x)-1 for x in DS[d]]) for d in days]); B_=np.array([np.prod(1+DB[d])-1 for d in days]); HALF=days<np.datetime64('2024-01-01').astype('datetime64[D]').astype(int)
dd=lambda r:(1-np.cumprod(1+r)/np.maximum.accumulate(np.r_[1,np.cumprod(1+r)])[1:]).max()*100
def daily(k,g,q=slice(None),hb=1.): r=k*S_[q]+g*B_[q]; r=r-(1-hb)*g*B_[q].mean(); w=np.array([np.prod(1+r[i:i+55])-1 for i in range(len(r)-55)]); return {'ort':r.mean()*36500,'sap':r.std()*100,'S':r.mean()/r.std()*365**.5,'dd':dd(r),'gün':r.min()*100,'55g':w.min()*100,'r':r}
def periods(k,g,late=False,cost=False):
    R={}
    for s,off,t,x,i in cv:
        if late and t[0]<LATE: continue
        R.setdefault(s,[]).append(stat(t,k*(cx[(s,off)][-len(x):] if cost else x)+g*(B4x if cost else B4)[i]))
    a={s:(np.mean([q[0] for q in v]),np.mean([q[1] for q in v])) for s,v in R.items()}; m=np.array(list(a.values())); return {'ort':m[:,0].mean(),'kar':int((m[:,0]>0).sum()),'dd':m[:,1].mean(),'ddmax':m[:,1].max(),'n':len(m),'v':m[:,0]}
K=(0,.15,.25,.35,.45,.55,.7); G=(.5,.65,.8,1.); now=(.7,.5)
def ok_(a,b,eps=1e-9): return a['sap']<=b['sap']+eps and a['dd']<=b['dd']+eps and a['gün']>=b['gün']-eps and a['55g']>=b['55g']-eps
print('gün',len(days),'· yarılar',int(HALF.sum()),int((~HALF).sum())); D={(k,g):daily(k,g) for k in K for g in G}; PR={(k,g):periods(k,g) for k in K for g in G}; b,pb=D[now],PR[now]
print('  k    g  | günlük: yıl%  sapma  Sharpe düşüş kötü gün kötü 55g | 43 dönem: ort kârda düşüş (en) | riskli mi | yarı1 S yarı2 S')
H1={x:daily(*x,HALF) for x in D}; H2={x:daily(*x,~HALF) for x in D}; good=[]
for x,a in D.items():
    q=PR[x]; r=ok_(a,b) and q['dd']<=pb['dd']+1e-9 and q['ddmax']<=pb['ddmax']+1e-9; good+=[x]*int(r); print(f'{x[0]:.2f} {x[1]:.2f}{" *" if x==now else "  "}| {a["ort"]:+6.1f} {a["sap"]:5.2f} {a["S"]:6.2f} {a["dd"]:6.1f} {a["gün"]:7.1f} {a["55g"]:8.1f}  | {q["ort"]:+5.2f} {q["kar"]:3} {q["dd"]:5.1f} ({q["ddmax"]:.1f}) | {"hayır" if r else "EVET "} | {H1[x]["S"]:.2f} {H2[x]["S"]:.2f}')
def choose(H): c=[x for x in D if x[0]>=.25 and x!=now and ok_(H[x],H[now])]; return max(c,key=lambda x:H[x]['ort'])
print()
for lab,A,B in (('2021–23 seçer, 2024–26 sınar',H1,H2),('2024–26 seçer, 2021–23 sınar',H2,H1)):
    x=choose(A); a,c=B[x],B[now]; print(f'(1) {lab}: {x} · sınavda yıl {a["ort"]:+.1f} ↔ {c["ort"]:+.1f}, sapma {a["sap"]:.2f} ↔ {c["sap"]:.2f}, düşüş {a["dd"]:.1f} ↔ {c["dd"]:.1f} →','geçti' if a['ort']>=c['ort'] and a['sap']<=c['sap'] and a['dd']<=c['dd'] else 'KALDI')
c=[x for x in good if x[0]>=.25 and x!=now]; x=max(c,key=lambda x:D[x]['ort']); a=D[x]; q=PR[x]; print(f'\nbütün veriyle seçilen: {x}'); print(f'(2) 43 dönem ort {q["ort"]:+.2f} ↔ {pb["ort"]:+.2f}, kârda {q["kar"]} ↔ {pb["kar"]}, düşüş {q["dd"]:.1f} ({q["ddmax"]:.1f}) ↔ {pb["dd"]:.1f} ({pb["ddmax"]:.1f})')
e=a['r']*b['sap']/a['sap']-b['r']; tt=lambda v:v.mean()/v.std(ddof=1)*len(v)**.5; print(f'(3) aynı oynaklıkta günlük fark: yarı1 {e[HALF].mean()*36500:+.1f}/yıl, yarı2 {e[~HALF].mean()*36500:+.1f}/yıl, bütün t {tt(e):+.1f}')
a5,b5=daily(*x,hb=.5),daily(*now,hb=.5); a0,b0=daily(*x,hb=.25),daily(*now,hb=.25); print(f'(4) sepetin kazancı yarıya inerse Sharpe {a5["S"]:.2f} ↔ {b5["S"]:.2f}, dörtte bire inerse {a0["S"]:.2f} ↔ {b0["S"]:.2f}')
i,j=K.index(x[0]),G.index(x[1]); nb=[(K[u],G[v]) for u,v in ((i-1,j),(i+1,j),(i,j-1),(i,j+1)) if 0<=u<len(K) and 0<=v<len(G)]; print('(5) komşular',' · '.join(f'{n}: Sharpe {D[n]["S"]:.2f}, düşüş {D[n]["dd"]:.1f}' for n in nb))
lq,lb=periods(*x,late=True),periods(*now,late=True); print(f'(6) sadece OKX dönemleri ({lq["n"]}): ort {lq["ort"]:+.2f} ↔ {lb["ort"]:+.2f}, kârda {lq["kar"]} ↔ {lb["kar"]}, düşüş {lq["dd"]:.1f} ({lq["ddmax"]:.1f}) ↔ {lb["dd"]:.1f} ({lb["ddmax"]:.1f})')
xq,xb=periods(*x,cost=True),periods(*now,cost=True); zr=lambda y0,y1:10*y0/(y0-y1); print(f'(7) +10 bp ek masrafla ort {xq["ort"]:+.2f} ↔ {xb["ort"]:+.2f} → kazancın sıfırlandığı ek masraf {zr(q["ort"],xq["ort"]):.0f} ↔ {zr(pb["ort"],xb["ort"]):.0f} bp')
d_=q['v']-pb['v']; print(f'dönem farkı ort {d_.mean():+.2f} (t {tt(d_):+.1f}), iyi olduğu {int((d_>0).sum())}/{len(d_)}')
for y in range(2021,2027): j=days.astype('datetime64[D]').astype('datetime64[Y]').astype(int)+1970==y; print(f'   {y}: yeni {a["r"][j].sum()*100:+6.1f} ↔ bugünkü {b["r"][j].sum()*100:+6.1f} (sinyal {.7*S_[j].sum()*100:+.1f}, sepet {.5*B_[j].sum()*100:+.1f})')
