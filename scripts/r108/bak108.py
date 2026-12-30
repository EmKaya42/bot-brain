# Research 108, detail (information, no decision): both sides by set, the largest falls, how the fresh years change the expectation
import os; exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'t108.py')).read().split("def one(lab,r)")[0])
D=lambda i:str(np.datetime64(int(i),'D')); s=f(.45,0)[1]; b=f(0,.65)[1]; t=f(.45,.65)[1]
st=['2018-03-01','2018-05-01','2018-07-01','2018-09-01','2018-11-01','2019-01-01','2019-03-01','2019-05-01','2019-07-01','2019-09-01','2019-11-01','2020-01-01']
i=lambda n:list(q.names).index(n); btc=q.Cd[:,i('BTC')]; dq=q.day.astype('datetime64[D]').astype(int); px=lambda d:btc[np.searchsorted(dq,dn(d))-1]
print('iki aylık parçalar: BTC % · sinyal · sepet · bot (puan)')
for a,z in zip(st,st[1:]):
    k=(dG>=dn(a))&(dG<dn(z)); print(f'  {a} {100*(px(z)/px(a)-1):+6.0f}% · {s[k].sum()*100:+5.1f} · {b[k].sum()*100:+5.1f} · {t[k].sum()*100:+5.1f}')
W=np.array([np.prod(1+t[j:j+55])-1 for j in range(len(t)-54)])*100; j=W.argmin(); print(f'55 günlük pencereler: ort {W.mean():+.1f} ortanca {np.median(W):+.1f} · artıda %{(W>0).mean()*100:.0f} · kötü %5 {np.percentile(W,5):.1f} · iyi %5 {np.percentile(W,95):+.1f} · en kötü {W[j]:.1f} ({D(dG[j])} – {D(dG[j+54])}), o arada BTC {100*(px(D(dG[j+54]+1))/px(D(dG[j]))-1):+.0f}%')
o=np.argsort(t)[:6]; print('en kötü günler:',' · '.join(f'{D(dG[x])} {t[x]*100:.1f} (sinyal {s[x]*100:.1f}, sepet {b[x]*100:.1f})' for x in o))
Bk=B4 if 'B4' in globals() else None
def post(lab,known,fresh,se=(365/671)**.5,pr=.5): m=(.75*known/pr**2+fresh/se**2)/(1/pr**2+1/se**2); print(f'  {lab}: bilinen Sharpe {known:.2f} → önsel {.75*known:.2f} ± {pr} · taze {fresh:.2f} ± {se:.2f} → {m:.2f} ± {(1/(1/pr**2+1/se**2))**.5:.2f} = bilinenin %{100*m/known:.0f}\'i')
nk=series(U,.45,.65)[1]; print('beklenti güncellemesi'); post('bütün bot',sh55(nk),sh55(t)); post('sinyaller',sh55(sig),sh55(s)); post('sepetin fiyat yarısı',1.99,sh55(b))
