"""The playback of the minutes nobody watched (exit.replay): the exit rules written a second time in plain words, compared on made-up price paths; and
the way the playback is cut into looks must not change its result."""
import math
import random

from pumpbot import config as C, exit as ex
from pumpbot.pipeline import tick
from .test_gaps import blind, candle, opened
from .test_pipeline import NOW
from .fake import SOL, move

T0 = 1_800_000_000


def by_hand(entry, t_in, mins, until):
    """The exit rules a second time. mins: {minute start: (open, high, low, close)}; every full minute from the entry to `until` was seen."""
    half, top, px, out = False, entry, entry, []
    first = min(mins) if mins else None

    def before(t):                                               # the price five minutes ago (at the launch when the coin is younger)
        old = [m for m in mins if m + 60 <= t]
        return mins[max(old)][3] if old else mins[first][0] if mins else entry
    old = [m for m in mins if m + 60 <= math.ceil(t_in / 60) * 60]
    px = mins[max(old)][3] if old else entry
    m = math.ceil(t_in / 60) * 60
    while m + 60 <= until:
        stop = max(1.03 * entry, 0.8 * top) if half else 0.82 * entry
        if m in mins:
            o, h, l, c = mins[m]
            if l <= stop:
                return out + [(m + 60, 'hepsi', min(stop, o, c), 'iz süren stop' if half else 'zarar durdur')]
            if not half and h >= 1.35 * entry:
                half = True
                out.append((m + 60, 'yarısı', max(1.35 * entry, o), 'kâr al'))
            top, px = max(top, h), c
        age, top = m + 60 - t_in, max(top, px)
        if not half and px >= 1.35 * entry:                      # it jumped in the minute we came in, and nobody has traded since
            half = True
            out.append((m + 60, 'yarısı', px, 'kâr al'))
        stop = max(1.03 * entry, 0.8 * top) if half else 0.82 * entry
        if px <= stop:
            return out + [(m + 60, 'hepsi', px, 'iz süren stop' if half else 'zarar durdur')]
        if age < 120 and px / entry - 1 <= -0.10 and px < before(m + 60 - 300):
            return out + [(m + 60, 'hepsi', px, 'erken stop')]
        if not half and age >= 300 and px / entry - 1 < 0.10:
            return out + [(m + 60, 'hepsi', px, 'süre doldu')]
        if age >= 2700:
            return out + [(m + 60, 'hepsi', px, 'en uzun')]
        m += 60
    return out


def path(r, wild=None):
    """minutes of a made-up coin from before the entry on: jumps, quiet stretches, holes"""
    wild = wild or r.choice([0.03, 0.08, 0.2])
    drift, hole, x, out = r.choice([-0.03, 0.0, 0.02, 0.06]), r.choice([0, 0.1, 0.5]), 1.0, {}
    for i in range(-r.randint(1, 6), 60):
        if i > 0 and r.random() < hole:
            continue
        o = x * math.exp(r.gauss(0, wild / 4))
        c = o * math.exp(r.gauss(drift, wild)) * (0.05 if r.random() < 0.01 else 1)
        out[T0 + 60 * i] = (o, max(o, c) * math.exp(abs(r.gauss(0, wild / 2))), min(o, c) * math.exp(-abs(r.gauss(0, wild / 2))), c)
        x = c
    now = out[T0][0]                                             # the price when we come in: 1
    return {t: tuple(v / now for v in k) for t, k in out.items()}


def pos(entry=1.0, t_in=T0 + 20.0):
    return {'entry': entry, 'tp1': False, 'peak': entry, 'opened': t_in, 'looked': t_in, 'last_px': entry, 'creator': 'DEV', 'tokens': 10}


def rows(mins, until=float('inf')):
    return [candle(m, *mins[m]) for m in sorted(mins) if m + 60 <= until]


def plain(acts):
    return [(a['t'], 'hepsi' if a['type'] == 'close' else 'yarısı', round(a['px'], 12), a['why']) for a in acts]


