"""What a trade costs: only the price of this moment counts. On 31 December 2026 the bot bought VIRUS at a third of its price, because DexScreener was minutes late,
and "won" 2.21 $ within 23 seconds. Here every service has its own idea of the price, and the whole look runs with the real reading code (LiveSource)."""
import json
from datetime import datetime, timezone

from pumpbot import config as C, curve, scout, sources, tape
from pumpbot.pipeline import tick
from pumpbot.sources import LiveSource, SOL_MINT, norm_pump_coin
from .fake import SOL, buys
from .test_sources import Web, pool, rows

FEE = 0.9875                        # what is left of an order after pump.fun's fee, written down once more
DOGE = 'DoGEV7LASBkQbibMc5k5vKnTZoMg423GpJ5QtJEGfm7R'


LOCAL, LOCAL_POOL = 'GBekfbcjhUcV88gnGYXXRkvckxKWibsVh3nr4EBdpump', '9D3g5hJFQFRYcX1WooeModmPXCraw6XpRewBUrpgfLYq'        # a coin of 31 December and where it was traded
GONE = {'graduatedPool': 'NEW', 'graduatedAt': '2026-12-31T07:26:57Z'}
T0 = 1_800_000_020.0


def iso(t):
    return datetime.fromtimestamp(t, timezone.utc).isoformat()


def row(t, buy=True, sol=0.5, px=3e-5, user='U', other=SOL_MINT, rate=1.0, mint='COIN', **more):
    """one trade as GeckoTerminal tells it: sol (SOL) of the other asset, rate = SOL per piece of it; px = USD per token"""
    paid, got = {'address': other, 'amount': sol / rate, 'price_in_currency_token': rate}, {'address': mint, 'amount': sol / (px / SOL), 'price_in_currency_token': px / SOL}
    a, b = (paid, got) if buy else (got, paid)
    return {'attributes': {'kind': 'buy' if buy else 'sell', 'block_timestamp': iso(t), 'tx_from_address': user, 'tx_hash': f'{t}{user}', 'volume_in_usd': str(sol * SOL),
                           'from_token_address': a['address'], 'from_token_amount': str(a['amount']), 'price_from_in_currency_token': str(a['price_in_currency_token']),
                           'to_token_address': b['address'], 'to_token_amount': str(b['amount']), 'price_to_in_currency_token': str(b['price_in_currency_token']), **more}}


