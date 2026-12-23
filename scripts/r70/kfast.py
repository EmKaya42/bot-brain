# Research 70: Kronos forecasts on the processor. Same result as the authors' auto_regressive_inference, but the 90-day history is computed once per coin, not once per sample and step
import sys,math,torch,torch.nn.functional as F
def load_code(d): sys.path.insert(0,d); from model import kronos as K; return K
def rot(x): a,b=x.chunk(2,-1); return torch.cat((-b,a),-1)
def cs_(a,pos): f=torch.outer(pos.to(a.rotary.inv_freq.dtype),a.rotary.inv_freq); e=torch.cat((f,f),-1); return e.cos(),e.sin()
def qkv(a,h,cs=None):
    B,T,_=h.shape; q,k,v=(l(h).view(B,T,a.n_heads,a.head_dim).transpose(1,2) for l in (a.q_proj,a.k_proj,a.v_proj))
    if cs: q=q*cs[0]+rot(q)*cs[1]; k=k*cs[0]+rot(k)*cs[1]
    return q,k,v
def shared(q,Kc,Vc,Kg,Vg,S,n):   # attention of the samples' new positions: Kc = history shared by the S samples, Kg = the sample's own new positions
    BS,H,_,hd=q.shape; B=BS//S; m=Kc.shape[2]; g=Kg.shape[2]; r=hd**-.5
    a=torch.matmul(q.view(B,S,H,n,hd).transpose(1,2).reshape(B,H,S*n,hd),Kc.transpose(-1,-2)).view(B,H,S,n,m)*r
    b=torch.matmul(q,Kg.transpose(-1,-2)).view(B,S,H,n,g).transpose(1,2)*r
    if n>1: b=b.masked_fill(torch.ones(n,g,dtype=torch.bool).triu(g-n+1),-float('inf'))
    w=torch.softmax(torch.cat((a,b),-1),-1)
    o=torch.matmul(w[...,:m].reshape(B,H,S*n,m),Vc).view(B,H,S,n,hd)+torch.matmul(w[...,m:].transpose(1,2).reshape(BS,H,n,g),Vg).view(B,S,H,n,hd).transpose(1,2)
    return o.permute(0,2,3,1,4).reshape(BS,n,H*hd)
def ctx(layers,x):   # history: normal causal pass, keeps keys and values
    c=[]; pos=torch.arange(x.shape[1])
    for l in layers:
        a=l.self_attn; q,k,v=qkv(a,l.norm1(x),cs_(a,pos)); o=F.scaled_dot_product_attention(q,k,v,is_causal=True)
        x=x+a.out_proj(o.transpose(1,2).reshape(x.shape)); x=x+l.ffn(l.norm2(x)); c.append([k,v,None,None])
    return x,c
def new(layers,x,c,p0,S):   # new positions p0, p0+1, … of every sample
    n=x.shape[1]; pos=torch.arange(p0,p0+n)
    for l,e in zip(layers,c):
        a=l.self_attn; q,k,v=qkv(a,l.norm1(x),cs_(a,pos)); e[2]=k if e[2] is None else torch.cat((e[2],k),2); e[3]=v if e[3] is None else torch.cat((e[3],v),2)
        x=x+a.out_proj(shared(q,e[0],e[1],e[2],e[3],S,n)); x=x+l.ffn(l.norm2(x))
    return x
@torch.no_grad()
def forecast(K,tok,mod,x,xs,ys,S=10,T=.6,top_p=.9,clip=5.):   # x [B,m,6] normalised, xs [B,m,5], ys [B,H,5] -> [B,S,H,6]
    x=x.clamp(-clip,clip); B,m,_=x.shape; H=ys.shape[1]; t1,t2=tok.encode(x,half=True); pick=lambda z:K.sample_from_logits(z,temperature=T,top_k=0,top_p=top_p)[:,0]
    h,c=ctx(mod.transformer,mod.embedding([t1,t2])+mod.time_emb(xs)); h=mod.norm(h); xa=mod.dep_layer.cross_attn; _,ck,cv=qkv(xa,h); last=h[:,-1].repeat_interleave(S,0); gk=gv=None; ysr=ys.repeat_interleave(S,0); G1=[]; G2=[]
    for i in range(H):
        s1=pick(mod.head(last)); q=xa.q_proj(mod.embedding.emb_s1(s1)).view(B*S,1,xa.n_heads,xa.head_dim).transpose(1,2)
        if gk is None: Bq=q.view(B,S,xa.n_heads,xa.head_dim).transpose(1,2); o=F.scaled_dot_product_attention(Bq,ck,cv).transpose(1,2).reshape(B*S,1,-1)
        else: o=shared(q,ck,cv,gk,gv,S,1)
        s2=pick(mod.head.cond_forward(mod.dep_layer.norm(last+xa.out_proj(o)[:,0]))); G1.append(s1); G2.append(s2)
        if i<H-1:
            z=mod.norm(new(mod.transformer,mod.embedding([s1[:,None],s2[:,None]])+mod.time_emb(ysr[:,i:i+1]),c,m+i,S)); last=z[:,0]; _,k,v=qkv(xa,z); gk=k if gk is None else torch.cat((gk,k),2); gv=v if gv is None else torch.cat((gv,v),2)
    _,c=ctx(tok.decoder,tok.post_quant_embed(tok.indices_to_bits([t1,t2],half=True))); z=tok.head(new(tok.decoder,tok.post_quant_embed(tok.indices_to_bits([torch.stack(G1,1),torch.stack(G2,1)],half=True)),c,m,S)); return z.view(B,S,H,-1)
