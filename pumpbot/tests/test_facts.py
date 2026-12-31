"""What one request to Jupiter tells about all fresh coins at once (Source.facts, page.py): reading it, refusing by it, and sending the scarce trade lists to the
coins that are left."""
from pumpbot import check, config as C, curve, page, scout, sources
from pumpbot.pipeline import tick
from pumpbot.sources import LiveSource
from .fake import FakeSource, NO_PRICE, SOL, buys, make_coin, move, said, worth
from .test_pipeline import NOW, market
from .test_sources import Web


def token(mint, **k):
    """a coin as Jupiter describes it (a count of zero is left out)"""
    return {'id': mint, 'name': 'N', 'usdPrice': 0.0000123, 'dev': 'D' + mint, 'holderCount': 12, 'twitter': 'https://x.com/a', 'website': '',
            'audit': {'devMints': 3, 'topHoldersPercentage': 21.5}, 'firstPool': {'id': 'p'},
            'stats5m': {'numBuys': 9, 'numSells': 4, 'buyVolume': 120.5, 'sellVolume': 80, 'numTraders': 7, 'priceChange': -3.25},
            'stats24h': {'numBuys': 40, 'numSells': 21, 'numTraders': 33, 'numOrganicBuyers': 2}, **k}


def test_reading_the_pages():
    with Web() as w:
        w.answers['tokens/v2/search'] = lambda url: [token(m) for m in url.split('query=')[1].split(',')] + [token('nobody asked')]
        want = {'px': 0.0000123, 'launches': 3, 'grads': None, 'top10': 21.5, 'dev_pct': None, 'holders': 12, 'socials': 1, 'buys': 9, 'sells': 4,
                'buy_usd': 120.5, 'sell_usd': 80.0, 'traders': 7, 'chg': -3.25, 'graduated': None, 'pool': None, 'trades': 61, 'wallets': 33, 'people': 2}
        assert LiveSource().facts(['A', 'B', 'A']) == {'A': {**want, 'dev': 'DA'}, 'B': {**want, 'dev': 'DB'}}
        assert w.asked == [f'{sources.JUPS[0]}/tokens/v2/search?query=A,B'], w.asked
        many = [f'm{i}' for i in range(230)]
        w.asked.clear()
        assert list(LiveSource().facts(many)) == many and [u.count(',') + 1 for u in w.asked] == [100, 100, 30], w.asked
        w.asked.clear()
        assert LiveSource().facts([]) == {} and not w.asked
        # nothing but the address: all unknown. A number that is none is unknown too
        sources._CACHE.clear()
        w.answers['tokens/v2/search'] = [{'id': 'A'}, {'id': 'B', 'usdPrice': 'NaN', 'holderCount': '40', 'audit': None, 'stats5m': {'numBuys': 'x', 'numTraders': 8.0}}, None, {'name': 'no id'},
                                          {'id': 'C', 'usdPrice': '0.5', 'audit': {'devMints': '7', 'devMigrations': 2.0, 'topHoldersPercentage': 'x', 'devBalancePercentage': '0.5'}}]
        s = LiveSource()
        f = s.facts(['A', 'B', 'C'])
        assert f['A'] == {**dict.fromkeys(want), 'dev': None, 'socials': 0} and len(s.errors) == 2, (f, s.errors)
        assert f['B'] == {**f['A'], 'holders': 40, 'traders': 8}, f
        assert f['C'] == {**f['A'], 'px': 0.5, 'launches': 7, 'grads': 2, 'dev_pct': 0.5} and type(f['C']['launches']) is type(f['C']['grads']) is int, f
        # it has left the curve: one of the two is enough
        sources._CACHE.clear()
        w.answers['tokens/v2/search'] = [{'id': 'A', 'graduatedPool': 'NEW', 'graduatedAt': '2026-12-31T07:26:57Z'}, {'id': 'B', 'graduatedPool': 'NEW'}, {'id': 'C', 'graduatedAt': '2026-12-31T07:26:57Z'}, {'id': 'D', 'graduatedPool': None}]
        assert [(f['graduated'], f['pool']) for f in LiveSource().facts(list('ABCD')).values()] == [(True, 'NEW'), (True, 'NEW'), (True, None), (None, None)]
        # it leaves zeros out: older trades and none of the last five minutes = nobody traded. No older trades either (a coin of this minute): it does not know yet
        for old in ({'stats1h': {'numBuys': 5}}, {'stats6h': {'numSells': 1}}, {'stats24h': {'priceChange': -40.0}}):
            sources._CACHE.clear()
            w.answers['tokens/v2/search'] = [{'id': 'A', **old}, {'id': 'B', **old, 'stats5m': {'numBuys': 2}}, {'id': 'C', 'stats1h': {}, 'stats5m': {}}]
            f = LiveSource().facts(['A', 'B', 'C'])
            assert [[f[m][k] for k in ('buys', 'sells', 'traders', 'buy_usd', 'sell_usd', 'chg')] for m in 'ABC'] == [[0, 0, 0, None, None, None], [2, *[None] * 5], [None] * 6], (old, f)
            assert [page.told(f[m]) for m in 'ABC'] == [True, True, False] and [c['mint'] for c in page.sort([make_coin(m, NOW - 300, 15) for m in 'ABC'], f)[0]] == ['C']
        # since the launch: what it leaves out is a zero, what cannot be read is unknown, and costs neither the rest of the page nor the other coins
        for day, three in (({'numBuys': 3}, [3, 0, 0]), ({'numSells': 4, 'numOrganicBuyers': 1}, [4, 0, 1]), ({'priceChange': -40.0}, [0, 0, 0]), ({'numBuys': '3', 'numSells': 2.0, 'numTraders': '5'}, [5, 5, 0]),
                           ({'numBuys': 'x', 'numSells': 2, 'numTraders': 5}, [None, 5, 0]), ({'numBuys': 2, 'numSells': None, 'numOrganicBuyers': 'NaN'}, [None, 0, None]),
                           ({}, [None] * 3), (None, [None] * 3), ('x', [None] * 3), ([1], [None] * 3), (7, [None] * 3)):
            sources._CACHE.clear()
            w.answers['tokens/v2/search'] = [token('A', stats24h=day), token('B')]
            f = LiveSource().facts(['A', 'B'])
            assert [f['A'][k] for k in ('trades', 'wallets', 'people')] == three and {**f['A'], **dict.fromkeys(('trades', 'wallets', 'people'))} == {**want, 'dev': 'DA', **dict.fromkeys(('trades', 'wallets', 'people'))}, (day, f)
            assert f['B'] == {**want, 'dev': 'DB'}
        for odd in ({}, None, 'x', {'error': 'y'}, 500, 429):
            sources._CACHE.clear(), sources._DEAD.clear()
            w.answers['tokens/v2/search'] = odd
            assert LiveSource().facts(['A']) == {}, odd


