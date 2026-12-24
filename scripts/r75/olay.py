# Research 75: what does the price do after a sharp fall (rise) in which open interest collapses, i.e. after forced closing of positions?
# usage: python3 -I olay.py <folder with the npz files of pak.py>
import sys,glob,os,numpy as np
D=sys.argv[1]+'/'; EARLY=['h2112','h2203','luna22','h2207','h2209','ftx22','h2301','h2303','h2305','calm23','h2309','h2310','h2312']; HZ=(1,4,12,24); COST=.0016
def events(px=.04,k=3,oi=-.05,oimax=None,side=-1):   # side -1: fall, +1: rise · oimax: the comparison (open interest hardly changed)
    out=[]; seen=set()
    for f in sorted(glob.glob(D+'*.npz')):
        s=os.path.basename(f)[:-4]; z=np.load(f); C=z['C'].astype('f8'); OI=z['OI']; t0=int(z['t0']); h0=int(z['h0']); n=len(C); first=-(-t0//3600000)
        hrs=np.arange(first+1,(t0+n*300000)//3600000); idx=((hrs*3600000-t0)//300000-1); P=C[idx]   # close at the full hour
        r=P[1:]/P[:-1]-1; hrs=hrs[1:]; idx=idx[1:]; ks=hrs-h0; o=OI[ks]/OI[ks-1]-1
        cs=np.cumsum(np.vstack([np.zeros(r.shape[1]),np.nan_to_num(r)]),0); c2=np.cumsum(np.vstack([np.zeros(r.shape[1]),np.nan_to_num(r)**2]),0)
        last={}
        for i in range(240,len(r)):
            m=(cs[i]-cs[i-240])/240; sg=np.sqrt(np.maximum((c2[i]-c2[i-240])/240-m*m,0)); lim=np.maximum(px,k*sg); hit=(side*r[i]>=lim)&np.isfinite(o[i])&((o[i]<=oi) if oimax is None else (o[i]>=oimax))
            for j in np.flatnonzero(hit):
                if hrs[i]-last.get(j,-99)<24: continue
                last[j]=hrs[i]; e=idx[i]+2; c=str(z['coins'][j])
                if e+288>=n or (c,int(hrs[i])) in seen: continue
                seen.add((c,int(hrs[i]))); p=C[e,j]; q=[C[e+12*h,j]/p-1 for h in HZ]; mk=[np.nanmean(C[e+12*h]/C[e]-1) for h in HZ]
                if np.all(np.isfinite(q)): out.append((s,c,int(hrs[i]),r[i,j],o[i,j],*q,*mk))
    return out
def stat(E,h,adj=False,s=1):   # s: +1 LONG, -1 SHORT; net of costs; t over days
    x=np.array([s*(e[5+h]-(e[9+h] if adj else 0)) for e in E]); d=np.array([e[2]//24 for e in E]); u=np.unique(d); g=np.array([x[d==k].mean() for k in u])
    return len(x),len(u),x.mean()*100,np.median(x)*100,g.mean()*100,g.mean()/(g.std(ddof=1)/len(g)**.5) if len(g)>2 else 0,(g.mean()-COST)/(g.std(ddof=1)/len(g)**.5) if len(g)>2 else 0
def show(name,E,s):
    print(f'\n{name}: {len(E)} olay')
    for lab,q in (('tasarım',[e for e in E if e[0] in EARLY]),('sınav',[e for e in E if e[0] not in EARLY]),('hepsi',E)):
        if len(q)<5: print('  ',lab,len(q)); continue
        print(f'  {lab:8}',' | '.join(f'{HZ[h]:2}s: ort {a[2]:+.2f} orta {a[3]:+.2f} günlük ort {a[4]:+.2f} t {a[5]:+.1f} net t {a[6]:+.1f}' for h in range(4) for a in [stat(q,h,s=s)]),f'· {stat(q,0)[0]} olay {stat(q,0)[1]} gün')
        print(f'  {"":8}',' | '.join(f'    piyasadan arındırılmış {a[4]:+.2f} t {a[5]:+.1f}' for h in range(4) for a in [stat(q,h,True,s)]))
    ss=sorted({e[0] for e in E}); print('   set başına net artı olanlar:',' '.join(f'{HZ[h]}s {sum(np.mean([s*e[5+h] for e in E if e[0]==k])>COST for k in ss)}/{len(ss)}' for h in range(4)))
if __name__=='__main__':
    dn=events(); show('DÜŞÜŞ ŞELALESİ → LONG (fiyat ≤ −max(%4,3σ), açık poz. ≤ −%5)',dn,1); show('KARŞILAŞTIRMA: aynı düşüş, açık poz. ≥ −%1 → LONG',events(oimax=-.01),1)
    up=events(side=1); show('YÜKSELİŞ ŞELALESİ → SHORT',up,-1); show('KARŞILAŞTIRMA: aynı yükseliş, açık poz. ≥ −%1 → SHORT',events(oimax=-.01,side=1),-1)
    print('\nkomşular (LONG, düşüş): ')
    for px,oi in ((.04,-.03),(.04,-.08),(.03,-.05),(.06,-.05),(.08,-.08)):
        E=events(px=px,oi=oi); print(f'  fiyat %{px*100:.0f} açık poz. %{oi*100:.0f}: {len(E)} olay ·',' · '.join(f'{HZ[h]}s {a[4]:+.2f} (t {a[5]:+.1f})' for h in range(4) for a in [stat(E,h)]))
    np.save(D+'dusus.npy',np.array([(e[0],e[1],str(e[2])) for e in dn]))
