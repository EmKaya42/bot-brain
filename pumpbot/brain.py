"""Brain: the agent that weighs Scout, Tape and Check and explains its call in plain Turkish.

Rule based on purpose: no outside signals, no Telegram, no model call. Every decision lists what it saw,
what worried it and why it bought or passed, so each trade can be reviewed afterwards.
"""
from . import config as C


def decide(coin: dict, tape: dict, check: dict) -> dict:
    seen, worry = list(tape['why']), list(check['flags'])
    score = 0.6 * tape['score'] + 0.4 * (100 - check['risk'])
    gate = None
    if check['reject']:
        gate = check['reject']
    elif not check['ok']:
        gate = f'rug riski yüksek ({check["risk"]}/100)'
    elif tape['dev_sold'] or check['dev_sold']:
        gate = 'geliştirici satıyor'
    elif not tape['ok']:
        gate = 'alım baskısı yetersiz'
    elif tape['mom3'] is not None and tape['mom3'] < -0.15:
        gate = f'fiyat düşüyor (%{tape["mom3"] * 100:.0f} / 3 dk)'
    elif score < C.BRAIN_MIN_SCORE:
        gate = f'puan düşük ({score:.0f} < {C.BRAIN_MIN_SCORE})'
    conf = max(0.0, min(1.0, (score - 50) / 40))
    buy = gate is None
    verdict = f'AL · puan {score:.0f} · güven %{conf * 100:.0f}' if buy else f'PAS · {gate}'
    thoughts = [f'Gördüğüm: {"; ".join(seen)}']
    if worry:
        thoughts.append(f'Kontrol: {"; ".join(worry)}')
    thoughts.append(f'Karar: {verdict}')
    return {'action': 'BUY' if buy else 'PASS', 'score': round(score, 1), 'conf': round(conf, 2), 'gate': gate, 'thoughts': thoughts}
