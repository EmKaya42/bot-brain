"""Exit: stop-loss, early stop, take-profit, trailing stop, time stop, developer-sell exit.

Between two checks the 1-minute K-line is walked candle by candle, so a stop or target hit while nobody was
looking is filled at its trigger price (or at the candle's open when the price gapped through it).
Inside one candle the stop is assumed to come first (the cautious reading).
"""
from . import config as C


def stop_level(p: dict) -> float:
    if not p['tp1']:
        return p['entry'] * (1 + C.HARD_SL)
    return max(p['entry'] * 1.03, p['peak'] * (1 - C.TRAIL_FROM_PEAK))   # break-even (+fees) or the trail


def evaluate(p: dict, candles: list, trades_new: list, tape_now: dict | None, cur_px: float | None, now: float) -> list:
    acts = []
    for k in candles:
        if k['t'] < p['opened'] or k['t'] + 60 <= p['last_check']:   # skip the entry candle (its low may predate us) and old ones
            continue
        stop = stop_level(p)
        if k['l'] <= stop:
            return acts + [{'type': 'close', 'px': min(stop, k['o']), 'why': 'iz süren stop' if p['tp1'] else f'zarar durdur −%{abs(C.HARD_SL) * 100:.0f}'}]
        tgt = p['entry'] * (1 + C.TP1)
        if not p['tp1'] and k['h'] >= tgt:
            acts.append({'type': 'partial', 'frac': C.TP1_FRAC, 'px': max(tgt, k['o']), 'why': f'kâr al +%{C.TP1 * 100:.0f} (yarısı)'})
            p['tp1'] = True
        p['peak'] = max(p['peak'], k['h'])

    age = now - p['opened']
    if any(t.get('user') == p.get('creator') and not t['buy'] and t['t'] >= p['opened'] for t in trades_new):
        return acts + [{'type': 'close', 'px': None, 'why': 'geliştirici sattı'}]
    if cur_px:
        p['peak'] = max(p['peak'], cur_px)
        pnl = cur_px / p['entry'] - 1
        if not p['tp1'] and cur_px >= p['entry'] * (1 + C.TP1):
            acts.append({'type': 'partial', 'frac': C.TP1_FRAC, 'px': None, 'why': f'kâr al +%{C.TP1 * 100:.0f} (yarısı)'})
            p['tp1'] = True
        if cur_px <= stop_level(p):
            return acts + [{'type': 'close', 'px': None, 'why': 'iz süren stop' if p['tp1'] else f'zarar durdur −%{abs(C.HARD_SL) * 100:.0f}'}]
        if age < C.EARLY_WINDOW_S and pnl <= C.EARLY_SL and tape_now and tape_now['share'] < 0.5:
            return acts + [{'type': 'close', 'px': None, 'why': f'erken stop: %{pnl * 100:.0f} ve alıcılar çekiliyor'}]
        if not p['tp1'] and age >= C.TIME_STOP_S and pnl < C.TIME_STOP_MIN:
            return acts + [{'type': 'close', 'px': None, 'why': f'süre doldu ({C.TIME_STOP_S // 60} dk, %{pnl * 100:+.0f})'}]
    if age >= C.MAX_HOLD_S:
        return acts + [{'type': 'close', 'px': None, 'why': f'en uzun tutma süresi ({C.MAX_HOLD_S // 60} dk)'}]
    if cur_px is None and age >= 10 * 60:
        return acts + [{'type': 'close', 'px': None, 'why': 'fiyat verisi yok'}]
    return acts
