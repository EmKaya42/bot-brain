# Research 69: walk-forward LightGBM (Qlib's published settings for Alpha158) and ridge on f158.npz. usage: train.py <horizon days> <seed> <year,year…> <threads>
import os, sys, time; os.environ.setdefault('SCRATCH','/tmp/claude-0/s/472949100093/scratchpad'); H,SEED,YS,TH=int(sys.argv[1]),int(sys.argv[2]),[int(y) for y in sys.argv[3].split(',')],int(sys.argv[4]); Z=len(sys.argv)>5; os.environ['OMP_NUM_THREADS']=str(TH)
import numpy as np, lightgbm as lgb; t0=time.time(); W=os.environ['SCRATCH']+'/r69/'
z=np.load(W+'f158.npz'); I,J,X=z['I'],z['J'],z['X']; m=np.load(W+'close.npz'); C,day,alive=m['C'],m['day'],m['alive']; D,N=C.shape
Xf=np.where(X<0,np.nan,X/10000.).astype(np.float32)
fw=np.full((D,N),np.nan); fw[:-H]=np.log(C[H:]/C[:-H]); y=fw[I,J]; r=np.full(len(y),np.nan)   # target: place of the next H days' return among the day's coins
for d in np.unique(I):
    k=np.flatnonzero((I==d)&np.isfinite(y))
    if len(k)>=15: r[k]=((np.argsort(np.argsort(y[k],kind='stable'),kind='stable')+.5)/len(k)-.5)*12**.5
    if len(k)>=15 and Z: x=np.expm1(y[k]); r[k]=np.clip((x-x.mean())/x.std(),-3,3)   # Qlib's own target: the return itself, z-score within the day
P=dict(objective='mse',colsample_bytree=.8879,subsample=.8789,subsample_freq=1,learning_rate=.2,lambda_l1=205.6999,lambda_l2=580.9768,max_depth=8,num_leaves=210,num_threads=TH,verbose=-1,seed=SEED,deterministic=True)
for Y in YS:
    a=int((np.datetime64(f'{Y}-01-01')-day[0]).astype(int)); b=int((np.datetime64(f'{Y+1}-01-01')-day[0]).astype(int)); vs=a-H-1-(120 if Y==2021 else 182)
    te=(I>=a-1)&(I<b-1); tr=np.isfinite(r)&(I<vs-H-1); va=np.isfinite(r)&(I>=vs)&(I<a-1-H)    # labels end before the first predicted day
    M=lgb.train(P,lgb.Dataset(Xf[tr],r[tr]),1000,valid_sets=[lgb.Dataset(Xf[va],r[va])],callbacks=[lgb.early_stopping(50,verbose=False)]); pr=M.predict(Xf[te])
    g=np.nan_to_num(Xf-.5); al=np.isfinite(r)&(I<a-1-H); A=g[al].astype(np.float64); w=np.linalg.solve(A.T@A/len(A)+np.eye(158)*.1/12,A.T@r[al]/len(A)); pq=g[te]@w
    ic=[np.corrcoef(np.argsort(np.argsort(pr[k])),r[te][k])[0,1] for d in np.unique(I[te]) for k in [np.flatnonzero((I[te]==d)&np.isfinite(r[te]))] if len(k)>=15]
    np.savez(W+f'p_{H}_{SEED}_{Y}{"z" if Z else ""}.npz',I=I[te],J=J[te],L=pr,R=pq,imp=M.feature_importance('gain')); print(f'{H}g tohum {SEED} · {Y}: eğitim {tr.sum()} satır, {M.best_iteration} ağaç, sıra ilişkisi {np.mean(ic):+.4f}, {time.time()-t0:.0f} sn',flush=True)
