"""Tape: who is buying right now. Buy pressure, unique buyers, big ("smart money") buys, K-line momentum."""
from . import config as C


def _clamp(x, lo=0.0, hi=1.0):
    return max(lo, min(hi, x))


def enough(buys: int, share: float, buyers: int) -> bool:
    return buys >= C.TAPE_MIN_BUYS and share >= C.TAPE_MIN_BUY_SHARE and buyers >= C.TAPE_MIN_BUYERS


def from_page(f: dict, share: float | None) -> dict:
    """The same question answered by the coin's page alone (page.py). Every trade of the five minutes is in these counts, a trade list may end earlier; but the
    page does not say who bought, so its wallets are buyers and sellers together. A share nobody tells refuses nothing: the trade list will tell."""
    n, m, who = f['buys'] or 0, f['sells'] or 0, f['traders'] or 0
    why = [f'{n} alış / {m} satış (son {C.TAPE_WINDOW_S // 60} dk), alış payı ' + ('bilinmiyor' if share is None else f'%{share * 100:.0f}'), f'{who} cüzdan işlem yapmış']
    if f['chg'] is not None:
        why.append(f'fiyat 5 dk: {C.pct(f["chg"] / 100)}')
    return {'ok': enough(n, C.TAPE_MIN_BUY_SHARE if share is None else share, who), 'score': 0, 'buys': n, 'sells': m, 'share': None if share is None else round(share, 3), 'wallets': who, 'mom3': None,
            'dev_sold': False, 'why': why}


def analyze(trades: list, candles: list, now: float, creator: str | None = None) -> dict:
    w = [t for t in trades if t.get('t') and t['t'] >= now - C.TAPE_WINDOW_S]
    buys = [t for t in w if t['buy']]
    sells = [t for t in w if not t['buy']]
    buy_sol, sell_sol = sum(t['sol'] for t in buys), sum(t['sol'] for t in sells)
    share = buy_sol / (buy_sol + sell_sol) if buy_sol + sell_sol > 0 else 0.0
    buyers = len({t['user'] for t in buys if t.get('user')})
    big = [t for t in buys if t['sol'] >= C.TAPE_BIG_BUY_SOL]
    big_sell = [t for t in sells if t['sol'] >= C.TAPE_BIG_BUY_SOL]
    net = buy_sol - sell_sol
    dev_sold = bool(creator) and any(t.get('user') == creator and not t['buy'] for t in trades)

    mom3 = vol_trend = None
    ks = [k for k in candles if k.get('c')]
    if len(ks) >= 4:
        mom3 = ks[-1]['c'] / ks[-4]['c'] - 1
    if len(ks) >= 6:
        v_now, v_before = sum(k['v'] or 0 for k in ks[-3:]), sum(k['v'] or 0 for k in ks[-6:-3])
        vol_trend = v_now / v_before if v_before > 0 else None

    score = (_clamp((share - 0.5) / 0.25) * 30 + _clamp(buyers / 15) * 20 + _clamp(net / 5) * 15
             + _clamp((len(big) - len(big_sell)) / 3) * 15
             + (_clamp(mom3 / 0.3, -1, 1) * 10 if mom3 is not None else 0)
             + (_clamp((vol_trend - 1) / 1.5) * 10 if vol_trend is not None else 0))
    ok = enough(len(buys), share, buyers)
    why = []
    why.append(f'{len(buys)} alış / {len(sells)} satış (son {C.TAPE_WINDOW_S // 60} dk), alış payı %{share * 100:.0f}')
    why.append(f'{buyers} farklı alıcı, net {net:+.2f} SOL')
    if big or big_sell:
        why.append(f'büyük para: {len(big)} alış ≥{C.TAPE_BIG_BUY_SOL:g} SOL, {len(big_sell)} satış')
    if mom3 is not None:
        why.append(f'K-line 3 dk: {C.pct(mom3)}' + (f', hacim ×{vol_trend:.1f}' if vol_trend else ''))
    if dev_sold:
        why.append('geliştirici satış yapmış')
    return {'ok': ok, 'score': round(score, 1), 'buys': len(buys), 'sells': len(sells), 'share': round(share, 3),
            'buyers': buyers, 'net_sol': round(net, 3), 'big': len(big), 'big_sell': len(big_sell),
            'mom3': None if mom3 is None else round(mom3, 4), 'vol_trend': None if vol_trend is None else round(vol_trend, 2),
            'dev_sold': dev_sold, 'why': why}
