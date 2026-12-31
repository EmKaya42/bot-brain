"""Trades of one block stand in any order in a list. curve.in_order puts the first and the last one where they belong, so that a minute opens and closes at its own prices."""
import random
from datetime import datetime, timezone
from itertools import permutations

from pumpbot import curve, sources, tape
from pumpbot.sources import LiveSource, candles_from_trades
from .fake import SOL
from .test_pipeline import NOW
from .test_sources import Web

K = 30 * 1.073e9                      # SOL × pieces of the curve, written a second time


def walk(*states, t=NOW, block=1):
    """one trade from each state of the curve (millions of pieces left on it) to the next: fewer pieces = somebody bought"""
    return [{'t': t, 'block': block, 'buy': b < a, 'sol': round(abs(K / b - K / a) / 1e6, 9), 'tokens': abs(b - a) * 1e6, 'user': 'U', 'sig': f'{a}>{b}'} for a, b in zip(states, states[1:])]


def names(trades):
    return [t['sig'] for t in trades]


def test_the_first_and_the_last_trade_of_a_block():
    crash = walk(500, 600, 700, 800, 1000)                                  # four sales in one block, the average prices are K / (from × to)
    for mix in permutations(crash):
        got = curve.in_order(list(mix))
        assert got[0]['sig'] == '500>600' and got[-1]['sig'] == '800>1000' and sorted(names(got)) == sorted(names(crash)), names(got)
        k, = candles_from_trades(got, 1.0)
        assert [round(k[x] * 1e9, 2) for x in 'ohlc'] == [107.3, 107.3, 40.24, 40.24], k
    rise = walk(1000, 900, 700, 650)
    assert all((g := curve.in_order(list(m)))[0]['sig'] == '1000>900' and g[-1]['sig'] == '700>650' for m in permutations(rise))
    both = walk(500, 600, 550, 700, 640)                                    # sales and purchases mixed
    assert all((g := curve.in_order(list(m)))[0]['sig'] == '500>600' and g[-1]['sig'] == '700>640' for m in permutations(both))


def test_a_wallet_that_buys_and_sells_back_in_one_block():
    """the block ends where it began, so only the trade before it tells which of the two came first"""
    for start, first, last in ((500, '500>400', '400>500'), (400, '400>500', '500>400')):
        before, pair = walk(600, start), walk(500, 400, 500, block=2)
        for mix in permutations(pair):
            assert names(curve.in_order([*mix, *before])) == [f'600>{start}', first, last]
    more = walk(500, 400, 500, 620, block=2)                                # somebody else sells after the two
    for mix in permutations(more):
        got = names(curve.in_order([*mix, *walk(600, 500)]))
        assert got[:2] == ['600>500', '500>400'] and got[-1] == '500>620', got


def test_blocks_of_one_second():
    """Solana makes two or three blocks a second: the number of the block decides, then the curve"""
    a, b, c = walk(500, 600, block=11), walk(600, 580, 900, block=12), walk(900, 450, t=NOW + 1, block=9)
    want = ['500>600', '600>580', '580>900', '900>450']
    for mix in permutations(a + b + c):
        assert names(curve.in_order(list(mix))) == want
    for t in a + b + c:                                                     # no numbers told: the whole second is one chain, its ends are right all the same
        del t['block']
    for mix in permutations(a + b + c):
        got = names(curve.in_order(list(mix)))
        assert (got[0], got[2:]) == (want[0], want[2:]) and got[1] == want[1], got


def test_odd_trades():
    assert curve.in_order([]) == []
    whole = walk(500, 600, 800)
    odd = [{'t': NOW, 'block': 1, 'buy': True, 'sol': 0, 'tokens': 5.0, 'user': 'U', 'sig': 'no money'}, {'t': NOW, 'block': None, 'buy': False, 'sol': 1.0, 'tokens': 0, 'user': 'U', 'sig': 'no pieces'},
           {'t': None, 'block': 7, 'buy': True, 'sol': 1.0, 'tokens': 9.0, 'user': 'U', 'sig': 'no time'}]
    for mix in permutations(whole + odd):
        got = names(curve.in_order(list(mix)))
        assert got[0] == 'no time' and got[1] == 'no pieces' and got[2] == '500>600' and got[-1] == '600>800' and len(got) == 5, got
    assert names(curve.in_order(odd[:2])) == ['no pieces', 'no money']
    for part in ({'sol': 1.0, 'tokens': 0}, {'sol': 0, 'tokens': 5.0}):      # a trade that tells nothing about the curve does not make the chain forget where it was
        x = {'t': NOW, 'block': 2, 'buy': True, 'user': 'U', 'sig': 'part', **part}
        for mix in permutations(walk(500, 400, 500, block=3)):
            assert names(curve.in_order([*mix, x, *walk(600, 500)])) == ['600>500', 'part', '500>400', '400>500']
            assert names(curve.in_order([*mix, x, *walk(600, 500, block=2)])) == ['part', '600>500', '500>400', '400>500']
        assert names(curve.in_order([x, {**x, 'sig': 'too'}])) == ['part', 'too']
    minus = [{**walk(700, 710)[0], 'sol': -1.0}, {**walk(700, 710)[0], 'tokens': -5.0}]     # a sign that makes no sense costs its own trade, not the list
    assert (lambda g: (g[0], g[-1], len(g)))(names(curve.in_order(minus + whole))) == ('500>600', '600>800', 4)


