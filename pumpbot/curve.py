"""Pump.fun bonding curve math (virtual constant product). Raw units: lamports and 6-decimal token units."""
import hashlib

LAMPORTS = 1_000_000_000
TOKEN_UNIT = 1_000_000
TOTAL_SUPPLY_RAW = 1_000_000_000 * TOKEN_UNIT
INIT_V_SOL = 30 * LAMPORTS
INIT_V_TOK = 1_073_000_000 * TOKEN_UNIT
GRADUATION_REAL_SOL = 85 * LAMPORTS

PROGRAM = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P'
B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
P = 2 ** 255 - 19                                # the field of Solana's keys (ed25519)
D = -121665 * pow(121666, -1, P) % P


def _bytes(s: str) -> bytes | None:
    """the 32 bytes behind an address; None when it is none"""
    n = 0
    for ch in s:
        if ch not in B58:
            return None
        n = n * 58 + B58.index(ch)
    return n.to_bytes(32, 'big') if 32 <= len(s) <= 44 and n < 1 << 256 else None


def address(mint: str) -> str | None:
    """Where the curve of a coin lives, computed from the coin's own address. GeckoTerminal calls the coin's pool by this name, and no longer tells it once the coin
    has left the curve. (The address of a program's account: the first hash, counted down from 255, that is not a public key, i.e. not a point of ed25519.)"""
    raw = _bytes(mint)
    for bump in range(255, -1, -1) if raw else ():
        h = hashlib.sha256(b'bonding-curve' + raw + bytes([bump]) + _bytes(PROGRAM) + b'ProgramDerivedAddress').digest()
        y2 = pow(int.from_bytes(h, 'little') % 2 ** 255, 2, P)
        if pow((y2 - 1) * (D * y2 + 1), (P - 1) // 2, P) > 1:              # x² = (y² − 1) / (D·y² + 1) has no root
            n, s = int.from_bytes(h, 'big'), ''
            while n:
                n, r = divmod(n, 58)
                s = B58[r] + s
            return '1' * (32 - len(h.lstrip(b'\0'))) + s
    return None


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
    source only reports a price (GeckoTerminal, Jupiter)."""
    if not px_sol or not 0 < px_sol < 1:             # a billion SOL for the whole coin: no price at all
        return None
    p_raw = px_sol * LAMPORTS / TOKEN_UNIT           # lamports per raw token unit
    v_sol = int((INIT_V_SOL * INIT_V_TOK * p_raw) ** 0.5)
    if v_sol < INIT_V_SOL * 0.98:
        return None                                  # below the launch price: not a curve price
    v_tok = INIT_V_SOL * INIT_V_TOK // v_sol
    return {'v_sol': v_sol, 'v_tok': v_tok, 'real_sol': max(0, v_sol - INIT_V_SOL)}
