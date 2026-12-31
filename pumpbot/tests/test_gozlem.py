"""scripts/gozlem.py: reads the saved watch book by the rule written down before there was anything in it. Made-up books with a known answer."""
import importlib.util
import json
from datetime import datetime, timezone
import math
import pathlib
import random
import subprocess
import sys
import tempfile

from pumpbot import watch

FILE = pathlib.Path(__file__).resolve().parents[2] / 'scripts' / 'gozlem.py'
_spec = importlib.util.spec_from_file_location('gozlem', FILE)
G = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(G)

DAY, D0 = 86400, 1_800_057_600        # a midnight (UTC), two weeks after the last group was thought up
OLD, YOUNG, TOP = 'yaşı ≥15 dk', 'yaşı <5 dk', 'ilk 10 cüzdanda %20–35'


def row(day, i, *x, **k):
    """a finished coin as the bot saves it"""
    r = {'t': D0 + day * DAY + 400 * i, 'mint': f'{day:03d}{i:05d}', 'px': 1e-5, 'age': 200, 'mc': 60.0, 'launches': 1, 'grads': None, 'top10': 15.0, 'dev_pct': None, 'holders': 60, 'buys': 20,
         'sells': 10, 'buy_usd': 700, 'sell_usd': 300, 'traders': 15, 'chg': 4.0, 'socials': 1, 'live': None, 'fit': 1, 'act': None, 'score': None, 'trades': 90, 'wallets': 40, 'people': 1, **k}
    return [*(r[c] for c in watch.COLS), *(x * 3 if len(x) == 1 else x)]


def plain(rows):
    return [watch.row_of(r) for r in rows]


def answer(rows, n=None, keep=120):
    """what /api/pumpbot?tam=1 says when these coins are finished"""
    s = [[len(x), sum(min(v, 5) for v in x), 0, 0.0] for x in ([r[k] for r in rows if r[k] is not None] for k in (-3, -2, -1))]
    return {'st': {'obs': {'t': 1, 'open': [], 'done': rows[-keep:], 'n': len(rows) if n is None else n, 'sum': {'bütün coinler': s}, 'w': watch.N}}}


def made_up(seed, days=21, a_day=200, lift=lambda k, day: 1.0):
    """coins that lose 40% on average (single coins far more or less, a whole day together ±10%); lift(coin, day): how much better this one does"""
    r, r2, out = random.Random(seed), random.Random(f'{seed} trades'), []
    for d in range(days):
        mood = math.exp(r.gauss(0, 0.1))
        for i in range(a_day):
            fit = r.random() < 0.2
            k = {'age': r.choice((100, 500, 2000)), 'launches': r.choice((1, 4, 50)), 'grads': r.choice((None, 1, 20)), 'top10': r.uniform(5, 60), 'chg': r.gauss(0, 60), 'buy_usd': r.randint(300, 700),
                 'sell_usd': 500, 'fit': int(fit), 'act': int(r.random() < 0.1) if fit else None, 'trades': r2.choice((30, 150, 900))}
            out.append(row(d, i, *(0.6 * mood * lift(k, d) * math.exp(r.gauss(0, 0.8) - 0.32) for _ in range(3)), **k))
    return out


def book(mine, rest=lambda day: 0.6, days=26, n=4, others=80, **k):
    """by hand: every day n coins of half an hour that end at mine(day), and others that are three minutes old and end at rest(day)"""
    return [r for d in range(days) for r in [*(row(d, i, mine(d), age=2000, **k) for i in range(n)), *(row(d, n + i, rest(d), **k) for i in range(others))]]


def half_hour(r):
    return r[watch.COLS.index('age')] == 2000


def told(what, rows):
    return {(g, m) for w, g, m in G.judge(plain(rows)) if w == what}


def always(name):
    return {(name, m) for m in (15, 30, 60)}


