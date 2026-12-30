# Research 108: Binance spot 5-minute candles of the USDT, BTC and ETH pairs, Dec 2017 - Dec 2020 (public archive) -> spot5/<PAIR>.npz: i = number of the 5-minute bar since 1970, o h l c, q = quote volume, b = taker-buy quote volume
# usage: python3 -I spot_indir.py list | python3 -I spot_indir.py get <part> <parts>
import sys,os,re,io,json,time,zipfile,threading,queue,numpy as np,urllib3
from concurrent.futures import ThreadPoolExecutor
S=os.environ['SCRATCH'].rstrip('/')+'/'+'r105/'; B='https://s3-ap-northeast-1.amazonaws.com/data.binance.vision'; px=os.environ.get('HTTPS_PROXY')
H=urllib3.ProxyManager(px,ca_certs='/root/.ccr/ca-bundle.crt',maxsize=16,retries=urllib3.Retry(5,backoff_factor=1,status_forcelist=(429,500,502,503,504)),timeout=urllib3.Timeout(20,90))
FROM,TO='2017-12','2020-12'
if sys.argv[1]=='list':
    def get(u): r=H.request('GET',u); assert r.status==200,(r.status,u); return r.data.decode()
    def prefixes(p):
        out=[]; m=''
        while True:
            x=get(f'{B}?prefix={p}&delimiter=/'+(f'&marker={m}' if m else '')); k=re.findall(r'<CommonPrefixes><Prefix>([^<]+)</Prefix>',x); out+=k
            if '<IsTruncated>true' not in x or not k: return out
            n=re.search(r'<NextMarker>([^<]+)',x); m=n.group(1) if n else k[-1]
    Q=[s for s in (x.split('/')[-2] for x in prefixes('data/spot/monthly/klines/')) if re.fullmatch(r'[A-Z0-9]+(USDT|BTC|ETH)',s)]
    def one(s): x=get(f'{B}?prefix=data/spot/monthly/klines/{s}/5m/{s}-5m-20'); return s,[m for m in re.findall(r'<Key>[^<]*-5m-(\d{4}-\d{2})\.zip</Key>',x) if FROM<=m<=TO]
    with ThreadPoolExecutor(12) as ex: R={s:m for s,m in ex.map(one,Q) if m}
    json.dump(R,open(S+'spot5.json','w')); print('cift',len(R),'dosya',sum(map(len,R.values()))); sys.exit()
K,N=int(sys.argv[2]),int(sys.argv[3]); R=json.load(open(S+'spot5.json')); os.makedirs(S+'spot5',exist_ok=True); L=[s for i,s in enumerate(sorted(R)) if i%N==K and not os.path.exists(f'{S}spot5/{s}.npz')]; t0=time.time(); nb=0; bad=[]
def fetch(a):
    s,m=a; r=H.request('GET',f'{B}/data/spot/monthly/klines/{s}/5m/{s}-5m-{m}.zip'); return m,r.status,r.data
def parse(raw):
    with zipfile.ZipFile(io.BytesIO(raw)) as z: t=z.read(z.namelist()[0])
    if not t[:1].isdigit(): t=t[t.index(b'\n')+1:]
    a=np.fromstring(t.replace(b'\r',b'').rstrip(b'\n').replace(b'\n',b','),sep=','); assert len(a)%12==0,len(a); return a.reshape(-1,12)
with ThreadPoolExecutor(8) as ex:
    for n,s in enumerate(L):
        A=[]
        for m,st,raw in ex.map(fetch,[(s,m) for m in R[s]]):
            nb+=len(raw)
            if st!=200: bad.append((s,m,st)); continue
            A.append(parse(raw))
        if not A: continue
        a=np.concatenate(A); t=a[:,0].astype(np.int64); t=np.where(t>10**14,t//1000,t); i=t//300000; o=np.argsort(i,kind='stable'); a=a[o]; i=i[o]; k=np.r_[True,i[1:]!=i[:-1]]; a=a[k]; i=i[k]; f=f'{S}spot5/{s}.npz'
        np.savez(f+'.tmp.npz',i=i.astype(np.int32),**{x:a[:,c].astype(np.float32) for x,c in (('o',1),('h',2),('l',3),('c',4),('q',7),('b',10))}); os.replace(f+'.tmp.npz',f)
        if n%20==0: print(f'{n}/{len(L)} · {nb/1e6:.0f} MB · {time.time()-t0:.0f} sn',flush=True)
print(f'bitti {len(L)} cift · {nb/1e6:.0f} MB · {time.time()-t0:.0f} sn · hatali {len(bad)}',bad[:5],flush=True)
