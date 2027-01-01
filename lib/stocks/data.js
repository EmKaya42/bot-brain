// Free, key-free stock data: Yahoo Finance (prices, company financials, US headlines) and Google News (TR + US news).
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; bot-brain/1.0)', Accept: '*/*' };
async function get(url, type = 'json') {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`${new URL(url).host} HTTP ${r.status}`);
  return type === 'json' ? r.json() : r.text();
}
const Y = 'https://query2.finance.yahoo.com';

// Daily candles (oldest first) + live quote from the chart metadata + dividends ({ t: ex-date, amount per share }) and splits ({ t, ratio }).
// Yahoo restates the whole price history (and past dividends) after a split; lib/stocks/shares.js follows that in the books.
export async function chart(sym, range = '2y') {
  const j = (await get(`${Y}/v8/finance/chart/${encodeURIComponent(sym)}?range=${range}&interval=1d&events=div%2Csplits`)).chart.result[0];
  const q = j.indicators.quote[0], m = j.meta, px = m.regularMarketPrice;
  const all = (j.timestamp || []).map((t, i) => ({ t: t * 1000, o: q.open[i], h: q.high[i], l: q.low[i], c: q.close[i], v: q.volume[i] || 0 })), e = all.at(-1), at = (m.regularMarketTime || 0) * 1000 - (e?.t || 0);
  // after the session Yahoo sometimes leaves out only the closing price of the day (29 Dec 2026, every share of Borsa İstanbul): the last price of that day is its close
  if (e && !(e.c > 0) && at >= 0 && at < 864e5 && px >= e.l * 0.999 && px <= e.h * 1.001) e.c = px;
  const k = all.filter(x => x.c > 0 && x.o > 0 && x.h > 0 && x.l > 0);        // Yahoo fills some holidays with zeros (Borsa İstanbul, 9-12 April 2024)
  const divs = Object.values(j.events?.dividends || {}).map(d => ({ t: d.date * 1000, amount: +d.amount })).filter(d => d.t > 0 && d.amount > 0).sort((a, b) => a.t - b.t);
  const splits = Object.values(j.events?.splits || {}).map(e => ({ t: e.date * 1000, ratio: e.numerator / e.denominator })).filter(e => e.t > 0 && e.ratio > 0 && Number.isFinite(e.ratio));
  return { k, divs, splits, price: m.regularMarketPrice ?? k.at(-1)?.c, prevClose: m.chartPreviousClose, time: (m.regularMarketTime || 0) * 1000, off: (m.gmtoffset || 0) * 1000, name: m.longName || m.shortName || sym, cur: m.currency, exch: m.exchangeName, chg: m.regularMarketChangePercent / 100 };
}
// Change of the last session, as a fraction: the live price against the close of the trading day before its own, by the dates at the exchange
// (chartPreviousClose is the close before the whole range).
export const dayAt = (c, t) => Math.floor((t + (c.off || 0)) / 864e5);      // the day at the exchange
export const dayChg = c => { const prev = c.k?.findLast(x => dayAt(c, x.t) < dayAt(c, c.time)); return prev && c.price ? c.price / prev.c - 1 : null; };

// Run fn over items with at most n at a time. From the moment `until` nothing new is asked: what was not asked counts as a failed request.
export async function pool(items, n, fn, until = Infinity) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const j = i++; try { if (Date.now() >= until) throw new Error('süre yetmedi'); out[j] = await fn(items[j]); } catch (e) { out[j] = { error: e.message }; } }
  }));
  return out;
}

// Company financials: latest annual and quarterly values + growth vs a year before.
const FIELDS = ['TotalRevenue', 'OperatingRevenue', 'NetIncome', 'CashAndCashEquivalents', 'CashCashEquivalentsAndShortTermInvestments', 'TotalDebt', 'StockholdersEquity', 'FreeCashFlow', 'OperatingCashFlow'];
export async function financials(sym) {
  const types = [...FIELDS.map(f => 'annual' + f), ...FIELDS.map(f => 'quarterly' + f), 'trailingMarketCap'].join(',');
  const now = Math.floor(Date.now() / 1000);
  const j = await get(`${Y}/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(sym)}?type=${types}&period1=${now - 6 * 365 * 86400}&period2=${now}`);
  const series = {};
  for (const r of j.timeseries?.result || []) {
    const t = r.meta.type[0], v = (r[t] || []).filter(Boolean).map(x => ({ d: x.asOfDate, v: x.reportedValue?.raw })).filter(x => x.v != null);
    if (v.length) series[t] = v;
  }
  const last = t => series[t]?.at(-1) ?? null;
  const yoy = (t, back) => { const s = series[t]; if (!s || s.length <= back) return null; const a = s.at(-1).v, b = s.at(-1 - back).v; return b ? (a - b) / Math.abs(b) : null; };
  // trailing 4 quarters
  const ttm = t => { const s = series['quarterly' + t]; return s && s.length >= 4 ? s.slice(-4).reduce((a, x) => a + x.v, 0) : last('annual' + t)?.v ?? null; };
  const ttmPrev = t => { const s = series['quarterly' + t]; return s && s.length >= 8 ? s.slice(-8, -4).reduce((a, x) => a + x.v, 0) : null; };
  const cash = (last('quarterlyCashCashEquivalentsAndShortTermInvestments') || last('quarterlyCashAndCashEquivalents') || last('annualCashCashEquivalentsAndShortTermInvestments') || last('annualCashAndCashEquivalents'))?.v ?? null;
  const debt = (last('quarterlyTotalDebt') || last('annualTotalDebt'))?.v ?? null;
  // growth: last quarter vs the same quarter a year before, else last year vs the year before
  const qYoY = t => { const s = series['quarterly' + t]; return s && s.length >= 5 && s.at(-5).v ? (s.at(-1).v - s.at(-5).v) / Math.abs(s.at(-5).v) : null; };
  const revF = series.quarterlyTotalRevenue || series.annualTotalRevenue ? 'TotalRevenue' : 'OperatingRevenue';
  const rev = ttm(revF), revP = ttmPrev(revF), ni = ttm('NetIncome'), niP = ttmPrev('NetIncome');
  return {
    asOf: (last('quarterly' + revF) || last('annual' + revF) || last('quarterlyNetIncome'))?.d ?? null,
    cash, debt, netCash: cash != null && debt != null ? cash - debt : null,
    equity: (last('quarterlyStockholdersEquity') || last('annualStockholdersEquity'))?.v ?? null,
    revenue: rev, revGrowth: rev != null && revP ? (rev - revP) / Math.abs(revP) : qYoY(revF) ?? yoy('annual' + revF, 1),
    netIncome: ni, niGrowth: ni != null && niP ? (ni - niP) / Math.abs(niP) : qYoY('NetIncome') ?? yoy('annualNetIncome', 1),
    margin: rev && ni != null ? ni / rev : null,
    fcf: ttm('FreeCashFlow'), mcap: last('trailingMarketCap')?.v ?? null,
  };
}

// RSS (Google News, Yahoo Finance): [{ title, link, t, src }]
function parseRss(xml) {
  const items = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const x = m[1], tag = n => (x.match(new RegExp(`<${n}[^>]*>([\\s\\S]*?)<\\/${n}>`)) || [])[1] || '';
    const clean = s => s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
    const title = clean(tag('title')), t = Date.parse(clean(tag('pubDate'))) || 0;
    if (title) items.push({ title, link: clean(tag('link')), t, src: clean(tag('source')) || null });
  }
  return items;
}
export async function googleNews(q, { hl, gl, ceid }) {
  const xml = await get(`https://news.google.com/rss/search?q=${encodeURIComponent(q + ' when:2d')}&hl=${hl}&gl=${gl}&ceid=${encodeURIComponent(ceid)}`, 'text');
  return parseRss(xml).map(a => {
    // Google appends " - Source" to titles
    const i = a.title.lastIndexOf(' - ');
    return i > 20 ? { ...a, title: a.title.slice(0, i), src: a.src || a.title.slice(i + 3) } : a;
  });
}
export async function yahooHeadlines(symbols) {
  const xml = await get(`https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(symbols.join(','))}&region=US&lang=en-US`, 'text');
  return parseRss(xml).map(a => ({ ...a, src: a.src || 'Yahoo Finance' }));
}
