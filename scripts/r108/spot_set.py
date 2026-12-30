# Research 108: a set for scripts/backtest.mjs from the dollar candles of the spot pairs: bn/<name>/<COIN>_5m|_15m|_1h|_4h.json  (v = dollar volume / close, so that c x v is the dollar volume)
# usage: python3 -I spot_set.py <name> <start> <end> [warm days=25]     coins: every coin that is among the 75 most traded (last 24 hours, dollars) at some full hour of the test days
import sys,os,json,numpy as np
S=os.environ['SCRATCH'].rstrip('/')+'/'; name,a,b=sys.argv[1:4]; W=int(sys.argv[4]) if len(sys.argv)>4 else 25; T=lambda s:int(np.datetime64(s,'m').astype('int64')//5)
t0=T(a)-W*288; t1=T(b); ts=T(a); D=S+'r105/spot_usd/'; OUT=S+'bt/bn/'+name; os.makedirs(OUT,exist_ok=True); assert not os.listdir(OUT),'klasor dolu'
Z={}
for f in sorted(os.listdir(D)):
    z=np.load(D+f); i=z['i']; k=(i>=t0)&(i<t1)
    if k.sum()>288*2: Z[f[:-4]]={x:z[x][k] for x in ('i','o','h','l','c','q')}
N=sorted(Z); n=t1-t0; Q=np.zeros((n+1,len(N)))
for j,c in enumerate(N): Q[Z[c]['i']-t0+1,j]=Z[c]['q']
cs=np.cumsum(Q,0); hrs=np.arange(ts-t0,n+1,12); v=cs[hrs]-cs[hrs-288]; rk=np.argsort(np.argsort(-v,1,kind='stable'),1,kind='stable'); keep=[c for j,c in enumerate(N) if (rk[:,j]<75).any() and v[:,j].max()>2e5]
r=lambda x:float(f'{x:.7g}')
def write(c,tf,L):
    z=Z[c]; g=z['i']//L; u,f=np.unique(g,return_index=True); e=np.r_[f[1:],len(g)]-1; o=z['o'][f]; cl=z['c'][e]; h=np.maximum.reduceat(z['h'],f); l=np.minimum.reduceat(z['l'],f); q=np.add.reduceat(z['q'],f); 
    json.dump([{'t':int(t)*L*300000,'o':r(oo),'h':r(hh),'l':r(ll),'c':r(cc),'v':r(qq/cc)} for t,oo,hh,ll,cc,qq in zip(u,o,h,l,cl,q)],open(f'{OUT}/{c}_{tf}.json','w'),separators=(',',':'))
for c in keep:
    for tf,L in (('5m',1),('15m',3),('1h',12),('4h',48)): write(c,tf,L)
days=int((np.datetime64(b)-np.datetime64(a)).astype(int)); json.dump({'name':name,'start':a,'end':b,'days':days,'warm':W,'coins':keep,'source':'spot, dollar candles'},open(S+f'bt/bn/{name}.meta.json','w'))
print(name,a,b,days,'gun · coin',len(keep),'/',len(N),'· saat basina 1 M$ ustu coin: ortanca',int(np.median((v>=1e6).sum(1))),'en az',int((v>=1e6).sum(1).min()),'· 60. coinin gunluk hacmi ortanca %.2f M$'%(np.median(np.sort(v,1)[:,-60])/1e6 if v.shape[1]>=60 else 0),flush=True)
