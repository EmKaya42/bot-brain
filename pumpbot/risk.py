"""Risk: how much to put in, and whether a new entry is allowed at all."""
from . import config as C


def blocked(state: dict, equity: float) -> str | None:
    if len(state['positions']) >= C.MAX_OPEN:
        return f'en fazla {C.MAX_OPEN} açık pozisyon'
    day0 = state['day']['eq']
    if day0 and (equity - day0) / day0 <= -C.DAY_MAX_LOSS:
        return f'günlük kayıp limiti (%{C.DAY_MAX_LOSS * 100:.0f}) doldu, yeni alımlar gece 03.00\'te (TSİ) başlar'
    if state['cash'] < C.MIN_STAKE_USD + C.TX_FEE_USD:
        return 'nakit yetersiz'
    return None


def size(state: dict, equity: float, conf: float) -> float:
    pct = C.STAKE_PCT_HIGH if conf >= C.HIGH_CONF else C.STAKE_PCT
    usd = max(C.MIN_STAKE_USD, equity * pct)
    return round(min(usd, state['cash'] - C.TX_FEE_USD), 4)
