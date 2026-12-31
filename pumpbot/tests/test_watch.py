"""The watch book (watch.py): who is written down, when his price is read again, what the table says; and that no mistake in it can cost a trade."""
import copy
import json
import random
from bisect import bisect

from pumpbot import config as C, watch
from pumpbot.pipeline import tick
from .fake import FakeSource, SOL, buys, make_coin, move, said, worth
from .test_days import PAGE_LAG, books, run
from .test_facts import FLOW, Poor, fresh
from .test_pipeline import NOW, market

M = 60


def coin(mint='c0', **k):
    return {'mint': mint, 'age': 300.4, 'mcap_sol': 60.04, 'live': None, 'creator': None, 'socials': 1, **k}


def looks(prices, every=15 * M, **k):
    """one coin, seen in the list at the first look only; prices[i] = its price at look i (None: Jupiter is silent)"""
    book, asked = watch.new_book(), []
    for i, px in enumerate(prices):
        ask = lambda ms, px=px: asked.append(ms) or ({m: {'px': px} for m in ms} if px else {})        # noqa: E731
        first = i == 0
        watch.step(book, [coin()] if first else [], {'c0': said(px=px, **k)} if first else {}, {'c0': ('BUY', 71.5)} if first else {}, NOW + i * every, ask)
    return book, asked


def test_a_coin_is_followed_for_an_hour():
    book, asked = looks([2e-5, 3e-5, 1e-5, 9e-5])
    row = [NOW, 'c0', 2e-5, 300, 60.0, 1, None, 20.0, None, 60, 20, 10, 700, 300, 15, 4.0, 1, None, 1, 1, 71.5, 90, 40, 1]
    assert book['open'] == [row + [1.5, 0.5]] and not book['done'] and book['n'] == 0 and asked == [['c0'], ['c0']], (book, asked)      # 45 minutes: nothing is due
    book, asked = looks([2e-5, 3e-5, 1e-5, 9e-5, 4e-5, 8e-5])
    assert book['done'] == [row + [1.5, 0.5, 2.0]] and not book['open'] and book['n'] == 1 and len(asked) == 3
    assert len(row) == len(watch.COLS) and watch.row_of(book['done'][0]) == {**dict(zip(watch.COLS, row)), 'x15': 1.5, 'x30': 0.5, 'x60': 2.0}
    t = watch.table(book)
    assert (t['n'], t['open'], t['after'], t['rows'][0]) == (1, 0, [15, 30, 60], ['bütün coinler', [1, 1.5, 100], [1, 0.5, 0], [1, 2.0, 100]]), t
    assert book['sum']['bütün coinler'] == [[1, 1.5, 1, 2.25], [1, 0.5, 0, 0.25], [1, 2.0, 1, 4.0]]
    book, _ = looks([2e-5, 2e-3, 1e-4, 9e-5, 1.0001e-4])                      # ×100, ×5 and a bit more than ×5: the row knows, the sums count 5
    assert book['done'][0][-3:] == [100.0, 5.0, 5.0] and book['sum']['bütün coinler'] == [[1, 5.0, 1, 25.0]] * 3 and watch.CAP == 5
    assert [r[0] for r in t['rows']] == ['bütün coinler', 'sayıları bota uyan', 'geliştiricinin ilk coini', 'ilk 10 cüzdanda %20–35', 'alış payı ≥%55', 'fiyatı çıkarken', 'yaşı 5–15 dk', 'botun AL dediği']
    assert watch.table(watch.new_book()) == {'t': None, 'n': 0, 'open': 0, 'after': [15, 30, 60], 'win': 1.06, 'cap': 5.0, 'rows': []}
    # with the page open: read once, up to a minute early
    book, asked = looks([2e-5] + [2e-5 * (1 + i / 1000) for i in range(1, 125)], every=30)
    assert book['done'][0][-3:] == [1.028, 1.058, 1.118] and len(asked) == 3, book                        # after 14, 29 and 59 minutes


