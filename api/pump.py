"""Pump.fun paper bot, one tick per request. PAPER ONLY: no wallet, no keys, no transaction is ever sent.

POST {"state": {...} | null}  → runs Exit → Scout → Check/Tape → Brain → Risk → Route, returns {"state", "view"}. The body may be gzipped.
     Nothing is kept here. The record is kept and the ticks are made by lib/pumpbot.js: after every check of the main bot (api/cron.js), and every
     half minute while somebody has the page open (api/pumpbot.js).
GET  ?dry=1                   → one tick on a fresh state (nothing kept).
GET  ?probe=1                 → which data sources answer from this server (pump.fun, GeckoTerminal, Solana RPC, Jupiter).
     ?probe=facts             → what Jupiter says of the coins the Scout sees at this moment, next to what their trade lists say.
     ?probe=prices            → the price of the same coins at the same moment from every source: which one is old?
     ?probe=trades            → research 115 and 116: Jupiter's list of the most traded coins against ours, and trade lists second by second (goes away with them)
     ?probe=raw               → what the sources really send for two coins, one traded against SOL and one against something else;
                                with &mint=<coin>&from=<unix s>&to=<unix s>: for that coin, and what each minute in between cost.
"""
import gzip
import json
import os
import sys
import time
import zlib
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))

from pumpbot import config as C                     # noqa: E402
from pumpbot.pipeline import tick, new_state         # noqa: E402
from pumpbot.sources import LiveSource, SOL_MINT, candles_from_trades     # noqa: E402

MAX_BODY = 400_000


URLS = [  # fixed list (no user-supplied URLs: this endpoint must not become an open proxy)
    'https://frontend-api-v3.pump.fun/coins/latest',
    'https://frontend-api-v3.pump.fun/coins/currently-live?offset=0&limit=10&includeNsfw=false',
    'https://frontend-api-v3.pump.fun/coins?offset=0&limit=10&sort=created_timestamp&order=DESC',
    'https://frontend-api-v3.pump.fun/coins/{mint}',
    'https://frontend-api-v3.pump.fun/trades/all/{mint}?limit=20&offset=0',
    'https://frontend-api-v3.pump.fun/trades/latest',
    'https://frontend-api-v3.pump.fun/candlesticks/{mint}?offset=0&limit=50&timeframe=1',
    'https://frontend-api-v3.pump.fun/coins/user-created-coins/{creator}?offset=0&limit=10&includeNsfw=true',
    'https://frontend-api-v2.pump.fun/coins?offset=0&limit=10&sort=created_timestamp&order=DESC',
    'https://frontend-api.pump.fun/coins?offset=0&limit=10&sort=created_timestamp&order=DESC',
    'https://swap-api.pump.fun/v2/coins/{mint}/candles?interval=1m&limit=50&currency=USD',
    'https://advanced-api-v2.pump.fun/coins/list?sortBy=creationTime&limit=10',
    'https://api.dexscreener.com/latest/dex/tokens/{mint}',
]
RPCS = ['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com', 'https://solana.drpc.org']


def probe_urls(mint, creator):
    import urllib.request
    out = {}
    for u in URLS:
        url = u.replace('{mint}', mint or '').replace('{creator}', creator or '')
        t0 = time.time()
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json',
                                                       'Origin': 'https://pump.fun', 'Referer': 'https://pump.fun/'})
            with urllib.request.urlopen(req, timeout=6) as r:
                body = r.read(600).decode('utf-8', 'replace')
                out[u] = f'{r.status} {round((time.time() - t0) * 1000)}ms {body[:300]}'
        except Exception as e:  # noqa: BLE001
            out[u] = f'{getattr(e, "code", type(e).__name__)}'
    for rpc in RPCS:
        try:
            from pumpbot.net import post_json
            r = post_json(rpc, {'jsonrpc': '2.0', 'id': 1, 'method': 'getTokenLargestAccounts', 'params': [mint]})
            out[rpc] = str(r)[:200]
        except Exception as e:  # noqa: BLE001
            out[rpc] = str(e)
    return out


