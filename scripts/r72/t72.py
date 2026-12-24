# Research 72: peer strength: does the strength of the coins that move together with a coin say something about its next days?
import sys,os,time; T0=time.time(); _h=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[_h+'/../r58',_h+'/../r54']
from t60mix import *
import l
def peers(P_,u,srcs,Ms=(60,),Ks=(5,),last=None):   # {(source, M, K): signal}; residual = return minus the mean of that day's universe
    out={(s,M,K):np.full((P_.D,P_.N),np.nan) for s in srcs for M in Ms for K in Ks}; lr=P_.lr
    for d in range(max(Ms),(last or P_.D-1)+1):
        j=np.flatnonzero(u[d])
        if len(j)<20: continue
        for M in Ms:
            x=lr[d-M+1:d+1][:,j]; x=x-x.mean(1,keepdims=True); x=x-x.mean(0); sd=x.std(0); ok=sd>1e-6; c=(x.T@x)/M/np.outer(np.where(ok,sd,1),np.where(ok,sd,1)); c[~ok]=-9; c[:,~ok]=-9; np.fill_diagonal(c,-9)
            for s,F in srcs.items():
                f=F[d,j]; q=c.copy(); q[:,~np.isfinite(f)]=-9; o_=np.argsort(-q,1,kind='stable')
                for K in Ks: v=f[o_[:,:K]].mean(1); v[~ok]=np.nan; out[(s,M,K)][d,j]=v
    return out
def alpha(f,X):
    X=np.c_[np.ones(len(f)),X]; b,*_=np.linalg.lstsq(X,f,rcond=None); e=f-X@b; return b[0]*36500,b[0]/((e.var()*np.linalg.inv(X.T@X)[0,0])**.5)
def r20(P_): c=np.cumsum(np.vstack([np.zeros(P_.N),P_.lr]),0); q=np.full((P_.D,P_.N),np.nan); q[19:]=c[20:]-c[:-20]; return q
if __name__=='__main__':
    u=p.top(60); Ssc=score(p); H10=fb.flow(10); E=ls3(p,Ssc,u); H=ls3(p,H10,u); Sg=peers(p,u,{'güç':Ssc,'getiri20':r20(p),'akış':H10},(30,60,90),(3,5,10),fb.LAST); N=ls3(p,Sg[('güç',60,5)],u)
    R={k:sim(p,fb.cut(W)) for k,W in (('E',E),('H',H),('AKRAN',N),('C2',(E+H)/2),('C3',(E+H+N)/3))}
    for k,(r,to) in R.items(): line(p,k,r,to)
    k=(np.arange(p.D)<=fb.LAST)&(p.day>=np.datetime64('2020-07-01')); X=np.c_[R['E'][0][k],R['H'][0][k]]; f=R['AKRAN'][0][k]; h=len(f)//2
    print('AKRAN: kor E %+.2f H %+.2f · E ve H dışında yıllık %+.1f%% t %+.2f · yarılar t %+.2f / %+.2f'%(np.corrcoef(f,X[:,0])[0,1],np.corrcoef(f,X[:,1])[0,1],*alpha(f,X),alpha(f[:h],X[:h])[1],alpha(f[h:],X[h:])[1]))
    ex=lambda r,a='2023-01-01',b='2027-01-01':stats(p,r,a,b)[0]; nb={q:sim(p,fb.cut(ls3(p,F,u)))[0] for q,F in Sg.items()}
    for s in ('güç','getiri20','akış'): print(f'  komşu {s}:',' | '.join(f'{q[1]}g {q[2]}: {ex(r):+.2f} ({ex(r,"2020-01-01","2023-01-01"):+.2f}) α t {alpha(r[k],X)[1]:+.1f}' for q,r in nb.items() if q[0]==s))
    print(f'  sınav ≥ 0.6: {sum(ex(r)>=.6 for r in nb.values())}/{len(nb)}')
    uo=o.top(60); So=score(o); Ho_=l.flow(10); Eo=ls3(o,So,uo); Ho=ls3(o,Ho_,uo); Go=peers(o,uo,{'güç':So,'akış':Ho_},(60,),(5,),l.OL); No=ls3(o,Go[('güç',60,5)],uo); A0=int((np.datetime64('2024-02-25')-o.day[0]).astype(int)); yo=o.day.astype('datetime64[Y]').astype(int)+1970
    for k_,W in (('E',Eo),('H',Ho),('AKRAN',No),('AKRAN akış',ls3(o,Go[('akış',60,5)],uo)),('C2',(Eo+Ho)/2),('C3',(Eo+Ho+No)/3)):
        r,_=sim(o,l.cut(W)); q=r[A0:l.OL+1]; q0=r[100:l.OL+1]; print(f'  OKX {k_:10} 2024-02 →: S {q.mean()/q.std()*365**.5:+.2f} maxDD {l.ddn(q):4.1f} · 2023 →: S {q0.mean()/q0.std()*365**.5:+.2f} · yıllar',' '.join(f'{r[yo==y_].sum()*100:+.0f}' for y_ in (2023,2024,2025,2026)))
    mix({'C2':((E+H)/2,(Eo+Ho)/2),'C3':((E+H+N)/3,(Eo+Ho+No)/3)},A0); print(round(time.time()-T0),'sn')
