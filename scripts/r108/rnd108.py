# Research 108, information: the bot's SHORT entries of 2018-2019 against random ones (same engine, stops, exits; research size)
import sys,re,glob; F=sys.argv[1]; P=['s1803','s1805','s1807','s1809','s1811','s1901','s1903','s1905','s1907','s1909','s1911']; R={}
for s in P:
    for l in open(f'{F}/n_{s}_0.txt').read().splitlines()[2:]:
        q=l.split()
        if len(q)>=9 and q[0].startswith('Nq'): R.setdefault(q[0][2:],{})[s]=(float(q[3]),int(q[1]))
av=lambda v:sum(v)/len(v); B='s20gsu60'; real=[R[B][s][0] for s in P]; print('donem              '+' '.join(f'{s[1:]:>6}' for s in P)+'   ort   islem')
row=lambda n,v,k:print(f'{n:18} '+' '.join(f'{x:+6.1f}' for x in v)+f' {av(v):+6.2f}  {k:.0f}'); row('botun girisleri',real,sum(R[B][s][1] for s in P))
for k,n in (('C','ayni an, baska coin'),('Z','ayni coin, baska an'),('B','ikisi rastgele')):
    S=[v for v in R if re.fullmatch(B+k+r'\d+',v)]; d=[av([R[v][s][0] for v in S]) for s in P]; row(n[:18],d,av([sum(R[v][s][1] for s in P) for v in S])); x=[a-b for a,b in zip(real,d)]; m=av(x); sd=(sum((v-m)**2 for v in x)/(len(x)-1))**.5
    tot=sorted(av([R[v][s][0] for s in P]) for v in S); print(f'      fark {m:+.2f} (t {m/(sd/len(x)**.5):+.1f}), iyi oldugu donem {sum(v>0 for v in x)}/{len(P)} · {len(S)} tohumun ortalamasi {tot[0]:+.1f} … {tot[-1]:+.1f}, gercekten iyi olan {sum(v>av(real) for v in tot)}')
