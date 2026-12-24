# Research 76: hourly candles and funding of the USDT perpetuals of the coins in the announcements, from the Binance archive (contracts closed later included)
# usage: python3 -I veri.py <announcements json> <out folder>
import json,sys,os,subprocess,zipfile,io,datetime as D
from concurrent.futures import ThreadPoolExecutor
E=json.load(open(sys.argv[1])); O=sys.argv[2]+'/'; BASE='https://s3-ap-northeast-1.amazonaws.com/data.binance.vision/data/futures/um/'
def get(path):
    f=O+path.split('/')[-1]
    if not os.path.exists(f):
        for k in range(4):
            r=subprocess.run(['curl','-s','--max-time','60','-o',f+'.tmp','-w','%{http_code}',BASE+path],capture_output=True,text=True).stdout
            if r=='200': os.replace(f+'.tmp',f); break
            if r in ('404','403'): open(f,'w').close(); break
    return f
def rows(f):
    if not os.path.exists(f) or os.path.getsize(f)<100: return []
    with zipfile.ZipFile(f) as z: t=z.read(z.namelist()[0]).decode().splitlines()
    return [x.split(',') for x in t if x and x[0].isdigit()]
def coin(a):
    c,h=a; d=D.datetime.fromtimestamp(h/1000,D.timezone.utc); ms=[]; y,m=d.year,d.month
    for _ in range(2): ms.append((y,m)); y,m=(y+(m==12),m%12+1)
    for s in (c+'USDT','1000'+c+'USDT'):
        K=[]; F=[]
        for y,m in ms:
            t=f'{y}-{m:02}'; k=rows(get(f'monthly/klines/{s}/1h/{s}-1h-{t}.zip'))
            if not k and (y,m)==(d.year,d.month) and d.strftime('%Y-%m')>='2026-12':   # the running month has daily files only
                for i in range(-3,12): x=(d+D.timedelta(days=i)).strftime('%Y-%m-%d'); k+=rows(get(f'daily/klines/{s}/1h/{s}-1h-{x}.zip'))
            K+=k; F+=rows(get(f'monthly/fundingRate/{s}/{s}-fundingRate-{t}.zip'))
        if K: return c,h,{'sym':s,'k':[[int(x[0]),float(x[1]),float(x[2]),float(x[3]),float(x[4]),float(x[7])] for x in K],'f':[[int(x[0]),float(x[2])] for x in F]}
    return c,h,None
jobs=[(c,e['hour']) for e in E for c in e['coins']]; out={}
with ThreadPoolExecutor(8) as ex:
    for c,h,d in ex.map(coin,jobs):
        if d: out[f'{c}|{h}']=d
json.dump(out,open(sys.argv[2]+'/../vadeli.json','w')); print(len(jobs),'coin, vadeli kontratı olan',len(out),':',' '.join(k.split('|')[0] for k in out))