def test_a_page_is_read_once_per_look():
    book, asked = watch.new_book(), []
    ask = lambda ms: asked.append(ms) or {}        # noqa: E731
    both = {'c0': said(px=2e-5), 'c1': said(px=2e-5)}
    watch.step(book, [coin(), coin('c1')], both, {}, NOW, ask)
    watch.step(book, [], both, {}, NOW + 13 * M, ask)
    assert not asked and [r[watch.N:] for r in book['open']] == [[], []]
    watch.step(book, [], {'c0': said(px=3e-5)}, {}, NOW + 15 * M, ask)        # c0 is still in the lists, c1 is not
    assert asked == [['c1']] and [r[watch.N:] for r in book['open']] == [[1.5], []], (asked, book)
    watch.step(book, [], both, {}, NOW + 16 * M, ask)
    assert asked == [['c1']] and [r[watch.N:] for r in book['open']] == [[1.5], [1.0]], (asked, book)


def test_no_answer_is_no_price():
    end = lambda *p, **k: looks(p, **k)[0]        # noqa: E731
    assert end(2e-5, None, 3e-5, 3e-5, 4e-5)['done'][0][-3:] == [None, 1.5, 2.0]
    assert end(2e-5, 1e-5, None, None, None, 4e-5)['done'][0][-3:] == [0.5, None, None]
    b = end(2e-5, None, None, None, None, None)
    assert b['done'][0][-3:] == [None] * 3 and b['n'] == 1 and watch.table(b)['rows'][0] == ['bütün coinler', *[[0, None, None]] * 3]        # it is counted: how many nobody could tell about
    late = lambda n, m: looks([2e-5] + [None] * n + [3e-5] * m, every=30)[0]['open'][0][watch.N:]       # noqa: E731
    assert late(56, 1) == [1.5] and late(57, 1) == [None, 1.5]                                  # 29 minutes: the end of "after a quarter of an hour", "half an hour" begins
    for px in (0.0, -1.0, float('inf')):
        assert end(2e-5, px, px, px, px, 2e-5)['done'][0][-3:] == [None] * 3, px


def test_a_look_every_quarter_of_an_hour_is_enough():
    """a coin may be written down between two looks of the server (the page was open): whatever the gap to the next one, all three prices are read, each once"""
    for gap in range(20, 901, 20):
        book, at = watch.new_book(), []
        watch.note(book, [coin()], {'c0': said(px=1e-5)}, {}, NOW)
        for i in range(6):
            now = NOW + gap + 900 * i
            watch.step(book, [], {}, {}, now, lambda ms: at.append(now) or {m: {'px': 2e-5} for m in ms})                  # noqa: B023
        assert [r[watch.N:] for r in book['done']] == [[2.0] * 3] and len(at) == 3, (gap, book)
        assert all((a - 1) * 60 <= t - NOW < (a + 14) * 60 for a, t in zip(watch.AFTER, at)), (gap, at)


def test_only_coins_people_trade():
    t = {'px': 1e-5}
    for good, bad in (({'holders': 10}, {'holders': 9}), ({'buys': 8}, {'buys': 7}), ({'traders': 6}, {'traders': 5}), ({}, {'holders': None}), ({}, {'buys': None, 'sells': None, 'traders': None}),
                      ({'launches': 900, 'top10': 80.0}, {'px': None}), ({'launches': None, 'top10': None, 'chg': None, 'buy_usd': None, 'sell_usd': None}, {'px': 0.0})):
        for more, n in ((good, 1), (bad, 0)):
            book = watch.new_book()
            watch.note(book, [coin(), coin('c1')], {'c0': said(**{**t, **more})}, {}, NOW)
            assert len(book['open']) == n and book['t'] == NOW, (more, book)
    assert C.WATCH_MIN_HOLDERS == 10 and C.TAPE_MIN_BUYS == 8 and C.TAPE_MIN_BUYERS == 6


def test_ten_minutes_between_two_entries():
    book, wrote = watch.new_book(), []
    for i in range(100):                                                          # the page is open: a look every half minute, always other coins
        now, m = NOW + 30 * i, f'c{i}'
        n = len(book['open'])
        # no list, or no page: nothing was written down, so the next look tries again
        cs, fs = ([] if i in (0, 41) else [coin(m)]), ({} if i in (1, 40) else {m: said(px=1e-5)})
        watch.step(book, cs, fs, {}, now, lambda ms: {x: {'px': 1e-5} for x in ms})
        if len(book['open']) != n or book['t'] == now:
            wrote.append(i)
    assert wrote == [2, 22, 42, 62, 82], wrote
    n = len(book['open'])
    book['done'].append([NOW, 'finished', *[0] * (watch.N + 1)])
    watch.note(book, [coin(m) for m in ('c82', 'x', 'finished-just-now', 'x')], {m: said(px=1e-5) for m in ('c82', 'x', 'finished-just-now')}, {}, now + 600)
    assert len(book['open']) == n + 1 and book['open'][-1][1] == 'x'              # nobody is written down twice


