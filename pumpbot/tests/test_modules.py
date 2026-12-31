from pumpbot import curve, scout, tape, check, brain, risk, route, exit as ex, config as C
from pumpbot.pipeline import new_state
from .fake import make_coin, buys, move, SOL

NOW = 1_800_000_000.0


def test_curve_genesis_impact_and_roundtrip():
    imp = curve.buy_impact(curve.INIT_V_SOL, curve.INIT_V_TOK, curve.LAMPORTS)
    assert 0.03 < imp < 0.04                                   # ~3.3% for 1 SOL at launch
    tok = curve.buy_tokens(curve.INIT_V_SOL, curve.INIT_V_TOK, curve.LAMPORTS)
    v_sol, v_tok = curve.INIT_V_SOL + curve.LAMPORTS, curve.INIT_V_TOK - tok
    back = curve.sell_sol(v_sol, v_tok, tok)
    assert curve.LAMPORTS - 10 <= back <= curve.LAMPORTS       # the curve itself returns the SOL (fees are outside)
    assert abs(curve.mcap_sol(curve.INIT_V_SOL, curve.INIT_V_TOK) - 27.96) < 0.1


def test_scout_filters_and_ranks():
    good = make_coin('good', NOW - 300, sol_bought=15)
    young = make_coin('young', NOW - 10, sol_bought=15)
    old = make_coin('old', NOW - 2 * 3600, sol_bought=15)
    tiny = make_coin('tiny', NOW - 300, sol_bought=0)
    cands, drop = scout.scan([good, young, old, tiny], NOW, {}, 150.0)
    assert [c['mint'] for c in cands] == ['good']
    assert drop == {'çok yeni': 1, 'çok eski': 1, 'piyasa değeri düşük': 1}
    assert scout.scan([good], NOW, {'good': NOW}, 150.0)[0] == []


def test_tape_strong_vs_weak_and_dev_sell():
    strong = buys(NOW, 12) + buys(NOW, 2, sol=0.3, start=50, buy=False) + buys(NOW, 2, sol=2, start=80)
    t = tape.analyze(strong, [], NOW)
    assert t['ok'] and t['buyers'] == 14 and t['big'] == 2 and t['score'] > 50
    weak = buys(NOW, 3) + buys(NOW, 6, start=10, buy=False)
    assert not tape.analyze(weak, [], NOW)['ok']
    assert tape.analyze(strong + buys(NOW, 1, users='DEV', buy=False), [], NOW, 'DEV')['dev_sold']


def test_check_rejects_serial_launcher_snipers_and_whales():
    c = make_coin('x', NOW - 300, 15)
    clean = check.analyze(c, buys(NOW, 5), [{'mint': 'x'}], [{'amount': 7e8}] + [{'amount': 1e7}] * 10)
    assert clean['ok'] and clean['risk'] < 30
    serial = check.analyze(c, [], [{'mint': f'm{i}', 'complete': False} for i in range(15)], None)
    assert not serial['ok'] and 'seri' in serial['reject']
    early = [{'t': c['created'] + 1, 'buy': True, 'sol': 3, 'tokens': 4e7, 'user': f'S{i}', 'sig': ''} for i in range(5)]
    sn = check.analyze(c, early, [], None)
    assert not sn['ok'] and 'nişancı' in sn['reject']
    whales = check.analyze(c, [], [], [{'amount': 7e8}] + [{'amount': 5e7}] * 10)
    assert not whales['ok'] and 'ilk 10' in whales['reject']
    dev = check.analyze(c, [{'t': NOW, 'buy': False, 'sol': 1, 'tokens': 1e6, 'user': 'DEV', 'sig': ''}], [], None)
    assert dev['dev_sold'] and 'geliştirici satmış' in dev['flags']


def test_brain_buys_good_and_explains_pass():
    t = {'ok': True, 'score': 80, 'dev_sold': False, 'mom3': 0.1, 'why': ['iyi']}
    k = {'ok': True, 'risk': 10, 'reject': None, 'dev_sold': False, 'flags': []}
    d = brain.decide({}, t, k)
    assert d['action'] == 'BUY' and d['score'] == 84 and d['thoughts'][-1].startswith('Karar: AL')
    d2 = brain.decide({}, {**t, 'mom3': -0.3}, k)
    assert d2['action'] == 'PASS' and 'düşüyor' in d2['gate']


def test_risk_sizing_and_blocks():
    st = new_state(NOW)
    st['day'] = {'d': 'x', 'eq': 15}
    assert risk.size(st, 15, 0.5) == 1.8 and risk.size(st, 15, 0.9) == 2.7
    assert risk.blocked(st, 15) is None
    assert 'günlük' in risk.blocked(st, 9.5)
    st['positions'] = [{}] * C.MAX_OPEN
    assert 'açık pozisyon' in risk.blocked(st, 15)


def test_route_buy_sell_costs():
    c = make_coin('r', NOW, 10)
    f = route.buy(c, 2.0, SOL)
    assert f['venue'] == 'pump.fun eğrisi' and f['tokens'] > 0
    back = route.sell(c, f['tokens'], SOL)['usd']        # instant round trip: fees + latency, no profit
    assert 1.8 < back < 1.95
    move(c, 20)                                            # price runs up
    assert route.sell(c, f['tokens'], SOL)['usd'] > 3