def test_the_standard_error_by_hand():
    rows = plain([row(0, 0, 1.0), row(0, 100, 2.0), row(1, 0, 1.5), *(row(2, 80 * i, 0.5) for i in range(3)), row(2, 9, None)])
    n, a, se = G.average(rows, 'x30')                                 # days add +1, +0.5, −1.5 to an average of 1: √(3/2 · 3.5) / 6
    assert (n, a) == (6, 1.0) and abs(se - math.sqrt(5.25) / 6) < 1e-12, (n, a, se)
    assert G.average(rows[:2], 'x15') == (2, 1.5, None) and G.average(rows[-1:], 'x15') == (0, None, None) and G.average([], 'x15') == (0, None, None)
    assert G.average(plain([row(0, 0, 50.0), row(1, 0, 5.0)]), 'x15')[1] == 5.0                                           # more than ×5 counts as ×5
    one, two = plain([row(0, 0, 2.0), row(2, 0, 0.5), row(2, 1, 0.5)]), plain([row(0, 2, 1.0), row(1, 0, 1.5), row(2, 2, 0.5)])
    d, se = G.gap(one, two, 'x60')                                    # days add 1/3, −1/6, −1/6
    assert abs(d) < 1e-12 and abs(se - 0.5) < 1e-12, (d, se)
    assert G.gap(one, [], 'x60') == (None, None) and G.gap([], two, 'x60') == (None, None)
    assert G.t_of(None, None) is None and G.t_of(1.0, 0.0) is None and G.t_of(1.0, 0.5) == 2


def test_the_limits_for_buying():
    wave = lambda d, s: (lambda day: 1.055 + d + (s if day % 2 else -s))        # noqa: E731   26 days up and down around 1.055 + d: t = 5 · d / s
    assert told('al', book(wave(0.41, 0.5))) == always(OLD) and not told('al', book(wave(0.39, 0.5)))                    # t 4.1 and 3.9
    assert told('al', book(wave(0.05, 0.03))) == always(OLD) and not told('al', book(wave(-0.05, 0.03)))                 # a bit above and a bit below the cost
    rows = book(wave(1, 0.2), days=25, others=90)
    assert half_hour(rows[0]) and told('al', rows) == always(OLD) and not told('al', rows[1:])                           # 100 coins and 99
    for late, want in ((1.0565, always(OLD)), (1.055, set()), (0.95, set())):                                            # the first half earns, the second one 0.001, nothing, less
        rows = book(lambda day: (2.5 if day < 13 else late) - day % 2 / 1000)        # noqa: B023
        n, a, se = G.average(plain(r for r in rows if half_hour(r)), 'x15')
        assert (a - 1.055) / se > 4 and told('al', rows) == want, (late, a, se)
    rows = book(lambda day: 0.5)
    for r in rows:
        if half_hour(r):
            r[-2] = 1.5 + r[0] % 7 / 100
    assert told('al', rows) == {(OLD, 30)}                                                                               # after half an hour only
    rows = book(lambda day: 5.0 if day < 3 else 0.6)                                                                     # the luck of three days
    assert G.average(plain(r for r in rows if half_hour(r)), 'x15')[1] > 1.1 and not told('al', rows)


def test_the_limits_for_refusing():
    rest = lambda day: 0.8 + (0.1 if day % 2 else -0.1)        # noqa: E731   the others go up and down with the day
    mine = lambda d, s: (lambda day: rest(day) - d + (s if day % 2 else -s))        # noqa: E731   t of the difference = −5 · d / s
    assert told('ele', book(mine(0.41, 0.5), rest)) == always(OLD) and not told('ele', book(mine(0.39, 0.5), rest))      # t −4.1 and −3.9
    assert told('ele', book(mine(-0.41, 0.5), rest)) == always(YOUNG)                                                    # better: then it is the others that are worse
    assert not told('ele', book(mine(0.41, 0.5), rest, fit=0))                                                           # the bot refuses all of these anyway
    rows = book(mine(0.5, 0.2), rest, days=25, others=90)
    assert told('ele', rows) == always(OLD) and not told('ele', rows[1:])                                                # 100 coins and 99
    rows = book(lambda day: 0.4 + day % 2 / 10, lambda day: 0.8, n=90, others=4)                                         # … of the others too
    old, young = [r for r in rows if half_hour(r)], [r for r in rows if not half_hour(r)]
    assert told('ele', old + young[:100]) == always(OLD) and not told('ele', old + young[:99])
    rows = book(lambda day: (0.1 if day < 13 else 0.81) + day % 2 / 100, lambda day: 0.8)                                # in the first half only
    t = G.t_of(*G.gap(*(plain(r for r in rows if half_hour(r) == x) for x in (True, False)), 'x15'))
    assert t < -4 and not told('ele', rows), t


