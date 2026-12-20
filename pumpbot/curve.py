"""Pump.fun bonding curve math (virtual constant product). Raw units: lamports and 6-decimal token units."""

LAMPORTS = 1_000_000_000
TOKEN_UNIT = 1_000_000
TOTAL_SUPPLY_RAW = 1_000_000_000 * TOKEN_UNIT
INIT_V_SOL = 30 * LAMPORTS
INIT_V_TOK = 1_073_000_000 * TOKEN_UNIT
GRADUATION_REAL_SOL = 85 * LAMPORTS


def buy_tokens(v_sol: int, v_tok: int, sol_in: int, real_tok: int | None = None) -> int:
    """Tokens (raw) received for sol_in lamports that reach the curve (fee already taken)."""
    if sol_in <= 0:
        return 0
    k = v_sol * v_tok
    out = v_tok - (k // (v_sol + sol_in) + 1)
    return max(0, min(out, real_tok) if real_tok is not None else out)


def sell_sol(v_sol: int, v_tok: int, tokens_in: int, real_sol: int | None = None) -> int:
    """Lamports out of the curve for tokens_in raw tokens (before the fee)."""
    if tokens_in <= 0:
        return 0
    k = v_sol * v_tok
    out = v_sol - k // (v_tok + tokens_in) - 1
    return max(0, min(out, real_sol) if real_sol is not None else out)


def spot_price_sol(v_sol: int, v_tok: int) -> float:
    """SOL per whole token."""
    return (v_sol / LAMPORTS) / (v_tok / TOKEN_UNIT)


def mcap_sol(v_sol: int, v_tok: int) -> float:
    return spot_price_sol(v_sol, v_tok) * TOTAL_SUPPLY_RAW / TOKEN_UNIT


def fill_pct(real_sol: int) -> float:
    return real_sol / GRADUATION_REAL_SOL * 100


def buy_impact(v_sol: int, v_tok: int, sol_in: int) -> float:
    """Price impact of a buy, as a fraction (0.03 = 3%)."""
    tok = buy_tokens(v_sol, v_tok, sol_in)
    if tok == 0:
        return float('inf')
    return (sol_in / tok) / (v_sol / v_tok) - 1


def state_from_price(px_sol: float) -> dict | None:
    """Curve reserves from the spot price alone (SOL per whole token). The virtual product k never changes on the curve,
    so price p = v_sol/v_tok and k = v_sol·v_tok give v_sol = √(k·p). Lets Route use exact curve math when the data
    source only reports a price (GeckoTerminal, DexScreener)."""
    if not px_sol or px_sol <= 0:
        return None
    p_raw = px_sol * LAMPORTS / TOKEN_UNIT           # lamports per raw token unit
    v_sol = int((INIT_V_SOL * INIT_V_TOK * p_raw) ** 0.5)
    if v_sol < INIT_V_SOL * 0.98:
        return None                                  # below the launch price: not a curve price
    v_tok = INIT_V_SOL * INIT_V_TOK // v_sol
    return {'v_sol': v_sol, 'v_tok': v_tok, 'real_sol': max(0, v_sol - INIT_V_SOL)}
