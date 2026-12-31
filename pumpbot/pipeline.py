"""One tick of the bot: Exit (open positions) → Scout → Check + Tape → Brain → Risk → Route.

The state is a plain JSON dict, so it can live anywhere (the server keeps it: lib/pumpbot.js). Ticks may be seconds or a quarter of an hour apart: what
happened to the open positions in between is played back minute by minute (exit.replay).
"""
import time
from datetime import datetime, timezone

from . import config as C, curve, scout, page, tape as tape_mod, check as check_mod, brain, risk, route, exit as exit_mod, watch
from .sources import parallel

VERSION = 1
COIN_KEEP = ('mint', 'creator', 'v_sol', 'v_tok', 'real_sol', 'complete', 'mcap_usd', 'pool', 'price_usd')


def new_state(now: float | None = None) -> dict:
    now = now or time.time()
    return {'v': VERSION, 'start': C.START_USD, 'started': now, 'cash': C.START_USD, 'positions': [], 'closed': [],
            'log': [], 'seen': {}, 'day': {'d': None, 'eq': None}, 'peak': C.START_USD, 'max_dd': 0.0, 'ticks': 0,
            'last': None, 'next_id': 1, 'acc': {'n': 1, 'trades': 0, 'since': now, 'before': 0.0}, 'old': [], 'tot': totals([]), 'curve': [], 'obs': watch.new_book()}


def _upgrade(st):
    """A record written before 30 Dec 2026 (a page that is still open sends one) goes on."""
    if 'tot' not in st:
        st['tot'] = totals(st['closed'])
        st['acc'] = {'n': 1, 'trades': len(st['closed']), 'since': st['started'], 'before': 0.0}
        st['old'], st['curve'] = [], []
        st['tot']['pnl'] = round(st['tot']['pnl'] + gap_of(st), 4)      # trades that had already left the list of 300
    st.setdefault('obs', watch.new_book())
    for p in st['positions']:
        p.setdefault('looked', p.pop('last_check', p['opened']))
        p['pool0'] = p.get('pool0') or p['coin'].get('pool') or curve.address(p['mint'])


# Trades that never happened, each checked against the real prices of its minutes (NOTLAR.md, 31 Dec 2026): the coin, the moment of the buy, the highest value
# and the largest drop of the account until then, what was wrong.
WRONG = [('4uV6MUjrjH6uJkM1kHEWDr5B3d8gfDR9dFtxaK3nEyMQ', 1798701596.6239738, 15.0, 0.05317333333333328, 'alış eski bir fiyattan yazılmıştı, coin o anda üç kat pahalıydı')]


def _undo(st, now, wrong=None):
    """takes such a trade out of the record, once and visibly: what it "won" was never there"""
    for mint, opened, top, drop, why in WRONG if wrong is None else wrong:
        rec = next((c for c in st['closed'] if c['mint'] == mint and abs(c['opened'] - opened) < 1), None)
        if not rec or rec['opened'] < st['acc']['since'] or st['tot']['n'] != len(st['closed']):      # done already, or too long ago to count again
            continue
        won, end = rec['pnl'], rec['closed']
        st['closed'] = [c for c in st['closed'] if c is not rec]
        st['tot'] = totals(st['closed'])
        st['acc']['trades'] -= 1
        st['cash'] -= won
        st['curve'] = [[t, x if t < end else round(x - won, 3)] for t, x in st['curve'] if not round(opened) <= t < end]
        if (st['day']['d'] or '') > _day(end):
            st['day']['eq'] = round(st['day']['eq'] - won, 4)
        peak = st['peak'] - won
        st['peak'], st['max_dd'] = top, drop
        for x in [st['start'] - st['acc']['before'] + x for t, x in st['curve'] if t >= end] + [equity_of(st)]:
            st['peak'] = max(st['peak'], x)
            st['max_dd'] = max(st['max_dd'], 1 - x / st['peak'])
        st['peak'] = max(st['peak'], peak)
        st['undone'] = [*st.get('undone', []), {'id': rec['id'], 'symbol': rec['symbol'], 'pnl': won, 't': round(now), 'why': why}]
        _log(st, now, 'DÜZELTME', f'{rec["symbol"]} işlemi kayıttan çıkarıldı: {why}, {"−" if won < 0 else "+"}${abs(won):.2f} gerçekte yoktu · nakit ${st["cash"]:.2f}')