def test_the_second_billion_lies_in_one_hand():
    """31 December 2026: 13 of 30 fresh coins had 2 billion pieces and 1 billion in circulation, the rest belongs to pump.fun's selling agent. Of two of the 13 the
    page did not say how much the largest holders have; "unknown" would have let them through"""
    for circ, every, told, want in ((1e9, 2e9, None, 50), (1e9, 2e9, 47.2, 50), (1e9, 2e9, 66.0, 66), ('1000000000', '2000000000', 'x', 50), (1e9, 1e9, None, None), (1e9, 1e9, 21.5, 21.5), (9.6e8, 9.6e8, None, None),
                                    (None, 2e9, None, None), (1e9, None, 21.5, 21.5), (0, 2e9, None, None), (1e9, 0, None, None), (1.1e9, 1e9, 21.5, 21.5), (1.1e9, 1e9, None, None), (9e8, 1e9, None, 10), (9e8, 1e9, 21.5, 21.5)):
        with Web() as w:
            w.answers['tokens/v2/search'] = [token('A', circSupply=circ, totalSupply=every, audit={'devMints': 3, **({} if told is None else {'topHoldersPercentage': told})})]
            f = LiveSource().facts(['A'])['A']
            assert f['top10'] == want or None not in (f['top10'], want) and abs(f['top10'] - want) < 1e-9, (circ, every, told, f['top10'])
            c = make_coin('A', NOW - 300, 15, creator=None, socials=1)
            why = page.gate(*page.judge(c, {**said(), 'top10': f['top10']}))
            assert (why == f"ilk 10 cüzdan arzın {C.part(want or 0, True)} tutuyor") is (want is not None and want > 35) and (why is None or want > 35), (want, why)