def probe():
    out = {}
    src = LiveSource(time.time() + 30)

    def timed(name, fn):
        t0 = time.time()
        try:
            v = fn()
        except Exception as e:  # noqa: BLE001
            v = f'hata: {type(e).__name__}'
        out[name] = {'ms': round((time.time() - t0) * 1000), 'result': v}

    timed('sol_usd', src.sol_usd)
    timed('new_coins', lambda: (lambda cs: {'n': len(cs), 'src': cs[0]['src'] if cs else None,
                                            'first': {k: cs[0].get(k) for k in ('symbol', 'mcap_usd', 'created', 'creator', 'v_sol')} if cs else None})(src.new_coins()))
    coins = src.new_coins()
    c = next((x for x in coins if x.get('created') and time.time() - x['created'] > 120), coins[0] if coins else None)
    if c:
        timed('trades', lambda: (lambda t: {'n': len(t), 'last': t[-1] if t else None})(src.trades(c)))
        timed('candles', lambda: (lambda k: {'n': len(k), 'last': k[-1] if k else None})(src.candles(c, src.sol_usd() or 150)))
        timed('creator_coins', lambda: (lambda h: None if h is None else len(h))(src.creator_coins(c.get('creator'))))
        timed('top_holders', lambda: (lambda h: None if h is None else h[:3])(src.top_holders(c['mint'])))
        timed('quote', lambda: src.quote(SOL_MINT, c['mint'], 10_000_000))
    # GeckoTerminal's 1-minute history next to the candles made from the trade list, for a young and an older coin
    now = time.time()
    for name, lo, hi in (('minutes_new', 150, 900), ('minutes_old', 1500, 3600)):
        x = max((x for x in coins if x.get('pool') and x.get('created') and lo < now - x['created'] < hi), key=lambda x: x.get('mcap_usd') or 0, default=None)
        if x:
            def both(x=x):
                a, b = src.minutes(x, now - 3000, now), candles_from_trades(src.trades(x), src.sol_usd() or 150)
                t = {k['t']: k for k in b}
                return {'mint': x['mint'], 'age': round(now - x['created']), 'answer': a is not None, 'n': len(a or []), 'n_trades': len(b),
                        'lag': round(now - a[-1]['t']) if a else None, 'first': a[0] if a else None, 'last': a[-1] if a else None,
                        'same_minutes': [[k['t'], *(round(k[f] / t[k['t']][f], 3) for f in 'ohlc'), round(k['v']), round(t[k['t']]['v'])] for k in (a or []) if k['t'] in t][-6:],
                        'minutes': [round((k['t'] - x['created']) / 60) for k in (a or [])]}
            timed(name, both)
    out['used'], out['errors'] = src.used, src.errors[:20]
    return out


def probe_facts():
    """the coins the Scout would look at now, with what Jupiter says of them and whether that is enough; for the first three also what their trade lists say"""
    from pumpbot import check, page, scout
    now = time.time()
    src = LiveSource(now + 40)
    sol = src.sol_usd() or 60
    coins = src.new_coins()
    t0 = time.time()
    facts = src.facts([c['mint'] for c in coins if not scout.wrong_age(c, now)])
    cands, drop = scout.scan(coins, now, {}, sol, facts)
    out = {'listed': len(coins), 'passed': len(cands), 'dropped': drop, 'known': len(facts), 'ms': round((time.time() - t0) * 1000), 'coins': [], 'trades': []}
    good, refused = page.sort(cands, facts)
    why = {c['mint']: page.gate(t, k) for c, t, k in refused}
    out['fit'] = len(cands) - len(refused)
    for c in cands:
        out['coins'].append([c['symbol'], round(c['age']), c['mcap_sol'], c['scout'], c['src'], facts.get(c['mint']), why.get(c['mint'])])
    for c in good[:3]:
        trs = src.trades(c)
        w = [x for x in trs if x['t'] and x['t'] >= now - C.TAPE_WINDOW_S]
        side = lambda b: [x for x in w if x['buy'] == b]      # noqa: E731
        hold = check.holders_from_trades(trs) if check.sees_start(c, trs) else []
        out['trades'].append({'symbol': c['symbol'], 'n': len(trs), 'start': check.sees_start(c, trs), 'first': check.guess_creator({**c, 'creator': None}, trs),
                              'buys': len(side(True)), 'sells': len(side(False)), 'buy_usd': round(sum(x['sol'] for x in side(True)) * sol),
                              'sell_usd': round(sum(x['sol'] for x in side(False)) * sol), 'users': len({x['user'] for x in w}),
                              'top10': round(sum(h['amount'] for h in hold[:10]) / 1e7, 1), 'top11': round(sum(h['amount'] for h in hold[:11]) / 1e7, 1), 'holders': len(hold)})
    out['used'], out['errors'] = src.used, src.errors[:20]
    return out