def _day(t):
    return datetime.fromtimestamp(t, timezone.utc).strftime('%Y-%m-%d')


def _log(st, at, kind, msg):
    st['log'].append({'t': round(at), 'k': kind, 'msg': msg})


def mark_value(p: dict) -> float:
    return p['tokens'] * (p.get('last_px') or p['entry']) * (1 - C.PUMP_FEE)


# ---- results. Label tests (ideas from the user's videos, and what the brain sees): same decisions, results split by label so the panel can compare them.
def _band(key, lo, hi):
    return lambda c: c.get(key) is not None and lo <= c[key] < hi


GROUPS = {
    '📺 canlı yayınlı': lambda c: c.get('live') is not None,
    'yayınsız': lambda c: c.get('live') is None,
    'eğri <%30': _band('fill', 0, 30),
    'eğri %30–60': _band('fill', 30, 60),
    'eğri ≥%60 (mezuniyete yakın)': _band('fill', 60, 1e9),
    'puan <70': _band('score', 0, 70),
    'puan 70–80': _band('score', 70, 80),
    'puan ≥80': _band('score', 80, 1e9),
    'yaş <5 dk': _band('age', 0, 300),
    'yaş 5–15 dk': _band('age', 300, 900),
    'yaş ≥15 dk': _band('age', 900, 1e9),
}


def _add(g: dict, rec: dict):
    g['n'] += 1
    g['w'] += rec['pnl'] > 0
    g['sum'] = round(g['sum'] + rec['mult'], 3)


def totals(cl: list) -> dict:
    """Running totals of closed trades (the list itself keeps only the newest KEEP_CLOSED)."""
    tot = {'n': 0, 'w': 0, 'sum': 0, 'pnl': 0.0, 'best': None, 'worst': None, 'g': {}}
    for rec in cl:
        count(tot, rec)
    return tot


def count(tot: dict, rec: dict):
    _add(tot, rec)
    tot['pnl'] = round(tot['pnl'] + rec['pnl'], 4)
    tot['best'] = rec['mult'] if tot['best'] is None else max(tot['best'], rec['mult'])
    tot['worst'] = rec['mult'] if tot['worst'] is None else min(tot['worst'], rec['mult'])
    for k, f in GROUPS.items():
        if f(rec):
            _add(tot['g'].setdefault(k, {'n': 0, 'w': 0, 'sum': 0}), rec)


def _group(g: dict | None) -> dict:
    """trades, win rate and average multiple of a slice of closed trades"""
    g = g or {'n': 0, 'w': 0, 'sum': 0}
    return {'trades': g['n'], 'win_rate': round(g['w'] / g['n'] * 100, 1) if g['n'] else None, 'avg_mult': round(g['sum'] / g['n'], 3) if g['n'] else None}


def equity_of(st: dict) -> float:
    return st['cash'] + sum(mark_value(p) for p in st['positions'])


def gap_of(st: dict) -> float:
    """0 when the money adds up: what was won and lost must be in the cash and in the open positions"""
    return st['cash'] - st['start'] + st['acc']['before'] + sum(p['cost'] - p['got'] for p in st['positions']) - st['tot']['pnl']


def result_of(st: dict) -> float:
    """dollars won or lost since the first day: this account, and the ones used up before it"""
    return equity_of(st) - st['start'] + st['acc']['before']


def stats(st: dict) -> dict:
    tot, equity = st['tot'], equity_of(st)
    al = _group(tot)
    return {'equity': round(equity, 4), 'multiple': round(equity / st['start'], 3), 'pnl': round(equity - st['start'], 4),
            'trades': tot['n'], 'wins': tot['w'], 'win_rate': al['win_rate'], 'best': tot['best'], 'worst': tot['worst'], 'avg_mult': al['avg_mult'],
            'max_dd': round(st['max_dd'] * 100, 1), 'open': len(st['positions']), 'account': st['acc']['n'], 'total': round(result_of(st), 4), 'gap': round(gap_of(st), 4),
            'groups': {k: _group(tot['g'].get(k)) for k in GROUPS}}


def fill_of(c: dict, sol: float) -> float | None:
    """how far along the bonding curve the coin is, % of the ~85 SOL graduation"""
    rs = c.get('real_sol')
    if rs is None and c.get('mcap_usd') and sol:
        rs = (curve.state_from_price(c['mcap_usd'] / sol / 1e9) or {}).get('real_sol')
    return round(curve.fill_pct(rs), 1) if rs is not None else None


