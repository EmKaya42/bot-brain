# Research 76: SHORT after a delisting announcement. usage: python3 olay.py <r76 folder> <panel_dec.npz>
import json,sys,numpy as np,datetime as D
B=sys.argv[1]+'/'; H=3600000; E=[e for e in json.load(open(B+'duyurular.json')) if e['vol']>=5]; X=json.load(open(B+'vadeli.json')); f=lambda t:D.datetime.fromtimestamp(t/1000,D.timezone.utc).strftime('%Y-%m-%d %H:%M'); COST=.0046
z=np.load(sys.argv[2],allow_pickle=True); C4=z['C']; V=z['V']; T0=int(z['t0'])
def mkt(a,b):   # mean return of the 60 most traded coins between two times (4-hour closes)
    i=(a-T0)//(4*H)-1; j=(b-T0)//(4*H)-1; j=min(j,len(C4)-1); v=np.nansum(V[max(0,i-180):i],0); k=np.argsort(-v)[:60]; r=C4[j,k]/C4[i,k]-1; return float(np.nanmean(r[np.isfinite(r)]))
def trade(c,h,ent,days,stop=None):
    d=X.get(f'{c}|{h}'); 
    if not d: return None
    m={k[0]:k for k in d['k']}; e=m.get(ent)
    if not e or not e[5]: return None
    px=e[1]; end=ent+days*24*H; t=ent; last=px; out=None
    while t<end and t in m:
        k=m[t]
        if stop and k[2]>=px*(1+stop): last=max(k[1],px*(1+stop)); t+=H; out='stop'; break
        last=k[4]; t+=H
    if t-ent<6*H and out is None: return None
    fund=sum(r for tt,r in d['f'] if ent<tt<=t); return {'c':c,'h':h,'raw':1-last/px,'fund':fund,'net':1-last/px+fund-COST,'mk':mkt(ent,t),'hrs':(t-ent)/H,'why':out or ('bitti' if t<end else '')}
def tab(name,ent_of,days,stop=None,sel=lambda e:True):
    R=[]; G=[]
    for e in E:
        if not sel(e): continue
        r=[x for x in (trade(c,e['hour'],ent_of(e['hour']),days,stop) for c in e['coins']) if x]
        if r: R+=r; G.append(np.mean([x['net'] for x in r]))
    if len(G)<3: print(name,len(G)); return R
    g=np.array(G); n=np.array([x['net'] for x in R]); a=np.array([x['net']+x['mk'] for x in R])
    print(f'{name:34} {len(R):3} coin {len(G):2} duyuru · net ort {n.mean()*100:+6.2f}% orta {np.median(n)*100:+6.2f}% artı %{(n>0).mean()*100:3.0f} · duyuru ort {g.mean()*100:+6.2f}% t {g.mean()/(g.std(ddof=1)/len(g)**.5):+.1f} · fonlama {np.mean([x["fund"] for x in R])*100:+.2f} · piyasadan arındırılmış {a.mean()*100:+6.2f}% · en kötü {n.min()*100:+.0f}% en iyi {n.max()*100:+.0f}%'); return R
q4=lambda h:-(-(h+2*H)//(4*H))*4*H   # first 4-hour close at least one hour after the end of the announcement hour
if __name__=='__main__':
    print(len(E),'duyuru:',' '.join(f(e['hour'])[:10] for e in E))
    for d in (1,3,7): tab(f'SHORT {d} gün',q4,d)
    R=tab('SHORT 3 gün, %20 stop',q4,3,.2); tab('SHORT 7 gün, %20 stop',q4,7,.2); tab('hemen (duyuru + 2 saat), 3 gün',lambda h:h+2*H,3); tab('24 saat sonra, 3 gün',lambda h:q4(h)+24*H,3)
    cut=D.datetime(2025,1,1,tzinfo=D.timezone.utc).timestamp()*1000
    tab('3 gün · 2024 ve öncesi',q4,3,None,lambda e:e['hour']<cut); tab('3 gün · 2025 ve sonrası',q4,3,None,lambda e:e['hour']>=cut)
    for x in sorted(tab('3 gün',q4,3),key=lambda x:x['h']): print('  ',f(x['h']),x['c'],f"net {x['net']*100:+.1f}% fonlama {x['fund']*100:+.1f} piyasa {x['mk']*100:+.1f} {x['why']}")
