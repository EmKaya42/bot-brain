# Research 76: the hour of Binance's delisting announcement = the first hour in which the coins that close on the same day fall together. usage: python3 -I duyuru.py <folder of spot.mjs> <out json>
import json,sys,glob,os,datetime as D,numpy as np
f=lambda t:D.datetime.fromtimestamp(t/1000,D.timezone.utc).strftime('%Y-%m-%d %H:%M'); H=3600000; G={}
for p in sorted(glob.glob(sys.argv[1]+'/*.json')):
    k=json.load(open(p)); s=os.path.basename(p)[:-9]
    if len(k)<100 or s.endswith(('UP','DOWN','BULL','BEAR')) or s in ('USDC','BUSD','TUSD','PAX','USDP','UST','USDS','USDSB','EUR','GBP','AUD','FDUSD','AEUR','SUSD','DAI'): continue
    G.setdefault(k[-1][0]//86400000,[]).append((s,k))
E=[]
for d,g in sorted(G.items()):
    if len(g)<2: continue
    t1=min(k[-1][0] for _,k in g); T=np.arange(t1-480*H,t1-36*H,H); R=np.full((len(T),len(g)),np.nan); V=R.copy()
    for j,(s,k) in enumerate(g):
        m={x[0]:x for x in k}
        for i,t in enumerate(T):
            if t in m and t-H in m: R[i,j]=m[t][4]/m[t-H][4]-1; V[i,j]=m[t][5]/(np.mean([m[t-H*q][5] for q in range(1,25) if t-H*q in m] or [1])+1)
    md=np.nanmedian(R,1); share=np.nanmean(R<=-.05,1); hit=np.flatnonzero((md<=-.07)&(share>=.6)); best=int(np.nanargmin(md))
    print(f(t1),len(g),'coin:',' '.join(s for s,_ in g)[:110],'| ilk ortak düşüş',f'{f(T[hit[0]])} orta {md[hit[0]]*100:.0f}% hacim ×{np.nanmedian(V[hit[0]]):.0f}' if len(hit) else 'YOK',f'| en büyüğü {f(T[best])} {md[best]*100:.0f}%')
    if len(hit): E.append({'hour':int(T[hit[0]]),'close':int(t1),'coins':[s for s,_ in g],'med':float(md[hit[0]]),'vol':float(np.nanmedian(V[hit[0]]))})
json.dump(E,open(sys.argv[2],'w')); print(len(E),'duyuru',sum(len(e['coins']) for e in E),'coin')
