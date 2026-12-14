// Free keyword sentiment for crypto headlines. Positive words push up, negative words push down.
const LEX = [
  ['rug pull', -3], ['vulnerab', -1], ['scam', -2], ['hacked', -3], [' hack ', -3], [' hack,', -3], ['hackers stole', -3], ['hackers drain', -3], ['exploit', -3], ['drained', -3], ['stolen', -3], ['bankrupt', -3],
  ['insolven', -3], ['delist', -3], ['fraud', -2], ['lawsuit', -2], ['sues', -2], ['sued', -2], ['indict', -2],
  ['crackdown', -2], ['bans ', -2], [' ban ', -2], ['outage', -2], ['halts', -2], ['suspend', -2], ['plunge', -2],
  ['crash', -2], ['tumble', -1.5], ['slump', -1.5], ['sell-off', -1.5], ['selloff', -1.5], ['outflow', -1.5],
  ['probe', -1.5], ['investigation', -1.5], ['dump', -1.5], ['liquidat', -1], ['bearish', -1], ['warning', -1],
  ['fears', -1], ['drop', -1], ['falls', -1], ['slides', -1], ['charges', -1.5], ['declin', -1], ['downside', -1],
  ['bear market', -1.5], ['could fall', -1], ['may fall', -1], ['sinks', -1.5],
  ['freez', -2], ['frozen', -2], ['in limbo', -1], ['pauses withdrawals', -2], ['shuts down', -2], ['collapse', -2],
  ['all-time high', 2], ['record high', 2], ['approval', 2], ['approves', 2], ['approved', 2], ['soars', 2],
  ['inflow', 1.5], ['surge', 1.5], ['rally', 1.5], ['rallies', 1.5], ['breakout', 1.5], ['adopts', 1.5],
  ['rebound', 1], ['recover', 1], ['bounces', 1], ['jumps', 1], ['gains', 1], ['climbs', 1], ['rises', 1], ['partnership', 1], ['adoption', 1], ['upgrade', 1],
  ['bullish', 1], ['accumulat', 1], ['buys ', 1], ['launch', 0.5],
];
// Whole-word match without regex escapes: name or ticker surrounded by non-alphanumerics.
const W = (t, f = '') => new RegExp('(^|[^A-Za-z0-9])' + t + '([^A-Za-z0-9]|$)', f);
const COIN_RX = {
  BTC: [/bitcoin/i, W('BTC')], ETH: [/ethereum/i, W('ether', 'i'), W('ETH')], SOL: [/solana/i, W('SOL')],
  XRP: [W('XRP', 'i'), /ripple/i], BNB: [W('BNB'), /binance coin/i], DOGE: [/dogecoin/i, W('DOGE')],
  ADA: [/cardano/i, W('ADA')], AVAX: [/avalanche/i, W('AVAX')], LINK: [/chainlink/i, W('LINK')], SUI: [W('Sui')],
};
// "the selling is over", "the worst is behind us": a bad word followed by its end is good news.
// Seen live 14 Dec 2026: "Bitcoin's forced selling is over, says analyst who called the crash" scored -2.
const ENDED = /(sell(ing|-off|off)?|crash|capitulation|bear market|downturn|correction|liquidations?|panic|the worst|bottom(ing)?)( [a-z']+){0,2} (is|are|has|have|may be|might be|looks)( been)? (over|ended|done|finished|behind|in)\b/;
function lex(text) {
  const t = ' ' + text.toLowerCase() + ' ';
  let s = 0; const hits = [];
  const ended = ENDED.test(t);
  for (const [w, v] of LEX) if (t.includes(w)) {
    if (ended && v < 0) continue;  // the bad word is what ended
    s += v; hits.push(w.trim());
  }
  if (ended) { s += 2; hits.push('dip sinyali'); }
  return { s, hits };
}
// Other coins are matched by their ticker in capitals only (e.g. "PEPE", "HYPE"), skipping short or common words.
const SKIP_TICKERS = new Set(['ONE', 'CAT', 'DOG', 'MON', 'TRUST', 'USELESS', 'SHELL', 'CORE', 'BABY', 'RAVE', 'QUANT', 'GIGGLE', 'BARD', 'KITE', 'CAP', 'LIT', 'INIT', 'EDEN', 'RIVER', 'GAS', 'ACT', 'MOVE', 'BLUR', 'MAGIC', 'GOAT', 'MEME', 'PEOPLE', 'ORDER', 'PROMPT', 'NEAR', 'SUN', 'TRUMP', 'MELANIA', 'FUN', 'TOP', 'NOT', 'BIO', 'AUCTION', 'SIGN', 'MAJOR', 'PARTI', 'BOME', 'API', 'ETF', 'SEC', 'CEO', 'USD', 'USDT', 'USDC']);
const extraRx = new Map();
function tickerRx(c) { if (!extraRx.has(c)) extraRx.set(c, W(c)); return extraRx.get(c); }
export function analyzeArticle(a, universe = []) {
  const ti = lex(a.title), de = lex(a.desc || '');
  // a negative headline is not rescued by positive words in the summary (and vice versa)
  const desc = ti.s && de.s && Math.sign(ti.s) !== Math.sign(de.s) ? 0 : de.s * 0.5;
  const score = Math.max(-4, Math.min(4, ti.s + desc));
  const text = a.title + ' ' + (a.desc || '');
  const coins = Object.keys(COIN_RX).filter(c => COIN_RX[c].some(rx => rx.test(text)));
  for (const c of universe) if (!COIN_RX[c] && c.length >= 3 && !SKIP_TICKERS.has(c) && /^[A-Z0-9]+$/.test(c) && tickerRx(c).test(text)) coins.push(c);
  return { ...a, score: +score.toFixed(1), coins, hits: [...new Set([...ti.hits, ...de.hits])].slice(0, 4) };
}
// Recency-weighted score per coin. Untagged market news (often about one small protocol or app)
// counts 0.3 for every coin and at most ±1 in total, so a single hack headline cannot block every trade.
export function newsScores(articles, coins, now = Date.now()) {
  const out = Object.fromEntries(coins.map(c => [c, { score: 0, top: null }]));
  let market = 0;
  for (const a of articles) {
    const w = Math.exp(-Math.max(0, now - a.t) / 3.6e6 / 6);
    const v = a.score * w;
    if (!a.coins.length) { market += v; continue; }
    for (const c of a.coins) if (out[c]) {
      out[c].score += v;
      if (!out[c].top || Math.abs(v) > Math.abs(out[c].top.v)) out[c].top = { v, title: a.title };
    }
  }
  const spill = Math.max(-1, Math.min(1, market * 0.3));
  for (const c of coins) out[c].score = +(out[c].score + spill).toFixed(2);
  return { coins: out, market: +market.toFixed(2) };
}
