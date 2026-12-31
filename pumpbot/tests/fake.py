"""A scripted market for tests: one or more coins on the bonding curve whose reserves we move by hand."""
from pumpbot import curve
from pumpbot.sources import Source

SOL = 150.0


def make_coin(mint, created, sol_bought=0.0, creator='DEV', socials=2):
    v_sol, v_tok = curve.INIT_V_SOL, curve.INIT_V_TOK
    c = {'mint': mint, 'name': mint.upper(), 'symbol': mint.upper(), 'creator': creator, 'created': created,
         'v_sol': v_sol, 'v_tok': v_tok, 'real_sol': 0, 'complete': False, 'socials': socials, 'pool': None, 'src': 'pump.fun'}
    move(c, sol_bought)
    return c


def move(c, sol):
    """push sol (SOL, negative = sell pressure) through the curve and refresh the market cap"""
    lam = int(sol * curve.LAMPORTS)
    k = c['v_sol'] * c['v_tok']
    c['v_sol'] += lam
    c['v_tok'] = k // c['v_sol']
    c['real_sol'] = max(0, (c['real_sol'] or 0) + lam)
    c['mcap_usd'] = curve.mcap_sol(c['v_sol'], c['v_tok']) * SOL


def buys(now, n, sol=0.5, start=0, users=None, buy=True):
    return [{'t': now - 200 + i * 10, 'buy': buy, 'sol': sol, 'tokens': sol * 3e7, 'user': (users or f'U{start + i}'), 'sig': f's{start + i}'}
            for i in range(n)]


def said(**k):
    """the page of a coin that passes (Source.facts), with changes"""
    return {'px': None, 'dev': 'DEV', 'launches': 1, 'grads': None, 'top10': 20.0, 'dev_pct': None, 'holders': 60, 'socials': 1, 'buys': 20, 'sells': 10,
            'buy_usd': 700.0, 'sell_usd': 300.0, 'traders': 15, 'chg': 4.0, **k}


class FakeSource(Source):
    def __init__(self):
        self.coins, self.trs, self.ks, self.hist, self.holders = {}, {}, {}, {}, {}
        self.mins, self.asked = {}, []          # 1-minute history by pool or mint (nothing there: no answer), and what was asked for
        self.pages, self.paged = {}, []         # Source.facts: the page of a coin by mint, and the lists of coins that were asked for

    def sol_usd(self): return SOL
    def new_coins(self): return [dict(c) for c in self.coins.values()]
    def coin(self, mint): return dict(self.coins[mint]) if mint in self.coins else None

    def facts(self, mints):
        self.paged.append(list(mints))
        return {m: dict(self.pages[m]) for m in mints if m in self.pages}

    def trades(self, coin): return self.trs.get(coin['mint'], [])
    def candles(self, coin, sol_usd): return self.ks.get(coin['mint'], [])

    def minutes(self, coin, start, end):
        key = coin.get('pool') or coin['mint']
        self.asked.append((key, start, end))
        ks = self.mins.get(key)
        return None if ks is None else [k for k in ks if start - 60 < k['t'] <= end - 60]
    def creator_coins(self, creator): return self.hist.get(creator, [])
    def top_holders(self, mint): return self.holders.get(mint, [{'address': 'curve', 'amount': 7e8}] + [{'address': f'h{i}', 'amount': 1e7} for i in range(10)])
