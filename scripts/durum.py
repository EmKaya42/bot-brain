# Short summary of the live state. Save the answer of https://bot-brain-ruby.vercel.app/api/state?tick=0&r=<n> (Vercel MCP web_fetch_vercel_url)
# and run: python3 -I scripts/durum.py <file> [saved answer of the main page, to compare it with public/index.html]
import json, os, sys, datetime as D

def load(p):
    raw = open(p).read(); o = json.loads(raw[raw.index('{'):raw.rindex('}') + 1])
    return o['text'] if isinstance(o.get('text'), str) else json.dumps(o)
ts = lambda t: D.datetime.fromtimestamp(t / 1000, D.timezone.utc).strftime('%d.%m %H:%M') if t else '-'
s = json.loads(load(sys.argv[1])); c = s['config']; now = s.get('serverTime') or s['lastTick']
print(f"kontrol {ts(s['lastTick'])} ({(now - s['lastTick']) / 6e4:.0f} dk önce) · kayıt {ts(s.get('persistedAt'))} · hata {s.get('lastError')} · yazma {s.get('writes')} · işlemci {s.get('use')}")
print(f"hesap {s.get('equity')} · bakiye {s['balance']:.2f} · kapanan {s['stats'].get('trades')} (kazanan {s['stats'].get('wins')}) · yarım büyüklük bitişi {ts(s.get('pauseUntil'))} · soft {s.get('soft')} · en fazla {s.get('maxNow')} pozisyon")
print('ayar', {k: c.get(k) for k in ('risk', 'maxOpen', 'noLong', 'gb', 'basket')})
for p in s.get('positions', []):
    print(f"  açık {p['coin']} {p['dir']} · {p.get('notional', 0):.0f}$ · giriş {p['entry']:.6g} stop {p.get('sl') or 0:.6g} · K/Z {p.get('upnl') or 0:+.2f} · {ts(p.get('openedAt') or p.get('opened') or p.get('t'))}")
b = s.get('basket')
if b:
    side = {1: [], -1: []}
    for k, x in b['pos'].items(): side[1 if x['q'] > 0 else -1].append((abs(x['q'] * x['m']), k))
    for sg, nm in ((1, 'LONG'), (-1, 'SHORT')):
        r = sorted(side[sg], reverse=True); print(f"  sepet {nm} {len(r)} coin {sum(v for v, _ in r):.0f}$: {' '.join(k for _, k in r)}")
    sig = s.get('equity', 0) - b['net'] - b['upnl']
    print(f"  sepet toplam {b['net'] + b['upnl']:+.2f}$ (ücret {b['fees']:.2f}, fonlama {b['fund']:+.2f}) · son ayarlanan gün {ts(b['day'])} · hesap sepetsiz {sig:.2f}")
    if b.get('half'):
        w = b['half']['w']; r = sorted(((x[1], k) for k, x in w.items() if x[1]), reverse=True)
        print(f"  yarılar: fiyat gücü {b['parts']['e']:+.2f}$, alıcı ağırlığı {b['parts']['h']:+.2f}$ (son ayara kadar, masrafsız) · alıcı listesi günü {ts(b['half']['day'])} · en çok alınan {' '.join(k for _, k in r[:6])} · en çok satılan {' '.join(k for _, k in r[::-1][:6])}")
    h = b['hist'][-8:]; print('  günler:', ' · '.join(f"{ts(y[0])} {y[1] - x[1]:+.2f}$" for x, y in zip(h, h[1:])) or 'henüz tek ayar', '· son devir', h[-1][4] if h else '-')
    w = [x for x in b['hist'] if len(x) > 7]
    if w: print(f"  limit emirleri: {len(w)} gecede {sum(x[7] for x in w):+.2f}$ · son gece {w[-1][8]} doldu, {w[-1][9]} sonradan piyasadan, {w[-1][10]} okunamadı")
    if b.get('wait'): print(f"  limit emirleri bekliyor: {len(b['wait']['o'])}")
L = sorted((l for l in s['log'] if l['type'] in ('ENTER', 'EXIT', 'BASKET', 'SYS', 'ERR', 'LESSON')), key=lambda l: -l['t'])[:14]
for l in L: print(' ', ts(l['t']), l['type'], l.get('coin') or '', l['msg'][:190])
why = {}
for l in s['log']:
    if l['type'] == 'SKIP' and l['t'] > s['lastTick'] - 36e5: k = l['msg'].split(' · ')[-1]; k = ''.join(ch for ch in k if not ch.isdigit())[:46]; why[k] = why.get(k, 0) + 1
print('  son 1 saatte atlama nedenleri:', ' · '.join(f'{v}× {k}' for k, v in sorted(why.items(), key=lambda x: -x[1])[:6]))
print('lab (sermaye/işlem/maxDD/açık):', ' · '.join(f"{x['id']} {x['equity']:.1f}/{x['trades']}/{x['maxDD']:.1f}/{len(x['open'])}" for x in s['lab']['books']))
if len(sys.argv) > 2:
    page = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'index.html')).read(); live = load(sys.argv[2]); print('canlı sayfa = repo:', live.strip() == page.strip())