def test_an_empty_list_of_coins_is_no_answer():
    with Web() as w:
        for said_, want in (([], None), ({'coins': []}, None), (None, None), ([{'mint': 'A', 'complete': True}], [('A', True)]), ({'coins': [{'mint': 'B'}]}, [('B', False)])):
            sources._CACHE.clear(), sources._DEAD.clear()
            w.answers['user-created-coins'] = said_
            got = LiveSource().creator_coins('DEV')
            assert (got and [(c['mint'], c['complete']) for c in got]) == want, (said_, got)


def seen(c=None, **k):
    """why the page alone refuses the coin (None: it does not)"""
    return page.gate(*page.judge({**make_coin('x', NOW - 300, 15, creator=None, socials=1), **(c or {})}, said(**k)))


def test_the_page_alone_refuses_what_cannot_pass():
    weak = 'alım baskısı yetersiz'
    assert seen() is None
    for good, bad, why in (({'buys': C.TAPE_MIN_BUYS}, {'buys': C.TAPE_MIN_BUYS - 1}, weak),
                           ({'traders': C.TAPE_MIN_BUYERS}, {'traders': C.TAPE_MIN_BUYERS - 1}, weak),
                           ({'buy_usd': 550.0, 'sell_usd': 450.0}, {'buy_usd': 549.0, 'sell_usd': 451.0}, weak),
                           ({'sell_usd': None}, {'buy_usd': None}, weak),                                    # one side left out is a zero
                           ({'buy_usd': None, 'sell_usd': None}, {'buys': None}, weak),                      # both left out: nobody tells, the trade list will
                           ({'launches': 11}, {'launches': 12}, 'seri coin çıkaran cüzdan (11 önceki coin)'),
                           ({'top10': 35.0}, {'top10': 36.0}, "ilk 10 cüzdan arzın %36'sını tutuyor"),
                           ({'launches': 4, 'dev_pct': 10.5}, {'launches': 4, 'dev_pct': 10.5, 'top10': 25.5}, 'rug riski yüksek (60/100)'),
                           ({'launches': 4, 'dev_pct': 10.5, 'top10': 25.5, 'grads': 1}, {'launches': 4, 'dev_pct': 10.5, 'top10': 25.5, 'grads': 0}, 'rug riski yüksek (60/100)'),
                           ({'launches': 3, 'dev_pct': 10.5, 'top10': 25.5}, {'launches': 12, 'buys': 0}, 'seri coin çıkaran cüzdan (11 önceki coin)')):
        assert seen(**good) is None, (good, seen(**good))
        assert seen(**bad) == why, (bad, seen(**bad))
    assert seen({'socials': 0}, launches=4, dev_pct=10.5) is None and seen({'socials': 0}, launches=4, dev_pct=10.5, top10=25.5) == 'rug riski yüksek (70/100)'
    assert seen(launches=None, top10=None, holders=None, dev=None) is None                                    # unknown is not bad: the full check has its own answer to it


