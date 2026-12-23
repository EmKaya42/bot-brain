import torch
def mk(K,d,L,h,ff): return K.KronosTokenizer(6,256,4,512,4,4,0,0,0,10,10,.05,1.,1.1,.05,4).eval(),K.Kronos(10,10,L,d,h,ff,0,0,0,0,True).eval()
def data(B,m,H): st=lambda n:torch.stack([torch.zeros(B,n),torch.zeros(B,n),torch.randint(0,7,(B,n)).float(),torch.randint(1,29,(B,n)).float(),torch.randint(1,13,(B,n)).float()],-1); return torch.randn(B,m,6).cumsum(1)*.2,st(m),st(H)
