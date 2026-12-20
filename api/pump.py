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
