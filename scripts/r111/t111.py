# Research 111: a small BTC LONG beside today's bot (0.45 x signals + 0.65 x basket), only while BTC stands above its price of 20 days ago. Rule: bt/r41/hipotez111.md
# usage: SCRATCH=<scratchpad> python3 -W ignore t111.py dene   (made-up prices with a known answer)
#        SCRATCH=<scratchpad> python3 -W ignore t111.py        (the result)
import os,sys; ARG=sys.argv[1:]; sys.path.insert(0,'/home/user/bot-brain/scripts/r97'); os.environ['SCRATCH']
from pay100 import *
import xs54; from okx54 import ls3 as LS,score as SC_
q=xs54.P('panel_spot.npz'); q.names=np.array([str(x) for x in q.names]); Bq=r4of(q,LS(q,SC_(q),q.top(60)))
def fresh():
    os.environ['CURVES']='r108:Nqs20gsu60'; os.environ['CURVEJOBS']=S0+'/bt/s108_jobs7.txt'; R=[]
    for s,off,t,x in cb.curves():
        i=(t-q.t0)//H4-1; ok=(i>=0)&(i<q.D*6); assert ok.all(),s; R.append(((t-1)//86400000,x,i))
    return R
G=fresh(); F20=load('r83:Pqs20gs',S0+'/bt/r83/jobs.txt'); d20=series(F20,1,0)[0]; q20=d20>=dn('2020-04-01'); dG=series(G,1,0,Bq)[0]; assert len(dG)==671 and q20.sum()==275 and len(ds)==2160,(len(dG),q20.sum(),len(ds))
D=np.r_[dG,d20[q20],ds]; nG=len(dG); YR=D.astype('datetime64[D]').astype('datetime64[Y]').astype(int)+1970
def kol(P_,w,N,late=0,cost=cb.COST,on=False,coins=('BTC',),fund=0.):   # 4-hourly returns of the side: w of the equity, spread over the coins, while each stands above its own price of N days ago
    W=np.zeros((P_.D,P_.N))
    for c in coins:
        j=list(P_.names).index(c); C=P_.Cd[:,j]; up=np.zeros(P_.D,bool); up[N:]=C[N:]>C[:-N]
        if on: up[:]=np.isfinite(C)
        if late: up=np.r_[np.zeros(late,bool),up[:-late]]
        W[:,j]=np.where(up,w/len(coins),0)
    r=r4of(P_,W,cost); g=W.sum(1); r[6:]-=np.repeat(g[:-1],6)[:len(r)-6]*fund/6; return r,g>0
def days(hq,hp):   # the bot with the side: each calendar day once, the fresh years first
    return np.r_[series(G,.45,1,.65*Bq+hq)[1],series(F20,.45,1,.65*B4+hp)[1][q20],series(U,.45,1,.65*B4+hp)[1]]
Z=days(0*Bq,0*B4)
def alone(hq,hp): return np.r_[series(G,0,1,hq)[1],series(F20,0,1,hp)[1][q20],series(U,0,1,hp)[1]]
def alfa(h,b,lag=5):   # intercept of h on b, with the t of Newey and West
    X=np.c_[np.ones(len(b)),b]; k=np.linalg.solve(X.T@X,X.T@h); e=h-X@k; u=X*e[:,None]; M=u.T@u
    for l in range(1,lag+1): g=u[l:].T@u[:-l]; M+=(1-l/(lag+1))*(g+g.T)
    V=np.linalg.inv(X.T@X)@M@np.linalg.inv(X.T@X); return k[0],k[0]/V[0,0]**.5,k[1]
both=lambda w,N,**o:(kol(q,w,N,fund=3e-4,**o)[0],kol(p,w,N,**o)[0])
if ARG[:1]==['dene']:
    # a price that rises 0.1% every day: the side must earn w x 0.1% a day less the cost of the daily drift; then random walks: t(alfa) must be a standard normal number
    j=list(p.names).index('BTC'); C0,C40=p.Cd[:,j].copy(),p.C4[:,j].copy(); F0=p.F4[:,j].copy(); n=len(C40); p.F4[:,j]=0
    p.C4[:,j]=100*1.001**(np.arange(1,n+1)/6); p.Cd[:,j]=100*1.001**np.arange(1,p.D+1); r,on=kol(p,.15,20); x=np.array([np.prod(1+r[6*d:6*d+6])-1 for d in range(30,p.D-2)]); print(f'her gün +%0,1: kol günde {x.mean()*1e4:.4f} bp (beklenen {.15*10-8*.15*.001*.85:.4f}), açık gün payı {on[30:].mean():.3f}')
    p.C4[:,j]=100*.999**(np.arange(1,n+1)/6); p.Cd[:,j]=100*.999**np.arange(1,p.D+1); r,on=kol(p,.15,20); print(f'her gün −%0,1: kol {np.abs(r[180:]).max():.1e}, açık {on[30:].sum()} gün')
    rg=np.random.default_rng(1); T=[]
    for k in range(200):
        s4=rg.standard_t(4,n)*.03/6**.5/2**.5; c=100*np.exp(np.cumsum(s4-s4.mean()*0-.5*(.03/6**.5)**2)); p.C4[:,j]=c; p.Cd[:,j]=c[5::6][:p.D]; h=series(U,0,1,kol(p,.15,20,cost=0)[0])[1]; T.append(alfa(h,Z[-len(ds):])[1])
    T=np.array(T); print(f'200 rastgele yürüyüş: t(alfa) ort {T.mean():+.2f}, sapma {T.std():.2f}, |t| ≥ 3 olan {np.mean(np.abs(T)>=3)*100:.1f}%'); sys.exit()