def test_the_book_has_an_end():
    book = watch.new_book()
    cs = [coin(f'{i:04d}-and-a-long-address') for i in range(C.WATCH_OPEN + 40)]
    for i in range(12):                                                            # three hours, always other coins: 150, an hour later the next 150 …
        now = [{**c, 'mint': f'{i:02d}{c["mint"]}'} for c in cs]
        watch.step(book, now, {c['mint']: said(px=1e-5) for c in now}, {}, NOW + i * 15 * M, lambda ms: {m: {'px': 2e-5} for m in ms})
        assert len(book['open']) <= C.WATCH_OPEN and len(book['done']) <= C.KEEP_WATCHED
    assert book['n'] == 2 * C.WATCH_OPEN and len(book['done']) == C.KEEP_WATCHED and book['sum']['bütün coinler'][2] == [2 * C.WATCH_OPEN, 4.0 * C.WATCH_OPEN, 2 * C.WATCH_OPEN, 8.0 * C.WATCH_OPEN]
    assert [(r[0], r[1]) for r in book['done']] == [(NOW + 3600, f'04{i:04d}-a') for i in range(C.WATCH_OPEN - C.KEEP_WATCHED, C.WATCH_OPEN)], book['done'][0]       # the newest
    assert book['open'][0][1] == '08' + cs[0]['mint']


def before(book):
    """the same book as the bot wrote it until 31 December 2026: rows without the last three columns, and it does not say how many it has"""
    return {k: [[*r[:21], *r[24:]] for r in v] if k in ('open', 'done') else v for k, v in json.loads(json.dumps(book)).items() if k != 'w'}


def test_a_book_from_before_the_new_columns():
    empty = lambda rs: [[*r[:21], None, None, None, *r[24:]] for r in rs]        # noqa: E731
    for cut in range(9):                                                      # the new version starts at any moment of three coins' hour
        new, old = watch.new_book(), None
        for i in range(9):
            now, first = NOW + i * 10 * M, i < 3
            if i == cut:
                old = before(new)
                assert 'w' not in old and all(len(r) in (21, 22, 23) for r in old['open']) and all(len(r) == 24 for r in old['done'])
            cs, fs = ([coin(f'c{i}')], {f'c{i}': said(px=1e-5)}) if first else ([], {})
            for b in (new, old) if old else (new,):
                watch.step(b, cs, fs, {}, now, lambda ms: {m: {'px': 1e-5 * (1 + int(m[1]) / 10)} for m in ms})
        assert len(new['done']) == 3 and new['w'] == old['w'] == watch.N == 24 and not old['open'] and old['sum'] == new['sum'] and old['n'] == 3
        assert [r[:21] + r[24:] for r in old['done']] == [r[:21] + r[24:] for r in new['done']] and old['done'][:cut] == empty(new['done'][:cut]) and old['done'][cut:] == new['done'][cut:], (cut, old)
    # inside the bot, and once more when a row of it cannot be read
    src = market()
    src.pages = {'good': said(px=1e-5), 'bad': said(px=1e-5)}
    st, _ = tick(None, src, NOW)
    row = st['obs']['open'][0]
    st['obs'].update(n=7, sum={'bütün coinler': [[7, 7.0, 0, 7.0]] * 3}, done=[[NOW - 9e3 + i, f'earlier{i}', *row[2:], 1.0, 1.0, 1.0 + i] for i in range(3)])
    for more, left in (([], 2), ([None], 0)):
        s = json.loads(json.dumps({**st, 'obs': {**before(st['obs']), 'open': before(st['obs'])['open'] + more}}))
        s, view = tick(s, src, NOW + 60)
        assert ('error' in view['watch']) == bool(more) and s['obs']['done'] == empty(st['obs']['done']) and s['obs']['open'] == empty(st['obs']['open'])[:left] and s['obs']['w'] == 24 and s['obs']['n'] == 7, (more, s['obs'])


