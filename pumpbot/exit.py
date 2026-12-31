"""Exit: stop-loss, early stop, take-profit, trailing stop, time stop, developer-sell exit.

The same rules in two situations:
  · a look (`evaluate`): the last look is seconds ago. The 1-minute K-line in between is walked for stops and targets, then everything is judged at
    the price of this moment.
  · a playback (`replay`): nobody looked for minutes (the server looks every 15, a pump.fun coin lives for minutes). Every finished minute since the
    last look is walked in its order and judged at its end, as if the bot had been watching; each exit gets the time and the price of its own minute.

Inside one candle the stop is assumed to come first, and it is filled at the worst of its trigger, the candle's open and the candle's close: these coins
fall in one trade, nobody gets out at −18% on the way down (the cautious reading). The candle that is still running at a look is read again at the next
one: only a new low or a new high counts then, because the old ones were judged with the stop of that moment (the low before a target must not hit the
higher stop after it). Nothing is decided on missing data: a minute no source can tell about stops the playback, no price = wait.
"""
from . import config as C


def stop_level(p: dict) -> float:
    if not p['tp1']:
        return p['entry'] * (1 + C.HARD_SL)
    return max(p['entry'] * 1.03, p['peak'] * (1 - C.TRAIL_FROM_PEAK))   # break-even (+fees) or the trail


def _close(px, why):
    return {'type': 'close', 'px': px, 'why': why}


def _half(px):
    return {'type': 'partial', 'frac': C.TP1_FRAC, 'px': px, 'why': f'kâr al +%{C.TP1 * 100:.0f} (yarısı)'}


def _stopped(p):
    return 'iz süren stop' if p['tp1'] else f'zarar durdur −%{abs(C.HARD_SL) * 100:.0f}'


def in_candle(p: dict, k: dict, old: dict | None) -> list:
    """Stop and target inside one candle. old: what an earlier look has read of it {t, l, h}."""
    stop, acts = stop_level(p), []
    if k['l'] <= stop and (not old or k['l'] < old['l']):
        return [_close(min(stop, k['c']) if old else min(stop, k['o'], k['c']), _stopped(p))]
    tgt = p['entry'] * (1 + C.TP1)
    if not p['tp1'] and k['h'] >= tgt and (not old or k['h'] > old['h']):
        acts.append(_half(tgt if old else max(tgt, k['o'])))
        p['tp1'] = True
    p['peak'] = max(p['peak'], k['h'])
    p['seen_c'] = {'t': k['t'], 'l': k['l'], 'h': k['h']}
    return acts


def at_moment(p: dict, px: float, t: float, fading: bool, dev_sold: bool, market: bool = False) -> list:
    """Everything that is judged at one price at one moment. market: sold at today's market (a look), otherwise at this price (a playback)."""
    fill, acts = None if market else px, []
    if dev_sold:
        return [_close(fill, 'geliştirici sattı')]
    p['peak'] = max(p['peak'], px)
    age, pnl = t - p['opened'], px / p['entry'] - 1
    if not p['tp1'] and px >= p['entry'] * (1 + C.TP1):
        acts.append(_half(fill))
        p['tp1'] = True
    if px <= stop_level(p):
        return acts + [_close(fill, _stopped(p))]
    if age < C.EARLY_WINDOW_S and pnl <= C.EARLY_SL and fading:
        return acts + [_close(fill, f'erken stop: {C.pct(pnl)} ve alıcılar çekiliyor')]
    if not p['tp1'] and age >= C.TIME_STOP_S and pnl < C.TIME_STOP_MIN:
        return acts + [_close(fill, f'süre doldu ({C.TIME_STOP_S // 60} dk, {C.pct(pnl)})')]
    if age >= C.MAX_HOLD_S:
        return acts + [_close(fill, f'en uzun tutma süresi ({C.MAX_HOLD_S // 60} dk)')]
    return acts


