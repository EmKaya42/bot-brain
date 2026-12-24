# Research 83: the year 2020, never looked at before. A: do the SHORT signals earn there, and more than random SHORTs? B: equal risk for the two sides
# (0.45 x signals + 0.65 x basket) against today's 0.7 + 0.5. Rule: bt/r41/hipotez83.md      usage: SCRATCH=<scratchpad> python3 taze.py
import os,sys,re,glob; os.environ.setdefault('SCRATCH','/tmp/claude-0/s/472949100093/scratchpad'); S0=os.environ['SCRATCH']; BT0=S0+'/bt'
av=lambda v:sum(v)/len(v); PER=['h2003','h2004','h2006','h2008','h2010','h2012']; R0={}
for s in PER:
    for l in open(f'{BT0}/r83/n_{s}_0.txt').read().splitlines()[2:]:
        q=l.split()
        if len(q)>=9 and q[0].startswith('Pq'): R0.setdefault(q[0][2:],{})[s]=(float(q[3]),int(q[1]),float(q[4]))
print('A) SINYAL TARAFI, 2020 (araştırma büyüklüğü; canlı = x 0,7)'); print('dönem  '+' '.join(f'{s:>7}' for s in PER)+'    toplam  ort')
row=lambda n,d:print(f'{n:22} '+' '.join(f'{d[s]:+7.1f}' for s in PER)+f'  {sum(d.values()):+7.1f} {av(list(d.values())):+6.2f}')
row('botun sinyalleri',{s:R0['s20gs'][s][0] for s in PER}); print(f'{"   işlem sayısı":22} '+' '.join(f'{R0["s20gs"][s][1]:7}' for s in PER)); print(f'{"   en büyük düşüş":22} '+' '.join(f'{R0["s20gs"][s][2]:7.1f}' for s in PER))
row('para akışı kuralsız',{s:R0['s20gsnf'][s][0] for s in PER}); row('+10 bp ek masraf',{s:R0['s20gsc10'][s][0] for s in PER})
for k,n in (('C','aynı an, rastgele coin'),('Z','aynı coin, başka saat'),('B','ikisi rastgele')):
    d={s:av([R0[f's20gs{k}{i}'][s][0] for i in range(1,11)]) for s in PER}; row(n,d); x=[R0['s20gs'][s][0]-d[s] for s in PER]; m=av(x); sd=(sum((v-m)**2 for v in x)/5)**.5; tot=[sum(R0[f's20gs{k}{i}'][s][0] for s in PER) for i in range(1,11)]
    print(f'   fark dönem başına {m:+.2f} (t {m/(sd/6**.5):+.1f}), iyi olduğu {sum(v>0 for v in x)}/6; 10 tohumun toplamı {min(tot):+.1f} … {max(tot):+.1f}, gerçekten iyi olan tohum {sum(v>sum(R0["s20gs"][s][0] for s in PER) for v in tot)}')
os.environ['CURVES']='r83:Pqs20gs'; os.environ['CURVEJOBS']=BT0+'/r83/jobs.txt'; sys.path.insert(0,S0+'/r65'); os.chdir(S0+'/r65')
from t66 import *; import l, combo54 as cb
z=np.load(S0+'/r69/c2.npz'); C2=(z['E']+z['H'])/2; A0=int((np.datetime64('2024-02-25')-o.day[0]).astype(int)); uo=o.top(60); Co=(ls3(o,score(o),uo)+ls3(o,l.flow(10),uo))/2; PA=sh+A0; W=fb.cut(C2); W[PA:]=0; Wo=l.cut(Co); L=min(o.D,p.D-sh)
for i,n in enumerate(onm):
    if MAP[n]: W[PA:sh+L,IDX[MAP[n]]]+=Wo[A0:L,i]
