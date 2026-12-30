# the monthly minute files lack 26-28 Feb and 1-2 Apr 2022 for some coins (as in the other candle sizes); the daily files have them -> one extra file per coin with those days
import os,sys,json; S=os.environ['SCRATCH'].rstrip('/')+'/'+'r105/'; json.dump([],open(S+'bos.json','w')); sys.argv=['x',S+'bos.json',S+'gun','0','1']; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import os,numpy as np,indir; from concurrent.futures import ThreadPoolExecutor
L=json.load(open(S+'ister.json')); W=[(c,d) for c,m in L for d in {'2022-02':('2022-02-26','2022-02-27','2022-02-28'),'2022-04':('2022-04-01','2022-04-02')}.get(m,())]; U='https://s3-ap-northeast-1.amazonaws.com/data.binance.vision/data/futures/um/daily/klines/'
def need(c,d): z=np.load(f'{S}gun/{c}_{d[:7]}.npy') if os.path.exists(f'{S}gun/{c}_{d[:7]}.npy') else np.zeros((0,260)); return not (z[:,0].astype(int)==int(np.datetime64(d).astype(int))).any()
W=[x for x in W if need(*x)]; print('eksik coin-gun',len(W),'coin',len({c for c,_ in W}))
def get(x):
    c,d=x; r=indir.H.request('GET',f'{U}{c}USDT/1m/{c}USDT-1m-{d}.zip'); return x,(indir.day_sums(indir.parse(r.data)) if r.status==200 else r.status)
R={}; bad=[]
with ThreadPoolExecutor(8) as ex:
    for (c,d),v in ex.map(get,W):
        if isinstance(v,int): bad.append((c,d,v)); continue
        D,X=v; assert len(D)==1 and D[0]==int(np.datetime64(d).astype(int)),(c,d,D); R.setdefault(c,[]).append(np.concatenate([D[:,None].astype(np.float32),X],1))
for c,v in R.items(): np.save(f'{S}gun/{c}_ek2022.npy',np.concatenate(v))
print('dolduruldu',sum(len(v) for v in R.values()),'olmayan',bad[:5],len(bad))
