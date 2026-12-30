"""Pump.fun paper bot, one tick per request. PAPER ONLY: no wallet, no keys, no transaction is ever sent.

POST {"state": {...} | null}  → runs Exit → Scout → Check/Tape → Brain → Risk → Route, returns {"state", "view"}. The body may be gzipped.
     Nothing is kept here. The record is kept and the ticks are made by lib/pumpbot.js: after every check of the main bot (api/cron.js), and every
     half minute while somebody has the page open (api/pumpbot.js).
GET  ?dry=1                   → one tick on a fresh state (nothing kept).
GET  ?probe=1                 → which data sources answer from this server (pump.fun, GeckoTerminal, Solana RPC, Jupiter).
     ?probe=lists             → what Jupiter's token lists hold (could they take the place of GeckoTerminal's, which answers few calls a minute?).
     ?probe=gt                → how many trade lists GeckoTerminal gives in a row, and what it says when it refuses.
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


JUP_LISTS = ('recent', 'toptraded/5m?limit=100', 'toptrending/5m?limit=100')


def probe_lists():
    from pumpbot.net import get_json
    from pumpbot.sources import JUP, _num, _ts
    out, sol = {}, LiveSource(time.time() + 10).sol_usd() or 60
    for name in JUP_LISTS:
        t0 = time.time()
        try:
            rows = get_json(f'{JUP}/tokens/v2/{name}')
            pump = [(r, (time.time() - _ts((r.get('firstPool') or {}).get('createdAt') or 0)) / 60, (_num(r.get('mcap'), 0)) / sol)
                    for r in rows if r.get('launchpad') == 'pump.fun' or str(r.get('id')).endswith('pump')]
            fit = [x for x in pump if C.SCOUT_MIN_AGE_S <= x[1] * 60 <= C.SCOUT_MAX_AGE_S and C.SCOUT_MIN_MCAP_SOL <= x[2] <= C.SCOUT_MAX_MCAP_SOL]
            out[name] = {'n': len(rows), 'pump': len(pump), 'minutes': sorted(round(x[1], 1) for x in pump), 'fit': len(fit),
                         'busy': sum(1 for x in fit if ((x[0].get('stats5m') or {}).get('numBuys') or 0) >= C.TAPE_MIN_BUYS), 'example': (fit or pump or [(rows[:1],)])[0][0]}
        except Exception as e:  # noqa: BLE001
            out[name] = f'{type(e).__name__}: {e}'[:200]
        if isinstance(out[name], dict):
            out[name]['ms'] = round((time.time() - t0) * 1000)
    return out


def probe_gt():
    import urllib.error
    import urllib.request
    from pumpbot.sources import GT

    def ask(url):
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (paper-bot)', 'Accept': 'application/json'})
        try:
            with urllib.request.urlopen(req, timeout=6) as r:
                return r.status, r.headers, r.read()
        except urllib.error.HTTPError as e:
            return e.code, e.headers, e.read()
        except Exception as e:  # noqa: BLE001
            return type(e).__name__, {}, b''
    t0, out = time.time(), []

    def step(url):
        code, heads, body = ask(url)
        out.append([round(time.time() - t0, 1), code, {k: v for k, v in heads.items() if any(x in k.lower() for x in ('limit', 'retry', 'cache', 'age'))}, len(body), url[len(GT):][:80]])
        return code, body
    code, body = step(f'{GT}/networks/solana/dexes/pump-fun/pools?page=1&sort=h24_tx_count_desc&include=base_token,dex')
    pools = [p['attributes']['address'] for p in json.loads(body)['data']] if code == 200 else []
    refused = 0
    for p in pools[:14]:
        refused += step(f'{GT}/networks/solana/pools/{p}/trades')[0] != 200
        if refused >= 2:
            break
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
        if q.get('probe'):
            return self._send(200, {'lists': probe_lists, 'gt': probe_gt}.get(q['probe'][0], probe)())
        if q.get('dry'):   # one tick on a fresh paper state, nothing kept: shows what the bot sees right now
            t0 = time.time()
            src = LiveSource(t0 + C.TICK_BUDGET_S)
            st, view = tick(None, src, t0)
            view['ms'] = round((time.time() - t0) * 1000)
            return self._send(200, {'view': view, 'log': st['log'], 'positions': st['positions']})
        if q.get('urls'):
            mint = (q.get('mint') or ['DpA5ZzxKJ6dy7x6gmed4mvk5bVZsY5H2ozZ2ebmMpump'])[0]
            if not mint.isalnum() or len(mint) > 50:
                return self._send(400, {'error': 'mint'})
            return self._send(200, probe_urls(mint, ''))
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
