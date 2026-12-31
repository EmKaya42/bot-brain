"""What the watch book of the pump.fun bot (pumpbot/watch.py) says, by the rule that was written down before there was anything in it (NOTLAR.md, "Defteri okuma ölçüsü").
usage: python3 -I scripts/gozlem.py <saved answers of /api/pumpbot?tam=1 …>
An answer holds the newest 120 finished coins (about 14 hours): save one every few hours, in any order, twice is no harm. Coins of the same hours move together, so a
day counts as one observation: the standard error of an average comes from what every day adds to it, not from the number of coins."""
import datetime as D
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from pumpbot import watch  # noqa: E402

COST = 1.055                                # buying and selling: only an average above this earned something
COINS, DAYS, LEAST, T = 2000, 21, 100, 4    # less than this decides nothing: t 3 after 14 days "found" a group in 2 of 5 made-up books without any effect
SINCE = {'coinleri tutmuş geliştirici': 1_798_699_800}        # a coin of the first hours gave the idea for this group (114): for it the book begins later
KEYS = [f'x{m}' for m in watch.AFTER]


def load(path):
    raw = Path(path).read_text(encoding='utf-8')
    o = json.loads(raw[raw.index('{'):raw.rindex('}') + 1])
    return json.loads(o['text']) if isinstance(o.get('text'), str) else o


def collect(answers):
    """(finished coins, each once, oldest first; how many the book has counted; what does not fit together)"""
    rows, n, faults, last = {}, 0, [], None
    for a in answers:
        o = (a.get('st') or {}).get('obs')
        if not o:
            faults.append('satırsız cevap (?tam=1 ile alınmamış)')
            continue
        if o['n'] >= n:
            n, last = o['n'], o
        for r in o['done']:
            if rows.setdefault((r[0], r[1]), r) != r:
                faults.append(f'{r[1]} iki cevapta farklı')
    out = [watch.row_of(r) for _, r in sorted(rows.items())]
    if n and len(out) == n:                                                 # nothing is missing: the bot's own sums have to be the same
        for k, s in zip(KEYS, last['sum']['bütün coinler']):
            xs = [min(r[k], watch.CAP) for r in out if r[k] is not None]
            if s[0] != len(xs) or abs(s[1] - sum(xs)) > 1e-3 + 1e-4 * n:
                faults.append(f'botun toplamı satırlarla aynı değil ({k})')
    return out, n, faults


def split(rows, name):
    """(the coins of a group, the others)"""
    f, rows = watch.GROUPS[name], [r for r in rows if r['t'] >= SINCE.get(name, 0)]
    return [r for r in rows if f(r)], [r for r in rows if not f(r)]