# ---- the groups, written a second time in plain words
GROUPS = {
    'bütün coinler': lambda r: True,
    'sayıları bota uyan': lambda r: fits(r), 'sayıları uymayan': lambda r: not fits(r),
    'geliştiricinin ilk coini': lambda r: r['launches'] in (0, 1), 'geliştirici 1–10 coin çıkarmış': lambda r: r['launches'] is not None and 2 <= r['launches'] <= 11,
    "geliştirici 10'dan çok çıkarmış": lambda r: r['launches'] is not None and r['launches'] >= 12,
    'coinleri tutmuş geliştirici': lambda r: r['launches'] is not None and r['launches'] >= 6 and 5 * (r['grads'] or 0) >= r['launches'] - 1,
    'ilk 10 cüzdanda <%20': lambda r: r['top10'] is not None and r['top10'] < 20, 'ilk 10 cüzdanda %20–35': lambda r: r['top10'] is not None and 20 <= r['top10'] < 35,
    'ilk 10 cüzdanda ≥%35': lambda r: r['top10'] is not None and r['top10'] >= 35,
    'alış payı <%50': lambda r: part(r) is not None and part(r) < 0.5, 'alış payı %50–55': lambda r: part(r) is not None and 0.5 <= part(r) < 0.55, 'alış payı ≥%55': lambda r: part(r) is not None and part(r) >= 0.55,
    'fiyatı düşerken': lambda r: r['chg'] is not None and r['chg'] < 0, 'fiyatı çıkarken': lambda r: r['chg'] is not None and r['chg'] >= 0,
    'yaşı <5 dk': lambda r: r['age'] < 300, 'yaşı 5–15 dk': lambda r: 300 <= r['age'] < 900, 'yaşı ≥15 dk': lambda r: r['age'] >= 900,
    'az işlemle yükselmiş': lambda r: bool(r['trades']) and inside(r) >= 0.2 * r['trades'], 'çok işlemle yükselmiş': lambda r: bool(r['trades']) and inside(r) < 0.05 * r['trades'],
    'botun AL dediği': lambda r: r['act'] == 1,
}


def inside(r):
    """SOL that has come into the curve: it begins with 30 SOL and 1,073 million pieces, their product stays the same, and a billion pieces are worth mc SOL"""
    return (30 * 1.073 * r['mc']) ** 0.5 - 30


def part(r):
    b, s = r['buy_usd'], r['sell_usd']
    return None if b is None and s is None or not (b or 0) + (s or 0) else (b or 0) / ((b or 0) + (s or 0))


def fits(r):
    """the limits of Tape and Check in plain words, for a coin of which only the page is known"""
    n, risk = r['launches'], 0
    if n is None:
        risk += 5
    elif n - 1 > 10:
        return False
    else:
        risk += (25 if n - 1 >= 3 else 0) - (15 if r['grads'] else 0)
    if r['top10'] is None:
        risk += 10
    elif r['top10'] > 35:
        return False
    elif r['top10'] > 25:
        risk += 15
    risk += (20 if (r['dev_pct'] or 0) > 10 else 0) + (10 if r['socials'] == 0 else 0)
    return max(0, risk) < 60 and (r['buys'] or 0) >= 8 and (r['traders'] or 0) >= 6 and (part(r) is None or part(r) >= 0.55)


def sums(rows):
    out = {}
    for name, f in GROUPS.items():
        mine = [r for r in rows if f(r)]
        if mine:
            xs = [[r[k] for r in mine if r[k] is not None] for k in ('x15', 'x30', 'x60')]
            out[name] = [[len(x), sum(min(v, 5) for v in x), sum(v >= 1.06 for v in x), sum(min(v, 5) ** 2 for v in x)] for x in xs]
    return out


def same(a, b):
    return list(a) == list(b) and all(x[0] == y[0] and x[2] == y[2] and abs(x[1] - y[1]) < 1e-2 and abs(x[3] - y[3]) < 1e-2 for k in a for x, y in zip(a[k], b[k]))