class Fun(Web):
    """one coin of pump.fun, five minutes old and in demand, at self.px USD. says: what each service tells, as a part of that price (1 = right, None = no answer)"""
    def __init__(self, px=3e-5, mint='COIN', **says):
        super().__init__()
        self.px, self.t0, self.mint = px, T0, mint
        self.says = {'page': 1.0, 'dex': 1.0, 'list': 1.0, 'ask': 1.0, 'bid': 1.0, **says}
        self.out = {}                                                            # graduated: {'graduatedPool': …, 'graduatedAt': …}
        self.trs = [row(self.t0 - 600 + x['t'] - 1000, x['buy'], x['sol'], px, x['user'], mint=mint) for x in buys(1600, 14) + buys(1600, 3, sol=2, start=40) + buys(1600, 2, sol=0.2, start=60, buy=False)]
        self.answers.update({'new_pools': self.list, 'tokens/v2/search': self.page, 'latest/dex/tokens': self.dex, 'swap/v1/quote': self.quote,
                             'pools/PCOIN/trades': lambda u: {'data': self.trs}})

    def told(self, who):
        return None if self.says[who] is None else self.px * self.says[who]

    def list(self, url):
        px = self.told('list')
        return {'data': [pool(self.mint, 'Coin', pool_created_at=iso(self.t0 - 300), base_token_price_native_currency=str(px / SOL), base_token_price_usd=str(px))]} if px else 500

    def page(self, url):
        px = self.told('page')
        return [{'id': self.mint, 'usdPrice': px, 'dev': 'BOSS', 'holderCount': 60, 'twitter': 'x', 'audit': {'devMints': 1, 'topHoldersPercentage': 20.0},
                 'stats5m': {'numBuys': 20, 'numSells': 3, 'buyVolume': 900.0, 'sellVolume': 60.0, 'numTraders': 15, 'priceChange': 4.0}, **self.out}] if px else 503

    def dex(self, url):
        px = self.told('dex')
        return {'pairs': [{'baseToken': {'address': self.mint, 'symbol': 'COIN'}, 'dexId': 'pumpfun', 'pairAddress': 'PCOIN', 'priceNative': str(px / SOL), 'priceUsd': str(px), 'marketCap': px * 1e9}]} if px else 500

    def live(self, url):
        """pump.fun's list of the coins that are streaming: the one list that does not say where a coin is traded"""
        c = curve.state_from_price(self.px / SOL)
        return [{'mint': self.mint, 'symbol': 'COIN', 'name': 'Coin', 'creator': 'BOSS', 'created_timestamp': (self.t0 - 300) * 1000, 'virtual_sol_reserves': c['v_sol'], 'virtual_token_reserves': c['v_tok'],
                 'usd_market_cap': self.px * 1e9, 'complete': False, 'is_currently_live': True, 'num_participants': 12, 'twitter': 'x'}]

    def quote(self, url):
        q = dict(x.split('=') for x in url.split('?')[1].split('&'))
        buy, n = q['inputMint'] == SOL_MINT, int(q['amount'])
        px = self.told('ask' if buy else 'bid')
        if not px:
            return 400
        return {'outAmount': str(int(n / 1e9 * FEE / (px / SOL) * 1e6 if buy else n / 1e6 * (px / SOL) * FEE * 1e9)), 'priceImpactPct': '0.0007', 'routePlan': [{'swapInfo': {'label': 'Pump.fun'}}]}

    def look(self, st=None, after=0):
        """one look so many seconds after the first; nothing is remembered from the look before it"""
        sources._CACHE.clear(), sources._DEAD.clear()
        self.src = LiveSource()
        st, view = tick(json.loads(json.dumps(st)) if st else None, self.src, self.t0 + after)
        assert 'broke' not in view and abs(view['stats']['gap']) < 1e-3, view
        return st, view


def bought(w):
    st, view = w.look()
    assert len(st['positions']) == 1, [c['brain'] for c in view['cands']]
    return st, st['positions'][0]


def test_a_late_price_buys_nothing_cheaper():
    """the story of VIRUS: the list and DexScreener tell a third of the price, the page and the order know it"""
    with Fun(dex=0.31, list=0.31) as w:
        st, p = bought(w)
        assert 1.02 < p['entry'] / w.px < 1.05, p['entry'] / w.px                                       # fee, latency and network fee on top of the price of now
        assert abs(p['mcap'] / (w.px * 1e9) - 1) < 1e-3 and abs(p['last_px'] / w.px - 1) < 1e-3 and p['venue'] == 'Jupiter (Pump.fun)', p
        assert f'piyasa değeri ${w.px * 1e6:.1f}K' in st['log'][-1]['msg'], st['log']
        st, view = w.look(st, 23)
        assert len(st['positions']) == 1 and st['tot']['n'] == 0 and -0.12 < view['stats']['total'] < -0.05, view['stats']      # nothing has happened: the costs are gone, nothing else


def test_a_late_price_sells_nothing():
    """an open position is judged at the page's price, whatever DexScreener says"""
    for dex in (0.4, 1.8):
        with Fun() as w:
            st, p = bought(w)
            w.says['dex'] = dex
            w.asked.clear()
            for s in (30, 60, 90):
                st, view = w.look(st, s)
                assert len(st['positions']) == 1 and abs(st['positions'][0]['last_px'] / w.px - 1) < 1e-6 and not st['positions'][0]['tp1'], (dex, st['log'][-1])
            assert not [u for u in w.asked if 'dexscreener' in u or 'pump.fun/coins/COIN' in u], w.asked       # the page has told everything: nobody else is asked
            w.says['page'] = None                                                                      # Jupiter's page is silent: the last trades tell the price, not DexScreener
            st, view = w.look(st, 120)
            assert len(st['positions']) == 1 and abs(st['positions'][0]['last_px'] / w.px - 1) < 1e-6, (dex, st['positions'], st['log'][-1])


