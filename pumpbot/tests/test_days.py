"""Days on the server: a made-up pump.fun with a launch every few minutes, a look every 15 minutes (and a second one when something was missing), sources
that sometimes do not answer. After every look the books must add up; what was played back must be what the rules say, minute by minute."""
import json
import math
import random
import re
from bisect import bisect

from pumpbot import check as check_mod, config as C, curve, route
from pumpbot.pipeline import tick
from pumpbot.sources import SOL_MINT, candles_from_trades
from .fake import FakeSource, NO_PRICE, SOL, make_coin, offer
from .test_gaps import opened
from .test_modules import aloud
from .test_pipeline import NOW
from .test_replay import by_hand

DAY0 = 1_799_971_200                # a midnight (UTC)
LIST_LAG, PAGE_LAG = 60, 5          # how old the prices of GeckoTerminal's list and of a coin's page are (measured 31 Dec 2026: 30 to 90 seconds, a few seconds)


class Market(FakeSource):
    """coins with a whole life of trades; every answer is what can be known at self.now, and no more than the real sources tell a server: the lists do not name
    the developer, nobody lists his coins or the holders. Every source has its own price: the list one of a minute ago, the page of a coin one of five seconds ago,
    DexScreener none; an order gets the true one. quiet: how often a request gets no answer · bad: coins that crash soon after everybody has bought"""
    def __init__(self, seed, days, quiet=0.0, bad=False):
        super().__init__()
        self.seed, self.r, self.quiet, self.bad, self.now, self.life, self.busy = seed, random.Random(seed), quiet, bad, DAY0, {}, 0
        t, i = DAY0 - 1800, 0
        while t < DAY0 + days * 86400:
            self.life[f'm{i}'] = self.born(t, i)
            t += self.r.choice([90, 200, 400, 600])
            i += 1
        self.names, self.t0s = list(self.life), [x['t0'] for x in self.life.values()]

    def born(self, t0, i):
        r, sol, out, t = self.r, 0.0, [], t0 + 1.0
        mood, crash = r.choice([0.45, 0.52, 0.6, 0.68]), r.randint(200, 900) if self.bad else r.randint(60, 2400)
        out.append((t, True, r.uniform(0.2, 2), f'DEV{i}'))
        while t < t0 + 4200:
            t += r.expovariate(1 / r.choice([3, 8, 40]))
            if t > t0 + crash and r.random() < 0.3:
                mood = 0.05 if self.bad else 0.3
            out.append((t, r.random() < mood, r.expovariate(1 / 0.7), f'DEV{i}' if r.random() < 0.002 else f'u{r.randint(0, 60)}'))
        got, trs = 0.0, []
        for t, buy, s, who in out:
            s = min(s, 60 - got) if buy else min(s, got)         # nobody can take out more than went in; it never leaves the curve here
            if s < 0.01:
                continue
            got += s if buy else -s
            v = curve.INIT_V_SOL + int(got * curve.LAMPORTS)
            px = curve.spot_price_sol(v, curve.INIT_V_SOL * curve.INIT_V_TOK // v)
            trs.append({'t': t, 'buy': buy, 'sol': s, 'tokens': s / px, 'user': who, 'sig': f'{i}-{len(trs)}', 'in': got})
        made = random.Random(f'{self.seed} {i}').choice([1, 1, 1, 2, 4, 11, 12, 700])
        return {'t0': t0, 'dev': f'DEV{i}', 'trs': trs, 'ts': [t['t'] for t in trs], 'made': made, 'grads': i % 2 * (made - 1) // 3 or None}      # every other wallet had some luck

    def up(self, *what):
        # requests go out side by side: the answer must not depend on which of them comes first
        ok = not self.quiet or random.Random(f'{self.seed} {self.now} {what}').random() >= self.quiet
        self.busy += not ok
        return ok

    def state(self, m, lag=0):
        x = self.life[m]
        n = bisect(x['ts'], self.now - lag)
        got = x['trs'][n - 1]['in'] if n else 0.0
        return {**make_coin(m, x['t0'], got, creator=None, socials=None), 'src': 'geckoterminal', 'pool': 'P' + m}

    def new_coins(self):
        a, b = bisect(self.t0s, self.now - 3000), bisect(self.t0s, self.now - 1)
        return [self.state(m, LIST_LAG) for m in self.names[a:b]] if self.up('list') else []

    def coin(self, mint):
        return {**self.state(mint), **NO_PRICE, 'pool': None, 'socials': 2, 'src': 'dexscreener'} if self.up('coin', mint) else None

    def quote(self, in_mint, out_mint, amount_raw):
        m, buy = (out_mint, True) if in_mint == SOL_MINT else (in_mint, False)
        return offer(self.state(m), buy, amount_raw) if self.up('quote', m, buy) else None

    def px(self, m, t=None):
        """USD per token, now or at the moment t"""
        x = self.life[m]
        n = bisect(x['ts'], self.now if t is None else t)
        v = curve.INIT_V_SOL + int((x['trs'][n - 1]['in'] if n else 0.0) * curve.LAMPORTS)
        return curve.spot_price_sol(v, curve.INIT_V_SOL * curve.INIT_V_TOK // v) * SOL

    def facts(self, mints):
        if not self.up('facts'):
            return {}
        out = {}
        for m in mints:
            x = self.life[m]
            trs = self.all_trades(m)
            w = trs[bisect(x['ts'], self.now - 300):]
            side = [[t['sol'] * SOL for t in w if t['buy'] == b] for b in (True, False)]
            hold = [h['amount'] / 1e7 for h in check_mod.holders_from_trades(trs)]
            held = sum(t['tokens'] if t['buy'] else -t['tokens'] for t in trs if t['user'] == x['dev']) / 1e7
            out[m] = {'px': self.px(m, self.now - PAGE_LAG), 'graduated': None, 'pool': None, 'dev': x['dev'], 'launches': x['made'], 'grads': x['grads'], 'top10': sum(hold[:10]), 'dev_pct': held if held > 0 else None,
                      'holders': len(hold), 'socials': 1, 'buys': len(side[0]) or None, 'sells': len(side[1]) or None, 'buy_usd': sum(side[0]) or None,
                      'sell_usd': sum(side[1]) or None, 'traders': len({t['user'] for t in w}) or None, 'chg': None,
                      'trades': len(trs) or None, 'wallets': len({t['user'] for t in trs}) or None, 'people': len({t['user'] for t in trs if t['buy'] and t['user'][-1] == '0'})}
        return out

    def all_trades(self, mint):
        x = self.life[mint]
        return x['trs'][:bisect(x['ts'], self.now)]

    def trades(self, coin):
        return self.all_trades(coin['mint'])[-300:] if self.up('trades', coin['mint']) else []

    def candles(self, coin, sol_usd):
        return candles_from_trades(self.trades(coin), sol_usd)

    def minutes(self, coin, start, end):
        if not self.up('minutes', coin['mint']):
            return None
        assert coin['pool'] == 'P' + coin['mint'], 'the pool of the entry is lost'
        return [k for k in candles_from_trades(self.all_trades(coin['mint']), SOL) if start - 60 < k['t'] <= end - 60]

    def creator_coins(self, creator): return None
    def top_holders(self, mint): return None


def run(seed, days, quiet=0.0, bad=False, every=900, check=None):
    """looks from midnight on; every record goes through JSON as on the server. done: all closed trades, also those that have left the list"""
    src, st, done, looks, t = Market(seed, days, quiet, bad), None, {}, 0, DAY0 + 252.0
    while t < DAY0 + days * 86400:
        for more in (0, 20):
            src.now, src.busy = t + more, 0
            now = src.now
            st, view = tick(json.loads(json.dumps(st, allow_nan=False)) if st else None, src, now)
            looks += 1
            new = [c for c in st['closed'] if c['id'] not in done]
            done.update({c['id']: c for c in new})
            for f in check or []:
                f(src, st, view, now, done, new)
            if not view['again']:
                break
        t += every
    return src, st, done, looks


def books(src, st, view, now, done, new):
    """the money, the counts, the order and the size of the record"""
    paid = sum(p['cost'] - p['got'] for p in st['positions'])
    won = sum(c['pnl'] for c in done.values())
    s = view['stats']
    assert abs(st['cash'] + paid - st['start'] - (won - st['acc']['before'])) < 1e-3 * (1 + len(done)), 'the money does not add up'
    assert abs(s['gap']) < 1e-4 * (1 + len(done)), s
    assert 'broke' not in view, view
    assert st['cash'] > -1e-9 and len(st['positions']) <= C.MAX_OPEN and math.isfinite(s['equity']) and s['equity'] >= 0
    said = [e['msg'] for e in st['log'][-4:]] + [t for c in view['cands'] for t in c['brain']['thoughts']]
    assert not [t for t in said if re.search(r'%[-+−]|[-+−][-+−]', t)], 'a sign in the wrong place'
    for n, e, verb in re.findall(r"%([\d.]+)'(\w+) (\w+)", ' '.join(said)):
        assert e == aloud(int(n))[{'satmış': 0, 'aldı': 1, 'tutuyor': 1}[verb]], (n, e, verb)
        books.shares.add((int(n), verb))
    assert s['max_dd'] == round(st['max_dd'] * 100, 1) and st['max_dd'] >= 1 - s['equity'] / st['peak'] - 1e-4 and st['peak'] >= s['equity'] - 1e-4, 'the drop of this look is missing'
    assert s['trades'] == st['tot']['n'] == len(done) and s['wins'] == sum(c['pnl'] > 0 for c in done.values())
    assert s['best'] == max((c['mult'] for c in done.values()), default=None) and s['worst'] == min((c['mult'] for c in done.values()), default=None)
    g = s['groups']
    for names in (['📺 canlı yayınlı', 'yayınsız'], ['eğri <%30', 'eğri %30–60', 'eğri ≥%60 (mezuniyete yakın)'], ['puan <70', 'puan 70–80', 'puan ≥80'], ['yaş <5 dk', 'yaş 5–15 dk', 'yaş ≥15 dk']):
        assert sum(g[n]['trades'] for n in names) == len(done), names
    assert abs(s['total'] - (won + sum(p['got'] + p['tokens'] * p['last_px'] * (1 - C.PUMP_FEE) - p['cost'] for p in st['positions']))) < 1e-3 * (1 + len(done))
    assert len(st['closed']) == min(C.KEEP_CLOSED, len(done)) and len(st['log']) <= C.KEEP_LOG and len(st['curve']) <= C.KEEP_CURVE
    for xs in ([c['closed'] for c in reversed(st['closed'])], [e['t'] for e in st['log']], [x[0] for x in st['curve']]):
        assert xs == sorted(xs) and (not xs or xs[-1] <= now + 0.5), 'not in the order of time'
    for c in done.values():
        assert 0 <= c['hold_s'] <= now - c['opened'] + 0.5 and abs(c['closed'] - c['opened'] - c['hold_s']) <= 1, c
    assert st['curve'][0][0] == DAY0 + 252, 'the first point of the curve is lost'
    assert len({p['mint'] for p in st['positions']}) == len(st['positions']), 'the same coin twice'
    for p in st['positions']:
        if p['opened'] == now:              # bought at this look: what an order gets this moment (or, when nobody answers it, at the price of the page) less the latency
            by = p['venue'].split(' ')[0]
            want = offer(src.state(p['mint'], {'Jupiter': 0, 'pump.fun': PAGE_LAG}[by]), True, int((p['cost'] - 0.01) / SOL * 1e9))['out'] / 1e6
            assert abs(p['tokens'] / want / 0.985 - 1) < 1e-6 and abs(p['last_px'] / ((p['cost'] - 0.01) * 0.9875 / want) - 1) < 2e-3, (p, want)
            assert p['mcap'] == round(p['last_px'] * 1e9) and 34 <= p['last_px'] * 1e9 / SOL <= 330, p
            books.by[by] = books.by.get(by, 0) + 1
        assert p['opened'] >= st['acc']['since'], 'a new account while something was still open'
        assert p['opened'] <= p['looked'] <= now and p['tokens'] > 0 and p['peak'] >= p['entry'] * 0.999, p
        if not p.get('wait') and not p.get('blind'):
            assert now - p['opened'] <= C.MAX_HOLD_S, 'held too long'
    assert view['t'] == round(now) and st['last'] == view['t']
    assert len(json.dumps(st, ensure_ascii=False)) < 150_000


books.shares = set()                # the shares the texts told: the check above must have had something to look at
books.by = {}                       # who told the price of the entries


def played_back():
    """A check for `run`: a trade that came and went between two looks was judged by nothing but the playback, so the rules in plain words must give the
    same minute, reason and money."""
    first, looks, seen = {}, {}, {}

    def f(src, st, view, now, done, new):
        for c in new:
            p = first.get(c['id'])
            if not p or looks[c['id']] > 1 or c['closed'] == round(now) or c['why'].startswith('geliştirici'):
                continue
            mins = {k['t']: (k['o'], k['h'], k['l'], k['c']) for k in candles_from_trades(src.all_trades(c['mint']), SOL)
                    if p['opened'] - C.TAPE_WINDOW_S - 60 < k['t'] <= now - 60}
            want = by_hand(p['entry'], p['opened'], mins, now)
            assert want[-1][1] == 'hepsi' and want[-1][0] == c['closed'] and c['why'].startswith(want[-1][3]), (want, c)
            left, got = p['tokens'], 0.0
            for _, kind, px, _ in want:
                q = left * C.TP1_FRAC if kind == 'yarısı' else left
                got += route.sell(src.state(c['mint']), q, SOL, None, px)['usd']
                left -= q
            assert abs(got - c['got']) < 1e-3, (got, c)
            seen[want[-1][3]] = seen.get(want[-1][3], 0) + 1
        for p in st['positions']:
            first.setdefault(p['id'], p)
            looks[p['id']] = looks.get(p['id'], 0) + 1
    f.seen = seen
    return f


def test_days_with_every_answer():
    n, seen = 0, {}
    for seed in (1, 2, 3):
        f = played_back()
        src, st, done, looks = run(seed, 2, check=[books, f])
        assert 2 * 96 <= looks == st['ticks'] < 2 * 96 * 1.2
        n += len(done)
        for k, v in f.seen.items():
            seen[k] = seen.get(k, 0) + v
    assert n > 150 and sum(seen.values()) > n * 0.6 and set(seen) >= {'zarar durdur', 'iz süren stop', 'süre doldu', 'erken stop'}, (n, seen)
    assert len({x for x, _ in books.shares}) > 20 and {v for _, v in books.shares} >= {'satmış', 'tutuyor'}, books.shares


def test_days_with_silent_sources():
    """half of the requests get no answer: the books still add up, nothing is held for ever, and the trades still end by a rule"""
    n = waited = 0

    def count(src, st, view, now, done, new):
        nonlocal waited, n
        waited += any(p.get('wait') for p in st['positions'])
        n += sum('fiyat verisi' not in c['why'] for c in new)
        for p in st['positions']:
            assert now - p['opened'] < 3 * 3600, 'held for ever'
    books.by.clear()
    for seed in (11, 12, 13):
        src, st, done, looks = run(seed, 2, quiet=0.5, check=[books, count])
        assert looks > 2 * 96 * 1.5, 'a second look when something was missing'
    assert waited > 5 and n > 50, (waited, n)
    assert min(books.by.get(k, 0) for k in ('Jupiter', 'pump.fun')) > 10, books.by


def test_a_losing_streak_uses_up_the_account_and_the_bot_goes_on():
    was, C.START_USD = C.START_USD, 4.0                         # a small account is used up within a day or two
    try:
        src, st, done, looks = run(21, 9, bad=True, check=[books])
        assert st['acc']['n'] >= 4, st['acc']
        check_accounts(st, done)
    finally:
        C.START_USD = was


def check_accounts(st, done):
    old = st['old']
    assert [o['n'] for o in old] == list(range(1, st['acc']['n'])) and all(o['start'] == C.START_USD and 0 <= o['end'] < C.MIN_STAKE_USD + C.TX_FEE_USD for o in old)
    assert all(a['to'] == b['from'] for a, b in zip(old, old[1:])) and old[-1]['to'] == round(st['acc']['since'])
    assert sum(o['trades'] for o in old) + st['acc']['trades'] == len(done)
    assert abs(st['acc']['before'] - sum(o['end'] - o['start'] for o in old)) < 1e-3
    assert st['started'] == DAY0 + 252, 'the first day of the bot stays'
    assert len(done) > C.KEEP_CLOSED, len(done)               # some trades have left the list, the totals still know them
    assert sum('hesap $4 ile başladı' in e['msg'] for e in st['log']) == sum(o['to'] >= st['log'][0]['t'] for o in old) > 0


def test_a_new_account_waits_until_everything_is_closed():
    src, st, p = opened()
    st['cash'] = 0.0
    st, _ = tick(st, src, NOW + 30)
    assert st['acc']['n'] == 1 and st['cash'] == 0 and len(st['positions']) == 1 and not st['old']
    src.coins['good'].update(v_sol=None, v_tok=None, mcap_usd=None, price_usd=p['entry'] * 0.3)
    st, view = tick(st, src, NOW + 60)
    assert st['acc'] == {'n': 2, 'trades': 0, 'since': NOW + 60, 'before': st['acc']['before']} and st['cash'] == st['start'] == C.START_USD and view['stats']['equity'] == 15 and view['stats']['trades'] == 1, st
    o = st['old'][0]
    assert (o['n'], o['trades'], o['start']) == (1, 1, 15) and 0 < o['end'] < 1.01 and abs(st['acc']['before'] - (o['end'] - 15)) < 1e-3 and view['stats']['account'] == 2
    assert [e['k'] for e in st['log']][-2:] == ['SAT', 'YENİ'] and view['stats']['max_dd'] == 0 and abs(view['stats']['total'] - (o['end'] - 15)) < 1e-3


