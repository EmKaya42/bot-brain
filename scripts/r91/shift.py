# Research 91: the signals' result per period with the 1H and 4H candles starting 0 to 225 minutes late (backtest.mjs with SHIFT)
# python3 -I shift.py <bt folder> [<base folder>] [<variant>] [<name of the other folders>] [<shifts, e.g. 5,10>]   (91b, the check grid itself: … r91g0 Nqs20gs r91g 5,10)
import sys,os,re,json,numpy as np
B=sys.argv[1]; base=sys.argv[2] if len(sys.argv)>2 else 'r88'; V=sys.argv[3] if len(sys.argv)>3 else 'Pqs20gs'; O=sys.argv[4] if len(sys.argv)>4 else 'r91s'; SH=[s for s in (sys.argv[5] if len(sys.argv)>5 else '45,90,135,180,225').split(',') if os.path.exists(f'{B}/{O}{s}/done')]
def read(d):   # set -> mean over its starting days of (gain %, largest drop, trades, mean R)
    o={}
    for f in sorted(os.listdir(f'{B}/{d}')):
        m=re.match(r'n_(.+)_(\d+)\.txt$',f)
        if not m: continue
        for l in open(f'{B}/{d}/{f}'):
            w=l.split()
            if w and w[0]==V: o.setdefault(m[1],[]).append((float(w[3]),float(w[4]),int(w[1]),float(w[6])))
    return {k:np.mean(v,0) for k,v in o.items()}
R={0:read(base),**{s:read(O+s) for s in SH}}; q=[s for s in R[0] if all(s in r for r in R.values())]; A=np.array([[R[k][s][0] for s in q] for k in R]); D=np.array([[R[k][s][1] for s in q] for k in R]); T=np.array([[R[k][s][2] for s in q] for k in R]); M=np.array([[R[k][s][3] for s in q] for k in R]); n=len(q)
print(f'{n} dönem, {V}, araştırma büyüklüğü\nkaydırma  ort  ortanca kârda  fark    t  daha iyi  düşüş (en çok)  işlem  R/işlem')
t=lambda d:d.mean()/(d.std(ddof=1)/len(d)**.5) if d.std() else 0
def row(k,a,d,tr,r): x=a-A[0]; print(f'{k:8} {a.mean():+5.2f} {np.median(a):+5.1f} {(a>0).sum():5} {x.mean():+6.2f} {t(x):+5.1f} {(x>.05).sum():5}/{n} {d.mean():8.1f} {d.max():5.0f} {tr.mean():8.0f}  {(r*tr).sum()/tr.sum():+.3f}')
for i,k in enumerate(R): row(str(k),A[i],D[i],T[i],M[i])
if len(R)>1:
    s=A[1:].mean(0); print(f'\nkaydırılmışların ortalaması {s.mean():+.2f} (dönemlere göre t {t(s):+.1f}) · hepsinin {A.mean():+.2f} · bugünkü eksi hepsi {A[0].mean()-A.mean():+.2f} · bugünkü eksi kaydırılmışlar {(A[0]-s).mean():+.2f}, t {t(A[0]-s):+.1f}, daha iyi {(A[0]>s).sum()}/{n}')
    c=np.corrcoef(A); print('dönem sonuçlarının ilişkisi: bugünkü ile kaydırılmışlar',' '.join(f'{x:.2f}' for x in c[0,1:]),'· kaydırılmışlar arası ort %.2f'%((c[1:,1:].sum()-len(c)+1)/((len(c)-1)*(len(c)-2)) if len(c)>2 else np.nan)); print('bir dönemde sonuçlar arasındaki sapma (standart): ortanca %.1f puan'%np.median(A.std(0,ddof=1)))
    for lab,f in (('2020',lambda s:s.startswith('h20')and int(s[1:])<2013),('2021–22',lambda s:s[:3] in('h21','h22')or s in('bull21','crash21','luna22','ftx22')),('2023–24',lambda s:s[:3] in('h23','h24')or s in('calm23','bull24','aug24')),('2025–26',lambda s:s[:3] in('h25','h26')or s in('chop25','oct25'))): j=[i for i,x in enumerate(q) if f(x)]; print(f'  {lab} ({len(j)}): bugünkü {A[0,j].mean():+.1f} · kaydırılmış',' '.join(f'{A[i,j].mean():+.1f}' for i in range(1,len(A))))