def test_a_real_move_still_counts():
    for x, why in ((0.7, 'zarar durdur −%18'), (0.93, None), (1.5, 'kâr al +%35 (yarısı)')):
        with Fun() as w:
            st, p = bought(w)
            w.px *= x
            st, _ = w.look(st, 30)
            if why is None:
                assert len(st['positions']) == 1 and st['tot']['n'] == 0
            elif x < 1:
                c = st['closed'][0]
                assert c['why'] == why and abs(c['got'] - (p['tokens'] * w.px * FEE * 0.985 - 0.01)) < 1e-3, c
            else:
                assert st['positions'][0]['tp1'] and why in st['log'][-1]['msg'] and abs(st['positions'][0]['got'] - (p['tokens'] / 2 * w.px * FEE * 0.985 - 0.01)) < 1e-3, st['log'][-1]


def test_without_a_quote_the_page_tells_the_price():
    with Fun(ask=None, dex=0.31, list=0.31) as w:
        st, p = bought(w)
        assert 1.02 < p['entry'] / w.px < 1.05 and p['venue'] == 'pump.fun eğrisi', p


def test_without_a_price_of_this_moment_nothing_is_bought():
    with Fun(ask=None, page=None) as w:                                                                # the list and DexScreener are no price to buy at
        st, view = w.look()
        b = view['cands'][0]['brain']
        assert not st['positions'] and st['cash'] == 15 and b['action'] == 'BUY' and b['thoughts'][-1] == 'Route: taze fiyat yok, alınmadı', b
        assert not st['seen'], 'nobody has decided anything about this coin: the next look tries again'
        w.says['ask'] = 1.0                                                                            # the order alone is enough
        st, view = w.look(st, 20)
        assert len(st['positions']) == 1 and 1.02 < st['positions'][0]['entry'] / w.px < 1.05, view['cands']


def test_two_prices_far_apart_buy_nothing():
    for ask, fine in ((0.81, True), (0.79, False), (1.24, True), (1.26, False), (0.31, False), (9.0, False)):
        with Fun(ask=ask, bid=ask) as w:
            st, view = w.look()
            t = view['cands'][0]['brain']['thoughts'][-1]
            assert (len(st['positions']) == 1) is fine and (fine or (t.startswith('Route: iki fiyat arasında %') and t.endswith(' fark var, alınmadı'))), (ask, t)
            assert fine or st['seen'] == {'COIN': w.t0}, 'looked at again after four minutes, like every other coin that was not bought'


def test_the_size_of_the_coin_is_judged_at_the_price_of_the_order():
    """the list says 200 SOL, there is no page; the order says what the coin is really worth"""
    for ask, why in ((1.0, None), (1.6, None), (1.7, 'piyasa değeri yüksek'), (0.175, None), (0.165, 'piyasa değeri düşük')):
        with Fun(page=None, ask=ask, bid=ask) as w:
            st, view = w.look()
            t = view['cands'][0]['brain']['thoughts'][-1]
            assert (len(st['positions']) == 1) is (why is None) and (why is None or t == f'Route: {why}, alınmadı'), (ask, t)


def test_a_coin_nobody_takes_back_is_not_bought():
    """31 December 2026: a coin of pump.fun's Mayhem mode could be bought at 1,924 $, and nobody would have taken it back. The money such a coin wins on paper is
    money nobody pays. 0.93: 0.9875 × 0.93 × 0.9875 = 0.907 of the money comes back, 0.92: 0.897"""
    for bid, why in ((None, 'geri satılamıyor'), (0.5, "hemen geri satılsa paranın %51'i gidiyor"), (0.92, "hemen geri satılsa paranın %10'u gidiyor"), (0.93, None), (1.0, None)):
        with Fun(bid=bid) as w:
            st, view = w.look()
            b = view['cands'][0]['brain']
            assert b['action'] == 'BUY' and (len(st['positions']) == 1) is (why is None) and (why is None or b['thoughts'][-1] == f'Route: {why}, alınmadı'), (bid, b)
            assert why is None or (st['cash'] == 15 and st['seen'] == {'COIN': w.t0}), 'looked at again after four minutes, like every other coin that was not bought'
            there, back = [dict(x.split('=') for x in u.split('?')[1].split('&')) for u in w.asked if 'swap/v1/quote' in u]
            assert (there['outputMint'], back['inputMint'], back['outputMint'], back['amount']) == ('COIN', 'COIN', SOL_MINT, w.quote('swap/v1/quote?' + '&'.join(f'{k}={v}' for k, v in there.items()))['outAmount']), (there, back)


