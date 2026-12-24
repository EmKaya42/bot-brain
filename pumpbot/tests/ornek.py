"""Prints samples of what the panel (public/pump.html) gets to see, one per line, for scripts/test/sayfa.mjs: {"name", "now", "state", "view"}.
Run: python3 -m pumpbot.tests.ornek"""
import json

from pumpbot import config as C
from pumpbot.pipeline import new_state, tick
from .fake import FakeSource, buys, make_coin, move
from .test_gaps import blind, candle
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


if __name__ == '__main__':
    assert C.START_USD == 15
    for name, now, state, view in samples():
        view['ms'] = 1234
        print(json.dumps({'name': name, 'now': now * 1000, 'state': state, 'view': view}, ensure_ascii=False, default=str))