def test_what_the_first_hand_sources_say_comes_first():
    c = make_coin('x', NOW - 300, 15)
    trs = [{'t': NOW - 299, 'buy': True, 'sol': 1, 'tokens': 3e7, 'user': 'DEV', 'sig': '0'}] + \
          [{'t': NOW - 200 + i, 'buy': True, 'sol': 0.5, 'tokens': 1e7, 'user': f'u{i}', 'sig': str(i)} for i in range(12)]
    look = lambda hist=None, hold=None, trs=trs, **k: check.analyze(c, trs, hist, hold, said(**k))        # noqa: E731
    # past coins: the wallet's own list, else the page, else unknown
    assert look([], launches=900)['prior'] == 0
    assert look([{'mint': 'x'}], launches=900)['prior'] == 0 and look(launches=900)['prior'] == 899 and look(launches=900)['reject'].startswith('seri')
    r = look(launches=None)
    assert r['prior'] is None and 'geliştirici geçmişi okunamadı' in r['flags'] and look(launches=1)['flags'][0] == 'geliştiricinin ilk coini' and look(launches=0)['prior'] == 0
    assert look(launches=5, grads=2)['flags'][0] == '4 önceki coin, 2 tanesi mezun' and look(launches=5)['risk'] - look(launches=5, grads=2)['risk'] == 15
    assert look(launches=3)['flags'][0] == '2 önceki coin, 0 tanesi mezun'
    # the ten largest holders: the chain, else the page, else an estimate from the trades
    chain = [{'address': 'curve', 'amount': 7e8}] + [{'address': f'h{i}', 'amount': 1e7} for i in range(10)]
    assert look(hold=chain, top10=80)['top10'] == 10 and look(top10=30)['top10'] == 30 and look(top10=30)['flags'][1] == 'ilk 10 cüzdan %30'
    r = look(top10=None)
    assert r['top10'] == 12 and 'ilk 10 cüzdan %12 (işlemlerden tahmin)' in r['flags']                     # 3% + nine times 1%
    r = look(top10=None, trs=trs[5:])
    assert r['top10'] is None and 'sahip dağılımı okunamadı' in r['flags'] and r['risk'] == look(trs=trs[5:])['risk'] + 10
    # what the developer holds: the page, else his trades in the list
    assert look()['dev_pct'] == 3 and look(dev_pct=12.0)['dev_pct'] == 12 and look(dev_pct=12.0)['risk'] == look()['risk'] + 20 and look(dev_pct=0.0)['dev_pct'] == 0
    assert check.analyze(c, trs, None, None) == check.analyze(c, trs, None, None, {}) == check.analyze(c, trs, None, None, None)


def fresh(n, **k):
    """n coins as GeckoTerminal lists them (no developer, no socials), the first ones worth more: they come first in the Scout's order"""
    return {f'c{i}': {**make_coin(f'c{i}', NOW - 300, 24 - i, creator=None, socials=None), 'src': 'geckoterminal', 'pool': f'P{i}', **k} for i in range(n)}


class Poor(FakeSource):
    """no more than the real sources tell a server: nobody lists the coins of a developer, nobody the holders, and the page of one coin (DexScreener) has no price"""
    def coin(self, mint): return {**self.coins[mint], **NO_PRICE, 'src': 'dexscreener'} if mint in self.coins else None
    def creator_coins(self, creator): return None
    def top_holders(self, mint): return None


FLOW = buys(NOW, 14) + buys(NOW, 3, sol=2, start=40) + buys(NOW, 2, sol=0.2, start=60, buy=False)


def listed(src):
    """whose trade lists were asked for"""
    asked = []
    src.trades = lambda coin: asked.append(coin['mint']) or FLOW
    return asked


def test_the_trade_lists_go_to_the_coins_that_can_pass():
    src = Poor()
    src.coins = fresh(9, age=0)
    src.pages = {'c0': said(launches=700, traders=30), 'c1': said(buys=3, traders=4), 'c2': said(top10=60, traders=9), 'c3': said(), 'c5': said(sells=90, sell_usd=9000.0, traders=50),
                 'c6': said(), 'c8': said(buys=None, sells=None, traders=None)}                                 # c4 and c7: Jupiter does not know them · c8: nothing about trades
    asked = listed(src)
    st, view = tick(None, src, NOW)
    assert sorted(asked) == ['c3', 'c4', 'c6'] and set(st['seen']) == {'c3', 'c4', 'c6'}, asked                # the two that fit, then the best unknown one
    assert src.paged[0] == [f'c{i}' for i in range(9)] and len(src.paged) == 1, src.paged
    sc = view['scout']
    assert (sc['listed'], sc['passed'], sc['read'], sc['fit'], sc['dropped']) == (9, 9, 6, 2, {}), sc
    assert [(c['mint'], c.get('page'), c['brain']['action']) for c in view['cands']] == [('c3', None, 'BUY'), ('c6', None, 'BUY'), ('c4', None, 'BUY'), ('c5', True, 'PASS'), ('c0', True, 'PASS')], view['cands']
    five, zero = view['cands'][3:]
    assert five['brain']['gate'] == 'alım baskısı yetersiz' and five['brain']['score'] is None and five['brain']['thoughts'] == [
        'Gördüğüm: 20 alış / 90 satış (son 5 dk), alış payı %7; 50 cüzdan işlem yapmış; fiyat 5 dk: +%4', 'Kontrol: geliştiricinin ilk coini; ilk 10 cüzdan %20', 'Karar: PAS · alım baskısı yetersiz'], five
    assert zero['brain']['gate'] == 'seri coin çıkaran cüzdan (699 önceki coin)' and zero['check']['prior'] == 699
    # refused by the page is not "looked at a moment ago": half a minute later its new numbers count
    asked.clear()
    src.pages['c5'] = said()
    st['positions'], st['cash'] = [], 15.0
    st, view = tick(st, src, NOW + 30)
    assert asked[0] == 'c5' and sorted(asked) == ['c5', 'c7', 'c8'] and view['scout']['dropped'] == {'az önce incelendi': 3}, (asked, view['scout'])


