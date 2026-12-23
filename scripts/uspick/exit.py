# Same shares and rule as test.py: hold the picks 6 months, or sell a share earlier when it closes below its 50- or 200-day average, or 10% / 15% under the entry price
import sys,io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(open(sys.argv[2]).read())
h=126; out={}
for nm,k0 in (('kuralımız',K[0]),('50g yakın',K[1])):
    for ex in ('tut','50g','200g','-10%','-15%'):
        R=[];one=[]
        for i in range(250,T-h):
            rr=[]
            for j in picks(k0,i):
                e=h
                if ex!='tut':
                    c=C[i+1:i+h+1,j]; m=s50[i+1:i+h+1,j] if ex=='50g' else s200[i+1:i+h+1,j] if ex=='200g' else np.full(h,C[i,j]*(.9 if ex=='-10%' else .85)); b=np.flatnonzero(c<m)
                    if len(b): e=b[0]+1
                rr.append(X[i+e,j]/X[i,j]-1-.001)
            if rr: R.append(np.mean(rr)); one+=rr
        R=np.array(R); one=np.array(one); print(f'{nm:10} çıkış {ex:5}: 6 ayda ort {R.mean()*100:+5.1f}% · kârda {100*(R>0).mean():3.0f}% · kötü %10 {np.quantile(R,.1)*100:+5.1f}% · tek hisse ort {one.mean()*100:+5.1f}%, kârda {100*(one>0).mean():3.0f}%, kötü %10 {np.quantile(one,.1)*100:+5.1f}%')
i=T-1
for s in 'MA V DIS BRK-B ABBV PG AMZN GOOGL MSFT NVDA META PLTR'.split(): j=U.index(s); print(f'{s:6} kapanış {C[i,j]:.2f} · 50g {s50[i,j]:.0f} · 200g {s200[i,j]:.0f} · yılın en yükseği {np.nanmax(C[-250:,j]):.0f} · RS {rs[i,j]*100:+.0f} · son 5 gün {(C[i,j]/C[i-5,j]-1)*100:+.1f}%')
