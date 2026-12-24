"""What happens when a source does not answer: nothing may be sold on missing data, and nothing that happened meanwhile may be lost."""
from pumpbot import config as C, exit as ex
from pumpbot.pipeline import tick
from .fake import SOL, move
from .test_pipeline import NOW, market


def opened():
    """one open position in 'good', bought at NOW"""
    src = market()
    del src.coins['bad']
    st, _ = tick(None, src, NOW)
    assert len(st['positions']) == 1
    return src, st, st['positions'][0]


def candle(t, o, h, l, c):
    return {'t': t, 'o': o, 'h': h, 'l': l, 'c': c, 'v': 1}


def blind(src):
    """no source answers for this coin any more; returns what it takes to bring it back"""
    kept = (src.coins, src.trs, src.ks)
    src.coins, src.trs, src.ks = {}, {}, {}
    return kept


def test_a_stop_inside_an_outage_is_found_when_the_data_come_back():
    src, st, p = opened()
    e, kept = p['entry'], blind(src)
    for s in range(20, 160, 20):
        st, _ = tick(st, src, NOW + s)
        assert len(st['positions']) == 1                        # an outage alone closes nothing
    src.coins, src.trs, _ = kept
    src.ks = {'good': [candle(NOW + 60, e, e, e * 0.7, e * 0.95), candle(NOW + 120, e * 0.95, e, e * 0.95, e)]}
    st, _ = tick(st, src, NOW + 160)
    assert not st['positions'] and 'zarar durdur' in st['closed'][0]['why']
    assert 0.77 < st['closed'][0]['mult'] < 0.82                # sold at the stop, not at today's price


def test_a_developer_sale_inside_an_outage_of_the_trade_list_is_found():
    src, st, p = opened()
    trs = src.trs['good']
    src.trs = {}                                                # the trade list is silent, the price is known
    for s in range(20, 100, 20):
        st, _ = tick(st, src, NOW + s)
        assert len(st['positions']) == 1
    src.trs = {'good': trs + [{'t': NOW + 40, 'buy': False, 'sol': 1, 'tokens': 1e6, 'user': 'DEV', 'sig': 'x'}]}
    st, _ = tick(st, src, NOW + 100)
    assert not st['positions'] and st['closed'][0]['why'] == 'geliştirici sattı'


def test_old_reserves_are_not_a_price():
    src, st, p = opened()
    e = p['entry']
    src.coins = {}                                              # the coin page is silent, the candles still come
    src.ks = {'good': [candle(NOW + 60, e, e * 1.2, e, e * 1.2)]}
    st, _ = tick(st, src, NOW + 80)
    assert abs(st['positions'][0]['last_px'] / e - 1.2) < 1e-9
    src.ks = {}
    st, _ = tick(st, src, NOW + 100)
    assert abs(st['positions'][0]['last_px'] / e - 1.2) < 1e-9 and st['positions'][0]['blind']['n'] == 1    # unknown: the last seen price stays


def test_no_trade_list_is_not_fading_buyers():
    src, st, p = opened()
    move(src.coins['good'], -2.1)                               # about −11%: below the early stop, above the full stop
    src.trs = {}
    st, _ = tick(st, src, NOW + 30)
    cur = st['positions'][0]['last_px'] / p['entry'] - 1
    assert C.HARD_SL < cur <= C.EARLY_SL, cur
    src.trs = {'good': [{'t': NOW + 20 + i, 'buy': i > 7, 'sol': 1, 'tokens': 3e7, 'user': f'V{i}', 'sig': str(i)} for i in range(10)]}
    st, _ = tick(st, src, NOW + 50)                             # with the list: 8 sales against 2 buys
    assert not st['positions'] and 'erken stop' in st['closed'][0]['why']


def test_an_outage_never_books_a_total_loss():
    src, st, p = opened()
    paid = p['cost']
    kept = blind(src)
    s = 0
    while s < C.NO_DATA_S:                                      # up to ten minutes without any answer: wait
        s += 20
        st, _ = tick(st, src, NOW + s)
        assert len(st['positions']) == 1 or s >= C.NO_DATA_S, s
    for _ in range(3):
        s += 20
        st, _ = tick(st, src, NOW + s)
    rec = st['closed'][0]
    assert 'fiyat verisi yok' in rec['why'] and 0.85 < rec['mult'] < 0.95, rec      # the last seen price less the higher costs
    assert abs(st['cash'] - (15 - paid + rec['got'])) < 1e-3
    assert kept


def test_one_silent_reading_after_a_long_pause_closes_nothing():
    src, st, p = opened()
    kept = blind(src)
    st, _ = tick(st, src, NOW + 20)                             # the panel is closed here …
    st, _ = tick(st, src, NOW + 1200)                           # … and opened again 20 minutes later, still silent
    assert len(st['positions']) == 1
    src.coins, src.trs, src.ks = kept
    st, _ = tick(st, src, NOW + 1220)
    assert 'blind' not in (st['positions'] or [{}])[0] and st['closed'][0]['why'].startswith('süre doldu')


def test_a_running_candle_is_judged_once():
    """the low before the target was hit must not trigger the higher stop at the next check, a new low must"""
    p = {'entry': 1.0, 'tp1': False, 'peak': 1.0, 'opened': NOW - 300, 'last_check': NOW - 60, 'creator': 'DEV', 'tokens': 10}
    a = ex.evaluate(p, [candle(NOW, 1, 1.6, 0.97, 1.55)], [], None, 1.55, NOW + 20)
    assert [x['type'] for x in a] == ['partial'] and p['tp1']
    a = ex.evaluate(p, [candle(NOW, 1, 1.6, 0.97, 1.5)], [], None, 1.5, NOW + 40)
    assert a == [], a                                           # 0.97 is old news
    a = ex.evaluate(p, [candle(NOW, 1, 1.6, 0.9, 1.45)], [], None, 1.45, NOW + 58)
    assert a and a[0]['why'] == 'iz süren stop' and abs(a[0]['px'] - 1.28) < 1e-9     # a new low: sold at the stop (20% below 1.6)


def test_late_trades_of_a_finished_candle_still_count():
    p = {'entry': 1.0, 'tp1': False, 'peak': 1.0, 'opened': NOW - 10, 'last_check': NOW - 10, 'creator': 'DEV', 'tokens': 10}
    assert ex.evaluate(p, [candle(NOW, 1, 1.05, 0.95, 1.0)], [], None, 1.0, NOW + 62) == []
    p['last_check'] = NOW + 62
    a = ex.evaluate(p, [candle(NOW, 1, 1.05, 0.8, 1.0), candle(NOW + 60, 1, 1.02, 0.99, 1.0)], [], None, 1.0, NOW + 82)
    assert a and abs(a[0]['px'] - 0.82) < 1e-9


def test_an_unknown_seller_is_not_the_unknown_developer():
    p = {'entry': 1.0, 'tp1': False, 'peak': 1.0, 'opened': NOW - 30, 'last_check': NOW - 30, 'creator': None, 'tokens': 10}
    assert ex.evaluate(p, [], [{'t': NOW, 'buy': False, 'user': None}], None, 1.0, NOW) == []


if __name__ == '__main__':
    assert SOL
