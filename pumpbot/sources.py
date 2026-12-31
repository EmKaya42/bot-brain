"""Market data, normalised. Real sources: pump.fun's public frontend API, GeckoTerminal, Solana RPC, Jupiter.

Every getter returns plain dicts (JSON-safe) or None/[] when a source fails, so a dead source never stops a tick.
`Source` is the interface; `LiveSource` reads the internet; tests use a fake with the same methods.

Normalised shapes
  coin:    {mint, name, symbol, creator, created (unix s), mcap_usd, v_sol, v_tok, real_sol (raw ints or None),
            complete, socials (0–3, None = unknown), pool (GeckoTerminal pool address or None), price_usd, src,
            px: the price of this moment, only when the source knows it (a list does not)}

What answers from a cloud server (probed Dec 2026): pump.fun's public API only serves `coins/currently-live`
(livestreams, mostly old coins), so the list, trades and K-line come from GeckoTerminal, names and socials from
DexScreener, prices and quotes from Jupiter. DexScreener's price is not used: it may be minutes late (31 Dec 2026: 6 of 21
answers more than 10% off, one at 59% of the price of the moment). Public Solana RPCs refuse cloud IPs. The pump.fun calls stay first in line
and park themselves for 15 minutes after a "not here" answer, so they cost nothing while down.
  trade:   {t (unix s), buy (bool), sol (float SOL, also when the coin is traded against something else), tokens (float whole tokens), user, sig,
            block (number, where the source tells it)}, oldest first, also inside a block as far as a candle needs it (curve.in_order)
  candle:  {t, o, h, l, c, v}  price in USD per whole token, 1-minute candles, oldest first
"""
import functools
import html
import math
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

from . import curve
from .net import get_json, post_json, HttpError

PUMP = 'https://frontend-api-v3.pump.fun'
GT = 'https://api.geckoterminal.com/api/v2'
RPCS = ['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com']   # free, no key; first that answers wins
JUPS = ('https://lite-api.jup.ag', 'https://api.jup.ag')       # the first will be switched off some day; the second takes one request every two seconds without a key
SOL_MINT = 'So11111111111111111111111111111111111111112'
NATIVE = '1' * 32                 # how pump.fun names SOL as the other side of a coin
PUMP_HDR = {'Origin': 'https://pump.fun', 'Referer': 'https://pump.fun/'}


def _num(x, d=None):
    try:
        v = float(x)
    except (TypeError, ValueError):
        return d
    return v if math.isfinite(v) else d          # "NaN" and "Infinity" are numbers for float(), not for us


def _int(x):
    v = _num(x)
    return None if v is None else int(v)


def _at(x, *keys):
    """x[a][b] as far as there is something to look into"""
    for k in keys:
        x = x.get(k) if isinstance(x, dict) else None
    return x


def _txt(x, n):
    """a name out of somebody's coin: no control characters, no half emoji, no signs that turn the text around ("K&amp;C" is how GeckoTerminal writes K&C)"""
    return ''.join(ch if ch.isprintable() else ' ' if ch.isspace() else '' for ch in html.unescape(str(x or '')))[:n].strip()


def _ts(x):
    """unix seconds from seconds, milliseconds or an ISO string"""
    if x is None:
        return None
    if isinstance(x, str) and not x.replace('.', '').isdigit():
        try:
            return datetime.fromisoformat(x.replace('Z', '+00:00')).timestamp()
        except ValueError:
            return None
    v = float(x)
    return v / 1000 if v > 1e11 else v


def norm_pump_coin(c: dict, sol_usd: float | None) -> dict:
    v_sol, v_tok = c.get('virtual_sol_reserves'), c.get('virtual_token_reserves')
    mcap = _num(c.get('usd_market_cap'))
    if c.get('quote_mint') not in (None, NATIVE, SOL_MINT):      # traded against another asset: the reserves are counted in that one, the price tells them in SOL
        px = _num(c.get('price_usd')) or (mcap or 0) / 1e9
        cs = (curve.state_from_price(px / sol_usd) if sol_usd else None) or {}
        v_sol, v_tok = cs.get('v_sol'), cs.get('v_tok')
    if mcap is None and v_sol and v_tok and sol_usd:
        mcap = curve.mcap_sol(int(v_sol), int(v_tok)) * sol_usd
    return {
        'mint': c.get('mint'), 'name': _txt(c.get('name'), 40), 'symbol': _txt(c.get('symbol'), 16),
        'creator': c.get('creator'), 'created': _ts(c.get('created_timestamp')), 'mcap_usd': mcap,
        'v_sol': int(v_sol) if v_sol else None, 'v_tok': int(v_tok) if v_tok else None,
        'real_sol': int(c['real_sol_reserves']) if c.get('real_sol_reserves') else None,
        'complete': bool(c.get('complete')),
        'socials': sum(1 for k in ('twitter', 'telegram', 'website') if c.get(k)),
        'live': int(c.get('num_participants') or 0) if c.get('is_currently_live') else None,
        'pool': None, 'src': 'pump.fun',
    }


