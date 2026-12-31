"""LiveSource with made-up answers in place of the internet: what a busy, dead or odd service does to a look. And the server function around it."""
import gzip
import io
import json
import time
from datetime import datetime, timezone

from pumpbot import config as C, net, sources
from pumpbot.pipeline import new_state, stats, tick
from pumpbot.sources import LiveSource, _txt
from .fake import FakeSource, SOL, worth
from .test_gaps import blind
from .test_pipeline import NOW, market


class Web:
    """answers[part of the address] = a value, an HTTP code, or a function of the address; everything else is 404. asked: every address"""
    def __init__(self, **k):
        self.answers, self.asked = {}, []

    def get(self, url, headers=None):
        self.asked.append(url)
        for part, a in self.answers.items():
            if part in url:
                a = a(url) if callable(a) else a
                if isinstance(a, net.HttpError):
                    raise a
                if isinstance(a, int):
                    raise net.HttpError(f'{a} x')
                return json.loads(json.dumps(a))
        raise net.HttpError('404 yok')

    def post(self, url, body):
        raise net.HttpError('403 rpc')

    def __enter__(self):
        self.was = sources.get_json, sources.post_json
        sources.get_json, sources.post_json = self.get, self.post
        sources._CACHE.clear(), sources._DEAD.clear()
        self.answers['jup.ag/price'] = {sources.SOL_MINT: {'usdPrice': SOL}}
        return self

    def __exit__(self, *a):
        sources.get_json, sources.post_json = self.was
        sources._CACHE.clear(), sources._DEAD.clear()


def rows(*ks):
    return {'data': {'attributes': {'ohlcv_list': list(ks)}}}


def test_the_minutes_of_the_history():
    with Web() as w:
        w.answers['/ohlcv/minute'] = rows([240, 3, 3, 3, 3, 1], [180, 2, '2.5', 2, 2, 1], [120, 1, 1, 1, 1, 1], [60, 1, 1, 1, 1, 1], [300, 9, 9, 9, 9, 1])
        ks = LiveSource().minutes({'mint': 'M', 'pool': 'P1'}, 130, 305)
        assert [(k['t'], k['h']) for k in ks] == [(120, 1), (180, 2.5), (240, 3)], ks      # not what ended before the start, not the running minute
        assert w.asked == [f'{sources.GT}/networks/solana/pools/P1/ohlcv/minute?aggregate=1&limit=4&before_timestamp=305&currency=usd&token=base'], w.asked
        w.answers['/ohlcv/minute'] = rows([180, 'NaN', 2, 2, 2, 1], [240, 1, 1, 1, 1, None], [300], 'x', [360, 0, 1, 1, 1, 1])
        s = LiveSource()
        ks = s.minutes({'mint': 'M', 'pool': 'P2'}, 0, 900)
        assert [k['t'] for k in ks] == [240] and ks[0]['v'] == 0 and len(s.errors) == 2, (ks, s.errors)       # NaN and zero are no prices; two rows are no rows
        for odd in ({}, [], None, {'data': []}, {'data': {'attributes': {'ohlcv_list': None}}}, 500, 'x'):    # no answer is not "nothing happened"
            w.answers['/ohlcv/minute'] = odd
            sources._CACHE.clear()
            assert LiveSource().minutes({'mint': 'M', 'pool': 'P3'}, 0, 900) is None, odd
        w.answers['/ohlcv/minute'] = rows()
        sources._CACHE.clear()
        assert LiveSource().minutes({'mint': 'M', 'pool': 'P3'}, 0, 900) == []                               # this is
        assert LiveSource().minutes({'mint': 'M', 'pool': None}, 0, 900) is None                             # no pool known, and none found


