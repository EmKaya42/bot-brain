// All strategy knobs in one place. Paper trading only: no orders are ever sent to an exchange.
export const CONFIG = {
  START: Number(process.env.START_BALANCE || 1000),     // paper balance in USDT
  // the core list: always read; every other crypto perpetual on OKX is scanned, too
  COINS: ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'ADA', 'AVAX', 'LINK', 'SUI'],
  MIN_VOL_USD: 1_000_000, // trade only coins with at least $1M of 24h volume (thinner books make paper fills unrealistic)
  // Research 97-99 (26 Dec 2026): every rule of the signals had been measured on the 60 most traded coins, but the live bot looked at all ~150 above that volume.
  // On the same days (NOTLAR.md has the numbers) the coins from rank 61 on earned nothing and nearly doubled the largest drawdown. The basket had this limit from
  // the start, open positions stay when their coin leaves the list, the lab goes on with all coins (book `genis` = these rules without the limit). null = no limit.
  TOP_VOL: 60,           // the main bot's signals: only the n coins with the largest 24h $ volume
  MAX_FLOW_CHECKS: 12,   // money-flow lookups per check (OKX allows ~5 requests / 2s for these)
  LAB_FLOW_CHECKS: 4,    // extra lookups per check for candidates only the test lab needs (lib/lab.js)
  LAB_WHALE_CHECKS: 6,   // whale-flow lookups per check for lab candidates (Binance spot trades, lib/sources.js)
  EVERY_MS: 900_000,      // the timetable of the check (vercel.json, bot-check)
  CHECK_MS: 180_000,      // from then on a check asks nothing new (the server cuts it off after 300 seconds; the requests under way and the open positions take up to 70 more)
  SCAN_BUDGET_MS: 100_000, // of this the time it may spend reading the 1H / 4H charts of the whole list (usually 5-50 seconds)
  TFS: ['5m', '15m', '1H', '4H'],                       // 4 timeframes per coin
  MIN_AGREE: Number(process.env.MIN_AGREE || 3),          // charts that must agree (out of 4) to open a position
  // Main bot: 1% of equity per trade from 22 Dec 2026 (Research 32). It was 2% from 20 Dec (user's request); on 22 Dec a BTC squeeze
  // stopped all five SHORTs within ~75 minutes (1098 -> 991 $) and the user asked that such a loss must not happen again. In the
  // backtests 2% risk had worst days of -9..-15% and drawdowns of 22-36%; 1% plus GIVEBACK -3..-4.5% and 7-12%.
  // Research 39 (23 Dec 2026, the user: learn from the losses). The rules until then (LONG and SHORT, five positions of 1%) lost money in 24 of 27
  // two-month periods that no earlier research had looked at (-9% on average); their LONG trades lost in 21 of the 27, the SHORT ones in 10.
  // SHORT only, with the same total risk spread over 20 positions of 0.25% (s20 in scripts/backtest.mjs): better in 34 of all 43 periods, +5.5% per
  // period instead of -4%, average drawdown 10% instead of 21%, worst day -3.9% instead of -4.8%. 15 or 30 positions are close (+4.2, +2.9).
  // The price: less profit in strong trends (more than 10 points behind in 4 of 43). Not a sure profit: 2023-24 stayed slightly negative.
  // The lab keeps the old base (LAB_RISK, LAB_MAX_OPEN, LAB_EQ, both directions) and so stays the comparison.
  // Research 54 (23 Dec 2026, the user: "İşlem yapsın … beni kâra geçireceksin"): 70% of that risk for the SHORT signals, the rest of the room goes to
  // BASKET below. 43 periods: +5.8% per period instead of +4.1, 35 in profit instead of 25, average drawdown 7.3 instead of 9.1, worst day the same.
  // Research 100 (26 Dec 2026): 45% instead of 70%, and a larger basket (65% of the equity instead of 50%), so that both sides move the account about as much.
  // On the coins the bot really trades the signals carried four fifths of the risk and brought a quarter of the profit. Every day of 2021 - Nov 2026 once:
  // +4.3% per 55 days instead of +3.8, largest drawdown 15 instead of 19, daily swings a sixth smaller. All nine conditions written down beforehand held.
  RISK: 0.001125,
  // Market-neutral basket (lib/basket.js): once per UTC day, among the n coins with the largest 30-day volume, LONG the q share nearest to the top of
  // its 20/40/60-day range, SHORT the q share nearest to the bottom, `share` of the equity in total (half per side), spread over `tranches` days.
  // 2020-2026 on Binance's archive, delisted coins, costs and funding included: 6 of 7 years in profit, Sharpe 1.66 in 2023-2026, daily correlation
  // with the SHORT signals 0.2; 19 of 19 neighbouring settings held up. On OKX's own candles at half of the equity: +5.9 / 16.1 / 25.4 / 8.3% in 2023-2026,
  // 70% of all 55-day windows in profit (+2.4% on average, worst -7.0%); October 2026 -3.9%, November and December about -1%.
  // Research 58 (23 Dec 2026): `flow.w` of the basket is ranked by net buying with market orders over flow.n days (OKX taker volumes) instead of by price.
  // OKX data Feb 2024 - Dec 2026, half of the equity as well: Sharpe 2.29 instead of 1.73, largest drawdown 5.8 instead of 8.8, 76% of 55-day windows in profit
  // instead of 68%, 27 of 27 neighbouring settings better. The second half of 2026 was slightly negative for both halves (-2.6 / -0.9%).
  // Research 100: share 0.65 instead of 0.5, see RISK. The whole basket at this size: worst 55 days -8.3%, largest drawdown about 10%.
  // Research 103: rest = so many full minutes the day's trades wait as limit orders before they are done at the market (basket.js settleOrders). On 670 nights
  // never looked at before, nine trades of ten were filled that way and 2.7 of the 8 bp a trade costs were saved (t 21; +0.17 points in 55 days).
  // null = off (open basket positions are then closed). flow: null = the price ranking alone. rest: 0 = market orders at once.
  BASKET: { share: 0.65, n: 60, q: 0.2, days: [20, 40, 60], flow: { n: 10, w: 0.5 }, tranches: 5, volFloor: 0.03, stop: 0.4, minTrade: 0.001, rest: 3, skip: ['XAUT', 'PAXG', 'USDC'] },
  NO_LONG: true,
  // No daily loss limit: taken out at the user's request (23 Dec 2026, it was 2%). The lab's base still has one (STRAT.dayLoss).
  // Main bot only (the lab keeps STRAT as its base). 20 Dec 2026: the lab's t15 book (trailing stop 1.5 ATR) led ctrl by 4.6 points
  // at 30 trades; backtest with today's rules: better in 4 of 5 data sets (avg R 0.108→0.126, 0.112→0.125, 0.046→0.051, −0.066→−0.028; d90 worse).
  MAIN_S: { trailAtr: 1.5 },
  LAB_RISK: 0.01,        // lab base risk (ctrl 1%, x2 2%, x3 3%)
  MAX_OPEN: 20,          // main bot: max simultaneous positions (3 until 18 Dec 2026, then 5, 20 small ones since 23 Dec: see RISK)
  LAB_MAX_OPEN: 5,       // lab base
  // Research 6 (20 Dec 2026): while the last 10 closed trades sum below 0R, at most 3 positions (trading the bot's own equity curve).
  // 5 positions lost 28.6% in Aug–Oct (3: +0.3%); with this filter +3.8%, and the drawdown fell in all 4 data sets.
  // The main bot scales both numbers with its 20 positions (Research 39).
  EQ_FILTER: { n: 40, open: 12 },
  LAB_EQ: { n: 10, open: 3 },
  // Research 39 (23 Dec 2026): the learning memory called a setup weak after 5-20 trades (average <= -0.25R) and then asked for 4/4 charts and
  // money flow >= 1. That is mostly noise: it helped in only 15 of 43 past periods (-3 points on average); judging by 10, 20 or 40 trades did not
  // help either. Off: weak setups are still counted and noted, they no longer block entries.
  LEARN_WEAK: false,
  // Research 32 (22 Dec 2026, after a BTC squeeze took all five open SHORTs within ~75 minutes): the one of its three protections that helped in both data sets
  // (a cap on the total open risk and no entries against a strong BTC move did not; scripts/backtest.mjs still knows them). 3% with a 24-hour pause: 150 coins +19 points, 60 coins +1,
  // worst day about -3..-4.5%, the best worst-window and drawdown of its neighbours (12 hours: +24 / -5; 6 hours: bad).
  // Research 52 (23 Dec 2026, the user: "İşlem yapsın"): the bot no longer stops for those 24 hours, it goes on with positions of half the normal size.
  // 43 periods: full pause +5.5 / drawdown 9.9 / worst day -3.9, half size +4.1 / 10.3 / -4.1, no guard +4.1 / 11.8 / -6.3.
  // Since Research 54 it watches the SHORT signals alone (their own P/L, the basket left out): 3% x 0.45, as their risk is 0.45 of what it was (x 0.7 until
  // Research 100).
  GIVEBACK: { pct: 0.0135, h: 24, risk: 0.5 },   // signals' equity pct below its 24h high → close every signal position; for h hours new ones at `risk` x the normal size
  LAB_GB: { pct: 0.03, h: 24, risk: 0.5 },      // the same guard for the lab books that use it (w20, short5), at their full risk
  MAX_LEV: 3,            // notional capped at 3x equity
  SL_ATR: 1.5,           // the stop in ATR when there is no swing low / high to put it behind
  FEE: 0.0005,           // 0.05% taker fee per side (market orders: entries, stops, signal / news exits)
  MAKER_FEE: 0.0002,     // 0.02% maker fee: take-profit and the +1R half close are resting limit orders (no slippage)
  SLIP: 0.0003,          // 0.03% simulated slippage per fill
  COOLDOWN_MIN: 30,      // wait after closing a coin before re-entering it
  NEWS_BLOCK: 2,         // news score that blocks trades against it
  NEWS_EXIT: 3.5,        // news score that force-closes a position against it
  MIN_TICK_MS: 55_000,   // dashboard-triggered checks at most once a minute
  // Strategy v2 (chart lines + better exits). Values chosen by backtest: scripts/backtest.mjs
  STRAT: {
    v: 2,
    needH1: true,        // the 1H chart must point the same way
    needH4: true,        // the 4H chart must point the same way
    trendFilter: true,   // no LONG in a falling 1H structure (lower highs + lower lows), no SHORT in a rising one
    swingStop: true,     // stop beyond the nearest swing low / high ...
    stopTf: '1H',        // ... of the 1H chart
    stopPad: 0.2,        // ... plus this many ATR
    stopMinAtr: 1.2, stopMaxAtr: 3,
    minStopPct: 0.01,    // stop at least 1% away: tighter stops lose most of each trade to fees
    roomR: 2,            // need 2R of room to the next support / resistance / trend line
    tpR: 3,              // final target
    partialFrac: 0.5,    // at +1R close half the position
    lockR: 0.2,          // ... and move the stop to +0.2R (covers fees) instead of entry
    trailAtr: 2,         // then trail the stop 2 x ATR(1H) behind the best price
    fundMax: 0.0001,     // no LONG while funding > +0.01% per 8h (longs paying above the base rate), no SHORT below -0.01%
    // Research 2 (backtest on 60 coins / 56 days + 10 coins / 88 days). Replacing a stale position with a new signal lost 31.7R on 60 coins: not done
    momBars: 60,         // 10-day momentum: the last 60 4H closes must have moved in the trade's direction
    momMin: 0,
    dayLoss: 0.02,       // lab base only: no new entries once a book is 2% below the day's (UTC) starting equity
  },
};