def test_do_the_filters_choose_anything():
    rest = lambda day: 0.8 + (0.1 if day % 2 else -0.1)        # noqa: E731
    for d, want in ((0.205, set()), (0.195, {('sayıları bota uyan', None)}), (-0.6, {('sayıları bota uyan', None)})):        # t 2.05, 1.95, −6
        rows = book(lambda day: rest(day) + d + (0.5 if day % 2 else -0.5), rest)        # noqa: B023
        for r in rows:
            r[watch.COLS.index('fit')] = int(half_hour(r))
        assert told('bos', rows) == want and not told('al', rows) and not told('ele', rows), d


def test_no_effect_no_group():
    empty = 0
    for seed in range(100, 112):
        found = G.judge(plain(made_up(seed)))
        assert {w for w, *_ in found} <= {'bos'}, (seed, found)
        empty += len(found)
    assert empty in (10, 11), empty                                       # "the filters choose nothing": two standard errors by chance once in fifteen


def test_an_effect_is_seen_in_the_right_group():
    for seed in range(3):
        assert told('al', made_up(seed, lift=lambda k, d: 2.6 if k['age'] == 2000 else 1.0)) == always(OLD), seed
        rows = made_up(seed, lift=lambda k, d: 0.4 if 20 <= k['top10'] < 35 and k['fit'] else 1.0)
        assert told('ele', rows) == always(TOP) and not told('al', rows), (seed, G.judge(plain(rows)))
        rows = made_up(seed, lift=lambda k, d: {30: 2.6, 150: 1.0, 900: 0.4}[k['trades']])
        assert told('al', rows) == always('az işlemle yükselmiş') and always('çok işlemle yükselmiş') <= told('ele', rows), (seed, G.judge(plain(rows)))
        rows = made_up(seed, days=60, lift=lambda k, d: 0.4 if k['act'] == 1 else 1.0)
        assert told('ele', rows) == always('botun AL dediği'), (seed, G.judge(plain(rows)))                              # what the bot buys is worse than what it leaves
        found = G.judge(plain(made_up(seed, lift=lambda k, d: 1.5 if k['fit'] else 1.0)))
        assert found == [], (seed, found)                                                                                # the filters choose something, but not enough to earn


def test_too_early():
    many = made_up(3, a_day=100, lift=lambda k, d: 4.0)
    but = lambda last: [r for i, r in enumerate(many) if i % 20 or i > last]        # noqa: E731
    assert len(but(1980)) == 2000 and G.judge(plain(but(1980))) and len(but(2000)) == 1999 and G.judge(plain(but(2000))) is None
    assert G.judge(plain(made_up(3, days=20, lift=lambda k, d: 4.0))) is None                                            # 4,000 coins in 20 days
    text = '\n'.join(G.report(plain(many[:300]), 300, []))
    assert 'karar için erken: 300/2000 coin, 3/21 gün' in text and 'KARAR' not in text and 'bütün coinler' in text and 'uyan − uymayan: 15 dk' in text and ' (t ' not in text, text
    text = '\n'.join(G.report(plain(many), 2100, []))
    assert 'KARAR: "bütün coinler" 15 dakikada masrafı' in text and ' (t +' in text and 'karar için' not in text and 'alınacak grup yok' not in text, text
    text = '\n'.join(G.report(plain(made_up(3)), 4200, []))
    assert text.endswith('KARAR: "sayıları bota uyan" coinler ötekilerden iyi değil: eldeki süzgeçler bir şey seçmiyor, yenisini ekleme\nalınacak grup yok'), text


