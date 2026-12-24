// Stock panel settings. Paper trading only: no orders are ever sent to a broker. Long only (no short selling).
export const MARKETS = {
  bist: {
    name: 'Borsa İstanbul', short: 'BIST', cur: 'TRY', sym: '₺', start: 20000,
    index: 'XU100.IS', fx: 'USDTRY=X', tz: 'Europe/Istanbul',
    open: [10, 0], close: [18, 0],  // local time (Istanbul): continuous trading 10:00-18:00
    fee: 0.0015,                    // commission + tax per side (typical online broker)
    divTax: 0.15,                   // withholding tax on dividends
    jump: 0.25,                     // daily limit 10%: a bigger overnight change (log) is a split or a rights issue, not a price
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
    divTax: 0.2,                    // US withholding tax for a holder in Turkey
    wholeShares: false,             // fractional shares
    universe: 'AAPL MSFT NVDA AMZN GOOGL META TSLA AVGO BRK-B JPM V MA UNH XOM LLY JNJ PG HD COST WMT NFLX AMD CRM ORCL KO PEP MRK ABBV BAC CVX ADBE CSCO INTC QCOM TXN DIS MCD NKE PLTR UBER'.split(' '),
    news: ['stock market', 'Federal Reserve interest rates', 'US inflation CPI', 'S&P 500 earnings'],
    lang: { hl: 'en-US', gl: 'US', ceid: 'US:en' },
  },
};
// Long-term rotation chosen by scripts/stock-backtest.mjs (4 years of daily data, see NOTLAR.md "Borsa paneli"):
// hold the stocks that beat the index most over the last 6 months (relative strength), equal weight, no stop,
// re-chosen every month (US) or every 3 months (BIST). No index filter: positions are held in weak markets too.
//   US  u5rsf: +420% (2y +33%) vs S&P 500 +77% (2y +16%), max drawdown 33% (index 19%)
//   BIST b8rs: +242% (2y +45%) vs XU100 +107.5% (2y +7%), max drawdown 33% (index 30%), with the rights issues mended that Yahoo leaves out
//   (24 Dec 2026; before that +241%). The neighbours: 5 stocks +165%, 10 stocks +257%, monthly +140%, only with money flowing in +202%, equal weight +132%.
// Earlier choice (strongest uptrend by score, index filter): US +231% / BIST +170%. Neighbouring settings
// (8-10 stocks, monthly or quarterly) gave similar results, so the edge is not one lucky setting.
export const ROTATION = {
  us: { every: 21, days: 30, top: 5, pick: 'flow', rank: 'rs', regime: false,
    text: 'her ay: son 6 ayda S&P 500\'ü en çok geçen ve parası giren (CMF veya OBV pozitif) 5 hisse',
    test: 'ABD, 4 yıl: +%420 (son 2 yıl +%33) · S&P 500 +%77 (+%16) · 40 hisseyi eşit tutmak +%136 · en kötü düşüş %33 (endeks %19)' },
  bist: { every: 63, days: 91, top: 8, pick: 'any', rank: 'rs', regime: false,
    text: '3 ayda bir: son 6 ayda XU100\'ü en çok geçen 8 hisse',
    test: 'BIST, 4 yıl: +%242 (son 2 yıl +%45) · XU100 +%107.5 (+%7) · 47 hisseyi eşit tutmak +%132 · en kötü düşüş %33 (endeks %30)' },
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