def test_a_host_that_says_slow_down_is_left_alone_for_a_while():
    clock = [1000.0]
    was, sources.time.time = sources.time.time, lambda: clock[0]
    try:
        with Web() as w:
            w.answers['geckoterminal'] = 429
            s = LiveSource(1e9)
            assert s.trades({'mint': 'A', 'pool': 'P'}) == [] and s.busy == 1
            n = len(w.asked)
            assert s.trades({'mint': 'B', 'pool': 'Q'}) == [] and s.busy == 2                    # not even asked
            assert [u for u in w.asked[n:] if 'gecko' in u] == []
            clock[0] += sources.COOL_429_S + 1
            w.answers['geckoterminal'] = {'data': []}
            assert LiveSource(1e9).trades({'mint': 'B', 'pool': 'Q'}) == [] and 'gecko' in w.asked[-1]
            s = LiveSource(1e9)                                                                  # the pump.fun calls are parked: "gone" is not "busy"
            assert s.coin('M') is None and s.busy == 0
            s = LiveSource(clock[0] - 1)                                                         # no time left
            assert s.trades({'mint': 'C', 'pool': 'R'}) == [] and s.errors == ['geckoterminal: süre doldu'], s.errors
    finally:
        sources.time.time = was


def pool(mint, name, **more):
    return {'attributes': {'name': name + ' / SOL', 'address': 'P' + mint, 'pool_created_at': '2026-12-30T10:00:00Z', 'base_token_price_native_currency': '0.00000005',
                           'base_token_price_usd': '0.0000075', 'fdv_usd': '7500', **more},
            'relationships': {'dex': {'data': {'id': 'pump-fun'}}, 'base_token': {'data': {'id': 'solana_' + mint}}}}


def test_one_odd_coin_does_not_empty_the_list():
    with Web() as w:
        w.answers['new_pools'] = {'data': [pool('A', 'Alpha'), None, {'attributes': None}, pool('B', 'Be\u202eta\u0007\n x'), pool('C', 'C', pool_created_at=[1]), pool('A', 'twice')],
                                  'included': [{'type': 'token', 'id': 'solana_A', 'attributes': {'symbol': 'AL\ud83d'}}, {'type': 'token', 'id': 'solana_B', 'attributes': None}, 5]}
        w.answers['currently-live'] = [{'mint': 'L', 'name': 7, 'num_participants': 'x', 'is_currently_live': True}, {'mint': 'B', 'num_participants': 12, 'is_currently_live': True}, 'odd']
        s = LiveSource()
        cs = {c['mint']: c for c in s.new_coins()}
        assert set(cs) == {'A', 'B'}, cs
        assert (cs['A']['name'], cs['A']['symbol'], cs['B']['name'], cs['B']['symbol'], cs['B']['live']) == ('Alpha', 'AL', 'Beta  x', '', 12), cs
        assert abs(cs['A']['mcap_usd'] / 7500 - 1) < 0.01 and cs['A']['pool'] == 'PA'
        assert len(s.errors) >= 5 and any('beklenmeyen satır' in e for e in s.errors), s.errors
        for odd in ([], 'x', 5, {'data': 'x', 'included': {}}, {'data': None}):                  # the whole answer is odd: the others still count
            sources._CACHE.clear()
            w.answers['new_pools'] = odd
            assert [c['mint'] for c in LiveSource().new_coins()] == ['B'], odd
    assert _txt('  a\u2028b\ud83d\x00c🚀 ', 40) == 'a bc🚀' and _txt(None, 5) == '' and _txt(12345678, 5) == '12345'


def test_an_odd_source_counts_as_silent():
    with Web() as w:
        w.answers.update({'dexscreener': {'pairs': [{'baseToken': {'address': 'M'}, 'priceNative': {}, 'info': 5}]}, '/trades': {'data': 3}, 'swap/v1/quote': {'outAmount': 'x'}})
        s = LiveSource()
        assert s.coin('M') is None and s.trades({'mint': 'M', 'pool': 'P'}) == [] and s.candles({'mint': 'M', 'pool': 'P'}, SOL) == [] and s.quote('a', 'b', 5) is None
        assert s.creator_coins('X') is None and s.top_holders('M') is None and s.top_holders('N') is None
        assert any(e.startswith('coin: beklenmeyen cevap') for e in s.errors), s.errors
        w.answers['jup.ag/price'] = {sources.SOL_MINT: {'usdPrice': 'NaN'}}                      # "NaN" is not a price of SOL: the next source is asked
        w.answers['data-api.binance'] = {'symbol': 'SOLUSDT', 'price': '151.5'}
        for odd in ('x', ['x'], {sources.SOL_MINT: 'x'}, {sources.SOL_MINT: ['x']}, 5.5, None, 503):
            sources._CACHE.clear(), sources._DEAD.clear()
            w.answers['jup.ag/price'] = odd
            assert LiveSource().sol_usd() == 151.5, odd
        for odd in ('x', ['x'], {'price': ['x']}, {'price': 0}, None, 503):
            sources._CACHE.clear(), sources._DEAD.clear()
            w.answers.update({'data-api.binance': odd, 'api.coingecko': {'solana': {'usd': 149}}})
            assert LiveSource().sol_usd() == 149, odd
        for odd in ('x', ['x'], {'solana': 'x'}, None, 503):
            sources._CACHE.clear(), sources._DEAD.clear()
            w.answers['api.coingecko'] = odd
            assert LiveSource().sol_usd() is None, odd