def listed_pools():
    """{coin: (what it is traded against, its raw row)} out of the lists this process has just read"""
    from pumpbot import sources
    out = {}
    for r in [v for u, (_, v) in list(sources._CACHE.items()) if 'pools?' in u and isinstance(v, dict)]:
        for p in r.get('data') or []:
            base, quote = (sources._at(p, 'relationships', k, 'data', 'id') or '' for k in ('base_token', 'quote_token'))
            out[base.replace('solana_', '')] = quote.replace('solana_', ''), p
    return out


def probe_raw(mint=None, start=0, end=0):
    """the most traded fresh coin against SOL and the most traded one against something else: every source's answer as it came, long texts cut. Or one coin, whatever
    its age, with the price of every minute from start to end: what did a trade of the bot really look like?"""
    from pumpbot import curve, scout, sources
    now = time.time()
    src = LiveSource(now + 40)
    sol = src.sol_usd() or 60
    cut = lambda x: {k: cut(v) for k, v in x.items()} if isinstance(x, dict) else [cut(v) for v in x[:2]] if isinstance(x, list) else x[:90] if isinstance(x, str) else x      # noqa: E731
    get = lambda name, url: cut(src._get(name, url))      # noqa: E731

    def told(m, pool):
        return {'trades': pool and get('geckoterminal', f'{sources.GT}/networks/solana/pools/{pool}/trades'), 'page': get('jupiter', f'{src.jup}/tokens/v2/search?query={m}'),
                'price': get('jupiter', f'{src.jup}/price/v3?ids={m}'), 'quote': get('jupiter', f'{src.jup}/swap/v1/quote?inputMint={SOL_MINT}&outputMint={m}&amount=20000000&slippageBps=2500'),
                'dex': get('dexscreener', f'https://api.dexscreener.com/latest/dex/tokens/{m}')}
    out = {'sol_usd': sol}
    if mint:
        pools = src._get('geckoterminal', f'{sources.GT}/networks/solana/tokens/{mint}/pools?page=1') or {}
        first = list(dict.fromkeys(x for x in [curve.address(mint), *(p['attributes']['address'] for p in pools.get('data') or [])] if x))[:3]
        out['coin'] = {'pools': cut(pools), **told(mint, None), 'minutes': {p: src.minutes({'mint': mint, 'pool': p}, start, end) for p in first if end > start}}
    else:
        coins = [c for c in src.new_coins() if not scout.wrong_age(c, now)]
        facts, pools = src.facts([c['mint'] for c in coins]), listed_pools()
        for name, same in (('sol', True), ('other', False)):
            c = max((c for c in coins if c['mint'] in pools and (pools[c['mint']][0] == SOL_MINT) == same), key=lambda c: (facts.get(c['mint']) or {}).get('traders') or 0, default=None)
            if c:
                out[name] = {'pool': cut(pools[c['mint']][1]), **told(c['mint'], c['pool'])}
        out['live'] = cut(src._get('pump.fun', f'{sources.PUMP}/coins/currently-live?offset=0&limit=60&includeNsfw=false', sources.PUMP_HDR))
    out['used'], out['errors'] = src.used, src.errors[:20]
    return out