def evaluate(p: dict, candles: list, trades_new: list, tape_now: dict | None, cur_px: float | None, now: float) -> list:
    """A look."""
    acts = []
    seen = p.get('seen_c')                                           # the last candle read at an earlier look: {t, l, h}
    for k in candles:
        if k['t'] < p['opened'] or (seen and k['t'] < seen['t']):
            continue                                                 # the entry candle (its low may predate us) and those read before
        acts += in_candle(p, k, seen if seen and seen['t'] == k['t'] else None)
        if acts and acts[-1]['type'] == 'close':
            return acts
    if not cur_px:                                                   # nobody knows the price now: sell blind only when it stays so
        b = p.get('blind') or {'t': now, 'n': 0}
        for n, s in C.NO_DATA:
            if b['n'] >= n and now - b['t'] >= s:
                return acts + [_close(None, f'{(now - b["t"]) / 60:.0f} dk fiyat verisi yok (son görülen fiyattan)')]
        return acts
    dev = bool(p.get('creator')) and any(t.get('user') == p['creator'] and not t['buy'] and t['t'] >= p['opened'] for t in trades_new)
    had, run = p['tp1'], int(now // 60) * 60
    acts += at_moment(p, cur_px, now, bool(tape_now) and tape_now['share'] < 0.5, dev, market=True)
    if p['tp1'] and not had and (p.get('seen_c') or {'t': 0})['t'] < run:
        p['seen_c'] = {'t': run, 'l': 0, 'h': 0}                     # the higher stop begins here: a low before it, read later, must not hit it
    return acts


def replay(p: dict, hist: list | None, candles: list, trades: list, now: float) -> list:
    """A playback of the finished minutes since the last look, as far as the sources can tell. Each action gets its time `t`; p['looked'] moves on to
    the end of the last minute that could be judged. It can be called again when more is known.

    hist: 1-minute history (None = no answer); a minute is missing in it when nobody traded. candles: the K-line made from the trade list, which may
    have been cut off at its start. The price of a minute without a trade is the last one before it."""
    ks = {k['t']: k for k in candles}
    ks.update({k['t']: k for k in hist or []})
    ends = sorted((k['t'] + 60, k['c']) for k in ks.values())
    h_to = max(hist[-1]['t'] + 60, now - C.HIST_LAG_S) if hist else float('-inf')
    k_from, k_to = float('inf'), float('-inf')
    if candles:                                                      # a short list has lost nothing: it begins with the launch (or where the coin went when it left the curve)
        k_from = float('-inf') if 0 < len(trades) < C.TRADES_CUT and not (p.get('coin') or {}).get('complete') else candles[0]['t'] + 60
        k_to = max(candles[-1]['t'], now - C.TRADE_LAG_S)            # a later trade shows that a minute is complete, so does some time
    dev_t = min((t['t'] for t in trades if p.get('creator') and t.get('user') == p['creator'] and not t['buy'] and t['t'] >= p['opened']), default=None)

    def known(m):
        return m + 60 <= h_to or (m >= k_from and m + 60 <= k_to)

    def price(t, before):
        """the last price at the time t; before: what counts when the K-line starts later"""
        return next((c for end, c in reversed(ends) if end <= t), before)

    seen, acts = p.get('seen_c'), []
    m = seen['t'] if seen else int(-(-p['opened'] // 60) * 60)       # the first full minute after the entry
    if seen and not known(m) and m + 60 <= p['looked']:
        m += 60                                                      # read and judged at an earlier look, no need to read it again
    px = price(m, p['last_px'])
    start = ks[min(ks)]['o'] if ks else px
    while known(m):
        k, end, a = ks.get(m), m + 60, []
        if k:
            a, px = in_candle(p, k, seen if seen and seen['t'] == m else None), k['c']
        else:
            p['seen_c'] = {'t': m, 'l': px, 'h': px}
        if end > p['looked'] and not (a and a[-1]['type'] == 'close'):
            # on the curve the price moves with every SOL that goes in or out, so buyers are fading when it is lower than five minutes ago
            a = a + at_moment(p, px, end, px < price(end - C.TAPE_WINDOW_S, start), dev_t is not None and dev_t < end)
        acts += [{**x, 't': end} for x in a]
        p['looked'] = max(p['looked'], end)
        if acts and acts[-1]['type'] == 'close':
            break
        m = end
    return acts
