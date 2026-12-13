// Stock panel settings. Paper trading only: no orders are ever sent to a broker. Long only (no short selling).
export const MARKETS = {
  bist: {
    name: 'Borsa İstanbul', short: 'BIST', cur: 'TRY', sym: '₺', start: 20000,
    index: 'XU100.IS', fx: 'USDTRY=X', tz: 'Europe/Istanbul',
    open: [10, 0], close: [18, 0],  // local time (Istanbul): continuous trading 10:00-18:00
    fee: 0.0015,                    // commission + tax per side (typical online broker)
    wholeShares: true,
    universe: 'AKBNK ALARK ASELS ASTOR BIMAS CCOLA DOAS EKGYO ENKAI EREGL FROTO GARAN GUBRF HEKTS ISCTR KCHOL KONTR TRALT KRDMD MGROS OYAKC PETKM PGSUS SAHOL SASA SISE TAVHL TCELL THYAO TOASO TTKOM TUPRS ULKER YKBNK AEFES MAVI ARCLK BRSAN CIMSA ENJSA HALKB VAKBN OTKAR SOKM TSKB AKSEN ODAS'
      .split(' ').map(s => s + '.IS'),
    news: ['Borsa İstanbul', 'BIST 100', 'Merkez Bankası faiz', 'enflasyon TÜİK', 'dolar TL kur'],
    lang: { hl: 'tr', gl: 'TR', ceid: 'TR:tr' },
  },
  us: {
    name: 'ABD Borsası', short: 'ABD', cur: 'USD', sym: '$', start: 300,
    index: '^GSPC', fx: null, tz: 'America/New_York',
    open: [9, 30], close: [16, 0],  // local time (New York), follows daylight saving
    fee: 0.0005,                    // no commission, spread / slippage only
    wholeShares: false,             // fractional shares
    universe: 'AAPL MSFT NVDA AMZN GOOGL META TSLA AVGO BRK-B JPM V MA UNH XOM LLY JNJ PG HD COST WMT NFLX AMD CRM ORCL KO PEP MRK ABBV BAC CVX ADBE CSCO INTC QCOM TXN DIS MCD NKE PLTR UBER'.split(' '),
    news: ['stock market', 'Federal Reserve interest rates', 'US inflation CPI', 'S&P 500 earnings'],
    lang: { hl: 'en-US', gl: 'US', ceid: 'US:en' },
  },
};
// Long-term rotation chosen by scripts/stock-backtest.mjs (4 years of daily data, see NOTLAR.md "Borsa paneli"):
// every `every` trading days hold the `top` strongest uptrend stocks with money flowing in, equal weight, no stop.
// US: monthly top 5 (+231% vs S&P 500 +77%, equal-weight list +136%). BIST: quarterly top 8 (+155% vs XU100 +107%, list +124%).
export const ROTATION = {
  us: { every: 21, days: 30, top: 5 },                  // (reentry tested for US too: mixed, deeper drawdowns, not used)
  bist: { every: 63, days: 91, top: 8, reentry: true }, // reentry: while fully in cash, buy as soon as picks appear (+170% vs +155%; 2y +15.4% vs +9.7%)
};
// Short-term breakout rules (tested, not used live: they trailed both indexes) and the shared knobs.
export const SSTRAT = {
  breakout: true, pullback: false, trend: false,
  needFlow: true,        // money flowing in: CMF(20) > 0 and OBV rising
  regime: true,          // no new buys while the index is below its 200-day average
  stopAtr: 2,            // first stop 2 x ATR(20) under the entry
  trailAtr: 3,           // then trail 3 x ATR(20) under the highest close
  exitSma50: false,
  risk: 0.015,           // risk 1.5% of the market's capital per position
  maxPosPct: 25,         // at most 25% of the capital in one stock
  maxOpen: 5,
};
