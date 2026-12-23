# Research 70: 10-day forecasts for the day's 60 biggest coins. usage: run.py <r70 folder> <b|o> <model folder|random> <tokenizer folder> <name> <part> <parts> [first day] [last day]
import sys,os,time,numpy as np,torch; R,ex,md,td,nm,k,n=sys.argv[1:8]; k,n=int(k),int(n); sys.path.insert(0,R+'/t'); import kfast; K=kfast.load_code(R+'/code'); torch.set_num_threads(1); M,H,S=90,10,10
if md=='random': from check_ import mk; torch.manual_seed(7); tok,mod=mk(K,256,4,4,512)
else: tok=K.KronosTokenizer.from_pretrained(td,local_files_only=True).eval(); mod=K.Kronos.from_pretrained(md,local_files_only=True).eval()
z=np.load(f'{R}/day_{ex}.npz'); X,u,day=z['X'],z['u'],z['day']; a=np.datetime64(sys.argv[8] if len(sys.argv)>8 else '2024-07-01'); b=np.datetime64(sys.argv[9] if len(sys.argv)>9 else '2027-01-01')
def st(ds): p=ds.astype(object); return np.array([[0,0,q.weekday(),q.day,q.month] for q in p],np.float32)
I=[];J=[];P=[];Q=[]; t0=time.time(); ds=[d for d in np.flatnonzero((day>=a)&(day<b))][k::n]
for d in ds:
    w=X[d-M+1:d+1]; j=np.flatnonzero(u[d]&np.isfinite(w).all((0,2))); x=w[:,j].transpose(1,0,2); mu,sd=x.mean(1,keepdims=True),x.std(1,keepdims=True); xs=np.repeat(st(day[d-M+1:d+1])[None],len(j),0); ys=np.repeat(st(day[d]+np.arange(1,H+1))[None],len(j),0); torch.manual_seed(70000+int(d))
    f=kfast.forecast(K,tok,mod,torch.from_numpy(((x-mu)/(sd+1e-5)).astype(np.float32)),torch.from_numpy(xs),torch.from_numpy(ys),S=S).numpy()[...,3]*(sd[:,0,3]+1e-5)[:,None,None]+mu[:,0,3][:,None,None]; f=f/x[:,-1,3][:,None,None]-1
    I+=[z['a']+d]*len(j); J+=list(j); P.append(f.mean(1)); Q.append(f.mean(2).std(1))
np.savez(f'{R}/f_{nm}_{ex}_{k}.npz',I=np.array(I),J=np.array(J),P=np.concatenate(P),Q=np.concatenate(Q)); print(nm,ex,k,len(ds),'gün',len(I),'tahmin',round(time.time()-t0),'sn',flush=True)