B4=r4of(p,W)
def series(k,g):   # signals first compounded within the day at their size, then averaged over the periods that cover it (as in scripts/r80/pay.py)
    out={}
    for (s,off,t,x) in cv:
        i=(t-p.t0)//H4-1; ok=(i>=0)&(i<p.D*6); d=(t[ok]-1)//86400000; y=k*x[ok]+g*B4[i[ok]]
        for q in np.unique(d): out.setdefault(int(q),[]).append(np.prod(1+y[d==q])-1)
    ds=np.array(sorted(out)); return ds,np.array([np.mean(out[q]) for q in ds])
dd=lambda r:(1-np.cumprod(1+r)/np.maximum.accumulate(np.r_[1,np.cumprod(1+r)])[1:]).max()*100; w55=lambda r:min(np.prod(1+r[i:i+55])-1 for i in range(len(r)-54))*100
cv=cb.curves(); f20=cv; d20,sg=series(.7,0); APR=np.datetime64('2020-04-01').astype('datetime64[D]').astype(int)
print(f'\nsinyaller canlı büyüklükte, {len(d20)} gün: toplam {sg.sum()*100:+.1f} puan, günlük {sg.mean()*100:+.3f} (t {sg.mean()/sg.std(ddof=1)*len(sg)**.5:+.1f}), düşüş %{dd(sg):.1f}; Mart {sg[d20<APR].sum()*100:+.1f}, Nisan–Aralık {sg[d20>=APR].sum()*100:+.1f}')
print('\nB) BUGÜNKÜ 0,7 + 0,5 ↔ EŞİT RİSK 0,45 + 0,65, Nisan–Aralık 2020'); q=d20>=APR; now=series(.7,.5)[1][q]; new=series(.45,.65)[1][q]; bas=series(0,1)[1][q]
def cmp(a,b,lab): print(f'  {lab:28} günlük ort {a.mean()*100:+.3f} ↔ {b.mean()*100:+.3f} · sapma {a.std()*100:.2f} ↔ {b.std()*100:.2f} · düşüş {dd(a):.1f} ↔ {dd(b):.1f} · kötü 55 gün {w55(a):.1f} ↔ {w55(b):.1f} · Sharpe {a.mean()/a.std()*365**.5:.2f} ↔ {b.mean()/b.std()*365**.5:.2f}   (yeni ↔ bugünkü)')
cmp(new,now,'olduğu gibi'); h=bas.mean()/2; cmp(new-.65*h,now-.5*h,'sepetin kazancı yarıya')
ok=[new.std()<=.9*now.std(),dd(new)<dd(now),w55(new)>w55(now),new.mean()>=now.mean()]; a,b=new-.65*h,now-.5*h; ok.append(a.std()<=.9*b.std() and dd(a)<dd(b) and w55(a)>w55(b) and a.mean()>=b.mean()-1e-4)
os.environ['CURVES']='r80:Pqs20gs'; del os.environ['CURVEJOBS']; cv=cb.curves(); d1,n1=series(.7,.5); _,e1=series(.45,.65); N=np.r_[now,n1]; E=np.r_[new,e1]; dy=np.r_[d20[q],d1]; print(); cmp(E,N,f'2020–2026, {len(N)} gün')
x=E*N.std()/E.std()-N; t=lambda v:v.mean()/v.std(ddof=1)*len(v)**.5; mid=np.datetime64('2024-01-01').astype('datetime64[D]').astype(int); f=[x[dy<np.datetime64('2021-01-01').astype('datetime64[D]').astype(int)].mean(),x[(dy>=np.datetime64('2021-01-01').astype('datetime64[D]').astype(int))&(dy<mid)].mean(),x[dy>=mid].mean()]
print(f'  aynı oynaklıkta fark: t {t(x):+.2f} · 2020 {f[0]*36500:+.1f}/yıl · 2021–23 {f[1]*36500:+.1f} · 2024–26 {f[2]*36500:+.1f}'); ok.append(E.mean()>=N.mean() and t(x)>=3 and min(f)>0)
print('  şartlar 1–6:',' '.join('geçti' if v else 'KALDI' for v in ok),'→',('GEÇTİ' if all(ok) else 'KALDI'))