def probe_prices():
    """How old is the price each source tells? The most traded fresh coins, all sources asked within a second: what an order would get now (Jupiter's quotes there and
    back; the middle of the two is the price without the fees; ask: the market value at the buying price alone; no: what it says when nobody would take the coin back) next to the coin's page, the list, DexScreener and, for the first ones, the last trade of the trade
    list with its age. The numbers of the sources are parts of the middle: 1 = the price of now. pair: what the coin is traded against on its curve."""
    from pumpbot import curve, page, route, scout, sources
    now = time.time()
    src = LiveSource(now + 40)
    sol = src.sol_usd() or 60
    coins = [c for c in src.new_coins() if not scout.wrong_age(c, now)]
    facts = src.facts([c['mint'] for c in coins])
    traded = sorted((c for c in coins if page.told(facts.get(c['mint'])) and (facts[c['mint']]['traders'] or 0) > 1), key=lambda c: -facts[c['mint']]['traders'])
    pair = {m: q for m, (q, _) in listed_pools().items()}
    listed = [c for c in coins if c.get('pool')]
    out = {'sol_usd': sol, 'coins': len(coins), 'known': len(facts), 'traded': len(traded), 'not_sol': sum(pair.get(c['mint'], SOL_MINT) != SOL_MINT for c in coins),
           'pools': [len(listed), sum(c['pool'] == curve.address(c['mint']) for c in listed)], 'rows': []}      # pools the list names, and how many of them the address of the coin tells
    for i, c in enumerate(traded[:12]):
        f, t0 = facts[c['mint']], time.time()
        b = src.quote(SOL_MINT, c['mint'], 20_000_000)
        src.said = ''
        s = src.quote(c['mint'], SOL_MINT, b['out']) if b else None
        no = src.said[:160] if b and not s else None
        d = src._get('dexscreener', f'https://api.dexscreener.com/latest/dex/tokens/{c["mint"]}') or {}      # its price is asked here only: how late is it today?
        trs = src.trades(c) if i < 4 else []
        mid = 0.02 * sol / (b['out'] / 1e6) * (s['out'] / 20_000_000) ** 0.5 if s else None
        part = lambda px, mid=mid: round(px / mid, 3) if px and mid else None      # noqa: E731
        out['rows'].append({'mint': c['mint'], 'symbol': c['symbol'], 'age': round(now - c['created']), 'traders': f['traders'], 'chg': f['chg'], 'fit': bool(page.sort([c], facts)[0]), 'mcap': mid and round(mid * 1e9),
                            'page_mcap': f['px'] and round(f['px'] * 1e9), 'ask': b and round(0.02 * sol / (b['out'] / 1e6) * 1e9), 'no': no,
                            'back': s and round(s['out'] / 20_000_000, 3), 'via': [q and q['route'] for q in (b, s)], 'page': part(f['px']), 'src': c['src'], 'pair': 'SOL' if pair.get(c['mint']) == SOL_MINT else pair.get(c['mint']),
                            'list': part(route.spot_usd(c, sol)), 'dex': part(sources._num(next((p.get('priceUsd') for p in d.get('pairs') or [] if sources._at(p, 'baseToken', 'address') == c['mint']), None))),
                            'last': part(trs[-1]['sol'] / trs[-1]['tokens'] * sol) if trs and trs[-1]['tokens'] else None,
                            'last_age': round(time.time() - trs[-1]['t']) if trs else None, 'ms': round((time.time() - t0) * 1000)})
    out['used'], out['errors'] = src.used, src.errors[:20]
    return out


def probe_trades():
    """Research 115 and 116; goes away with them. Jupiter's list of the 100 most traded coins of the last five minutes against our own lists: coins = [address,
    seconds old, SOL worth, does a second billion exist, left the curve, in our lists, in the new list, fits the watch book, passes the page, page]. Then as many
    trade lists as GeckoTerminal hands out in 45 seconds, of coins whose last 300 trades reach back far enough, newest first: [unix s, block, buy, SOL, pieces,
    wallet]. pad makes the answer long enough to be kept in a file by whoever asks."""
    from pumpbot import curve, page, scout, sources, watch
    t0 = time.time()
    src = LiveSource(t0 + 50)
    sol = src.sol_usd() or 60
    ours = {c['mint']: c for c in src.new_coins()}
    raw = {t['id']: t for t in src._get('jupiter', f'{src.jup}/tokens/v2/toptraded/5m?limit=100') or [] if isinstance(t, dict) and t.get('launchpad') == 'pump.fun'}
    made = {m: sources._ts(t.get('createdAt')) for m, t in raw.items()}
    coins = {m: {'mint': m, 'created': made[m], 'socials': 0, 'pool': None, 'complete': False, 'creator': None} for m in raw if made[m]} | ours
    coins = {m: c for m, c in coins.items() if t0 - 3600 <= (c.get('created') or 0) <= t0 - 45}
    facts = src.facts(list(coins))
    supply = {t['id']: (t.get('totalSupply') or 0) > 1.5 * (t.get('circSupply') or float('inf')) for u, (_, v) in list(sources._CACHE.items()) if 'tokens/v2/search' in u for t in v or []}
    out = {'t': round(t0), 'sol_usd': sol, 'top': len(raw), 'coins': [], 'trades': {}, 'pad': 'x' * 100_000}
    want = []
    for m, c in coins.items():
        f = facts.get(m)
        c = {**scout.of_now(c, f, sol), 'age': t0 - c['created']}
        c['mcap_sol'] = (c.get('mcap_usd') or 0) / sol
        told = page.told(f)
        n = (f['buys'] or 0) + (f['sells'] or 0) if told else 0
        out['coins'].append([m, round(c['age']), round(c['mcap_sol']), supply.get(m), bool(c.get('complete')), m in ours, m in raw,
                             bool(told and not c.get('complete') and not scout.wrong_size(c['mcap_sol']) and watch.alive(f)), bool(told and page.gate(*page.judge(c, f)) is None), f])
        if told and not supply.get(m) and not c.get('complete') and c['age'] >= 300 and c['mcap_sol'] >= 28 and 15 <= n <= 125:
            want.append((n, m, c.get('pool') or curve.address(m)))

    def row(d):
        a = d['attributes']
        buy = a['kind'] == 'buy'
        other, own = ('from', 'to') if buy else ('to', 'from')
        assert a[f'{other}_token_address'] == SOL_MINT
        return [round(sources._ts(a['block_timestamp'])), a.get('block_number'), int(buy), float(a[f'{other}_token_amount']), float(a[f'{own}_token_amount']), (a.get('tx_from_address') or '')[:5]]

    def ask(what):
        while time.time() < t0 + 45:
            r = src._get('geckoterminal', f'{sources.GT}/networks/solana/pools/{what}')
            if r or not sources._DEAD.pop('geckoterminal', 0):
                return r
            time.sleep(5)                             # too many requests: a little later
    want.sort(reverse=True)
    out['want'] = len(want)
    for _, m, pool in want[:1]:                       # does the free service have candles of one second?
        r = ask(f'{pool}/ohlcv/second?aggregate=1&limit=1000&currency=usd&token=base')
        out['second'] = len(sources._at(r, 'data', 'attributes', 'ohlcv_list') or []) if r else [getattr(src, 'code', None), getattr(src, 'said', '')[:200]]
    for _, m, pool in want:
        r = ask(f'{pool}/trades')
        if r:
            out['trades'][m] = src._each('geckoterminal', row, r.get('data'))
    out['used'], out['errors'] = src.used, src.errors[:20]
    return out


