"""Every knob of the pump bot in one place. Amounts in USD unless the name says otherwise."""

START_USD = 15.0                 # paper balance at start / after reset

# Scout: which fresh coins are worth a closer look
SCOUT_MIN_AGE_S = 45             # younger: not enough trades to judge (and snipers are still dumping)
SCOUT_MAX_AGE_S = 60 * 60        # older: the launch wave is over (user's video 2: 'Soon' tab, ≤60 min)
SCOUT_MIN_MCAP_SOL = 34          # in SOL, so it holds whatever SOL costs: launch is ~28 SOL, so it already climbed
SCOUT_MAX_MCAP_SOL = 330         # graduation (~85 SOL real reserves) is ~410 SOL; up to ~85% of the curve so the
                                 # near-graduation coins of the user's video 2 are in the test too (labelled by curve %)
SCOUT_TOP_N = 3                  # candidates checked in depth per tick (each costs 2–3 API calls)
SHOW_N = 5                       # coins of a look the panel shows, the ones refused by their page alone included
SCOUT_RECHECK_S = 4 * 60         # a coin that did not pass is looked at again after this long

# Check: developer wallet and supply
CHECK_MAX_DEV_LAUNCHES = 10      # more coins than this from one wallet = serial launcher, rejected
CHECK_SNIPE_WINDOW_S = 3         # buys this soon after creation count as snipes
CHECK_MAX_SNIPE_PCT = 15.0       # snipers holding more than this % of supply: rejected
CHECK_MAX_TOP10_PCT = 35.0       # top 10 holders (bonding curve excluded) above this %: rejected
CHECK_MAX_DEV_PCT = 10.0         # developer still holding more than this %: risk up
CHECK_REJECT_RISK = 60           # risk score (0–100) at or above which the coin is skipped
CHECK_EARLY_COHORT = 20          # first N distinct buyers = the early cohort
CHECK_EARLY_EXIT_SHARE = 0.5     # at least half of them sold already: rejected (MadeOnSol 28 Aug 2026: up at +1h 6% vs 39%)
CHECK_BUNDLE_MIN = 3             # this many distinct wallets buying in the same second at launch = bundled launch

# Tape: buying pressure in the last few minutes
TAPE_WINDOW_S = 5 * 60
TAPE_MIN_BUYS = 8
TAPE_MIN_BUY_SHARE = 0.55        # share of SOL volume that was buys
TAPE_MIN_BUYERS = 6
TAPE_BIG_BUY_SOL = 1.0           # a single buy this size counts as "big money"

# Brain: final call
BRAIN_MIN_SCORE = 62

# Risk: aggressive sizing for a tiny account
STAKE_PCT = 0.12                 # of equity per trade
STAKE_PCT_HIGH = 0.18            # when the brain's confidence is high
HIGH_CONF = 0.7
MIN_STAKE_USD = 1.0
MAX_OPEN = 3
DAY_MAX_LOSS = 0.35              # no new entries after losing 35% of the day's starting equity

# Route: paper fills
PUMP_FEE = 0.0125                # pump.fun curve fee each side: 0.95% platform + 0.30% creator (2026)
TX_FEE_USD = 0.01                # network + priority fee per transaction
LATENCY_SLIP = 0.015             # we are not first: 1.5% worse than the quoted price on each fill
FALLBACK_SLIP = 0.04             # when neither the curve nor a quote is available
PRICE_GAP = 0.25                 # the quote and the coin's page this far apart: nothing is bought, a sale counts the lower one (a real order would allow the same slippage).
                                 # Measured 31 Dec 2026: at the same moment they are 0.3% apart (median of 30), 2.4% at most

BACK_MIN = 0.90                  # a coin is bought only when the exchange would take it back at once for at least this part of the money. 31 Dec 2026: 0.974 on
                                 # the curve, 0.994 after it; 0.47–0.89, or no offer at all, where the agent of pump.fun's Mayhem mode (it gets a second billion
                                 # coins for nothing) has emptied the curve: such a coin can be bought, and its price on paper is money nobody pays

# Exit
HARD_SL = -0.18                  # close at −18%
EARLY_WINDOW_S = 120             # first 2 minutes:
EARLY_SL = -0.10                 #   close at −10% if buyers are fading
# MadeOnSol surge study (28 Aug 2026, 65 alerts): median peak 1.45× about 4 min after the signal, median 0.33× an hour
# later. So take profit early and do not sit in a coin that is not moving.
TP1 = 0.35                       # +35%: sell half, stop to break-even
TP1_FRAC = 0.5
TRAIL_FROM_PEAK = 0.20           # after TP1, close the rest 20% below the peak
TIME_STOP_S = 5 * 60             # after 5 minutes below +10%: close
TIME_STOP_MIN = 0.10
MAX_HOLD_S = 45 * 60
NO_DATA = ((15, 10 * 60), (3, 40 * 60))   # no price from any source for this many looks and this long: close at the last seen price (with the
                                 # higher fallback costs). The first is for looks every half minute, the second for looks every 15 minutes

# Looks: the server looks every 15 minutes, and every half minute while the panel is open
GAP_S = 90                       # the last look is longer ago than this: the minutes in between are played back (exit.replay)
GAP_OK_S = 4 * 60                # this much may stay unknown at the end of a playback (the newest minutes are in no source yet)
HIST_LAG_S = 2 * 60              # a minute that ended this long ago and is missing in the 1-minute history had no trade
TRADE_LAG_S = 60                 # the same for the trade list
TRADES_CUT = 200                 # a trade list this long may have lost its beginning (pump.fun sends 200, GeckoTerminal 300)
WAIT = (3, 25 * 60)              # minutes no source can tell: after this many looks and this long the position is judged at today's price

# Record
KEEP_CLOSED = 100                # the counts and averages are kept as running totals, so nothing is lost when an old trade leaves the list
KEEP_LOG = 120
KEEP_OLD = 20                    # used-up accounts in the list; their result stays in a running sum
KEEP_CURVE = 240
CURVE_EVERY_S = 10 * 60

# Watch: every coin people really trade is written down once and followed for an hour (watch.py); nothing is bought for it
WATCH_MIN_HOLDERS = 10           # fewer: two or three wallets trading among themselves
WATCH_EVERY_S = 10 * 60          # new coins are written down at most this often, so an open page does not change what is collected
WATCH_OPEN = 150                 # coins followed at the same time
WATCH_LATE_S = 14 * 60           # a price read this much later is no answer to "after a quarter of an hour" (looks come every 15 minutes: one is always in time)
KEEP_WATCHED = 120               # finished rows in the record; the sums by group go on

# HTTP
HTTP_TIMEOUT_S = 6
TICK_BUDGET_S = 40


def pct(x):
    """0.07 → '+%7', -0.18 → '−%18', 0.001 → '%0': the sign before the percent, as on the page."""
    n = round(x * 100)
    return ('+' if n > 0 else '−' if n < 0 else '') + f'%{abs(n)}'


_ONES, _TENS = ('', 'i', 'si', 'ü', 'ü', 'i', 'sı', 'si', 'i', 'u'), ('', 'u', 'si', 'u', 'ı', 'si', 'ı', 'i', 'i', 'ı')


def part(x, whom=False):
    """80.2 → "%80'i" (satmış), 49 → "%49'u", whom: "%49'unu" (aldı, tutuyor). The ending follows the number as it is read aloud, the rule of lib/yazi.js."""
    n = round(x)
    e = _ONES[n % 10] or _TENS[n % 100 // 10] or ('ü' if n else 'ı')
    return f"%{n}'{e}" + (f'n{e[-1]}' if whom else '')
