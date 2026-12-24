# Research 80, item 4: how much of the basket's (and the whole bot's) result can come from having tried many rules and kept the best?
# Rebuilds the daily results of the basket rules tried in Research 54–73 (price range, momentum, flow, mixes, weak signals, neighbours), then
# deflated Sharpe (Bailey & López de Prado 2014) and the probability of overfitting by CSCV (Bailey et al. 2015: 16 blocks, 12,870 halves).
# usage: SCRATCH=<scratchpad> python3 deneme_sepet.py [folder:variant of the signal curves, default r79:Pqs20gsm30]
import os,sys,time,itertools; os.environ.setdefault('SCRATCH','/tmp/claude-0/s/472949100093/scratchpad'); os.environ['CURVES']=sys.argv[1] if len(sys.argv)>1 else 'r79:Pqs20gsm30'
sys.path.insert(0,os.environ['SCRATCH']+'/r65'); os.chdir(os.environ['SCRATCH']+'/r65'); t0=time.time()
from t66 import *
from statistics import NormalDist as ND; import math
u=p.top(60); E=score(p); lr=lambda n:fb.win(p.lr,n); T=[]; seen=set()
def add(name,sig,N=60,mix=None,**k):   # mix: weights of a second signal, half and half as in the live basket
    W=ls3(p,sig,p.top(N),**k)
    if mix is not None: W=(1-mix[1])*W+mix[1]*ls3(p,mix[0],p.top(N),**k)
    T.append((name,cut(W)))
F=fb.flow
add('E canlı fiyat gücü',E); add('C2 canlı',E,mix=(F(10),.5))
for n in (5,10,20,40,60,90,120): add(f'aralık {n}',rngs(p,n))                                             # Research 54: one window
for a in ((10,20,40),(40,60,90),(20,60,120)): add(f'aralık {a}',sum(rngs(p,x) for x in a)/3)
for n in (5,10,20,30,60,90,120,180): add(f'momentum {n}',lr(n)); 
for n in (20,60): add(f'momentum/oynaklık {n}',lr(n)/p.vol)
for n in (1,3,5): add(f'geri dönüş {n}',-lr(n))
for n in (3,7,30): add(f'fonlama {n}',-fb.win(p.Fd,n))
add('düşük oynaklık',-p.vol); add('ilgi',-(np.log(np.maximum(fb.win(p.Vd,3)/3,1))-np.log(np.maximum(p.v30,1)))); pos=(p.lr>0).astype(float)
for n in (20,60): add(f'artı gün payı {n}',fb.win(pos,n))
mk=np.nanmean(np.where(u,p.lr,np.nan),1)[:,None]
for n in (20,30,60): add(f'arındırılmış momentum {n}',fb.win(np.where(np.isfinite(mk),p.lr-mk*np.ones(p.N),0),n)/p.vol)
for N in (30,40,50,80,100,120): add(f'E N{N}',E,N=N)
for q_ in (.1,.15,.25,.3): add(f'E q{q_}',E,q=q_)
for H in (1,2,3,7,10): add(f'E H{H}',E,H=H)
for v in (.01,.05,.2): add(f'E vf{v}',E,vf=v)
for n in (3,5,10,20,40): add(f'akış {n}',F(n))                                                                # Research 58
add('akış değişimi',F(5)-F(60))
for N in (30,40,80,100): add(f'akış10 N{N}',F(10),N=N)
for q_ in (.1,.3): add(f'akış10 q{q_}',F(10),q=q_)
for H in (1,3,10): add(f'akış10 H{H}',F(10),H=H)
R_={n:fb.win(p.lr,n) for n in (5,10,20)}
for n in (5,10,20): add(f'akış {n} getiriden arındırılmış',fb.resid(F(n),u,R_[n],p.v30,p.vol))
for n in (3,5,20,40): add(f'C2 akış {n}',E,mix=(F(n),.5))
for w in (.25,.35,.65,.75): add(f'C2 pay {w}',E,mix=(F(10),w))
for N in (30,40,80,100): add(f'C2 N{N}',E,N=N,mix=(F(10),.5))
for q_ in (.1,.15,.25,.3): add(f'C2 q{q_}',E,q=q_,mix=(F(10),.5))
for H in (1,3,7,10): add(f'C2 H{H}',E,H=H,mix=(F(10),.5))
for n in (10,20): add(f'birleşik sıra E+akış{n}',fb.comb(u,E,F(n)))
for k,G in SG.items(): add(f'zayıf {k}',G)                                                                    # Research 65–67
Z=comp(u); add('zayıfların toplamı',Z); add('C2 + toplam',E,mix=(Z,1/3))
for k in ('fonlama','MAX','1 yıl','arz'): add(f'E + {k}',E,mix=(SG[k],1/3))
print(len(T),'kural kuruldu',round(time.time()-t0),'sn',flush=True)
X=np.array([sim(p,W)[0] for _,W in T]); nm_=[n for n,_ in T]; print('günlük sonuçlar',round(time.time()-t0),'sn',flush=True)
a=int((np.datetime64('2020-07-01')-p.day[0]).astype(int)); X=X[:,a:fb.LAST+1]; day=p.day[a:fb.LAST+1]; ok=X.std(1)>0; X=X[ok]; nm_=[n for n,o_ in zip(nm_,ok) if o_]
Sd=X.mean(1)/X.std(1,ddof=1); iC=nm_.index('C2 canlı'); iE=nm_.index('E canlı fiyat gücü')
def dsr(x,sds,N):   # x: daily results of the chosen rule, sds: daily Sharpes of the trials, N: number of trials
    s=x.mean()/x.std(ddof=1); g=.5772156649; v=np.std(sds,ddof=1); s0=v*((1-g)*ND().inv_cdf(1-1/N)+g*ND().inv_cdf(1-1/(N*math.e))); z=(x-x.mean())/x.std(); k3=(z**3).mean(); k4=(z**4).mean()
    return ND().cdf((s-s0)*math.sqrt(len(x)-1)/math.sqrt(1-k3*s+(k4-1)/4*s*s)),s0*365**.5
