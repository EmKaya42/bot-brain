"""Brain: the agent that weighs Scout, Tape and Check and explains its call in plain Turkish.

Rule based on purpose: no outside signals, no Telegram, no model call. Every decision lists what it saw,
what worried it and why it bought or passed, so each trade can be reviewed afterwards.
"""
from . import config as C


def gate(tape: dict, check: dict) -> str | None:
    """what stands in the way whatever the score"""
    if check['reject']:
        return check['reject']
    if not check['ok']:
        return f'rug riski yüksek ({check["risk"]}/100)'
    if tape['dev_sold'] or check['dev_sold']:
        return 'geliştirici satıyor'
    return None if tape['ok'] else 'alım baskısı yetersiz'


def decide(coin: dict, tape: dict, check: dict) -> dict:
    seen, worry = list(tape['why']), list(check['flags'])
    score = 0.6 * tape['score'] + 0.4 * (100 - check['risk'])
    stop = gate(tape, check)
    if stop is None and tape['mom3'] is not None and tape['mom3'] < -0.15:
        stop = f'fiyat düşüyor ({C.pct(tape["mom3"])} / 3 dk)'
    if stop is None and score < C.BRAIN_MIN_SCORE:
        stop = f'puan düşük ({score:.0f} < {C.BRAIN_MIN_SCORE})'
    conf = max(0.0, min(1.0, (score - 50) / 40))
    buy = stop is None
    verdict = f'AL · puan {score:.0f} · güven %{conf * 100:.0f}' if buy else f'PAS · {stop}'
    thoughts = [f'Gördüğüm: {"; ".join(seen)}']
    if worry:
        thoughts.append(f'Kontrol: {"; ".join(worry)}')
    thoughts.append(f'Karar: {verdict}')
    return {'action': 'BUY' if buy else 'PASS', 'score': round(score, 1), 'conf': round(conf, 2), 'gate': stop, 'thoughts': thoughts}
