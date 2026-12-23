import sys,io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(open(sys.argv[2]).read())
for h in (63,126):
    e=np.array([I[i+h]/I[i]-1 for i in range(250,T-h)]); print(f'S&P 500 kendisi {h} gün: ort {e.mean()*100:+.1f}% kârda {100*(e>0).mean():.0f}% kötü %10 {np.quantile(e,.1)*100:+.1f}% | ilk gün {days[250]} | S&P o günden bugüne {(I[-1]/I[250]-1)*100:+.0f}%')
    for nm,k in (('kural',K[0]),('50g yakın',K[1])):
        o=np.array([r for i in range(250,T-h) for r in (X[i+h,picks(k,i)]/X[i,picks(k,i)]-1)]); print('   tek hisse',nm,f'ort {o.mean()*100:+.1f}% orta {np.median(o)*100:+.1f}% kârda {100*(o>0).mean():.0f}% kötü %10 {np.quantile(o,.1)*100:+.1f}%')
b=[(I[i]/I[i-1]-1) for i in range(T-6,T)]; print('S&P son 6 gün',[round(x*100,1) for x in b],'yılın en yükseği %.0f, uzaklık %.1f%%'%(I[-250:].max(),(I[-1]/I[-250:].max()-1)*100))
