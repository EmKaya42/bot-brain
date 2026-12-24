# Research 75, part B: the bot's own SHORTs that were opened within 4 hours after a sharp fall with collapsing open interest: worse than the others?
# usage: python3 bizim.py <folder of pak.py> <folder with the trade lists (backtest.mjs DUMP, one file per set: <set>_0.json)>
import sys,json,glob,os,numpy as np
sys.argv=[sys.argv[0],*sys.argv[1:]]; LISTS=sys.argv[2]; exec(open(os.path.dirname(os.path.abspath(__file__))+'/olay.py').read().split("if __name__=='__main__':")[0])
for lab,ev in (('fiyat ≤ −max(%4,3σ), açık poz. ≤ −%5',events()),('aynı düşüş, açık poz. ≥ −%1',events(oimax=-.01))):
    E={}; [E.setdefault(e[1],[]).append(e[2]*3600000) for e in ev]; T=[]; seen=set(); sets={os.path.basename(f)[:-4] for f in glob.glob(D+'*.npz')}
    for f in sorted(glob.glob(LISTS+'/*_0.json')):
        s=os.path.basename(f)[:-7]
        if s not in sets: continue
        for t in json.load(open(f)):
            if t['dir']!='SHORT' or (t['coin'],t['openedAt']) in seen: continue
            seen.add((t['coin'],t['openedAt'])); T.append((any(0<=t['openedAt']-h<4*3600000 for h in E.get(t['coin'],())),t['R'],t['openedAt']//86400000))
    a=np.array([x[1] for x in T if x[0]]); b=np.array([x[1] for x in T if not x[0]]); d=np.array([x[2] for x in T if x[0]]); u=np.unique(d); g=np.array([a[d==k].mean() for k in u])
    print(f'{lab}: {len(T)} SHORT, şelaleden sonraki 4 saatte açılan {len(a)} (%{len(a)/len(T)*100:.1f}), ort R {a.mean():+.3f} ↔ diğerleri {b.mean():+.3f}, fark {a.mean()-b.mean():+.3f} (t {(g.mean()-b.mean())/(g.std(ddof=1)/len(g)**.5):+.1f}, {len(u)} gün)')
