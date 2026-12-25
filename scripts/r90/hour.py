# Research 90: the basket (price range + buyer flow) with days that start k x 4 hours after 00:00 UTC. python3 hour.py <k> -> r90/z_<k>.npz: returns of every 4-hour bar
import os,sys; k=int(sys.argv[1]); SCR=os.environ.setdefault('SCRATCH','/tmp/claude-0/s/472949100093/scratchpad'); os.environ['OFF4']=str(k); os.environ['TAKER']=f'{SCR}/r90/taker_{k}.npz'
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','r58'))
from flowlib import *
assert (p.t0-1577836800000)%86400000==k*4*3600000 and (p.t0-int(Z['t0']))%86400000==0
u=p.top(60); E=cut(ls3(p,score(p),u)); H=cut(ls3(p,flow(10),u)); C=.5*E+.5*H; yr=p.day.astype('datetime64[Y]').astype(int)+1970
out={}
for n,W in (('E',E),('H',H),('C',C)):
    r,to=sim(p,W); out['z'+n]=r4of(p,W); q=Q23; g=r[:LAST+1]; g=g[np.flatnonzero(g)[0]:]
    print(f'{k*4:02d}:00 {n} sınav S {S_(r,q):+.2f} · tasarım {S_(r,Q20):+.2f} · hepsi {g.mean()/g.std()*365**.5:+.2f} · devir {to:.2f} · maxDD(0.5) {ddn(r[:LAST+1]):.1f} ·',' '.join(f'{r[yr==y].sum()*100:+.0f}' for y in range(2020,2027)))
np.savez(f'{SCR}/r90/z_{k}.npz',t0=p.t0,last=LAST,W=C.astype(np.float32),names=p.names,**out)
