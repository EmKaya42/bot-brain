"""Check: the developer wallet and the supply. Past launches, snipers in the first seconds, dev holdings, top holders."""
from . import config as C

SUPPLY = 1_000_000_000  # whole tokens


def sees_start(coin: dict, trades: list) -> bool:
    """True when the trade list reaches back to the launch (so first-second buys and balances can be judged)."""
    return bool(trades and coin.get('created') and trades[0].get('t') and trades[0]['t'] <= coin['created'] + 10)


def guess_creator(coin: dict, trades: list) -> str | None:
    """No launch data? The developer's own buy rides in the create transaction, so the first buy at launch time is
    almost always the developer's wallet."""
    if coin.get('creator') or not sees_start(coin, trades):
        return coin.get('creator')
    first = trades[0]
    return first.get('user') if first.get('buy') and first['t'] <= coin['created'] + 2 else None


def holders_from_trades(trades: list) -> list:
    """Balances rebuilt from every trade since launch (wallet transfers are missed, so this is an estimate)."""
    bal: dict[str, float] = {}
    for t in trades:
        if t.get('user'):
            bal[t['user']] = bal.get(t['user'], 0.0) + (t['tokens'] if t['buy'] else -t['tokens'])
    return sorted(({'address': a, 'amount': v} for a, v in bal.items() if v > 0), key=lambda h: -h['amount'])


def history(coin: dict, creator_coins: list | None, facts: dict) -> tuple[int, int] | None:
    """(coins the same wallet made before this one, how many of them left the curve); None when nobody tells"""
    if creator_coins is not None:
        prior = [c for c in creator_coins if c.get('mint') != coin.get('mint')]
        return len(prior), sum(1 for c in prior if c.get('complete'))
    if facts.get('launches') is None:
        return None
    return max(0, facts['launches'] - 1), facts.get('grads') or 0           # this coin is in the count; Jupiter leaves a zero out


