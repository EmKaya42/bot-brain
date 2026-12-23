from l import *
import flowlib as fb
def mix(D,A0):   # D: name → (weights on the Binance panel, weights on the OKX panel); OKX from day A0 of its panel on, Binance's from 2022 before
    PA=sh+A0; b0=int((np.datetime64('2022-01-01')-p.day[0]).astype(int))
    def merge(Wb,Wo):
        W=fb.cut(Wb); W[PA:]=0; Wo=cut(Wo); L=min(o.D,p.D-sh)
        for i,n in enumerate(onm):
            if MAP[n]: W[PA:sh+L,IDX[MAP[n]]]+=Wo[A0:L,i]
        return W
    z={k:r4of(p,merge(a,b)) for k,(a,b) in D.items()}; cv=[c for c in curves() if c[2][0]>=p.t0+(b0+12)*86400000]; k0=list(D)[0]
    table(p,cv,z,[(f'0.7 s + 0.5 {k}',.7,{k:.5}) for k in D]); late=[c for c in cv if c[2][0]>=p.t0+PA*86400000]; print('sadece OKX verili dönemler',len({c[0] for c in late})); table(p,late,z,[(f'0.7 s + 0.5 {k}',.7,{k:.5}) for k in D],groups=False)
