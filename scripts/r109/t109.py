# Research 109: collect very large funding payments (enter 10 minutes before, leave 5 minutes after). Rule: bt/r41/hipotez109.md     usage: python3 -I t109.py [uydurma <share of the payment the price takes back>]
import os,sys,glob,numpy as np
S=os.environ['SCRATCH'].rstrip('/')+'/'; D=S+'r109/'; z=np.load(D+'odeme.npz'); nm=z['names']; P=[np.load(f) for f in sorted(glob.glob(D+'parca_?.npz'))]; ev=np.concatenate([p['ev'] for p in P]); W=np.concatenate([p['W'] for p in P]).astype(float); o=np.argsort(ev); ev=ev[o]; W=W[o]
t=z['t'][ev]; c=z['c'][ev]; f=z['f'][ev]; h=z['h'][ev]; rk=z['rank'][ev]; O=W[:,:,0]; M=70   # M = index of the minute that starts with the payment
if len(sys.argv)>2:
    g=np.random.default_rng(int(sys.argv[3]) if len(sys.argv)>3 else 5); b=float(sys.argv[2]); r=g.normal(0,.0045,(len(ev),146)); r[:,M]+=b*f; O=np.exp(np.cumsum(r,1)); W[:,:,0]=O; print('UYDURMA: fiyat ödemenin',b,'katı kadar oynuyor')
day=t//86400000; yr=(t//1000).astype('datetime64[s]').astype('datetime64[Y]').astype(int)+1970; d=-np.sign(f)   # d: +1 = LONG receives (negative rate)
def path(i,j): return np.log(O[:,M+j]/O[:,M+i])      # price change from the open of minute i to the open of minute j, relative to the payment
def cl(x,k):     # mean of the events and its t value with one observation per day
    x=x[k]; dy=day[k]; g=np.isfinite(x); x=x[g]; dy=dy[g]; u,iv=np.unique(dy,return_inverse=True); m=x.mean(); s=np.bincount(iv,x-m); n=len(x); se=(s@s)**.5/n*(len(u)/(len(u)-1))**.5; return m*1e4,m/se,n,len(u)
def show(lab,k,i=-10,j=5,cost=16):
    g=np.abs(f)*1e4; p=d*path(i,j)*1e4; a=cl((g+p-cost)/1e4,k); q=k&np.isfinite(p); print(f'  {lab:34} {a[2]:6} olay {a[3]:5} gün · ödeme {g[q].mean():6.1f} · fiyat {p[q].mean():+7.1f} (ödemenin %{-100*p[q].mean()/g[q].mean():.0f}\'i geri) · net {a[0]:+6.1f} bp (t {a[1]:+.1f}) · artı olay %{100*((g+p-cost)[q]>0).mean():.0f} · oynama {p[q].std():.0f} bp'); return a
A=np.abs(f)>=.003; ok=np.isfinite(path(-10,5)); print('olay',len(ev),'fiyatı eksik',int((~ok).sum())); print('ANA KURAL ve parçaları'); main=show('|oran| ≥ %0,3',A)
mid=np.median(t[A]); h1=show('ilk yarı',A&(t<mid)); h2=show('ikinci yarı ('+str(np.datetime64(int(mid),'ms'))[:10]+' →)',A&(t>=mid)); Y=[(y,show(str(y),A&(yr==y))) for y in range(2020,2027) if (A&(yr==y)).sum()>30]
show('oran eksi (LONG)',A&(f<0)); show('oran artı (SHORT)',A&(f>0)); [show(f'{x} saatte bir ödeyen',A&(h==x)) for x in (1,4,8)]; [show(l,k) for l,k in (('%0,3–0,5',A&(np.abs(f)<.005)),('%0,5–1',(np.abs(f)>=.005)&(np.abs(f)<.01)),('≥ %1',np.abs(f)>=.01))]; show('ilk 30 coin',A&(rk<30))
print('KOMŞULAR'); nb=[show('eşik %0,2',np.abs(f)>=.002),show('eşik %0,5',np.abs(f)>=.005),show('giriş 25 dk önce',A,-25,5),show('çıkış 20 dk sonra',A,-10,20)]; c30=show('masraf %0,30',A,cost=30)
net=np.abs(f)+d*path(-10,5)-.0016; day_=np.zeros(int(day.max()-day.min()+1)); 
for x in np.unique(t[A&ok]):
    k=np.flatnonzero((t==x)&A&ok); k=k[np.argsort(-np.abs(f[k]))][:10]; day_[int(x//86400000-day.min())]+=.05*net[k].sum()
eq=np.cumprod(1+day_); dd=(1-eq/np.maximum.accumulate(eq)).max()*100; print(f'PORTFÖY (olay başına %5, en çok 10): 55 günde {day_.mean()*5500:+.2f} puan · Sharpe {day_.mean()/day_.std()*365**.5:+.2f} · en kötü gün {day_.min()*100:.2f} · düşüş {dd:.1f}')
if len(sys.argv)<3:
    print('YOL (alan taraf için, ödemeden 60 dk önce = 0, bp):',' '.join(f'{j:+d}:{np.nanmean((d*path(-60,j))[A])*1e4:+.0f}' for j in (-45,-30,-20,-10,-5,-3,-2,-1,0,1,2,3,5,10,15,20,30,45,60,75)))
    print('ödeme dakikasının içinde (açılış → kapanış)',f'{np.nanmean((d*np.log(W[:,M,3]/W[:,M,0]))[A])*1e4:+.1f} bp · bir önceki dakika {np.nanmean((d*np.log(W[:,M-1,3]/W[:,M-1,0]))[A])*1e4:+.1f} bp')
yy=[a[0]>0 for y,a in Y if a[2]>=200]; C=[('1 net > 0 ve t ≥ 3',main[0]>0 and main[1]>=3),('2 yarılar ve yıllar',h1[0]>0 and h2[0]>0 and sum(yy)>=.75*len(yy)),('3 komşular',all(a[0]>0 for a in nb)),('4 masraf %0,30',c30[0]>0),('5 kötü gün ve düşüş',day_.min()>-.02 and dd<8)]
print(' · '.join(f'şart {n}: {"geçti" if v else "KALDI"}' for n,v in C),'→','OKX ile sına' if all(v for _,v in C) else 'KALDI')