def test_jupiter_moves_to_its_new_address():
    """the free address will be switched off some day: from then on the other one gets the questions. The price of SOL, the first question of every look, finds out"""
    old, new = (h.split('/')[2] for h in sources.JUPS)
    said = {'price/v3': {sources.SOL_MINT: {'usdPrice': SOL}}, 'tokens/v2/search': [{'id': 'A'}], 'swap/v1/quote': {'outAmount': '7'}, 'data-api.binance': {'price': '151.5'}}
    with Web() as w:
        def look(**first):
            sources._CACHE.clear(), sources._DEAD.clear(), w.asked.clear()
            w.answers = {**{k.replace('_', '-') + '.jup.ag': v for k, v in first.items()}, **said}
            s = LiveSource()
            return s.sol_usd(), list(s.facts(['A'])), (s.quote('a', 'b', 5) or {}).get('out'), [u.split('/')[2] for u in w.asked]
        assert look() == (SOL, ['A'], 7, [old] * 3)
        for gone in (404, 410, 403, 451, 500, {}, None, 'x'):
            assert look(lite_api=gone) == (SOL, ['A'], 7, [old] + [new] * 3), (gone, w.asked)
        assert look(lite_api=404, **{'//api': 404}) == (151.5, [], None, [old, new, 'data-api.binance.vision', old, old])
        assert look(lite_api=429) == (151.5, [], None, [old, 'data-api.binance.vision'])             # asked to slow down: Jupiter gets no question for a while


