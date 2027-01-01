# Research 120: should the basket leave out SHORTs whose funding is extremely negative (a crowded short pays the other side every hour)?
# Rule written before the result: hipotez120.md. Run: cd $SCRATCH/r55 && python3 <repo>/scripts/r120/t120.py
import sys,os,time; T0=time.time(); _h=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[_h+'/../r58',_h+'/../r54']
from t60mix import *
import l
def mean_fund(P_,n):   # mean daily funding of the last n days, today included (the setting happens after today's last charge)
    c=np.cumsum(np.vstack([np.zeros(P_.N),np.nan_to_num(P_.Fd)]),0); o_=np.zeros((P_.D,P_.N)); o_[n-1:]=(c[n:]-c[:-n])/n; return o_
def without(W,F,x):    # take SHORTs with mean funding below -x out, spread their size over the SHORTs that stay
    S_=np.where(W<0,W,0); out=(S_<0)&(F<-x); K_=np.where(out,0,S_); a,b=S_.sum(1),K_.sum(1); f=np.divide(a,b,out=np.ones_like(a),where=b<0); return np.where(W>0,W,0)+K_*f[:,None],out&(b<0)[:,None]
def split(P_,W,out):   # what the positions taken out earned: price, funding, sum (points of gross 1 per year), their share of the SHORT side, number of position-days
    w=np.where(out,W,0)[:-1]; pr,fu=w*np.nan_to_num(P_.r[1:]),-w*np.nan_to_num(P_.Fd[1:]); y=(out.any(1).size)/365; return pr.sum()/y*100,fu.sum()/y*100,(pr+fu).sum()/y*100,np.abs(w).sum()/np.abs(np.where(W<0,W,0)).sum()*100,int(out.sum())
if __name__=='__main__':
    u=p.top(60); E,H=ls3(p,score(p),u),ls3(p,fb.flow(10),u); W0=fb.cut((E+H)/2)
    uo=o.top(60); Wo0=l.cut((ls3(o,score(o),uo)+ls3(o,l.flow(10),uo))/2); A0=int((np.datetime64('2024-02-25')-o.day[0]).astype(int))
    for n_,P_,k0,k1 in (('Binance',p,200,fb.LAST),('OKX',o,A0,l.OL)): f=mean_fund(P_,3)[k0:k1]; s=np.where(W0<0,1,0)[k0:k1] if P_ is p else np.where(Wo0<0,1,0)[k0:k1]; q=f[s>0]; print(n_,'SHORT pozisyon-gün',len(q),'· fonlama sıfır olan payı %%%.1f'%((q==0).mean()*100),'· 3 günlük ortalama, yüzdelikler 0,1/1/5/25/50: '+' / '.join('%.3f'%(v*100) for v in np.quantile(q,(.001,.01,.05,.25,.5))),'%')
    H1=(p.day>=np.datetime64('2020-04-01'))&(p.day<np.datetime64('2023-01-01')); H2=(p.day>=np.datetime64('2023-01-01'))&(np.arange(p.D)<=fb.LAST); q3=(np.arange(o.D)>=A0)&(np.arange(o.D)<=l.OL); al=H1|H2
    sh_=lambda x:x.mean()/x.std()*365**.5; tt=lambda x:x.mean()/x.std()*len(x)**.5 if x.std() else 0
    b0,t0_=sim(p,W0); bo,to_=sim(o,Wo0); print(f'canlı: Binance Sharpe {sh_(b0[al]):.2f} düşüş {ddn(b0[al]):.1f} kötü gün {b0[al].min()*100:.2f} | OKX Sharpe {sh_(bo[q3]):.2f} düşüş {ddn(bo[q3]):.1f} kötü gün {bo[q3].min()*100:.2f}')
    print('kural          | Binance fark %/yıl 20–22 / 23–26 / hepsi, t, 3×hata | Sharpe düşüş kötü gün | OKX fark t 3×hata Sharpe düşüş kötü gün')
    for n,x in ((3,.003),(3,.002),(3,.005),(3,.010),(1,.003),(7,.003)):
        W,out=without(W0,mean_fund(p,n),x); Wo,oo=without(Wo0,mean_fund(o,n),x); r,_=sim(p,W); ro,_=sim(o,Wo); d,do=r-b0,ro-bo; e=lambda z:3*z.std()/len(z)**.5*36500
        print(f'{n}g −%{x*100:.1f}'.ljust(14),f'| {d[H1].mean()*36500:+.2f} / {d[H2].mean()*36500:+.2f} / {d[al].mean()*36500:+.2f}, t {tt(d[al]):+.2f}, {e(d[al]):.2f} | {sh_(r[al]):.2f} {ddn(r[al]):.1f} {r[al].min()*100:.2f} | {do[q3].mean()*36500:+.2f} t {tt(do[q3]):+.2f} {e(do[q3]):.2f} · {sh_(ro[q3]):.2f} {ddn(ro[q3]):.1f} {ro[q3].min()*100:.2f}')
        for n_,P_,w,ou in (('Binance',p,W0,out),('OKX',o,Wo0,oo)): a=split(P_,w,ou); print(f'      elenenler {n_}: fiyat {a[0]:+.2f} fonlama {a[1]:+.2f} toplam {a[2]:+.2f} puan/yıl · SHORT tarafının %{a[3]:.1f}\'i · {a[4]} pozisyon-gün')
    print(round(time.time()-T0),'sn')
