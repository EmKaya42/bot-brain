# Research 80: how much of the result is selection? Every setting ever tried on the 43 past periods (run43 folders) → deflated Sharpe, probability of
# backtest overfitting (random halves of the periods) and "what if I had always picked the best setting of the periods before".
# usage: python3 -I denemeler.py <bt folder> [folders…]      (default: all r*/n_*.txt with at least 39 periods)
import glob,os,re,sys,math,random
BT=sys.argv[1]; only=sys.argv[2:]
ND=lambda x:.5*math.erfc(-x/2**.5)
def NI(p):   # inverse of the normal distribution
    a,b=-9.,9.
    for _ in range(80):
        m=(a+b)/2
        if ND(m)<p: a=m
        else: b=m
    return (a+b)/2
av=lambda x:sum(x)/len(x)
def sd(x): m=av(x); return (sum((v-m)**2 for v in x)/(len(x)-1))**.5
R={}; START={}   # folder → variant → period → [results of its shifted windows]
for f in glob.glob(BT+'/r*/n_*.txt'):
    r=f.split('/')[-2]; m=re.match(r'n_(.+)_[\d.]+\.txt',os.path.basename(f))
    if not m or (only and r not in only) or r.endswith('sum') or r in ('r41m','r45m'): continue    # copies of other folders
    L=open(f,errors='replace').read().splitlines()
    if len(L)<3 or not L[0].startswith('test: '): continue
    s=m.group(1); START[s]=min(START.get(s,'9'),L[0][6:16])
    for l in L[2:]:
        p=l.split()
        if len(p)<9: continue
        k=re.sub(r'^[PN]q?(?=[a-zA-Z])','',p[0])
        if re.match(r's20gs([CZB]\d+|c\d+|thr|L10)$',k): continue   # random entries and worse conditions (extra cost, harder fills, later entries) are not settings somebody could choose
        R.setdefault(r,{}).setdefault(k,{}).setdefault(s,[]).append(float(p[3]))
def analyse(name,M,live,extra=0):
    """M: variant → period → result; every variant has all periods"""
    P=sorted(set.intersection(*(set(v) for v in M.values())),key=lambda s:START[s]); V=[k for k in M]; X={k:[M[k][s] for s in P] for k in V}; T=len(P)
    # the same results under two names count once
    seen={}; [seen.setdefault(tuple(round(x,2) for x in X[k]),k) for k in ([live]+[k for k in V if k!=live])]; V=list(seen.values()); N=len(V)
    SR={k:av(X[k])/sd(X[k]) for k in V}; x=X[live]; m,s=av(x),sd(x); g3=av([((v-m)/s)**3 for v in x]); g4=av([((v-m)/s)**4 for v in x]); sr=SR[live]
    z=[[(v-av(X[k]))/sd(X[k]) for v in X[k]] for k in V]; c=[sum(a*b for a,b in zip(z[i],z[j]))/(T-1) for i in range(N) for j in range(i)]; rho=av(c) if c else 1
    print(f'\n{name}: {N} ayrı ayar, {T} dönem · canlı ayar {live}: ort {m:+.2f}, sapma {s:.1f}, dönem Sharpe {sr:.2f} (t {sr*T**.5:.1f}), en iyi ayar {max(V,key=lambda k:SR[k])} {max(SR.values()):.2f} · denemelerin Sharpe sapması {sd(list(SR.values())):.3f}, aralarındaki ortalama korelasyon {rho:.2f}')
    vs=sd(list(SR.values())); e=.5772156649
    for lab,n in (('hepsi ayrı sayılırsa',N+extra),('korelasyonla etkin sayı',max(2,rho+(1-rho)*(N+extra)))):
        s0=vs*((1-e)*NI(1-1/n)+e*NI(1-1/(n*math.e))); d=ND((sr-s0)*(T-1)**.5/(1-g3*sr+(g4-1)/4*sr*sr)**.5); print(f'  düzeltilmiş Sharpe ({lab}, {n:.0f} deneme): şansla beklenen en iyi {s0:.2f} → DSR {d:.2f}')
    print(f'  hiç deneme düzeltmesi yok: PSR {ND(sr*(T-1)**.5/(1-g3*sr+(g4-1)/4*sr*sr)**.5):.4f}')
    rng=random.Random(80); low=0; oo=[]; lv=[]; best=[]; K=2000
    for _ in range(K):
        h=set(rng.sample(range(T),T//2)); I=[i for i in range(T) if i in h]; O=[i for i in range(T) if i not in h]; mi={k:av([X[k][i] for i in I]) for k in V}; b=max(V,key=lambda k:mi[k]); mo={k:av([X[k][i] for i in O]) for k in V}
        rk=sum(mo[k]<=mo[b] for k in V)/N; low+=rk<=.5; oo.append(mo[b]); lv.append(mo[live]); best.append(mi[b])
    print(f'  yarısında seç, öbür yarısında bak ({K} bölme): PBO {low/K:.2f} · seçilenin seçildiği yarı {av(best):+.2f} → öbür yarı {av(oo):+.2f} · canlı ayar öbür yarıda {av(lv):+.2f}')
    seq=[]; 
    for t in range(12,T):
        b=max(V,key=lambda k:av(X[k][:t])); seq.append((X[b][t],X[live][t],b))
    print(f'  sadece önceki dönemlere bakıp en iyiyi seçseydim ({len(seq)} dönem): {av([a for a,_,_ in seq]):+.2f}, canlı ayar aynı dönemlerde {av([b for _,b,_ in seq]):+.2f} · seçilenler {len(set(k for _,_,k in seq))} farklı ayar')
    return SR
full=lambda r:{k:{s:av(v) for s,v in d.items()} for k,d in R[r].items() if len(d)>=43}
new={}; old={}
for r in sorted(R):
    for k,d in full(r).items(): (new if r in ('r78f','r79','r80') else old).setdefault(k+('' if r not in('r79',) else '@79'),d)
print('klasörler:',' '.join(f'{r}:{len(full(r))}' for r in sorted(R)))
if new: analyse('DÜZELTİLMİŞ HESAPLA (78–80)',new,'s20gsm30@79' if 's20gsm30@79' in new else 's20gs')
if old: analyse('ESKİ HESAPLA (39–68)',old,'s20gs')