def test_an_odd_coin_does_not_cost_the_exits():
    """what the entries choke on must not keep the open positions from being closed, look after look"""
    src = market()
    st, _ = tick(None, src, NOW)
    assert len(st['positions']) == 1
    e = st['positions'][0]['entry']
    blind(src)
    src.mins = {'good': [{'t': NOW // 60 * 60 + 60 * i, 'o': e, 'h': e, 'l': e * 0.5, 'c': e * 0.5, 'v': 1} for i in range(1, 9)]}

    class Odd(type(src)):
        def new_coins(self): return [{'mint': 'x', 'created': 'gestern'}]
    src.__class__ = Odd
    st, view = tick(st, src, NOW + 900)
    assert not st['positions'] and st['closed'][0]['why'].startswith('zarar durdur') and view['broke'] and view['stats']['trades'] == 1 and abs(view['stats']['gap']) < 1e-3, view


def test_more_looks_only_when_they_can_bring_something():
    src = market()
    st, view = tick(None, src, NOW)
    assert view['again'] is False
    src.busy = 1                                                       # a list or a trade list did not come
    st, view = tick(st, src, NOW + 30)
    assert view['again'] is True
    st['day']['eq'] = 1000                                             # the limit of the day: nothing can be bought anyway
    st, view = tick(st, src, NOW + 60)
    assert view['blocked'] and view['again'] is False
    st, view = tick(st, FakeSource(), NOW + 1200)                      # the minutes of an open position are missing
    assert view['again'] is False and st['positions'][0].get('blind')  # no price either: nothing to wait for
    blind(src)
    src.ks = {'good': [{'t': (NOW + 1200) // 60 * 60, 'o': 1e-5, 'h': 1e-5, 'l': 1e-5, 'c': 1e-5, 'v': 1}]}
    src.trs = {'good': [{'t': NOW + 1200, 'buy': True, 'sol': 1, 'tokens': 1, 'user': 'U', 'sig': str(i)} for i in range(C.TRADES_CUT)]}
    st, view = tick(st, src, NOW + 1230)
    assert st['positions'][0].get('wait') and view['again'] is True

    class Dead(FakeSource):
        def sol_usd(self): return None
    _, view = tick(new_state(NOW), Dead(), NOW)
    assert view['again'] is True and 'stats' not in view


def test_an_old_record_goes_on():
    """the state of a page from before 30 December 2026 (its trades beyond the newest 300 are gone, their result is in the cash)"""
    src = market()
    src.trs['good'], px = [], worth(src.coins['good'])
    old = {'v': 1, 'start': 15.0, 'started': NOW - 9e5, 'cash': 11.0, 'closed': [
        {'id': 7, 'mint': 'a', 'symbol': 'A', 'opened': NOW - 900, 'closed': NOW - 600, 'cost': 2.0, 'got': 1.0, 'pnl': -1.0, 'mult': 0.5, 'why': 'x', 'hold_s': 300, 'score': 71, 'live': None, 'fill': 20.0}],
        'positions': [{'id': 8, 'mint': 'good', 'symbol': 'G', 'name': 'G', 'creator': 'DEV', 'opened': NOW - 700, 'last_check': NOW - 30, 'entry': px / 1.15, 'tokens': 2.3 / px, 'tokens0': 2.3 / px, 'cost': 2.0, 'got': 0.0,
                       'tp1': False, 'peak': px, 'last_px': px, 'venue': 'v', 'score': 70, 'conf': 0.6, 'thoughts': [], 'live': None, 'fill': 20.0, 'coin': {'mint': 'good', 'pool': 'POOL'}}],
        'log': [], 'seen': {}, 'day': {'d': None, 'eq': None}, 'peak': 15.0, 'max_dd': 0.0, 'ticks': 40, 'last': NOW - 30, 'next_id': 9}
    m = int(NOW // 60) * 60                  # five minutes ago the price was at half for a moment; the page has looked since then and gone on
    src.mins['POOL'] = [{'t': m - 60 * i, 'o': px, 'h': px, 'l': px * (0.5 if i == 5 else 1), 'c': px, 'v': 1} for i in range(15, 0, -1)]
    st, view = tick(json.loads(json.dumps(old)), src, NOW)
    s = view['stats']
    assert st['ticks'] == 41 and st['acc']['n'] == 1 and s['trades'] == 1 and abs(s['gap']) < 1e-3 and abs(st['tot']['pnl'] + 2.0) < 1e-3, (st['tot'], s)
    p = st['positions'][0]
    assert p['pool0'] == 'POOL' and p['looked'] == NOW and s == stats(st)


# ---- the server function
def test_the_probe_of_the_pages():
    """what I read to measure the sources: which coins pass, what their page says, and why the page refuses one"""
    from .sunucu import ask, load
    iso = lambda s: datetime.fromtimestamp(time.time() - s, timezone.utc).isoformat()                # noqa: E731
    page = lambda m, n: {'id': m, 'dev': 'D', 'usdPrice': 1e-5, 'audit': {'devMints': n}, 'stats5m': {'numBuys': 9, 'numTraders': 8, 'buyVolume': 60, 'sellVolume': 40}}        # noqa: E731
    with Web() as w:
        w.answers.update({'new_pools': {'data': [pool(m, m, pool_created_at=iso(s), base_token_price_native_currency='0.00000006') for m, s in (('A', 100), ('B', 200), ('C', 9000), ('N', 300))]},
                          'tokens/v2/search': [page('A', 1), page('B', 500), page('C', 1)]})
        code, _, body = ask(load(), 'GET', '/api/pump?probe=facts', {}, b'')
        d = json.loads(body)
        assert code == 200 and (d['listed'], d['passed'], d['known'], d['fit'], d['dropped']) == (4, 3, 2, 2, {'çok eski': 1}), d
        assert {(c[5] or {}).get('launches'): c[6] for c in d['coins']} == {1: None, 500: 'seri coin çıkaran cüzdan (499 önceki coin)', None: None} and len(d['trades']) == 2, d
        assert [u for u in w.asked if 'search' in u] == [f'{sources.JUPS[0]}/tokens/v2/search?query=A,B,N'], w.asked


def test_the_probe_of_the_prices():
    """the same coins, all sources at one moment, as parts of what an order would get"""
    from .sunucu import ask, load
    iso = lambda s: datetime.fromtimestamp(time.time() - s, timezone.utc).isoformat()                # noqa: E731
    page = lambda m, n, px: {'id': m, 'dev': 'D', 'usdPrice': px, 'stats5m': {'numBuys': 9, 'numTraders': n, 'priceChange': 5}}        # noqa: E731
    quote = lambda u: {'outAmount': 200_000 * 10 ** 6 if f'inputMint={sources.SOL_MINT}' in u else 16_200_000, 'routePlan': [{'swapInfo': {'label': 'Pump.fun'}}]}      # noqa: E731
    with Web() as w:                                                  # 0.02 SOL of 150 $ buy 200,000 pieces, they bring 0.0162 SOL: 3 $ × √0.81 / 200,000 = 0.0000135 $
        pools = [pool(m, m, pool_created_at=iso(s), base_token_price_native_currency='0.000000045') for m, s in (('A', 100), ('B', 200), ('C', 9000), ('N', 300))]
        for p, m in zip(pools, (sources.SOL_MINT, 'OTHER', 'OTHER', None)):
            p['relationships']['quote_token'] = {'data': m and {'id': 'solana_' + m}}
        w.answers.update({'new_pools': {'data': pools},
                          'tokens/v2/search': [page('A', 7, 1.35e-5), page('B', 9, 2.7e-5), page('N', 1, 1e-5)], 'swap/v1/quote': quote,
                          'dexscreener': lambda u: {'pairs': [{'baseToken': {'address': 'TEST'}, 'priceUsd': '9'}, {'baseToken': {'address': u[-1]}, 'dexId': 'pumpfun', 'priceNative': '0.00000003', 'priceUsd': '0.0000045'}]},
                          'pools/PB/trades': {'data': [{'attributes': {'kind': 'buy', 'block_timestamp': iso(40), 'from_token_amount': '1', 'to_token_amount': '10000000'}}]}})
        code, _, body = ask(load(), 'GET', '/api/pump?probe=prices', {}, b'')
        d = json.loads(body)
        assert code == 200 and (d['sol_usd'], d['coins'], d['known'], d['traded'], d['not_sol'], d['pools']) == (SOL, 3, 3, 2, 2, [3, 0]), d
        want = {'mint': 'B', 'age': 200, 'traders': 9, 'chg': 5.0, 'mcap': 13500, 'back': 0.81, 'via': ['Pump.fun', 'Pump.fun'], 'page': 2.0, 'src': 'geckoterminal', 'pair': 'OTHER', 'list': 0.5,
                'dex': 0.333, 'last': 1.111, 'last_age': 40, 'ask': 15000, 'no': None, 'fit': True}
        assert {k: d['rows'][0][k] for k in want} == want and [r['mint'] for r in d['rows']] == ['B', 'A'] and d['rows'][1]['page'] == 1.0 and d['rows'][1]['pair'] == 'SOL' and d['rows'][1]['last'] is None, d['rows']
        w.answers['currently-live'] = [{'mint': 'L', 'description': 'x' * 500}] * 5
        d = json.loads(ask(load(), 'GET', '/api/pump?probe=raw', {}, b'')[2])
        assert [d[k]['pool']['attributes']['address'] for k in ('sol', 'other')] == ['PA', 'PB'] and d['other']['trades']['data'][0]['attributes']['kind'] == 'buy' and d['sol']['trades'] is None, d
        assert d['live'] == [{'mint': 'L', 'description': 'x' * 90}] * 2 and d['sol']['dex']['pairs'][1]['priceUsd'] == '0.0000045' and d['sol']['quote']['outAmount'], d
        w.answers['tokens/A/pools'], w.answers['pools/PA/ohlcv'] = {'data': [pool('A', 'Alfa / SOL')]}, {'data': {'attributes': {'ohlcv_list': [[1_800_000_060 + 60 * i, 1, 2, 0.5, 1.5, 9] for i in range(-3, 4)]}}}
        d = json.loads(ask(load(), 'GET', '/api/pump?probe=raw&mint=A&from=1800000000&to=1800000180', {}, b'')[2])
        assert [k['t'] - 1_800_000_000 for k in d['coin']['minutes']['PA']] == [0, 60, 120] and d['coin']['page'][0]['id'] == 'A' and 'sol' not in d, d
        fungus, its = 'DvCBsNhE65uSbk7JMVv89fALN2aJTCi9oj4yaSjopump', '7hXcTuLKM78KRHYre2GaBW5qgh6b8yxH8Jcd75zup4pV'       # the pool on the curve comes first, whether the list still names it or not
        w.answers[f'tokens/{fungus}/pools'], w.answers['pools/Pnew/ohlcv'] = {'data': [pool('new', 'x'), {**pool('x', 'x'), 'attributes': {'address': its}}]}, w.answers['pools/PA/ohlcv']
        d = json.loads(ask(load(), 'GET', f'/api/pump?probe=raw&mint={fungus}&from=1800000000&to=1800000180', {}, b'')[2])
        assert list(d['coin']['minutes']) == [its, 'Pnew'] and d['coin']['minutes'][its] is None and len(d['coin']['minutes']['Pnew']) == 3, d['coin']['minutes']
        w.answers['new_pools'] = {'data': [{**pool(fungus, 'F', pool_created_at=iso(100)), 'attributes': {**pool(fungus, 'F', pool_created_at=iso(100))['attributes'], 'address': its}}, *pools]}
        w.answers['currently-live'] = [{'mint': 'Q', 'created_timestamp': (time.time() - 200) * 1000, 'is_currently_live': True}]        # pump.fun's own list names no pool
        sources._CACHE.clear(), sources._DEAD.clear()
        d = json.loads(ask(load(), 'GET', '/api/pump?probe=prices', {}, b'')[2])
        assert (d['coins'], d['pools']) == (5, [4, 1]), d
        assert ask(load(), 'GET', '/api/pump?probe=raw&mint=../x', {}, b'')[0] == ask(load(), 'GET', '/api/pump?urls=1&mint=../x', {}, b'')[0] == 400
        w.answers['swap/v1/quote'] = 400
        sources._CACHE.clear()
        d = json.loads(ask(load(), 'GET', '/api/pump?probe=prices', {}, b'')[2])
        assert [(r['mcap'], r['ask'], r['page'], r['via'], r['no']) for r in d['rows']] == [(None, None, None, [None, None], None)] * 2, d['rows']
        no = net.HttpError('400 x')
        no.said = '{"errorCode":"COULD_NOT_FIND_ANY_ROUTE"}' + 'x' * 500
        w.answers['swap/v1/quote'] = lambda u: quote(u) if f'inputMint={sources.SOL_MINT}' in u else no if 'inputMint=B' in u else {'outAmount': '0'}      # somebody sells it, nobody buys it; A: no word about why
        w.answers['tokens/v2/search'][0]['stats5m'].update(buyVolume=10, sellVolume=90)                          # A: nine tenths of the money went out
        sources._CACHE.clear()
        d = json.loads(ask(load(), 'GET', '/api/pump?probe=prices', {}, b'')[2])
        assert [(r['mint'], r['mcap'], r['page_mcap'], r['ask'], r['via'], r['no'], r['fit']) for r in d['rows']] == [
            (m, None, p, 15000, ['Pump.fun', None], said, fit) for m, p, said, fit in (('B', 27000, no.said[:160], True), ('A', 13500, '', False))], d['rows']


def test_what_a_service_says_when_it_refuses():
    from urllib.error import HTTPError
    was, body = net.urllib.request.urlopen, []

    class Cut(io.BytesIO):
        def read(self, *a):
            raise ConnectionResetError('cut')

    def refuse(req, timeout):
        raise HTTPError(req.full_url, 400, 'Bad Request', {}, body[0])
    net.urllib.request.urlopen = refuse
    try:
        for b, said in ((io.BytesIO(b'{"error": "nobody buys it"}' + b' ' * 900), '{"error": "nobody buys it"}'), (None, ''), (Cut(), '')):
            body[:] = [b]
            try:
                net.get_json('https://x.y/z?key=1')
                raise AssertionError('no error')
            except net.HttpError as e:
                assert str(e) == '400 https://x.y/z' and e.said.strip() == said and len(e.said) <= 300, (str(e), e.said)
    finally:
        net.urllib.request.urlopen = was


def test_the_function_never_gives_back_a_broken_record():
    from .sunucu import ask, load
    api, src = load(), market()
    src.coins['good']['symbol'] = 'G\ud83d'
    api.LiveSource = lambda end: src
    api.time = type('T', (), {'time': staticmethod(lambda: NOW)})

    def post(state, raw=None, **h):
        code, heads, body = ask(api, 'POST', '/api/pump', h, raw if raw is not None else json.dumps({'state': state}).encode())
        return code, heads, json.loads(gzip.decompress(body) if heads.get('Content-Encoding') == 'gzip' else body)
    code, heads, d = post(None)
    assert code == 200 and d['state']['ticks'] == 1 and d['state']['positions'][0]['symbol'] == 'G?' and 'Content-Encoding' not in heads, d     # half an emoji is no reason to stop
    st = d['state']
    code, heads, z = post(None, gzip.compress(json.dumps({'state': st}).encode()), **{'Accept-Encoding': 'gzip, deflate'})
    assert code == 200 and z['state']['ticks'] == 2 and heads['Content-Encoding'] == 'gzip'
    for raw in (b'{"state"', b'[1]', b'5', b'\x1f\x8bxx', gzip.compress(b'{}')[:-6], gzip.compress(b' ' * (api.MAX_BODY + 9)), b'\xff\xfe'):
        assert post(None, raw)[0] == 400, raw[:20]
    assert ask(api, 'POST', '/api/pump', {'Content-Length': str(api.MAX_BODY + 1)}, b'x')[0] == 413
    # an error in the middle of a look, or a number that is none: the record comes back as it went in
    for broken in ('coin', 'cash'):
        s = market()
        if broken == 'coin':
            s.coin = lambda mint: 1 / 0
        else:
            s.sol_usd = lambda: float('inf')
        api.LiveSource = lambda end, s=s: s
        code, _, d = post(st)
        assert code == 200 and d['state'] == st and d['view']['errors'][0].startswith('tur hatası: ') and 'stats' not in d['view'], (broken, d['view'])


def test_the_probe_of_the_trades():
    """the list of the most traded coins next to ours, and the trade lists of given coins, whatever became of them"""
    from pumpbot import curve
    from .sunucu import ask, load
    quick, its = 'GBekfbcjhUcV88gnGYXXRkvckxKWibsVh3nr4EBdpump', '9D3g5hJFQFRYcX1WooeModmPXCraw6XpRewBUrpgfLYq'        # a coin of 31 December and where it was traded
    left, lost, dear = 'EkBJ4cyAx2zgkZa2BSApZqSdp9qv7WXG37WWDkBApump', '6RzK3tDbpVcsMkfqVHcTfX3DtrqkWPLqEfMeNkWqpump', '7cd1TdFMnZ3wVF9bSyfVwcAkvPzMbBFJKMUpWKrLpump'
    assert len({curve.address(m) for m in (quick, left, lost, dear)} - {None}) == 4 and curve.address(quick) == its
    iso = lambda s: datetime.fromtimestamp(time.time() - s, timezone.utc).isoformat()                # noqa: E731

    def coin(m, age, sol, n, supply=1e9, **k):
        return {'id': m, 'launchpad': 'pump.fun', 'createdAt': iso(age), 'dev': 'D', 'usdPrice': sol * SOL / 1e9, 'holderCount': 50, 'circSupply': 1e9, 'totalSupply': supply, 'audit': {'topHoldersPercentage': 20, 'devMints': 1},
                'twitter': 'x', 'stats5m': {'numBuys': n * 2 // 3, 'numSells': n - n * 2 // 3, 'numTraders': 12, 'buyVolume': 60, 'sellVolume': 40, 'priceChange': 3}, **k}
    row = lambda kind, s, n, a, b, other=sources.SOL_MINT: {'attributes': {'kind': kind, 'block_timestamp': iso(s), 'block_number': n, 'from_token_amount': a, 'to_token_amount': b, 'tx_from_address': 'WALLET7',      # noqa: E731
                                                                          'from_token_address': other if kind == 'buy' else 'T', 'to_token_address': 'T' if kind == 'buy' else other}}
    top = [coin('fine', 600, 100, 60), coin(quick, 900, 60, 125), coin('young', 299, 100, 60), coin('double', 600, 100, 60, 2e9), coin('gone', 600, 200, 60, graduatedPool='G'), coin('fast', 600, 100, 126), coin('slow', 600, 100, 14),
           coin('cheap', 600, 27, 60), coin('old', 3700, 100, 60), coin('else', 600, 100, 60, launchpad='other'), coin('new', 40, 100, 60), coin('third', 600, 100, 15), coin('empty', 280, 100, 60, holderCount=5), 'x']
    said, waits, was = [429, {'data': [row('sell', 3, 12, '500', '0.25'), row('buy', 9, 11, '0.5', '1000'), row('buy', 9, 11, '7', '1', 'OTHER'), 'x']}], [], time.sleep
    with Web() as w:
        w.answers.update({'new_pools': {'data': [pool('ours', 'O', pool_created_at=iso(100))]}, 'toptraded/5m?limit=100': top, 'tokens/v2/search': top[:-1] + [coin('ours', 100, 50, 30), coin(left, 9000, 400, 0, graduatedAt=iso(50)), coin(dear, 900, 100, 60, 2e9)],
                          '/trades': lambda u: said.pop(0) if said else 404})
        time.sleep = waits.append
        try:
            d = json.loads(ask(load(), 'GET', f'/api/pump?probe=trades&mints={dear},{quick},{lost},nowhere,,{left}', {}, b'')[2])
        finally:
            time.sleep = was
        assert {c[0]: c[1:9] for c in d['coins']} == {       # age, SOL, second billion, off the curve, ours, in the list, fits the watch book, passes the page
            'fine': [600, 100, False, False, False, True, True, True], quick: [900, 60, False, False, False, True, True, True], 'young': [299, 100, False, False, False, True, True, True],
            'double': [600, 100, True, False, False, True, True, False], 'gone': [600, 200, False, True, False, True, False, True], 'fast': [600, 100, False, False, False, True, True, True],
            'slow': [600, 100, False, False, False, True, True, True], 'cheap': [600, 27, False, False, False, True, False, True], 'empty': [280, 100, False, False, False, True, False, True], 'third': [600, 100, False, False, False, True, True, True], 'ours': [100, 50, False, False, True, False, True, True]}, d['coins']
        assert (d['top'], waits, len(d['pad'])) == (12, [5], 100_000), waits
        assert {m: g[:2] for m, g in d['given'].items()} == {dear: [True, False], quick: [False, False], lost: [None, False], 'nowhere': [None, False], left: [False, True]} and all(abs(g[2] - time.time()) < 5 for g in d['given'].values()), d['given']
        assert list(d['trades']) == [quick] and [[round(time.time()) - r[0], *r[1:]] for r in d['trades'][quick]] == [[3, 12, 0, 0.25, 500.0, 'WALLE'], [9, 11, 1, 0.5, 1000.0, 'WALLE']], d['trades']
        assert [u.split('/pools/')[1] for u in w.asked if '/pools/' in u] == [f'{p}/trades' for p in (its, its, curve.address(lost), curve.address(left))], w.asked        # not the one with a second billion, not an address that belongs to no curve
        assert sum('tokens/v2/search' in u for u in w.asked) == 1, w.asked
        w.answers['toptraded/5m?limit=100'] = 500
        sources._CACHE.clear(), sources._DEAD.clear()
        d = json.loads(ask(load(), 'GET', '/api/pump?probe=trades', {}, b'')[2])
        assert (d['top'], [c[0] for c in d['coins']], d['given'], d['trades']) == (0, ['ours'], {}, {}), d
        n = len(w.asked)
        for bad in ('../x', 'a,b/c', 'a' * 51, '%C5%9F', ','.join(['a'] * 41)):
            assert ask(load(), 'GET', f'/api/pump?probe=trades&mints={bad}', {}, b'')[0] == 400, bad
        assert len(w.asked) == n and ask(load(), 'GET', '/api/pump?probe=trades&mints=' + ','.join(['a' * 50] * 40), {}, b'')[0] == 200
