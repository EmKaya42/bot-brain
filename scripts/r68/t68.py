# Research 68: real SHORT entries against random ones (run43 folder r68). usage: python3 -I t68.py <folder>
import glob,os,re,sys
R=sys.argv[1]; LONG=['bull21','crash21','luna22','ftx22','calm23','bull24','aug24','chop25','oct25']; OLD=['d4','d5','d90','d3','dall','d6','w1']; P={};N={};AR={};DD={}
for f in glob.glob(f'{R}/n_*.txt'):
    s=re.match(r'n_(.+)_[\d.]+\.txt',os.path.basename(f)).group(1)
    for l in open(f).read().splitlines()[2:]:
        p=l.split()
        if len(p)<9 or not re.match(r'^[PN]q',p[0]): continue
        for d,x in ((N,p[1]),(P,p[3]),(DD,p[4]),(AR,p[6])): d.setdefault(p[0][2:],{}).setdefault(s,[]).append(float(x))
m=lambda d,v,s:sum(d[v][s])/len(d[v][s]); sets=sorted(P['s20gs']); clean=[s for s in sets if s not in LONG+OLD]; av=lambda a:sum(a)/len(a); sd=lambda a:(sum((x-av(a))**2 for x in a)/(len(a)-1))**.5
for g,ss in (('temiz',clean),('uzun + eski',[s for s in LONG+OLD if s in sets]),('hepsi',sets)):
    b=[m(P,'s20gs',s) for s in ss]; print(f'\n{g}: {len(ss)} dönem · gerçek ort {av(b):+.1f}, kârda {sum(x>0 for x in b)}, işlem {av([m(N,"s20gs",s) for s in ss]):.0f}, ortR {av([m(AR,"s20gs",s) for s in ss]):+.3f}, maxDD {av([m(DD,"s20gs",s) for s in ss]):.1f}')
    for k,nm in (('C','aynı an, rastgele coin'),('Z','aynı coin, kaydırılmış saat'),('B','rastgele coin + saat')):
        V=[v for v in P if re.match(rf's20gs{k}\d+$',v)]; e=[av([m(P,v,s) for v in V]) for s in ss]; d=[x-y for x,y in zip(b,e)]; seeds=[av([m(P,v,s) for s in ss]) for v in V]
        print(f'  {nm:28} ort {av(e):+5.1f} (tohumlar {min(seeds):+.1f} … {max(seeds):+.1f}, sapma {sd(seeds):.2f}) kârda {sum(x>0 for x in e):2} işlem {av([m(N,v,s) for v in V for s in ss]):4.0f} ortR {av([m(AR,v,s) for v in V for s in ss]):+.3f} maxDD {av([m(DD,v,s) for v in V for s in ss]):4.1f} | gerçek − rastgele {av(d):+5.1f} t {av(d)/(sd(d)/len(d)**.5):+.1f} · daha iyi olduğu dönem {sum(x>0 for x in d)}/{len(d)} · z {(av(b)-av(seeds))/sd(seeds):+.1f}')
