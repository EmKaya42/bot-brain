# downloads Binance's daily metrics files into memory and keeps a few numbers per day: python3 -I get.py <list.json> <out dir> <part> <parts>
import sys,json,io,zipfile,os,time,threading,queue,urllib3
L=json.load(open(sys.argv[1])); out=sys.argv[2]; part,parts=int(sys.argv[3]),int(sys.argv[4]); os.makedirs(out,exist_ok=True)
B='https://s3-ap-northeast-1.amazonaws.com/data.binance.vision/data/futures/um/daily/metrics'
H=urllib3.ProxyManager(os.environ['HTTPS_PROXY'],maxsize=40,num_pools=4,ca_certs='/root/.ccr/ca-bundle.crt',timeout=urllib3.Timeout(connect=10,read=20),retries=urllib3.Retry(4,backoff_factor=.5,status_forcelist=[500,502,503,504]))
def day(s,d):
    r=H.request('GET',f'{B}/{s}USDT/{s}USDT-metrics-{d}.zip')
    if r.status==404: return None
    if r.status!=200: raise OSError(r.status)
    z=zipfile.ZipFile(io.BytesIO(r.data)); rows=[x.split(',') for x in z.read(z.namelist()[0]).decode().split('\n')[1:] if x]; rows.sort()
    q=[]
    for c in (6,5,4):   # accounts of all, positions of the top traders, accounts of the top traders: last value and mean of the day
        v=[]
        for x in rows:
            try: f=float(x[c])
            except (ValueError,IndexError): continue
            if f>0: v.append(f)
        q+=[v[-1],sum(v)/len(v),len(v)] if v else [None,None,0]
    try: oi=float(rows[-1][3])
    except (ValueError,IndexError): oi=None
    return q+[oi]
Q=queue.Queue(); names=sorted(L)[part::parts]; R={}; left={}; lk=threading.Lock(); bad=[]; n=[0]; t0=time.time()
for s in names:
    if os.path.exists(f'{out}/{s}.json'): continue
    R[s]={}; left[s]=len(L[s])
    for d in L[s]: Q.put((s,d))
tot=Q.qsize(); print('dosya',tot,flush=True)
def work():
    while True:
        try: s,d=Q.get_nowait()
        except queue.Empty: return
        try: v=day(s,d)
        except Exception as e: v=None; bad.append((s,d,str(e)[:60]))
        with lk:
            if v: R[s][d]=v
            left[s]-=1; n[0]+=1
            if left[s]==0: json.dump(R.pop(s),open(f'{out}/{s}.json','w'))
            if n[0]%2000==0: print(n[0],'/',tot,f'{n[0]/(time.time()-t0):.0f}/sn','hata',len(bad),flush=True)
T=[threading.Thread(target=work) for _ in range(32)]; [t.start() for t in T]; [t.join() for t in T]
print('bitti',n[0],'hata',len(bad),bad[:5],round(time.time()-t0),'sn',flush=True); json.dump(bad,open(f'{out}/_bad{part}.txt','w'))
