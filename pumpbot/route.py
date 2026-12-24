"""Route: prices each fill. PAPER ONLY: nothing is signed or sent.

Venue, in order: the pump.fun bonding curve (exact curve math from the coin's reserves) → a Jupiter quote
(graduated coins) → last price with a slippage allowance. Fees: pump.fun 1% each side, a network/priority fee per
transaction, and a latency penalty because a real bot would not be first in the block.
"""
from . import config as C, curve
from .sources import SOL_MINT


def spot_usd(coin: dict, sol_usd: float, candles: list | None = None) -> float | None:
    if coin.get('v_sol') and coin.get('v_tok') and not coin.get('complete'):
        return curve.spot_price_sol(coin['v_sol'], coin['v_tok']) * sol_usd
    if candles:
        return candles[-1]['c']
    if coin.get('price_usd'):
        return coin['price_usd']
    return coin['mcap_usd'] / 1e9 if coin.get('mcap_usd') else None


def buy(coin: dict, usd: float, sol_usd: float, src=None, candles=None) -> dict | None:
    net = usd - C.TX_FEE_USD
    if net <= 0:
        return None
    sol_in = net / sol_usd
    if coin.get('v_sol') and coin.get('v_tok') and not coin.get('complete'):
        raw = curve.buy_tokens(coin['v_sol'], coin['v_tok'], int(sol_in * (1 - C.PUMP_FEE) * curve.LAMPORTS))
        tokens, venue = raw / curve.TOKEN_UNIT * (1 - C.LATENCY_SLIP), 'pump.fun eğrisi'
        impact = curve.buy_impact(coin['v_sol'], coin['v_tok'], int(sol_in * curve.LAMPORTS))
    else:
        q = src.quote(SOL_MINT, coin['mint'], int(sol_in * curve.LAMPORTS)) if src else None
        if q:
            tokens, venue, impact = q['out'] / curve.TOKEN_UNIT * (1 - C.LATENCY_SLIP), f'Jupiter ({q["route"]})', q['impact']
        else:
            px = spot_usd(coin, sol_usd, candles)
            if not px:
                return None
            tokens, venue, impact = net / px * (1 - C.PUMP_FEE - C.FALLBACK_SLIP - C.LATENCY_SLIP), 'son fiyat (tahmini)', C.FALLBACK_SLIP
    if tokens <= 0:
        return None
    return {'tokens': tokens, 'cost': usd, 'px': usd / tokens, 'venue': venue, 'impact': round(impact, 4)}


def sell(coin: dict, tokens: float, sol_usd: float, src=None, at_px: float | None = None, candles=None, last: float | None = None) -> dict:
    """at_px: a stop / target price hit between checks (from the K-line); otherwise sell at the current market.
    last: the last price seen, used only when no source knows today's (an outage is not a total loss)."""
    live = coin.get('v_sol') and coin.get('v_tok') and not coin.get('complete')
    if at_px is not None:
        impact = 0.0
        if live:   # impact of this size at today's reserves
            raw = int(tokens * curve.TOKEN_UNIT)
            sol = curve.sell_sol(coin['v_sol'], coin['v_tok'], raw) / curve.LAMPORTS
            spot = curve.spot_price_sol(coin['v_sol'], coin['v_tok']) * tokens
            impact = max(0.0, 1 - sol / spot) if spot else 0.0
        gross = tokens * at_px * (1 - impact)
        usd, venue = gross * (1 - C.PUMP_FEE) * (1 - C.LATENCY_SLIP) - C.TX_FEE_USD, 'tetik fiyatı (K-line)'
    elif live:
        sol = curve.sell_sol(coin['v_sol'], coin['v_tok'], int(tokens * curve.TOKEN_UNIT), coin.get('real_sol')) / curve.LAMPORTS
        usd, venue = sol * (1 - C.PUMP_FEE) * (1 - C.LATENCY_SLIP) * sol_usd - C.TX_FEE_USD, 'pump.fun eğrisi'
    else:
        q = src.quote(coin['mint'], SOL_MINT, int(tokens * curve.TOKEN_UNIT)) if src else None
        if q:
            usd, venue = q['out'] / curve.LAMPORTS * (1 - C.LATENCY_SLIP) * sol_usd - C.TX_FEE_USD, f'Jupiter ({q["route"]})'
        else:
            px = spot_usd(coin, sol_usd, candles) or last or 0
            usd, venue = tokens * px * (1 - C.PUMP_FEE - C.FALLBACK_SLIP - C.LATENCY_SLIP) - C.TX_FEE_USD, 'son fiyat (tahmini)'
    return {'usd': max(0.0, usd), 'venue': venue}
