"""Check: the developer wallet and the supply. Past launches, snipers in the first seconds, dev holdings, top holders."""
from . import config as C

SUPPLY = 1_000_000_000  # whole tokens


def analyze(coin: dict, trades: list, creator_coins: list | None, holders: list | None) -> dict:
    risk, flags, reject = 0, [], None
    creator = coin.get('creator')

    # 1. past launches from the same wallet
    if creator_coins is None:
        risk += 10; flags.append('geliştirici geçmişi okunamadı')
        prior = None
    else:
        prior = [c for c in creator_coins if c.get('mint') != coin.get('mint')]
        grads = sum(1 for c in prior if c.get('complete'))
        if len(prior) > C.CHECK_MAX_DEV_LAUNCHES:
            reject = f'seri coin çıkaran cüzdan ({len(prior)} önceki coin)'
        elif len(prior) >= 3:
            risk += 25; flags.append(f'{len(prior)} önceki coin, {grads} tanesi mezun')
        elif prior:
            flags.append(f'{len(prior)} önceki coin, {grads} tanesi mezun')
        else:
            flags.append('geliştiricinin ilk coini')
        if grads:
            risk -= 15

    # 2. snipers: buys in the first seconds (only judgeable if we see the start of the trade list)
    snipe_pct, snipers = None, 0
    if trades and coin.get('created') and trades[0]['t'] and trades[0]['t'] <= coin['created'] + 10:
        early = [t for t in trades if t['buy'] and t['t'] <= coin['created'] + C.CHECK_SNIPE_WINDOW_S and t.get('user') != creator]
        snipers = len({t['user'] for t in early})
        snipe_pct = sum(t['tokens'] for t in early) / SUPPLY * 100
        if snipe_pct > C.CHECK_MAX_SNIPE_PCT:
            reject = reject or f'ilk {C.CHECK_SNIPE_WINDOW_S} sn keskin nişancılar arzın %{snipe_pct:.0f}\'ini aldı'
        elif snipers >= 5:
            risk += 20; flags.append(f'{snipers} keskin nişancı (arzın %{snipe_pct:.1f})')
        elif snipers:
            flags.append(f'{snipers} erken alıcı (arzın %{snipe_pct:.1f})')

    # 3. developer's own buys and sells
    dev_pct, dev_sold = None, False
    if creator and trades:
        mine = [t for t in trades if t.get('user') == creator]
        dev_pct = max(0.0, sum(t['tokens'] if t['buy'] else -t['tokens'] for t in mine)) / SUPPLY * 100
        dev_sold = any(not t['buy'] for t in mine)
        if dev_sold:
            risk += 25; flags.append('geliştirici satmış')
        if dev_pct > C.CHECK_MAX_DEV_PCT:
            risk += 20; flags.append(f'geliştirici arzın %{dev_pct:.0f}\'ini tutuyor')

    # 4. supply spread (largest account = bonding curve, left out)
    top10 = None
    if holders is None:
        risk += 10; flags.append('sahip dağılımı okunamadı')
    elif len(holders) > 1:
        rest = sorted((h['amount'] for h in holders), reverse=True)[1:11]
        top10 = sum(rest) / SUPPLY * 100
        if top10 > C.CHECK_MAX_TOP10_PCT:
            reject = reject or f'ilk 10 cüzdan arzın %{top10:.0f}\'ini tutuyor'
        elif top10 > 25:
            risk += 15; flags.append(f'ilk 10 cüzdan %{top10:.0f}')
        else:
            flags.append(f'ilk 10 cüzdan %{top10:.0f}')

    if not coin.get('socials'):
        risk += 10; flags.append('sosyal hesap yok')

    risk = max(0, min(100, risk))
    ok = reject is None and risk < C.CHECK_REJECT_RISK
    return {'ok': ok, 'risk': risk, 'reject': reject, 'flags': flags, 'prior': None if prior is None else len(prior),
            'snipe_pct': None if snipe_pct is None else round(snipe_pct, 2), 'snipers': snipers,
            'dev_pct': None if dev_pct is None else round(dev_pct, 2), 'dev_sold': dev_sold,
            'top10': None if top10 is None else round(top10, 1)}