def _days(rows, key):
    days = {}
    for r in rows:
        if r[key] is not None:
            d = days.setdefault(r['t'] // 86400, [0, 0.0])
            d[0] += 1
            d[1] += min(r[key], watch.CAP)
    return days, sum(d[0] for d in days.values()), sum(d[1] for d in days.values())


def average(rows, key):
    """(coins, average multiple, its standard error; None: fewer than two days)"""
    days, n, s = _days(rows, key)
    if not n:
        return 0, None, None
    a, k = s / n, len(days)
    return n, a, math.sqrt(k / (k - 1) * sum((y - a * x) ** 2 for x, y in days.values())) / n if k > 1 else None


def gap(one, two, key):
    """(average of one − average of two, its standard error): what the two did on the same day belongs together"""
    (d1, n1, s1), (d2, n2, s2) = _days(one, key), _days(two, key)
    days = {*d1, *d2}
    if not n1 or not n2:
        return None, None
    a1, a2, k = s1 / n1, s2 / n2, len(days)
    add = [(d1.get(d, (0, 0))[1] - a1 * d1.get(d, (0, 0))[0]) / n1 - (d2.get(d, (0, 0))[1] - a2 * d2.get(d, (0, 0))[0]) / n2 for d in days]
    return a1 - a2, math.sqrt(k / (k - 1) * sum(x * x for x in add)) if k > 1 else None


def t_of(diff, se):
    return None if diff is None or not se else diff / se


def judge(rows):
    """[(what, group, minutes)]: 'al' = may become a rule for buying, 'ele' = may become a reason to refuse, 'bos' = the filters choose nothing. None: too early"""
    days = sorted({r['t'] // 86400 for r in rows})
    if len(rows) < COINS or len(days) < DAYS:
        return None
    cut, out = days[len(days) // 2], []
    halves = lambda rs: [[r for r in rs if (r['t'] // 86400 < cut) == early] for early in (True, False)]        # noqa: E731
    fit = [r for r in rows if r['fit'] == 1]                                # the bot chooses from these
    for name in watch.GROUPS:
        mine, (inside, rest) = split(rows, name)[0], split(fit, name)
        for m, k in zip(watch.AFTER, KEYS):
            n, a, se = average(mine, k)
            if n >= LEAST and (t_of(a - COST, se) or 0) >= T and all((average(h, k)[1] or 0) > COST for h in halves(mine)):
                out.append(('al', name, m))
            few = min(average(inside, k)[0], average(rest, k)[0])
            if few >= LEAST and (t_of(*gap(inside, rest, k)) or 0) <= -T and all((gap(*h, k)[0] or 0) < 0 for h in zip(halves(inside), halves(rest))):
                out.append(('ele', name, m))
    if not any((t_of(*gap(*split(rows, 'sayıları bota uyan'), k)) or 0) >= 2 for k in KEYS):
        out.append(('bos', 'sayıları bota uyan', None))
    return out


def report(rows, n, faults):
    at = lambda t: D.datetime.fromtimestamp(t, D.timezone.utc).strftime('%d.%m %H:%M')        # noqa: E731
    days, told = len({r['t'] // 86400 for r in rows}), judge(rows)
    with_t = lambda x, t: x if told is None or t is None else f'{x} (t {t:+.1f})'        # noqa: E731   after a few days a t means nothing
    yield f'gözlem defteri: biten {n} coinin {len(rows)} tanesi elde, {days} gün' + (f' ({at(rows[0]["t"])} – {at(rows[-1]["t"])} UTC)' if rows else '')
    yield from (f'  UYUŞMAZLIK: {x}' for x in faults)
    yield f'{"":36}{"":>6}' + ''.join(f'{f"{m} dk":>20}' for m in watch.AFTER) + '     (t: ortalamanın 1,055\'ten farkı, günlerden)'
    for name in watch.GROUPS:
        mine = split(rows, name)[0]
        if mine:
            cells = [average(mine, k) for k in KEYS]
            yield f'{name:<36}{len(mine):>6}' + ''.join(f'{"—" if a is None else with_t(f"×{a:.2f}", t_of(a - COST, se) if k >= LEAST else None):>20}' for k, a, se in cells)
    d = [gap(*split(rows, 'sayıları bota uyan'), k) for k in KEYS]
    if any(x is not None for x, _ in d):
        yield 'uyan − uymayan: ' + ' · '.join(f'{m} dk {"—" if x is None else with_t(f"{x:+.2f}", t_of(x, se))}' for m, (x, se) in zip(watch.AFTER, d))
    if told is None:
        yield f'karar için erken: {len(rows)}/{COINS} coin, {days}/{DAYS} gün'
        return
    say = {'al': 'KARAR: "{}" {} dakikada masrafı güvenle geçiyor: alım kuralı adayı', 'ele': 'KARAR: botun seçebildikleri içinde "{}" {} dakikada ötekilerden kötü: eleme adayı',
           'bos': 'KARAR: "{}" coinler ötekilerden iyi değil: eldeki süzgeçler bir şey seçmiyor, yenisini ekleme'}
    yield from (say[w].format(g, m) for w, g, m in told)
    if not any(w == 'al' for w, _, _ in told):
        yield 'alınacak grup yok'


def main(paths):
    rows, n, faults = collect([load(p) for p in paths])
    print('\n'.join(report(rows, n, faults)))
    return 1 if faults or not rows else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