def same(acts, want, what):
    a, b = plain(acts), [(t, k, round(px, 12), why) for t, k, px, why in want]
    assert len(a) == len(b) and all(x[:3] == y[:3] and x[3].startswith(y[3]) for x, y in zip(a, b)), f'{what}\n  kod  {a}\n  elle {b}'


def test_the_playback_does_what_the_rules_say():
    r, whys, halves, holes = random.Random(5), {}, 0, 0
    for n in range(3000):
        mins, t_in = path(r), T0 + r.choice([0, 0.001, 20.0, 59.9])
        entry = r.uniform(0.9, 1.1)
        want = by_hand(entry, t_in, mins, T0 + 3600)
        p = pos(entry, t_in)
        acts = ex.replay(p, rows(mins), [], [], T0 + 3600 + 300)
        same(acts, want, n)
        whys[want[-1][3]] = whys.get(want[-1][3], 0) + 1
        halves += len(want) == 2
        holes += want[-1][0] - 60 not in mins                    # closed at the end of a minute without a trade
    assert set(whys) == {'zarar durdur', 'iz süren stop', 'erken stop', 'süre doldu', 'en uzun'} and min(whys.values()) > 5, whys
    assert halves > 300 and holes > 100, (halves, holes)


def test_cutting_the_playback_changes_nothing():
    """looks at any moment, each with what the sources can tell by then, some of them without an answer: together the same exits"""
    r, cut, silent = random.Random(6), 0, 0
    for n in range(1500):
        mins, t_in = path(r), T0 + 20.0
        want = by_hand(1.0, t_in, mins, T0 + 3600)
        p, acts, now = pos(1.0, t_in), [], t_in
        while not (acts and acts[-1]['type'] == 'close') and now < T0 + 3600 + 600:
            now += r.choice([25, 45, 200, 900])
            if r.random() < 0.3:
                silent += 1
                ex.replay(p, None, [], [], now)
                continue
            how = r.random()
            hist = rows(mins, now) if how < 0.8 else None
            ks = rows(mins, now - 1)[-r.randint(1, 30):] if how > 0.6 else []
            some = [{'t': k['t'], 'buy': True, 'user': 'U'} for k in ks] * C.TRADES_CUT        # a long list: it may have lost its start
            got = ex.replay(p, hist, ks, some, now)
            p['last_px'] = got[-1]['px'] if got else p['last_px']
            cut += bool(acts) or p['looked'] > t_in
            acts += got
        if not (acts and acts[-1]['type'] == 'close'):          # the last looks were without an answer
            acts += ex.replay(p, rows(mins), [], [], T0 + 3600 + 900)
        same(acts, want, n)
    assert cut > 3000 and silent > 800, (cut, silent)


def test_nothing_is_decided_in_unknown_minutes():
    """the time stop is due, but no source has the minutes: no action, and `looked` does not move"""
    p = pos()
    assert ex.replay(p, None, [], [], T0 + 900) == [] and p['looked'] == T0 + 20 and 'seen_c' not in p
    assert ex.replay(p, [], [], [], T0 + 900) == [] and p['looked'] == T0 + 20             # an empty history is no history
    flat = {T0 + 60 * i: (1, 1.01, 0.99, 1) for i in range(3)}
    assert ex.replay(p, rows(flat), [], [], T0 + 3 * 60 + 5) == [] and p['looked'] == T0 + 180
    a = ex.replay(p, rows(flat), [], [], T0 + 180 + C.HIST_LAG_S + 59)                     # minute 3 ended 119 seconds ago: too early to call it silent
    assert a == [] and p['looked'] == T0 + 180
    ex.replay(p, rows(flat), [], [], T0 + 180 + C.HIST_LAG_S + 60)
    assert p['looked'] == T0 + 240
    a = ex.replay(p, rows(flat), [], [], T0 + 900)                                         # no trade for ten minutes: the time stop falls into the silence
    assert [x['t'] for x in a] == [T0 + 360] and a[0]['why'].startswith('süre doldu') and a[0]['px'] == 1
    assert T0 + 300 - p['opened'] < C.TIME_STOP_S <= T0 + 360 - p['opened']


