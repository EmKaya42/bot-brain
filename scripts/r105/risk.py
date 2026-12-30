# step 1 of Research 105: ONLY risk numbers (volatility, correlation, turnover); no mean and no Sharpe is printed, the rule is written afterwards
import time; t0=time.time(); from epo import *
from flowlib import *
z=np.load(SCR_+'/r69/c2.npz'); C2=(z['E']+z['H'])/2; C2=cut(C2); R4=rets(p.C4); Y=p.day.astype('datetime64[Y]').astype(int)+1970; q=(p.day>=np.datetime64('2020-07-01'))&(np.arange(p.D)<=LAST)
def pr(W): W=np.where(p.alive,W,0); x=np.zeros(p.D); x[1:]=(W[:-1]*p.r[1:]).sum(1); return x
def turn(W): W=np.where(p.alive,W,0); return np.abs(np.diff(W,axis=0)).sum(1)[q[1:]].mean()
r0=pr(C2); base=(turn(C2),r0[q].std())
print('taban: gün',q.sum(),'brüt %.2f'%np.abs(C2)[q].sum(1).mean(),'coin %.1f'%(C2[q]!=0).sum(1).mean(),'en büyük tek coin (brütün payı) %.3f'%(np.abs(C2)[q].max(1)/np.maximum(np.abs(C2)[q].sum(1),1e-9)).mean(),'devir %.3f'%base[0],'yıllık oynaklık %%%.1f'%(base[1]*365**.5*100))
u=p.top(60)
def show(n,W,dr):
    r=pr(W); a=W[q]; print(f'{n:34} oynaklık × {r[q].std()/base[1]:.3f} · yıl yıl '+' '.join(f'{r[q&(Y==y)].std()/r0[q&(Y==y)].std():.2f}' for y in range(2020,2027))+f' · ilişki {np.corrcoef(r[q],r0[q])[0,1]:.3f} · devir × {turn(W)/base[0]:.2f} · coin {(np.abs(a)>1e-4).sum(1).mean():.0f} · en büyük {(np.abs(a).max(1)/np.maximum(np.abs(a).sum(1),1e-9)).mean():.3f} · düşen {dr*100:.0f}% · {time.time()-t0:.0f} sn',flush=True)
for n,k in (('th 1 (bugünkü kuralın aynısı mı)',dict(th=1)),('ana: th .5, 300 mum',dict()),('th .25',dict(th=.25)),('th .75',dict(th=.75)),('150 mum (25 gün)',dict(L=150)),('540 mum (90 gün)',dict(L=540)),('taraf sınırı yok',dict(cone=False)),('60 coinin hepsi',dict(only=False,uni=u))):
    W,dr=epo(p,C2,last=LAST,R4=R4,**k)
    if n.startswith('th 1'): print('   en büyük fark',np.abs(W-np.where(np.isfinite(p.vol),C2,0)).max())
    show(n,W,dr)
