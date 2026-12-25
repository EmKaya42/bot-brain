# Research 90 B: one basket set at 00:00 UTC against the same basket in 2 or 6 equal parts, each set at its own hour (after hour.py 0..5)
import os,sys; SCR=os.environ.setdefault('SCRATCH','/tmp/claude-0/s/472949100093/scratchpad'); os.environ.setdefault('CURVES','r80:Pqs20gs')
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','r58'))
from flowlib import *
n4=p.D*6; R={}
for k in range(6):
    z=np.load(f'{SCR}/r90/z_{k}.npz')['zC']; x=np.zeros(n4+6); x[k:k+len(z)]=z; R[k]=x[:n4]                 # bar i of the shifted panel is bar i+k of this one
R['6']=np.mean([R[k] for k in range(6)],0); R['2']=(R[0]+R[3])/2; end=(LAST+1)*6
assert np.allclose(R[0],r4of(p,cut(.5*ls3(p,score(p),p.top(60))+.5*ls3(p,flow(10),p.top(60)))))
yr=p.day.astype('datetime64[Y]').astype(int)+1970; D_={k:np.where(np.arange(p.D)<=LAST,(1+x.reshape(p.D,6)).prod(1)-1,0) for k,x in R.items()}   # the same days (from 00:00) for all
st=int(np.flatnonzero(D_[5])[0])+2; q=Q23; full=(np.arange(p.D)>=st)&(np.arange(p.D)<=LAST); S=lambda r,q:r[q].mean()/r[q].std()*365**.5
for k,r in D_.items(): print(f'{(str(k*4).zfill(2)+":00") if isinstance(k,int) else k+" parça":8} sınav S {S(r,q):+.3f} · 2020–22 {S(r,Q20&full):+.2f} · hepsi {S(r,full):+.3f} · yıl {r[full].mean()*36500*.5:+.1f}% oyn {r[full].std()*365**.5*50:.1f}% · maxDD(0.5) {ddn(r[full]):.1f} ·',' '.join(f'{r[yr==y].sum()*100:+.0f}' for y in range(2020,2027)))
m=np.corrcoef([D_[k][full] for k in range(6)]); print('saatler arası ilişki: en az %.2f, ortalama %.2f'%(m.min(),(m.sum()-6)/30),'· 00:00 dışındaki beşin sınav ortalaması %.3f, altısının %.3f'%(np.mean([S(D_[k],q) for k in range(1,6)]),np.mean([S(D_[k],q) for k in range(6)])))
w=lambda r:np.array([np.prod(1+.5*r[i:i+55])-1 for i in range(st,LAST-55)])*100; W0={k:w(r) for k,r in D_.items()}; rng=np.max([W0[k] for k in range(6)],0)-np.min([W0[k] for k in range(6)],0)
print('55 günlük pencerede en iyi ve en kötü saat arasındaki fark (hesabın %%’si): ortanca %.1f, %%90 %.1f, en çok %.1f'%(np.median(rng),np.quantile(rng,.9),rng.max()))
for k in (0,'2','6'): v=W0[k]; print(f'  {k}: 55 gün ort {v.mean():+.2f} kötü %5 {np.quantile(v,.05):+.1f} en kötü {v.min():+.1f} kârda %{(v>0).mean()*100:.0f}')
cv=curves(); table(p,cv,{str(k):x for k,x in R.items()},[('0.7 s + 0.5 (00:00)',.7,{'0':.5}),('6 parça',.7,{'6':.5}),('2 parça (00, 12)',.7,{'2':.5})]+[(f'yalnız {k*4:02d}:00',.7,{str(k):.5}) for k in range(1,6)],groups=False)
mid=np.median([c[2][0] for c in cv]); print('iki yarı:'); [table(p,[c for c in cv if f(c[2][0])],{'0':R[0],'6':R['6'],'2':R['2']},[('00:00',.7,{'0':.5}),('6 parça',.7,{'6':.5}),('2 parça',.7,{'2':.5})],groups=False) for f in (lambda t:t<=mid,lambda t:t>mid)]