def test_a_cut_trade_list_knows_only_its_own_minutes():
    ks = rows({T0 + 60 * i: (1, 1.01, 0.99, 1) for i in range(5, 9)})
    long = [{'t': T0 + 300 + i, 'buy': True, 'user': 'U'} for i in range(C.TRADES_CUT)]
    p = pos()
    assert ex.replay(p, None, ks, long, T0 + 560) == [] and p['looked'] == T0 + 20         # what happened in minutes 1–5 is unknown
    p = pos()
    a = ex.replay(p, None, ks, long[1:], T0 + 560)                                          # a short list starts with the launch: those minutes were silent
    assert a and a[0]['t'] == T0 + 360
    p = pos()
    p['looked'], p['seen_c'] = T0 + 360, {'t': T0 + 300, 'l': 0.99, 'h': 1.01}
    p['tp1'], p['peak'] = True, 1.2
    a = ex.replay(p, None, ks, long, T0 + 560)                                              # goes on inside the list
    assert a and a[0]['why'] == 'iz süren stop' and a[0]['t'] == T0 + 420


def test_the_developer_sells_while_nobody_looks():
    flat = {T0 + 60 * i: (1, 1.2, 1, 1.2) for i in range(9)}
    sold = [{'t': T0 + 130, 'buy': False, 'user': 'DEV'}, {'t': T0 + 200, 'buy': True, 'user': 'U'}]
    a = ex.replay(pos(), rows(flat), [], sold, T0 + 800)
    assert plain(a) == [(T0 + 180, 'hepsi', 1.2, 'geliştirici sattı')]
    assert ex.replay({**pos(), 'creator': None}, rows(flat), [], [{**sold[0], 'user': None}], T0 + 660) == []      # nobody knows who he is
    a = ex.replay(pos(t_in=T0 + 140.0), rows(flat), [], sold, T0 + 800)                                            # sold before we came
    assert all(x['why'] != 'geliştirici sattı' for x in a)
    p = pos()
    ex.replay(p, rows(flat, T0 + 305), [], [], T0 + 305)                                                           # the list was silent at that look
    assert p['looked'] == T0 + 300
    a = ex.replay(p, rows(flat), [], sold, T0 + 800)
    assert plain(a) == [(T0 + 360, 'hepsi', 1.2, 'geliştirici sattı')]


def test_a_low_before_the_target_was_sold_is_old_news():
    """the target was sold at today's price while the minutes before were unknown: their lows must not hit the higher stop later"""
    p = pos()
    assert ex.evaluate(p, [], [], None, 1.1, T0 + 50) == []
    a = ex.evaluate(p, [], [], None, 1.4, T0 + 200)
    assert [x['type'] for x in a] == ['partial'] and p['tp1']
    p['looked'] = T0 + 200
    mins = {T0 + 60: (1, 1.1, 0.9, 1), T0 + 120: (1, 1.2, 0.95, 1.2), T0 + 180: (1.2, 1.4, 0.99, 1.38), T0 + 240: (1.38, 1.39, 1.3, 1.3)}
    assert ex.replay(p, rows(mins), [], [], T0 + 305) == [], 'minutes 1–3 are over'
    mins[T0 + 300] = (1.3, 1.3, 1.1, 1.15)
    a = ex.replay(p, rows(mins), [], [], T0 + 365)
    assert plain(a) == [(T0 + 360, 'hepsi', round(min(0.8 * p['peak'], 1.15), 12), 'iz süren stop')]


