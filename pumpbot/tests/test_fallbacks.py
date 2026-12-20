"""The data paths used when pump.fun's own API is down: price-only coins, trade-only K-line, guessed dev, estimated holders."""
from pumpbot import curve, check, scout, config as C
from pumpbot.sources import candles_from_trades

NOW = 1_800_000_000


def test_curve_state_from_price_roundtrip():
    v_sol = curve.INIT_V_SOL + 25 * curve.LAMPORTS
    v_tok = curve.INIT_V_SOL * curve.INIT_V_TOK // v_sol
    s = curve.state_from_price(curve.spot_price_sol(v_sol, v_tok))
    assert abs(s['v_sol'] - v_sol) / v_sol < 1e-6 and abs(s['real_sol'] / curve.LAMPORTS - 25) < 1e-3
    assert curve.state_from_price(None) is None
    assert curve.state_from_price(1e-12) is None          # below launch price: not a curve price


def test_candles_from_trades_ohlc():
    trs = [{'t': NOW, 'buy': True, 'sol': 1, 'tokens': 1e7, 'user': 'a'},
           {'t': NOW + 20, 'buy': True, 'sol': 1, 'tokens': 0.5e7, 'user': 'b'},
           {'t': NOW + 70, 'buy': False, 'sol': 1, 'tokens': 0.8e7, 'user': 'a'}]
    ks = candles_from_trades(trs, 100.0)
    near = lambda a, b: abs(a - b) < 1e-12
    assert len(ks) == 2 and near(ks[0]['o'], 1e-5) and near(ks[0]['h'], 2e-5) and near(ks[0]['c'], 2e-5)
    assert near(ks[1]['o'], 1.25e-5) and near(ks[1]['c'], 1.25e-5) and ks[0]['v'] == 200


def test_guess_creator_and_estimated_holders():
    coin = {'mint': 'm', 'created': NOW, 'socials': None}
    trs = [{'t': NOW + 1, 'buy': True, 'sol': 2, 'tokens': 6e7, 'user': 'DEV'}] + \
          [{'t': NOW + 30 + i, 'buy': True, 'sol': 0.3, 'tokens': 9e6, 'user': f'u{i}'} for i in range(12)]
    assert check.guess_creator(coin, trs) == 'DEV'
    assert check.guess_creator(coin, trs[1:]) is None                     # list starts late: no guess
    c2 = {**coin, 'creator': 'DEV', 'creator_guess': True}
    r = check.analyze(c2, trs, None, None)
    assert r['top10'] is not None and r['dev_pct'] == 6.0
    assert any('tahmin' in f for f in r['flags']) and not any('sosyal' in f for f in r['flags'])
    whale = trs + [{'t': NOW + 60, 'buy': True, 'sol': 20, 'tokens': 4e8, 'user': 'W'}]
    assert check.analyze(c2, whale, None, None)['reject']


def test_scout_rechecks_after_interval():
    c = {'mint': 'x', 'created': NOW - 300, 'mcap_usd': 12_000, 'socials': None}
    assert scout.scan([c], NOW, {'x': NOW - 30}, 150.0)[0] == []
    assert len(scout.scan([c], NOW, {'x': NOW - C.SCOUT_RECHECK_S - 1}, 150.0)[0]) == 1
