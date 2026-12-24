# Research 71: does the basket's own recent result say anything about the next weeks? (factor momentum)
#   a: the whole basket at k size while its last L days are not positive · b: the half that did better in the last L days gets the bigger share
import sys,os,time; T0=time.time(); _h=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[_h+'/../r58',_h+'/../r54']
from t60mix import *
import l
def rs(r,L): c=np.r_[0,np.cumsum(r)]; q=np.full(len(r),np.nan); q[L-1:]=c[L:]-c[:-L]; return q
def first(r): return int(np.flatnonzero(r)[0])
def scale(r,L,k): s=rs(r,L); s[:first(r)+L-1]=np.nan; return np.where(s<=0,k,1.)          # NaN (not enough history) → full size
def share(a,b,L,hi): s=rs(a,L)-rs(b,L); s[:max(first(a),first(b))+L-1]=np.nan; return np.where(s>0,hi,np.where(s<0,1-hi,.5))
LS=(20,30,40,60,90,120,180)
def run(P_,E,H,cutf,sh_,tag,A=0):
    C=(E+H)/2; rE,rH,rC=(sim(P_,cutf(W))[0] for W in (E,H,C)); V={'C2 (canlı)':C}
    V['a L60 k0.5']=scale(rC,60,.5)[:,None]*C; w=share(rE,rH,60,2/3)[:,None]; V['b L60 2/3']=w*E+(1-w)*H; nb={}
    for L in LS:
        for k in (0.,.5): nb[('a',L,k)]=scale(rC,L,k)[:,None]*C
        for h in (.6,2/3,.8): w=share(rE,rH,L,h)[:,None]; nb[('b',L,round(h,2))]=w*E+(1-w)*H
    return (rE,rH,rC),V,nb
if __name__=='__main__':
    u=p.top(60); E=ls3(p,score(p),u); H=ls3(p,fb.flow(10),u); (rE,rH,rC),V,nb=run(p,E,H,fb.cut,None,'BN')
    print('Mekanizma (Binance): son L günün toplamı → sonraki 20 gün, üst üste binmeyen adımlar')
    for nme,r in (('E',rE),('H',rH),('C2',rC)):
        out=[]
        for L in (20,60,120):
            d=np.arange(first(r)+L-1,fb.LAST-20,20); x=rs(r,L)[d]; y_=np.array([r[i+1:i+21].sum() for i in d]); c=np.corrcoef(x,y_)[0,1]; out.append(f'L{L}: kor {c:+.2f} t {c*((len(d)-2)/(1-c*c))**.5:+.1f} · artıdan sonra {y_[x>0].mean()*100:+.1f}% ({(x>0).sum()}) eksiden sonra {y_[x<=0].mean()*100:+.1f}% ({(x<=0).sum()})')
        print(f'  {nme:3}',' | '.join(out))
    d=np.arange(200,fb.LAST-20,20); x=(rs(rE,60)-rs(rH,60))[d]; y_=np.array([(rE-rH)[i+1:i+21].sum() for i in d]); c=np.corrcoef(x,y_)[0,1]; print(f'  E−H  L60: kor {c:+.2f} t {c*((len(d)-2)/(1-c*c))**.5:+.1f}')
    print('\nBinance (brüt 1)'); R={}
    for k,W in V.items(): r,to=sim(p,fb.cut(W)); R[k]=r; line(p,k,r,to); print(f'      {fb.desc(r)} · ort. brüt {np.abs(fb.cut(W)).sum(1)[200:fb.LAST].mean():.2f}')
    ex=lambda r,a='2023-01-01',b='2027-01-01':stats(p,r,a,b)[0]; s0,d0=ex(rC),ex(rC,'2020-01-01','2023-01-01')
    for w_ in 'ab':
        z={k:sim(p,fb.cut(W))[0] for k,W in nb.items() if k[0]==w_}; print(f'  komşular {w_}: sınav (tasarım) Sharpe, taban {s0:.2f} ({d0:.2f})'); print('   ',' | '.join(f'L{k[1]} {k[2]}: {ex(r):.2f} ({ex(r,"2020-01-01","2023-01-01"):.2f})' for k,r in z.items())); print(f'    sınav ≥ taban: {sum(ex(r)>=s0 for r in z.values())} / {len(z)} · tasarım ≥ taban: {sum(ex(r,"2020-01-01","2023-01-01")>=d0 for r in z.values())}')
    A0=int((np.datetime64('2024-02-25')-o.day[0]).astype(int)); uo=o.top(60); Eo=ls3(o,score(o),uo); Ho=ls3(o,l.flow(10),uo); _,Vo,nbo=run(o,Eo,Ho,l.cut,None,'OKX'); yo=o.day.astype('datetime64[Y]').astype(int)+1970
    print('\nOKX, 25 Şub 2024 – (brüt 0.5)')
    def ok(W): W=l.cut(W); r,to=sim(o,W); x=.5*r; w=np.array([np.prod(1+x[i:i+55])-1 for i in range(A0,l.OL-55)]); q=r[A0:l.OL+1]; return q.mean()/q.std()*365**.5,x[A0:l.OL+1].mean()*36500,l.ddn(q),x[A0:].min()*100,w.min()*100,np.mean(w>0)*100,[x[(yo==k_)&(np.arange(o.D)>=A0)].sum()*100 for k_ in (2024,2025,2026)],x[(o.day>=np.datetime64('2026-07-01'))].sum()*100
    for k,W in Vo.items(): a=ok(W); print(f'  {k:12} S {a[0]:.2f} yıl {a[1]:+.1f}% maxDD {a[2]:.1f} kötü gün {a[3]:.1f} kötü 55g {a[4]:.1f} kârlı 55g {a[5]:.0f}% · 2024/25/26 {a[6][0]:+.1f} {a[6][1]:+.1f} {a[6][2]:+.1f} · 2026 2. yarı {a[7]:+.1f}')
    b0=ok(Vo['C2 (canlı)'])
    for w_ in 'ab': z=[ok(W) for k,W in nbo.items() if k[0]==w_]; print(f'  komşu {w_}: Sharpe ≥ taban {sum(a[0]>=b0[0] for a in z)}/{len(z)}, düşüş ≤ taban {sum(a[2]<=b0[2]+1e-9 for a in z)}/{len(z)} · Sharpe {min(a[0] for a in z):.2f}…{max(a[0] for a in z):.2f}')
    print('\n43 dönem'); mix({k:(V[k],Vo[k]) for k in V},A0); print(round(time.time()-T0),'sn')
