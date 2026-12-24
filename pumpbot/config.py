"""Every knob of the pump bot in one place. Amounts in USD unless the name says otherwise."""

START_USD = 15.0                 # paper balance at start / after reset

# Scout: which fresh coins are worth a closer look
SCOUT_MIN_AGE_S = 45             # younger: not enough trades to judge (and snipers are still dumping)
SCOUT_MAX_AGE_S = 60 * 60        # older: the launch wave is over (user's video 2: 'Soon' tab, ≤60 min)
SCOUT_MIN_MCAP_SOL = 34          # in SOL, so it holds whatever SOL costs: launch is ~28 SOL, so it already climbed
SCOUT_MAX_MCAP_SOL = 330         # graduation (~85 SOL real reserves) is ~410 SOL; up to ~85% of the curve so the
                                 # near-graduation coins of the user's video 2 are in the test too (labelled by curve %)
SCOUT_TOP_N = 3                  # candidates checked in depth per tick (each costs 2–3 API calls)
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
NO_DATA_S = 10 * 60              # no price from any source for this long and
NO_DATA_N = 15                   #   for this many checks: close at the last seen price (with the higher fallback costs)

# HTTP
HTTP_TIMEOUT_S = 6
TICK_BUDGET_S = 40
