"""Scout: lists freshly launched pump.fun coins and keeps the ones worth a closer look."""
from . import config as C


def scan(coins: list, now: float, seen: dict, sol_usd: float) -> tuple[list, dict]:
    """Returns (candidates best first, counts of why the rest were dropped)."""
    drop: dict[str, int] = {}
    out = []

    def no(why):
        drop[why] = drop.get(why, 0) + 1

    for c in coins:
        if not c.get('mint'):
            continue
        if now - seen.get(c['mint'], -1e9) < C.SCOUT_RECHECK_S:
            no('az önce incelendi'); continue
        if c.get('complete'):
            no('eğriden mezun olmuş'); continue
        age = now - c['created'] if c.get('created') else None
        if age is None:
            no('yaş bilinmiyor'); continue
        if age < C.SCOUT_MIN_AGE_S:
            no('çok yeni'); continue
        if age > C.SCOUT_MAX_AGE_S:
            no('çok eski'); continue
        m = (c.get('mcap_usd') or 0) / sol_usd          # market cap in SOL
        if m < C.SCOUT_MIN_MCAP_SOL:
            no('piyasa değeri düşük'); continue
        if m > C.SCOUT_MAX_MCAP_SOL:
            no('piyasa değeri yüksek'); continue
        # prefer coins that already climbed off the launch price but are far from graduation, a few minutes old
        score = min(m / 80, 1) * 50 + (1 - abs(age - 300) / C.SCOUT_MAX_AGE_S) * 30 + (c.get('socials') or 0) * 7
        out.append({**c, 'age': age, 'mcap_sol': round(m, 1), 'scout': round(score, 1)})
    out.sort(key=lambda c: -c['scout'])
    return out, drop
