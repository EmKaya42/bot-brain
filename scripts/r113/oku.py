# Research 113: the open archive of crypto headlines (github.com/soheilrahsaz/cryptoNewsDataset, CC0; csvOutput/*.rar unpacked with bsdtar) -> the news sites' headlines only.
# Run: python3 -I scripts/r113/oku.py <folder with <name>/<name>.csv> <work folder>          Out: <work>/r116/site.json [{t title, d summary, s source, at seconds, c the archive's coin tags}]
import csv, sys, json, collections, datetime as D
csv.field_size_limit(10**8); I, O = sys.argv[1], sys.argv[2]; read = lambda n: csv.DictReader(open(f'{I}/{n}/{n}.csv', encoding='utf-8'))
SOCIAL = ('twitter.com', 'x.com', 'reddit.com', 'youtube.com', 'youtu.be', 't.me', 'medium.com', 'square.binance.com', 'substack.com', 'warpcast.com', 'facebook.com', 'instagram.com', 'tiktok.com')
site = lambda d: '.' in d and d[0] != '@' and not d.startswith('r/') and not any(d == x or d.endswith('.' + x) or d.startswith(x + '/') for x in SOCIAL)   # a name without a dot is an account
coin = {r['id']: r['code'] for r in read('currency')}; src = {r['id']: r['domain'] for r in read('source')}; tag = collections.defaultdict(list)
for r in read('news__currency'): tag[r['newsId']].append(coin[r['currencyId']])
rows, drop, n = [], collections.Counter(), 0
for r in read('cryptopanic_news'):
    n += 1; s = src.get(r['sourceId'], '?')
    if not site(s): drop[s] += 1; continue
    try: at = int(D.datetime.strptime(r['newsDatetime'], '%Y-%m-%d %H:%M:%S').replace(tzinfo=D.timezone.utc).timestamp())   # checked against nine known events: UTC
    except ValueError: continue
    rows.append(dict(t=r['title'], d='' if r['description'] in ('NULL', None) else r['description'], s=s, at=at, c=tag.get(r['id'], [])))
rows.sort(key=lambda x: x['at']); json.dump(rows, open(f'{O}/r116/site.json', 'w'))
k = collections.Counter(r['s'] for r in rows); print('başlık', n, '· haber sitesi', len(rows), '· site', len(k), '· atılan', sum(drop.values()), drop.most_common(6)); print('en çok', [f'{a} {b}' for a, b in k.most_common(30)])
# every ticker the reader may meet: the coins of the price panel without their multipliers and today's OKX coins (r115/adlar.json: coin -> CoinGecko name)
import re, numpy as np
nm = [str(x) for x in np.load(f'{O}/bt/long/panel_dec.npz', allow_pickle=True)['names']]; json.dump(sorted({re.sub(r'^(1000000|1000|1M)(?=[A-Z])', '', x) for x in nm} | set(json.load(open(f'{O}/r115/adlar.json')))), open(f'{O}/r116/evren.json', 'w'))