def test_a_coin_with_a_second_billion_is_not_bought():
    """pump.fun's Mayhem mode: everything else speaks for the coin, and its page does not say who holds how much"""
    for supply, bought_ in (({}, True), ({'circSupply': 1e9, 'totalSupply': 1e9}, True), ({'circSupply': 1e9, 'totalSupply': 2e9}, False)):
        with Fun() as w:
            w.out = {'audit': {'devMints': 1}, **supply}
            st, view = w.look()
            assert len(st['positions']) == bought_, (supply, [c['brain'] for c in view['cands']])
            assert bought_ or [c['check']['reject'] for c in view['cands']] == ["ilk 10 cüzdan arzın %50'sini tutuyor"], view['cands']


def test_an_exchange_that_says_nothing_stops_no_order():
    """busy, broken, not there, an empty answer: only a clear "nobody takes it" is one"""
    for odd in (429, 503, 500, 404, {}, None, {'outAmount': '0'}):
        with Fun() as w:
            w.answers['swap/v1/quote'] = lambda u, w=w, odd=odd: w.quote(u) if f'inputMint={SOL_MINT}' in u else odd
            bought(w)
    with Web() as w:                                                                                   # the word belongs to the last quote alone
        s = LiveSource()
        for a, said in ((400, True), (503, False), (400, True), ({'outAmount': '5', 'routePlan': []}, False), (400, True), (429, False), (400, False)):      # the last one is not even sent: the host has asked for a rest
            w.answers['swap/v1/quote'] = a
            assert bool(s.quote('A', 'B', 7)) is isinstance(a, dict) and s.no_route is said, (a, said)
        assert len(w.asked) == 6, w.asked


def test_a_drained_coin_is_worth_its_price():
    """everybody has taken his SOL out, no order gets a price any more: the pieces are worth what the page says, not nothing"""
    with Fun() as w:
        st, p = bought(w)
        w.px = 27.96 / 1e9 * SOL                                                                       # a hair above the price of the launch: less SOL lies in the curve than our pieces cost there
        assert curve.state_from_price(w.px / SOL)['real_sol'] / 1e9 * SOL < 0.2 < p['tokens'] * w.px
        w.says['bid'] = None
        st, _ = w.look(st, 30)
        c = st['closed'][0]
        assert c['why'].startswith('zarar durdur') and abs(c['got'] / (p['tokens'] * w.px * FEE * 0.985 - 0.01) - 1) < 0.01, (c, p['tokens'] * w.px)
        assert 'pump.fun eğrisi' in st['log'][-1]['msg'], st['log'][-1]


def test_an_order_far_above_the_page_is_not_believed():
    for bid, venue, x in ((1.2, 'Jupiter', 1.2), (1.3, 'pump.fun eğrisi', 1.0), (40.0, 'pump.fun eğrisi', 1.0), (0.5, 'Jupiter', 0.5)):      # one far below is: that is what we would get
        with Fun() as w:
            st, p = bought(w)
            w.px *= 0.75
            w.says['bid'] = bid
            st, _ = w.look(st, 30)
            c = st['closed'][0]
            assert venue in st['log'][-1]['msg'] and abs(c['got'] / ((p['tokens'] * w.px * x * FEE * 0.985) - 0.01) - 1) < 0.01, (bid, c, st['log'][-1])


