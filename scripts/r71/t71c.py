# Research 71c: after a losing 60 days of the price-strength half, move part of its share to the buyer-flow half (total size unchanged)
from t71 import *
def shift(rE,L,mv): s=rs(rE,L); s[:first(rE)+L-1]=np.nan; return np.where(s<=0,.5-mv,.5)      # share of E
def tt(x): return x.mean()/x.std()*len(x)**.5 if x.std() else 0
if __name__=='__main__':
    u=p.top(60); E=ls3(p,score(p),u); H=ls3(p,fb.flow(10),u); rE,rH=(sim(p,fb.cut(W))[0] for W in (E,H)); C=(E+H)/2; rC=sim(p,fb.cut(C))[0]
    for nme,a,b in (('2020–22','2020-01-01','2023-01-01'),('2023–26','2023-01-01','2027-01-01')):
        for h in (20,):
            d=np.arange(first(rE)+59,fb.LAST-h,h); d=d[(p.day[d]>=np.datetime64(a))&(p.day[d]<np.datetime64(b))]; x=rs(rE,60)[d]; y_=np.array([rE[i+1:i+1+h].sum() for i in d]); z=np.array([rH[i+1:i+1+h].sum() for i in d]); c=np.corrcoef(x,y_)[0,1]
            print(f'{nme}: E kendi 60 günüyle kor {c:+.2f} t {c*((len(d)-2)/(1-c*c))**.5:+.1f} · E eksiyken sonraki {h} gün E {y_[x<=0].mean()*100:+.1f}% H {z[x<=0].mean()*100:+.1f}% (n {(x<=0).sum()}) · E artıyken E {y_[x>0].mean()*100:+.1f}% H {z[x>0].mean()*100:+.1f}% (n {(x>0).sum()})')
    w=shift(rE,60,.25)[:,None]; V={'C2 (canlı)':C,'c L60 0.25':w*E+(1-w)*H}
    for k,W in V.items(): r,to=sim(p,fb.cut(W)); line(p,k,r,to); print(f'      {fb.desc(r)}')
    q=(p.day>=np.datetime64('2023-01-01'))&(np.arange(p.D)<=fb.LAST); q0=(p.day<np.datetime64('2023-01-01'))&(np.arange(p.D)>200); print(f'   fark t: sınav {tt((r-rC)[q]):+.2f} tasarım {tt((r-rC)[q0]):+.2f}')
    ex=lambda r,a='2023-01-01',b='2027-01-01':stats(p,r,a,b)[0]; s0,d0=ex(rC),ex(rC,'2020-01-01','2023-01-01'); nb={}
    for L in LS:
        for mv in (.15,.25,.5): w=shift(rE,L,mv)[:,None]; nb[(L,mv)]=w*E+(1-w)*H
    z={k:sim(p,fb.cut(W))[0] for k,W in nb.items()}; print('  komşu:',' | '.join(f'L{k[0]} {k[1]}: {ex(r):.2f} ({ex(r,"2020-01-01","2023-01-01"):.2f})' for k,r in z.items())); print(f'  sınav ≥ taban {s0:.2f}: {sum(ex(r)>=s0 for r in z.values())}/{len(z)} · tasarım ≥ taban {d0:.2f}: {sum(ex(r,"2020-01-01","2023-01-01")>=d0 for r in z.values())}')
    A0=int((np.datetime64('2024-02-25')-o.day[0]).astype(int)); uo=o.top(60); Eo=ls3(o,score(o),uo); Ho=ls3(o,l.flow(10),uo); reo=sim(o,l.cut(Eo))[0]; w=shift(reo,60,.25)[:,None]; Vo={'C2 (canlı)':(Eo+Ho)/2,'c L60 0.25':w*Eo+(1-w)*Ho}
    for k,W in Vo.items(): r,_=sim(o,l.cut(W)); q=r[A0:l.OL+1]; print(f'  OKX {k:12} S {q.mean()/q.std()*365**.5:.2f} maxDD {l.ddn(q):.1f}')
    mix({k:(V[k],Vo[k]) for k in V},A0); print(round(time.time()-T0),'sn')