# ---- booking
def _act(st, p, a, c, ks, sol, src, now):
    """books one action of the exit rules; True when the position is closed"""
    at = a.get('t', now)
    q = p['tokens'] * a['frac'] if a['type'] == 'partial' else p['tokens']
    r = route.sell(c, q, sol, src, a['px'], ks, p['last_px'])
    p['got'] += r['usd']
    st['cash'] += r['usd']
    if a['type'] == 'partial':
        p['tokens'] -= q
        _log(st, at, 'KISMİ', f'{p["symbol"]} · {a["why"]} · {r["venue"]} · ${r["usd"]:.2f} · nakit ${st["cash"]:.2f}')
        return False
    pnl = p['got'] - p['cost']
    rec = {'id': p['id'], 'mint': p['mint'], 'symbol': p['symbol'], 'opened': p['opened'], 'closed': round(at),
           'cost': round(p['cost'], 4), 'got': round(p['got'], 4), 'pnl': round(pnl, 4), 'mult': round(p['got'] / p['cost'], 3), 'why': a['why'],
           'hold_s': round(at - p['opened']), **{k: p.get(k) for k in ('score', 'live', 'fill', 'age', 'mcap', 'risk', 'tape', 'prior', 'top10')}}
    st['closed'].insert(0, rec)
    count(st['tot'], rec)
    st['acc']['trades'] += 1
    st['positions'] = [q for q in st['positions'] if q['id'] != p['id']]
    _log(st, at, 'SAT', f'{p["symbol"]} kapandı · {a["why"]} · {r["venue"]} · ${r["usd"]:.2f} geri · K/Z {"−" if pnl < 0 else "+"}${abs(pnl):.2f} (×{rec["mult"]:.2f}) · nakit ${st["cash"]:.2f}')
    return True


def _new_account(st, now):
    """Nothing open and too little left for one more trade: the result is written down and the bot goes on with a new START_USD."""
    a = st['acc']
    st['old'] = [*st['old'], {'n': a['n'], 'from': round(a['since']), 'to': round(now), 'start': st['start'], 'end': round(st['cash'], 4),
                              'trades': a['trades']}][-C.KEEP_OLD:]
    _log(st, now, 'YENİ', f'{a["n"]}. hesabın parası bitti: ${st["start"]:.0f} → ${st["cash"]:.2f} ({a["trades"]} işlem) · {a["n"] + 1}. hesap ${C.START_USD:.0f} ile başladı')
    st.update(acc={'n': a['n'] + 1, 'trades': 0, 'since': now, 'before': a['before'] + st['cash'] - st['start']},
              start=C.START_USD, cash=C.START_USD, peak=C.START_USD, max_dd=0.0, day={'d': None, 'eq': None})


def _join(parts: list) -> list | None:
    """The 1-minute candles of the pools of one coin (it left the curve: the later pool goes on where the first ends). None when one did not answer."""
    if any(ks is None for ks in parts):
        return None
    out = {}
    for ks in parts:
        for k in ks:
            o = out.get(k['t'])
            out[k['t']] = {**k, 'o': o['o'], 'h': max(o['h'], k['h']), 'l': min(o['l'], k['l'])} if o else k
    return [out[t] for t in sorted(out)]


