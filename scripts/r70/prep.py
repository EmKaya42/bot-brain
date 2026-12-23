# daily candles (open, high, low, close, base volume, quote volume) of both exchanges with the coins of the portfolio tests + the universe of each day
import os,sys; os.environ.setdefault('SCRATCH','/tmp/claude-0/s/472949100093/scratchpad'); S=os.environ['SCRATCH']; os.chdir(S+'/r55'); sys.path[:0]=[S+'/r55','/home/user/bot-brain/scripts/r54']
if sys.argv[1]=='b':
    from flowlib import *
    z=np.load(S+'/bt/long/panel_dec.npz'); ix={n:i for i,n in enumerate(z['names'])}; J=[ix[n] for n in p.names]; D,N=p.D,p.N; o0=int((p.t0-int(z['t0']))//14400000); g=lambda k:z[k][o0:o0+D*6][:,J].astype(np.float64).reshape(D,6,N)
    O,H,L,C,V=(g(k) for k in 'OHLCV'); ok=np.isfinite(C); f=np.argmax(ok,1); A=np.where(ok,V,0).sum(1); mid=(O+H+L+C)/4; B=np.where(ok&(mid>0),V/np.where(mid>0,mid,1),0).sum(1); q=ok.any(1)
    X=np.stack([np.where(q,np.take_along_axis(O,f[:,None],1)[:,0],np.nan),np.where(q,np.where(ok,H,-np.inf).max(1),np.nan),np.where(q,np.where(ok,L,np.inf).min(1),np.nan),np.where(q,p.Cd,np.nan),B,A],-1); P_=p; u=p.top(60)
else:
    from okx54 import *
    P_=o=Q(); o.ok[:,[i for i,n in enumerate(o.names) if n in ('XAUT','PAXG','USDC','NATGAS','COPPER')]]=False; X=np.full((o.D,o.N,6),np.nan)
    for j,n in enumerate(o.names):
        for r in json.load(open(S+f'/bt/okxd/{n}.json')):
            i=(r[0]-o.t0)//86400000
            if 0<=i<o.D: X[i,j]=[r[1],r[2],r[3],r[4],r[5]/max((r[1]+r[2]+r[3]+r[4])/4,1e-30),r[5]]
    u=o.top(60)
a=np.flatnonzero(P_.day>=np.datetime64('2024-01-01'))[0]-100; np.savez(S+f'/r70/day_{sys.argv[1]}.npz',X=X[a:],u=u[a:],day=P_.day[a:],a=a,names=P_.names); d=P_.D-10
bad=(X[...,1]<np.fmax(X[...,0],X[...,3])*(1-1e-6))|(X[...,2]>np.fmin(X[...,0],X[...,3])*(1+1e-6)); print(sys.argv[1],X.shape,P_.day[-1],'ilk 60 son günlerde',int(u[d].sum()),'· mum tutarsızlığı %.4f%%'%(np.nansum(bad)/np.isfinite(X[...,3]).sum()*100),'· BTC',X[d,list(P_.names).index('BTC' if 'BTC' in P_.names else 'BTCUSDT')].round(1))
