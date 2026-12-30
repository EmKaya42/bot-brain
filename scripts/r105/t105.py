# Research 105-107: does the minute inside the quarter hour say more about the buyers than the whole day; good/bad volatility; return earned at the quarter-hour opening
# usage: python3 t105.py guc            only relations and turnover, no profit number
#        python3 t105.py deneme <x>     made-up profit: x bp a day per unit of rank of HQ (x may be 0) is added to the real returns -> the test must see it
#        python3 t105.py sonuc
import sys,numpy as np
from epo import *
from flowlib import *
Z=np.load(SCR_+'/r105/dakika.npz'); A={k:np.nan_to_num(Z[k].astype(float)) for k in Z.files}; has=np.isfinite(Z['Q'])
END=int((np.datetime64('2026-11-29')-p.day[0]).astype(int)); BEG=np.datetime64('2020-07-01'); MID=np.datetime64('2023-09-15'); T=(p.day>=BEG)&(np.arange(p.D)<=END+1)
def need(n): c=win(has.astype(float),n); return c>=n-.5*(n>4)-1e-9 if False else c>=max(1,n-2)      # at most two missing days in the window
def ratio(b,q,n): x=win(2*A[b]-A[q],n)/(win(A[q],n)+1); x[~need(n)|(age<n+1)]=np.nan; x[END+1:]=np.nan; return x
A['Br'],A['Qr']=A['B']-A['B1'],A['Q']-A['Q1']; A['Bn'],A['Qn']=A['B']-A['B5'],A['Q']-A['Q5']
H=lambda n:ratio('B','Q',n); H1=lambda n:ratio('B1','Q1',n); H5=lambda n:ratio('B5','Q5',n); Hr=lambda n:ratio('Br','Qr',n); Hn=lambda n:ratio('Bn','Qn',n)
def rsj(n): x=win(2*A['rvp']-A['rv'],n)/np.maximum(win(A['rv'],n),1e-12); x[~need(n)|(age<n+1)]=np.nan; x[END+1:]=np.nan; return -x
def mq(n): x=win(A['R1'],n); x[~need(n)|(age<n+1)]=np.nan; x[END+1:]=np.nan; return x
def cutE(W): W=W.copy(); W[END+1:]=0; return W
_w={}
def w(name,f,n,N=60,q=.2):
    k=(name,n,N,q)
    if k not in _w: _w[k]=cutE(ls3(p,f(n) if n else score(p),p.top(N),q))
    return _w[k]
R=lambda W:sim(p,W)[0][T]; day=p.day[T]; yr=day.astype('datetime64[Y]').astype(int)+1970
def sh(x): return x.mean()/x.std()*365**.5
def ddeq(x,v): return ddn(x*v/x.std(),1)
def cmp(a,b):   # a at the volatility of b, minus b: Sharpe gain, t (HAC, 5 lags), halves, years, drawdowns
    a=a*b.std()/a.std(); d=a-b; m=d-d.mean(); s=(m*m).mean()+2*sum((1-k/6)*(m[k:]*m[:-k]).mean() for k in range(1,6)); t=d.mean()/(s/len(d))**.5
    return sh(a)-sh(b),t,sh(a[day<MID])-sh(b[day<MID]),sh(a[day>=MID])-sh(b[day>=MID]),[d[yr==y].sum()*100 for y in range(2020,2027)],ddn(a,1),ddn(b,1),d.mean()*55*100