def neff(X):   # independent trials: 1 + (N-1)(1 - mean correlation)
    c=np.corrcoef(X); n=len(c); r=(c.sum()-n)/(n*(n-1)); return 1+(n-1)*(1-r),r
Ne,rho=neff(X); print(f'\n{len(X)} kural, {day[0]} → {day[-1]} · yıllık Sharpe: canlı {Sd[iC]*365**.5:.2f} (sıra {(Sd>Sd[iC]).sum()+1}), fiyat gücü {Sd[iE]*365**.5:.2f} (sıra {(Sd>Sd[iE]).sum()+1}), en iyi {nm_[int(Sd.argmax())]} {Sd.max()*365**.5:.2f} · ortalama {Sd.mean()*365**.5:.2f} sapma {Sd.std(ddof=1)*365**.5:.2f} · ort korelasyon {rho:.2f}, bağımsız sayılan {Ne:.0f}')
for lab,q in (('bütün geçmiş',day>=day[0]),('2023 →',day>=np.datetime64('2023-01-01'))):
    s_=X[:,q].mean(1)/X[:,q].std(1,ddof=1)
    for n,i in (('canlı (C2)',iC),('fiyat gücü (E)',iE)): print(f'  {lab:13} {n:15}',' · '.join(f'{N:.0f} deneme: DSR {a_:.3f} (şansın getireceği en iyi Sharpe {b_:.2f})' for N in (Ne,len(X),250,1000) for a_,b_ in [dsr(X[i,q],s_,N)]))
def cscv(X,S=16):
    n=X.shape[1]//S*S; B=X[:,:n].reshape(len(X),S,-1); m=B.sum(2); m2=(B**2).sum(2); L=B.shape[2]*S//2; out=[]; pick=[]
    for c in itertools.combinations(range(S),S//2):
        c=np.array(c); d=np.setdiff1d(np.arange(S),c); f=lambda j:(m[:,j].sum(1)/L)/np.sqrt(np.maximum(m2[:,j].sum(1)/L-(m[:,j].sum(1)/L)**2,1e-18)); i=int(f(c).argmax()); o_=f(d); out.append((o_<=o_[i]).mean()); pick.append((i,f(c)[i],o_[i]))
    w=np.array(out); return (w<=.5).mean(),pick
pb,pick=cscv(X); from collections import Counter
print(f'  PBO (en iyi seçilen öbür yarıda ortancanın altında kalma olasılığı): {pb:.2f} · seçilenin Sharpe\'ı {np.mean([x[1] for x in pick])*365**.5:.2f} → öbür yarıda {np.mean([x[2] for x in pick])*365**.5:.2f} · en çok seçilenler',', '.join(f'{nm_[i]} %{c/len(pick)*100:.0f}' for i,c in Counter(x[0] for x in pick).most_common(4)))
np.savez(os.environ['SCRATCH']+'/r80_sepet.npz',X=X,names=np.array(nm_),day=day.astype('datetime64[D]').astype(int)); W4={n:cut(W) for n,W in T}
import combo54 as cb; cv=cb.curves()   # the whole bot: 0.7 x the live signals + 0.5 x each basket rule, on the days of the 43 periods
def mixdays(b4):
    D={}
    for s,off,t,x in cv:
        i=(t-p.t0)//H4-1; k=(i>=0)&(i<p.D*6)
        if k.mean()<.95: continue
        y=.7*x[k]+.5*b4[i[k]]; d=(t[k]-1)//86400000
        for q in np.unique(d): D.setdefault(int(q),[]).append(np.prod(1+y[d==q])-1)
    return np.array([np.mean(D[k]) for k in sorted(D)])
M=np.array([mixdays(r4of(p,W4[n])) for n in nm_]); np.savez(os.environ['SCRATCH']+'/r80_karma.npz',M=M,names=np.array(nm_)); s_=M.mean(1)/M.std(1,ddof=1); Nm,rm=neff(M)
print(f'\nbütün bot, 43 dönemin {M.shape[1]} günü (Binance verisi): canlı Sharpe {s_[iC]*365**.5:.2f} (sıra {(s_>s_[iC]).sum()+1}/{len(M)}), en iyi {nm_[int(s_.argmax())]} {s_.max()*365**.5:.2f}, ortalama {s_.mean()*365**.5:.2f} sapma {s_.std(ddof=1)*365**.5:.2f}, korelasyon {rm:.2f}')
print('  ',' · '.join(f'{N:.0f} deneme: DSR {a_:.3f} (şans {b_:.2f})' for N in (Nm,len(M),250,1000) for a_,b_ in [dsr(M[iC],s_,N)])); print(round(time.time()-t0),'sn')
