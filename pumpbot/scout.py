"""Scout: lists freshly launched pump.fun coins and keeps the ones worth a closer look."""
from . import config as C, curve


def wrong_age(c: dict, now: float) -> str | None:
    """why a coin is nothing for us, whatever it costs now"""
    if c.get('complete'):
        return 'eğriden mezun olmuş'
    age = now - c['created'] if c.get('created') else None
    if age is None:
        return 'yaş bilinmiyor'
    if age < C.SCOUT_MIN_AGE_S:
        return 'çok yeni'
    return 'çok eski' if age > C.SCOUT_MAX_AGE_S else None


def of_now(c: dict, f: dict | None, sol_usd: float) -> dict:
    """GeckoTerminal's list may be a minute and a half old, the coin's page (Source.facts) a few seconds: its price counts. pump.fun's own list has the reserves."""
    if not f:
        return c
    c = {**c, 'socials': max(c.get('socials') or 0, f['socials'])}
    if c.get('src') == 'pump.fun' or not f['px'] or f['px'] <= 0:
        return c
    return {**c, 'price_usd': f['px'], 'mcap_usd': f['px'] * 1e9, **(curve.state_from_price(f['px'] / sol_usd) or {'v_sol': None, 'v_tok': None, 'real_sol': None})}


def scan(coins: list, now: float, seen: dict, sol_usd: float, facts: dict | None = None) -> tuple[list, dict]:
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
        why = wrong_age(c, now)
        if why:
            no(why); continue
        c = of_now(c, (facts or {}).get(c['mint']), sol_usd)
        age = now - c['created']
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