def unpack(raw: bytes) -> bytes:
    """the body as it is, or unzipped when it begins like a gzip file (never more than MAX_BODY: a small file can hold a huge one)"""
    if raw[:2] != b'\x1f\x8b':
        return raw
    d = zlib.decompressobj(31)
    out = d.decompress(raw, MAX_BODY)
    if d.unconsumed_tail or not d.eof:
        raise ValueError('gzip')
    return out


class handler(BaseHTTPRequestHandler):
    def _send(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False, default=str, allow_nan=False).encode('utf-8', 'replace')     # NaN is no JSON: better an error than a broken record
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        if len(body) > 2000 and 'gzip' in (self.headers.get('Accept-Encoding') or ''):
            body = gzip.compress(body, 6)
            self.send_header('Content-Encoding', 'gzip')
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        q = parse_qs(urlparse(self.path).query)
        mint = (q.get('mint') or [''])[0]
        if mint and (not mint.isalnum() or len(mint) > 50):
            return self._send(400, {'error': 'mint'})
        if q.get('probe'):
            if q['probe'][0] == 'raw':
                start, end = (int(q[k][0]) if (q.get(k) or [''])[0].isdigit() else 0 for k in ('from', 'to'))
                return self._send(200, probe_raw(mint, start, end))
            return self._send(200, {'facts': probe_facts, 'prices': probe_prices, 'trades': probe_trades}.get(q['probe'][0], probe)())
        if q.get('dry'):   # one tick on a fresh paper state, nothing kept: shows what the bot sees right now
            t0 = time.time()
            src = LiveSource(t0 + C.TICK_BUDGET_S)
            st, view = tick(None, src, t0)
            view['ms'] = round((time.time() - t0) * 1000)
            return self._send(200, {'view': view, 'log': st['log'], 'positions': st['positions']})
        if q.get('urls'):
            return self._send(200, probe_urls(mint or 'DpA5ZzxKJ6dy7x6gmed4mvk5bVZsY5H2ozZ2ebmMpump', ''))
        return self._send(200, {'ok': True, 'paper': True, 'start_usd': C.START_USD, 'state': new_state()})

    def do_POST(self):
        n = int(self.headers.get('Content-Length') or 0)
        if n > MAX_BODY:
            return self._send(413, {'error': 'durum çok büyük'})
        try:
            raw = unpack(self.rfile.read(n)) or b'{}'
            state = json.loads(raw).get('state')
        except (ValueError, AttributeError, zlib.error):
            return self._send(400, {'error': 'geçersiz JSON'})
        t0 = time.time()
        src = LiveSource(t0 + C.TICK_BUDGET_S)
        try:
            st, view = tick(state, src, t0)
            view['ms'] = round((time.time() - t0) * 1000)
            return self._send(200, {'state': st, 'view': view})
        except Exception as e:  # noqa: BLE001  a bad tick must not cost the record: it goes back as it came (`state` may be half changed)
            return self._send(200, {'state': json.loads(raw).get('state'), 'view': {'errors': [f'tur hatası: {type(e).__name__}: {e}']}})
