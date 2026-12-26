# Research 100: shares of the two sides with the signals the live bot really has (60 most traded coins of the last 24 hours) and the repaired basket. Rule: bt/r41/hipotez100.md
# 0.45 x signals + 0.65 x basket (new) against 0.7 + 0.5 (until 26 Dec 2026). usage: SCRATCH=<scratchpad> python3 -W ignore pay100.py
import os,sys; os.environ.setdefault('SCRATCH','/tmp/claude-0/s/472949100093/scratchpad'); S0=os.environ['SCRATCH']; J=S0+'/bt/r99_jobs7.txt'; os.environ['CURVES']='r99:Pqs20gsu60'; os.environ['CURVEJOBS']=J; sys.path.insert(0,S0+'/r65'); os.chdir(S0+'/r65')
from t66 import *; import l, combo54 as cb
z=np.load(S0+'/r69/c2.npz'); C2=(z['E']+z['H'])/2; A0=int((np.datetime64('2024-02-25')-o.day[0]).astype(int)); uo=o.top(60); Co=(ls3(o,score(o),uo)+ls3(o,l.flow(10),uo))/2; PA=sh+A0; W=fb.cut(C2); W[PA:]=0; Wo=l.cut(Co); L=min(o.D,p.D-sh)
for i,n in enumerate(onm):
    if MAP[n]: W[PA:sh+L,IDX[MAP[n]]]+=Wo[A0:L,i]
