# Research 109-110: 1-minute candles of Binance futures around the funding payments of a list (public archive, daily files) -> <name>_<k>.npz: ev = index in the list,
# W [event, 146 minutes from -70 to +75, (open, high, low, close, quote volume)]     usage: python3 -I indir2.py liste|al <part> <parts> <list.npz> <name>
import sys,os,io,json,time,zipfile,numpy as np,urllib3
from concurrent.futures import ThreadPoolExecutor
S=os.environ['SCRATCH'].rstrip('/')+'/'; D=S+'r109/'; z=np.load(D+sys.argv[-2]); nm=[str(x) for x in z['names']]
t=z['t']; c=z['c']; E=np.arange(len(t)); m=(t+30000)//60000
if sys.argv[1]=='liste':
    print('olay',len(E),'dosya',len({(int(c[e]),int(d)) for e,x in zip(E,m) for d in {(x-70)//1440,(x+75)//1440}})); sys.exit()
K,P=int(sys.argv[2]),int(sys.argv[3]); H=urllib3.ProxyManager(os.environ['HTTPS_PROXY'],ca_certs='/root/.ccr/ca-bundle.crt',maxsize=16,retries=urllib3.Retry(5,backoff_factor=1,status_forcelist=(429,500,502,503,504)),timeout=urllib3.Timeout(20,60))
def day(a):
    ci,d=a; s=nm[ci]+'USDT'; u=str(np.datetime64(int(d),'D')); r=H.request('GET',f'https://s3-ap-northeast-1.amazonaws.com/data.binance.vision/data/futures/um/daily/klines/{s}/1m/{s}-1m-{u}.zip')
    if r.status!=200: return a,None
    with zipfile.ZipFile(io.BytesIO(r.data)) as q: x=q.read(q.namelist()[0])
    if not x[:1].isdigit(): x=x[x.index(b'\n')+1:]
    y=np.fromstring(x.replace(b'\r',b'').rstrip(b'\n').replace(b'\n',b','),sep=',').reshape(-1,12); o=np.full((1440,5),np.nan,np.float32); i=(y[:,0].astype(np.int64)//60000-d*1440).astype(int); g=(i>=0)&(i<1440); o[i[g]]=y[g][:,[1,2,3,4,7]]; return a,o
mine=[j for j,e in enumerate(E) if c[e]%P==K]; need=sorted({(int(c[E[j]]),int(d)) for j in mine for d in {(m[j]-70)//1440,(m[j]+75)//1440}}); W=np.full((len(mine),146,5),np.nan,np.float32); by={}
for q,j in enumerate(mine):
    for d in {(m[j]-70)//1440,(m[j]+75)//1440}: by.setdefault((int(c[E[j]]),int(d)),[]).append(q)
t0=time.time(); miss=0
with ThreadPoolExecutor(10) as ex:
    for n,(a,o) in enumerate(ex.map(day,need)):
        if o is None: miss+=1; continue
        for q in by[a]:
            j=mine[q]; i0=int(m[j]-70-a[1]*1440); lo,hi=max(0,i0),min(1440,i0+146)
            if hi>lo: W[q,lo-i0:hi-i0]=o[lo:hi]
        if n%500==0: print(f'{n}/{len(need)} {time.time()-t0:.0f} sn',flush=True)
np.savez(D+f'{sys.argv[-1]}_{K}.npz',ev=E[mine],W=W); print(f'bitti: olay {len(mine)}, dosya {len(need)}, bulunamayan {miss}, {time.time()-t0:.0f} sn',flush=True)