def test_every_group_by_hand():
    r, book, rows, hit = random.Random(5), watch.new_book(), [], {}
    some = lambda *v: r.choice(v)        # noqa: E731
    for i in range(3000):
        f = said(px=1e-5, launches=some(None, 0, 1, 2, 3, 4, 5, 6, 7, 11, 12, 22, 900), grads=some(None, 0, 1, 2, 4, 7), top10=some(None, 0.0, 19.9, 20.0, 25.0, 25.1, 34.9, 35.0, 35.1, 90.0), dev_pct=some(None, 0.0, 10.0, 10.1, 60.0),
                 socials=some(0, 1, 3), buys=some(8, 9, 300), traders=some(6, 40), chg=some(None, -60.0, -0.1, 0.0, 0.1, 900.0),
                 trades=some(None, 0, 1, 69, 70, 278, 279, 5000), wallets=some(None, 0, 30), people=some(None, 0, 2),      # 13.95 SOL came in: 0.202, 0.199, 0.0502 and 0.04999 a trade
                 **some({}, {'buy_usd': 499.0, 'sell_usd': 501.0}, {'buy_usd': 500.0, 'sell_usd': 500.0}, {'buy_usd': 549.0, 'sell_usd': 451.0}, {'buy_usd': 550.0, 'sell_usd': 450.0}, {'buy_usd': None}, {'sell_usd': None}, {'buy_usd': None, 'sell_usd': None}))
        one = watch.new_book()
        one['sum'] = book['sum']
        c = coin(age=some(45, 299, 300, 899, 900, 3600), live=some(None, 0, 80), socials=f['socials'])
        watch.note(one, [c], {'c0': f}, some({}, {'c0': ('BUY', 70.0)}, {'c0': ('PASS', 40.0)}, {'c0': ('WAIT', 0)}), NOW)
        for m in (15, 30, 60):
            watch.follow(one, {'c0': {'px': 1e-5 * some(0.02, 0.5, 1.0, 1.059, 1.06, 1.061, 9.0)}} if r.random() < 0.9 else {}, NOW + m * M)
        watch.follow(one, {}, NOW + 74 * M)
        row = watch.row_of(one['done'][0])
        assert row['act'] in (None, 0, 1) and row['fit'] == fits(row) and all(row[k] == f[k] for k in ('trades', 'wallets', 'people')), (row, fits(row))
        rows.append(row)
        for k, g in GROUPS.items():
            hit[k] = hit.get(k, 0) + g(row)
    assert list(GROUPS) == list(watch.GROUPS) and min(hit.values()) > 100, hit
    want = sums(rows)
    assert same({k: book['sum'][k] for k in watch.GROUPS}, want), (book['sum'], want)
    table = {k: v for k, *v in watch.table(book)['rows']}
    assert list(table) == list(want) and all(abs(a[1] - s / n) < 0.00051 and a[0] == n and a[2] == round(w / n * 100) for k, v in want.items() for a, (n, s, w, _) in zip(table[k], v)), table


