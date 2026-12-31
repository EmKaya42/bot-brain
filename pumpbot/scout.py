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


def wrong_size(mcap_sol: float) -> str | None:
    if mcap_sol < C.SCOUT_MIN_MCAP_SOL:
        return 'piyasa değeri düşük'
    return 'piyasa değeri yüksek' if mcap_sol > C.SCOUT_MAX_MCAP_SOL else None


def priced(c: dict, px: float, sol_usd: float) -> dict:
    """the coin at the price of this moment (USD per token): px marks it as such, the market value and the reserves of the curve follow from it"""
    own = None if c.get('complete') else curve.state_from_price(px / sol_usd)
    return {**c, 'px': px, 'price_usd': px, 'mcap_usd': px * 1e9, **(own or {'v_sol': None, 'v_tok': None, 'real_sol': None})}


def from_page(c: dict, f: dict, sol_usd: float) -> dict:
    """The coin with what its page (Source.facts) says of this moment: whether it has left the curve, and the price. The page is a few seconds old; the lists are
    30 to 90, DexScreener may be minutes late (measured 31 Dec 2026)."""
    if f.get('graduated'):
        c = {**c, 'complete': True, 'pool': f.get('pool') or c.get('pool')}
    px = f.get('px') or 0
    return priced(c, px, sol_usd) if px > 0 else c


def of_now(c: dict, f: dict | None, sol_usd: float) -> dict:
    return from_page({**c, 'socials': max(c.get('socials') or 0, f['socials'])}, f, sol_usd) if f else c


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
        why = wrong_age(c, now) or wrong_size(m)        # its page may know that it has just left the curve
        if why:
            no(why); continue
        # prefer coins that already climbed off the launch price but are far from graduation, a few minutes old
        score = min(m / 80, 1) * 50 + (1 - abs(age - 300) / C.SCOUT_MAX_AGE_S) * 30 + (c.get('socials') or 0) * 7
        out.append({**c, 'age': age, 'mcap_sol': round(m, 1), 'scout': round(score, 1)})
    out.sort(key=lambda c: -c['scout'])
    return out, drop
