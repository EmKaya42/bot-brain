"""Watch: what becomes of the coins people really trade, whether the bot buys them or not. Each one is written down once, with everything its page said at that
moment, and its price is read again a quarter of an hour, half an hour and an hour later. The bot buys a few coins a day; this way it learns from hundreds which
signs are worth anything. No rule reads the book: a sign gets into the rules only after enough coins, by hand (NOTLAR.md, pump.fun).

st['obs'] = {t: when coins were last written down, open: rows still followed, done: finished rows (the newest KEEP_WATCHED, eight signs of the address are left),
n: finished since the first day, sum: {group: [[coins, sum of the multiples, coins at WIN or higher, sum of the squares] per AFTER]}}. A row is a list: COLS first,
then price then / price at the start, one per AFTER (None = nobody could tell). In the sums a multiple counts as CAP at most. w: how many COLS the rows have (new ones
come at the end).
"""
import math

from . import config as C, curve, page

COLS = ('t', 'mint', 'px', 'age', 'mc', 'launches', 'grads', 'top10', 'dev_pct', 'holders', 'buys', 'sells', 'buy_usd', 'sell_usd', 'traders', 'chg', 'socials',
        'live', 'fit', 'act', 'score', 'trades', 'wallets', 'people')
AFTER = (15, 30, 60)                    # minutes
WIN = 1.06                              # buying and selling costs about 5.5%: from here on there was something to earn
CAP = 5.0                               # one coin in a thousand goes up a hundredfold: it must not make the average of its group, and no exit rule holds on that long
N = len(COLS)
OLD = 21                                # COLS of a book that does not say how many it has: from before trades, wallets and people (31 December 2026)


def new_book() -> dict:
    return {'t': None, 'open': [], 'done': [], 'n': 0, 'sum': {}, 'w': N}


def wide(rows: list, w: int) -> list:
    """rows that were written with w columns: nobody can tell what would have been in the others"""
    return [[*r[:w], *[None] * (N - w), *r[w:]] for r in rows]


def rescue(book) -> dict:
    """after a mistake: the coins followed at this moment are given up, what was counted stays as far as it can still be read (otherwise the same mistake would be
    back at the next look)"""
    try:
        done = [r for w in (OLD, N) for r in wide([r for r in book['done'] if isinstance(r, list) and len(r) == w + len(AFTER) and isinstance(r[1], str)], w)]
        return {**new_book(), 'n': int(book['n']), 'done': done,
                'sum': {k: [[int(n), float(s), int(w), float(q)] for n, s, w, q in book['sum'][k]] for k in GROUPS if k in book['sum']}}
    except Exception:  # noqa: BLE001
        return new_book()


def row_of(r: list) -> dict:
    return {**dict(zip(COLS, r)), **{f'x{m}': x for m, x in zip(AFTER, r[N:])}}


def _in(f, lo, hi=math.inf):
    def g(r):
        x = f(r)
        return x is not None and lo <= x < hi
    return g


def _before(r):
    return None if r['launches'] is None else max(0, r['launches'] - 1)     # the count of the wallet has this coin in it


def _made(r):
    """the share of the wallet's earlier coins that filled their curve (of all coins 2% do); None: fewer than five, too few to tell"""
    n = _before(r)
    return (r['grads'] or 0) / n if n and n >= 5 else None


def _left(r):
    """SOL that one trade has left in the curve on average since the launch: few trades that brought much, or many that went in and out (117: in a study of 655,770
    coins no other sign told so much about which ones fill the curve, arXiv 2602.14860)"""
    c = curve.state_from_price(r['mc'] / 1e9) if r['trades'] else None
    return c['real_sol'] / curve.LAMPORTS / r['trades'] if c else None


def _of(k):
    return lambda r: r[k]


GROUPS = {                              # in the order of the page
    'bütün coinler': lambda r: True,
    'sayıları bota uyan': lambda r: r['fit'] == 1,
    'sayıları uymayan': lambda r: r['fit'] == 0,
    'geliştiricinin ilk coini': _in(_before, 0, 1),
    'geliştirici 1–10 coin çıkarmış': _in(_before, 1, 11),
    'geliştirici 10\'dan çok çıkarmış': _in(_before, 11),
    'coinleri tutmuş geliştirici': _in(_made, 0.2),
    'ilk 10 cüzdanda <%20': _in(_of('top10'), 0, 20),
    'ilk 10 cüzdanda %20–35': _in(_of('top10'), 20, 35),
    'ilk 10 cüzdanda ≥%35': _in(_of('top10'), 35),
    'alış payı <%50': _in(page.share, 0, 0.5),
    'alış payı %50–55': _in(page.share, 0.5, 0.55),
    'alış payı ≥%55': _in(page.share, 0.55),
    'fiyatı düşerken': _in(_of('chg'), -math.inf, 0),
    'fiyatı çıkarken': _in(_of('chg'), 0),
    'yaşı <5 dk': _in(_of('age'), 0, 300),
    'yaşı 5–15 dk': _in(_of('age'), 300, 900),
    'yaşı ≥15 dk': _in(_of('age'), 900),
    'az işlemle yükselmiş': _in(_left, 0.2),
    'çok işlemle yükselmiş': _in(_left, 0, 0.05),
    'botun AL dediği': lambda r: r['act'] == 1,
}