# ---- whole days
def watched():
    """A check for `run`: who must be in the book, what every finished row must say and what the table must say, worked out from the lives of the coins."""
    f = lambda *a: look(*a)        # noqa: E731
    f.rows, f.none, f.left, told, last, before, live, ever = [], 0, set(), [], None, 0, set(), set()

    def look(src, st, view, now, done, new):
        nonlocal last, before
        obs, t, up = st['obs'], round(now), src.up('facts')
        if up:
            told.append(now)
        names = src.names[bisect(src.t0s, now - 3000):bisect(src.t0s, now - 1)] if src.up('list') else []
        rows = [watch.row_of(r) for r in obs['done'][len(obs['done']) - (obs['n'] - before):]] if obs['n'] > before else []
        before = obs['n']
        for r in rows:                                     # the finished ones: the price at the first look that could tell, in time
            live.discard(r['mint'])
            start = src.px(r['mint'], r['t'] - PAGE_LAG)
            assert abs(r['px'] / start - 1) < 1e-4, r
            for m in (15, 30, 60):
                when = next((x for x in told if x >= r['t'] + (m - 1) * M), None)
                want = src.px(r['mint'], when - PAGE_LAG) / start if when and when < r['t'] + (m + 14) * M else None
                assert (r[f'x{m}'] is None) == (want is None) and (want is None or abs(r[f'x{m}'] / want - 1) < 2e-3), (r, m, want, when)
                f.none += want is None
        f.rows += rows
        size = [m for m in names if 45 <= now - src.life[m]['t0'] <= 3600 and 34 <= src.px(m, now - PAGE_LAG) * 1e9 / SOL <= 330]
        if (last is None or now - last >= 600) and size and up:
            last = now
            page = src.facts(size)
            must = {m for m in size if (page[m]['buys'] or 0) >= 8 and (page[m]['traders'] or 0) >= 6 and page[m]['holders'] >= 10} - ever
            assert {r[1] for r in obs['open'] if r[0] == t} == must, (must, obs['open'])
            for r in obs['open']:
                if r[0] == t:
                    all_ = [x for x in src.life[r[1]]['trs'] if x['t'] <= now]
                    assert r[21:] == [len(all_), len({x['user'] for x in all_}), len({x['user'] for x in all_ if x['buy'] and x['user'].endswith('0')})], (r, len(all_))
                    f.left.add(r[21] and (inside(watch.row_of(r)) >= 0.2 * r[21]) - (inside(watch.row_of(r)) < 0.05 * r[21]))
            live.update(must)
            ever.update(must)
        assert obs['t'] == (last and round(last)) and {r[1] for r in obs['open']} == live and all(now - r[0] <= 71 * M + 900 for r in obs['open']), (last, obs)
        assert view['watch'] == watch.table(obs) and same({k: obs['sum'][k] for k in watch.GROUPS if k in obs['sum']}, sums(f.rows))
    return f


def test_days_of_watching():
    for seed, days, more in ((41, 2, {}), (42, 2, {'quiet': 0.4}), (43, 0.2, {'every': 30})):
        f = watched()
        src, st, done, n = run(seed, days, check=[books, f], **more)
        assert len(f.rows) > (100 if days > 1 else 20) and sum(r['act'] is not None for r in f.rows) > (10 if days > 1 else 0) and (f.none > 50) == bool(more.get('quiet')), (seed, len(f.rows), f.none)
        assert {r['fit'] for r in f.rows} == {0, 1} and st['obs']['n'] == len(f.rows) and (days < 1 or f.left == {-1, 0, 1}), f.left


def test_the_book_is_written_while_nothing_may_be_bought():
    src, asked = market(), []
    lists = src.new_coins
    src.new_coins = lambda: asked.append(1) or lists()
    st, _ = tick(None, src, NOW)
    src.pages = {'good': said(px=1e-5), 'bad': said(px=1e-5, launches=90)}
    st['day']['eq'], st['obs']['t'], n = 1000, None, len(asked)
    st, view = tick(st, src, NOW + 30)
    assert view['blocked'] and len(asked) == n + 1 and not view['cands'] and view['scout'] == {}, view
    assert [(r[1], r[18], r[19]) for r in st['obs']['open']] == [('good', 1, None), ('bad', 0, None)], st['obs']
    st, view = tick(st, src, NOW + 60)                                      # nothing to buy, nothing to write down: the lists are not asked for
    assert view['blocked'] and len(asked) == n + 1 and view['watch']['open'] == 2


def test_what_the_bot_said_is_in_the_row():
    src = Poor()
    src.coins, src.trs = fresh(3), {'c0': FLOW, 'c1': FLOW[:9] + buys(NOW, 9, start=60, buy=False)}      # the page likes c1, its trade list does not
    src.pages = {'c0': said(px=1.3e-5), 'c1': said(px=1.3e-5), 'c2': said(px=1.3e-5, launches=90)}
    st, view = tick(None, src, NOW)
    said_ = {c['mint']: c['brain'] for c in view['cands']}
    assert [(r[1], r[18], r[19], r[20]) for r in st['obs']['open']] == [('c0', 1, 1, said_['c0']['score']), ('c1', 1, 0, said_['c1']['score']), ('c2', 0, None, None)], st['obs']['open']
    assert (said_['c0']['action'], said_['c1']['action'], said_['c2']['action']) == ('BUY', 'PASS', 'PASS') and said_['c0']['score'] > 62 > said_['c1']['score'] > 0, said_


