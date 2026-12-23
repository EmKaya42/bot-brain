# Research 69: what picking the best of 158 formulas would have given; luck-corrected Sharpe of the basket (Bailey & Lopez de Prado 2014)
import os,sys; os.environ.setdefault('SCRATCH','/tmp/claude-0/s/472949100093/scratchpad'); W9=os.environ['SCRATCH']+'/r69/'
import numpy as np; from statistics import NormalDist; nd=NormalDist()
day=np.load(W9+'close.npz')['day']; R={}
for k in range(3):
    z=np.load(W9+f'zoo_{k}.npz'); R.update({n:z[n] for n in z.files})
last=max(np.flatnonzero(R['H*'])); a=np.datetime64('2020-04-01'); m=np.datetime64('2023-01-01'); q1=(day>=a)&(day<m); q2=(day>=m)&(np.arange(len(day))<=last); qa=q1|q2
sh=lambda x:x.mean()/x.std()*365**.5; T={n:(sh(r[q1]),sh(r[q2]),sh(r[qa])) for n,r in R.items()}
for n in ('E*','H*'): print(n,'hızlı hesap: tasarım %+.2f sınav %+.2f bütün %+.2f'%T[n])
F=[n for n in R if not n.endswith('*')]; o=sorted(F,key=lambda n:-abs(T[n][0]))
print('tasarımda en iyi 10 (yön tasarımdan):'); g=[]
for n in o[:10]: s=np.sign(T[n][0]); g.append(s*T[n][1]); print(f'  {n:7} {"yüksek" if s>0 else "düşük "} LONG  tasarım {s*T[n][0]:+.2f} → sınav {s*T[n][1]:+.2f}')
print(f'  ortalama: tasarım {np.mean([abs(T[n][0]) for n in o[:10]]):.2f} → sınav {np.mean(g):.2f} (medyan {np.median(g):.2f})'); al=[np.sign(T[n][0])*T[n][1] for n in F]; print(f'158 formülün hepsi, yön tasarımdan: sınav ortalama {np.mean(al):+.2f}, ≥1.0 olan {sum(x>=1 for x in al)}, eksi {sum(x<0 for x in al)}')
x=np.stack([R[n][qa] for n in F]); ev=np.linalg.eigvalsh(np.corrcoef(x)); neff=ev.sum()**2/(ev**2).sum(); print('birbirinden bağımsız sayılan fikir ~%.0f'%neff)
r2=(R['E*']+R['H*'])[qa]/2; n=len(r2); sr=r2.mean()/r2.std(); g3=((r2-r2.mean())**3).mean()/r2.std()**3; g4=((r2-r2.mean())**4).mean()/r2.std()**4; sd=((1-g3*sr+(g4-1)/4*sr**2)/(n-1))**.5
psr=nd.cdf(sr/sd); print(f'sepet (C2): Sharpe {sr*365**.5:.2f}, {n} gün, çarpıklık {g3:+.2f}, basıklık {g4:.1f} · şansa karşı z {sr/sd:.1f}')
v0=1/n; ve=np.var([T[k][2]/365**.5 for k in F])
for N in (50,200,1000,5000):
    for nm_,v in (('kurallar gerçekte boşsa',v0),('denenenlerin gerçek dağılımı',ve)):
        s0=v**.5*((1-.5772)*nd.inv_cdf(1-1/N)+.5772*nd.inv_cdf(1-1/(N*np.e))); print(f'   {N:5} deneme · {nm_:30} beklenen en iyi Sharpe {s0*365**.5:.2f} → gerçek olma olasılığı %{nd.cdf((sr-s0)/sd)*100:.1f}')
r3=r2[-(q2.sum()):]; print('sadece sınav (2023+) Sharpe %.2f'%sh(r3)); y=(1.645/ (sh(r3)))**2; print(f'canlıda %95 güvenle "gerçek" demek için gereken süre: sınav Sharpe\'ı doğruysa {y:.1f} yıl; yarısıysa {4*y:.1f} yıl')