def test_nothing_fits_nothing_is_asked():
    src = Poor()
    src.coins = fresh(7)
    src.pages = {m: said(launches=50, traders=i) for i, m in enumerate(src.coins)}
    asked = listed(src)
    st, view = tick(None, src, NOW)
    assert not asked and not st['seen'] and not st['positions'] and view['scout']['fit'] == 0 and view['scout']['read'] == 7 and view['again'] is False
    assert [c['mint'] for c in view['cands']] == ['c6', 'c5', 'c4', 'c3', 'c2'] and len(view['cands']) == C.SHOW_N, 'the most traded ones first'


def test_a_silent_jupiter_changes_nothing():
    src, also = market(), market()
    also.facts = lambda mints: {}
    for s in (src, also):
        s.coins.update(fresh(2))
        s.trs.update(c0=FLOW, c1=FLOW)
    a, b = tick(None, src, NOW), tick(None, also, NOW)
    assert a == b and [c['mint'] for c in a[1]['cands']] == ['good', 'bad', 'c0'] and a[1]['scout']['read'] == a[1]['scout']['fit'] == 0


def test_the_price_of_the_page_counts():
    px = lambda sol: curve.spot_price_sol(*(lambda c: (c['v_sol'], c['v_tok']))(make_coin('x', NOW, sol))) * SOL       # noqa: E731
    now = {'src': 'geckoterminal', 'price_usd': 1.0}
    up, down = {**make_coin('up', NOW - 300, 1), **now}, {**make_coin('down', NOW - 300, 20), **now}                      # what the list says: 30 and 78 SOL
    facts = {'up': said(px=px(15), socials=2), 'down': said(px=px(1))}
    cs, drop = scout.scan([up, down], NOW, {}, SOL, facts)
    assert [c['mint'] for c in cs] == ['up'] and drop == {'piyasa değeri düşük': 1}
    c, want = cs[0], make_coin('x', NOW, 15)
    assert abs(c['mcap_sol'] - want['mcap_usd'] / SOL) < 0.06 and c['price_usd'] == px(15) and c['socials'] == 2
    assert all(abs(c[k] / want[k] - 1) < 1e-6 for k in ('v_sol', 'v_tok', 'real_sol')), (c, want)
    assert [c['mint'] for c in scout.scan([up, down], NOW, {}, SOL)[0]] == ['down']                                       # without the page the list counts
    for none in (None, 0.0, -1.0):
        c = scout.of_now(down, said(px=none, socials=0), SOL)
        assert c['mcap_usd'] == down['mcap_usd'] and c['v_sol'] == down['v_sol']
    c = scout.of_now(down, said(px=1e-7), SOL)                                                                            # below the price of the launch: no curve
    assert c['v_sol'] is None and c['v_tok'] is None and c['real_sol'] is None and abs(c['mcap_usd'] - 100) < 1e-6
    c = scout.of_now({**down, 'src': 'pump.fun'}, said(px=px(1), socials=3), SOL)                                         # pump.fun's own list may be half a minute old too
    assert abs(c['v_sol'] / make_coin('x', NOW, 1)['v_sol'] - 1) < 1e-6 and c['px'] == c['price_usd'] == px(1) and c['socials'] == 3, c
    # its page knows first who has left the curve: out of the Scout, whatever the price
    for f in (said(px=px(15), graduated=True, pool='NEW'), said(px=None, graduated=True)):
        assert scout.scan([up], NOW, {}, SOL, {'up': f}) == ([], {'eğriden mezun olmuş': 1})
    c = scout.of_now(up, said(px=px(15), graduated=True, pool='NEW'), SOL)
    assert c['complete'] is True and c['pool'] == 'NEW' and c['px'] == px(15) and c['v_sol'] is None and up['complete'] is False
    assert scout.of_now({**up, 'pool': 'OLD'}, said(graduated=True), SOL)['pool'] == 'OLD' and 'px' not in scout.of_now(up, said(), SOL)