def test_a_mistake_in_the_book_costs_no_trade():
    def broken(st):
        good = copy.deepcopy(st['obs'])
        for bad in (None, 5, {}, {**good, 't': 'x'}, {**good, 'open': [[1, 2]]}, {**good, 'open': [None]}, {**good, 'open': good['open'] * 2 + ['x']}, {**good, 'sum': None, 'open': [None]}):
            yield bad
        for at, x in ((2, 0), (2, None), (0, 'x')):                        # one row that cannot be read
            row = list(good['open'][0])
            row[at] = x
            yield {**good, 'open': [row]}
    src = market()
    src.pages = {'good': said(px=1e-5), 'bad': said(px=1e-5)}
    st, _ = tick(None, src, NOW)
    assert len(st['obs']['open']) == 2
    for r in st['obs']['open']:
        r[0] -= 14 * M                                                    # its price is due at the next look
    st['obs']['n'], st['obs']['sum'], st['obs']['done'] = 7, {'bütün coinler': [[7, 7.0, 0, 7.0]] * 3}, [[NOW - 9e3, 'earlier', *st['obs']['open'][0][2:], 1, 1, 1]]
    n = 0
    for bad in broken(st):
        s = json.loads(json.dumps({**st, 'obs': bad}))
        src2 = market()
        move(src2.coins['good'], -8)
        src2.pages = {m: said(px=worth(c)) for m, c in src2.coins.items()}
        s, view = tick(s, src2, NOW + 60)
        assert not s['positions'] and s['tot']['n'] == 1 and 'stats' in view and 'broke' not in view, (bad, view)                # the stop works
        n += 'error' in view['watch']
        whole = isinstance(bad, dict) and bad.get('n') and bad['sum']
        assert s['obs']['n'] == (7 if whole else 0) and len(s['obs']['done']) == (1 if whole else 0) and set(s['obs']['sum']) == ({'bütün coinler'} if whole else set()), (bad, s['obs'])      # what was counted stays
        s, view = tick(json.loads(json.dumps(s)), src2, NOW + 12 * M)
        assert 'stats' in view and 'broke' not in view and 'error' not in view['watch'] and view['watch']['open'] == 2, (bad, view['watch'])                     # and the book goes on
    assert n == 11, n
    # finished rows that cannot be read are thrown away, a group that no longer exists too: the mistake does not come back at the next look
    good = {**copy.deepcopy(st['obs']), 't': None}
    s = json.loads(json.dumps({**st, 'obs': {**good, 'done': [*good['done'], None, [1, 2], [NOW, 5, *good['done'][0][2:]]], 'sum': {**good['sum'], 'eski grup': [[1, 1, 1, 1]] * 3}}}))
    s, view = tick(s, src, NOW + 60)
    assert 'error' in view['watch'] and s['obs']['done'] == good['done'] and s['obs']['n'] == 7 and set(s['obs']['sum']) == {'bütün coinler'} and not s['obs']['open'], s['obs']
    s, view = tick(json.loads(json.dumps(s)), src, NOW + 120)
    assert 'error' not in view['watch'] and view['watch']['open'] == 2 and s['obs']['n'] == 7, view['watch']


def test_a_full_record_is_small_enough():
    src, st, done, _ = run(21, 9, bad=True)                                    # every list at its limit
    assert len(st['closed']) == C.KEEP_CLOSED and len(st['log']) == C.KEEP_LOG
    mint, row = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU', st['obs']['done'][0]
    long = [1_800_000_000, mint, 1.2345e-05, 3599, 329.9, 32727, 1234, 100.0, 100.0, 12345, 12345, 12345, 1234567, 1234567, 12345, -100.0, 3, 12345, 1, 1, 100.0, 123456, 12345, 1234]
    assert len(long) == len(watch.COLS) <= len(row)
    st['obs']['open'] = [[*long, 0.1234, 0.1234]] * C.WATCH_OPEN
    st['obs']['done'] = [[long[0], mint[:8], *long[2:], 0.1234, 0.1234, 0.1234]] * C.KEEP_WATCHED
    st['obs']['sum'] = {k: [[123456, 123456.1234, 12345, 123456.1234]] * 3 for k in watch.GROUPS}
    size = len(json.dumps(st, ensure_ascii=False))
    assert size < 150_000, size