def alive(f: dict) -> bool:
    """people trade it: not two or three wallets among themselves"""
    return page.told(f) and (f['buys'] or 0) >= C.TAPE_MIN_BUYS and (f['traders'] or 0) >= C.TAPE_MIN_BUYERS and (f['holders'] or 0) >= C.WATCH_MIN_HOLDERS


def wanted(book: dict, now: float) -> bool:
    return book['t'] is None or now - book['t'] >= C.WATCH_EVERY_S


def note(book: dict, coins: list, facts: dict, said: dict, now: float):
    """coins: all that have the right age and size · said: {mint: (action, score)} of the ones studied at this look"""
    if not coins or not facts or not wanted(book, now):       # no list or no pages: the next look tries again
        return
    book['t'] = round(now)
    known = {r[1][:8] for r in book['open'] + book['done']}      # a coin is written down once, also when its hour ends just before it is too old for the Scout
    cut = lambda x, d: None if x is None else round(x, d) if d else round(x)       # noqa: E731
    for c in coins:
        f = facts.get(c['mint'])
        if not f or not f['px'] or f['px'] <= 0 or c['mint'][:8] in known or not alive(f) or len(book['open']) >= C.WATCH_OPEN:
            continue
        known.add(c['mint'][:8])
        act, score = said.get(c['mint'], (None, None))
        t, k = page.judge(c, f)
        book['open'].append([round(now), c['mint'], float(f'{f["px"]:.5g}'), round(c['age']), cut(c['mcap_sol'], 1), f['launches'], f['grads'], cut(f['top10'], 1),
                             cut(f['dev_pct'], 1), f['holders'], f['buys'], f['sells'], cut(f['buy_usd'], 0), cut(f['sell_usd'], 0), f['traders'], cut(f['chg'], 1),
                             f['socials'], c.get('live'), int(page.gate(t, k) is None), {'BUY': 1, 'PASS': 0}.get(act), score, f['trades'], f['wallets'], f['people']])


def due(book: dict, now: float) -> list:
    """the coins whose price is wanted now (a look comes a few seconds early or late: a minute early will do)"""
    return [r[1] for r in book['open'] if now - r[0] >= (AFTER[len(r) - N] - 1) * 60]


def follow(book: dict, facts: dict, now: float):
    """Writes down the prices that are due. No answer: asked again at the next look, until it is too late to say "after a quarter of an hour"."""
    left = []
    for r in book['open']:
        px = (facts.get(r[1]) or {}).get('px')
        while len(r) < N + len(AFTER) and now - r[0] >= (AFTER[len(r) - N] - 1) * 60:
            if now - r[0] >= AFTER[len(r) - N] * 60 + C.WATCH_LATE_S:
                r.append(None)
            elif px and px > 0 and math.isfinite(px / r[2]):
                r.append(float(f'{px / r[2]:.4g}'))
            else:
                break
        if len(r) < N + len(AFTER):
            left.append(r)
            continue
        book['n'] += 1
        book['done'].append([r[0], r[1][:8], *r[2:]])
        d = row_of(r)
        for k, f in GROUPS.items():
            if f(d):
                for s, x in zip(book['sum'].setdefault(k, [[0, 0.0, 0, 0.0] for _ in AFTER]), r[N:]):
                    if x is not None:
                        s[0] += 1
                        s[1] = round(s[1] + min(x, CAP), 4)
                        s[2] += x >= WIN
                        s[3] = round(s[3] + min(x, CAP) ** 2, 4)
    book['open'], book['done'] = left, book['done'][-C.KEEP_WATCHED:]


def step(book: dict, coins: list, facts: dict, said: dict, now: float, ask) -> dict:
    """One look: first the prices that are due (ask = Source.facts for the coins this look has not read yet), then the new coins. Returns what the page shows."""
    if (w := book.get('w', OLD)) != N:
        book['open'], book['done'], book['w'] = wide(book['open'], w), wide(book['done'], w), N
    more = [m for m in due(book, now) if m not in facts]
    follow(book, {**facts, **(ask(more) if more else {})}, now)
    note(book, coins, facts, said, now)
    return table(book)


def table(book: dict) -> dict:
    """rows: [group, then per AFTER [coins, average multiple, % of them at WIN or higher]]"""
    return {'t': book['t'], 'n': book['n'], 'open': len(book['open']), 'after': list(AFTER), 'win': WIN, 'cap': CAP,
            'rows': [[k, *([n, round(s / n, 3), round(w / n * 100)] if n else [0, None, None] for n, s, w, _ in book['sum'][k])] for k in GROUPS if k in book['sum']]}
