# one set of bt/bn → npz: 5-minute closes (last trade of the candle), highs, lows, hourly open interest
import json,sys,os,glob,numpy as np
SC=os.environ.get('SCRATCH','/tmp/claude-0/s/472949100093/scratchpad'); B=SC+'/bt/bn/'; O=SC+'/r75/'   # usage: SCRATCH=<scratchpad> python3 -I pak.py <sets>
for s in sys.argv[1:]:
    cs=sorted(os.path.basename(f)[:-8] for f in glob.glob(B+s+'/*_5m.json')); D={c:json.load(open(f'{B}{s}/{c}_5m.json')) for c in cs}
    t0=min(d[0]['t'] for d in D.values()); t1=max(d[-1]['t'] for d in D.values()); n=(t1-t0)//300000+1; C=np.full((n,len(cs)),np.nan,'f4'); H=C.copy(); Lo=C.copy(); h0=t0//3600000; m=(t1-t0)//3600000+3; OI=np.full((m,len(cs)),np.nan,'f8')
    for j,c in enumerate(cs):
        i=np.array([(k['t']-t0)//300000 for k in D[c]]); C[i,j]=[k['c'] for k in D[c]]; H[i,j]=[k['h'] for k in D[c]]; Lo[i,j]=[k['l'] for k in D[c]]
        f=f'{B}{s}/{c}_met.json'
        if os.path.exists(f):
            for r in json.load(open(f)):
                k=r[0]//3600000-h0
                if r[0]%3600000==0 and 0<=k<m and r[2] and r[2]>0: OI[k,j]=r[2]
    np.savez(f'{O}{s}.npz',t0=t0,h0=h0,coins=np.array(cs),C=C,H=H,L=Lo,OI=OI); print(s,C.shape,'OI dolu %',round(np.isfinite(OI).mean()*100),flush=True)