def test_only_coins_of_the_right_age_are_asked_about():
    src = Poor()
    src.coins = {**fresh(2), 'young': make_coin('young', NOW - 20, 15), 'old': make_coin('old', NOW - 4000, 15), 'out': {**make_coin('out', NOW - 300, 15), 'complete': True},
                 'when': {**make_coin('when', NOW, 15), 'created': None}, 'cheap': make_coin('cheap', NOW - 300, 0)}
    st, view = tick(None, src, NOW)
    assert src.paged == [['c0', 'c1', 'cheap']], src.paged                                                               # the price of a cheap one may be old


def test_the_developer_of_the_page_is_watched():
    src = Poor()
    src.coins = fresh(1)
    src.pages = {'c0': said(dev='BOSS', px=worth(src.coins['c0']))}
    first = {'t': NOW - 299, 'buy': True, 'sol': 1, 'tokens': 3e6, 'user': 'FIRST', 'sig': 'f'}                          # the first buyer would have been the guess
    src.trs = {'c0': [first] + FLOW}
    st, view = tick(None, src, NOW)
    p = st['positions'][0]
    assert p['creator'] == 'BOSS' and p['prior'] == 0 and p['top10'] == 20 and not any('tahmin' in f for f in view['cands'][0]['check']['flags']), (p, view['cands'][0]['check'])
    src.trs['c0'] = [first] + FLOW + [{'t': NOW + 10, 'buy': False, 'sol': 1, 'tokens': 1e6, 'user': 'FIRST', 'sig': 'g'}]
    st, _ = tick(st, src, NOW + 30)
    assert len(st['positions']) == 1
    src.trs['c0'] = src.trs['c0'] + [{'t': NOW + 40, 'buy': False, 'sol': 1, 'tokens': 1e6, 'user': 'BOSS', 'sig': 'h'}]
    st, _ = tick(st, src, NOW + 60)
    assert not st['positions'] and st['closed'][0]['why'] == 'geliştirici sattı' and st['closed'][0]['prior'] == 0 and st['closed'][0]['top10'] == 20
    # he sold before we came: no buy
    src = Poor()
    src.coins, src.pages = fresh(1), {'c0': said(dev='U3')}
    src.trs = {'c0': FLOW + buys(NOW, 1, users='U3', buy=False)}
    st, view = tick(None, src, NOW)
    assert not st['positions'] and view['cands'][0]['brain']['gate'] == 'geliştirici satıyor'


def test_socials_from_whoever_knows_them():
    for listed_, shown, jup, want in ((None, 0, 2, False), (None, 2, 0, False), (None, 0, 0, True), (None, None, 1, False), (0, 0, 0, True), (3, 0, 0, False)):
        src = Poor()
        src.coins, src.pages, src.trs = fresh(1, socials=listed_), {'c0': said(socials=jup)}, {'c0': FLOW}
        src.coin = lambda mint, shown=shown: {**src.coins[mint], 'socials': shown}
        _, view = tick(None, src, NOW)
        assert ('sosyal hesap yok' in view['cands'][0]['check']['flags']) is want, (listed_, shown, jup, view['cands'][0]['check'])


def test_a_mistake_in_one_page_does_not_cost_the_exits():
    src = market()
    st, _ = tick(None, src, NOW)
    move(src.coins['good'], -8)
    src.pages = {'bad': {'px': 1.0}}                                                                                     # a page without its fields
    src.coins['bad']['created'] = NOW - 100
    st['seen'] = {}
    st, view = tick(st, src, NOW + 60)
    assert not st['positions'] and view['broke'].startswith('KeyError') and view['stats']['trades'] == 1
