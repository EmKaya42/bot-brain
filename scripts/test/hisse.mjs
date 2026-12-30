// Runs the real stock panel engine (lib/stocks/engine.js) for months on a made-up Yahoo. Its rules are written a second time here, and this second
// version keeps books of its own with the true share counts: after every check both must be the same (cash, shares, each purchase and sale with its
// reason, closed trades, the list, every number the panel shows for the index and for each stock).
//   · splits and bonus issues, recorded by Yahoo in four ways: at once, the live price first, the history first, never (rights issues on Borsa
//     İstanbul); the account's value must not move
//   · dividends reach the cash once, net of tax, only for shares held before the ex-date
//   · a stray price (alone or in the candle, too), one corrected close and charts that do not load change nothing
//   · the choice: the largest 6-month gains against the index, for US stocks only with money flowing in, no bad company news, in equal amounts, from
//     finished days only (the clock decides that, checks run a second before and exactly at the limits of the trading hours). Just before each selection
//     something goes wrong in turn: a holiday, one chart too many missing, a stock to be bought without a chart, or with a wrong live price for hours or
//     for days. The selection waits three days at most; then a stock without a price gives its place to the next on the list
//   · a held stock that leaves the exchange is closed after a week
//   · while Yahoo takes requests and never answers them (for one market or both), the check ends before the server cuts it off (300 seconds), the silent
//     market is left as it was and the other one is worked out as usual
//   · the panel's own self-check (lib/denetim.js) finds nothing to complain about
// Run: node scripts/test/hisse.mjs [days] [seed] · BAS=<yyyy-mm-dd, a Monday> starts on another day · LIB=<another lib folder> · V=1 prints more · KAYIT=<folder> writes what the panel gets to see
//      (first, middle and last check) for sayfa.mjs
import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { clock, fakeTime, HOUR, DAY, rng } from './piyasa.mjs';

const days = +(process.argv[2] || 220), seed = +(process.argv[3] || 1), V = process.env.V === '1';
const lib = resolve(process.env.LIB || join(import.meta.dirname, '../../lib')), FILE = join(process.env.TMPDIR || '/tmp', `botbrain-hisse-${process.pid}.json`);
process.env.LOCAL_STORE = '1'; process.env.LOCAL_STOCKS_FILE = FILE;
const { MARKETS, ROTATION } = await import(pathToFileURL(join(lib, 'stocks/config.js')).href), { companyQuery, NAMES, base } = await import(pathToFileURL(join(lib, 'stocks/news.js')).href);
const T0 = Date.parse((process.env.BAS || '2026-01-05') + 'T05:00Z'), realNow = Date.now.bind(Date), began = realNow(), R = rng(seed);
const gauss = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
const wd = t => new Date(t).getUTCDay(), mid = t => Math.floor(t / DAY) * DAY;
assert.equal(wd(T0), 1, 'BAS bir pazartesi olmalı: olaylar ilk günden sayılıyor');
// hours UTC of a day: time stamp of a daily candle, open, close. New York has daylight saving from the second Sunday of March to the first of November
const sunday = (y, month, nth) => { const first = Date.UTC(y, month, 1); return first + ((7 - wd(first)) % 7 + 7 * (nth - 1)) * DAY; }, summer = d => { const y = new Date(d).getUTCFullYear(); return d >= sunday(y, 2, 2) && d < sunday(y, 10, 1); };
const OPEN = (id, t) => (id === 'bist' ? [6.5, 7, 15] : summer(mid(t)) ? [13.5, 13.5, 20] : [14.5, 14.5, 21]);

// ---- the made-up Yahoo: true prices in today's money per ORIGINAL share, plus the splits and dividends of each stock
const X = {}, DEAR = 'OTKAR.IS';
for (const [id, M] of Object.entries(MARKETS)) for (const s of [...M.universe, M.index, ...(M.fx ? [M.fx] : [])]) {
  const vol = s === M.index || s === M.fx ? 0.008 : 0.018, n = 560 + Math.ceil(days) + 5, c = [], dear = s === DEAR, drift = dear ? 0.004 : gauss() * 0.0012, first = 20 + 300 * R(); let x = Math.log(first);
  for (let i = 0; i < n; i++) { const t = mid(T0) - (560 - i) * DAY; if (wd(t) % 6 === 0) continue; const o = x; x += drift + Math.max(-0.09, Math.min(0.09, gauss() * vol)); c.push({ d: t, o: Math.exp(o), c: Math.exp(x), v: 1e6 * (0.5 + R()), w: vol / 3 * R() }); }
  if (dear) { const f = 5000 / c.find(k => k.d === mid(T0)).o; for (const k of c) { k.o *= f; k.c *= f; } }
  X[s] = { id, c, day: new Map(c.map((k, i) => [k.d, i])), splits: [], divs: [], stray: null };
}
const at = (x, t) => { let i = x.day.get(mid(t)); if (i == null) { i = x.c.findLastIndex(k => k.d < t); return { i, f: 1 }; } const [, o, z] = OPEN(x.id, t), h = (t % DAY) / HOUR; return h < o ? { i: i - 1, f: 1 } : { i, f: Math.min(1, (h - o) / (z - o)) }; };
const read = new Map(), seenAt = s => read.get(s) ?? clock.now;       // when the engine last read a chart: a check can take minutes, and prices move on
const raw = (s, t = seenAt(s)) => { const x = X[s], { i, f } = at(x, Math.min(t, x.gone || t)), k = x.c[i]; return k.o + (k.c - k.o) * f; };      // price of one original share
const factor = (s, t, when = 'ex') => X[s].splits.filter(e => e[when] <= t).reduce((a, e) => a * e.ratio, 1);                 // shares today for one original share
const quote = (s, t = seenAt(s)) => raw(s, t) / factor(s, t, 'live');                 // the live price as Yahoo shows it
const closeDay = (id, d) => { for (const x of Object.values(X)) if (x.id === id && x.day.has(d)) { x.c.splice(x.day.get(d), 1); x.day = new Map(x.c.map((k, i) => [k.d, i])); } };
const printed = (x, now) => { const { i } = at(x, now), [, o, z] = OPEN(x.id, now); return x.day.has(mid(now)) && now >= mid(now) + o * HOUR && now < mid(now) + z * HOUR ? now - 15 * 6e4 : x.c[i].d + OPEN(x.id, x.c[i].d)[2] * HOUR; };
const fail = { charts: new Set(), once: new Set(), mute: [], long: null, keep: [] }, silent = id => fail.mute.includes(id) || fail.brief === id;      // keep: { until, list } gaps that last for hours or days, long: one of them, nine days · once: only the first request fails · brief: the market whose index gets an answer cut short · mute: markets (or 'news') whose requests are never answered
const pause = { from: T0 + 100 * DAY, to: T0 + 112 * DAY };      // no checks at all for twelve days (Wednesday to Sunday)
function chartOf(s, few = 300) {        // few: an answer cut short
  const x = X[s], now = clock.now, { i } = at(x, now), hist = factor(s, now, 'hist'), ts = [], q = { open: [], high: [], low: [], close: [], volume: [] };
  // a split already traded but not yet in the history: the candles since the ex-date are on the new scale, the older ones are not
  const scale = d => { const e = x.splits.filter(e => e.ex <= now && e.hist > now); return hist * e.reduce((a, y) => a * (d >= mid(y.ex) ? y.ratio : 1), 1); };
  const open = now >= mid(now) + OPEN(x.id, now)[1] * HOUR && x.day.has(mid(now));
  for (let j = Math.max(0, i - few); j <= i; j++) {
    const k = x.c[j], live = j === i && open && now < k.d + OPEN(x.id, now)[2] * HOUR, c = live ? raw(s) : k.c, m = scale(k.d), fix = x.fix?.[k.d] || 1;
    ts.push((k.d + OPEN(x.id, k.d)[0] * HOUR) / 1000); q.open.push(k.o / m); q.close.push(c / m * fix); q.high.push(Math.max(k.o, c) * (1 + k.w) / m); q.low.push(Math.min(k.o, c) * (1 - k.w) / m); q.volume.push(k.v * m);
  }
  let time = printed(x, now);
  const dividends = Object.fromEntries(x.divs.filter(d => d.t <= now).map(d => [d.t / 1000, { date: d.t / 1000, amount: d.amount / x.splits.filter(e => e.hist <= now && e.ex > d.t).reduce((a, e) => a * e.ratio, 1) }]));
  const splits = Object.fromEntries(x.splits.filter(e => e.ex <= now && e.hist < Infinity || e.hist <= now).map(e => [e.ex / 1000, { date: e.ex / 1000, numerator: e.ratio * 100, denominator: 100 }]));
  const stray = x.stray && now < x.stray.to && now >= x.stray.t, yesterday = stray && x.stray.by === 'dün', price = yesterday ? q.close.at(open ? -2 : -1) : stray ? quote(s) * x.stray.by : quote(s);
  if (yesterday && open) { time = x.c[i - 1].d + OPEN(x.id, x.c[i - 1].d)[2] * HOUR; for (const l of [ts, ...Object.values(q)]) l.pop(); }      // not traded yet today, or an old copy
  if (stray && x.stray.both) q.close[q.close.length - 1] = price;
  // every third evening only the closing price of the day is missing for a whole market until the next day begins (Yahoo, 29 Dec 2026), every second time the index has its own: nothing may change by that
  const n = Math.round((x.c[i].d - mid(T0)) / DAY); if (n % 3 === 1 && !(open && now < x.c[i].d + OPEN(x.id, now)[2] * HOUR) && !(n % 2 && s === MARKETS[x.id].index) && Math.abs(price / q.close.at(-1) - 1) < 1e-9) { q.close[q.close.length - 1] = null; seen.noClose = (seen.noClose || 0) + 1; }
  return { chart: { result: [{ meta: { regularMarketPrice: price, regularMarketTime: time / 1000, gmtoffset: x.id === 'bist' ? 10800 : summer(mid(now)) ? -14400 : -18000, chartPreviousClose: 1, longName: s + ' A.Ş.', currency: 'X' }, timestamp: ts, indicators: { quote: [q] }, events: { dividends, splits } }] } };
}
// ---- company figures (billions) by a stock's place in the list: growing, losing money, a bank that reports little, nothing on file, no answer;
// every month they change. told: what was sent last, and when
const FIGURES = [
  { quarterly: { TotalRevenue: [100, 100, 100, 100, 125, 125, 125, 125], NetIncome: [10, 10, 10, 10, 15, 15, 15, 15], CashAndCashEquivalents: [250, 300], TotalDebt: [120, 100], FreeCashFlow: [10, 10, 10, 10] },
    want: { revenue: 500, revGrowth: 0.25, netIncome: 60, niGrowth: 0.5, cash: 300, debt: 100, netCash: 200, margin: 0.12, fcf: 40, grade: 'güçlü', text: 'net nakit · kârda · ciro +25.0%' } },
  { quarterly: { TotalRevenue: [100, 100, 100, 100, 80, 80, 80, 80], NetIncome: [5, 5, 5, 5, -10, -10, -10, -10], CashAndCashEquivalents: [10], TotalDebt: [400], FreeCashFlow: [-20, -10, -10, -10] },
    want: { revenue: 320, revGrowth: -0.2, netIncome: -40, niGrowth: -3, cash: 10, debt: 400, netCash: -390, margin: -0.125, fcf: -50, grade: 'zayıf', text: 'net borç · zararda · ciro -20.0%' } },
  { annual: { OperatingRevenue: [900, 1000], NetIncome: [100, 90] }, want: { revenue: 1000, revGrowth: 1 / 9, netIncome: 90, niGrowth: -0.1, cash: null, debt: null, netCash: null, margin: 0.09, fcf: null, grade: 'orta', text: 'kârda · ciro +11.1%' } },
  { want: { revenue: null, revGrowth: null, netIncome: null, niGrowth: null, cash: null, debt: null, netCash: null, margin: null, fcf: null, grade: null, text: '' } }, null];
