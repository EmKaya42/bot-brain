# Contracts taken off the exchange, counted without looking at any profit: how often and with how much weight does the past basket hold one just before
# its last day, and how much of it stands in contracts that no longer trade (Binance's archive goes on with flat candles without volume for most of them)?
# SCRATCH=<research data> python3 scripts/r54/ends54.py
import os, numpy as np
S=os.environ.get('SCRATCH','/tmp/claude-0/s/472949100093/scratchpad')+'/'
q=np.load(S+'bt/long/panel_dec.npz',allow_pickle=True); V=np.nan_to_num(q['V']); C=q['C']; nm=[str(x) for x in q['names']]; t0=int(q['t0'])
D=V.shape[0]//6; day=np.datetime64(t0,'ms').astype('datetime64[D]')+np.arange(D)
end=lambda x: np.where(x.any(0),D-1-np.argmax(x[::-1],0),-1)
last=end((V[:D*6]>0).reshape(D,6,-1).any(1)); candle=end(np.isfinite(C[:D*6]).reshape(D,6,-1).any(1)); gone=np.flatnonzero((last>=30)&(last<D-10))
z=np.load(S+'r69/c2.npz'); W=(z['E']+z['H'])/2; n=W.shape[0]; d0=int(np.argmax(np.abs(W).sum(1)>0))
print(len(gone),'contracts ended,',int((candle[gone]>last[gone]+10).sum()),'of them go on with flat candles · basket from',day[d0],'·',n-d0,'days')
for k in (1,2,3,5,7,14):
    w=np.array([W[last[j]-k,j] for j in gone if d0<=last[j]-k<n and abs(W[last[j]-k,j])>1e-6])
    print(f'set {k:2d} days before the last one: {len(w)} held · LONG {(w>0).sum()} SHORT {(w<0).sum()} · mean weight {100*np.abs(w).mean():.2f}% of the gross, largest {100*np.abs(w).max():.2f}%')
A=np.abs(W); A=np.array([sum(A[d,j] for j in gone if d>=last[j]) for d in range(n)])
print(f'in contracts that no longer trade: {(A>1e-6).sum()} days, {100*A[d0:].mean():.3f}% of the gross on average, at most {100*A.max():.2f}%')