# ---- the whole tick
def test_a_quarter_of_an_hour_later_everything_is_booked_in_its_own_minute():
    src, st, p = opened()
    e = p['entry']
    src.mins = {'good': [candle(NOW + 60 * i, e * a, e * b, e * c, e * d) for i, (a, b, c, d) in enumerate(
        [(1, 1.1, 0.99, 1.1), (1.1, 1.5, 1.1, 1.4), (1.4, 1.6, 1.35, 1.5), (1.5, 1.5, 1.2, 1.3), (1.3, 1.3, 0.2, 0.2)] + [(0.2, 0.2, 0.1, 0.1)] * 9)]}
    move(src.coins['good'], -14)                                # by now it has fallen back to the start
    st, view = tick(st, src, NOW + 900)
    rec = st['closed'][0]
    assert not st['positions'] and rec['why'] == 'iz süren stop' and rec['closed'] == NOW + 240 and rec['hold_s'] == 240
    assert 1.2 < rec['mult'] < 1.35, rec['mult']                # half at +35%, the rest at 20% below the top (1.28)
    assert [(x['k'], x['t']) for x in st['log']] == [('AL', NOW), ('KISMİ', NOW + 120), ('SAT', NOW + 240)]
    assert abs(st['cash'] - (15 - rec['cost'] + rec['got'])) < 1e-3 and view['stats']['trades'] == 1
    assert [k for k, _, _ in src.asked] == ['good'], 'one request for the minutes'


def test_without_the_minutes_the_position_waits_and_then_today_counts():
    src, st, p = opened()
    move(src.coins['good'], -6)                                 # below the stop now; when it got there nobody can tell
    looks = [900, 920, 1800, 1820, 2700]
    for s in looks[:-1]:
        st, view = tick(st, src, NOW + s)
        assert len(st['positions']) == 1 and st['positions'][0]['wait']['n'] <= 4 and view['again'], s
        assert abs(st['positions'][0]['last_px'] / p['entry'] - 1) > 0.18                 # but the panel shows today's price
    st, _ = tick(st, src, NOW + looks[-1])
    assert not st['positions'] and 'zarar durdur' in st['closed'][0]['why'] and st['closed'][0]['closed'] == NOW + 2700
    # as soon as they are there they count, also after a long wait
    src, st, p = opened()
    e = p['entry']
    move(src.coins['good'], -6)
    st, _ = tick(st, src, NOW + 900)
    src.mins = {'good': [candle(NOW + 60 * i, e, e * 1.01, e * 0.99, e) for i in range(12)]}
    st, _ = tick(st, src, NOW + 920)
    assert st['closed'][0]['why'].startswith('süre doldu') and st['closed'][0]['closed'] == NOW + 300 and st['closed'][0]['mult'] > 0.9


def test_a_coin_that_left_the_curve_has_two_histories():
    src, st, p = opened()
    e = p['entry']
    st['positions'][0].update(pool0='A', coin={**p['coin'], 'pool': 'A'})
    src.coins['good'].update(complete=True, pool='B', v_sol=None, v_tok=None, price_usd=e * 1.3)
    src.mins = {'A': [candle(NOW + 60 * i, e * 1.12, e * 1.15, e * 1.1, e * 1.12) for i in range(8)]}
    st, view = tick(st, src, NOW + 900)
    assert len(st['positions']) == 1 and view['again'], 'the new pool does not answer: what happened there is unknown'
    src.mins['A'].append(candle(NOW + 480, e * 1.12, e * 1.32, e * 1.12, e * 1.3))                  # the minute in which it changed over is in both
    src.mins['B'] = [candle(NOW + 480 + 60 * i, e * 1.2, e * 1.3, e * 1.2, e * 1.3) for i in range(8)]
    st, view = tick(st, src, NOW + 960)
    q = st['positions'][0]
    assert q['looked'] == NOW + 960 and 'wait' not in q and abs(q['peak'] / e - 1.32) < 1e-9 and q['coin']['pool'] == 'B' and q['pool0'] == 'A'
    src.asked.clear()
    st, _ = tick(st, src, NOW + 1860)
    assert [k for k, _, _ in src.asked] == ['A', 'B'], 'the first pool is not forgotten'


def test_short_pauses_ask_for_no_history():
    src, st, p = opened()
    for s in (30, 60, 90, 180):
        st, _ = tick(st, src, NOW + s)
    assert src.asked == [] and len(st['positions']) == 1
    st, _ = tick(st, src, NOW + 180 + C.GAP_S + 1)
    assert len(src.asked) == 1
    key, start, end = src.asked[0]
    assert start == NOW - C.TAPE_WINDOW_S and end == NOW + 180 + C.GAP_S + 1


if __name__ == '__main__':
    assert SOL and blind
