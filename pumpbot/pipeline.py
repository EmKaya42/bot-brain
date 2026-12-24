"""One tick of the bot: Exit (open positions) → Scout → Check + Tape → Brain → Risk → Route.

The state is a plain JSON dict, so it can live anywhere (the panel keeps it in the browser).
"""
import time
from datetime import datetime, timezone

from . import config as C, curve, scout, tape as tape_mod, check as check_mod, brain, risk, route, exit as exit_mod
from .sources import parallel

VERSION = 1
COIN_KEEP = ('mint', 'creator', 'v_sol', 'v_tok', 'real_sol', 'complete', 'mcap_usd', 'pool', 'price_usd')


def new_state(now: float | None = None) -> dict:
    now = now or time.time()
    return {'v': VERSION, 'start': C.START_USD, 'started': now, 'cash': C.START_USD, 'positions': [], 'closed': [],
            'log': [], 'seen': {}, 'day': {'d': None, 'eq': None}, 'peak': C.START_USD, 'max_dd': 0.0, 'ticks': 0,
            'last': None, 'next_id': 1}


def _log(st, now, kind, msg):
    st['log'].append({'t': round(now), 'k': kind, 'msg': msg})
    del st['log'][:-250]


def mark_value(p: dict) -> float:
    return p['tokens'] * (p.get('last_px') or p['entry']) * (1 - C.PUMP_FEE)


def stats(st: dict) -> dict:
    cl = st['closed']
    wins = [c for c in cl if c['pnl'] > 0]
    equity = st['cash'] + sum(mark_value(p) for p in st['positions'])
    return {'equity': round(equity, 4), 'multiple': round(equity / st['start'], 3), 'pnl': round(equity - st['start'], 4),
            'trades': len(cl), 'wins': len(wins), 'win_rate': round(len(wins) / len(cl) * 100, 1) if cl else None,
            'best': max((c['mult'] for c in cl), default=None), 'worst': min((c['mult'] for c in cl), default=None),
            'avg_mult': round(sum(c['mult'] for c in cl) / len(cl), 3) if cl else None,
            'max_dd': round(st['max_dd'] * 100, 1), 'open': len(st['positions']),
            'live': _group([c for c in cl if c.get('live') is not None]),
            'not_live': _group([c for c in cl if c.get('live') is None]),
            'groups': {k: _group([c for c in cl if f(c)]) for k, f in GROUPS.items()}}


# label tests (ideas from the user's videos): same decisions, results split by label so the panel can compare them
GROUPS = {
    '📺 canlı yayınlı': lambda c: c.get('live') is not None,
    'yayınsız': lambda c: c.get('live') is None,
    'eğri <%30': lambda c: c.get('fill') is not None and c['fill'] < 30,
    'eğri %30–60': lambda c: c.get('fill') is not None and 30 <= c['fill'] < 60,
    'eğri ≥%60 (mezuniyete yakın)': lambda c: c.get('fill') is not None and c['fill'] >= 60,
}


def fill_of(c: dict, sol: float) -> float | None:
    """how far along the bonding curve the coin is, % of the ~85 SOL graduation"""
    rs = c.get('real_sol')
    if rs is None and c.get('mcap_usd') and sol:
        rs = (curve.state_from_price(c['mcap_usd'] / sol / 1e9) or {}).get('real_sol')
    return round(curve.fill_pct(rs), 1) if rs is not None else None


def _group(cl: list) -> dict:
    """trades, win rate and average multiple of a slice of closed trades (livestream label test)"""
    w = sum(1 for c in cl if c['pnl'] > 0)
    return {'trades': len(cl), 'win_rate': round(w / len(cl) * 100, 1) if cl else None,
            'avg_mult': round(sum(c['mult'] for c in cl) / len(cl), 3) if cl else None}


