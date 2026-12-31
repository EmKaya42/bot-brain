"""Page: what one request tells about all fresh coins at once (Source.facts: Jupiter's page of a coin): who made it, who holds it, who traded it in the last five
minutes. Lists of single trades are scarce (a handful per look), so they go to the coins that can still pass. The others are refused here, by the limits of Check
and Tape, and the panel shows why."""
from . import brain, check, tape


def told(f: dict | None) -> bool:
    """does the page say anything about the trades? (a count it leaves out next to others is a zero, all of them missing is "unknown")"""
    return bool(f) and any(f[k] is not None for k in ('buys', 'sells', 'traders'))


def share(f: dict) -> float | None:
    """part of the last five minutes' money that went in; None: nobody tells"""
    b, s = f['buy_usd'] or 0, f['sell_usd'] or 0
    return b / (b + s) if b + s > 0 else None


def judge(coin: dict, f: dict) -> tuple[dict, dict]:
    """(tape, check) as far as the page alone tells"""
    return tape.from_page(f, share(f)), check.analyze(coin, [], None, None, f)


def gate(t: dict, k: dict) -> str | None:
    return brain.gate(t, k)


def sort(cands: list, facts: dict) -> tuple[list, list]:
    """(coins to study: the ones whose page says yes, then the ones without a page; refused coins with their (tape, check), the most traded first)"""
    yes, unknown, no = [], [], []
    for c in cands:
        f = facts.get(c['mint'])
        if not told(f):
            unknown.append(c)
            continue
        t, k = judge(c, f)
        if gate(t, k) is None:
            yes.append(c)
        else:
            no.append((c, t, k))
    return yes + unknown, sorted(no, key=lambda x: -(facts[x[0]['mint']]['traders'] or 0))
