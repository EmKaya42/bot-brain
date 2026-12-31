"""Route: prices each fill. PAPER ONLY: nothing is signed or sent.

In order: Jupiter's quote for exactly this size, asked at the moment of the order (pump.fun's fee is inside; coins on the curve get one too) → the curve math from
the price on the coin's page → that price with a slippage allowance. A list or a service that may be minutes late never tells what a buy costs: on 31 December
2026 a coin was "bought" at a third of its price and "won" 129% within 23 seconds. On top come a network fee per transaction and a latency penalty, because a
real bot would not be first in the block. Before a coin is bought the exchange is asked for the way back too: what nobody takes back is worth nothing.
"""
from . import config as C, curve
from .sources import SOL_MINT


def on_curve(coin: dict) -> bool:
    return bool(coin.get('v_sol') and coin.get('v_tok') and not coin.get('complete'))


def spot_usd(coin: dict, sol_usd: float, candles: list | None = None) -> float | None:
    """USD per token without costs. px = the price of this moment, when somebody has told it (scout.priced)"""
    if coin.get('px'):
        return coin['px']
    if on_curve(coin):
        return curve.spot_price_sol(coin['v_sol'], coin['v_tok']) * sol_usd
    if candles:
        return candles[-1]['c']
    if coin.get('price_usd'):
        return coin['price_usd']
    return coin['mcap_usd'] / 1e9 if coin.get('mcap_usd') else None


def buy(coin: dict, usd: float, sol_usd: float, src=None) -> dict:
    """{tokens, cost, px: USD per token with all costs, now: the price of this moment without them, venue, impact}, or {why}: why nothing was bought."""
    net, known = usd - C.TX_FEE_USD, coin.get('px')
    lam = int(net / sol_usd * curve.LAMPORTS)
    q = src.quote(SOL_MINT, coin['mint'], lam) if src and lam > 0 else None
    impact = curve.buy_impact(coin['v_sol'], coin['v_tok'], lam) if on_curve(coin) and lam > 0 else (q or {}).get('impact') or 0.0
    if q:
        got, venue = q['out'] / curve.TOKEN_UNIT, f'Jupiter ({q["route"]})'
        now = net * (1 - C.PUMP_FEE) / got
        apart = max(now / known, known / now) - 1 if known else 0
        if apart > C.PRICE_GAP:
            return {'why': f'iki fiyat arasında %{apart * 100:.0f} fark var'}
        back = src.quote(coin['mint'], SOL_MINT, q['out'])
        if back is None and src.no_route:
            return {'why': 'geri satılamıyor'}
        if back and back['out'] < lam * C.BACK_MIN:
            return {'why': f'hemen geri satılsa paranın {C.part(100 - back["out"] / lam * 100)} gidiyor'}
    elif not known:
        return {'why': 'taze fiyat yok'}
    elif on_curve(coin):
        got, now, venue = curve.buy_tokens(coin['v_sol'], coin['v_tok'], int(lam * (1 - C.PUMP_FEE))) / curve.TOKEN_UNIT, known, 'pump.fun eğrisi'
    else:
        got, now, venue, impact = net / known * (1 - C.PUMP_FEE - C.FALLBACK_SLIP), known, 'son fiyat (tahmini)', C.FALLBACK_SLIP
    if got <= 0:
        return {'why': 'tutar masrafı karşılamıyor'}
    tokens = got * (1 - C.LATENCY_SLIP)
    return {'tokens': tokens, 'cost': usd, 'px': usd / tokens, 'now': now, 'venue': venue, 'impact': round(impact, 4)}


def sell(coin: dict, tokens: float, sol_usd: float, src=None, at_px: float | None = None, candles=None, last: float | None = None) -> dict:
    """at_px: a stop / target price hit between checks (from the K-line); otherwise sell at the current market.
    last: the last price seen, used only when no source knows today's (an outage is not a total loss)."""
    raw, keep = int(tokens * curve.TOKEN_UNIT), (1 - C.PUMP_FEE) * (1 - C.LATENCY_SLIP)
    if at_px is not None:
        impact = 0.0
        if on_curve(coin):   # impact of this size at today's reserves
            spot = curve.spot_price_sol(coin['v_sol'], coin['v_tok']) * tokens
            impact = max(0.0, 1 - curve.sell_sol(coin['v_sol'], coin['v_tok'], raw) / curve.LAMPORTS / spot) if spot else 0.0
        usd, venue = tokens * at_px * (1 - impact) * keep, 'dakikalık fiyat'
    else:
        q = src.quote(coin['mint'], SOL_MINT, raw) if src else None
        offer = q['out'] / curve.LAMPORTS * sol_usd if q else None
        if q and not (coin.get('px') and offer > tokens * coin['px'] * (1 + C.PRICE_GAP)):          # far above the page: not believed, the lower one counts
            usd, venue = offer * (1 - C.LATENCY_SLIP), f'Jupiter ({q["route"]})'
        elif on_curve(coin):   # no cap at the SOL that lies in the curve: ours would be in there, so the last one out gets the price of the launch
            usd, venue = curve.sell_sol(coin['v_sol'], coin['v_tok'], raw) / curve.LAMPORTS * keep * sol_usd, 'pump.fun eğrisi'
        else:
            px = spot_usd(coin, sol_usd, candles) or last or 0
            usd, venue = tokens * px * (1 - C.PUMP_FEE - C.FALLBACK_SLIP - C.LATENCY_SLIP), 'son fiyat (tahmini)'
    return {'usd': max(0.0, usd - C.TX_FEE_USD), 'venue': venue}
