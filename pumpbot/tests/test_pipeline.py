from pumpbot.pipeline import tick, new_state
from .fake import FakeSource, make_coin, buys, move

NOW = 1_800_000_000.0


def market():
    src = FakeSource()
    good = make_coin('good', NOW - 300, 15)
    bad = make_coin('bad', NOW - 300, 15, creator='SERIAL')
    src.coins = {'good': good, 'bad': bad}
    flow = buys(NOW, 14) + buys(NOW, 3, sol=2, start=40) + buys(NOW, 2, sol=0.2, start=60, buy=False)
    src.trs = {'good': flow, 'bad': flow}
    src.hist = {'DEV': [{'mint': 'good'}], 'SERIAL': [{'mint': f'm{i}'} for i in range(20)]}
    return src


def test_full_cycle_buy_take_profit_trail_out():
    src = market()
    st, view = tick(None, src, NOW)
    by = {c['mint']: c for c in view['cands']}
    assert by['good']['brain']['action'] == 'BUY' and by['bad']['brain']['action'] == 'PASS'
    assert len(st['positions']) == 1 and st['positions'][0]['mint'] == 'good'
    assert 14.9 < st['cash'] + st['positions'][0]['cost'] < 15.01

    move(src.coins['good'], 30)                          # +~2x: take half off
    st, _ = tick(st, src, NOW + 60)
    p = st['positions'][0]
    assert p['tp1'] and p['got'] > p['cost'] * 0.6
    assert any(e['k'] == 'KISMİ' for e in st['log'])

    move(src.coins['good'], -25)                          # dump: trailing stop closes the rest
    st, view = tick(st, src, NOW + 120)
    assert not st['positions'] and st['closed'][0]['why'] == 'iz süren stop'
    s = view['stats']
    assert s['trades'] == 1 and s['wins'] == 1 and s['win_rate'] == 100 and s['multiple'] > 1
    assert 'good' in st['seen'] and 'bad' in st['seen']   # not studied again


def test_a_coin_in_hand_is_not_bought_again():
    """a coin that goes on rising is held for up to 45 minutes, and after four of them the Scout would look at it again"""
    src = market()
    st, _ = tick(None, src, NOW)
    move(src.coins['good'], 3.5)                          # +15%: high enough to stay after five minutes, too low for the target
    src.trs['good'] = buys(NOW + 400, 20)
    for s in (250, 310, 600):
        st, view = tick(st, src, NOW + s)
        assert [p['mint'] for p in st['positions']] == ['good'] and st['tot']['n'] == 0 and 'good' not in [c['mint'] for c in view['cands']], (s, st['log'])
        assert view['scout']['dropped']['az önce incelendi'] >= 1, view['scout']


def test_hard_stop_loss_and_state_roundtrip():
    import json
    src = market()
    st, _ = tick(None, src, NOW)
    st = json.loads(json.dumps(st))                        # the panel stores it as JSON
    move(src.coins['good'], -6)
    st, view = tick(st, src, NOW + 30)
    assert not st['positions'] and 'zarar durdur' in st['closed'][0]['why']
    assert view['stats']['win_rate'] == 0 and view['stats']['multiple'] < 1


def test_no_sol_price_is_harmless():
    class Dead(FakeSource):
        def sol_usd(self): return None
    st, view = tick(new_state(NOW), Dead(), NOW)
    assert view['errors'][0] == 'SOL fiyatı alınamadı' and st['cash'] == 15


def test_missing_trades_waits_and_retries():
    src = market()
    src.trs = {}
    st, view = tick(None, src, NOW)
    assert view['cands'] and all(c['brain']['action'] == 'WAIT' for c in view['cands'])
    assert not st['positions'] and 'good' not in st['seen']
    src.trs = {'good': market().trs['good']}
    st, view = tick(st, src, NOW + 20)
    assert any(c['mint'] == 'good' and c['tape'] for c in view['cands'])


def test_livestream_label_follows_the_trade():
    from pumpbot.sources import norm_pump_coin
    c = norm_pump_coin({'mint': 'x', 'is_currently_live': True, 'num_participants': 80, 'usd_market_cap': 9000}, 150.0)
    assert c['live'] == 80 and norm_pump_coin({'mint': 'y'}, 150.0)['live'] is None
    src = market()
    src.coins['good']['live'] = 80
    st, _ = tick(None, src, NOW)
    assert st['positions'] and st['positions'][0]['live'] == 80
    move(src.coins['good'], -6)
    st, view = tick(st, src, NOW + 30)
    assert st['closed'][0]['live'] == 80
    g = view['stats']['groups']
    assert g['📺 canlı yayınlı']['trades'] == 1 and g['yayınsız']['trades'] == 0


def test_curve_fill_label_and_groups():
    from pumpbot.pipeline import fill_of
    from pumpbot import curve
    c = {'real_sol': 42.5 * curve.LAMPORTS}
    assert fill_of(c, 150.0) == 50.0
    v = curve.INIT_V_SOL + 42.5 * curve.LAMPORTS
    mc = curve.mcap_sol(v, curve.INIT_V_SOL * curve.INIT_V_TOK // v) * 150.0
    assert abs(fill_of({'mcap_usd': mc}, 150.0) - 50.0) < 0.2
    src = market()
    st, _ = tick(None, src, NOW)
    assert st['positions'][0]['fill'] is not None
    move(src.coins['good'], -6)
    st, view = tick(st, src, NOW + 30)
    g = view['stats']['groups']
    assert sum(x['trades'] for k, x in g.items() if k.startswith('eğri')) == 1 and g['yayınsız']['trades'] == 1
