# Research 88: daily number of trades and quote volume per coin from the raw monthly archives of Binance futures -> r88/count.npz (sym, t0, n[D,N], qv[D,N])
import os,zipfile,json,numpy as np
from multiprocessing import Pool
SCR=os.environ.get('SCRATCH','/tmp/claude-0/s/472949100093/scratchpad'); B=SCR+'/bt/long/'; DAY=86400000; T0=1577836800000; D=2600
def one(a):
    s,ks=a; n=np.zeros(D); qv=np.zeros(D)
    for k in ks:
        p=B+('dec/' if k.startswith('dec/') else 'raw/')+os.path.basename(k)
        if '/klines/' not in k or not os.path.exists(p): continue
        with zipfile.ZipFile(p) as z: t=z.read(z.namelist()[0]).decode()
        for l in t.splitlines():
            if not l or not l[0].isdigit(): continue
            r=l.split(','); d=(int(r[0])-T0)//DAY
            if 0<=d<D: qv[d]+=float(r[7]); n[d]+=float(r[8])
    return s[:-4],n,qv
if __name__=='__main__':
    K=json.load(open(B+'keys.json'))
    for f in sorted(os.listdir(B+'dec')):   # December so far: daily files
        if '-4h-' in f and f.endswith('.zip'): K.setdefault(f.split('-4h-')[0],[]).append('dec/klines/'+f)
    with Pool(4) as P: R=P.map(one,sorted(K.items()),chunksize=8)
    os.makedirs(SCR+'/r88',exist_ok=True); np.savez_compressed(SCR+'/r88/count.npz',sym=np.array([r[0] for r in R]),t0=T0,n=np.array([r[1] for r in R]).T,qv=np.array([r[2] for r in R]).T); print(len(R),'coin')
