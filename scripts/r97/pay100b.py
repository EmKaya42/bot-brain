# how sure is the difference of research 100? blocks of days, a block bootstrap, the same sums made a second way straight from the equity files, and the basket's worst windows at both sizes
# usage: SCRATCH=<scratchpad> python3 -W ignore pay100b.py
import json,os,sys; exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'pay100.py')).read().replace("if __name__=='__main__':","if False:"))
y=new*now.std()/new.std()-now
for b in (1,5,10,20,55): v=np.array([y[i:i+b].mean() for i in range(0,len(y)-b+1,b)]); print(f'{b:2} günlük bloklarla t {tt(v):+.2f} (n {len(v)})')
rng=np.random.default_rng(100); n=len(new); R=[]
for _ in range(4000):
    i=[]
    while len(i)<n: a=rng.integers(n); i+=[(a+k)%n for k in range(rng.geometric(1/20))]
    i=np.array(i[:n]); R.append((sh55(new[i])-sh55(now[i]),new[i].mean()-now[i].mean(),dd(new[i])-dd(now[i])))
R=np.array(R); print('Sharpe farkı %.2f, %%5–%%95 aralığı %.2f … %.2f, sıfırın altı %%%.1f · ortalama farkı (55 gün) %.2f … %.2f, sıfırın altı %%%.0f · düşüş farkı %.1f … %.1f, büyüyen %%%.0f'%(sh55(new)-sh55(now),*np.quantile(R[:,0],(.05,.95)),(R[:,0]<=0).mean()*100,*(np.quantile(R[:,1],(.05,.95))*5500),(R[:,1]<=0).mean()*100,*np.quantile(R[:,2],(.05,.95)),(R[:,2]>0).mean()*100))
tot={}
for line in open(J):
    q=line.split(); a=np.array(json.load(open(f"{S0}/bt/r99/eq/{q[0].split('/')[-1]}_{q[1]}_Pqs20gsu60.json")),float); g4=a[:,0]%H4==0; T,Eq=a[g4,0],a[g4,1]
    for k in range(1,len(T)):
        i=int((T[k]-p.t0)//H4-1)
        if T[k]-T[k-1]==H4 and 0<=i<p.D*6: tot.setdefault(int((T[k]-1)//86400000),{}).setdefault((q[0],q[1]),[]).append((Eq[k]/Eq[k-1]-1,B4[i]))
for k,g in ((.7,.5),(.45,.65)): r=np.array([np.mean([np.prod([1+k*x+g*b for x,b in v])-1 for v in tot[d].values()]) for d in sorted(tot)]); print(f'ikinci yol {k}+{g}: {len(r)} gün, 55 günde {r.mean()*5500:+.2f}, sapma {r.std()*100:.2f}, Sharpe {sh55(r):.2f}, düşüş {dd(r):.1f}')
b4=B4[np.isfinite(B4)]
for k in (.5,.65): s=np.cumsum([np.prod(1+k*b4[i*6:i*6+6])-1 for i in range(len(b4)//6)])*100; w=s[55:]-s[:-55]; print(f'yalnız sepet, pay {k}: en kötü 55 gün {w.min():.1f}, %1 {np.quantile(w,.01):.1f}, %5 {np.quantile(w,.05):.1f} → sağlık kontrolünün sınırı {-14*k:.1f}')