def test_a_group_thought_up_later():
    name, since = 'coinleri tutmuş geliştirici', 1_798_699_800                                     # 31 December 2026, 06:50 UTC
    few, many, year = 'az işlemle yükselmiş', 'çok işlemle yükselmiş', 1_798_761_600
    assert G.SINCE == {name: since, few: year, many: year} and datetime.fromtimestamp(year, timezone.utc).isoformat() == '2027-01-01T00:00:00+00:00'
    r = [{**watch.row_of(row(0, i, 1.0, launches=31, grads=16)), 't': since + i - 1} for i in range(3)]
    parts = lambda g: [len(x) for x in G.split(r, g)]        # noqa: E731
    assert parts(name) == [2, 0] and parts('geliştirici 10\'dan çok çıkarmış') == [3, 0] and parts(OLD) == [0, 3]
    r[2]['grads'] = 5
    assert parts(name) == [1, 1]
    r[0]['grads'] = 5
    assert parts(name) == [1, 1] and parts('geliştirici 10\'dan çok çıkarmış') == [3, 0]
    r = [{**watch.row_of(row(0, i, 1.0, trades=n)), 't': year + i - 1} for i, n in enumerate((None, None, 60, 150, 900))]        # 14 SOL came in
    assert (parts(few), parts(many)) == ([1, 3], [1, 3]) and parts(OLD) == [0, 5]                                    # the coin of 2026 is in neither part


def test_a_quarter_of_an_hour_later():
    """118: bought not when it is first seen but fifteen minutes later, and only if it has risen by then"""
    rows = plain([row(0, 0, 1.06, 2.12, 0.53), row(0, 1, 1.0599, 2.0, 2.0), row(0, 2, None, 2.0, 2.0), row(0, 3, 2.0, None, 9.0), row(0, 4, 0.5, 1.0, None), row(0, 5, 0.0, 1.0, 1.0)])
    up, down = G.later(rows)
    three = lambda rs: [[r['mint'][-1], *(r[k] and round(r[k], 3) for k in G.KEYS)] for r in rs]        # noqa: E731
    assert three(up) == [['0', None, 2.0, 0.5], ['3', None, None, 4.5]] and three(down) == [['1', None, 1.887, 1.887], ['4', None, 2.0, None]], (three(up), three(down))
    assert [r['x15'] for r in rows] == [1.06, 1.0599, None, 2.0, 0.5, 0.0]                                            # the book itself stays as it is
    # ten coins a day rise by half; what they do after that decides, not where they end, and not whether the bot would have taken them at first sight
    for half, hour, fit, want in ((1.5, 3.0, 1, {60}), (3.0, 1.5, 0, {30}), (1.5, 1.5, 1, set()), (0.9, 1.4, 0, set()), (3.0, 3.0, 0, {30, 60}), (3.0, 3.0, 1, {30, 60})):
        rows = [r for d in range(26) for r in [*(row(d, i, 1.5, half + d % 2 / 100, hour + d % 2 / 100, fit=fit) for i in range(10)), *(row(d, 10 + i, 0.5, 0.5, 0.5, fit=fit) for i in range(80))]]
        assert told('al', rows) == {(G.LATE, m) for m in want}, (half, hour, fit, G.judge(plain(rows)))
    text = list(G.report(plain(rows), len(rows), []))
    # 13 days at ×2 and 13 at ×2.00667, ten coins each: 0.94833 above the cost, standard error √(26/25 · 26 · 0.03333²) / 260 = 0.00066667
    late = [' '.join(x.split()) for x in text if x.startswith('15 dakika sonra')]
    assert late == ['15 dakika sonra, yükselmişse 260 — ×2.00 (t +1422.5) ×2.00 (t +1422.5)', '15 dakika sonra, yükselmemişse 2080 — ×1.00 ×1.00'], late
    assert any(x == f'KARAR: "{G.LATE}" 60 dakikada masrafı güvenle geçiyor: alım kuralı adayı' for x in text), text


