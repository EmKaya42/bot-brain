"""A trade that never happened leaves the record: once, visibly, and the money is what it would be without it (pipeline._undo). The record is the live one of
31 December 2026, 09:49 UTC: two real losses, then VIRUS, "bought" at a third of its price."""
import copy
import json

from pumpbot.pipeline import WRONG, _undo, gap_of, new_state, tick, totals
from .fake import FakeSource

VIRUS, OPENED = '4uV6MUjrjH6uJkM1kHEWDr5B3d8gfDR9dFtxaK3nEyMQ', 1798701596.6239738
NOW = 1798710589.0


def trade(i, mint, opened, closed, cost, got, **more):
    return {'id': i, 'mint': mint, 'symbol': mint[:5], 'opened': opened, 'closed': closed, 'cost': cost, 'got': got, 'pnl': round(got - cost, 4), 'mult': round(got / cost, 3),
            'why': 'zarar durdur −%18', 'hold_s': round(closed - opened), 'score': 66.0, 'live': None, 'fill': 20.0, 'age': 200, 'mcap': 8000, 'risk': 20, 'tape': 60, 'prior': None, 'top10': None, **more}


def record():
    st = new_state(1798667150.208759)
    st['closed'] = [trade(3, VIRUS, OPENED, 1798701620, 1.7043, 3.9099, symbol='VIRUS', fill=10.0), trade(2, 'LOCAL', 1798683617.1, 1798683780, 1.755, 1.3321, live=12, fill=40.0, age=600),
                    trade(1, 'Fungus', 1798674565.4, 1798674660, 1.8, 1.4253, symbol='Fungus', fill=35.0)]
    st.update(cash=16.408013, peak=16.408013, max_dd=0.058365, day={'d': '2026-12-31', 'eq': 14.6253}, ticks=69, last=round(NOW), next_id=4, tot=totals(st['closed']),
              curve=[[1798667150, 0.0], [1798683780, -0.798], [1798700703, -0.798], [1798701597, -0.875], [1798701620, 1.408], [1798702494, 1.408], [round(NOW), 1.408]],
              log=[{'t': 1798701597, 'k': 'AL', 'msg': 'VIRUS · $1.70'}, {'t': 1798701620, 'k': 'SAT', 'msg': 'VIRUS kapandı'}])
    st['acc']['trades'] = 3
    assert abs(gap_of(st)) < 1e-3 and st['tot']['n'] == 3 and st['tot']['pnl'] == 1.408
    return json.loads(json.dumps(st))


def after(st):
    """the same record with VIRUS out of it: every sum without the 2.2056 $ (the line is written in tenths of a cent, so a drop read off it is right to 0.01 %)"""
    st = copy.deepcopy(st)
    _undo(st, NOW + 60)
    assert abs(gap_of(st)) < 1e-3, gap_of(st)
    return st


def test_the_list_names_the_trade_of_31_december():
    assert [(w[0], w[1]) for w in WRONG] == [(VIRUS, OPENED)]


def test_virus_never_happened():
    st, view = tick(record(), FakeSource(), NOW + 60)
    s = view['stats']
    assert abs(st['cash'] - 14.202413) < 1e-9 and (s['equity'], s['total'], s['trades'], s['wins'], s['best'], s['worst'], s['avg_mult']) == (14.2024, -0.7976, 2, 0, 0.792, 0.759, 0.775), s          # 1.551 / 2 = 0.7755, a hair below it in binary
    assert [c['symbol'] for c in st['closed']] == ['LOCAL', 'Fungus'] and st['acc'] == {'n': 1, 'trades': 2, 'since': 1798667150.208759, 'before': 0.0}
    assert st['peak'] == 15 and s['max_dd'] == 5.3 and abs(s['gap']) < 1e-3 and st['day'] == {'d': '2026-12-31', 'eq': 14.6253}, (st['peak'], s, st['day'])
    assert (s['groups']['eğri <%30']['trades'], s['groups']['eğri %30–60']['trades'], s['groups']['yayınsız']['trades'], s['groups']['yayınsız']['win_rate']) == (0, 2, 1, 0.0), s['groups']
    # the buy itself is no point of the line any more, everything from its end on is 2.2056 $ lower
    assert st['curve'] == [[1798667150, 0.0], [1798683780, -0.798], [1798700703, -0.798], [1798701620, -0.798], [1798702494, -0.798], [round(NOW), -0.798]], st['curve']
    assert st['undone'] == [{'id': 3, 'symbol': 'VIRUS', 'pnl': 2.2056, 't': round(NOW) + 60, 'why': WRONG[0][4]}], st['undone']
    assert [e['k'] for e in st['log']] == ['AL', 'SAT', 'DÜZELTME'] and st['log'][-1] == {'t': round(NOW) + 60, 'k': 'DÜZELTME',
        'msg': 'VIRUS işlemi kayıttan çıkarıldı: alış eski bir fiyattan yazılmıştı, coin o anda üç kat pahalıydı, +$2.21 gerçekte yoktu · nakit $14.20'}, st['log'][-1]
    # once is enough
    again, view2 = tick(json.loads(json.dumps(st)), FakeSource(), NOW + 90)
    assert (again['cash'], again['tot'], again['undone'], len(again['log']), view2['stats']['equity']) == (st['cash'], st['tot'], st['undone'], 3, 14.2024)


