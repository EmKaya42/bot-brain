// Free keyword sentiment for crypto headlines. Positive words push up, negative words push down.
// Words match at the start of a word ('drop' does not match 'airdrop', 'sued' does not match 'issued');
// a trailing $ means the whole word ('ban$' does not match 'bankruptcy').
const LEX = [
  ['rug pull', -3], ['vulnerab', -1], ['scam', -2], ['hacked', -3], ['hack$', -3], ['hacks$', -3], ['hackers stole', -3], ['hackers drain', -3],
  ['exploit', -3], ['drained', -3], ['stolen', -3], ['heist', -3], ['bankrupt', -3], ['insolven', -3], ['delist', -3], ['fraud', -2],
  ['lawsuit', -2], ['sues$', -2], ['sued$', -2], ['indict', -2], ['crackdown', -2], ['bans$', -2], ['ban$', -2], ['outage', -2],
  ['halts$', -2], ['halted$', -2], ['suspend', -2], ['plunge', -2], ['crash', -2], ['tumble', -1.5], ['slump', -1.5], ['sell-off', -1.5],
  ['selloff', -1.5], ['outflow', -1.5], ['probe', -1.5], ['investigation', -1.5], ['dump', -1.5], ['liquidat', -1], ['bearish', -1],
  ['warning', -1], ['warns$', -1], ['fears$', -1], ['drop', -1], ['falls$', -1], ['fell$', -1], ['slides$', -1], ['slide$', -1],
  ['slips$', -1], ['slipped$', -1], ['sliding', -1], ['pull(s|ed|ing)? \\$[\\d.]+ ?[mb]\\w* (out )?(of|from)', -1.5, 'pulls $ from'], ['dips$', -1], ['dipped$', -1], ['sink', -1.5], ['sank$', -1.5], ['charges$', -1.5], ['declin', -1],
  ['downside', -1], ['downturn', -1], ['bear market', -1.5], ['could fall', -1], ['may fall', -1], ['freez', -2], ['frozen', -2],
  ['in limbo', -1], ['falling$', -1], ['pain$', -1], ['sanction', -1.5], ['attack', -1.5], ['pauses withdrawals', -2], ['shuts down', -2], ['collapse', -2], ['breach', -2], ['flaw', -1], ['malware', -1.5],
  ['leak', -1], ['exposed$', -1], ['losing streak', -1], ['weigh on', -1], ['weighs on', -1], ['struggl', -1], ['re-test lows', -1],
  ['retest lows', -1], ['new lows', -1], ['bad news', -1], ['down \\d+(\\.\\d+)?%', -1.5, 'down %'], ['overissu', -0.5], ['over-issu', -0.5],
  ['all-time high', 2], ['record high', 2], ['approves$', 2], ['approved$', 2], ['soars$', 2], ['soar$', 2],
  ['inflow', 1.5], ['surge', 1.5], ['surging', 1.5], ['rally', 1.5], ['rallies', 1.5], ['rallied', 1.5], ['breakout', 1.5], ['adopts(?= ([\\w-]+ ){0,2}(bitcoin|btc|crypto|stablecoins?|ethereum|blockchain|digital assets?))', 1.5, 'adopts'],
  // "Bitcoin pares gains after rallying to $49K" (23 Dec 2026) scored +2.5
  ['(par(es?|ed|ing)|trim(s|med|ming)?|eras(es?|ed|ing)|los(es?|t|ing)|giv(es?|ing) (up|back)|gave (up|back)|wip(es?|ed|ing) out)( (all|most|some|of|its|the|their|early|earlier|recent|weekly|daily|day\'s|week\'s)){0,4} gains$', -1, 'gives back gains'],
  ['rebound', 1], ['recover', 1], ['bounce', 1], ['jumps$', 1], ['jumped$', 1], ['(?<!less |(par(es?|ed|ing)|trim(s|med|ming)?|eras(es?|ed|ing)|los(es?|t|ing)|giv(es?|ing) (up|back)|gave (up|back)|wip(es?|ed|ing) out)( (all|most|some|of|its|the|their|early|earlier|recent|weekly|daily|day\'s|week\'s)){0,4} )gains(?! tax)$', 1, 'gains'], ['(?<!less )gain(?! tax)$', 1, 'gain'], ['climbs$', 1], ['rises$', 1],
  ['partnership', 1], ['adoption', 1], ['upgrade', 1], ['bullish', 1], ['accumulat', 1], ['buys$', 1], ['launch', 0.5],
].map(([w, v, label]) => [label || w.replace(/\$$/, ''), v, new RegExp('(?<![a-z0-9])' + w.replace(/\$$/, '(?![a-z])'), 'g')]);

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
// "recovering from overnight plunge", "snaps 9-week losing streak": the bad word is what is being left behind.
const LEFT_BEHIND = /(recover(s|ed|ing)?|rebound(s|ed|ing)?|bounc(es|ed|ing)) from (an |the |its )?([a-z-]+ ){0,2}(plunge|crash|drop|sell-?off|dip|slump|lows?)|(snap(s|ped|ping)?|end(s|ed|ing)?|break(s|ing)?|broke) (a |its )?[a-z0-9-]* ?losing streak/;
// 'recover' about stolen funds or lost keys is not a price recovery.
const RECOVER_FUNDS = /recover(y|s|ed|ing)? (of )?(the )?(stolen |lost |hacked )?(funds|keys?|assets|seed|wallets?|crypto|coins|tokens|private)|recovery plan|flaw|vulnerab|exploit|stolen|breach|bug\b|leak/;
// "even at bear market depths", "even during the crash": the bad word is a concession, the headline says something held up.
// Seen live 17 Dec 2026: "Nobody is leaving bitcoin futures even at bear market depths" scored -1.5.
const CONCESSION = /\beven (at|in|during|through|amid|as|after) /;
// "reopens withdrawals after hack": the exchange is back; the hack is what is being left behind.
// Seen live 17 Dec 2026: "Mercado Bitcoin Reopens Crypto Withdrawals Six Weeks After Hack" scored -3.
const RESUMED = /(reopen|resum|restor|re-enabl)\w* (crypto |all |full )?(withdrawals|deposits|trading|services|operations)/;
// A regulator saying an activity is allowed: no-action relief, no registration needed, "blessed".
// Seen live 17 Dec 2026: "SEC staff says certain DeFi lending activities don't require registration" scored 0.
const REG_CLEAR = /no-action (relief|letter)|(do not|does not|don't|doesn't|won't|will not) (need|require) (a )?(registration|licen)|(sec|cftc|regulat\w*|fca)\b[^.]{0,20} bless(es|ed)?\b/;
// 'approval' is good news only when a regulator approves something (an ETF, a licence), not a governance vote.
const REG_APPROVAL = /(etf|sec|regulat\w*|licen[cs]\w*|cftc|fca|mica)\b[^.]{0,40}approv|approv\w* (of|for) [^.]{0,30}(etf|licen)/;
// Moves of other assets: a rally in the dollar or in bond yields is bad for crypto, a rally in stocks says nothing about it.
// Seen live 15-16 Dec 2026: "Bitcoin slips below $45,000 as the dollar 'wrecking-ball' rally continues" scored +2.3.
const DOLLAR = /(dollar|dxy|greenback|yields?)$/;
const OTHER = /(stocks?|equities|shares|nasdaq|s&p( 500)?|dow|nikkei|gold|silver|oil|nvidia|anthropic|openai|tesla|apple|chip-?backed debt|debt|bonds?|rates?)$/;
const CRYPTO_SUBJ = /(bitcoin|btc|ether|ethereum|eth|crypto|token|coin|altcoins?|etfs?|solana|xrp)$/;
const STRONG_DOLLAR = /strong(er)? dollar|dollar strength|dollar('s)? (\w+ ){0,2}(gain|rally|surge|rise)/;

// Who a word at position i is about: the last asset named in its clause, or 'in the dollar' just after it.
function subjectOf(t, i, len) {
  const before = t.slice(0, i).split(/,|;|:|\.|—| as | while | but | after | amid | despite /).pop();
  const after = t.slice(i + len, i + len + 30);
  const m = after.match(/^\w* (in|for) (the )?(us )?((treasury |bond )?yields?|[a-z&]+( 500)?)/);      // "surge in bond yields" is about yields, not about bonds
  if (m && DOLLAR.test(m[4])) return 'dollar';
  if (m && OTHER.test(m[4])) return 'other';
  const words = before.replace(/['‘’"]/g, ' ').split(/[^a-z0-9&-]+/).filter(Boolean);
  for (let k = words.length - 1; k >= 0 && k >= words.length - 5; k--) {
    const w = words[k];
    if (CRYPTO_SUBJ.test(w)) return 'crypto';
    if (DOLLAR.test(w)) return 'dollar';
    if (OTHER.test(w)) return 'other';
  }
  return null;
}

// Bullish is also the name of an exchange: "Bullish, Equiniti get SEC no-action relief", "3 years after Bullish takeover"
const COMPANY = /\bBullish(?=,|['’]s| (takeover|exchange|IPO|stock|shares)\b)|(?<=\b(for|by|after|with) )Bullish\b/g;
export function lex(text) {
  const t = ' ' + text.replace(COMPANY, 'the exchange').toLowerCase().replace(/[‘’]/g, "'") + ' ';
  let s = 0; const hits = [];
  const ended = ENDED.test(t), left = LEFT_BEHIND.test(t), funds = RECOVER_FUNDS.test(t), resumed = RESUMED.test(t);
  const conc = t.match(CONCESSION), concAt = conc ? conc.index : -1;
  for (const [w, v, rx] of LEX) {
    rx.lastIndex = 0;
    const m = rx.exec(t);
    if (!m) continue;
    if ((ended || left) && v < 0 && !/hack|exploit|stolen|scam|fraud|breach/.test(w)) continue;  // the bad word is what ended
    if (w === 'recover' && funds) continue;
    if (v < 0 && resumed) continue;                          // withdrawals are back: the hack or freeze is behind
    if (v < 0 && concAt >= 0 && m.index > concAt) continue;  // "even at bear market depths"
    if (v > 0) {
      const who = subjectOf(t, m.index, m[0].length);
      if (who === 'dollar') { s -= 0.5; hits.push(w + ' (dolar)'); continue; }
      if (who === 'other') continue;
    }
    s += v; hits.push(w);
  }
  if (REG_APPROVAL.test(t)) { s += 2; hits.push('onay'); }
  if (REG_CLEAR.test(t)) { s += 1.5; hits.push('düzenleyici izin'); }
  if (resumed) { s += 1; hits.push('yeniden açıldı'); }
  if (STRONG_DOLLAR.test(t) && !hits.some(h => h.includes('(dolar)'))) { s -= 0.5; hits.push('güçlü dolar'); }
  if (ended) { s += 2; hits.push('dip sinyali'); }
  return { s, hits };
}

// Is a headline about crypto at all? Untagged news about AI stocks or chip exports should not move the crypto market score.
// Seen live 16 Dec 2026: "Anthropic Stock Jumps as Claude Maker Secures $1.9 Billion Data Center Deal" counted +2.3.
const CRYPTO_RX = /crypto|bitcoin|\bbtc\b|ethereum|\beth(er)?\b|blockchain|token|stablecoin|defi\b|web3|\bnfts?\b|altcoin|coinbase|binance|tether|usdt|usdc|onchain|on-chain|wallet|\bdex\b|satoshi|ledger|kraken|\bokx\b|bybit|bitmart|solana|\bxrp\b|memecoin|\bcoins?\b|miners?\b|mining|halving|exchange|perps?\b|cbdc|\bdao\b|staking|zcash|zksync|aave|uniswap|layer[- ]?2|rollup|airdrop|etherscan|trezor|saylor|microstrategy|\bstrc\b|ava labs|world liberty|circle\b|ripple/i;

// Other coins are matched by their ticker in capitals only (e.g. "PEPE", "HYPE"), skipping short or common words.
const SKIP_TICKERS = new Set(['ONE', 'CAT', 'DOG', 'MON', 'TRUST', 'USELESS', 'SHELL', 'CORE', 'BABY', 'RAVE', 'QUANT', 'GIGGLE', 'BARD', 'KITE', 'CAP', 'LIT', 'INIT', 'EDEN', 'RIVER', 'GAS', 'ACT', 'MOVE', 'BLUR', 'MAGIC', 'GOAT', 'MEME', 'PEOPLE', 'ORDER', 'PROMPT', 'NEAR', 'SUN', 'TRUMP', 'MELANIA', 'FUN', 'TOP', 'NOT', 'BIO', 'AUCTION', 'SIGN', 'MAJOR', 'PARTI', 'BOME', 'API', 'ETF', 'SEC', 'CEO', 'USD', 'USDT', 'USDC', 'ANT', 'NVDA', 'AI']);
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
  return { ...a, score: +score.toFixed(1), coins, crypto: coins.length > 0 || CRYPTO_RX.test(text), hits: [...new Set([...ti.hits, ...de.hits])].slice(0, 4) };
}

// Same story from two sources (or a live blog updated twice) is counted once.
// Seen live 16 Dec 2026: the CertiK $9.6B hack report came from Cointelegraph (-3.8) and Decrypt (-3) and counted twice.
const STOP = new Set(['with', 'from', 'that', 'this', 'into', 'after', 'over', 'says', 'said', 'will', 'could', 'live', 'updates', 'news', 'what', 'here', 'their', 'have', 'more', 'than', 'about', 'amid', 'below', 'above', 'under', 'back', 'just', 'year', 'week', 'today']);
export function storyKey(title) {
  const t = title.toLowerCase().replace(/\$(\d+(?:\.\d+)?)\s*(billion|b)\b/g, '$1b').replace(/\$(\d+(?:\.\d+)?)\s*(million|m)\b/g, '$1m')
    .replace(/\$(\d+),(\d{3})\b/g, (_, a, b) => (b === '000' ? a + 'k' : a + '.' + b + 'k')).replace(/\$(\d+(?:\.\d+)?)k\b/g, '$1k');
  return new Set(t.split(/[^a-z0-9.]+/).map(w => w.replace(/\.$/, '')).filter(w => (w.length >= 4 && !STOP.has(w)) || /\d/.test(w)).map(w => (/\d/.test(w) ? w : w.slice(0, 5))));
}
export function sameStory(a, b) {
  let n = 0, num = false;
  for (const w of a) if (b.has(w)) { n++; if (/\d/.test(w) && /[kmb]$|^\d+\.\d+$/.test(w)) num = true; }
  const j = n / (a.size + b.size - n || 1);
  return j >= 0.5 || (num && n >= 3);
}
function dedupe(articles) {
  const groups = [];
  for (const a of articles) {
    const k = storyKey(a.title);
    const g = groups.find(g => sameStory(g.key, k) && g.items.every(x => Math.abs(x.t - a.t) < 12 * 3.6e6 && Math.sign(x.score) === Math.sign(a.score)));
    if (g) g.items.push(a); else groups.push({ key: k, items: [a] });
  }
  // one entry per story: newest time, average score, all coins named
  return groups.map(({ items }) => items.length === 1 ? items[0] : {
    ...items[0], t: Math.max(...items.map(x => x.t)), score: items.reduce((s, x) => s + x.score, 0) / items.length,
    coins: [...new Set(items.flatMap(x => x.coins))], crypto: items.some(x => x.crypto !== false), dup: items.length,
  });
}

// Recency-weighted score per coin. Untagged market news (often about one small protocol or app)
// counts 0.3 for every coin and at most ±1 in total, so a single hack headline cannot block every trade.
// Untagged news that is not about crypto (AI stocks, chips, sports betting) does not count at all.
export function newsScores(articles, coins, now = Date.now()) {
  const out = Object.fromEntries(coins.map(c => [c, { score: 0, top: null }]));
  let market = 0;
  for (const a of dedupe(articles)) {
    const w = Math.exp(-Math.max(0, now - a.t) / 3.6e6 / 6);
    const v = a.score * w;
    if (!a.coins.length) { if (a.crypto !== false) market += v; continue; }
    for (const c of a.coins) if (out[c]) {
      out[c].score += v;
      if (!out[c].top || Math.abs(v) > Math.abs(out[c].top.v)) out[c].top = { v, title: a.title };
    }
  }
  const spill = Math.max(-1, Math.min(1, market * 0.3));
  for (const c of coins) out[c].score = +(out[c].score + spill).toFixed(2);
  return { coins: out, market: +market.toFixed(2) };
}