def line(lab,h,m):
    a,t,b=alfa(h,Z); x=m*Z.std()/m.std()-Z; f=slice(0,nG); k=slice(nG,None); dk=D[k]
    print(f'{lab:26} alfa {a*5500:+.2f} t {t:+.2f} (bağ {b:+.3f}) · taze {alfa(h[f],Z[f])[0]*5500:+.2f} (t {alfa(h[f],Z[f])[1]:+.1f}) · kazanç {(m-Z).mean()*5500:+.2f} · Sharpe {sh55(m):.2f} · eşit oynaklık {x.mean()*5500:+.2f} (t {tt(x):+.1f}) · sapma {m.std()/Z.std():.3f} · düşüş taze {dd(m[f]):.1f} bilinen {dd(m[k]):.1f} · kötü 55 gün {w55(D[f],m[f]):.1f} / {w55(dk,m[k]):.1f} · kötü gün {m[f].min()*100:.1f} / {m[k].min()*100:.1f}',flush=True); return a,t
f,k=slice(0,nG),slice(nG,None)
print(f'{len(D)} gün ({nG} taze) · bot: Sharpe {sh55(Z):.2f} (taze {sh55(Z[f]):.2f}), 55 günde {Z.mean()*5500:+.2f}, sapma {Z.std()*100:.3f}, düşüş {dd(Z[f]):.1f} / {dd(Z[k]):.1f}, kötü 55 gün {w55(D[f],Z[f]):.1f} / {w55(D[k],Z[k]):.1f}, kötü gün {Z[f].min()*100:.2f} / {Z[k].min()*100:.2f}')
hq,hp=both(.15,20); h=alone(hq,hp); m=days(hq,hp); a,t=line('ADAY 0,15 · 20 gün',h,m); print(f'  kolun kendisi: Sharpe {sh55(h):+.2f}, 55 günde {h.mean()*5500:+.2f}, botla ilişkisi {np.corrcoef(h,Z)[0,1]:+.2f}')
for P_,lab in ((q,'2018–2019'),(p,'2020 →')): on=kol(P_,.15,20)[1][30:]; print(f'  {lab}: günlerin %{on.mean()*100:.0f}\'inde açık, yılda {np.abs(np.diff(on.astype(int))).sum()/2/len(on)*365:.0f} kez açılıp kapanıyor')
nb={}
for N in (10,15,28,40,60): x=both(.15,N); nb[f'{N} gün']=line(f'komşu {N} gün',alone(*x),days(*x))
for w in (.10,.20,.30): x=both(w,20); nb[f'boy {w}']=line(f'komşu boy {w:.2f}',alone(*x),days(*x))
x=both(.15,20,coins=('BTC','ETH')); nb['BTC+ETH']=line('komşu BTC + ETH',alone(*x),days(*x)); x=both(.15,20,late=1); nb['bir gün geç']=line('komşu bir gün geç',alone(*x),days(*x)); x=both(.15,20,cost=2*cb.COST); nb['iki kat masraf']=line('komşu iki kat masraf',alone(*x),days(*x))
x=both(.15,20,on=True); line('bilgi: hep açık',alone(*x),days(*x))
A=(D>=dn('2021-01-01'))&(D<dn('2024-01-01')); B=D>=dn('2024-01-01'); ye=[(int(Y),alfa(h[YR!=Y],Z[YR!=Y])[1]) for Y in np.unique(YR)]
print('yıl yıl, kolun katkısı (puan) ↔ bot:',' · '.join(f'{Y} {(m-Z)[YR==Y].sum()*100:+.1f} ↔ {Z[YR==Y].sum()*100:+.1f}' for Y in np.unique(YR)))
c=[('1 t(alfa) ≥ 3',t>=3,f'{t:+.2f}'),('2 taze günlerde artı',alfa(h[f],Z[f])[0]>0 and sh55(m[f])>=sh55(Z[f]),f'{alfa(h[f],Z[f])[0]*5500:+.2f}, Sharpe {sh55(Z[f]):.2f} → {sh55(m[f]):.2f}'),('3 iki yarı',alfa(h[A],Z[A])[0]>0 and alfa(h[B],Z[B])[0]>0,f'{alfa(h[A],Z[A])[0]*5500:+.2f} / {alfa(h[B],Z[B])[0]*5500:+.2f}'),
   ('4 risk artmıyor',m.std()<=Z.std() and all(dd(m[s])<=dd(Z[s])+.5 and w55(D[s],m[s])>=w55(D[s],Z[s]) and m[s].min()>=Z[s].min()-.003 for s in (f,k)),''),('5 ortalama ≥ +0,3',(m-Z).mean()*5500>=.3,f'{(m-Z).mean()*5500:+.2f}'),
   ('6 komşular',sum(v[1]>=2 for v in nb.values())>=9 and all(v[0]>0 for v in nb.values()),f't ≥ 2 olan {sum(v[1]>=2 for v in nb.values())}/11, en küçük alfa {min(v[0] for v in nb.values())*5500:+.2f}'),('7 bir yıla bağlı değil',min(v for _,v in ye)>=2,' '.join(f'{Y}:{v:+.1f}' for Y,v in ye))]
print(); [print(f'  şart {n}: {"geçti" if v else "KALDI"} {s}') for n,v,s in c]; print('→','GEÇTİ' if all(v for _,v,_ in c) else 'KALDI')