def test_the_page_tells_who_has_left_the_curve():
    with Fun() as w:
        w.out = GONE
        st, view = w.look()                                                                            # GeckoTerminal still lists it on the curve
        assert not st['positions'] and view['scout']['dropped'] == {'eğriden mezun olmuş': 1} and view['watch']['open'] == 0, view['scout']
        assert LiveSource().facts(['COIN'])['COIN']['graduated'] is True and LiveSource().facts(['COIN'])['COIN']['pool'] == 'NEW'
        w.out = {}
        sources._CACHE.clear()
        f = LiveSource().facts(['COIN'])['COIN']
        assert f['graduated'] is None and f['pool'] is None, f
    with Fun() as w:                                                                                   # an open position goes on in the new pool
        st, p = bought(w)
        assert p['coin']['pool'] == p['pool0'] == 'PCOIN' and p['coin']['complete'] is False
        w.out, w.says['dex'] = GONE, None
        w.answers['pools/NEW/trades'] = lambda u: {'data': w.trs}
        k = int(w.t0 // 60) * 60
        for m, x in (('PCOIN', (1, 2, 3)), ('NEW', (3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13))):
            w.answers[f'pools/{m}/ohlcv/minute'] = rows(*[[k + 60 * i, *[w.px * 1.2] * 4, 1] for i in reversed(x)])
        w.px *= 1.2
        st, view = w.look(st, 30)
        p = st['positions'][0]
        assert p['coin']['pool'] == 'NEW' and p['pool0'] == 'PCOIN' and p['coin']['complete'] is True and abs(p['last_px'] / w.px - 1) < 1e-6, p
        w.asked.clear()
        st, view = w.look(st, 840)
        p = st['positions'][0]
        assert [u.split('/pools/')[1].split('/')[0] for u in w.asked if 'ohlcv' in u] == ['PCOIN', 'NEW'] and p['looked'] == w.t0 + 840 and 'wait' not in p, (w.asked, p)


def test_where_a_coin_is_traded_that_has_left_the_curve():
    """its page knows that it has left, not where it went: DexScreener is asked; when it is silent too, nobody knows what has happened since then"""
    with Fun() as w:
        first, p = bought(w)
        k, w.px = int(w.t0 // 60) * 60, w.px * 1.2
        flat = lambda *x: rows(*[[k + 60 * i, *[w.px] * 4, 1] for i in reversed(x)])        # noqa: E731
        w.answers.update({'pools/PCOIN/ohlcv/minute': flat(1, 2, 3), 'pools/NEW/ohlcv/minute': flat(*range(3, 14)), 'pools/NEW/trades': lambda u: {'data': w.trs}})
        w.trs = w.trs * 20                                                                              # a long list has lost its start: the minutes come from the history
        w.out = {'graduatedAt': '2026-12-31T07:26:57Z'}
        w.answers['latest/dex/tokens'] = {'pairs': [{'baseToken': {'address': 'COIN', 'symbol': 'COIN'}, 'dexId': 'pumpswap', 'pairAddress': 'NEW', 'priceUsd': '1', 'liquidity': {'usd': 9000}}]}
        st, view = w.look(first, 840)
        p = st['positions'][0]
        assert p['coin']['pool'] == 'NEW' and p['coin']['complete'] and p['looked'] == w.t0 + 840 and 'wait' not in p and abs(p['last_px'] / w.px - 1) < 1e-6, p
        w.answers['latest/dex/tokens'] = 500
        st, view = w.look(first, 840)
        p = st['positions'][0]
        assert p['coin']['pool'] == 'PCOIN' and p['wait']['n'] == 1 and view['again'] and p['looked'] == w.t0, (p, st['closed'])


def test_the_minutes_before_a_coin_left_the_curve():
    """pump.fun's own list does not tell where a coin is traded, and GeckoTerminal forgets its curve once it has left: the address is computed. The half is sold at the
    target the coin passed on the curve, not where the new pool begins, six times higher"""
    with Fun(mint=LOCAL, list=None) as w:
        w.answers.update({'currently-live': w.live, f'pools/{LOCAL_POOL}/trades': lambda u: {'data': w.trs}, 'pools/NEW/trades': lambda u: {'data': w.trs}})
        st, p = bought(w)
        assert p['pool0'] == p['coin']['pool'] == LOCAL_POOL and p['live'] == 12 and not [u for u in w.asked if f'tokens/{LOCAL}/pools' in u], (p, w.asked)       # and no request was spent on it
        k, x = int(w.t0 // 60) * 60, w.px
        w.answers[f'pools/{LOCAL_POOL}/ohlcv/minute'] = rows([k + 180, 1.6 * x, 5 * x, 1.6 * x, 5 * x, 1], [k + 120, x, 1.6 * x, x, 1.6 * x, 1], [k + 60, *[x] * 4, 1])
        w.answers['pools/NEW/ohlcv/minute'] = rows(*[[k + 60 * i, *[6 * x] * 4, 1] for i in range(13, 3, -1)])
        w.trs, w.px, w.out = [row(w.t0 + 240 + 10 * i, True, 0.5, 6 * x, mint=LOCAL) for i in range(50)], 6 * x, GONE
        w.asked.clear()
        old = json.loads(json.dumps(st))
        st, view = w.look(st, 840)
        q = st['positions'][0]
        assert [u.split('/pools/')[1].split('/')[0] for u in w.asked if 'ohlcv' in u] == [LOCAL_POOL, 'NEW'], w.asked
        assert q['tp1'] and q['looked'] == w.t0 + 840 and abs(q['got'] / (p['tokens'] / 2 * p['entry'] * 1.35 * FEE * 0.985 - 0.01) - 1) < 1e-6 and [e['t'] for e in st['log'] if e['k'] == 'KISMİ'] == [k + 180], (q, st['log'])
        old['positions'][0].update(pool0=None, coin={**old['positions'][0]['coin'], 'pool': None})      # a record from before the address was computed
        again, _ = w.look(old, 840)
        assert again['positions'][0]['pool0'] == LOCAL_POOL and again['positions'][0]['got'] == q['got'], again['positions']


def test_an_empty_history_of_the_curve_is_no_answer():
    """the bot bought there among other buyers, so there are minutes: a source that tells none does not know (any more). It is not "nobody traded", which would sell the
    half where the new pool begins, six times higher. After three looks and 25 minutes the price of the moment counts, like after every silence"""
    with Fun() as w:
        st, p = bought(w)
        k, x = int(w.t0 // 60) * 60, w.px
        w.trs, w.px, w.out = [row(w.t0 + 240 + 10 * i, True, 0.5, 6 * x) for i in range(50)], 6 * x, GONE
        w.answers.update({'pools/NEW/trades': lambda u: {'data': w.trs}, 'pools/PCOIN/ohlcv/minute': rows(), 'pools/NEW/ohlcv/minute': rows(*[[k + 60 * i, *[6 * x] * 4, 1] for i in range(13, 3, -1)])})
        w.asked.clear()
        st, view = w.look(st, 840)
        q = st['positions'][0]
        assert not q['tp1'] and q['got'] == 0 and q['looked'] == w.t0 and q['wait']['n'] == 1 and view['again'], (q, st['log'])
        assert [u.split('/pools/')[1].split('/')[0] for u in w.asked if 'ohlcv' in u] == ['PCOIN'], w.asked      # the rest would not help: no request is spent on it
        for s, n in ((860, 2), (1740, 3), (2339, 4)):
            st, view = w.look(st, s)
            assert not st['positions'][0]['tp1'] and st['positions'][0]['wait']['n'] == n, (s, st['log'])
        st, view = w.look(st, 2341)
        q = st['positions'][0]
        assert q['tp1'] and 'wait' not in q and q['looked'] == w.t0 + 2341 and abs(q['got'] / (p['tokens'] / 2 * w.px * FEE * 0.985 - 0.01) - 1) < 1e-6, (q, st['log'])
    with Fun() as w:                                                                                   # the same on the curve
        st, p = bought(w)
        w.trs, w.px = [row(w.t0 + 500 + i, True, 0.05, 1.5 * w.px, f'n{i}') for i in range(300)], 1.5 * w.px
        w.answers['ohlcv/minute'] = rows()
        st, view = w.look(st, 840)
        assert not st['positions'][0]['tp1'] and st['positions'][0]['looked'] == w.t0 and st['positions'][0]['wait']['n'] == 1, (st['positions'], st['log'])


def test_a_short_list_of_the_new_pool_is_not_the_whole_story():
    """on the curve a short trade list begins with the launch. After it the list begins where the coin went, and says nothing about the minutes before"""
    with Fun() as w:
        st, p = bought(w)
        k, x = int(w.t0 // 60) * 60, w.px
        w.trs, w.out = [row(w.t0 + 600 + 10 * i, True, 0.5, x, f'n{i}') for i in range(20)], GONE
        w.answers.update({'pools/NEW/trades': lambda u: {'data': w.trs}, 'ohlcv/minute': 500})
        st, view = w.look(st, 840)
        q = st['positions'][0]
        assert q['looked'] == w.t0 and q['wait']['n'] == 1 and view['again'] and q['coin']['complete'], (q, st['log'])
        w.says['page'] = None                                                                          # DexScreener is late and still sees it on the curve: nobody goes back there
        st, view = w.look(st, 860)
        q = st['positions'][0]
        assert q['looked'] == w.t0 and q['wait']['n'] == 2 and q['coin']['complete'] is True and q['coin']['pool'] == 'NEW', (q, st['log'])
        w.says['page'] = 1.0
        del w.answers['ohlcv/minute']                                                                  # the history answers: ten minutes before that list begins the stop was hit
        w.answers.update({'pools/PCOIN/ohlcv/minute': rows([k + 180, *[x] * 4, 1], [k + 120, x, x, 0.7 * x, 0.75 * x, 1], [k + 60, *[x] * 4, 1]), 'pools/NEW/ohlcv/minute': rows(*[[k + 60 * i, *[x] * 4, 1] for i in range(13, 9, -1)])})
        st, view = w.look(st, 880)
        c = st['closed'][0]
        assert c['why'].startswith('zarar durdur') and c['closed'] == k + 180 and not st['positions'], c


def test_dexscreener_may_know_first_who_has_left_the_curve():
    with Fun() as w:
        w.answers['latest/dex/tokens'] = {'pairs': [{'baseToken': {'address': 'COIN', 'symbol': 'COIN'}, 'dexId': 'pumpswap', 'pairAddress': 'NEW', 'priceUsd': '1', 'liquidity': {'usd': 9000}}]}
        w.answers['pools/NEW/trades'] = lambda u: {'data': w.trs}
        st, view = w.look()
        assert not st['positions'] and view['cands'][0]['brain']['thoughts'][-1] == 'Route: eğriden mezun olmuş, alınmadı' and not [u for u in w.asked if 'quote' in u], view['cands']


def test_a_coin_traded_against_something_else():
    """about one in ten is not traded against SOL: 0.5 SOL are 633 DOGE then, not 633 SOL"""
    with Fun() as w:
        w.trs = [row(w.t0 - 100 + i, i % 5 > 0, 0.5, w.px, f'u{i}', DOGE, 0.00079) for i in range(20)]
        s = LiveSource()
        trs = s.trades({'mint': 'COIN', 'pool': 'PCOIN'})
        assert len(trs) == 20 and all(abs(t['sol'] - 0.5) < 1e-9 and abs(t['sol'] / t['tokens'] * SOL / w.px - 1) < 1e-9 for t in trs), trs[:2]
        assert all(abs(k[x] / w.px - 1) < 1e-9 for k in s.candles({'mint': 'COIN', 'pool': 'PCOIN'}, SOL) for x in 'ohlc')
        tp = tape.analyze(trs, s.candles({'mint': 'COIN', 'pool': 'PCOIN'}, SOL), w.t0, None)
        assert not any('büyük' in x for x in tp['why']), tp['why']
        st, p = bought(w)                                                                              # and the whole look
        assert 1.02 < p['entry'] / w.px < 1.05
        st, _ = w.look(st, 30)
        assert len(st['positions']) == 1 and st['tot']['n'] == 0
    with Fun() as w:                                                                                   # the rate is missing: the dollars tell; those too: the row is left out
        none = {'price_from_in_currency_token': None, 'price_to_in_currency_token': None}
        w.trs = [row(w.t0 - 50, True, 0.5, w.px, 'a', DOGE, 0.00079, **none), row(w.t0 - 40, False, 0.25, w.px, 'b', DOGE, 0.00079, **none),
                 row(w.t0 - 30, True, 0.5, w.px, 'c', DOGE, 0.00079, **none, volume_in_usd=None), row(w.t0 - 20, True, 0.125, w.px, 'd', **none)]
        trs = LiveSource().trades({'mint': 'COIN', 'pool': 'PCOIN'})
        assert [(t['user'], t['buy'], round(t['sol'], 9)) for t in trs] == [('a', True, 0.5), ('b', False, 0.25), ('d', True, 0.125)], trs


def test_reserves_in_another_asset_are_no_sol():
    c = {'mint': 'M', 'created_timestamp': 1_798_707_263_000, 'virtual_sol_reserves': 65_277_485_276, 'virtual_token_reserves': 493_125_633_383_267, 'usd_market_cap': 7982.5, 'price_usd': 7.9825e-6}
    for q in (None, '1' * 32, SOL_MINT):
        a = norm_pump_coin({**c, 'quote_mint': q}, 60.3)
        assert (a['v_sol'], a['v_tok']) == (65_277_485_276, 493_125_633_383_267) and abs(curve.spot_price_sol(a['v_sol'], a['v_tok']) * 60.3 / 7.9825e-6 - 1) < 0.01, a
    for more in ({}, {'price_usd': None}):
        b = norm_pump_coin({**c, 'quote_mint': DOGE, 'virtual_sol_reserves': 9_000 * 10 ** 9, **more}, 60.3)
        assert abs(curve.spot_price_sol(b['v_sol'], b['v_tok']) * 60.3 / 7.9825e-6 - 1) < 1e-3 and b['mcap_usd'] == 7982.5, b
    b = norm_pump_coin({'mint': 'M', 'quote_mint': DOGE, 'virtual_sol_reserves': 9_000 * 10 ** 9, 'virtual_token_reserves': 493_125_633_383_267}, 60.3)
    assert b['v_sol'] is None and b['v_tok'] is None and b['mcap_usd'] is None, b


def test_the_pool_of_the_coin_itself():
    """a coin can be the money another one is bought with: that pool is not its own"""
    with Web() as w:
        w.answers['tokens/M/pools'] = {'data': [pool('OTHER', 'TEST / M'), pool('M', 'M / SOL')]}
        assert LiveSource()._gt_pool('M') == 'PM'
        for none in ({'data': [pool('OTHER', 'TEST / M')]}, {'data': []}, {'data': [None, {}]}, None):
            sources._CACHE.clear()
            w.answers['tokens/M/pools'] = none
            assert LiveSource()._gt_pool('M') is None, none


def test_whoever_is_not_asked_for_the_price_tells_none():
    with Fun() as w:
        d = LiveSource().coin('COIN')
        assert d['complete'] is False and d['symbol'] == 'COIN' and d['pool'] is None and not any(d.get(k) for k in ('px', 'price_usd', 'mcap_usd', 'v_sol', 'v_tok', 'real_sol')), d
        w.answers['v3.pump.fun/coins/COIN'] = {'mint': 'COIN', 'virtual_sol_reserves': 60 * 10 ** 9, 'virtual_token_reserves': 536_500_000 * 10 ** 6}      # pump.fun itself, should it answer again
        sources._CACHE.clear(), sources._DEAD.clear()
        d = LiveSource().coin('COIN')
        assert abs(d['px'] - 60 / 536_500_000 * SOL) < 1e-15 and d['src'] == 'pump.fun', d
        w.answers['v3.pump.fun/coins/COIN']['complete'] = True                                           # what is left in a curve that is closed is no price
        sources._CACHE.clear()
        d = LiveSource().coin('COIN')
        assert d['complete'] is True and d['px'] is None, d


def test_an_odd_offer_is_none():
    with Web() as w:
        for out, want in (('1200', 1200), (1200, 1200), ('0', None), (0, None), (-5, None), ('-5', None), ('x', None), (None, None), ('NaN', None), ([1], None)):
            w.answers['swap/v1/quote'] = {'outAmount': out, 'routePlan': []}
            assert (LiveSource().quote(SOL_MINT, 'M', 10) or {}).get('out') == want, out


def test_an_escaped_name():
    assert sources._txt('K&amp;C', 16) == 'K&C' and sources._txt('&lt;b&gt;x', 16) == '<b>x' and sources._txt('A &amp B', 16) == 'A & B' and C.PRICE_GAP == 0.25
