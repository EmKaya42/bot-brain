# same dice for both versions at the real temperature: every sample must follow its own path
import sys,torch,numpy as np; sys.path.insert(0,sys.argv[1]+'/t'); import kfast; K=kfast.load_code(sys.argv[1]+'/code'); torch.set_num_threads(1); torch.manual_seed(7)
from check_ import mk,data
for a in ((256,4,4,512),(512,8,8,1024)):
    tok,mod=mk(K,*a); x,xs,ys=data(8,90,10); torch.manual_seed(3); o=K.auto_regressive_inference(tok,mod,x,xs,ys,512,10,5,.6,0,.9,4)[:,-10:]; torch.manual_seed(3); f=kfast.forecast(K,tok,mod,x,xs,ys,S=4); print('en büyük fark',f'{np.abs(o-f.mean(1).numpy()).max():.2e}','· örnekler arası sapma',f'{f.std(1).mean():.2f}')