def _enter(st, src, sol, view, now, coins, facts):
    """new coins: judge them, buy the best"""
    cands, drop = scout.scan(coins, now, {**st['seen'], **{p['mint']: now for p in st['positions']}}, sol, facts)      # what we hold was looked at a moment ago
    good, refused = page.sort(cands, facts)
    known = sum(page.told(facts.get(c['mint'])) for c in cands)
    view['scout'] = {'listed': len(coins), 'passed': len(cands), 'dropped': drop, 'read': known, 'fit': known - len(refused)}
    top = good[:C.SCOUT_TOP_N]
    for c in top:
        st['seen'][c['mint']] = now

    # ---- Check + Tape (DexScreener adds names and socials to a coin of GeckoTerminal's list, never a price)
    def study(c):
        full = src.coin(c['mint']) if c.get('src') != 'pump.fun' else None
        c2 = {**c, **{k: v for k, v in (full or {}).items() if v is not None}}
        c2['pool'] = c2.get('pool') or (None if c2.get('complete') else curve.address(c2['mint']))      # pump.fun's own list does not tell it
        trs, ks, f = src.trades(c2), src.candles(c2, sol), facts.get(c['mint']) or {}
        c2['creator'] = c2.get('creator') or f.get('dev')
        c2['socials'] = max((x for x in (c.get('socials'), c2.get('socials')) if x is not None), default=None)      # DexScreener knows few of them
        if not c2.get('creator'):
            c2['creator'] = check_mod.guess_creator(c2, trs)
            c2['creator_guess'] = bool(c2['creator'])
        return c2, trs, ks, src.creator_coins(c2.get('creator')), src.top_holders(c2['mint']), f
    for c, trs, ks, hist, hold, f in parallel(study, top):
        if not trs:      # no trade list (source busy): look again next tick instead of judging blind
            st['seen'].pop(c['mint'], None)
            view['cands'].append({'mint': c['mint'], 'symbol': c.get('symbol') or c.get('name') or c['mint'][:6], 'name': c.get('name'),
                                  'mcap': c.get('mcap_usd'), 'age': round(c['age']), 'tape': None, 'check': None,
                                  'brain': {'action': 'WAIT', 'score': 0, 'conf': 0, 'gate': 'işlem verisi alınamadı',
                                            'thoughts': ['Veri: işlem listesi alınamadı, sonraki turda tekrar bakılacak']},
                                  '_coin': c, '_ks': ks})
            continue
        tp = tape_mod.analyze(trs, ks, now, c.get('creator'))
        ck = check_mod.analyze(c, trs, hist, hold, f)
        dec = brain.decide(c, tp, ck)
        view['cands'].append({'mint': c['mint'], 'symbol': c.get('symbol') or c.get('name') or c['mint'][:6], 'name': c.get('name'),
                              'mcap': c.get('mcap_usd'), 'age': round(c['age']), 'live': c.get('live'),
                              'tape': tp, 'check': ck, 'brain': dec,
                              '_coin': c, '_ks': ks})
    for c, tp, ck in refused[:max(0, C.SHOW_N - len(top))]:      # their page alone says no: no trade list was spent on them
        view['cands'].append({'mint': c['mint'], 'symbol': c.get('symbol') or c.get('name') or c['mint'][:6], 'name': c.get('name'),
                              'mcap': c.get('mcap_usd'), 'age': round(c['age']), 'live': c.get('live'), 'tape': tp, 'check': ck,
                              'brain': {**brain.decide(c, tp, ck), 'score': None}, 'page': True})

    # ---- Risk + Route: best first
    for v in sorted([v for v in view['cands'] if v['brain']['action'] == 'BUY'], key=lambda v: -v['brain']['score']):
        eq = stats(st)['equity']
        why = risk.blocked(st, eq)
        if why:
            v['brain']['thoughts'].append(f'Risk: {why}')
            break
        usd = risk.size(st, eq, v['brain']['conf'])
        f = {'why': 'eğriden mezun olmuş'} if v['_coin'].get('complete') else route.buy(v['_coin'], usd, sol, src)
        why = f.get('why') or scout.wrong_size(f['now'] * 1e9 / sol)          # the Scout's limits once more, at what is known at the order
        if why:
            v['brain']['thoughts'].append(f'Route: {why}, alınmadı')
            if why == 'taze fiyat yok':          # a source was silent: nobody has judged this coin, the next look tries again
                st['seen'].pop(v['mint'], None)
            continue
        c = scout.priced(v['_coin'], f['now'], sol)          # from here on the coin is what the order said
        p = {'id': st['next_id'], 'mint': c['mint'], 'symbol': v['symbol'], 'name': c.get('name'), 'creator': c.get('creator'),
             'opened': now, 'looked': now, 'entry': f['px'], 'tokens': f['tokens'], 'tokens0': f['tokens'],
             'cost': usd, 'got': 0.0, 'tp1': False, 'peak': f['px'], 'last_px': f['now'], 'venue': f['venue'],
             'score': v['brain']['score'], 'conf': v['brain']['conf'], 'thoughts': v['brain']['thoughts'], 'live': c.get('live'),
             'fill': fill_of(c, sol), 'age': v['age'], 'mcap': round(c['mcap_usd']), 'risk': v['check']['risk'], 'tape': v['tape']['score'],
             'prior': v['check']['prior'], 'top10': v['check']['top10'],
             'pool0': c.get('pool'), 'coin': {k: c.get(k) for k in COIN_KEEP}}
        st['next_id'] += 1
        st['cash'] -= usd
        st['positions'].append(p)
        _log(st, now, 'AL', f'{p["symbol"]} · ${usd:.2f} · {f["venue"]} (etki %{f["impact"] * 100:.1f}) · '
                            f'piyasa değeri ${c["mcap_usd"] / 1000:.1f}K · {v["brain"]["thoughts"][-1]}')


