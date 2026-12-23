# OKX's own daily panel (okxd) with OKX's own taker volumes (okxtk); funding of the same coin on Binance
import sys; sys.argv=sys.argv[:1]
from lib55 import *
from okx54 import Q
import json,os
o=Q(); onm=[str(x) for x in o.names]; o.ok[:,[i for i,n in enumerate(onm) if n in ('XAUT','PAXG','USDC','NATGAS','COPPER')]]=False; o.uni={}
MAP={n:next((m for m in (n,'1000'+n,'1000000'+n,'10000'+n,'1M'+n) if m in IDX),None) for n in onm}; sh=int((o.day[0]-p.day[0]).astype(int))
for i,n in enumerate(onm):
    if MAP[n]: L=min(o.D,p.D-sh); o.Fd[:L,i]=p.Fd[sh:sh+L,IDX[MAP[n]]]
OB=np.zeros((o.D,o.N)); OS=np.zeros((o.D,o.N)); got=0
for i,n in enumerate(onm):
    f=f'../r58/okxtk/{n}.json'
    if not os.path.exists(f): continue
    a=np.array(json.load(open(f)),float).reshape(-1,3); d=((a[:,0]-o.t0)//86400000).astype(int); k=(d>=0)&(d<o.D); OS[d[k],i]=a[k,1]; OB[d[k],i]=a[k,2]; got+=1
OV=OB+OS; OL=int(np.flatnonzero((OV>0).sum(1)>20)[-1]); OL=min(OL,o.D-1)
if __name__=='__main__':
    m=(OV>0)&(o.Vd>0); m[OL:]=False; r=OV[m]/o.Vd[m]; print('OKX',got,'coin, son gün',o.day[OL],'· taker toplamı / mum hacmi: medyan',np.median(r).round(4),'· %2 içinde',np.mean(np.abs(r-1)<.02).round(3),'· eksik gün payı',1-(m[:OL].sum()/((o.Vd[:OL]>0)&(OV[:OL].sum(0)>0)).sum()).round(3))
    print('eşleşmeyen Binance adı',[n for n in onm if not MAP[n]][:40])
    lag={k:np.mean(np.abs(OV[max(0,k):o.D+min(0,k)][m[max(0,k):o.D+min(0,k)]]/np.maximum(o.Vd[max(0,-k):o.D-max(0,k)][m[max(0,k):o.D+min(0,k)]],1)-1)<.02).round(3) for k in (-1,0,1)}; print('gün kayması denemesi (0 en iyi olmalı)',lag)
