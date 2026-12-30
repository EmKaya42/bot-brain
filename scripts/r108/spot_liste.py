# Research 108: which spot pairs existed in 2017-2019 (Binance public archive), by month
import sys,os,re,json; from concurrent.futures import ThreadPoolExecutor; import urllib3
B='https://s3-ap-northeast-1.amazonaws.com/data.binance.vision'; px=os.environ.get('HTTPS_PROXY'); H=urllib3.ProxyManager(px,ca_certs='/root/.ccr/ca-bundle.crt',maxsize=16,retries=urllib3.Retry(5,backoff_factor=1,status_forcelist=(429,500,502,503,504)),timeout=urllib3.Timeout(20,60))
def get(u): r=H.request('GET',u); assert r.status==200,(r.status,u); return r.data.decode()
def prefixes(p):
    out=[]; m=''
    while True:
        x=get(f'{B}?prefix={p}&delimiter=/'+(f'&marker={m}' if m else '')); k=re.findall(r'<CommonPrefixes><Prefix>([^<]+)</Prefix>',x); out+=k
        if '<IsTruncated>true' not in x or not k: return out
        n=re.search(r'<NextMarker>([^<]+)',x); m=n.group(1) if n else k[-1]
P=[x.split('/')[-2] for x in prefixes('data/spot/monthly/klines/')]; print('cift',len(P)); Q=[s for s in P if re.fullmatch(r'[A-Z0-9]+(USDT|BTC|ETH|BNB)',s)]; print('USDT/BTC/ETH/BNB cifti',len(Q))
def one(s): x=get(f'{B}?prefix=data/spot/monthly/klines/{s}/4h/{s}-4h-20'); k=re.findall(r'<Key>[^<]*-4h-(\d{4}-\d{2})\.zip</Key>',x); return s,[m for m in k if m<'2020-01']
with ThreadPoolExecutor(12) as ex: R={s:m for s,m in ex.map(one,Q) if m}
json.dump(R,open(os.environ['SCRATCH'].rstrip('/')+'/'+'r105/spot.json','w')); print('2020 oncesi mumu olan cift',len(R)); from collections import Counter
for q in ('USDT','BTC','ETH','BNB'): c=Counter(m for s,ms in R.items() if s.endswith(q) for m in ms); print(q,' '.join(f'{m[2:]}:{c[m]}' for m in sorted(c)))
