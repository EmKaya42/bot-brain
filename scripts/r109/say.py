# Research 109, design step (counts only, no price looked at): how many funding payments are large, among the coins that are traded a lot on that day?
import os,re,io,zipfile,numpy as np
S=os.environ['SCRATCH'].rstrip('/')+'/'; R=S+'bt/long/raw/'; z=np.load(S+'bt/long/panel_dec.npz',allow_pickle=True); nm=[str(x) for x in z['names']]; ix={n:i for i,n in enumerate(nm)}; t0=int(z['t0']); V=z['V']*np.where(np.isfinite(z['C']),z['C'],0) if np.nanmedian(z['V'][-600:-300,ix['BTC']])<1e8 else z['V']
D=V.shape[0]//6; dv=np.nansum(V[:D*6].reshape(D,6,-1),1); rk=np.argsort(np.argsort(-dv,1),1); print('BTC gunluk hacim ornegi M$',dv[-30,ix['BTC']]/1e6)
E=[]; iv={}
F=sorted(f for f in os.listdir(R) if 'fundingRate' in f); print('dosya',len(F))
for f in F:
    s=f.split('-')[0]; c=re.sub('USDT$','',s)
    if c not in ix: continue
    with zipfile.ZipFile(R+f) as q: t=q.read(q.namelist()[0]).decode().splitlines()
    for l in t:
        a=l.split(',')
        if not a[0].isdigit(): continue
        E.append((int(a[0]),ix[c],float(a[2]),int(float(a[1]))))
E=np.array(E); print('odeme',len(E)); d=((E[:,0]-t0)//86400000).astype(int); k=(d>=1)&(d<D); E=E[k]; d=d[k]; c=E[:,1].astype(int); r=rk[d-1,c]; vol=dv[d-1,c]; f=E[:,2]; yr=(E[:,0].astype('int64')//1000).astype('datetime64[s]').astype('datetime64[Y]').astype(int)+1970
np.savez(S+'r109/odeme.npz',t=E[:,0].astype(np.int64),c=c.astype(np.int16),f=f,h=E[:,3].astype(np.int8),rank=r.astype(np.int16),vol=vol,names=np.array(nm))
print('aralik saat:',dict(zip(*np.unique(E[:,3],return_counts=True))))
for lab,m in (('ilk 60',r<60),('ilk 100',r<100),('ilk 150',r<150),('hepsi',r<9999)):
    for th in (.001,.002,.003,.005,.01):
        a=m&(np.abs(f)>=th); print(f'{lab:8} |oran| ≥ %{th*100:.1f}: {a.sum():6} odeme (arti {int((a&(f>0)).sum())}, eksi {int((a&(f<0)).sum())}) · yil yil',' '.join(f'{y%100}:{int((a&(yr==y)).sum())}' for y in range(2020,2027)),f'· gun {len(np.unique(d[a]))}')
