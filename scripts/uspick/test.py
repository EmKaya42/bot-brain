# How often did "buy the strong ones" and "buy the fallen ones" win among the 40 followed US shares? Every trading day of the last ~4.4 years is a start day.
import json,sys,os,numpy as np,datetime as dt
D=sys.argv[1]; U='AAPL MSFT NVDA AMZN GOOGL META TSLA AVGO BRK-B JPM V MA UNH XOM LLY JNJ PG HD COST WMT NFLX AMD CRM ORCL KO PEP MRK ABBV BAC CVX ADBE CSCO INTC QCOM TXN DIS MCD NKE PLTR UBER'.split()
def load(s):
    r=json.load(open(f'{D}/{s}.json'))['chart']['result'][0]; q=r['indicators']['quote'][0]; a=r['indicators'].get('adjclose',[{}])[0].get('adjclose') or q['close']; o={}
    for t,h,l,c,v,x in zip(r['timestamp'],q['high'],q['low'],q['close'],q['volume'],a):
        if c: o[dt.datetime.fromtimestamp(t,dt.timezone.utc).date()]=(h,l,c,v or 0,x or c)
    return o
ix=load('^GSPC'); days=sorted(ix); T=len(days); I=np.array([ix[d][2] for d in days]); A={s:load(s) for s in U}
P=np.full((5,T,len(U)),np.nan)
for j,s in enumerate(U):
    for i,d in enumerate(days):
        if d in A[s]: P[:,i,j]=A[s][d]
H,L,C,V,X=P; n126=126
roll=lambda x,n: np.vstack([np.full((n-1,x.shape[1]),np.nan),np.lib.stride_tricks.sliding_window_view(x,n,axis=0).sum(-1)])
mfm=np.where(H>L,((C-L)-(H-C))/np.where(H>L,H-L,1),0); CMF=roll(mfm*V,20)/roll(V,20)
sg=np.zeros_like(C); sg[1:]=np.sign(C[1:]-C[:-1]); OBV=roll(sg*V,20)/roll(V,20)
rs=np.full_like(C,np.nan); rs[n126:]=C[n126:]/C[:-n126]-(I[n126:]/I[:-n126])[:,None]
hi=np.full_like(C,np.nan); w=np.lib.stride_tricks.sliding_window_view(C,250,axis=0); hi[249:]=np.nanmax(w,-1); fh=C/hi-1
s200=roll(C,200)/200; s50=roll(C,50)/50; I200=np.convolve(I,np.ones(200)/200)[:T]; I200[:199]=np.nan
print('son gün',days[-1],'S&P %.0f, 200g ort %.0f'%(I[-1],I200[-1]))
def picks(kind,i):
    ok=np.isfinite(C[i])&np.isfinite(rs[i])
    if kind=='güçlü + para girişi (kuralımız)': j=np.flatnonzero(ok&((CMF[i]>0)|(OBV[i]>0))); return j[np.argsort(-rs[i,j])][:5]
    if kind=='güçlü, 50g ort. yakın': j=np.flatnonzero(ok&((CMF[i]>0)|(OBV[i]>0))&(C[i]>s200[i])&(abs(C[i]/s50[i]-1)<.07)); return j[np.argsort(-rs[i,j])][:5]
    if kind=='zirveden en çok düşen 5': j=np.flatnonzero(ok&np.isfinite(fh[i])); return j[np.argsort(fh[i,j])][:5]
    if kind=='6 ayda en zayıf 5': j=np.flatnonzero(ok); return j[np.argsort(rs[i,j])][:5]
    if kind=='40 hissenin hepsi': return np.flatnonzero(ok)
K=['güçlü + para girişi (kuralımız)','güçlü, 50g ort. yakın','zirveden en çok düşen 5','6 ayda en zayıf 5','40 hissenin hepsi']
st=range(250,T); res={}
for k in K:
    for h in (21,63,126):
        R=[];E=[];one=[];q=[]
        for i in st:
            if i+h>=T: break
            j=picks(k,i)
            if len(j)==0: continue
            r=X[i+h,j]/X[i,j]-1; r=r[np.isfinite(r)]; e=I[i+h]/I[i]-1; R.append(r.mean()); E.append(e); one+=[(a>0,a>e) for a in r]; q.append(I[i]<I200[i])
        R=np.array(R);E=np.array(E);one=np.array(one);q=np.array(q); res[k,h]=(R,E,q)
        print(f'{k:32} {h:3} gün: ort {R.mean()*100:+5.1f}% (S&P {E.mean()*100:+4.1f}%) · kârda {100*(R>0).mean():3.0f}% · endeksi geçti {100*(R>E).mean():3.0f}% · kötü %10 {np.quantile(R,.1)*100:+5.1f}% · tek hisse kârda {100*one[:,0].mean():3.0f}%, endeksi geçti {100*one[:,1].mean():3.0f}% | endeks 200g altındayken ort {R[q].mean()*100 if q.any() else float("nan"):+5.1f}% (S&P {E[q].mean()*100 if q.any() else float("nan"):+4.1f}%), n {q.sum()}')
print('yıllara göre 63 günlük fark (bizim kural − S&P):'); Rk,Ek,_=res[K[0],63]; Rf,Ef,_=res[K[2],63]; yy=np.array([days[i].year for i in st][:len(Rk)])
for y in np.unique(yy): m=yy==y; print(y,'güçlü %+.1f'%((Rk[m]-Ek[m]).mean()*100),'düşen %+.1f'%((Rf[m]-Ef[m]).mean()*100),'S&P %+.1f'%(Ek[m].mean()*100))
i=T-1; print('BUGÜN kural:',[(U[j],round(rs[i,j]*100,1),'50g %+.1f'%((C[i,j]/s50[i,j]-1)*100),'cmf %.2f'%CMF[i,j]) for j in picks(K[0],i)]); print('BUGÜN 50g yakın:',[(U[j],round(rs[i,j]*100,1),'50g %+.1f'%((C[i,j]/s50[i,j]-1)*100)) for j in picks(K[1],i)])
lr=np.diff(np.log(X),axis=0)[-120:]; li=np.diff(np.log(I))[-120:]
print('120 günlük yıllık oynaklık / endekse duyarlılık / son 1 yılda en büyük düşüş'); 
for s in 'V MA DIS BRK-B META PLTR AMZN MSFT GOOGL NVDA PG ABBV'.split():
    j=U.index(s); r=lr[:,j]; c=X[-250:,j]; print(f'{s:6} %{np.nanstd(r)*252**.5*100:.0f}  {np.cov(r,li)[0,1]/li.var():.2f}  %{(c/np.maximum.accumulate(c)-1).min()*100:.0f}  bir yıl {(c[-1]/c[0]-1)*100:+.0f}%  en düşük {c.min():.0f} en yüksek {c.max():.0f}')