def _pos(entry=1.0, opened=NOW - 30):
    return {'entry': entry, 'tp1': False, 'peak': entry, 'opened': opened, 'creator': 'DEV', 'tokens': 10}


def test_exit_rules():
    k = lambda t, o, h, l, c: {'t': t, 'o': o, 'h': h, 'l': l, 'c': c, 'v': 1}
    p = _pos(opened=NOW - 300)
    a = ex.evaluate(p, [k(NOW - 240, 1, 1.05, 0.7, 0.9)], [], None, 0.9, NOW)
    assert a[0]['type'] == 'close' and abs(a[0]['px'] - 0.82) < 1e-9            # stop hit inside the candle, price came back: filled at −18%
    for o, c, px in ((1, 0.75, 0.75), (0.6, 0.9, 0.6), (0.6, 0.02, 0.02)):      # fell through it: nobody gets out at −18% on the way down
        a = ex.evaluate(_pos(opened=NOW - 300), [k(NOW - 240, o, 1.05, 0.01, c)], [], None, c, NOW)
        assert a[0]['type'] == 'close' and abs(a[0]['px'] - px) < 1e-9, (o, c, a)
    p = _pos(opened=NOW - 300)
    a = ex.evaluate(p, [k(NOW - 240, 1, 1.7, 1.0, 1.65)], [], None, 1.65, NOW)
    assert a[0]['type'] == 'partial' and p['tp1'] and p['peak'] == 1.7
    a = ex.evaluate(p, [], [], None, 1.2, NOW)                         # 1.7 → 1.2 is −29% from the peak
    assert a[0]['why'] == 'iz süren stop'
    p = _pos(opened=NOW - 60)
    a = ex.evaluate(p, [], [], {'share': 0.3}, 0.88, NOW)
    assert 'erken stop' in a[0]['why']
    a = ex.evaluate(_pos(), [], [{'t': NOW, 'buy': False, 'user': 'DEV'}], None, 1.1, NOW)
    assert a[0]['why'] == 'geliştirici sattı'
    a = ex.evaluate(_pos(opened=NOW - C.TIME_STOP_S - 5), [], [], None, 1.05, NOW)
    assert 'süre doldu' in a[0]['why']


def aloud(n):
    """the endings of a share from the words themselves: the last vowel of the last word decides (49 → dokuz → 'u, 'unu). Second version of config.part"""
    ones, tens = 'sıfır bir iki üç dört beş altı yedi sekiz dokuz'.split(), 'on yirmi otuz kırk elli altmış yetmiş seksen doksan'.split()
    w = ones[n % 10] if n % 10 or not n else tens[n % 100 // 10 - 1] if n % 100 else 'yüz'
    v = {'a': 'ı', 'ı': 'ı', 'e': 'i', 'i': 'i', 'o': 'u', 'u': 'u', 'ö': 'ü', 'ü': 'ü'}[[c for c in w if c in 'aeıioöuü'][-1]]
    e = ('s' if w[-1] in 'aeıioöuü' else '') + v
    return e, f'{e}n{v}'


def test_the_ending_of_a_share():
    assert [aloud(n) for n in (0, 6, 14, 30, 49, 50, 80, 100)] == [('ı', 'ını'), ('sı', 'sını'), ('ü', 'ünü'), ('u', 'unu'), ('u', 'unu'), ('si', 'sini'), ('i', 'ini'), ('ü', 'ünü')]
    for n in range(1000):
        assert (C.part(n), C.part(n, True)) == tuple(f"%{n}'{e}" for e in aloud(n)), n
    assert C.part(48.67, True) == "%49'unu" and C.part(79.6) == "%80'i" and C.part(0.2, True) == "%0'ını"
    c = make_coin('x', NOW - 300, 15)
    early = lambda tokens, sold=0: [{'t': c['created'] + 1 + i % 2, 'buy': True, 'sol': 3, 'tokens': tokens, 'user': f'S{i}', 'sig': ''} for i in range(10)] + \
        [{'t': c['created'] + 60, 'buy': False, 'sol': 1, 'tokens': 1e5, 'user': f'S{i}', 'sig': ''} for i in range(sold)]        # noqa: E731
    assert check.analyze(c, early(4.9e7), [], None)['reject'] == "ilk 3 sn keskin nişancılar arzın %49'unu aldı"
    assert check.analyze(c, early(1e6, 9), [], None)['reject'] == "ilk alıcıların %90'ı satmış (onların çıkışı)"
    assert "ilk alıcıların %40'ı satmış" in check.analyze(c, early(1e6, 4), [], None)['flags']
    assert "geliştirici arzın %14'ünü tutuyor" in check.analyze(c, [], [], None, {'dev_pct': 14.4})['flags']
    assert check.analyze(c, [], [], None, {'top10': 56.3})['reject'] == "ilk 10 cüzdan arzın %56'sını tutuyor"


def test_a_sign_stands_before_the_percent():
    assert [C.pct(x) for x in (0.07, -0.18, 0.004, -0.004, 0, -1, 2.5)] == ['+%7', '−%18', '%0', '%0', '%0', '−%100', '+%250']