B4=r4of(p,W); B4x=r4of(p,W,cb.COST+1e-3); dn=lambda s:int(np.datetime64(s).astype('datetime64[D]').astype(int))
def load(curves,jobs):
    os.environ['CURVES']=curves
    if jobs: os.environ['CURVEJOBS']=jobs
    else: os.environ.pop('CURVEJOBS',None)
    R=[]
    for s,off,t,x in cb.curves():
        i=(t-p.t0)//H4-1; ok=(i>=0)&(i<p.D*6)
        if ok.mean()>=.95: R.append(((t[ok]-1)//86400000,x[ok],i[ok]))
    return R
def series(cv,k,g,b=B4):   # each calendar day once: compounded within the day, averaged over the periods that cover it
    out={}
    for d,x,i in cv:
        y=k*x+g*b[i]
        for q in np.unique(d): out.setdefault(int(q),[]).append(np.prod(1+y[d==q])-1)
    ds=np.array(sorted(out)); return ds,np.array([np.mean(out[q]) for q in ds])
dd=lambda r:(1-np.cumprod(1+r)/np.maximum.accumulate(np.r_[1,np.cumprod(1+r)])[1:]).max()*100
def parts(ds,r): return [v for v in np.split(r,np.flatnonzero(np.diff(ds)!=1)+1)]
def w55(ds,r): return min(np.prod(1+v[i:i+55])-1 for v in parts(ds,r) for i in range(len(v)-54))*100
sh55=lambda r:r.mean()/r.std()*365**.5; tt=lambda v:v.mean()/v.std(ddof=1)*len(v)**.5
def show(ds,a,b,lab): print(f'  {lab:34} 55 günde {a.mean()*5500:+.2f} ↔ {b.mean()*5500:+.2f} · sapma {a.std()*100:.2f} ↔ {b.std()*100:.2f} · Sharpe {sh55(a):.2f} ↔ {sh55(b):.2f} · düşüş {dd(a):.1f} ↔ {dd(b):.1f} · kötü 55 gün {w55(ds,a):.1f} ↔ {w55(ds,b):.1f} · kötü gün {a.min()*100:.1f} ↔ {b.min()*100:.1f}')
U=load('r99:Pqs20gsu60',J); ds,now=series(U,.7,.5); new=series(U,.45,.65)[1]; sig=series(U,1,0)[1]; bas=series(U,0,1)[1]
if __name__=='__main__':
    print(f'{len(ds)} gün · sinyal (1,0 büyüklükte) 55 günde {sig.mean()*5500:+.2f}, sapma {sig.std()*100:.2f}, Sharpe {sh55(sig):.2f}, düşüş {dd(sig):.1f} · sepet (brüt 1) {bas.mean()*5500:+.2f}, {bas.std()*100:.2f}, {sh55(bas):.2f}, {dd(bas):.1f} · ilişki {np.corrcoef(sig,bas)[0,1]:+.2f}')
    print('yeni pay 0,45 + 0,65 ↔ bugünkü 0,7 + 0,5'); show(ds,new,now,'bütün günler')
    A,B,C=dn('2023-01-01'),dn('2024-04-01'),dn('2026-06-18'); P={'2021–22':ds<A,'2023 – Mar 24':(ds>=A)&(ds<B),'Nis 24 – Haz 26':(ds>=B)&(ds<C),'yeni günler (18 Haz 26 →)':ds>=C}
    for k,q in P.items(): show(ds[q],new[q],now[q],k)
    half=np.arange(len(ds))<len(ds)//2; F=load('r83:Pqs20gs',S0+'/bt/r83/jobs.txt'); d0,n0=series(F,.7,.5); e0=series(F,.45,.65)[1]; q0=d0>=dn('2020-04-01'); d0,n0,e0=d0[q0],n0[q0],e0[q0]; show(d0,e0,n0,'Nisan–Aralık 2020 (dar)')
    N=np.r_[n0,now]; E=np.r_[e0,new]; x=E*N.std()/E.std()-N; y=new*now.std()/new.std()-now
    N8=load('r88:Pqs20gs',None); d8,s8=series(N8,1,0); m8=s8.mean(); s1=sig.mean()   # what the signals earned on the narrow lists
    c=[]; c.append(('1 sapma',new.std()<=.9*now.std(),f'{new.std()/now.std():.2f}')); c.append(('2 düşüş, 55 gün, gün',dd(new)<dd(now) and w55(ds,new)>w55(ds,now) and new.min()>=now.min(),'')); c.append(('3 ortalama',new.mean()>=now.mean(),f'{(new-now).mean()*5500:+.2f}'))
    c.append(('4 t ve yarılar',tt(x)>=3 and y[half].mean()>0 and y[~half].mean()>0,f't {tt(x):+.2f} (2021+ tek {tt(y):+.2f}), yarılar {y[half].mean()*5500:+.2f} / {y[~half].mean()*5500:+.2f}'))
    q=P['yeni günler (18 Haz 26 →)']; c.append(('5 yeni günler',new[q].mean()*5500>=now[q].mean()*5500-.5 and dd(new[q])<=dd(now[q])+1,f'{(new[q]-now[q]).mean()*5500:+.2f}, düşüş {dd(new[q]):.1f} ↔ {dd(now[q]):.1f}'))
    h=bas.mean()/2; a,b=new-.65*h,now-.5*h; show(ds,a,b,'sepetin kazancı yarıya'); c.append(('6 sepet yarıya',a.std()<b.std() and dd(a)<dd(b) and (a-b).mean()*5500>=-.3,f'{(a-b).mean()*5500:+.2f}'))
    u=m8-s1; a,b=new+.45*u,now+.7*u; show(ds,a,b,f'sinyal dar listedeki kadar ({m8*5500:+.2f})'); c.append(('7 sinyal dar listedeki kadar',(a-b).mean()*5500>=-.3,f'{(a-b).mean()*5500:+.2f}'))
    bx=series(U,0,1,B4x)[1].mean(); dB=bas.mean()-bx; ex=load('r80:Pqs20gsc10',None); ez=load('r80:Pqs20gs',None); dS=series(ez,1,0)[1].mean()-series(ex,1,0)[1].mean(); zero=lambda k,g:10*(k*s1+g*bas.mean())/(k*dS+g*dB); c.append(('8 ek masraf payı',zero(.45,.65)>=zero(.7,.5),f'{zero(.45,.65):.0f} ↔ {zero(.7,.5):.0f} bp'))
    nb=[(.35,.65),(.55,.65),(.45,.5),(.45,.8)]; ok=[]
    for k,g in nb: r=series(U,k,g)[1]; show(ds,r,now,f'komşu {k:.2f} + {g:.2f}'); ok.append(sh55(r)>sh55(now) and dd(r)<=dd(now))
    c.append(('9 komşular',all(ok),f'{sum(ok)}/4')); print(); [print(f'  şart {n}: {"geçti" if v else "KALDI"} {t}') for n,v,t in c]; print('→','GEÇTİ' if all(v for _,v,_ in c) else 'KALDI')
    yr=ds.astype('datetime64[D]').astype('datetime64[Y]').astype(int)+1970; print('yıl yıl, yeni ↔ bugünkü (sinyal 0,7 / sepet 0,5):',' · '.join(f'{Y} {new[yr==Y].sum()*100:+.1f} ↔ {now[yr==Y].sum()*100:+.1f} ({.7*sig[yr==Y].sum()*100:+.1f} / {.5*bas[yr==Y].sum()*100:+.1f})' for Y in np.unique(yr)))