def analyze(coin: dict, trades: list, creator_coins: list | None, holders: list | None, facts: dict | None = None) -> dict:
    """facts: the coin's page (Source.facts), for what the first-hand sources do not answer"""
    risk, flags, reject = 0, [], None
    creator, facts = coin.get('creator'), facts or {}

    # 1. past launches from the same wallet
    past = history(coin, creator_coins, facts)
    if past is None:
        risk += 5; flags.append('geliştirici geçmişi okunamadı')
    else:
        n, grads = past
        if n > C.CHECK_MAX_DEV_LAUNCHES:
            reject = f'seri coin çıkaran cüzdan ({n} önceki coin)'
        elif n >= 3:
            risk += 25; flags.append(f'{n} önceki coin, {grads} tanesi mezun')
        elif n:
            flags.append(f'{n} önceki coin, {grads} tanesi mezun')
        else:
            flags.append('geliştiricinin ilk coini')
        if grads:
            risk -= 15

    # 2. snipers: buys in the first seconds (only judgeable if we see the start of the trade list)
    snipe_pct, snipers = None, 0
    if sees_start(coin, trades):
        early = [t for t in trades if t['buy'] and t['t'] <= coin['created'] + C.CHECK_SNIPE_WINDOW_S and t.get('user') != creator]
        snipers = len({t['user'] for t in early})
        snipe_pct = sum(t['tokens'] for t in early) / SUPPLY * 100
        if snipe_pct > C.CHECK_MAX_SNIPE_PCT:
            reject = reject or f'ilk {C.CHECK_SNIPE_WINDOW_S} sn keskin nişancılar arzın {C.part(snipe_pct, True)} aldı'
        elif snipers >= 5:
            risk += 20; flags.append(f'{snipers} keskin nişancı (arzın %{snipe_pct:.1f})')
        elif snipers:
            flags.append(f'{snipers} erken alıcı (arzın %{snipe_pct:.1f})')

    # 2b. the early cohort (first 20 buyers): already selling = their exit; same-second wallets at launch = bundle
    early_exit, bundled = None, 0
    if sees_start(coin, trades):
        first: dict[str, float] = {}
        for t in trades:
            if t['buy'] and t.get('user') and t['user'] != creator and t['user'] not in first:
                first[t['user']] = t['t']
                if len(first) >= C.CHECK_EARLY_COHORT:
                    break
        if len(first) >= 5:
            sold = {t['user'] for t in trades if not t['buy'] and t.get('user') in first}
            early_exit = len(sold) / len(first)
            if early_exit >= C.CHECK_EARLY_EXIT_SHARE:
                reject = reject or f'ilk alıcıların {C.part(early_exit * 100)} satmış (onların çıkışı)'
            elif early_exit >= 0.3:
                risk += 15; flags.append(f'ilk alıcıların {C.part(early_exit * 100)} satmış')
        launch = [ts for ts in first.values() if ts <= coin['created'] + 5]
        bundled = max((launch.count(ts) for ts in set(launch)), default=0)
        if bundled >= C.CHECK_BUNDLE_MIN:
            risk += 20; flags.append(f'paketli açılış ({bundled} cüzdan aynı anda)')

    # 3. developer's own buys and sells
    dev_pct, dev_sold = None, False
    if creator and coin.get('creator_guess'):
        flags.append('geliştirici cüzdanı ilk alımdan tahmin')
    if creator and trades:
        mine = [t for t in trades if t.get('user') == creator]
        dev_pct = max(0.0, sum(t['tokens'] if t['buy'] else -t['tokens'] for t in mine)) / SUPPLY * 100
        dev_sold = any(not t['buy'] for t in mine)
        if dev_sold:
            risk += 25; flags.append('geliştirici satmış')
    if facts.get('dev_pct') is not None:            # what the wallet holds now; a trade list may begin after its first buy
        dev_pct = facts['dev_pct']
    if dev_pct is not None and dev_pct > C.CHECK_MAX_DEV_PCT:
        risk += 20; flags.append(f'geliştirici arzın {C.part(dev_pct, True)} tutuyor')

    # 4. supply spread (largest account = bonding curve, left out): the chain's own list, else the coin's page, else an estimate from the trades
    top10, est = None, False
    if holders is None and facts.get('top10') is not None:
        top10 = facts['top10']
    else:
        if holders is None and sees_start(coin, trades):
            holders, est = holders_from_trades(trades), True
        if holders is not None and len(holders) > 1:
            # on-chain list: the largest account is the bonding curve itself, left out; the trade estimate has no curve row
            top10 = sum(sorted((h['amount'] for h in holders), reverse=True)[0 if est else 1:][:10]) / SUPPLY * 100
    if top10 is None and holders is None:
        risk += 10; flags.append('sahip dağılımı okunamadı')
    elif top10 is not None:
        note = ' (işlemlerden tahmin)' if est else ''
        if top10 > C.CHECK_MAX_TOP10_PCT:
            reject = reject or f'ilk 10 cüzdan arzın {C.part(top10, True)} tutuyor{note}'
        elif top10 > 25:
            risk += 15; flags.append(f'ilk 10 cüzdan %{top10:.0f}{note}')
        else:
            flags.append(f'ilk 10 cüzdan %{top10:.0f}{note}')

    if coin.get('socials') == 0:
        risk += 10; flags.append('sosyal hesap yok')

    risk = max(0, min(100, risk))
    ok = reject is None and risk < C.CHECK_REJECT_RISK
    return {'ok': ok, 'risk': risk, 'reject': reject, 'flags': flags, 'prior': past and past[0],
            'snipe_pct': None if snipe_pct is None else round(snipe_pct, 2), 'snipers': snipers,
            'dev_pct': None if dev_pct is None else round(dev_pct, 2), 'dev_sold': dev_sold,
            'top10': None if top10 is None else round(top10, 1),
            'early_exit': None if early_exit is None else round(early_exit, 2), 'bundled': bundled}