const figuresOf = s => { const M = Object.values(MARKETS).find(M => M.universe.includes(s)); return FIGURES[(M.universe.indexOf(s) + Math.floor((clock.now - T0) / (30 * DAY))) % 5]; }, told = new Map(), MONEY = new Set(['revenue', 'netIncome', 'cash', 'debt', 'netCash', 'fcf']);
function figures(s) {
  const f = figuresOf(s); if (!f) return null; told.set(s, [f, clock.now]);
  return { timeseries: { result: ['quarterly', 'annual'].flatMap(p => Object.entries(f[p] || {}).map(([k, v]) => ({ meta: { type: [p + k] }, [p + k]: v.map((x, i) => ({ asOfDate: `2025-${String(i + 1).padStart(2, '0')}-28`, reportedValue: { raw: x * 1e9 } })) }))) } };
}
// ---- news: a few market headlines, and for each company something harmless, or (bads: until when) something bad, just bad enough or almost (milds); served: what was sent last
const bads = new Map(), milds = new Set(), served = new Map(), asks = new Map(Object.values(MARKETS).flatMap(M => M.universe).map(s => [companyQuery(s), s]));
const feed = l => '<rss><channel>' + l.map(([title, h, src]) => `<item><title><![CDATA[${title} - ${src}]]></title><link>https://news.example/${encodeURIComponent(title)}?a=1&amp;b=2</link><pubDate>${new Date(clock.now - h * HOUR).toUTCString()}</pubDate><source url="https://news.example">${src}</source></item>`).join('') + '</channel></rss>';
const known = (s, t) => t - served.get(s + ' t') <= 3 * DAY, sour = (s, t) => known(s, t) && served.get(s);      // the panel forgets company news after three days (nobody may answer when it asks again)
function newsOf(q) {
  const s = asks.get(q), day = new Date(clock.now).toISOString().slice(0, 10);
  if (!s) return feed([[`Borsa İstanbul ${day} günü yükselişle başladı`, 2, 'Gazete'], [`Stocks tumble on ${day}, recession fears`, 3, 'Paper'], [`${q}: uzun uzun anlatılan sıradan bir haber`, 30, 'Gazete'], [`${q}: dört gün önceki haber`, 96, 'Gazete']]);
  const name = NAMES[base(s)]?.[0] || base(s), kind = clock.now < (bads.get(s) || 0) ? (milds.has(s) ? -1.5 : -2) : 0.96; served.set(s, kind === -2); served.set(s + ' t', clock.now); served.set(s + ' s', kind);
  return feed([['Bambaşka bir şirket iflas etti, bankruptcy and fraud', 1, 'Gazete'], ...(kind === -2 ? [[`${name} hakkında soruşturma`, 1, 'Gazete'], [`Dolar yükselince ${name} çöktü`, 2, 'Gazete']] : kind < 0 ? [[`${name} için para cezası`, 1, 'Gazete'], [`${name} faces a lawsuit`, 2, 'Paper']] : [[`${name} yeni bir ürün tanıttı, uzun haber`, 5, 'Gazete'], [`${name} kârı arttı`, 7, 'Gazete']]), [`${name} iflas etti diye eski haber`, 80, 'Gazete']]);
}
// ---- the rule, a second time. Decisions use finished days only; trades from five minutes after the open to five minutes before the close
const official = (id, t) => { const [, o, z] = OPEN(id, t), m = (t - mid(t)) / 6e4; return wd(t) % 6 !== 0 && m >= o * 60 + 5 && m < z * 60 - 5; };
const PERIOD = { bist: 91 * DAY, us: 30 * DAY }, TOP = { bist: 8, us: 5 }, openAt = (id, t) => official(id, t) && t - printed(X[MARKETS[id].index], t) < HOUR;       // a holiday: the hours are right, but the index prints nothing
const OUTLOOK = { breakout: 'yükseliş başladı: 55 günlük zirve kırıldı', uptrend: 'trend yukarı · # üstünde kapanış = yeni zirve, yükselişin devamı', pullback: 'yükseliş trendinde geri çekilme · # üstüne çıkış = yükselişe dönüş sinyali', downtrend: 'düşüş trendi · # üstüne çıkmadan dönüş sinyali yok', accumulation: 'fiyat yatay ama para giriyor · # kırılırsa yükseliş başlayabilir', range: 'yatay / kararsız · # kırılımı beklenmeli' };
let gains = {}, trend = null, flows = {}, order = [], chartNow;       // of the last market asked for: 6-month gain against the index, the index's own averages, money flow, all stocks by gain
function wanted(id, now, t) {      // t: when the check began, now: when it ended (the prices are from in between)
  const M = MARKETS[id], { i, f } = at(X[M.index], now), running = f < 1, n = X[M.index].c[i].d === mid(t) && t < mid(t) + OPEN(id, t)[2] * HOUR ? i - 1 : i;
  const candle = (s, j) => { const x = X[s], k = x.c[j], c = j === i && running ? raw(s) : k.c; return { c: c * (x.fix?.[k.d] || 1), h: Math.max(k.o, c) * (1 + k.w), l: Math.min(k.o, c) * (1 - k.w), v: k.v }; };
  const gain = s => candle(s, n).c / candle(s, n - 126).c, index = gain(M.index), mean = d => { let a = 0; for (let j = n - d + 1; j <= n; j++) a += candle(M.index, j).c; return a / d; };
  { const px = candle(M.index, n).c, s50 = mean(50), s200 = mean(200); trend = { s50, s200, r20: px / candle(M.index, n - 20).c - 1, on: px > s200 }; }
  const flow = s => {                // at the highs of the day on volume (cmf), or more volume on rising days (obv), over 20 days; net: money traded on rising less on falling days
    const f = { a: 0, v: 0, b: 0, net: 0, net60: 0 }; for (let j = n - 59; j <= n; j++) { const k = candle(s, j), up = Math.sign(k.c - candle(s, j - 1).c); f.net60 += up * k.c * k.v; if (j < n - 19) continue; f.a += (2 * k.c - k.h - k.l) / (k.h - k.l) * k.v; f.v += k.v; f.b += up * k.v; f.net += up * k.c * k.v; }
    f.in = id === 'bist' || f.a > 0 || f.b > 0; return f;
  };
  chartNow = s => {                  // what a chart says: averages, highs, strength, the price that would turn it up, points
    const k = Array.from({ length: 260 }, (_, j) => candle(s, n - 259 + j)), c = k.map(x => x.c), px = c[259], avg = (l, d, back = 0) => l.slice(260 - back - d, 260 - back).reduce((a, x) => a + x, 0) / d, top = d => Math.max(...k.slice(259 - d, 259).map(x => x.h)), r = d => px / c[259 - d] - 1;
    const s50 = avg(c, 50), s200 = avg(c, 200), f = flows[s] || flow(s), cmf = f.a / f.v, obv = f.b / f.v, v = k.map(x => x.v), vol = avg(v, 20) / avg(v, 60), rs = gains[s]; let a = 0, g = 0, l = 0;
    for (let j = 201; j < 260; j++) { const tr = Math.max(k[j].h, c[j - 1]) - Math.min(k[j].l, c[j - 1]); a = j <= 220 ? a + tr / 20 : a + (tr - a) / 20; }
    for (let j = 161; j < 260; j++) { const d = c[j] - c[j - 1], old = j <= 174 ? 0 : 1 / 14; g += Math.max(d, 0) / 14 - g * old; l += Math.max(-d, 0) / 14 - l * old; }
    const up = px > s50 && s50 > s200 && s50 >= avg(c, 50, 10), setup = up ? (px > top(55) ? 'breakout' : px - s50 < 1.2 * a ? 'pullback' : 'uptrend') : px < s200 && s50 < s200 ? 'downtrend' : cmf > 0.05 && obv > 0 && Math.abs(px / s50 - 1) < 0.06 ? 'accumulation' : 'range';
    const trigger = { breakout: null, pullback: top(20), downtrend: Math.max(s50, top(20)) }[setup], tech = (px > s200) * 10 + (s50 > s200) * 8 + (s200 >= avg(c, 200, 20)) * 5 + (px > s50) * 7, mom = (r(126) > 0) * 8 + (r(63) > 0) * 6 + (rs > 0.05 ? 11 : rs > 0 ? 6 : 0), mf = (cmf > 0.1 ? 10 : cmf > 0 ? 6 : 0) + (obv > 0.1 ? 8 : obv > 0 ? 4 : 0) + (vol > 1.15 && r(20) > 0 ? 7 : vol > 1 ? 3 : 0);
    return { px, s50, s200, setup, trigger: trigger === undefined ? top(55) : trigger, tech, mom, mf, score: tech + mom + mf, r20: r(20), r63: r(63), r250: r(250), fromHigh: px / Math.max(...k.slice(10).map(x => x.h)) - 1, rsi: 100 - 100 / (1 + g / l), vol, chg: raw(s) / (X[s].c[i - 1].c * (X[s].fix?.[X[s].c[i - 1].d] || 1)) - 1 };
  };
  const odd = s => X[s].stray?.both && now >= X[s].stray.t && now < X[s].stray.to;       // an impossible price in the chart: not to be bought now
  order = M.universe.filter(s => !fail.charts.has(s) && !(now >= X[s].gone)).map(s => { flows[s] = flow(s); return { s, rs: gains[s] = gain(s) - index }; }).sort((a, b) => b.rs - a.rs).map(r => r.s);
  return order.filter(s => !odd(s) && flows[s].in && !sour(s, t));
}
let calls = 0;
// a stock whose price cannot be used right now, for a reason this test made
const upsetNow = (s, now = clock.now) => { const x = X[s]; return fail.charts.has(s) || now >= x.gone || (x.stray && now >= x.stray.t && now < x.stray.to) || x.splits.some(e => now >= Math.min(e.live, e.hist) && now < Math.max(e.live, e.hist) && e.hist < Infinity); };
globalThis.fetch = async (url, init) => {
  const u = new URL(url); calls++;
  if (u.host.endsWith('yahoo.com') ? fail.mute.includes(X[decodeURIComponent(u.pathname.split('/').pop())]?.id) : fail.mute.includes('news')) { seen.mute = (seen.mute || 0) + 1; return new Promise((_, no) => { init.signal.hang(); init.signal.addEventListener('abort', () => no(init.signal.reason)); }); }
  const res = (b, status = 200, text = false) => ({ ok: status < 400, status, json: async () => b, text: async () => (text ? b : JSON.stringify(b)) });
  if (u.pathname.includes('/finance/chart/')) { const s = decodeURIComponent(u.pathname.split('/').pop()); if (fail.once.delete(s)) { seen.again = (seen.again || 0) + 1; return res({}, 500); } if (fail.brief && s === MARKETS[fail.brief].index || fail.charts.has(s) && s.charCodeAt(1) % 2) { seen.brief = (seen.brief || 0) + 1; return res(chartOf(s, 150)); }
    return fail.charts.has(s) || clock.now >= X[s].gone ? res({}, 500) : (read.set(s, clock.now), res(chartOf(s))); }
  if (u.pathname.includes('fundamentals-timeseries')) { const f = figures(decodeURIComponent(u.pathname.split('/').pop())); return f ? res(f) : res({}, 500); }
  if (u.host === 'news.google.com') return res(newsOf(u.searchParams.get('q').replace(/ when:2d$/, '')), 200, true);
  if (u.host === 'feeds.finance.yahoo.com') return res(feed([['Apple and Microsoft rally again', 4, 'Yahoo']]), 200, true);
  throw new Error('unknown address ' + url);
};
fakeTime(T0);
{ const e = console.error; console.error = m => { if (V) e(String(m).slice(0, 200)); }; }
const { runStocks, marketOpen } = await import(pathToFileURL(join(lib, 'stocks/engine.js')).href);
{ // when something can be bought or sold: Monday to Friday, from five minutes after the open to five minutes before the close, while the index prints
  const open = (id, t, age = 9e5) => marketOpen(MARKETS[id], t, { time: t - age }), at = s => Date.parse(s + 'Z');
  for (const [id, from, to] of [['bist', '2026-01-05T07:05', '2026-01-05T14:55'], ['bist', '2026-07-06T07:05', '2026-07-06T14:55'], ['us', '2026-01-05T14:35', '2026-01-05T20:55'], ['us', '2026-07-06T13:35', '2026-07-06T19:55']]) {
    assert.deepEqual([open(id, at(from) - 1), open(id, at(from)), open(id, at(to) - 1), open(id, at(to))], [false, true, true, false], id + from);
    assert.deepEqual(Array.from({ length: 7 }, (_, d) => open(id, at(from) + 36e5 + d * DAY)), [true, true, true, true, true, false, false], id + ' haftanın günleri'); assert.deepEqual([open(id, at(to) - 1, HOUR - 1), open(id, at(to) - 1, HOUR)], [true, false], id + ' tatil');
  }
}
{ // the rule that tells a split from a corrected close, on its own
  const { restated, mend } = await import(pathToFileURL(join(lib, 'stocks/shares.js')).href), days = [1, 2, 3], k = (...c) => c.map((v, i) => ({ t: days[i], o: v, h: v, l: v, c: v, v: 1 }));
  const ref = [[3, 100], [2, 90], [1, 80]];
  for (const [closes, want] of [[[80, 90, 100], 1], [[40, 45, 50], 2], [[800, 900, 1000], 0.1], [[80, 93, 100], 1], [[80, 93, 103], 1], [[40, 45, 51], 2], [[41, 45, 52], null], [[72.73, 81.82, 90.91], 1.1], [[80.1, 90.1, 100.1], 1], [[80.4, 90.45, 100.5], 0.99502]]) {
    const got = restated(ref, k(...closes)); assert.ok(want === null ? got === null : Math.abs(got / want - 1) < 5e-4, `restated ${closes}: ${got}, olması gereken ${want}`);
  }
  assert.equal(restated(undefined, k(80, 90, 100)), 1); assert.equal(restated([[7, 5]], k(80, 90, 100)), 1); assert.equal(restated([[3, 100]], k(40, 45, 50)), 1);   // one day alone proves nothing
  assert.equal(restated([[3, 100], [2, 90], [9, 80]], k(40, 45, 50)), 2);                                                                                          // one of the three days is missing in the new chart
  const day = 864e5, h = (...c) => c.map((v, i) => ({ t: i * day, o: v, h: v, l: v, c: v, v: 1 })), closes = (...a) => mend(...a).map(x => +x.c.toFixed(4));
  assert.deepEqual(closes(h(100, 102, 51, 52), [{ t: 2 * day, ratio: 2 }], 0.25), [50, 51, 51, 52]);         // listed, history not restated yet
  assert.deepEqual(closes(h(50, 51, 51, 52), [{ t: 2 * day, ratio: 2 }], 0.25), [50, 51, 51, 52]);           // listed and restated
  assert.deepEqual(closes(h(25, 25.5, 51, 52), [{ t: 2 * day, ratio: 2 }], 0.25), [50, 51, 51, 52]);         // restated twice
  assert.deepEqual(closes(h(100, 102, 51, 52), [], 0.25), [50, 51, 51, 52]);                                 // never listed, Borsa İstanbul: impossible as a price
  assert.deepEqual(closes(h(100, 102, 51, 52), [], undefined), [100, 102, 51, 52]);                          // never listed, US: may be a real fall, stays
  for (const hours of [-24, -5, 5, 24]) assert.deepEqual(closes(h(100, 102, 51, 52), [{ t: 2 * day + hours * 36e5, ratio: 2 }], undefined), [50, 51, 51, 52], 'bölünme ' + hours + ' saat kaymış');
  for (const d of [0, 4]) assert.deepEqual(closes(h(100, 102, 51, 52), [{ t: d * day, ratio: 2 }], undefined), [100, 102, 51, 52], 'bölünme iki gün uzakta');
  assert.deepEqual(closes(h(100, 102, 82, 83), [{ t: 2 * day, ratio: 1.25 }], undefined), [100, 102, 82, 83]);  // too small to be told from a move of the price
  assert.deepEqual(mend(h(100, 102, 51, 52), [], 0.25).slice(1, 3), [{ t: day, o: 51, h: 51, l: 51, c: 51, v: 2 }, { t: 2 * day, o: 51, h: 51, l: 51, c: 51, v: 1 }]);
  // a held stock from one check to the next: bought on day 40 at 90, 10 shares, last seen with closes of 80 / 90 / 100 on the days 30, 45 and 50
  const { follow, refsOf } = await import(pathToFileURL(join(lib, 'stocks/shares.js')).href), T = d => d * day;
  const held = o => ({ qty: 10, entry: 90, mark: 100, t: T(40), ref: [[T(50), 100], [T(45), 90], [T(30), 80]], ...o });
  const chart = (a, b, c, d = c) => [[30, a], [45, b], [50, c], [51, d]].map(([t, x]) => ({ t: T(t), o: x, h: x, l: x, c: x, v: 1 }));
  const step = (p, k, divs, now, tax = 0.2) => { const r = follow(p, { divs }, k, now, tax); return { split: r.split, cash: +r.cash.toFixed(6), n: r.divs.length, qty: p.qty, entry: p.entry, mark: p.mark }; };
  const same = { split: 1, cash: 0, n: 0, qty: 10, entry: 90, mark: 100 }, D = (d, amount = 1.5) => ({ t: T(d), amount });
  let p = held(); assert.deepEqual(step(p, chart(80, 90, 100), [], T(52)), same); assert.deepEqual(p.ref, refsOf(chart(80, 90, 100))); assert.deepEqual(p.ref, [[T(51), 100]]); // four candles: only the newest of the three reference days exists
  const long = Array.from({ length: 30 }, (_, i) => ({ t: T(i), c: 100 + i })); assert.deepEqual(refsOf(long), [[T(29), 129], [T(24), 124], [T(9), 109]]);                  // the newest close, five and twenty days before it
  // 2:1, every price halved: twice the shares, the same money; a dividend of the same day is counted on the new shares
  p = held(); assert.deepEqual(step(p, chart(40, 45, 50), [], T(52)), { ...same, split: 2, qty: 20, entry: 45, mark: 50 });
  p = held(); assert.deepEqual(step(p, chart(40, 45, 50), [D(51)], T(52)), { split: 2, cash: 24, n: 1, qty: 20, entry: 45, mark: 50 }); assert.equal(p.div, 24);
  p = held({ mark: undefined }); assert.equal(step(p, chart(160, 180, 200), [], T(52)).mark, 180);                                                                          // 1:2, no price yet: from the purchase price
  // dividends: only after the purchase, only up to now, once each, also when Yahoo moves the day by some hours; two of them two weeks apart are two
  p = held(); assert.deepEqual(step(p, chart(80, 90, 100), [D(39), D(40), D(52)], T(52) - 1), same); assert.equal(p.div, undefined);
  assert.deepEqual(step(p, chart(80, 90, 100), [D(39), D(40), D(52)], T(52)), { ...same, cash: 12, n: 1 });
  assert.deepEqual(step(p, chart(80, 90, 100), [{ t: T(52) - 5 * 36e5, amount: 1.5 }], T(53)), same); assert.deepEqual(step(p, chart(80, 90, 100), [{ t: T(52) + 5 * 36e5, amount: 1.5 }], T(53)), same); assert.equal(p.div, 12);
  assert.deepEqual(step(p, chart(80, 90, 100), [D(52), D(66, 0.25)], T(67), 0.15), { ...same, cash: 2.125, n: 1 }); assert.equal(p.div, 14.125); assert.deepEqual(p.paid, [T(52), T(66)]);
  // three closes that all changed, each by another factor: nothing is touched and no dividend is counted until ten days after the newest of them, then it goes on from the new chart
  const odd = chart(41, 47, 56), before = held(); p = held(); assert.deepEqual(step(p, odd, [D(51)], T(60) - 1), same); assert.deepEqual(p, before);
  assert.deepEqual(step(p, odd, [D(51)], T(60)), { ...same, cash: 12, n: 1 }); assert.deepEqual(p.ref, refsOf(odd));
}
{ // the measurements on their own, on a few candles that can be worked out by hand: [high, low, close, volume]
  const { sma, cmf, netFlow, obvTrend, analyze, regime } = await import(pathToFileURL(join(lib, 'stocks/analysis.js')).href), day = 864e5, K = (...a) => a.map(([h, l, c, v], i) => ({ t: i * day, o: c, h, l, c, v }));
  const four = K([10, 5, 10, 100], [12, 8, 11, 3], [11, 11, 11, 5], [20, 10, 10, 1]), near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a}, olması gereken ${b}`);
  // money flow: the second candle closes three quarters up its range (+0.5 × 3), the third has no range and says nothing, the fourth closes at its low (−1 × 1)
  near(cmf(four, 2, 3), 0.5, 'cmf iki gün'); near(cmf(four, 3), 0.125, 'cmf üç gün'); near(cmf(four, 20), 100.5 / 104, 'cmf, günden az mum'); assert.equal(cmf(K([10, 5, 10, 0], [12, 8, 11, undefined])), 0);
  // volume on rising less on falling days: +3, 0 and −1 of 9; in money +3 × 11 − 1 × 10
  near(obvTrend(four, 3), 2 / 9, 'obv'); near(obvTrend(four, 20), 2 / 9, 'obv, günden az mum'); near(netFlow(four, 3), 23, 'net akış'); near(netFlow(four, 20), 23, 'net akış, günden az mum');
  assert.deepEqual([obvTrend(K([10, 5, 10, 0], [12, 8, 11, undefined])), netFlow(K([10, 5, 10, 0], [12, 8, 11, undefined]))], [0, 0]);
  assert.deepEqual([sma([1, 2, 3, 4], 2), sma([1, 2, 3, 4], 2, 3), sma([1, 2, 3], 3), sma([1, 2], 3)], [3.5, 2.5, 2, null]);
  // the gain against the index is measured up to the stock's own last day: the index already has the next one. Both have gone up by the same factor here
  const line = (n, a, b, v = 10) => Array.from({ length: n }, (_, i) => ({ t: i * day, o: a + b * i, h: a + b * i, l: a + b * i, c: a + b * i, v })), up = line(260, 100, 1);
  near(analyze(up, line(261, 1000, 10)).rs, 0, 'endekse göre, endeks bir gün önde'); near(analyze(up, line(260, 1000, 0)).rs, 359 / 233 - 1, 'endekse göre, sabit endeks');
  assert.deepEqual([analyze(up, line(100, 1000, 10)).rs, analyze(up).rs, analyze(up).mom, analyze(up.slice(0, 209)), analyze(up, null, 209), analyze(up.slice(0, 210)).px], [null, null, 19, null, null, 309]);
  const still = analyze(line(260, 100, 0, 0)); assert.deepEqual([still.flow.volRatio, still.flow.cmf, still.flow.obv, still.flow.net20, still.setup, still.mom, still.mf, still.tech, still.fromHigh], [1, 0, 0, 0, 'range', 5, 0, 5, 0]);
  assert.deepEqual([regime(up).on, regime(line(260, 400, -1)).on, regime(line(219, 400, -1)).on, regime(line(220, 400, -1)).on], [true, false, true, false]);
}

const faults = {}, seen = {}; let checks = 0;
const bad = (what, x = '') => { const l = (faults[what] ||= []); l.n = (l.n || 0) + 1; if (l.length < 40) l.push(`${new Date(clock.now).toISOString().slice(0, 16)} ${x}`); };
// the second set of books: original shares held, and the cash that follows from the engine's own trades and the true dividends
const book = Object.fromEntries(Object.entries(MARKETS).map(([id, M]) => [id, { cash: M.start, held: new Map(), closed: 0, done: new Set() }]));
const TAX = { bist: 0.15, us: 0.2 }, dividends = { n: 0, sum: 0 };
function inspect(S) {
  checks++;
  for (const [id, M] of Object.entries(MARKETS)) {
    const st = S.markets[id], b = book[id], now = clock.now;
    if (!!st.lastError !== silent(id)) bad('hata', `${id} ${st.lastError}`);
    const says = st.audit?.now || []; if (!st.lastError) b.upset = M.universe.filter(s => upsetNow(s)).map(base);      // a check that failed as a whole reads nothing: what was missing at the one before is still missing
    for (const x of says) if (!(expected && expected.test(x)) && !(st.lastError && b.upset?.includes(x.split(':')[0]))) bad('panelin kendi denetimi', `${id}: ${x}`);
    // a held stock without a price for more than two days and five checks has to be reported, with the right number of days. Surely without one: no chart;
    // perhaps: anything else this test did to it (some splits can be read at once)
    const noChart = s => fail.charts.has(s) || now >= X[s].gone, run = st.lastRun;
    if (!st.lastError) for (const h of b.held.values()) {
      if (noChart(h.s)) h.sure = (h.sure || 0) + 1; else { h.sure = 0; h.last = run; } if (upsetNow(h.s, now)) h.miss = (h.miss || 0) + 1; else { h.miss = 0; h.seen = run; }
      if (!st.positions.some(p => p.s === h.s)) continue; const ago = [h.last || h.t, h.seen || h.t].map(t => run - t), must = h.sure > 5 && ago[0] > 2 * DAY, may = h.miss > 5 && ago[1] > 2 * DAY, said = says.find(x => x.startsWith(base(h.s) + ': ') && x.endsWith('gündür fiyatı alınamıyor'));
      if (must) seen.warned = (seen.warned || 0) + 1;
      if (said ? !may || !ago.some(a => said === `${base(h.s)}: ${Math.round(a / DAY)} gündür fiyatı alınamıyor`) : must) bad('fiyatı olmayan hisse haber verilmedi ya da yanlış haber verildi', `${h.s} ${said} ${JSON.stringify([h.sure, h.miss, ...ago.map(a => +(a / DAY).toFixed(2))])}`);
    }
    if (st.lastRebal && st.nextRebal !== st.lastRebal + PERIOD[id]) bad('sonraki seçimin günü yanlış', `${id} ${st.nextRebal}`);
    const fresh = st.closed.slice(0, st.closed.length - b.closed).reverse(); b.closed = st.closed.length;
    gains = {};
    if (!st.lastError) {
      const all = wanted(id, now, st.lastRun), want = all.slice(0, TOP[id]), g = st.regime;
      if (g.on !== trend.on || !['s50', 's200'].every(k => Math.abs(g[k] / trend[k] - 1) < 1e-5) || !(Math.abs(g.r20 - trend.r20) < 1e-4) || !(Math.abs(g.chg - chartNow(M.index).chg) < 1e-6) || Math.abs(g.px / quote(M.index) - 1) > 1e-9) bad('endeksin yönü yanlış', `${id} ${JSON.stringify(g)} / ${JSON.stringify(trend)}`);
      seen.plans = (seen.plans || 0) + 1; if (want.some((s, i) => base(s) !== st.plan[i]) || st.plan.length !== want.length) bad('seçilen hisseler kurala uymuyor', `${id} ${st.plan} / olması gereken ${want.map(base)}`);
      // A selection is made in the first open hours once the period is over, and at once. Only while the price of a held or a chosen stock (chosen now
      // or at the check before) cannot be used, or more than a twentieth of the list is missing, does it wait: three days at the most
      const usable = s => !upsetNow(s, now), t = st.lastRun, before = [...b.held.values()].map(h => h.s), due = b.last == null || t - b.last >= PERIOD[id], isOpen = openAt(id, t), missing = M.universe.filter(s => fail.charts.has(s) || t >= X[s].gone);
      const holes = new Set([...missing, ...[...before, ...want].filter(s => !usable(s))]), touched = [...holes].some(s => before.includes(s) || want.includes(s) || b.want?.includes(s)), complete = !holes.size || (holes.size <= M.universe.length / 20 && !touched); b.want = want;
      { const n = +(says.map(x => /^(\d+) hissenin fiyatı alınamadı$/.exec(x)).find(Boolean)?.[1] || 0), least = [...holes].filter(noChart).length; if (n ? n > holes.size || n < least : least > 2) bad('çok hissenin fiyatı yok, haber verilmedi ya da yanlış haber verildi', `${id} ${n} / ${least}–${holes.size}`); }
      // the company news of the held stocks and of the first on the list (four more than are bought) is read again after six hours, twelve at a time
      { const l = [...new Set([...before, ...order.filter(s => flows[s].in).slice(0, TOP[id] + 4)])], late = l.filter(s => !(t - served.get(s + ' t') <= 6 * HOUR)); if (late.length && !silent('news') && l.filter(s => served.get(s + ' t') >= t).length < 12) bad('şirket haberi tazelenmedi', `${id} ${late.map(base)}`); }
      if (st.open !== isOpen) bad('borsanın açık olup olmadığı yanlış', `${id} ${st.open}`);
      if (due && official(id, t) && !isOpen) seen.holiday = (seen.holiday || 0) + 1;
      if (isOpen && due && !complete) { b.wait ??= t; for (const k of [want.some(s => holes.has(s) && !before.includes(s)) && 'odd', touched && missing.length === holes.size && !missing.some(s => before.includes(s)) && holes.size <= M.universe.length / 20 && 'absent', holes.size === Math.floor(M.universe.length / 20) + 1 && !touched && 'three', holes.size <= M.universe.length / 20 && ![...holes].some(s => want.includes(s)) && 'leaving']) if (k) seen[k] = (seen[k] || 0) + 1; }
      const select = isOpen && due && (complete || t - b.wait >= 3 * DAY);
      if ((st.lastRebal === t) !== select) bad(select ? 'seçim yapılmadı' : 'seçim zamanından önce yapıldı', `${id} eksik ${[...holes].map(base)}`);
      if (select) {
        seen.chosen = (seen.chosen || 0) + 1; if (!complete) seen.late = (seen.late || 0) + 1; else if (holes.size) seen.few = (seen.few || 0) + 1; b.last = t; b.wait = null; b.n = (b.n || 0) + 1;
        // a stock without a usable price can be neither sold nor bought: if held, it keeps its place, if not, the next one on the list takes it
        if (want.some(s => !usable(s) && !before.includes(s))) seen.next = (seen.next || 0) + 1;
        const stuck = before.filter(s => !usable(s) && st.positions.some(p => p.s === s)), keep = all.filter(usable).slice(0, TOP[id] - stuck.length); b.keep = [...stuck, ...keep]; b.all = all;
        const extra = st.positions.filter(p => !b.keep.includes(p.s)); if (extra.length) bad('eldekiler seçimle aynı değil', `${id} fazla ${extra.map(p => p.b)}`);
        for (const s of M.universe) if (sour(s, t) && wantedAnyway(id, now, t, s)) seen.veto = (seen.veto || 0) + 1;
        for (const s of want) if (known(s, t) && served.get(s + ' s') === -1.5) seen.mild = (seen.mild || 0) + 1;
      } else b.keep = null;
    }
    for (const w of st.watch) {
      const s = M.universe.find(s => base(s) === w.s), [f, when] = told.get(s) || [];
      if (gains[s] != null && !(Math.abs(w.rs - gains[s]) < 1e-4)) bad('endekse göre kazanç yanlış', `${w.s} ${w.rs} / ${gains[s]}`);
      if (!st.lastError && w.news != null && now - served.get(s + ' t') > 3 * DAY + HOUR) bad('şirket haberinin puanı eski', w.s);
      if (!w.fin) { if (checks > 12 && !silent(id) && figuresOf(s) && (now - T0) % (30 * DAY) > 9 * DAY) bad('bilanço gelmedi', w.s); continue; }
      if (figuresOf(s) && figuresOf(s) !== f && (now - T0) % (30 * DAY) > 9 * DAY && !(now > pause.from && now < pause.to + 9 * DAY) && !(fail.long?.list.includes(s) && now < fail.long.until + 4 * DAY)) bad('bilanço yenilenmedi', `${w.s} ${((now - when) / DAY).toFixed(1)} gün`);
      seen.figures = (seen.figures || 0) + 1;
      for (const [k, v] of Object.entries(f ? f.want : { [`cevap yokken bilanço`]: 1 })) { const x = v != null && MONEY.has(k) ? v * 1e9 : v; if (x === null || typeof x === 'string' ? w.fin[k] !== x : !(Math.abs(w.fin[k] - x) < 1e-9 * Math.abs(x))) bad('bilanço yanlış', `${w.s} ${k} ${w.fin[k]} / ${x}`); }
      if (served.has(s) && w.news != null && !(Math.abs(w.news - served.get(s + ' s')) < 0.011)) bad('şirket haberi yanlış', `${w.s} ${w.news} / ${served.get(s + ' s')}`);
    }
    if (st.news.some((a, i) => st.lastRun - a.t > 3 * DAY || (i && a.t > st.news[i - 1].t) || /Bambaşka|dört gün|eski haber/.test(a.title)) || new Set(st.news.map(a => a.title)).size !== st.news.length || st.news.length > 40 || (st.lastRun && !st.news.length)) bad('haber listesi', id);
    if (Object.entries(st.cnews).some(([s, c]) => c.items.some(a => /Bambaşka|eski haber/.test(a.title)))) bad('başka şirketin haberi', id);
    // dividends whose ex-date has passed since the last check, for shares held before it
    for (const [k, h] of b.held) for (const d of X[h.s].divs) if (d.t > h.t && d.t <= now && !b.done.has(k + d.t) && !silent(id) && !fail.charts.has(h.s)) {
      b.done.add(k + d.t); const got = h.q * factor(h.s, d.t) * d.amount * (1 - TAX[id]); b.cash += got; h.div += got; dividends.n++; dividends.sum += got;
    }
    for (const c of fresh) { const k = c.s + c.t0, h = b.held.get(k); if (!h) { bad('bilinmeyen satış', k); continue; } b.cash += h.q * raw(c.s) * (1 - M.fee); b.held.delete(k); seen.sold = (seen.sold || 0) + 1;
      if (/borsadan çıkmış/.test(c.why)) { seen.gone = (seen.gone || 0) + 1; if (!(now - X[c.s].gone > 7 * DAY)) bad('hisse borsadayken kapatıldı', c.s); }
      if (Math.abs(c.exit / quote(c.s) - 1) > (X[c.s].gone ? 0.03 : 2e-5)) bad('satış fiyatı yanlış', `${c.s} ${c.exit} / ${quote(c.s)}`);
      if (X[c.s].gone) b.cash += c.qty * c.exit * (1 - M.fee) - h.q * raw(c.s) * (1 - M.fee);       // its last known price, not the last trade
      const pnl = c.qty * c.exit * (1 - M.fee) + h.div - h.cost; if (!(Math.abs(c.pnl - pnl) < 0.011 + h.cost * 5e-5) || !(Math.abs(c.ret - pnl / h.cost) < 2e-4) || c.t1 !== st.lastRun) bad('kapanan işlemin sonucu yanlış', `${c.b} ${c.pnl} ${c.ret} / ${pnl.toFixed(3)} ${(pnl / h.cost).toFixed(4)}`); }
    if (b.keep) { const eq = b.cash + [...b.held.values()].reduce((a, h) => a + h.q * raw(h.s), 0); let cash = b.cash;        // equal parts of the account, in the order of the list, as long as the money lasts
      for (const s of b.keep) { if ([...b.held.values()].some(h => h.s === s)) continue; const px = quote(s), step = M.wholeShares ? 1 : 1e-4, q = Math.min(eq / TOP[id] / px, cash / px / (1 + M.fee)), p = st.positions.find(p => p.s === s), n = Math.floor(q / step) * step; if (!p && eq / TOP[id] < px) seen.dear = (seen.dear || 0) + 1;
        if (Math.abs((p?.qty || 0) - n) > step * (Math.abs(q / step - Math.round(q / step)) < 2e-3 * q / step ? 1.01 : 0.01)) bad('alınan miktar yanlış', `${id} ${base(s)} ${p?.qty} / ${n}`); cash -= (p?.qty || 0) * px * (1 + M.fee);
        if (p && (p.name !== s + ' A.Ş.' || !p.why.includes(`(sıra ${b.all.indexOf(s) + 1}/${TOP[id]})`) || !p.why.includes(`göre ${gains[s] >= 0 ? '+' : ''}${(gains[s] * 100).toFixed(1)}%`))) bad('alış nedeni yanlış', `${p.b} ${p.name} ${p.why}`); } }
    for (const p of st.positions) {
      const k = p.s + p.t; if (b.held.has(k)) continue;
      const q = p.qty / factor(p.s, now, 'live'); b.held.set(k, { s: p.s, q, t: p.t, cost: p.qty * quote(p.s) * (1 + M.fee), div: 0 }); b.cash -= q * raw(p.s) * (1 + M.fee); seen.bought = (seen.bought || 0) + 1;
      if (Math.abs(p.entry / quote(p.s) - 1) > 2e-5) bad('alış fiyatı yanlış', `${p.s} ${p.entry} / ${quote(p.s)}`); if (!(p.qty > 0) || (M.wholeShares && !Number.isInteger(p.qty))) bad('yarım ya da sıfır hisse alındı', `${p.b} ${p.qty}`);
    }
    for (const k of b.held.keys()) if (!st.positions.some(p => p.s + p.t === k)) bad('hisse kayboldu', k);
    const real = b.cash + [...b.held.values()].reduce((a, h) => a + h.q * raw(h.s), 0), tol = M.start * 1e-3;
    // while Yahoo is half-way through recording a split, or shows a stray price, the last good price counts: allow the move since then
    for (const h of b.held.values()) if (now - X[h.s].gone > 13 * DAY) bad('borsadan çıkan hisse hâlâ defterde', h.s);
    const soft = [...b.held.values()].some(h => silent(id) || fail.charts.has(h.s) || X[h.s].gone || X[h.s].stray && now < X[h.s].stray.to + DAY && now >= X[h.s].stray.t || X[h.s].splits.some(e => now >= Math.min(e.live, e.hist) && now < Math.max(e.live, e.hist) + DAY));
    if (Math.abs(st.equity - real) > (soft ? real * 0.03 : tol)) bad('sermaye gerçek hisse sayısıyla tutmuyor', `${id} ${st.equity} / ${real.toFixed(2)}`);
    if (Math.abs(st.cash - b.cash) > M.start * 2e-5 + 0.02 * (seen.sold || 0) * 0.1 + 0.02) bad('nakit tutmuyor', `${id} ${st.cash.toFixed(4)} / ${b.cash.toFixed(4)}`);
    if (st.positions.length > TOP[id]) bad('çok fazla hisse', id);
    if (st.lastError) continue;
    const near = (what, a, x, tol) => { seen.shown = (seen.shown || 0) + 1; if (!(Math.abs(a - x) <= tol)) bad('paneldeki sayı yanlış', `${id} ${what}: ${a}, olması gereken ${x}`); }, t = st.lastRun;
    for (const p of st.positions) { const h = b.held.get(p.s + p.t), v = p.qty * p.mark, pnl = v * (1 - M.fee) + h.div - h.cost; near(p.b + ' değeri', p.value, v, 0.0051); near(p.b + ' kâr/zararı', p.pnl, pnl, 0.0051 + h.cost * 2e-5); near(p.b + ' yüzdesi', p.pnlPct, pnl / h.cost, 1.1e-4); near(p.b + ' günü', p.days, Math.floor((t - p.t) / DAY), 0); if (p.cnews !== (st.cnews[p.s]?.score ?? null)) bad('paneldeki sayı yanlış', `${p.b} haberi ${p.cnews}`); }
    b.i0 ??= quote(M.index); near('endeksin getirisi', st.idxRet, quote(M.index) / b.i0 - 1, 1e-9);
    if (!(t - b.curveT <= 50 * 6e4)) { b.curveT = t; b.curveN = (b.curveN || 0) + 1; near('eğrinin sonu', st.curve.at(-1)[1], st.equity, 0); near('eğride endeks', st.curve.at(-1)[2], M.start * quote(M.index) / b.i0, 0.0051); }
    near('eğrinin saati', st.curve.at(-1)[0], b.curveT, 0); near('eğrinin uzunluğu', st.curve.length, Math.min(1500, b.curveN), 0);
    st.watch.forEach((w, i) => { const s = order[i], f = flows[s]; if (w.s !== base(s) || w.rank !== i + 1 || w.name !== s + ' A.Ş.' || w.plan !== b.want.includes(s) || w.held !== st.positions.some(p => p.s === s) || w.pick !== f.in || !!w.veto !== (!!sour(s, st.lastRun) && w.news != null && f.in && i < order.indexOf(b.want.at(-1)) || /sıçrama/.test(w.veto))) bad('listedeki hisse yanlış', `${id} ${i + 1}. ${w.s} ${JSON.stringify([w.rank, w.plan, w.held, w.pick, w.veto])} / ${base(s)}`);
      near(w.s + ' cmf', w.flow.cmf, f.a / f.v, 6e-4); near(w.s + ' obv', w.flow.obv, f.b / f.v, 6e-4); near(w.s + ' net 20 gün', w.flow.net20, f.net, 0.6); near(w.s + ' net 60 gün', w.flow.net60, f.net60, 0.6);
      if ((i + checks) % 10 || upsetNow(s, now)) return; const c = chartNow(s), px = w.dist == null ? null : w.trigger / (1 + w.dist); seen.charts = (seen.charts || 0) + 1; seen[c.setup] = (seen[c.setup] || 0) + 1;
      if (w.setup !== c.setup || (w.trigger == null) !== (c.trigger == null)) bad('grafiğin okunuşu yanlış', `${w.s} ${w.setup} / ${c.setup}`);
      for (const k of ['score', 'tech', 'mom', 'mf']) near(`${w.s} puanı (${k})`, w[k], c[k], 0); for (const k of ['r20', 'r63', 'r250', 'fromHigh', 'chg']) near(`${w.s} ${k}`, w[k], c[k], 1e-4); near(w.s + ' rsi', w.rsi, c.rsi, 0.02); near(w.s + ' hacim', w.flow.vol, c.vol, 0.0051);
      { const far = w.trigger == null ? '' : `${w.trigger.toFixed(2)} (${w.dist >= 0 ? '+' : ''}${(w.dist * 100).toFixed(1)}% uzakta)`; if (w.outlook !== OUTLOOK[c.setup].replace('#', far)) bad('ne beklenmeli yazısı yanlış', `${w.s} ${c.setup}: ${w.outlook}`); }
      near(w.s + ' fiyatı', w.px / quote(s), 1, 2e-5); near(w.s + ' ortalamaları', w.s50 / w.s200 * c.s200 / c.s50, 1, 1e-4); near(w.s + ' 200 günlük', w.s200 / w.px * raw(s) / c.s200, 1, 1e-4); if (px) near(w.s + ' uzaklığı', w.dist, c.trigger / c.px - 1, 1e-4); });
    const F = order.map(s => flows[s]); near('para giren hisse', st.flow.inflow, F.filter(f => f.net > 0).length, 0); near('hisse sayısı', st.flow.total, order.length, 0); near('cmf artı', st.flow.cmfPos, F.filter(f => f.a > 0).length, 0); near('seçilebilir', st.flow.uptrend, F.filter(f => f.in).length, 0); { const x = F.reduce((a, f) => a + f.net, 0); near('toplam akış', st.flow.net20, x, 0.6); }
  }
}

// would the stock have been chosen without its bad news?
function wantedAnyway(id, now, t, s) { const b = served.get(s); served.set(s, false); const w = wanted(id, now, t).slice(0, TOP[id]).includes(s); served.set(s, b); wanted(id, now, t); return w; }

// ---- what happens to the held stocks, planned as the test goes
const TURNS = ['holiday', 'few', 'odd', 'absent', 'odder'], turned = {}, loud = new Set(); const plan = []; let expected = null, last = null; const gone = {}, splitN = {}, kinds = ['aynı anda', 'önce fiyat', 'önce geçmiş', 'hiç'];
const EDGES = d => [['bist', 1, 5], ['bist', 2, -5], ['bist', 2, 0], ['us', 1, 5], ['us', 2, -5], ['us', 2, 0]].flatMap(([id, k, m]) => { const h = OPEN(id, d)[k] + m / 60; return [h - 1 / 3600, h]; });
const hoursOf = d => { const n = Math.round((d - mid(T0)) / DAY); return n === 31 || n === 73 ? EDGES(d) : n > 40 && n % 5 === 0 ? [7.2, 7.7, 8.7, 9.7, 10.7, 11.7, 12.7, 13.7, 15.7, 16.7, 17.7, 18.7, 19.7, 20.7] : [7.7, 12.7, 15.7, 20.7]; }, resting = d => wd(d) % 6 === 0 || (d >= mid(pause.from) && d < mid(pause.to));
const nextDay = (id, d) => { do d += DAY; while (d < T0 + days * DAY && (resting(d) || !X[MARKETS[id].index].day.has(d))); return d; };
const firstCheck = (id, from, d) => { for (; d < T0 + days * DAY; d += DAY) if (!resting(d) && X[MARKETS[id].index].day.has(d)) for (const h of hoursOf(d)) if (d + h * HOUR >= from && official(id, d + h * HOUR)) return d + h * HOUR; return Infinity; };      // the first check in open hours after `from`
function upset(S, t) {
  const day = mid(t), n = Math.round((day - mid(T0)) / DAY);
  for (const [id, M] of Object.entries(MARKETS)) {
    const st = S?.markets[id]; if (!st?.positions.length) continue;
    // the evening before a selection is due, in turn: a holiday, and at the first check after it no chart of a held stock that is about to be sold · three charts of stocks that nobody needs are missing, then two ·
    // a stock about to be bought shows the price of the day before, the next time an impossible one, for some hours (or, whichever it is, for five days) · its chart is missing twice. For once in the US: nine days without a fifth of the charts
    const b = book[id], first = firstCheck(id, st.nextRebal, day + DAY), dueNext = first < nextDay(id, day) + DAY, turn = id === 'us' && !fail.long ? 'week' : TURNS[(b.n + seed * 3 + (id === 'us' ? 0 : 1)) % 5], wants = M.universe.filter(s => st.plan.includes(base(s))), has = s => st.positions.some(p => p.s === s), fresh = wants.find(s => !has(s) && !X[s].gone);
    if (id === 'us' && !fail.long && dueNext && n > 20) { fail.long = { until: st.nextRebal + 9 * DAY, list: M.universe.filter((s, i) => i % 5 === 0 || s === [...st.positions].sort((a, b) => a.qty * a.mark - b.qty * b.mark)[0].s) }; fail.keep.push(fail.long); }
    if (dueNext && b.turn !== st.nextRebal) {
      if (turn === 'holiday') {
        closeDay(id, mid(first)); const leave = M.universe.find(s => has(s) && !wants.includes(s) && !X[s].gone), next = firstCheck(id, first, mid(first));
        if (leave && next < Infinity && !(next > pause.from && next < pause.to)) { loud.add(next); fail.keep.push({ from: next - 60e3, until: next + 60e3, list: [leave] }); if (n < days - 9) turned.leaving = (turned.leaving || 0) + 1; }
      }
      if (turn === 'few') { const idle = M.universe.filter(s => !has(s) && !wants.includes(s) && !X[s].gone).slice(0, Math.floor(M.universe.length / 20) + 1 - M.universe.filter(s => X[s].gone).length); fail.keep.push({ until: first + 0.9 * HOUR, list: idle }, { until: first + DAY, list: idle.slice(1) }); }
      if (turn === 'odd' && fresh) { const r = R(); b.odd = b.odd === 'dün' ? r < 0.5 ? 0.3 : 4 : 'dün'; X[fresh].stray = { t: first - 60e3, to: Math.min(first + 4 * HOUR, mid(first) + OPEN(id, first)[2] * HOUR), by: b.odd, both: false }; }
      if (turn === 'odder') b.odder = { from: first - 60e3, until: first + 5 * DAY, by: R() < 0.5 ? 0.3 : 4 };
      if (turn === 'absent' && fresh) fail.keep.push({ from: first - 60e3, until: first + DAY, list: [fresh] });
      b.turn = st.nextRebal; loud.add(first); if (n < days - 9 && (fresh || !['odd', 'absent', 'odder'].includes(turn)) && !(turn === 'odder' && first < pause.to && first + 5 * DAY > pause.from)) turned[turn] = (turned[turn] || 0) + 1; if (turn === 'holiday') continue;
    }
    if (wd(day + DAY) % 6 === 0) continue;
    // a stock that is about to be chosen (or kept) gets bad news, another one news that is almost as bad
    if (st.nextRebal && st.nextRebal - t < 3 * DAY && b.badFor !== st.nextRebal) { b.badFor = st.nextRebal; for (const [i, mild] of [[1 + n % 3, false], [0, true]]) { const s = M.universe.find(s => base(s) === st.plan[i]); if (s) { bads.set(s, st.nextRebal + 6 * DAY); milds[mild ? 'add' : 'delete'](s); } } }
    if (!gone[id] && n >= (id === 'us' ? 75 : 40)) { const s = st.positions.at(-1).s; if (!X[s].splits.some(e => e.ex > t - 5 * DAY)) { X[s].gone = t; gone[id] = s; } }
    const pick = () => st.positions[Math.floor(R() * st.positions.length)].s, ex = day + DAY + OPEN(id, day + DAY)[1] * HOUR, free = s => !X[s].gone && !X[s].splits.some(e => Math.abs(e.ex - ex) < 6 * DAY);
    if (n % 13 === (id === 'us' ? 5 : 9)) { const s = pick(); if (free(s)) { const n = splitN[id] = (splitN[id] || 0) + 1, k = n % (id === 'bist' ? 4 : 3), ratio = [2, 1.5, 10, 0.1, 3][Math.floor(R() * 5)], late = 5 * HOUR + Math.floor(R() * 3) * 24 * HOUR; X[s].splits.push({ ex, ratio, live: k === 2 ? ex + late : ex, hist: k === 3 ? Infinity : k === 1 ? ex + late : ex - (k === 2 ? 3 * HOUR : 0) }); plan.push([id, s, kinds[k], ratio]); } }
    if (R() < 0.1) { const s = pick(); if (free(s) && !X[s].divs.some(d => ex - d.t < 20 * DAY)) X[s].divs.push({ t: ex - (id === 'bist' ? 0.5 * HOUR : 0), amount: quote(s, ex) * (0.002 + 0.02 * R()) }); }
    if (R() < 0.05) { const s = pick(); if (free(s)) X[s].stray = { t: ex, to: ex + 4 * HOUR, by: R() < 0.5 ? 0.3 : 4, both: R() < 0.5 }; }
    if (R() < 0.05) { const s = pick(); if (!X[s].splits.some(e => e.hist === Infinity && e.ex === ex)) (X[s].fix ||= {})[X[s].c[at(X[s], t).i].d] = 0.97 + 0.06 * R(); }      // one close is corrected afterwards
    // data gaps, more often right when a selection is due
    const due = st.nextRebal && st.nextRebal - ex < DAY && st.nextRebal - ex > -2 * DAY;
    if (R() < (due ? 0.7 : 0.03) && !(dueNext && turn !== 'week')) for (const s of M.universe) if (R() < 0.15) fail.charts.add(s);
  }
}
const { publicStocks } = process.env.KAYIT ? await import(pathToFileURL(join(lib, 'stocks/engine.js')).href) : {};
const save = (name, S) => { if (publicStocks) writeFileSync(join(process.env.KAYIT, `borsa_${name}.json`), JSON.stringify({ now: clock.now, state: publicStocks(S) })); };
let i = 0, waited = 0, longest = 0;
for (let day = mid(T0); day < T0 + days * DAY; day += DAY) {
  const n0 = Math.round((day - mid(T0)) / DAY);
  if (resting(day)) continue;
  // one held stock per market has no chart on the last day before the pause and at the first checks after it: that is two days, not twelve
  if (day === mid(pause.from) - DAY) pause.list = Object.values(last.markets).map(m => m.positions.find(p => !X[p.s].gone)?.s).filter(Boolean);
  if (day === mid(pause.from) - DAY || day === mid(pause.to)) for (const s of pause.list) fail.charts.add(s);
  // two checks a day while each market is open (live: every two hours); more on some days, so that numbers of checks and of days are not the same thing
  for (const h of hoursOf(day)) {
    clock.now = Math.max(clock.now + 1000, day + Math.round(h * 3600) * 1000);
    if (h > 12 && day !== mid(pause.from) - DAY && fail.charts.size && R() < 0.5) fail.charts.clear();
    for (const [id, b] of Object.entries(book)) if (b.odder && b.turn === last.markets[id].nextRebal && clock.now >= b.odder.from && clock.now < b.odder.until) for (const s of MARKETS[id].universe) if (last.markets[id].plan.includes(base(s)) && !last.markets[id].positions.some(p => p.s === s)) X[s].stray = { t: clock.now - 60e3, to: clock.now + HOUR / 4, by: b.odder.by, both: false };
    for (const g of fail.keep) if (clock.now >= (g.from || 0) && clock.now < g.until) for (const s of g.list) fail.charts.add(s);
    expected = /^(?!)/; const parts = [...(Object.values(MARKETS).some(M => M.universe.filter(s => upsetNow(s)).length > 2) ? ['fiyatı alınamadı'] : []), ...(fail.long ? ['gündür fiyatı alınamıyor'] : []), ...Object.keys(X).filter(s => upsetNow(s)).map(s => s.replace('.IS', '') + ': \\d+ gündür fiyatı alınamıyor')];
    if (day >= mid(pause.to) && day < mid(pause.to) + 5 * DAY) parts.push('hisse seçimi \\d+ gün gecikti');
    if (parts.length) expected = new RegExp(parts.join('|'));
    fail.mute = i % 9 === 4 && !loud.has(clock.now) ? [['bist'], ['us'], ['bist', 'us'], ['news']][Math.floor(i / 9) % 4] : []; fail.brief = i % 9 === 8 && !loud.has(clock.now) ? ['bist', 'us'][Math.floor(i / 9) % 2] : null; const start = clock.now;
    for (const M of Object.values(MARKETS)) for (const s of [...M.universe, M.index]) if ((i * 7 + s.length + s.charCodeAt(0) * 3 + s.charCodeAt(1)) % 41 === 0) fail.once.add(s);      // no answer to the first request, the second one gets it
    const S = await runStocks({ source: 'test' }), sec = (clock.now - start) / 1000; if (!S) { bad('kontrol çalışmadı'); continue; } longest = Math.max(longest, sec); if (sec > 230) bad('kontrol sunucunun süresine sığmıyor', `${Math.round(sec)} sn, cevap vermeyen ${fail.mute}`);
    inspect(S); last = S; i++; if (i === 1) save('ilk', S);
    if (n0 >= days / 2 && !save.mid && S.markets.us.watch.some(w => /haber/.test(w.veto || '')) && S.markets.us.watch.some(w => w.pick && !w.plan && !w.veto)) { save.mid = 1; save('orta', S); }      // chosen by what the page tests need, not by the day
    if (Object.values(S.markets).some(m => m.waitFrom)) waited++;
  }
  fail.charts.clear(); upset(last, clock.now);
}
if (publicStocks) assert.ok(save.mid, 'örnekte haber yüzünden atlanan hisse yok'); save('son', last); rmSync(FILE, { force: true });
const logs = Object.values(last.markets).flatMap(m => m.log.map(l => l.type)), n = t => logs.filter(x => x === t).length;
console.log(`hisse: ${checks} kontrol, ${days} gün · ${seen.chosen} seçim, ${seen.bought} alış, ${seen.sold || 0} satış · bölünme ${plan.length} (${kinds.map(k => `${k} ${plan.filter(p => p[2] === k).length}`).join(', ')}) · temettü ${dividends.n} · veri beklenen kontrol ${waited} · eksik veriyle yapılan seçim ${seen.late || 0} · borsadan çıkan ${seen.gone || 0} · cevapsız istek ${seen.mute}, en uzun kontrol ${Math.round(longest)} sn · seçim öncesi ${JSON.stringify(turned).replace(/"/g, '')}, yaşanan ${['holiday', 'three', 'leaving', 'warned', 'brief', 'few', 'odd', 'absent', 'late', 'next', 'dear', 'mild', 'veto', 'noClose'].map(k => `${k} ${seen[k] || 0}`).join(', ')} · sermaye ${Object.values(last.markets).map(m => `${m.id} ${m.equity}`).join(', ')} · ${((realNow() - began) / 1000).toFixed(1)} sn`);
for (const [k, l] of Object.entries(faults)) console.log(`  HATA ${l.n}× ${k}\n        ${l.slice(0, V ? 8 : 2).join('\n        ')}`);
assert.equal(Object.keys(faults).length, 0, 'hisse testi geçmedi');
const proof = { week: 'late', holiday: 'holiday', few: 'three', leaving: 'leaving', odd: 'odd', absent: 'absent', odder: 'next' }, unseen = Object.keys(turned).filter(k => !(seen[proof[k]] >= turned[k])); assert.deepEqual(unseen, [], 'seçim öncesi kurulan durum hiç yaşanmadı ' + JSON.stringify([turned, seen]));
if (days >= 130) for (const [k, n] of Object.entries({ bölünme: [plan.length, 6], temettü: [dividends.n, 5], bekleyen: [waited, 1], satış: [seen.sold, 4], gone: [seen.gone, 2], late: [seen.late, 1], dear: [seen.dear, 1], mild: [seen.mild, 1], veto: [seen.veto, 1], charts: [seen.charts, 1000], yarım: [seen.brief, 30], kapanışsız: [seen.noClose, 1000], uyarı: [seen.warned, 5], plans: [seen.plans, 500], figures: [seen.figures, 1000], ...Object.fromEntries(['breakout', 'pullback', 'uptrend', 'downtrend', 'accumulation', 'range'].map(k => [k, [seen[k], 20]])) })) assert.ok(n[0] >= n[1], `test yeterince olay denemedi: ${k} ${n[0]}, en az ${n[1]} olmalı`);
console.log('hisse: tamam');
