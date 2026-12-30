"""Prints samples of what the bot leaves behind after a look, one per line, for the tests of the panel (scripts/test/sayfa.mjs) and of the health check
(saglik.mjs): {"name", "now", "state", "view"}. Run: python3 -m pumpbot.tests.ornek"""
import json

from pumpbot import config as C
from pumpbot.pipeline import new_state, tick
from .fake import FakeSource, buys, make_coin, move
from .test_days import run
from .test_gaps import blind, candle, opened
from .test_pipeline import NOW, market


def fresh(t, mint='good', symbol='GOOD'):
    """a new coin with many buyers, as the bot likes it, launched five minutes before t"""
    src = FakeSource()
    src.coins = {mint: {**make_coin(mint, t - 300, 15), 'symbol': symbol}}
    src.trs = {mint: buys(t, 14) + buys(t, 3, sol=2, start=40) + buys(t, 2, sol=0.2, start=60, buy=False)}
    src.hist = {'DEV': [{'mint': mint}]}
    return src


def samples():
    src, t = market(), NOW
    yield 'ilk', t, *tick(None, src, t)                                   # one coin bought, one refused
    st, _ = tick(None, src, t)
    st, view = tick(st, FakeSource(), t + 20)                             # the coin lists are empty, no source knows the coin
    yield 'verisiz', t + 20, st, view
    st, _ = tick(None, src, t)
    move(src.coins['good'], 30)
    st, view = tick(st, src, t + 60)
    yield 'yarisi satildi', t + 60, st, view
    move(src.coins['good'], -25)
    st, view = tick(st, src, t + 120)
    yield 'kapandi', t + 120, st, view
    st = None                                                             # a losing run until the limit for the day
    for i in range(12):
        t += 900
        src = fresh(t, f'g{i}', f'G<{i}>')
        st, view = tick(st, src, t)
        move(src.coins[f'g{i}'], -8)
        st, view = tick(st, src, t + 30)
    st, view = tick(st, fresh(t + 60, 'last'), t + 60)
    yield 'zararlar', t + 60, st, view

    class Dead(FakeSource):
        def sol_usd(self): return None
    st, view = tick(new_state(t), Dead(), t)
    yield 'fiyatsiz', t, st, view
    src = fresh(t)                                                        # a position whose only source are the candles
    st, _ = tick(None, src, t)
    e = st['positions'][0]['entry']
    blind(src)
    src.ks = {'good': [candle(t + 60, e, e * 1.1, e, e * 1.1)]}
    st, view = tick(st, src, t + 80)
    yield 'sadece mum', t + 80, st, view
    src = market()                                                        # two coins whose trades nobody tells: judged at the next look
    src.trs = {}
    st, view = tick(None, src, NOW)
    assert [v['brain']['action'] for v in view['cands']] == ['WAIT'] * 2
    yield 'islemsiz', NOW, st, view
    src, st, _ = opened()                                                 # a quarter of an hour later nobody can tell the minutes in between
    src.errors, src.used = ['geckoterminal: HTTP 429', 'solana-rpc: HTTP 403'], {'jupiter': 3, 'dexscreener': 2}
    st, view = tick(st, src, NOW + 900)
    assert st['positions'][0]['wait'] and view['again']
    yield 'bekliyor', NOW + 900, st, view
    # days on the server: a losing run that uses an account up (more trades than the list keeps), and a winning one
    for name, seed, days, bad in (('yeni hesap', 21, 9, True), ('iyi gunler', 5, 3, False)):
        end = {}
        _, st, done, _ = run(seed, days, bad=bad, check=[lambda src, st, view, now, done, new: end.update(view=view, now=now)])
        assert len(done) > C.KEEP_CLOSED and len(st['old']) == bad, (name, len(done), st['old'])
        yield name, end['now'], st, end['view']


if __name__ == '__main__':
    assert C.START_USD == 15
    for name, now, state, view in samples():
        view['ms'] = 1234
        print(json.dumps({'name': name, 'now': now * 1000, 'state': state, 'view': view}, ensure_ascii=False, default=str))