def tick(st: dict | None, src, now: float | None = None) -> tuple[dict, dict]:
    now = now or time.time()
    if not st or st.get('v') != VERSION:
        st = new_state(now)
    _upgrade(st)
    _undo(st, now)
    st['ticks'] += 1
    view = {'t': round(now), 'scout': {}, 'cands': [], 'blocked': None, 'errors': []}
    sol = src.sol_usd()
    if not sol:
        view['errors'] = ['SOL fiyatı alınamadı'] + list(getattr(src, 'errors', []))[:8]
        view['again'] = True
        return st, view
    view['sol_usd'] = sol
    closed_before = st['tot']['n']

    # ---- Exit: manage open positions first. The minutes nobody watched come before everything else (the free data source answers few requests)
    was = list(st['positions'])
    pages = src.facts([p['mint'] for p in was]) if was else {}

    def past(p):
        f, hist = pages.get(p['mint']) or {}, None
        told, moved = (f.get('px') or 0) > 0, f.get('graduated') and not f.get('pool')
        c = None if told and not moved else src.coin(p['mint'])         # asked for what the page leaves open: everything, or only where the coin is traded now
        if told:
            c = scout.from_page({**p['coin'], 'pool': (c or {}).get('pool') or p['coin'].get('pool')}, f, sol)
        pools = [x for x in dict.fromkeys((p['pool0'], p['coin'].get('pool'), (c or {}).get('pool'))) if x] or [None]
        # it has left the curve and nobody says for where: its old pool is silent since then, but that is not "nobody traded"
        lost = bool(c and c.get('complete') and p['pool0']) and pools == [p['pool0']]
        if now - p['looked'] > C.GAP_S and not lost:
            def ask(x):
                return src.minutes({**p['coin'], 'pool': x}, p['opened'] - C.TAPE_WINDOW_S, min(now, p['opened'] + C.MAX_HOLD_S + 120))
            first = ask(pools[0])             # we bought there among other buyers: no minute at all is no answer, not "nobody traded"
            hist = _join([first, *map(ask, pools[1:])]) if first else None
        return c, hist, lost
    left = []
    for p, (c, hist, lost) in zip(was, parallel(past, was)):
        if c:
            # the coin page does not name the pool of the curve; and nobody goes back to the curve, whatever a slow source says
            c = {**c, 'pool': c.get('pool') or p['coin'].get('pool'), 'complete': bool(c.get('complete') or p['coin'].get('complete'))}
            p['coin'] = {k: c.get(k) for k in COIN_KEEP}
        else:                                   # the stored coin still finds its trades and tells SOL from USD candles, but its old reserves are not a price
            c = {**p['coin'], **dict.fromkeys(('v_sol', 'v_tok', 'real_sol', 'mcap_usd', 'price_usd'))}
        if hist and any([_act(st, p, a, c, [], sol, src, now) for a in exit_mod.replay(p, hist, [], [], now)]):
            continue
        left.append((p, c, hist, lost))

    def present(x):
        return ([], []) if x[3] else (src.candles(x[0]['coin'], sol), src.trades(x[0]['coin']))
    for (p, c, hist, _), (ks, trs) in zip(left, parallel(present, left)):
        if now - p['looked'] > C.GAP_S and any([_act(st, p, a, c, ks, sol, src, now) for a in exit_mod.replay(p, hist, ks, trs, now)]):
            continue
        cur = route.spot_usd(c, sol, ks) or (hist[-1]['c'] if hist else None)
        if cur:
            p['last_px'] = cur
            p.pop('blind', None)
        else:                                   # no source knows the price: since when, and for how many looks
            p['blind'] = {'t': (p.get('blind') or {}).get('t', now), 'n': (p.get('blind') or {}).get('n', 0) + 1}
        if now - p['looked'] > C.GAP_OK_S and cur:      # minutes no source can tell yet: a stop may lie in them, so wait for them
            w = p['wait'] = {'t': (p.get('wait') or {}).get('t', now), 'n': (p.get('wait') or {}).get('n', 0) + 1}
            if w['n'] <= C.WAIT[0] or now - w['t'] < C.WAIT[1]:
                continue
        p.pop('wait', None)
        # what came in since the last trade / candle actually read (a source that did not answer moves nothing on)
        new_trs = [t for t in trs if t['t'] and t['t'] >= p.get('last_tr', p['opened'])]
        tp_now = tape_mod.analyze(trs, ks, now) if trs else None
        if any([_act(st, p, a, c, ks, sol, src, now) for a in exit_mod.evaluate(p, ks, new_trs, tp_now, cur, now)]):
            continue
        if cur:
            p['looked'] = now
        p['last_tr'] = max([t['t'] for t in trs if t['t']] + [p.get('last_tr', p['opened'])])
    if not st['positions'] and st['cash'] < C.MIN_STAKE_USD + C.TX_FEE_USD:
        _new_account(st, now)

    # ---- day, equity, drawdown
    s0 = stats(st)
    day = _day(now)
    if st['day']['d'] != day:
        st['day'] = {'d': day, 'eq': s0['equity']}
    st['peak'] = max(st['peak'], s0['equity'])
    st['max_dd'] = max(st['max_dd'], (st['peak'] - s0['equity']) / st['peak'])
    st['seen'] = {m: t for m, t in st['seen'].items() if t > now - C.SCOUT_MAX_AGE_S - 600}

    # ---- Scout → Check + Tape → Brain → Risk → Route. One odd coin must not cost the exits booked above. The lists are asked for when something can be bought
    # or when the watch book wants new coins; one request then reads the pages of all coins of the right age
    view['blocked'] = risk.blocked(st, s0['equity'])
    coins, facts = [], {}
    try:
        if not view['blocked'] or watch.wanted(st['obs'], now):
            coins = src.new_coins()
            facts = src.facts([c['mint'] for c in coins if c.get('mint') and not scout.wrong_age(c, now)])
        if not view['blocked']:
            _enter(st, src, sol, view, now, coins, facts)
    except Exception as e:  # noqa: BLE001
        view['broke'] = f'{type(e).__name__}: {e}'[:200]
    for v in view['cands']:
        v.pop('_coin', None); v.pop('_ks', None)

    # ---- Watch. A mistake in here costs the coins followed at this moment, never a trade
    try:
        said = {v['mint']: (v['brain']['action'], v['brain']['score']) for v in view['cands'] if not v.get('page')}
        view['watch'] = watch.step(st['obs'], scout.scan(coins, now, {}, sol, facts)[0], facts, said, now, src.facts)
    except Exception as e:  # noqa: BLE001
        st['obs'] = watch.rescue(st['obs'])
        view['watch'] = {'error': f'{type(e).__name__}: {e}'[:200]}

    # ---- the record: newest first / in the order of the events (a playback books things that happened minutes ago)
    st['closed'] = sorted(st['closed'], key=lambda r: -r['closed'])[:C.KEEP_CLOSED]
    st['log'] = sorted(st['log'], key=lambda e: e['t'])[-C.KEEP_LOG:]
    eq = equity_of(st)
    st['peak'] = max(st['peak'], eq)
    st['max_dd'] = max(st['max_dd'], (st['peak'] - eq) / st['peak'])
    s = view['stats'] = stats(st)
    cv = st['curve']
    if not cv or now - cv[-1][0] >= C.CURVE_EVERY_S or st['tot']['n'] != closed_before:
        cv.append([round(now), round(s['total'], 3)])
        if len(cv) > C.KEEP_CURVE:
            del cv[1:C.KEEP_CURVE // 2:2]        # the older half gets coarser, the first point stays
    st['last'] = round(now)
    # something is missing because a source was busy: worth another look in a moment
    view['again'] = any(p.get('wait') for p in st['positions']) or \
        (not risk.blocked(st, s['equity']) and (getattr(src, 'busy', 0) > 0 or any(v['brain']['action'] == 'WAIT' for v in view['cands'])))
    view['sources'] = dict(getattr(src, 'used', {}))
    view['errors'] = list(getattr(src, 'errors', []))[:12]
    return st, view
