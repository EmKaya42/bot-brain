# Research 108: both sides of the bot on the never opened years 2018-2019 (dollar candles from Binance spot) and the question of the shares. Rule: bt/r41/hipotez108.md
# usage: SCRATCH=<scratchpad> python3 -W ignore t108.py [variant of the signals, default Nqs20gsu60]
import os,sys; ARG=sys.argv[1:]; sys.path.insert(0,'/home/user/bot-brain/scripts/r97'); os.environ['SCRATCH']
from pay100 import *
import xs54; from okx54 import ls3 as LS,score as SC_
V=ARG[0] if ARG else 'Nqs20gsu60'
q=xs54.P('panel_spot.npz'); q.names=np.array([str(x) for x in q.names]); Wq=LS(q,SC_(q),q.top(60)); Bq=r4of(q,Wq)
def fresh(curves):
    os.environ['CURVES']=curves; os.environ['CURVEJOBS']=S0+'/bt/s108_jobs7.txt'; R=[]
    for s,off,t,x in cb.curves():
        i=(t-q.t0)//H4-1; ok=(i>=0)&(i<q.D*6); assert ok.all(),s; R.append(((t-1)//86400000,x,i))
    return R
G=fresh('r108:'+V); f=lambda k,g:series(G,k,g,Bq); dG=f(1,0)[0]; A,Bz=dn('2018-03-01'),dn('2019-12-31'); assert dG[0]==A and dG[-1]==Bz and len(dG)==671,(dG[0],dG[-1],len(dG))
F20=load('r83:Pqs20gs',S0+'/bt/r83/jobs.txt'); d20=series(F20,1,0)[0]; q20=d20>=dn('2020-04-01')
yr=lambda d:d.astype('datetime64[D]').astype('datetime64[Y]').astype(int)+1970; Y=yr(dG)
def one(lab,r): print(f'  {lab:32} Sharpe {sh55(r):+.2f} (± {(365/len(r))**.5:.2f}) · 55 günde {r.mean()*5500:+.2f} · düşüş {dd(r):.1f} · kötü 55 gün {w55(dG,r):.1f} · kötü gün {r.min()*100:.1f} · 2018 {r[Y==2018].sum()*100:+.1f} · 2019 {r[Y==2019].sum()*100:+.1f} · altı ay '+' '.join(f'{x.sum()*100:+.0f}' for x in np.array_split(r,4)))
print(f'TAZE {len(dG)} gün, {np.datetime64(int(dG[0]),"D")} – {np.datetime64(int(dG[-1]),"D")} · sinyal {V}, sepet yalnız fiyat gücü'); one('sinyaller, canlı boy (0,45)',f(.45,0)[1]); one('sepet, canlı boy (0,65)',f(0,.65)[1]); one('bugünkü bot 0,45 + 0,65',f(.45,.65)[1]); one('aday 0,25 + 0,85',f(.25,.85)[1])
s1,b1=f(1,0)[1],f(0,1)[1]; print(f'  sinyal ↔ sepet ilişkisi {np.corrcoef(s1,b1)[0,1]:+.2f}'); print(f'BİLİNEN 2.160 gün: sinyal Sharpe {sh55(sig):+.2f} · sepet {sh55(bas):+.2f}')
def mix(k,g): return f(k,g)[1],np.r_[series(F20,k,g)[1][q20],series(U,k,g)[1]]
nf,nk=mix(.45,.65); al=lambda a,b:np.r_[a,b]; res={}
for lab,k,g in (('ADAY',.25,.85),('komşu',.35,.77),('komşu',.15,.92)):
    ef,ek=mix(k,g); x=ef*nf.std()/ef.std()-nf; N_,E_=al(nf,nk),al(ef,ek); y=E_*N_.std()/E_.std()-N_; ky=ek*nk.std()/ek.std()-nk
    res[k]=(x.mean(),y.mean(),tt(y)); print(f'{lab} {k:.2f} + {g:.2f}: taze günlerde eşit oynaklıkta {x.mean()*5500:+.2f} puan (t {tt(x):+.2f}) · bilinen {ky.mean()*5500:+.2f} (t {tt(ky):+.2f}) · hepsi {len(N_)} gün {y.mean()*5500:+.2f} (t {tt(y):+.2f}) · gerçek paylarla düşüş taze {dd(ef):.1f} ↔ {dd(nf):.1f}, hepsi {dd(E_):.1f} ↔ {dd(N_):.1f} · kötü gün taze {ef.min()*100:.1f} ↔ {nf.min()*100:.1f}, hepsi {E_.min()*100:.1f} ↔ {N_.min()*100:.1f} · oynama {E_.std()*100:.2f} ↔ {N_.std()*100:.2f}')
    if k==.25: c=[('1 taze günlerde artı',x.mean()>0),('2 hepsinde t ≥ 3',tt(y)>=3),('4 düşüş',dd(ef)<=dd(nf)+1 and dd(E_)<=dd(N_)),('5 sepet tazede Sharpe ≥ 0,5',sh55(b1)>=.5),('6 kötü gün ≤ 1,5 kat',ef.min()>=1.5*nf.min() and E_.min()>=1.5*N_.min())]
c.insert(2,('3 komşular',all(res[k][0]>0 and res[k][1]>0 for k in (.35,.15)))); print(); [print(f'  şart {n}: {"geçti" if v else "KALDI"}') for n,v in c]; print('→','GEÇTİ' if all(v for _,v in c) else 'KALDI')
