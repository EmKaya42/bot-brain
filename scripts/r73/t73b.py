# Research 73b: the opposite of t73, a faster basket: the mean of the last 1/2/3/4 daily lists instead of 5 (BASKET.tranches)
import sys,os,time; T0=time.time(); _h=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[_h,_h+'/../r58',_h+'/../r54']
from t73 import *
def legs(P_,sig,uni): return {k:lsh(P_,sig,uni,.2,.2,k) for k in (1,2,3,4,5,7,10)}
if __name__=='__main__':
    u=p.top(60); uo=o.top(60); A0=int((np.datetime64('2024-02-25')-o.day[0]).astype(int))
    B=(legs(p,score(p),u),legs(p,fb.flow(10),u)); O=(legs(o,score(o),uo),legs(o,l.flow(10),uo)); D_={}
    for k in (5,1,2,3,4,7,10): D_[f'ikisi {k} gün']=(k,k)
    for k in (1,3): D_[f'fiyat {k}, alıcı 5']=(k,5); D_[f'fiyat 5, alıcı {k}']=(5,k)
    V={n:band(p,fb.cut((B[0][a]+B[1][b])/2),.002) for n,(a,b) in D_.items()}; Vo={n:band(o,l.cut((O[0][a]+O[1][b])/2),.002) for n,(a,b) in D_.items()}
    H1=(p.day>=np.datetime64('2020-04-01'))&(p.day<np.datetime64('2023-01-01')); H2=(p.day>=np.datetime64('2023-01-01'))&(np.arange(p.D)<=fb.LAST); q3=(np.arange(o.D)>=A0)&(np.arange(o.D)<=l.OL)
    R={k:sim(p,W) for k,W in V.items()}; Ro={k:sim(o,W) for k,W in Vo.items()}; b0,bo=R['ikisi 5 gün'][0],Ro['ikisi 5 gün'][0]
    sh_=lambda x:x.mean()/x.std()*365**.5; tt=lambda x:x.mean()/x.std()*len(x)**.5 if x.std() else 0
    print(f"{'kural':18} Binance devir | brüt sonuç−masrafsız %/yıl | Sharpe 20–22 / 23–26 | fark %/yıl, t | düşüş(brüt .5) | OKX devir Sharpe fark t düşüş")
    for k in V:
        r,to=R[k]; ro,too=Ro[k]; d=r-b0; do=ro-bo; g=sim(p,V[k],0)[0]
        print(f'{k:18} {to:.3f} | {g[H1|H2].mean()*36500:5.1f} | {sh_(r[H1]):.2f} / {sh_(r[H2]):.2f} | {d[H1].mean()*36500:+.1f} / {d[H2].mean()*36500:+.1f}, t {tt(d[H1|H2]):+.1f} | {ddn(r):.1f} | {too:.3f} {sh_(ro[q3]):.2f} {do[q3].mean()*36500:+.1f} t {tt(do[q3]):+.1f} · {l.ddn(ro[q3]):.1f}',flush=True)
    print('\n43 dönem'); mix({k:(V[k],Vo[k]) for k in ('ikisi 5 gün','ikisi 2 gün','ikisi 3 gün','ikisi 4 gün')},A0); print(round(time.time()-T0),'sn')
