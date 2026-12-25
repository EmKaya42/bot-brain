// Public, key-free market data and news. OKX = perpetual futures (long/short), Binance spot = second opinion.
const OKX = 'https://www.okx.com';
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(url, type = 'json') {
  const r = await fetch(url, { headers: { 'User-Agent': 'bot-brain/1.0', Accept: '*/*' }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw Object.assign(new Error(`${new URL(url).host} HTTP ${r.status}`), { status: r.status });
  return type === 'json' ? r.json() : r.text();
}
async function okx(path) {
  const d = await get(OKX + path);
  if (d.code !== '0') throw Object.assign(new Error(`OKX ${d.code} ${d.msg}`), { okx: d.code });
  return d.data;
}
// One more try after a moment, only for the few requests a check cannot do without (prices, coin list, candles of open positions). Not for an
// answer that would be the same again: a wrong request or a coin OKX does not know (51001). The large scans have their own second round.
const again = async fn => {
  try { return await fn(); }
  catch (e) { if (e.okx === '51001' || (e.status >= 400 && e.status < 500 && e.status !== 429)) throw e; await sleep(1200); return fn(); }
};
// OKX answers 40 candle requests in 2 seconds per address and refuses the rest. All callers stand in this one line: the end of one list and the start of
// the next, or the pages of a long gap, would otherwise come together. sent: when the last 36 requests really went out (a timer can be late), oldest first.
const sent = []; let line = Promise.resolve();
const candlePace = () => (line = line.then(async () => {
  const wait = sent.length < 36 ? 0 : sent[0] + 2000 - Date.now();
  if (wait > 0 && wait < 1e4) await sleep(wait);        // more than that: the clock was set back
  sent.push(Date.now()); if (sent.length > 36) sent.shift();
}));
// Newest `limit` candles (at most 300), oldest first; `after`: only candles that opened before that time.
export async function okxCandles(coin, bar, limit = 150, after = 0) {
  await candlePace();
  const d = await okx(`/api/v5/market/candles?instId=${coin}-USDT-SWAP&bar=${bar}&limit=${limit}${after ? `&after=${after}` : ''}`);
  const k = d.map(r => ({ t: +r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[7], done: r[8] === '1' })).reverse();
  if (k.some(c => !(c.t > 0 && c.o > 0 && c.c > 0 && c.l > 0 && c.h >= c.l))) throw new Error(`bozuk mum: ${coin} ${bar}`);   // an empty price is not 0: it would hit every target
  return k;
}
// Every candle since `since` (ms), oldest first, however long the checks were interrupted: 1-minute candles, or longer ones when the gap is
// longer than the 1,440 candles OKX keeps per size. Returns { k, len } with the candle length in ms. `bars`: sizes to choose from, small to large.
const BAR_MS = { '1m': 6e4, '5m': 3e5, '15m': 9e5, '1H': 36e5 };
export async function okxCandlesSince(coin, since, bars = ['1m', '5m', '15m', '1H']) {
  const now = Date.now(), bar = bars.find(b => (now - since) / BAR_MS[b] < 1400) || bars[bars.length - 1], len = BAR_MS[bar];
  let k = [], after = 0;
  for (let page = 0; page < 5; page++) {
    const need = Math.ceil(((after || now) - since) / len) + 2, p = await again(() => okxCandles(coin, bar, Math.min(300, need), after));
    k = [...p, ...k];
    if (!p.length || p[0].t <= since) break;
    after = p[0].t;
  }
  return { k, len };
}
export async function okxPrices() {
  return (await okxTickers()).prices;
}
// Funding rates that were really paid after `since` (ms): [{ t, r }]. A LONG pays a positive rate, a SHORT receives it.
export async function okxFundingHistory(coin, since) {
  const d = await okx(`/api/v5/public/funding-rate-history?instId=${coin}-USDT-SWAP&limit=100`);
  return d.map(x => ({ t: +x.fundingTime, r: +(x.realizedRate || x.fundingRate) })).filter(x => x.t > since && Number.isFinite(x.r));
}
// Market-order (taker) buys and sells of one perpetual per UTC day in USDT, oldest first: [{ t, b, s }]. The running day is the last row.
export async function okxTakerDays(coin, limit = 20) {
  const d = await okx(`/api/v5/rubik/stat/taker-volume-contract?instId=${coin}-USDT-SWAP&period=1Dutc&unit=2&limit=${limit}`);
  return d.map(x => ({ t: +x[0], s: +x[1], b: +x[2] })).reverse();
}
// Last price and 24h volume in USDT for every USDT perpetual. The last trade can be a stray one in a thin book: when it lies more than 1% outside the
// current bid and ask, the nearer of the two is the price (24 Dec 2026; on that day all coins with $1M of volume were within 0.3%).
export async function okxTickers() {
  const d = await again(() => okx('/api/v5/market/tickers?instType=SWAP'));
  const prices = {}, vols = {};
  for (const x of d) {
    if (!x.instId.endsWith('-USDT-SWAP') || !(+x.last > 0)) continue;   // an empty or zero price is no price
    const c = x.instId.replace('-USDT-SWAP', '');
    const last = +x.last, bid = +x.bidPx, ask = +x.askPx, p = bid > 0 && ask >= bid ? (last < bid * 0.99 ? bid : last > ask * 1.01 ? ask : last) : last;
    prices[c] = p; vols[c] = Math.round(+x.volCcy24h * p) || 0;
  }
  return { prices, vols };
}
// Every crypto USDT perpetual that is trading on OKX (stock and commodity contracts left out, and so is a coin whose removal is announced: a
// perpetual only gets an expiry time when OKX is going to take it offline).
export async function okxCryptoSwaps() {
  const d = await again(() => okx('/api/v5/public/instruments?instType=SWAP'));
  return d.filter(x => x.settleCcy === 'USDT' && x.state === 'live' && x.instCategory === '1' && x.instId.endsWith('-USDT-SWAP') && !(+x.expTime > 0))
    .map(x => x.instId.replace('-USDT-SWAP', ''));
}
// Money flow for one coin (OKX "rubik" stats allow ~5 requests / 2s, so this runs sequentially). null = not known: an empty answer or one without
// any trade says nothing, it is not a 0 (that would count as "only sellers"). Not rounded: 0.303% more open interest is over the limit of 0.3, "0.30" is not.
export async function moneyFlow(coin) {
  const out = { coin };
  const step = async (k, fn) => { let v; try { v = await fn(); } catch (e) { /* not known */ } out[k] = Number.isFinite(v) ? v : null; await sleep(450); };
  await step('taker', async () => {
    const d = await okx(`/api/v5/rubik/stat/taker-volume?ccy=${coin}&instType=CONTRACTS&period=5m`);
    const s = d.slice(0, 6).reduce((a, r) => ({ sell: a.sell + +r[1], buy: a.buy + +r[2] }), { sell: 0, buy: 0 });
    return s.buy + s.sell > 0 ? s.buy / (s.sell || 1) : null;   // >1 = aggressive buyers (money in)
  });
  await step('oiChg', async () => {
    const d = await okx(`/api/v5/rubik/stat/contracts/open-interest-volume?ccy=${coin}&period=5m`);
    const now = +d[0][1], ago = +d[Math.min(12, d.length - 1)][1];
    return (now - ago) / ago * 100;              // % change in open interest over ~1h
  });
  await step('lsRatio', async () => +(await okx(`/api/v5/rubik/stat/contracts/long-short-account-ratio?ccy=${coin}&period=5m`))[0][1]);
  await step('funding', async () => +(await okx(`/api/v5/public/funding-rate?instId=${coin}-USDT-SWAP`))[0].fundingRate);
  try {
    const k = (await get(`https://data-api.binance.vision/api/v3/klines?symbol=${coin}USDT&interval=15m&limit=5`)).slice(0, -1);
    const vol = k.reduce((a, r) => a + +r[5], 0), buy = k.reduce((a, r) => a + +r[9], 0);
    out.binBuy = vol > 0 ? buy / vol : null;       // share of Binance spot volume bought at market
    out.binChg = (+k[k.length - 1][4] - +k[0][1]) / +k[0][1] * 100;
  } catch (e) { out.binBuy = null; }
  return out;
}
// Whale flow: Binance spot trades of $10k+ in the last 30 minutes, buy side vs sell side (aggressor).
// net = (whale buys − whale sells) / (whale buys + whale sells), from −1 (whales selling) to +1 (whales buying).
// Research 5 (18 Dec 2026): on past trades this did not separate winners from losers in a stable way, so the live
// bot only shows it; the test lab trades it (lib/lab.js) before it can become a rule.
export async function whaleFlow(coin, now = Date.now(), min = 30, th = 10000) {
  const end = now, start = end - min * 6e4;
  let from = start, buy = 0, sell = 0, n = 0, total = 0;
  for (let page = 0; page < 3; page++) {
    const d = await get(`https://data-api.binance.vision/api/v3/aggTrades?symbol=${coin}USDT&startTime=${from}&endTime=${end}&limit=1000`);
    for (const x of d) {
      const v = +x.p * +x.q; total += v;
      if (v >= th) { n++; if (x.m) sell += v; else buy += v; }
    }
    if (d.length < 1000) break;
    from = d[d.length - 1].T + 1;
  }
  const w = buy + sell;
  return { buy: Math.round(buy), sell: Math.round(sell), n, share: total ? +(w / total).toFixed(3) : 0, net: w ? +((buy - sell) / w).toFixed(4) : null };
}
export const whaleText = w => w ? (w.net == null ? 'balina işlemi yok' : `balina ${w.net > 0 ? '+' : ''}${+w.net.toFixed(2)} ($${Math.round(w.buy / 1e3)}k alış / $${Math.round(w.sell / 1e3)}k satış)`) : null;

export async function fearGreed() {
  const d = await get('https://api.alternative.me/fng/?limit=1');
  return { value: +d.data[0].value, label: d.data[0].value_classification };
}
const FEEDS = [
  ['CoinDesk', 'https://www.coindesk.com/arc/outboundfeeds/rss/'],
  ['Cointelegraph', 'https://cointelegraph.com/rss'],
  ['Decrypt', 'https://decrypt.co/feed'],
];
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", nbsp: ' ' };
const WS = new RegExp('[' + String.fromCharCode(9, 10, 13, 32, 160) + ']+', 'g');
function clean(s) {
  return s.split('<![CDATA[').join('').split(']]>').join('').replace(/<[^>]+>/g, ' ')
    .replace(/&(#?[A-Za-z0-9_]+);/g, (m, e) => ENT[e] ?? (e[0] === '#' ? String.fromCharCode(+e.slice(1).replace(/^x/, '0x')) : m))
    .replace(WS, ' ').trim();
}
export async function fetchNews() {
  const res = await Promise.allSettled(FEEDS.map(async ([src, url]) => {
    const xml = await get(url, 'text');
    return [...xml.matchAll(/<item[ >][^]*?<[/]item>/g)].map(m => {
      const it = m[0];
      const g = tag => { const r = it.match(new RegExp('<' + tag + '[^>]*>([^]*?)</' + tag + '>')); return r ? clean(r[1]) : ''; };
      return { src, title: g('title'), link: g('link'), t: Date.parse(g('pubDate')) || Date.now(), desc: g('description').slice(0, 280) };
    });
  }));
  const seen = new Set(), items = [];
  for (const r of res) if (r.status === 'fulfilled') for (const a of r.value) {
    const k = a.title.toLowerCase(); if (!a.title || seen.has(k)) continue; seen.add(k); items.push(a);
  }
  return { items: items.sort((a, b) => b.t - a.t), failed: res.filter(r => r.status === 'rejected').length };
}