def test_every_coin_once():
    rows = made_up(1, days=3, a_day=100)
    a, b, c = answer(rows[:110]), answer(rows[:200]), answer(rows)
    for order in ((a, b, c), (c, b, a), (b, c, a, b)):
        got, n, faults = G.collect(order)
        assert [r['mint'] for r in got] == [r[1] for r in rows] and n == 300 and not faults, faults
    got, n, faults = G.collect([a, c])                                    # nobody saved an answer in between
    assert len(got) == 230 and n == 300 and not faults
    assert '230 tanesi elde' in next(G.report(got, n, faults))
    twice = json.loads(json.dumps(b))
    twice['st']['obs']['done'][5][-1] = 9.0
    assert G.collect([b, twice])[2] == [f'{b["st"]["obs"]["done"][5][1]} iki cevapta farklı']
    for at, by, k in ((1, 0.1, 30), (0, -1, 60)):                         # the bot's own sums
        wrong = json.loads(json.dumps(a))
        wrong['st']['obs']['sum']['bütün coinler'][1 if k == 30 else 2][at] += by
        assert G.collect([wrong])[2] == [f'botun toplamı satırlarla aynı değil (x{k})'] and not G.collect([a])[2]
    # answers from before and after the last three columns were added (31 December 2026)
    first = json.loads(json.dumps(answer(rows[:200])))
    o = first['st']['obs']
    o['done'] = [[*r[:21], *r[24:]] for r in o['done']]
    del o['w']
    then = json.loads(json.dumps(answer(rows)))
    for r in then['st']['obs']['done'][:20]:                              # the ones the bot has taken over from that time
        r[21:24] = [None] * 3
    got, n, faults = G.collect([then, first])
    assert not faults and [r['mint'] for r in got] == [r[1] for r in rows[80:]] and [r['trades'] is None for r in got] == [True] * 120 + [False] * 100 and all(len(r) == watch.N + 3 for r in got), faults
    assert [r['x60'] for r in got] == [r[-1] for r in rows[80:]]
    assert G.collect([{'st': {}}, a])[2] == ['satırsız cevap (?tam=1 ile alınmamış)'] and G.collect([]) == ([], 0, [])


def test_the_book_of_the_bot_itself():
    """the script finds the same numbers in the rows as the bot, which adds them up coin by coin"""
    bot, r = watch.new_book(), random.Random(4)
    for i in range(110):
        x = row(i // 40, i % 40, 1.0, age=r.choice((100, 2000)), launches=r.choice((1, 40)), grads=r.choice((None, 30)))
        bot['open'] = [x[:watch.N]]
        for m in watch.AFTER:
            watch.follow(bot, {x[1]: {'px': 1e-5 * math.exp(r.gauss(-0.3, 1.2))}} if r.random() < 0.9 else {}, x[0] + m * 60)
        watch.follow(bot, {}, x[0] + 80 * 60)
    got, n, faults = G.collect([{'st': {'obs': json.loads(json.dumps(bot))}}])
    assert len(got) == n == 110 and not faults, faults
    for name, *cells in watch.table(bot)['rows']:
        for k, (m, a, _) in zip(G.KEYS, cells):
            mine = G.average(G.split(got, name)[0], k)
            assert mine[0] == m and abs(mine[1] - a) < 6e-4, (name, k, mine, m, a)


def test_from_the_command_line():
    rows = made_up(2, days=2, a_day=60)
    with tempfile.TemporaryDirectory() as d:
        one, two, none = (pathlib.Path(d) / f'{k}.txt' for k in 'abc')
        one.write_text(json.dumps({'success': True, 'text': json.dumps(answer(rows[:70]))}), encoding='utf-8')
        two.write_text('kayıt:\n' + json.dumps(answer(rows)) + '\n', encoding='utf-8')
        none.write_text(json.dumps({'text': json.dumps({'st': {'cash': 1}})}), encoding='utf-8')
        go = lambda *f: subprocess.run([sys.executable, '-I', str(FILE), *map(str, f)], capture_output=True, text=True, cwd=d, timeout=60)        # noqa: E731
        r = go(one, two)
        assert r.returncode == 0 and '120 tanesi elde, 2 gün' in r.stdout and 'karar için erken: 120/2000 coin, 2/21 gün' in r.stdout and not r.stderr, r
        for files in ((none,), (one, none)):                              # an answer without rows is a mistake, also beside good ones
            r = go(*files)
            assert r.returncode == 1 and 'satırsız cevap' in r.stdout, r
        assert go().returncode == 1
