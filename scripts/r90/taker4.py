# Research 90: buyer volume and quote volume of every 4-hour candle of the archive, summed into days that start at 0, 4, 8, 12, 16 or 20 UTC -> r90/taker_<k>.npz
import os,zipfile,json,numpy as np
from multiprocessing import Pool
SCR=os.environ.get('SCRATCH','/tmp/claude-0/s/472949100093/scratchpad'); B=SCR+'/bt/long/'; H4=14400000; T0=1577836800000; D=2600; n4=D*6
def one(a):
    s,ks=a; tb=np.zeros(n4); qv=np.zeros(n4)
    for k in ks:
        p=B+('dec/' if k.startswith('dec/') else 'raw/')+os.path.basename(k)
        if '/klines/' not in k or not os.path.exists(p): continue
        with zipfile.ZipFile(p) as z: t=z.read(z.namelist()[0]).decode()
        for l in t.splitlines():
            if not l or not l[0].isdigit(): continue
            r=l.split(','); i=(int(r[0])-T0)//H4
            if 0<=i<n4: qv[i]+=float(r[7]); tb[i]+=float(r[10])
    return s[:-4],[tb[k:k+(D-1)*6].reshape(D-1,6).sum(1) for k in range(6)],[qv[k:k+(D-1)*6].reshape(D-1,6).sum(1) for k in range(6)]
if __name__=='__main__':
    K=json.load(open(B+'keys.json'))
    for f in sorted(os.listdir(B+'dec')):   # December so far: daily files
        if '-4h-' in f and f.endswith('.zip'): K.setdefault(f.split('-4h-')[0],[]).append('dec/klines/'+f)
    with Pool(4) as P: R=P.map(one,sorted(K.items()),chunksize=8)
    os.makedirs(SCR+'/r90',exist_ok=True); sym=np.array([r[0] for r in R])
    for k in range(6): np.savez(SCR+f'/r90/taker_{k}.npz',sym=sym,t0=T0+k*H4,tb=np.array([r[1][k] for r in R]).T,qv=np.array([r[2][k] for r in R]).T)
    print(len(R),'coin')