def show(n,c): print(f'{n:26} Sharpe {c[0]:+.2f} t {c[1]:+.2f} · yarilar {c[2]:+.2f} / {c[3]:+.2f} · yillar '+' '.join(f'{x:+.1f}' for x in c[4])+f' · dusus {c[6]:.1f} -> {c[5]:.1f} · 55 gunde {c[7]:+.2f} puan (brut 1)',flush=True)
if __name__=='__main__':
    m=sys.argv[1]
    if m=='deneme':
        k=float(sys.argv[2])/1e4; s=H1(10); u=p.top(60)
        for d in range(END+1):
            j=np.flatnonzero(u[d]&np.isfinite(s[d]))
            if len(j)>15: p.r[d+1,j]+=k*rank(s[d,j])*2
        E=w('E',None,0); show(f'deneme {sys.argv[2]} bp',cmp(R((E+w('H1',H1,10))/2),R((E+w('H',H,10))/2))); sys.exit()
    E=w('E',None,0); Wh,W1,W5,Wr=w('H',H,10),w('H1',H1,10),w('H5',H5,10),w('Hr',Hr,10); C2=(E+Wh)/2; u=p.top(60)
    if m=='guc':
        old=cut(ls3(p,flow(10),u)); old[END+1:]=0; print('gunluk alici yarisi, dakika verisinden ↔ eski 4 saatlik veriden: getiri iliskisi %.4f, agirlik farki %.4f'%(np.corrcoef(R(Wh),R(old))[0,1],np.abs(Wh-old)[T].sum(1).mean()))
        F=[H(10),H1(10),H5(10),Hr(10)]; ic=lambda a,b:np.mean([np.corrcoef(rank(a[d,j]),rank(b[d,j]))[0,1] for d in range(200,END,7) for j in [np.flatnonzero(u[d]&np.isfinite(a[d])&np.isfinite(b[d]))] if len(j)>20])
        print('sira iliskisi H ile: ilk dakika %.2f · ilk 5 dakika %.2f · kalan 14 dakika %.2f | ilk dakika ↔ kalan %.2f'%(ic(F[0],F[1]),ic(F[0],F[2]),ic(F[0],F[3]),ic(F[1],F[3])))
        r2=R(C2); 
        for n,W in (('ilk dakika',W1),('ilk 5 dakika',W5),('kalan',Wr)):
            a=R((E+W)/2); c=np.corrcoef(a,r2)[0,1]; yrs=len(a)/365; se=(2*(1-c)/yrs)**.5; print(f'{n:13} yeni sepet ↔ bugunku: gunluk iliski {c:.3f} · Sharpe farkinin standart hatasi {se:.3f} → t 3 icin gereken fark {3*se:+.2f} · devir {sim(p,(E+W)/2)[1]:.3f} ↔ {sim(p,C2)[1]:.3f}')
        for n,W in (('RSJ 7',w('rsj',rsj,7)),('MQ 10',w('mq',mq,10))): r=R(W); print(f'{n:8} getiri iliskisi: fiyat gucu {np.corrcoef(r,R(E))[0,1]:+.2f} · alici {np.corrcoef(r,R(Wh))[0,1]:+.2f} · devir {sim(p,W)[1]:.2f}')
        sys.exit()
    print('gun',T.sum(),day[0],day[-1]); r2=R(C2); print(f'bugunku sepet C2: Sharpe {sh(r2):.2f} · E {sh(R(E)):.2f} · alici yarisi (hepsi) {sh(R(Wh)):.2f}')
    print('--- 105 tek basina'); 
    for n,W in (('ilk dakika',W1),('ilk 5 dakika',W5),('kalan 14 dakika',Wr),('hepsi (bugunku)',Wh)): r=R(W); print(f'{n:18} Sharpe {sh(r):+.2f} · yarilar {sh(r[day<MID]):+.2f} / {sh(r[day>=MID]):+.2f} · yillar',' '.join(f'{r[yr==y].sum()*100:+.0f}' for y in range(2020,2027)))
    print('--- 105 sepette, bugunku sepete gore (esit oynaklikta)')
    for n,W in (('ilk dakika (ANA)',W1),('ilk 5 dakika',W5),('kalan 14 dakika',Wr)): show(n,cmp(R((E+W)/2),r2))
    g={1:[],5:[]}
    for n in (5,10,20):
        for N in (40,60,100):
            for q in (.15,.2,.3):
                e=w('E',None,0,N,q); b=R((e+w('H',H,n,N,q))/2)
                for k,f in ((1,H1),(5,H5)): c=cmp(R((e+w(f'H{k}',f,n,N,q))/2),b); g[k].append((n,N,q,c[0],c[1]))
    for k in (1,5): v=np.array([x[3] for x in g[k]]); print(f'komsular (n × N × q = 27), {"ilk dakika" if k==1 else "ilk 5 dakika"}: iyi olan {(v>0).sum()}/27 · ortalama Sharpe farki {v.mean():+.3f} · en kotu {v.min():+.2f} en iyi {v.max():+.2f} · n=10 satiri',' '.join(f'{x[3]:+.2f}' for x in g[k] if x[0]==10))
    ex=day>=np.datetime64('2023-01-01')
    for lab,name,f,ns,main in (('106 iyi/kotu oynaklik','rsj',rsj,(3,7,14),7),('107 ceyrek saat acilis getirisi','mq',mq,(5,10,20),10)):
        r=R(w(name,f,main)); X=np.column_stack([np.ones(len(r)),R(E),R(Wh)]); c,*_=np.linalg.lstsq(X,r,rcond=None); e=r-X@c; al=c[0]/((e.var()*np.linalg.inv(X.T@X)[0,0])**.5)
        print(f'--- {lab}: Sharpe {sh(r):+.2f} (t {sh(r)*(len(r)/365)**.5:+.2f}) · sinav 2023- {sh(r[ex]):+.2f} · yillar',' '.join(f'{r[yr==y].sum()*100:+.0f}' for y in range(2020,2027)),f'· E ve alici disinda kalan t {al:+.2f} (yillik {c[0]*36500:+.1f}%)')
        v=[(n,N,q,sh(R(w(name,f,n,N,q))[ex])) for n in ns for N in (60,100) for q in (.2,.3)]; print('   komsular, sinav Sharpe:',' '.join(f'{n}/{N}/{int(q*100)}: {s:+.2f}' for n,N,q,s in v),f'· ≥0,6 olan {sum(s>=.6 for *_,s in v)}/{len(v)}'); show('   sepete ucuncu parca',cmp(R((E+Wh+w(name,f,main))/3),r2))
