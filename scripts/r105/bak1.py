from epo import *
from flowlib import *
from collections import Counter
Z=np.load(SCR_+'/r105/dakika.npz'); A={k:Z[k].astype(float) for k in Z.files}; has=np.isfinite(A['Q']); H=np.load(SCR_+'/r105/saatlik.npz'); HQ=H['HQ']
for dy in ('2025-01-29','2025-01-14','2023-11-14'):
    d=int((np.datetime64(dy)-p.day[0]).astype(int)); m=has[d]&(QV[d]>0); q=A['Q'][d,m]/QV[d,m]; print(dy,'coin',m.sum(),'oran: en kucuk %.3f ortanca %.3f en buyuk %.3f'%(q.min(),np.median(q),q.max()),'dakika',sorted(Counter(A['n'][d,m].astype(int)).items())[:4]); i=np.flatnonzero(m)[np.argmax(np.abs(q-1))]; 
    v4=p.V4[6*d:6*d+6,i]; h=HQ[d,i].reshape(6,4).sum(1); print('   ',nm[i],'4 saatlik/dakika oranlari',np.round(v4/np.maximum(h,1),3), 'komsu gun saat hacimleri', np.round(HQ[d,i]/1e6,2))
z0=has&(QV<=0); a=np.argwhere(z0); print('dakika var, 4 saatlik yok: hacmi sifir olan',(A['Q'][z0]==0).sum(),'/',z0.sum(),'· ilk 60 icinde',(z0&p.top(60)).sum(),'· kalanlarin coinleri',Counter(nm[i] for d,i in a if A['Q'][d,i]>0).most_common(20))
k=has&p.alive&(p.age>1); b=np.argwhere(k&(np.abs(np.where(has,A['R'],0)-p.lr)>.005)); print('getirisi tutmayan',[(nm[i],str(p.day[d]),round(A['R'][d,i],4),round(p.lr[d,i],4),int(A['n'][d,i])) for d,i in b])
u=p.top(60); y0=~has&(QV>0)&u&(p.day<np.datetime64('2026-12-01'))[:,None]; print('ilk 60da dakikasi olmayan (Aralik 2026 haric)',y0.sum(),Counter(str(p.day[d]) for d,_ in np.argwhere(y0)).most_common(8)); l=has&(A['n']<1400)&u; print('ilk 60da 1400 dakikadan az',l.sum(),Counter(str(p.day[d]) for d,_ in np.argwhere(l)).most_common(10))
bad=has&u&((A['B1']>A['Q1']*1.0001)|(A['B']>A['Q']*1.0001)|(A['Q1']<0)|(A['B']<0)|(A['rv']<=0)); print('bozuk satir (alis>hacim, sifir oynaklik)',bad.sum())
q1=(A['Q1']/A['Q'])[u&has&(A['Q']>0)]; q5=(A['Q5']/A['Q'])[u&has&(A['Q']>0)]; print('ceyrek saatin ilk dakikasinin hacim payi: ortanca %.3f (duzgun olsa %.3f) · ilk 5 dakika %.3f (%.3f)'%(np.median(q1),4/60,np.median(q5),20/60))