def norm_pump_trade(t: dict) -> dict:
    return {'t': _ts(t.get('timestamp')), 'buy': bool(t.get('is_buy')),
            'sol': (_num(t.get('sol_amount'), 0)) / curve.LAMPORTS,
            'tokens': (_num(t.get('token_amount'), 0)) / curve.TOKEN_UNIT,
            'user': t.get('user'), 'sig': t.get('signature')}


class Source:
    """Interface. Override what you can serve; the rest stays empty."""
    no_route = False                      # the last quote: the exchange said that nobody takes this coin (a busy or silent exchange has said nothing)

    def sol_usd(self) -> float | None: return None
    def new_coins(self) -> list: return []
    def coin(self, mint: str) -> dict | None: return None
    def facts(self, mints: list) -> dict: return {}
    def trades(self, coin: dict) -> list: return []
    def candles(self, coin: dict, sol_usd: float) -> list: return []
    def minutes(self, coin: dict, start: float, end: float) -> list | None: return None
    def creator_coins(self, creator: str) -> list | None: return None
    def top_holders(self, mint: str) -> list | None: return None
    def quote(self, in_mint: str, out_mint: str, amount_raw: int) -> dict | None: return None


# Per-process memory. Vercel reuses a warm instance for many requests, so this spares the rate-limited free APIs
# (GeckoTerminal: its lists nearly always, single trades and minutes a handful per look) and skips endpoints that answered "gone" for a while.
_CACHE: dict = {}      # key -> (expires, value)
_DEAD: dict = {}       # endpoint kind -> retry after (unix s)
DEAD_FOR_S = 15 * 60
COOL_429_S = 15


def safe(empty=None):
    """An answer that is not what we expect counts as no answer: one odd source must not cost the look, with the exits of the open positions in it."""
    def deco(fn):
        @functools.wraps(fn)
        def f(self, *a):
            try:
                return fn(self, *a)
            except Exception as e:  # noqa: BLE001
                self.errors.append(f'{fn.__name__}: beklenmeyen cevap ({type(e).__name__})')
                return empty() if empty else None
        return f
    return deco


def _num_code(e) -> int | None:
    try:
        return int(str(e).split()[0])
    except (ValueError, IndexError):
        return None


