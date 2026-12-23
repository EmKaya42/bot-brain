# Research 70: the forecast as a ranking signal inside the live basket's rules, only on days the model has never seen (from 2024-07-01). usage: t70.py <name> …
import os,sys; os.environ.setdefault('SCRATCH','/tmp/claude-0/s/472949100093/scratchpad'); S=os.environ['SCRATCH']; sys.path.insert(0,S+'/r69'); from t69 import *; import glob
A,Z='2024-07-01','2027-01-01'; z=np.load(S+'/r69/c2.npz'); E,Hh=z['E'],z['H']; C2=(E+Hh)/2; q=(p.day>=np.datetime64(A))&(np.arange(p.D)<=LAST); u=p.top(60); mid=np.datetime64('2025-09-25')
def only(w): w=w.copy(); w[p.day<np.datetime64(A)]=0; return cut(w)
def show(n,w,ref=None):
    r,to=sim(p,only(w)); s=stats(p,r,A,Z); h=[stats(p,r,A,str(mid))[0],stats(p,r,str(mid),Z)[0]]; y=p.day.astype('datetime64[Y]').astype(int)+1970; k=q
    t=f'{n:22} sınav S {s[0]:+5.2f} (yarılar {h[0]:+.2f} / {h[1]:+.2f}) t {s[4]:+.1f} yıl {s[1]:+6.1f}% maxDD(0.5) {ddn(r[k]):4.1f} devir {to*p.D/k.sum():.2f} | '+' '.join(f'{c}: {r[y==c].sum()*100:+.0f}' for c in (2024,2025,2026))
    if ref: a=resid_t(r,*ref,a=A); t+=f' | C2 dışında kalan yıllık {a[0][0]:+.1f}% t {a[0][1]:+.2f}, korelasyon E {a[3][0]:+.2f} akış {a[3][1]:+.2f}'
    print(t); return r
rE,rH=(sim(p,only(w))[0] for w in (E,Hh)); print('sınav günleri',int(q.sum()),p.day[q][0],p.day[q][-1]); show('C2 (canlı sepet)',C2); fw=np.full((p.D,p.N),np.nan); cl=np.where(p.alive,p.Cd,np.nan); fw[:-10]=cl[10:]/cl[:-10]-1; sc=score(p)
for n in sys.argv[1:]:
    F=np.full((p.D,p.N),np.nan); G={h:F.copy() for h in (1,5,10)}
    for f in sorted(glob.glob(S+f'/r70/f_{n}_b_*.npz')):
        x=np.load(f); F[x['I'],x['J']]=x['P'].mean(1)
        for h in G: G[h][x['I'],x['J']]=x['P'][:,h-1]
    days=np.flatnonzero(np.isfinite(F).sum(1)>=20); rk=lambda a,b:np.corrcoef(rank(a),rank(b))[0,1]; ic=[];ie=[]
    for d in days:
        j=np.isfinite(F[d])&np.isfinite(fw[d])&np.isfinite(sc[d])
        if j.sum()>=20: ic.append(rk(F[d,j],fw[d,j])); ie.append(rk(F[d,j],sc[d,j]))
    v=F[np.isfinite(F)]; print(f'\n{n}: {len(days)} gün, tahmin ort {v.mean()*100:+.2f}% sapma {v.std()*100:.2f}% · 10 günlük sıra ilişkisi {np.mean(ic):+.3f} (kaba t {np.mean(ic)/np.std(ic)*(len(ic)/10)**.5:+.1f}) · E ile sıra ilişkisi {np.mean(ie):+.2f}')
    w=ls3(p,F,u); show(n+' (10 gün ort.)',w,(rE,rH)); show(f'  (C2 + {n})/2',(C2+w)/2); show(f'  (E+H+{n})/3',(E+Hh+w)/3)
    for h in G: show(f'  yan bilgi: {h}. gün',ls3(p,G[h],u))
