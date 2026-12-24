# Research 74: equal scores in the basket's price ranking. A coin at its 60-day low scores exactly 0, one at its high 1; when more coins are there than the
# list has places, the alphabet (low) or the size of the price (high, through 1e-12 in the formula) used to choose. Alternatives: other orders, chance,
# the 60-day return, and sharing: all coins with the score at the cut share the places that are left. Run like r73/t73.py (SCRATCH, folder bt/r54 …).
import sys,os,time; T0=time.time(); _h=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[_h+'/../r58',_h+'/../r54']
from t60mix import *
import l
def old(P_,sig,uni): return lst(P_,sig,uni,hi_=1e-12/np.maximum(P_.roll(P_.Cd,60,np.max)-P_.roll(P_.Cd,60,np.min),1e-300))   # until 24 Dec 2026: names at the low, the size of the price at the high
def lst(P_,sig,uni,tie=None,share=False,q=.2,H=5,cnt=None,hi_=None):   # ls3 with a second key for equal scores (lower = sold first), or shared places
    W=np.zeros((P_.D,P_.N)); S_=np.where(uni&np.isfinite(sig),np.round(sig,9),np.nan)
    for d in range(P_.D):
        j=np.flatnonzero(np.isfinite(S_[d])); n=len(j); k=int(round(n*q))
        if n<15 or k<2: continue
        v=S_[d,j]; z=1/np.maximum(P_.vol[d,j],.03)
        if hi_ is not None: v=np.where(v==1,1-hi_[d,j],v)
        o_=np.lexsort((np.arange(n) if tie is None else tie[d,j],v)); s=v[o_]
        for side,cutv,inside,free in ((-.5,s[k-1],v<s[k-1],None),(.5,s[n-k],v>s[n-k],None)):
            eq=v==cutv; free=k-inside.sum(); m=np.zeros(n)
            if cnt is not None and eq.sum()>free: cnt.append((d,side,int(eq.sum()),int(free)))
            if share: m[inside]=1; m[eq]=free/eq.sum()
            else: m[o_[:k] if side<0 else o_[-k:]]=1
            x=m*z; W[d,j]+=side*x/x.sum()
    c=np.cumsum(np.vstack([np.zeros(P_.N),W]),0); T=np.zeros_like(W); T[H-1:]=(c[H:]-c[:-H])/H
    return T
def ret(P_,n): c=np.cumsum(np.log1p(np.nan_to_num(P_.r)),0); o=np.full_like(c,np.nan); o[n:]=c[n:]-c[:-n]; return np.nan_to_num(o)
def variants(P_,sc,u,H,cutf,R=20):
    rg=np.random.default_rng(1); cnt=[]; mk=lambda E: cutf((E+H)/2); N=np.arange(P_.N)[None,:].repeat(P_.D,0)
    V={'eski (alfabe)':mk(old(P_,sc,u)),'ters alfabe':mk(lst(P_,sc,u,-N)),'paylaş':mk(lst(P_,sc,u,share=True,cnt=cnt)),'60g getiri':mk(lst(P_,sc,u,ret(P_,60)))}
    for i in range(R): V[f'rastgele {i}']=mk(lst(P_,sc,u,rg.random((P_.D,P_.N))))
    return V,cnt
if __name__=='__main__':
    u=p.top(60); A0=int((np.datetime64('2024-02-25')-o.day[0]).astype(int)); uo=o.top(60)
    V,cn=variants(p,score(p),u,ls3(p,fb.flow(10),u),fb.cut); Vo,cno=variants(o,score(o),uo,ls3(o,l.flow(10),uo),l.cut)
    for nm_,P_,c in (('Binance',p,cn),('OKX',o,cno)):
        ds={x[0] for x in c}; lo=[x for x in c if x[1]<0]; hi=[x for x in c if x[1]>0]; tot=int((P_.top(60).sum(1)>=15).sum())
        print(f'{nm_}: sınırda eşitlik {len(ds)} gün / {tot} (dipte {len(lo)}, zirvede {len(hi)}); dipte eşit coin ort {np.mean([x[2] for x in lo] or [0]):.0f}, en çok {max([x[2] for x in lo] or [0])}, yer ort {np.mean([x[3] for x in lo] or [0]):.0f}')
    H1=(p.day>=np.datetime64('2020-04-01'))&(p.day<np.datetime64('2023-01-01')); H2=(p.day>=np.datetime64('2023-01-01'))&(np.arange(p.D)<=fb.LAST); q3=(np.arange(o.D)>=A0)&(np.arange(o.D)<=l.OL)
    R={k:sim(p,W) for k,W in V.items()}; Ro={k:sim(o,W) for k,W in Vo.items()}; sh_=lambda x:x.mean()/x.std()*365**.5; tt=lambda x:x.mean()/x.std()*len(x)**.5 if x.std() else 0
    b0,bo=R['paylaş'][0],Ro['paylaş'][0]; a=H1|H2
    row=lambda k:(sh_(R[k][0][H1]),sh_(R[k][0][H2]),sh_(R[k][0][a]),R[k][0][a].mean()*36500,ddn(R[k][0]),R[k][1],sh_(Ro[k][0][q3]),Ro[k][0][q3].mean()*36500,ddn(Ro[k][0][q3]),R[k][0].min()*50,Ro[k][0][q3].min()*50)
    print(f"{'':16} Binance Sharpe 20–22 / 23–26 / hepsi, yıl %, düşüş(.5), devir | OKX Sharpe, yıl %, düşüş | kötü gün B / O | paylaş'a göre t B / O")
    f_=lambda x:f'{x[0]:.2f} / {x[1]:.2f} / {x[2]:.2f}  {x[3]:+6.1f} {x[4]:5.1f} {x[5]:.3f} | {x[6]:.2f} {x[7]:+6.1f} {x[8]:5.1f} | {x[9]:.2f} / {x[10]:.2f}'
    for k in list(V)[:4]: print(f'{k:16} {f_(row(k))} | {tt((R[k][0]-b0)[a]):+.1f} / {tt((Ro[k][0]-bo)[q3]):+.1f}')
    X=np.array([row(k) for k in V if k.startswith('rastgele')]); print(f"{'rastgele ort.':16} {f_(X.mean(0))}"); print(f"{'rastgele en az':16} {f_(X.min(0))}"); print(f"{'rastgele en çok':16} {f_(X.max(0))}"); print('rastgele düşüş ortancası',np.round(np.median(X[:,4]),1),np.round(np.median(X[:,8]),1))
    print('\n43 dönem'); ks=['eski (alfabe)','ters alfabe','paylaş','60g getiri','rastgele 0','rastgele 1']; mix({k:(V[k],Vo[k]) for k in ks},A0); print(round(time.time()-T0),'sn')
