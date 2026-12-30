# Research 105: 1-minute candles of Binance futures (public archive) → sums per coin and day; the zips are not kept
# usage: python3 -I indir.py <list.json> <out folder> <part> <parts>      list = [[coin, "YYYY-MM"], …]
# per coin-day (float32, 259 numbers): Q[60], B[60], R[60] by minute of the hour (quote volume, taker-buy quote volume, log return) · Q,B,R by hour of the day (3 x 24) · rv, rv+, m3, m4 of 5-minute returns, number of minutes, largest and smallest 5-minute return
import sys,os,io,json,time,zipfile,queue,threading,numpy as np,urllib3
BASE='https://s3-ap-northeast-1.amazonaws.com/data.binance.vision/data/futures/um/monthly/klines/'
L=[tuple(x) for x in json.load(open(sys.argv[1]))]; OUT=sys.argv[2]; K,N=int(sys.argv[3]),int(sys.argv[4]); os.makedirs(OUT,exist_ok=True); L=[x for i,x in enumerate(L) if i%N==K and not os.path.exists(f'{OUT}/{x[0]}_{x[1]}.npy')]
px=os.environ.get('HTTPS_PROXY'); mk=dict(ca_certs='/root/.ccr/ca-bundle.crt',maxsize=8,retries=urllib3.Retry(5,backoff_factor=1,status_forcelist=(429,500,502,503,504)),timeout=urllib3.Timeout(20,90)); H=urllib3.ProxyManager(px,**mk) if px else urllib3.PoolManager(**mk)
def parse(raw):
    with zipfile.ZipFile(io.BytesIO(raw)) as z: t=z.read(z.namelist()[0])
    if not t[:1].isdigit(): t=t[t.index(b'\n')+1:]
    a=np.fromstring(t.replace(b'\r',b'').rstrip(b'\n').replace(b'\n',b','),sep=','); assert len(a)%12==0,len(a); return a.reshape(-1,12)
def day_sums(a):
    t=a[:,0].astype(np.int64); o=np.argsort(t,kind='stable'); a=a[o]; t=t[o]; keep=np.r_[True,t[1:]!=t[:-1]]; a=a[keep]; t=t[keep]; m=t//60000; d=m//1440; mi=(m%60).astype(int); h=((m%1440)//60).astype(int)
    c=a[:,4]; op=a[:,1]; prev=np.r_[op[0],c[:-1]]; gap=np.r_[True,np.diff(m)!=1]; prev=np.where(gap,op,prev); r=np.log(c/prev); q=a[:,7]; b=a[:,10]; D=np.unique(d); k=np.searchsorted(D,d); n=len(D); X=np.zeros((n,259))
    for s,v in enumerate((q,b,r)): np.add.at(X,(k,s*60+mi),v); np.add.at(X,(k,180+s*24+h),v)
    f=m//5; F,fi=np.unique(f,return_inverse=True); r5=np.bincount(fi,weights=r); kd=np.searchsorted(D,F//288)
    for j,v in enumerate((r5**2,np.where(r5>0,r5**2,0),r5**3,r5**4)): np.add.at(X,(kd,252+j),v)
    np.add.at(X,(k,256),1); X[:,257]=-9; X[:,258]=9; np.maximum.at(X[:,257],kd,r5); np.minimum.at(X[:,258],kd,r5); return D,X.astype(np.float32)
if __name__=='__main__':
    qi=queue.Queue(); qo=queue.Queue(12); [qi.put(x) for x in L]; bad=[]; t0=time.time(); nb=0
    def get():
        while True:
            try: c,mo=qi.get_nowait()
            except queue.Empty: qo.put(None); return
            s=c+'USDT'; u=f'{BASE}{s}/1m/{s}-1m-{mo}.zip'
            try: r=H.request('GET',u); qo.put((c,mo,r.status,r.data))
            except Exception as e: qo.put((c,mo,repr(e)[:80],b''))
    T=[threading.Thread(target=get,daemon=True) for _ in range(6)]; [x.start() for x in T]; end=0; done=0
    while end<len(T):
        x=qo.get()
        if x is None: end+=1; continue
        c,mo,st,raw=x; nb+=len(raw)
        if st!=200: bad.append((c,mo,str(st))); continue
        try: D,X=day_sums(parse(raw))
        except Exception as e: bad.append((c,mo,'okunamadi '+repr(e)[:60])); continue
        f=f'{OUT}/{c}_{mo}.npy'; np.save(f+'.tmp.npy',np.concatenate([D[:,None].astype(np.float32),X],1)); os.replace(f+'.tmp.npy',f); done+=1
        if done%100==0: print(f'{done}/{len(L)} · {nb/1e6:.0f} MB · {time.time()-t0:.0f} sn · hatali {len(bad)}',flush=True)
    json.dump(bad,open(f'{OUT}/bad_{K}.json','w')); print(f'bitti {done}/{len(L)} · {nb/1e6:.0f} MB · {time.time()-t0:.0f} sn · hatali {len(bad)}',bad[:5],flush=True)
