# Research 82: reads the files of pasif.mjs → does "limit first, market after W minutes" beat entering at market? usage: python3 -I pasif.py <out1.json> …
import json,sys,math
R=[r for f in sys.argv[1:] for r in json.load(open(f))]; av=lambda v:sum(v)/len(v) if v else float('nan')
def t(v): m=av(v); s=(sum((x-m)**2 for x in v)/(len(v)-1))**.5; return m/(s/len(v)**.5) if s else 0
P={}
for r in R: P.setdefault(r[0],[]).append(r)
start={k:min(x[2] for x in v) for k,v in P.items()}; early=[k for k in P if start[k]<1704067200000]; late=[k for k in P if k not in early]
print(f'{len(R)} işlem, {len(P)} dönem ({len(early)} tanesi 2024 öncesi) · piyasa emriyle ort {av([r[7]["piyasa"] for r in R]):+.4f}R · listedeki (masraftan önce ölçülen) R ort {av([r[5] for r in R]):+.4f} · stop uzaklığı ort %{av([r[9] for r in R])*100:.2f}')
print('yol       doldu%  doldu dk  dolmayanda kayma bp | fark R/işlem      t  iyi dönem | 2024 öncesi / sonrası | dönem başına hesap % (canlı büyüklük) | atlanırsa fark R')
for W in (5,10,15,30):
    for x in (2,3,5):
        k=f'{W}_{x}'; ok=[r for r in R if r[7]['p'+k] is not None]; f=[r for r in ok if r[8][k][0]]; n=[r for r in ok if not r[8][k][0] and r[8][k][1] is not None]
        d={p:av([r[7]['p'+k]-r[7]['piyasa'] for r in v if r[7]['p'+k] is not None]) for p,v in P.items()}; m=av([r[7]['p'+k]-r[7]['piyasa'] for r in ok])
        a={p:sum(r[4]*(r[7]['p'+k]-r[7]['piyasa']) for r in v if r[7]['p'+k] is not None)*100*.7 for p,v in P.items()}
        print(f'W{W:2} {x} bp {len(f)/len(ok)*100:6.0f} {av([r[8][k][0] for r in f]):8.1f} {av([r[8][k][1] for r in n]):12.1f}         | {m:+.4f}   {t(list(d.values())):+6.1f}   {sum(v>0 for v in d.values()):3}/{len(d)}   | {av([d[p] for p in early]):+.4f} / {av([d[p] for p in late]):+.4f}     | {av(list(a.values())):+.2f} (t {t(list(a.values())):+.1f})                  | {av([r[7]["s"+k]-r[7]["piyasa"] for r in ok]):+.4f}')
k='15_3'; f=[r for r in R if r[8][k][0]]; n=[r for r in R if not r[8][k][0]]; print(f'\nana ayar 15 dk, 3 bp: dolanların piyasa emriyle sonucu ort {av([r[7]["piyasa"] for r in f]):+.3f}R, dolmayanlarınki {av([r[7]["piyasa"] for r in n]):+.3f}R (ters seçim)')
print('\nçıkışların limit emri ancak x bp öteye geçince dolarsa (80, madde 9):')
for x in (1,2,3,5):
    k=f'c{x}'; d={p:av([r[7][k]-r[7]['piyasa'] for r in v]) for p,v in P.items()}; a=[sum(r[4]*(r[7][k]-r[7]['piyasa']) for r in v)*70 for v in P.values()]; print(f'  {x} bp: işlem başı {av([r[7][k]-r[7]["piyasa"] for r in R]):+.4f}R (t {t(list(d.values())):+.1f}) · dönem başına {av(a):+.2f} puan (canlı büyüklük)')
