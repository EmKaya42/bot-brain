# Research 102, extra information only: is the smaller risk of the list of 30 / the half size rule something new, or the same as making the signal trades smaller?
from pay100 import *
g=lambda n: load(n.split('/')[0]+':Pq'+n.split('/')[1],J); half=np.arange(len(ds))<len(ds)//2
print('yalnız sinyaller, 0,45 büyüklükte:')
C={k:series(g(k),.45,0)[1] for k in ('r99/s20gsu100','r99/s20gsu75','r99/s20gsu60','r99/s20gsu45','r102/s20gsu30','r102/s20gsu60rj','r102/s20gsu60bx','r102/s20gsu60f1')}
for k,c in C.items(): print(f'  {k:18s} 55 günde {c.mean()*5500:+.2f} ± {c.std(ddof=1)/len(c)**.5*5500:.2f} · oynama {c.std()*100:.2f} · Sharpe {sh55(c):+.2f} · düşüş {dd(c):.1f} · yarılar {c[half].mean()*5500:+.2f} / {c[~half].mean()*5500:+.2f}')
b=series(g('r99/s20gsu60'),0,.65)[1]; print(f'yalnız sepet 0,65: {b.mean()*5500:+.2f}, oynama {b.std()*100:.2f}, Sharpe {sh55(b):.2f}, düşüş {dd(b):.1f}')
a=series(g('r99/s20gsu60'),.45,.65)[1]
print('bütün bot, bugünküyle eşit oynaklıkta fark:')
def line(lab,c): e=c*a.std()/c.std()-a; print(f'  {lab:26s} ort {c.mean()*5500:+.2f} · Sharpe {sh55(c):.2f} · düşüş {dd(c):.1f} · fark {e.mean()*5500:+.2f} (t {tt(e):+.2f}) · yarılar {e[half].mean()*5500:+.2f} / {e[~half].mean()*5500:+.2f}')
for k in (0,.15,.25,.35): line(f'liste 60, sinyal {k:.2f}',series(g('r99/s20gsu60'),k,.65)[1])
for n in ('r99/s20gsu45','r102/s20gsu30','r102/s20gsu60rj'):
    for k in (.45,.65): line(f'{n.split("/")[1]}, sinyal {k:.2f}',series(g(n),k,.65)[1])