def test_what_came_later_stays():
    def later(got):                          # one more trade of 2 $ after VIRUS
        st = record()
        st['closed'].insert(0, trade(4, 'NEXT', NOW - 600, NOW - 300, 2.0, got, why='süre doldu'))
        st['tot'], won = totals(st['closed']), got - 2
        st['cash'] += won
        st['acc']['trades'] = 4
        st['curve'][-1][1] = round(1.408 + won, 3)
        st['peak'] = max(st['peak'], st['cash'])
        return after(st)
    st = later(1.4)
    assert abs(st['cash'] - 13.602413) < 1e-9 and [c['id'] for c in st['closed']] == [4, 2, 1] and st['tot']['pnl'] == -1.3976 and st['acc']['trades'] == 3
    assert st['peak'] == 15 and abs(st['max_dd'] - 0.0932) < 1e-4 and st['curve'][-1] == [round(NOW), -1.398], (st['peak'], st['max_dd'], st['curve'])         # 13.60 of 15
    st = record()                            # a high between two points of the line, later than VIRUS: 2.2056 $ of it were never there either
    st['peak'] = 19.5
    st = after(st)
    assert abs(st['peak'] - 17.2944) < 1e-9 and abs(st['max_dd'] - WRONG[0][3]) < 1e-4, (st['peak'], st['max_dd'])
    st = later(6.0)
    assert abs(st['cash'] - 18.202413) < 1e-9 and abs(st['peak'] - 18.202413) < 1e-9 and abs(st['max_dd'] - WRONG[0][3]) < 1e-4 and st['curve'][-1] == [round(NOW), 3.202], (st['peak'], st['max_dd'], st['curve'])
    # something is open: its cost and its worth stay
    st = record()
    st['positions'] = [{'id': 4, 'mint': 'OPEN', 'symbol': 'OPEN', 'opened': NOW - 60, 'looked': NOW, 'entry': 1e-5, 'last_px': 0.9e-5, 'tokens': 2e5, 'cost': 2.0, 'got': 0.0, 'pool0': None, 'coin': {}}]
    st['cash'] -= 2
    st = after(st)
    assert abs(st['cash'] - 12.202413) < 1e-9 and len(st['positions']) == 1 and st['peak'] == 15 and abs(st['max_dd'] - (1 - (12.202413 + 1.8 * 0.9875) / 15)) < 1e-9, st['max_dd']


def test_the_day_that_began_with_it():
    """a day that began after the trade began 2.2056 $ too high; the day of the trade itself did not"""
    st = record()
    st['day'] = {'d': '2027-01-01', 'eq': 16.408}
    assert after(st)['day'] == {'d': '2027-01-01', 'eq': 14.2024}
    st['day'] = {'d': None, 'eq': None}
    assert after(st)['day'] == {'d': None, 'eq': None}


def test_a_later_account():
    """14 $ were lost with the account before: the line counts them, this account's highest value does not"""
    st = record()
    st['acc'].update(n=2, before=-14.0)
    st['closed'].append(trade(0, 'OLD', 1798660000, 1798660500, 15.0, 1.0))
    st['tot'], st['curve'] = totals(st['closed']), [[t, round(x - 14, 3)] for t, x in st['curve']]
    st = after(st)
    assert abs(st['cash'] - 14.202413) < 1e-9 and st['peak'] == 15 and abs(st['max_dd'] - WRONG[0][3]) < 1e-4 and st['curve'][-1] == [round(NOW), -14.798], (st['peak'], st['max_dd'], st['curve'])


def test_only_that_trade():
    for name, f in {'another coin': lambda st: st['closed'][0].update(mint='OTHER'), 'the same coin at another time': lambda st: st['closed'][0].update(opened=OPENED + 1.5),
                    'an account that is used up': lambda st: st['acc'].update(since=OPENED + 60), 'a list that has lost trades': lambda st: st['tot'].update(n=4)}.items():
        st = record()
        f(st)
        was = copy.deepcopy(st)
        _undo(st, NOW + 60)
        assert st == was, name
