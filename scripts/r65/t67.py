# Research 67: funding carry as the counterweight of the strength basket
from t66 import *
from t60mix import mix
def carry(P_,n):   # P_ = panel with Fd (sum of the day's funding rates)
    X=np.where(P_.any,P_.Fd,np.nan); k=np.isfinite(X).astype(float); c0=lambda x:np.cumsum(np.vstack([np.zeros(P_.N),x]),0); c=c0(k); s=c0(np.where(k>0,X,0)); o_=np.full_like(X,np.nan); w=c[n:]-c[:-n]; o_[n-1:]=np.where(w>=.6*n,-(s[n:]-s[:-n])/np.maximum(w,1),np.nan); return o_
if __name__=='__main__':
    u=p.top(60); E=ls3(p,score(p),u); H=ls3(p,fb.flow(10),u); F=ls3(p,carry(p,7),u); C2=(E+H)/2; C3=(E+H+F)/3; R={k:sim(p,cut(W)) for k,W in (('E',E),('H',H),('F',F),('C2',C2),('C3',C3))}
    for k,(r,to) in R.items(): line(p,k,r,to); print(f'      brüt 0.5 maxDD tasarım {ddn(r[p.day<np.datetime64("2023-01-01")]):.1f} sınav {ddn(r[(p.day>=np.datetime64("2023-01-01"))&(np.arange(p.D)<=fb.LAST)]):.1f} · kötü gün {r.min()*50:.1f} · gerçek brüt {np.abs(cut({"E":E,"H":H,"F":F,"C2":C2,"C3":C3}[k])).sum(1)[200:fb.LAST].mean():.2f}')
    k=(np.arange(p.D)<=fb.LAST)&(p.day>=np.datetime64('2020-07-01')); X=np.c_[np.ones(k.sum()),R['E'][0][k],R['H'][0][k]]; f=R['F'][0][k]
    def al(X,f): b,*_=np.linalg.lstsq(X,f,rcond=None); e=f-X@b; return b[0]*36500,b[0]/((e.var()*np.linalg.inv(X.T@X)[0,0])**.5)
    h=len(f)//2; print('F: korelasyon E %+.2f H %+.2f · E ve H dışında kalan yıllık %+.1f%% t %+.2f · yarılar t %+.2f / %+.2f'%(np.corrcoef(f,X[:,1])[0,1],np.corrcoef(f,X[:,2])[0,1],*al(X,f),al(X[:h],f[:h])[1],al(X[h:],f[h:])[1]))
    ex=lambda r:stats(p,r,'2023-01-01','2027-01-01')[0]; s2=ex(R['C2'][0]); nb=[]
    for n in (3,7,14,30):
        for q_ in (.2,.3):
            for N in (60,100): v=ex(sim(p,cut((E+H+ls3(p,carry(p,n),p.top(N),q=q_))/3))[0]); nb.append(v); print(f'   {n}g %{q_*100:.0f} N{N}: {v:.2f}',end=' |')
    print(f'\n   komşu ≥ C2 ({s2:.2f}) + 0.05: {sum(v>=s2+.05 for v in nb)} / {len(nb)}')
    import l; A0=int((np.datetime64('2024-02-25')-o.day[0]).astype(int)); uo=o.top(60); Eo=ls3(o,score(o),uo); Ho=ls3(o,l.flow(10),uo); Fo=ls3(o,carry(o,7),uo); yo=o.day.astype('datetime64[Y]').astype(int)+1970
    print('OKX: fonlaması bilinen coin (son gün, ilk 60 içinde)',int((np.isfinite(carry(o,7)[l.OL])&uo[l.OL]).sum()),'· sıfır olmayan',int(((carry(o,7)[l.OL]!=0)&uo[l.OL]).sum()))
    for n_,W in (('E',Eo),('H',Ho),('F',Fo),('C2',(Eo+Ho)/2),('C3',(Eo+Ho+Fo)/3)):
        W=l.cut(W); r,to=sim(o,W); x=.5*r; w=np.array([np.prod(1+x[i:i+55])-1 for i in range(A0,l.OL-55)]); y_=r[A0:l.OL+1]; print(f'   {n_:3} S {y_.mean()/y_.std()*365**.5:.2f} yıl {x[A0:l.OL+1].mean()*36500:+.1f}% maxDD {ddn(y_):.1f} kötü gün {x[A0:].min()*100:.1f} kötü 55g {w.min()*100:.1f} kârlı 55g {np.mean(w>0)*100:.0f}% ·',' '.join(f'{k_}: {x[(yo==k_)&(np.arange(o.D)>=A0)].sum()*100:+.1f}' for k_ in (2024,2025,2026)))
    print('43 dönem'); PA=sh+A0
    def merge(Wb,Wo):
        W=fb.cut(Wb); W[PA:]=0; Wo=l.cut(Wo); L=min(o.D,p.D-sh)
        for i,n in enumerate(onm):
            if MAP[n]: W[PA:sh+L,IDX[MAP[n]]]+=Wo[A0:L,i]
        return W
    z={'C2':r4of(p,merge(C2,(Eo+Ho)/2)),'C3':r4of(p,merge(C3,(Eo+Ho+Fo)/3))}; table(p,curves(),z,[(f'0.7 s + 0.5 {k_}',.7,{k_:.5}) for k_ in z]); print(round(time.time()-t0),'sn')
