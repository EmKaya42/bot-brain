"""Pump.fun paper bot, one tick per request. PAPER ONLY: no wallet, no keys, no transaction is ever sent.

POST {"state": {...} | null}  → runs Exit → Scout → Check/Tape → Brain → Risk → Route, returns {"state", "view"}.
     The panel (/pump.html) keeps the state in the browser and calls this every few seconds while it is open.
GET  ?probe=1                 → which data sources answer from this server (pump.fun, GeckoTerminal, Solana RPC, Jupiter).
"""
import json
import os
import sys
import time
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))

from pumpbot import config as C                     # noqa: E402
from pumpbot.pipeline import tick, new_state         # noqa: E402
from pumpbot.sources import LiveSource, SOL_MINT     # noqa: E402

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
    out['used'], out['errors'] = src.used, src.errors[:20]
    return out


class handler(BaseHTTPRequestHandler):
    def _send(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False, default=str).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        q = parse_qs(urlparse(self.path).query)
        if q.get('probe'):
            return self._send(200, probe())
        if q.get('keys'):
            import urllib.request
            u = 'https://frontend-api-v3.pump.fun/coins/currently-live?offset=0&limit=50&includeNsfw=false'
            req = urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0', 'Origin': 'https://pump.fun', 'Referer': 'https://pump.fun/'})
            with urllib.request.urlopen(req, timeout=8) as r:
                cs = json.loads(r.read())
            c0 = cs[0] if cs else {}
            mint, creator = c0.get('mint', ''), c0.get('creator', '')
            more = {}
            for path in [f'/coins/{mint}?sync=true', f'/coins-v2/{mint}', f'/trades/all/{mint}?limit=20&offset=0&minimumSize=0',
                         f'/trades/{mint}?limit=20&offset=0', f'/coins/user-created-coins/{creator}?offset=0&limit=10',
                         f'/users/{creator}/created-coins?offset=0&limit=10', f'/candlesticks/{mint}?offset=0&limit=10&timeframe=1&sync=true',
                         '/coins/currently-live?offset=0&limit=5&sort=created_timestamp&order=DESC&includeNsfw=false']:
                try:
                    rq = urllib.request.Request('https://frontend-api-v3.pump.fun' + path, headers={'User-Agent': 'Mozilla/5.0', 'Origin': 'https://pump.fun', 'Referer': 'https://pump.fun/'})
                    with urllib.request.urlopen(rq, timeout=6) as r:
                        more[path.split('?')[0].replace(mint, '{mint}').replace(creator, '{creator}')] = f'{r.status} {r.read(200).decode("utf-8", "replace")}'
                except Exception as e:  # noqa: BLE001
                    more[path.split('?')[0].replace(mint, '{mint}').replace(creator, '{creator}')] = str(getattr(e, 'code', type(e).__name__))
            ages = sorted(round(time.time() - (c.get('created_timestamp') or 0) / 1000) for c in cs)
            return self._send(200, {'n': len(cs), 'keys': {k: (v if not isinstance(v, str) or len(v) < 60 else v[:60]) for k, v in c0.items() if k not in ('description',)},
                                    'ages_s': ages[:10] + ['…'] + ages[-5:], 'more': more})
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
            body = json.loads(self.rfile.read(n) or b'{}')
        except ValueError:
            return self._send(400, {'error': 'geçersiz JSON'})
        t0 = time.time()
        src = LiveSource(t0 + C.TICK_BUDGET_S)
        try:
            st, view = tick(body.get('state'), src, t0)
        except Exception as e:  # noqa: BLE001  a bad tick must not lose the user's state
            return self._send(200, {'state': body.get('state'), 'view': {'errors': [f'tur hatası: {type(e).__name__}: {e}']}})
        view['ms'] = round((time.time() - t0) * 1000)
        return self._send(200, {'state': st, 'view': view})
