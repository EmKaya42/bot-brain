# Research 98: the wide lists (150 coins) for the date ranges that have only 60 coins so far: the 60 coins' files are linked from the narrow set, the rest is downloaded
# usage (from bt/): python3 -I genis.py <names of narrow sets …>
import json, os, subprocess, sys
for n in sys.argv[1:]:
    d = json.load(open(f'bn/{n}.meta.json')); x = 'x' + (n[1:] if n[0] == 'h' else n); os.makedirs(f'bn/{x}', exist_ok=True)
    if os.path.exists(f'bn/{x}.meta.json'): print(x, 'zaten var', flush=True); continue
    for c in d['coins']:
        for f in ('5m', '15m', '1h', '4h', 'funding'):
            a, b = f'bn/{n}/{c["coin"]}_{f}.json', f'bn/{x}/{c["coin"]}_{f}.json'
            if os.path.exists(a) and not os.path.exists(b): os.link(a, b)
    r = subprocess.run([sys.executable, '-I', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'fetch-binance.py'), x, d['start'], d['end'], '150', str(d['warm'])], capture_output=True, text=True); open(f'bn/{x}.log', 'w').write(r.stdout + r.stderr)
    if r.returncode: print(x, 'HATA', r.stderr[-300:], flush=True); continue
    w = json.load(open(f'bn/{x}.meta.json')); a, b = [c['coin'] for c in d['coins']], [c['coin'] for c in w['coins']]
    print(x, len(b), 'coin · dar listenin', len(set(a) & set(b)), '/', len(a), 'coini içinde · ilk 60 aynı sırada' if b[:len(a)] == a else '· SIRA FARKLI', '·', w['days'], 'gün', flush=True)