def _close(st, p, usd, why, venue, now):
    p['got'] += usd
    st['cash'] += usd
    pnl = p['got'] - p['cost']
    rec = {'id': p['id'], 'mint': p['mint'], 'symbol': p['symbol'], 'opened': p['opened'], 'closed': round(now),
           'cost': round(p['cost'], 4), 'got': round(p['got'], 4), 'pnl': round(pnl, 4), 'mult': round(p['got'] / p['cost'], 3),
           'why': why, 'hold_s': round(now - p['opened']), 'score': p.get('score'), 'live': p.get('live'), 'fill': p.get('fill')}
    st['closed'].insert(0, rec)
    del st['closed'][300:]
    st['positions'] = [q for q in st['positions'] if q['id'] != p['id']]
    _log(st, now, 'SAT', f'{p["symbol"]} kapandı · {why} · {venue} · ${usd:.2f} geri · K/Z ${pnl:+.2f} (×{rec["mult"]:.2f}) · nakit ${st["cash"]:.2f}')


def tick(st: dict | None, src, now: float | None = None) -> tuple[dict, dict]:
    now = now or time.time()
    if not st or st.get('v') != VERSION:
        st = new_state(now)
    st['ticks'] += 1
    view = {'t': round(now), 'scout': {}, 'cands': [], 'blocked': None, 'errors': []}
    sol = src.sol_usd()
    if not sol:
        view['errors'] = ['SOL fiyatı alınamadı'] + list(getattr(src, 'errors', []))[:8]
        return st, view
    view['sol_usd'] = sol

    # ---- Exit: manage open positions first
    def fetch_pos(p):
        c = src.coin(p['mint'])
        ref = c or p['coin']                    # the stored coin still finds its trades and tells SOL from USD candles …
        return c, src.candles(ref, sol), src.trades(ref)
    for p, (c, ks, trs) in zip(list(st['positions']), parallel(fetch_pos, list(st['positions']))):
        if c:
            p['coin'] = {k: c.get(k) for k in COIN_KEEP}
        else:
            c = {**p['coin'], **dict.fromkeys(('v_sol', 'v_tok', 'real_sol', 'mcap_usd', 'price_usd'))}   # … but its old reserves are not a price
        cur = route.spot_usd(c, sol, ks)
        if cur:
            p['last_px'] = cur
            p.pop('blind', None)
        else:                                   # no source knows the price: since when, and for how many checks
            p['blind'] = {'t': (p.get('blind') or {}).get('t', now), 'n': (p.get('blind') or {}).get('n', 0) + 1}
        # what came in since the last trade / candle actually read (a source that did not answer moves nothing on)
        new_trs = [t for t in trs if t['t'] and t['t'] >= p.get('last_tr', p['opened'])]
        tp_now = tape_mod.analyze(trs, ks, now) if trs else None
        for a in exit_mod.evaluate(p, ks, new_trs, tp_now, cur, now):
            if a['type'] == 'partial':
                q = p['tokens'] * a['frac']
                r = route.sell(c, q, sol, src, a['px'], ks, p['last_px'])
                p['tokens'] -= q; p['got'] += r['usd']; st['cash'] += r['usd']
                _log(st, now, 'KISMİ', f'{p["symbol"]} · {a["why"]} · {r["venue"]} · ${r["usd"]:.2f} · nakit ${st["cash"]:.2f}')
            else:
                r = route.sell(c, p['tokens'], sol, src, a['px'], ks, p['last_px'])
                _close(st, p, r['usd'], a['why'], r['venue'], now)
                break
        if ks:
            p['last_check'] = now
        p['last_tr'] = max([t['t'] for t in trs if t['t']] + [p.get('last_tr', p['opened'])])

    # ---- day, equity, drawdown
    s0 = stats(st)
    day = datetime.fromtimestamp(now, timezone.utc).strftime('%Y-%m-%d')
    if st['day']['d'] != day:
        st['day'] = {'d': day, 'eq': s0['equity']}
    st['peak'] = max(st['peak'], s0['equity'])
    st['max_dd'] = max(st['max_dd'], (st['peak'] - s0['equity']) / st['peak'])
    st['seen'] = {m: t for m, t in st['seen'].items() if t > now - C.SCOUT_MAX_AGE_S - 600}

    # ---- Scout
    coins = src.new_coins()
    cands, drop = scout.scan(coins, now, st['seen'], sol)
    view['scout'] = {'listed': len(coins), 'passed': len(cands), 'dropped': drop}
    stop = risk.blocked(st, s0['equity'])
    view['blocked'] = stop
    if not stop:
        top = cands[:C.SCOUT_TOP_N]
        for c in top:
            st['seen'][c['mint']] = now

        # ---- Check + Tape (+ the coin's fresh reserves when the list came from elsewhere)
        def study(c):
            full = src.coin(c['mint']) if c.get('src') != 'pump.fun' else None
            c2 = {**c, **{k: v for k, v in (full or {}).items() if v is not None}}
            trs, ks = src.trades(c2), src.candles(c2, sol)
            if not c2.get('creator'):
                c2['creator'] = check_mod.guess_creator(c2, trs)
                c2['creator_guess'] = bool(c2['creator'])
            return c2, trs, ks, src.creator_coins(c2.get('creator')), src.top_holders(c2['mint'])
        for c, trs, ks, hist, hold in parallel(study, top):
            if not trs:      # no trade list (source busy): look again next tick instead of judging blind
                st['seen'].pop(c['mint'], None)
                view['cands'].append({'mint': c['mint'], 'symbol': c.get('symbol') or c.get('name'), 'name': c.get('name'),
                                      'mcap': c.get('mcap_usd'), 'age': round(c['age']), 'tape': None, 'check': None,
                                      'brain': {'action': 'WAIT', 'score': 0, 'conf': 0, 'gate': 'işlem verisi alınamadı',
                                                'thoughts': ['Veri: işlem listesi alınamadı, sonraki turda tekrar bakılacak']},
                                      '_coin': c, '_ks': ks})
                continue
            tp = tape_mod.analyze(trs, ks, now, c.get('creator'))
            ck = check_mod.analyze(c, trs, hist, hold)
            dec = brain.decide(c, tp, ck)
            view['cands'].append({'mint': c['mint'], 'symbol': c.get('symbol') or c.get('name'), 'name': c.get('name'),
                                  'mcap': c.get('mcap_usd'), 'age': round(c['age']), 'live': c.get('live'),
                                  'tape': tp, 'check': ck, 'brain': dec,
                                  '_coin': c, '_ks': ks})

        # ---- Risk + Route: best first
        for v in sorted([v for v in view['cands'] if v['brain']['action'] == 'BUY'], key=lambda v: -v['brain']['score']):
            eq = stats(st)['equity']
            why = risk.blocked(st, eq)
            if why:
                v['brain']['thoughts'].append(f'Risk: {why}')
                break
            usd = risk.size(st, eq, v['brain']['conf'])
            f = route.buy(v['_coin'], usd, sol, src, v['_ks'])
            if not f:
                v['brain']['thoughts'].append('Route: fiyat bulunamadı, işlem yapılmadı')
                continue
            c = v['_coin']
            p = {'id': st['next_id'], 'mint': c['mint'], 'symbol': v['symbol'], 'name': c.get('name'), 'creator': c.get('creator'),
                 'opened': now, 'last_check': now, 'entry': f['px'], 'tokens': f['tokens'], 'tokens0': f['tokens'],
                 'cost': usd, 'got': 0.0, 'tp1': False, 'peak': f['px'], 'last_px': f['px'], 'venue': f['venue'],
                 'score': v['brain']['score'], 'conf': v['brain']['conf'], 'thoughts': v['brain']['thoughts'], 'live': c.get('live'),
                 'fill': fill_of(c, sol),
                 'coin': {k: c.get(k) for k in COIN_KEEP}}
            st['next_id'] += 1
            st['cash'] -= usd
            st['positions'].append(p)
            _log(st, now, 'AL', f'{p["symbol"]} · ${usd:.2f} · {f["venue"]} (etki %{f["impact"] * 100:.1f}) · '
                                f'piyasa değeri ${(c.get("mcap_usd") or 0) / 1000:.1f}K · {v["brain"]["thoughts"][-1]}')
    for v in view['cands']:
        v.pop('_coin', None); v.pop('_ks', None)

    s = stats(st)
    st['peak'] = max(st['peak'], s['equity'])
    st['max_dd'] = max(st['max_dd'], (st['peak'] - s['equity']) / st['peak'])
    st['last'] = round(now)
    view['stats'] = stats(st)
    view['sources'] = dict(getattr(src, 'used', {}))
    view['errors'] = list(getattr(src, 'errors', []))[:12]
    return st, view