def test_shuffled_blocks_give_the_same_candles():
    """made-up lists whose true order is known; amounts as exact as the source tells them"""
    seen = 0
    for seed in range(40):
        g, true, at, t = random.Random(seed), [], 900.0, NOW
        for block in range(120):                                            # about 13 minutes
            t += g.choice([0, 0, 1, 7, 25])
            states = [at]
            for _ in range(1 if not block else g.choice([1, 1, 2, 3, 6, 12])):
                x = states[-1]                                              # never twice the same state: then the last trade of a block would not be certain
                states.append(round(x * g.uniform(0.9 if x > 300 else 1, 1.1 if x < 950 else 1), 6))
            true += walk(*states, t=t, block=block)
            at = states[-1]
        told = true[:]
        g.shuffle(told)
        assert names(told) != names(true)
        right, got = candles_from_trades(true, 1.0), candles_from_trades(curve.in_order(told), 1.0)
        assert len(right) == len(got) > 5
        for a, b in zip(right, got):
            assert all(abs(a[x] / b[x] - 1) < 1e-6 for x in 'ohlcv') and a['t'] == b['t'], (seed, a, b)
        plain = candles_from_trades(told, 1.0)                              # by the second alone, as it was until 31 December 2026
        seen += sum(abs(a['c'] / b['c'] - 1) > 0.05 for a, b in zip(right, plain))
    assert seen > 50, seen


def test_the_list_of_the_source_is_put_in_order():
    """from the answer of GeckoTerminal to the candle and to the three minutes the Brain asks about"""
    def told(x):
        return {'attributes': {'kind': 'buy' if x['buy'] else 'sell', 'block_timestamp': datetime.fromtimestamp(x['t'], timezone.utc).isoformat(), 'block_number': x['block'], 'tx_from_address': x['user'], 'tx_hash': x['sig'],
                               ('from' if x['buy'] else 'to') + '_token_amount': str(x['sol']), ('to' if x['buy'] else 'from') + '_token_amount': str(x['tokens']),
                               ('from' if x['buy'] else 'to') + '_token_address': sources.SOL_MINT, ('to' if x['buy'] else 'from') + '_token_address': 'M'}}
    m = NOW // 60 * 60
    calm = [x for i in range(5) for x in walk(500 + i % 2, 501 - i % 2, t=m - 300 + 60 * i, block=i)]
    crash = walk(501, 560, 640, 760, 1000, t=m + 20, block=9)
    for mix in permutations(crash):
        with Web() as w:
            w.answers['pools/PB/trades'] = {'data': [told(x) for x in [*mix, *reversed(calm)]]}
            src = LiveSource()
            trs, ks = src.trades({'mint': 'M', 'pool': 'PB'}), src.candles({'mint': 'M', 'pool': 'PB'}, SOL)
        assert names(trs)[:6] == [*names(calm), '501>560'] and trs[-1]['sig'] == '760>1000' and [x['block'] for x in trs] == [0, 1, 2, 3, 4, 9, 9, 9, 9], names(trs)
        assert abs(ks[-1]['c'] / (K / 760e6 / 1000e6 * SOL) - 1) < 1e-6 and abs(ks[-1]['o'] / (K / 501e6 / 560e6 * SOL) - 1) < 1e-6, ks[-1]
        assert tape.analyze(trs, ks, m + 30)['mom3'] == round(501 * 500 / 760 / 1000 - 1, 4) == -0.6704
    own = [{'timestamp': x['t'] * 1000, 'is_buy': x['buy'], 'sol_amount': x['sol'] * 1e9, 'token_amount': x['tokens'] * 1e6, 'user': x['user'], 'signature': x['sig']} for x in [*calm, *crash]]
    with Web() as w:                                                        # pump.fun's own list, newest first and without the number of the block
        w.answers['trades/all/M'] = own[::-1]
        assert names(LiveSource().trades({'mint': 'M', 'pool': 'PB'})) == [*names(calm), '501>560', '640>760', '560>640', '760>1000']
