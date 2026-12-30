# Research 110: enter 40 minutes before a payment on the side that will receive it (chosen by the coin's PREVIOUS rate), leave 10 minutes before the payment. Rule: bt/r41/hipotez110.md
# usage: python3 -I t110.py [uydurma <drift in bp over the 30 minutes> <seed>]
import os,sys,glob,numpy as np
S=os.environ['SCRATCH'].rstrip('/')+'/'; D=S+'r109/'; z=np.load(D+'olay110.npz'); P=[np.load(f) for f in sorted(glob.glob(D+'p110_?.npz'))]; ev=np.concatenate([p['ev'] for p in P]); W=np.concatenate([p['W'] for p in P]).astype(float); o=np.argsort(ev); W=W[o]; assert (ev[o]==np.arange(len(z['t']))).all()
t,c,fp,f,h,rk=(z[k] for k in ('t','c','fp','f','h','rank')); M=70; d=-np.sign(fp)
if len(sys.argv)>2:
    g=np.random.default_rng(int(sys.argv[3])); r=g.normal(0,.0045,(len(t),146)); r[:,M-40:M-10]+=(d*float(sys.argv[2])/30/1e4)[:,None]; r[:,M]+=f; W[:,:,0]=np.exp(np.cumsum(r,1)-r[:,:1]*0); print('UYDURMA: yarım saatte',sys.argv[2],'bp')
O=W[:,:,0]; day=t//86400000; yr=(t//1000).astype('datetime64[s]').astype('datetime64[Y]').astype(int)+1970
px=lambda i:O[:,M+i]
def cl(x,k):
    g=np.isfinite(x)&k; y=x[g]; u,iv=np.unique(day[g],return_inverse=True); m=y.mean(); s=np.bincount(iv,y-m); return m,m/((s@s)**.5/len(y)*(len(u)/(len(u)-1))**.5),len(y),len(u)
def show(lab,k,i=-40,j=-10,cost=16):
    p=d*np.log(px(j)/px(i))*1e4; a=cl(p-cost,k); q=k&np.isfinite(p); print(f'  {lab:34} {a[2]:6} olay {a[3]:5} gün · brüt {p[q].mean():+6.1f} bp · net {a[0]:+6.1f} (t {a[1]:+.1f}) · ortanca brüt {np.median(p[q]):+5.1f} · artı olay %{100*(p[q]>cost).mean():.0f} · oynama {p[q].std():.0f}'); return a
A=(np.abs(fp)>=.003)&(rk<100); B=(np.abs(fp)>=.003)&(rk>=100); print('fiyatı eksik',int((~np.isfinite(px(-40)*px(-10)))[A|B].sum())); print('ANA KURAL (ilk 100 coin)'); main=show('|önceki oran| ≥ %0,3',A)
print('HİÇ BAKILMAMIŞ COİNLER'); fresh=show('hacim sırası 101–200',B); mid=np.median(t[A]); print('PARÇALAR'); h1=show('ilk yarı',A&(t<mid)); h2=show('ikinci yarı ('+str(np.datetime64(int(mid),'ms'))[:10]+' →)',A&(t>=mid)); Y=[(y,show(str(y),A&(yr==y))) for y in range(2020,2027) if (A&(yr==y)).sum()>30]
show('önceki oran eksi (LONG)',A&(fp<0)); show('önceki oran artı (SHORT)',A&(fp>0)); [show(f'{x} saatte bir ödeyen',A&(h==x)) for x in (1,4,8)]; [show(l,k) for l,k in (('%0,3–0,5',A&(np.abs(fp)<.005)),('%0,5–1',(np.abs(fp)>=.005)&(np.abs(fp)<.01)&A),('≥ %1',(np.abs(fp)>=.01)&A))]
show('bu oran da ≥ %0,3 (geleceği görür)',A&(np.sign(f)==np.sign(fp))&(np.abs(f)>=.003)); show('bu oran < %0,3 (geleceği görür)',A&~((np.sign(f)==np.sign(fp))&(np.abs(f)>=.003)))
print('KOMŞULAR'); nb=[show('eşik %0,2',(np.abs(fp)>=.002)&(rk<100)),show('eşik %0,5',(np.abs(fp)>=.005)&(rk<100)),show('giriş 55 dk önce',A,-55,-10),show('giriş 25 dk önce',A,-25,-10)]; c24=show('masraf %0,24',A,cost=24)
net=d*np.log(px(-10)/px(-40))-.0016; ok=np.isfinite(net); dd_=np.zeros(int(day.max()-day.min()+1))
for x in np.unique(t[A&ok]):
    k=np.flatnonzero((t==x)&A&ok); k=k[np.argsort(-np.abs(fp[k]))][:10]; dd_[int(x//86400000-day.min())]+=.05*net[k].sum()
eq=np.cumprod(1+dd_); dd=(1-eq/np.maximum.accumulate(eq)).max()*100; print(f'PORTFÖY (olay başına %5, en çok 10): 55 günde {dd_.mean()*5500:+.2f} puan · Sharpe {dd_.mean()/dd_.std()*365**.5:+.2f} · en kötü gün {dd_.min()*100:.2f} · düşüş {dd:.1f}')
Z=d[:,None]*np.log(O/O[:,[M-60]])*1e4; J=(-45,-40,-30,-20,-10,-5,-1,0,1,2,5,10,20,30,45,60,75); print('YOL (alan taraf, −60 dk = 0, bp) hepsi:',' '.join(f'{j:+d}:{np.nanmean(Z[A,M+j]):+.0f}' for j in J)); print('   4 ve 8 saatte bir ödeyen:        ',' '.join(f'{j:+d}:{np.nanmean(Z[A&(h>=4),M+j]):+.0f}' for j in J))
yy=[a[0]>0 for y,a in Y if a[2]>=200]; C=[('1 net > 0, t ≥ 4',main[0]>0 and main[1]>=4),('2 yeni coinler',fresh[0]>0 and fresh[1]>=2),('3 yarılar ve yıllar',h1[0]>0 and h2[0]>0 and sum(yy)>=.75*len(yy)),('4 komşular',all(a[0]>0 for a in nb)),('5 masraf %0,24',c24[0]>0),('6 kötü gün ve düşüş',dd_.min()>-.02 and dd<8)]
print(' · '.join(f'şart {n}: {"geçti" if v else "KALDI"}' for n,v in C),'→','OKX ile sına' if all(v for _,v in C) else 'KALDI')