class LiveSource(Source):
    def __init__(self, deadline: float | None = None):
        self.deadline = deadline or time.time() + 40
        self.errors: list[str] = []
        self.used: dict[str, int] = {}
        self.busy = 0                     # requests refused, or not even sent, because a host had asked us to slow down
        self.jup = JUPS[0]
        self._sol = None

    def _get(self, name, url, headers=None, kind=None, ttl=0):
        """kind: an endpoint family; a 4xx "not here" answer parks it for DEAD_FOR_S, a 429 parks the host briefly."""
        now = time.time()
        if ttl and url in _CACHE and _CACHE[url][0] > now:
            return _CACHE[url][1]
        for k in (kind, name):
            if k and _DEAD.get(k, 0) > now:
                self.busy += k == name
                return None
        if now > self.deadline:
            self.errors.append(f'{name}: süre doldu')
            return None
        try:
            r = get_json(url, headers)
        except HttpError as e:
            code = _num_code(e)
            if code == 429:
                _DEAD[name] = now + COOL_429_S
                self.busy += 1
            elif kind and code in (400, 403, 404, 410, 451, 530):
                _DEAD[kind] = now + DEAD_FOR_S
            self.errors.append(f'{name}: {e}')
            self.code, self.said = code, e.said
            return None
        self.used[name] = self.used.get(name, 0) + 1
        if ttl:
            _CACHE[url] = (now + ttl, r)
            if len(_CACHE) > 400:
                for key in sorted(_CACHE, key=lambda u: _CACHE[u][0])[:200]:
                    _CACHE.pop(key, None)
        return r

    def _each(self, name, fn, rows):
        """fn of every row; a row that is not what we expect is left out, not the whole list"""
        out = []
        for x in rows if isinstance(rows, list) else []:
            try:
                out.append(fn(x))
            except Exception as e:  # noqa: BLE001
                self.errors.append(f'{name}: beklenmeyen satır ({type(e).__name__})')
        return [x for x in out if x is not None]

    def _rpc(self, method, params):
        if _DEAD.get('solana-rpc', 0) > time.time():
            return None
        for url in RPCS:
            if time.time() > self.deadline:
                return None
            try:
                r = post_json(url, {'jsonrpc': '2.0', 'id': 1, 'method': method, 'params': params})
            except HttpError as e:
                self.errors.append(f'solana-rpc: {e}')
                continue
            if isinstance(r, dict) and 'result' in r:
                self.used['solana-rpc'] = self.used.get('solana-rpc', 0) + 1
                return r['result']
            self.errors.append(f'solana-rpc: {((r or {}).get("error") or {}).get("message", "boş yanıt")[:60]}')
        _DEAD['solana-rpc'] = time.time() + DEAD_FOR_S      # public RPCs refuse cloud servers; don't keep paying for it
        return None

    # --- prices
    @safe()
    def sol_usd(self):
        if self._sol:
            return self._sol
        for host in JUPS:                 # the first question of every look: who answers it gets the rest of Jupiter's questions
            r = self._get('jupiter', f'{host}/price/v3?ids={SOL_MINT}', ttl=20)
            px = _num(_at(r, SOL_MINT, 'usdPrice'))
            if px:
                self.jup = host
                break
        if not px:
            r = self._get('binance', 'https://data-api.binance.vision/api/v3/ticker/price?symbol=SOLUSDT', ttl=20)
            px = _num(_at(r, 'price'))
        if not px:
            r = self._get('coingecko', 'https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd', ttl=30)
            px = _num(_at(r, 'solana', 'usd'))
        self._sol = px
        return px

    # --- Scout data
    @safe(list)
    def new_coins(self):
        sol = self.sol_usd()
        r = self._get('pump.fun', f'{PUMP}/coins?offset=0&limit=50&sort=created_timestamp&order=DESC&includeNsfw=false',
                      PUMP_HDR, kind='pump-list', ttl=8)
        if isinstance(r, dict):
            r = r.get('coins') or r.get('data')
        if isinstance(r, list) and r:
            return self._each('pump.fun', lambda c: norm_pump_coin(c, sol) if c.get('mint') else None, r)
        coins = self._gt_new_pools(sol)
        live = {c['mint']: c for c in self._live_coins(sol)}
        for c in coins:                       # label GeckoTerminal coins that are streaming right now
            if c['mint'] in live:
                c['live'] = live.pop(c['mint'])['live']
        return coins + list(live.values())

    def _live_coins(self, sol):
        """Coins streaming on pump.fun right now (the one list pump.fun still serves to servers). Label only: a video
        claimed the livestream coins are the place to be; the bot records it per trade so we can measure that."""
        r = self._get('pump.fun', f'{PUMP}/coins/currently-live?offset=0&limit=60&includeNsfw=false', PUMP_HDR,
                      kind='pump-live', ttl=30)
        return self._each('pump.fun', lambda c: norm_pump_coin(c, sol) if c.get('mint') and not c.get('complete') else None, r)

    def _gt_new_pools(self, sol):
        """Newest pump.fun pools (a minute or two of launches per page) plus the busiest pump.fun pools of the day,
        so the Scout also sees coins that are 5–25 minutes old and still trading."""
        urls = [f'{GT}/networks/solana/new_pools?page={n}&include=base_token,dex' for n in (1, 2)] + \
               [f'{GT}/networks/solana/dexes/pump-fun/pools?page=1&sort=h24_tx_count_desc&include=base_token,dex']
        out, seen = [], set()
        for r in parallel(lambda u: self._get('geckoterminal', u, ttl=30), urls, workers=3):
            r = r if isinstance(r, dict) else {}
            toks = dict(self._each('geckoterminal', lambda t: (t['id'], t.get('attributes') or {}) if t.get('type') == 'token' else None, r.get('included')))

            def pool(p):
                rel = p.get('relationships', {})
                if (rel.get('dex', {}).get('data') or {}).get('id') not in ('pump-fun', 'pumpfun'):
                    return None
                a = p.get('attributes', {})
                tid = (rel.get('base_token', {}).get('data') or {}).get('id') or ''
                mint = tid.replace('solana_', '')
                if not mint or mint in seen:
                    return None
                px_sol = _num(a.get('base_token_price_native_currency'))
                cs = curve.state_from_price(px_sol) or {}
                mcap = (curve.mcap_sol(cs['v_sol'], cs['v_tok']) * sol) if cs and sol else (
                    _num(a.get('market_cap_usd')) or _num(a.get('fdv_usd')))
                c = {'mint': mint, 'name': _txt((a.get('name') or '').split(' / ')[0], 40), 'symbol': _txt(toks.get(tid, {}).get('symbol'), 16),
                     'creator': None, 'created': _ts(a.get('pool_created_at')), 'mcap_usd': mcap,
                     'v_sol': cs.get('v_sol'), 'v_tok': cs.get('v_tok'), 'real_sol': cs.get('real_sol'),
                     'complete': False, 'socials': None, 'live': None, 'pool': a.get('address'),
                     'price_usd': _num(a.get('base_token_price_usd')), 'src': 'geckoterminal'}
                seen.add(mint)
                return c
            out += self._each('geckoterminal', pool, r.get('data'))
        return out

    @safe()
    def coin(self, mint):
        r = self._get('pump.fun', f'{PUMP}/coins/{mint}', PUMP_HDR, kind='pump-coin', ttl=5)
        if isinstance(r, dict) and r.get('mint'):
            c = norm_pump_coin(r, self.sol_usd())        # first hand and of this moment
            return {**c, 'px': curve.spot_price_sol(c['v_sol'], c['v_tok']) * self.sol_usd() if c['v_sol'] and c['v_tok'] and not c['complete'] else None}
        return self._dexscreener(mint)

    def _dexscreener(self, mint):
        """who the coin is and whether it is still on the curve; no price (see above)"""
        r = self._get('dexscreener', f'https://api.dexscreener.com/latest/dex/tokens/{mint}', ttl=8)
        pairs = [p for p in (r or {}).get('pairs') or [] if (p.get('baseToken') or {}).get('address') == mint]
        if not pairs:
            return None
        p = max(pairs, key=lambda p: _num((p.get('liquidity') or {}).get('usd'), 0) or _num(p.get('marketCap'), 0) or 0)
        on_curve = p.get('dexId') in ('pumpfun', 'pump-fun')
        info = p.get('info') or {}
        return {'mint': mint, 'name': _txt((p.get('baseToken') or {}).get('name'), 40),
                'symbol': _txt((p.get('baseToken') or {}).get('symbol'), 16), 'creator': None,
                'created': _ts(p.get('pairCreatedAt')), 'mcap_usd': None, 'v_sol': None, 'v_tok': None, 'real_sol': None, 'price_usd': None,
                'complete': not on_curve, 'socials': min(3, len(info.get('socials') or []) + len(info.get('websites') or [])),
                'pool': p.get('pairAddress') if not on_curve else None, 'src': 'dexscreener'}

    @safe(dict)
    def facts(self, mints):
        """Jupiter's pages of up to 100 coins in one request: {mint: {px, dev, launches, grads, top10, dev_pct, holders, socials, buys, sells, buy_usd, sell_usd,
        traders, chg, graduated, pool, trades, wallets, people}}. px = USD per token, a few seconds old; graduated = it has left the curve (else None), pool = where it is
        traded since then; trades, wallets, people = since the launch (24 hours): trades, wallets that made them, buyers Jupiter takes for real people;
        launches = coins this wallet has made, this one included; grads = how many of them left the curve; top10 and dev_pct = % of the supply (the curve is no
        holder; pieces that do not circulate lie in one hand: in pump.fun's Mayhem mode a selling agent gets as many again for nothing);
        from buys on it is the last five minutes, chg = the change of the price in %. None = Jupiter does not say; it leaves zeros out, so trades of the last
        hours and none of the last five minutes mean that there was none.
        A coin it does not know is missing."""
        mints = list(dict.fromkeys(mints))
        rs = [self._get('jupiter', f'{self.jup}/tokens/v2/search?query={",".join(mints[i:i + 100])}', kind='jup-facts', ttl=5) for i in range(0, len(mints), 100)]

        def one(t):
            a, s = t.get('audit') or {}, t.get('stats5m') or {}
            if not s and any(t.get(k) for k in ('stats1h', 'stats6h', 'stats24h')):
                s = dict.fromkeys(('numBuys', 'numSells', 'numTraders'), 0)
            circ, every, top10 = _num(t.get('circSupply')), _num(t.get('totalSupply')), _num(a.get('topHoldersPercentage'))
            if circ and every and circ < every:
                top10 = max(top10 or 0, 100 * (1 - circ / every))
            day = t.get('stats24h')

            def since(*ks):                                         # no rule needs these: a broken one costs no page
                v = [_int(day.get(k, 0)) for k in ks] if day and isinstance(day, dict) else [None]
                return None if None in v else sum(v)
            return t['id'], {'px': _num(t.get('usdPrice')), 'dev': t.get('dev'), 'launches': _int(a.get('devMints')), 'grads': _int(a.get('devMigrations')),
                             'top10': top10, 'dev_pct': _num(a.get('devBalancePercentage')), 'holders': _int(t.get('holderCount')),
                             'socials': sum(bool(t.get(k)) for k in ('twitter', 'telegram', 'website')), 'buys': _int(s.get('numBuys')), 'sells': _int(s.get('numSells')),
                             'buy_usd': _num(s.get('buyVolume')), 'sell_usd': _num(s.get('sellVolume')), 'traders': _int(s.get('numTraders')), 'chg': _num(s.get('priceChange')),
                             'graduated': True if t.get('graduatedAt') or t.get('graduatedPool') else None, 'pool': t.get('graduatedPool') or None,
                             'trades': since('numBuys', 'numSells'), 'wallets': since('numTraders'), 'people': since('numOrganicBuyers')}
        return {k: v for r in rs for k, v in self._each('jupiter', one, r) if k in mints}

    # --- Tape data
    @safe(list)
    def trades(self, coin):
        r = self._get('pump.fun', f'{PUMP}/trades/all/{coin["mint"]}?limit=200&offset=0&minimumSize=0', PUMP_HDR,
                      kind='pump-trades', ttl=6)
        if isinstance(r, list) and r:
            return curve.in_order(self._each('pump.fun', norm_pump_trade, r))
        pool = coin.get('pool') or self._gt_pool(coin['mint'])
        if not pool:
            return []
        r = self._get('geckoterminal', f'{GT}/networks/solana/pools/{pool}/trades', ttl=15)

        def trade(d):
            a = d.get('attributes', {})
            buy = a.get('kind') == 'buy'
            other, own = ('from', 'to') if buy else ('to', 'from')
            sol, tok = _num(a.get(f'{other}_token_amount'), 0), _num(a.get(f'{own}_token_amount'), 0)
            if a.get(f'{other}_token_address') not in (None, SOL_MINT):      # traded against another asset: its amount in SOL
                rate = _num(a.get(f'price_{other}_in_currency_token'))
                sol = sol * rate if rate else (_num(a.get('volume_in_usd')) or 0) / (self.sol_usd() or math.inf)
                if not sol:
                    return None
            return {'t': _ts(a.get('block_timestamp')), 'buy': buy, 'sol': sol, 'tokens': tok, 'user': a.get('tx_from_address'), 'sig': a.get('tx_hash'), 'block': _int(a.get('block_number'))}
        return curve.in_order(self._each('geckoterminal', trade, (r or {}).get('data')))

    def _gt_pool(self, mint):
        r = self._get('geckoterminal', f'{GT}/networks/solana/tokens/{mint}/pools?page=1', ttl=600)
        own = [p for p in _at(r, 'data') or [] if _at(p, 'relationships', 'base_token', 'data', 'id') == f'solana_{mint}']      # not a pool where it is the money for another coin
        return _at(own[0], 'attributes', 'address') if own else None

    # --- K-line
    @safe(list)
    def candles(self, coin, sol_usd):
        r = self._get('pump.fun', f'{PUMP}/candlesticks/{coin["mint"]}?offset=0&limit=120&timeframe=1', PUMP_HDR,
                      kind='pump-candles', ttl=6)
        if isinstance(r, list) and r:
            ks = [{'t': _ts(k.get('timestamp')), 'o': _num(k.get('open')), 'h': _num(k.get('high')),
                   'l': _num(k.get('low')), 'c': _num(k.get('close')), 'v': _num(k.get('volume'), 0)} for k in r]
            ks = [k for k in ks if k['t'] and k['c']]
            return sorted(to_usd(ks, coin, sol_usd), key=lambda k: k['t'])
        # no candle service: build the 1-minute K-line from the trade list (same trades the Tape reads; cached)
        return candles_from_trades(self.trades(coin), sol_usd)

    @safe()
    def minutes(self, coin, start, end):
        """The finished 1-minute candles (USD per token) from start to end out of GeckoTerminal's history, oldest first. Minutes without a trade
        are missing. None = no answer (that is not the same as "nothing happened")."""
        pool = coin.get('pool') or self._gt_pool(coin['mint'])
        if not pool:
            return None
        n = min(1000, max(2, int((end - start) // 60) + 2))
        r = self._get('geckoterminal', f'{GT}/networks/solana/pools/{pool}/ohlcv/minute?aggregate=1&limit={n}&before_timestamp={int(end)}&currency=usd&token=base', ttl=20)
        rows = (((r or {}).get('data') or {}).get('attributes') or {}).get('ohlcv_list')
        if not isinstance(rows, list):
            return None
        ks = self._each('geckoterminal', lambda k: {'t': int(k[0]), 'o': _num(k[1]), 'h': _num(k[2]), 'l': _num(k[3]), 'c': _num(k[4]), 'v': _num(k[5], 0)}, rows)
        return sorted((k for k in ks if k['o'] and k['h'] and k['l'] and k['c'] and start - 60 < k['t'] <= end - 60), key=lambda k: k['t'])

    # --- Check data
    @safe()
    def creator_coins(self, creator):
        if not creator:
            return None
        r = self._get('pump.fun', f'{PUMP}/coins/user-created-coins/{creator}?offset=0&limit=50&includeNsfw=true',
                      PUMP_HDR, kind='pump-creator', ttl=300)
        if isinstance(r, dict):
            r = r.get('coins') or r.get('data')
        if not isinstance(r, list) or not r:          # who made a coin has made at least that one: an empty list is no answer
            return None
        return [{'mint': c.get('mint'), 'complete': bool(c.get('complete')), 'created': _ts(c.get('created_timestamp')),
                 'mcap_usd': _num(c.get('usd_market_cap'))} for c in r]

    @safe()
    def top_holders(self, mint):
        vals = (self._rpc('getTokenLargestAccounts', [mint]) or {}).get('value')
        if not isinstance(vals, list):
            return None
        return [{'address': v.get('address'), 'amount': _num(v.get('uiAmount'), 0)} for v in vals]

    # --- Route data
    @safe()
    def quote(self, in_mint, out_mint, amount_raw):
        self.code = None
        r = self._get('jupiter', f'{self.jup}/swap/v1/quote?inputMint={in_mint}&outputMint={out_mint}&amount={int(amount_raw)}&slippageBps=2500')
        self.no_route = self.code == 400
        out = _int(_at(r, 'outAmount'))
        if not out or out < 0:
            return None
        return {'out': out, 'impact': _num(r.get('priceImpactPct'), 0), 'route': '+'.join(
            (s.get('swapInfo') or {}).get('label', '?') for s in r.get('routePlan', []))}


def candles_from_trades(trades: list, sol_usd: float) -> list:
    """1-minute OHLCV (USD per token) from individual trades."""
    out: dict[int, dict] = {}
    for t in sorted((t for t in trades if t.get('t') and t.get('tokens') and t.get('sol')), key=lambda t: t['t']):
        px = t['sol'] / t['tokens'] * sol_usd
        m = int(t['t'] // 60 * 60)
        k = out.get(m)
        if k is None:
            out[m] = {'t': m, 'o': px, 'h': px, 'l': px, 'c': px, 'v': t['sol'] * sol_usd}
        else:
            k['h'], k['l'], k['c'], k['v'] = max(k['h'], px), min(k['l'], px), px, k['v'] + t['sol'] * sol_usd
    return [out[m] for m in sorted(out)]


def to_usd(ks: list, coin: dict, sol_usd: float) -> list:
    """pump.fun candles may be in SOL per token or USD per token: compare with the curve's spot price and convert."""
    if not ks or not sol_usd:
        return ks
    if coin.get('v_sol') and coin.get('v_tok'):
        spot_usd = curve.spot_price_sol(coin['v_sol'], coin['v_tok']) * sol_usd
    elif coin.get('mcap_usd'):
        spot_usd = coin['mcap_usd'] / 1e9          # 1B supply
    else:
        return ks
    last = ks[-1]['c']
    in_sol = abs(last / (spot_usd / sol_usd) - 1) < abs(last / spot_usd - 1)
    if not in_sol:
        return ks
    return [{**k, 'o': k['o'] * sol_usd, 'h': k['h'] * sol_usd, 'l': k['l'] * sol_usd, 'c': k['c'] * sol_usd} for k in ks]


def parallel(fn, items, workers=6):
    with ThreadPoolExecutor(max_workers=workers) as ex:
        return list(ex.map(fn, items))
