# Research 108: one dollar candle series per coin from the spot pairs (USDT, BTC x BTCUSDT, ETH x ETHUSDT); the pair of a month is chosen with the month before it
# -> spot_usd/<COIN>.npz (i, o h l c, q = dollar volume of all three pairs) and bt/long/panel_spot.npz (4-hour panel in the format of xs54.P)
import os,re,json,numpy as np
S=os.environ['SCRATCH'].rstrip('/')+'/'; D=S+'r105/spot5/'; OUT=S+'r105/spot_usd/'; os.makedirs(OUT,exist_ok=True)
T=lambda s:int(np.datetime64(s,'m').astype('int64')//5); I0,I1=T('2017-12-01'),T('2021-01-01'); n=I1-I0
MON=((np.arange(I0,I1)*5).astype('datetime64[m]').astype('datetime64[M]').astype(int)); M0=MON[0]; NM=MON[-1]-M0+1; ms=np.searchsorted(MON,np.arange(M0,M0+NM+1))
STABLE={'TUSD','PAX','USDC','USDS','USDSB','BUSD','EUR','GBP','AUD','DAI','SUSD','UST','PAXG','WBTC','BGBP','BKRW','IDRT','TRY','RUB','ZAR','NGN','UAH','BIDR','BVND','BRL'}
def raw(s):
    f=D+s+'.npz'
    if not os.path.exists(f): return None
    z=np.load(f); i=z['i']-I0; k=(i>=0)&(i<n)&(z['c']>0)&(z['l']>0); A=np.full((5,n),np.nan,np.float32); A[4]=0
    for j,x in enumerate('ohlcq'): A[j,i[k]]=z[x][k]
    return A
R={'USDT':(np.ones(n),np.ones(n))}
for q in ('BTC','ETH'): a=raw(q+'USDT').astype(float); R[q]=(a[0],a[3])
P=[f[:-4] for f in os.listdir(D) if f.endswith('.npz')]; C={}
for s in P:
    q=next(x for x in ('USDT','BTC','ETH') if s.endswith(x)); c=s[:-len(q)]
    if c in STABLE or re.search(r'.(UP|DOWN|BULL|BEAR)$',c) or c in('BULL','BEAR'): continue
    C.setdefault(c,[]).append(q)
log={'cift':0,'yok':0}; use={}; odd=[]; names=sorted(C); K4=n//48; pan={k:np.full((K4,len(names)),np.nan,np.float32) for k in 'OHLC'}; pan['V']=np.zeros((K4,len(names)),np.float32)
for ci,c in enumerate(names):
    A={}; st={}
    for q in C[c]:
        a=raw(c+q)
        if a is None: continue
        ro,rc=R[q]; A[q]=a; vol=a[4]*rc; cl=a[3]
        for m in range(NM):
            x=cl[ms[m]:ms[m+1]]; x=x[np.isfinite(x)]
            if len(x)<1000: continue
            d=np.abs(np.diff(x)); d=d[d>2e-6*np.median(x)]; st[q,m]=(np.nansum(vol[ms[m]:ms[m+1]]),(d.min()/np.median(x)) if len(d) else 1.)
    U=np.full((5,n),np.nan); U[4]=0
    for q,a in A.items(): U[4]+=np.nan_to_num(a[4]*R[q][1])
    pick=[]
    for m in range(1,NM):
        w=[(st[q,m-1][0],q) for q in A if (q,m-1) in st and st[q,m-1][1]<=.003 and np.isfinite(A[q][3,ms[m]:ms[m+1]]).any()]
        if not w: pick.append('-'); continue
        q=max(w)[1]; pick.append(q); s_=slice(ms[m],ms[m+1]); o,h,l,cl=A[q][:4,s_].astype(float); ro,rc=R[q][0][s_],R[q][1][s_]; mid=(ro+rc)/2; O,L_=o*ro,cl*rc; U[0,s_]=O; U[3,s_]=L_; U[1,s_]=np.fmax(np.fmax(O,L_),h*mid); U[2,s_]=np.fmin(np.fmin(O,L_),l*mid)
    ok=np.isfinite(U[:4]).all(0)
    if not ok.any(): log['yok']+=1; continue
    i=np.flatnonzero(ok); o,h,l,cl,v=U[:,i]; use[c]=''.join(x[0] for x in pick); np.savez(OUT+c+'.npz',i=(i+I0).astype(np.int32),o=o,h=h,l=l,c=cl,q=v)
    b=(h/np.maximum(o,cl)>2)|(l/np.minimum(o,cl)<.5); r=np.r_[1,cl[1:]/cl[:-1]]; g=np.r_[True,np.diff(i)>1]
    for k in np.flatnonzero(b|((np.maximum(r,1/r)>1.8)&~g)): odd.append((c,str(np.datetime64(int(i[k]+I0)*5,'m')),*(float(f'{x:.4g}') for x in (o[k],h[k],l[k],cl[k])),f'{v[k]:.0f}$'))
    k4=i//48; u,f,cnt=np.unique(k4,return_index=True,return_counts=True); e=f+cnt-1; pan['O'][u,ci]=o[f]; pan['C'][u,ci]=cl[e]; pan['H'][u,ci]=np.maximum.reduceat(h,f); pan['L'][u,ci]=np.minimum.reduceat(l,f); pan['V'][u,ci]=np.add.reduceat(v,f)
json.dump(use,open(S+'r105/spot_cift.json','w')); keep=[i for i,c in enumerate(names) if c in use]; d0=31*6   # the panel starts on 1 Jan 2018
np.savez(S+'bt/long/panel_spot.npz',names=np.array([names[i] for i in keep]),F=np.zeros((K4-d0,len(keep)),np.float32),t0=(I0*5+31*1440)*60000,**{k:v[d0:,keep] for k,v in pan.items()})
print('coin',len(keep),'dolar mumu kurulamayan',log['yok']); L=[k for k in range(1,NM)]; print('aylara gore coin (USDT/BTC/ETH cifti):',' '.join(f"{np.datetime64(int(M0+m),'M')}:"+'/'.join(str(sum(x[m-1]==q for x in use.values())) for q in 'UBE') for m in L))
print('olagandisi mum',len(odd)); [print('  ',x) for x in odd[:60]]
