// Runs the real stock panel engine (lib/stocks/engine.js) for months on a made-up Yahoo and checks it after every check against a second set of
// books kept here with the true share counts:
//   · splits and bonus issues, recorded by Yahoo in four ways: at once, the live price first, the history first, never (rights issues on Borsa
//     İstanbul); the account's value must not move
//   · dividends reach the cash once, net of tax, only for shares held before the ex-date
//   · a stray price (alone or in the candle, too), one corrected close and charts that do not load change nothing; a selection waits while data is
//     missing, but not for ever; a held stock that leaves the exchange is closed after a week
//   · the stocks chosen are the ones the rule asks for, worked out here a second time (6-month gain against the index, money flowing in for US
//     stocks, no bad company news), in equal amounts; company figures and news arrive as they were sent
//   · while Yahoo takes requests and never answers them (for one market or both), the check ends before the server cuts it off (300 seconds), the silent
//     market is left as it was and the other one is worked out as usual
//   · the panel's own self-check (lib/denetim.js) finds nothing to complain about
// Run: node scripts/test/hisse.mjs [days] [seed] · LIB=<another lib folder> · V=1 prints more · KAYIT=<folder> writes what the panel gets to see
//      (first, middle and last check) for sayfa.mjs
import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { clock, fakeTime, HOUR, DAY, rng } from './piyasa.mjs';

const days = +(process.argv[2] || 220), seed = +(process.argv[3] || 1), V = process.env.V === '1';
const lib = resolve(process.env.LIB || join(import.meta.dirname, '../../lib')), FILE = join(process.env.TMPDIR || '/tmp', `botbrain-hisse-${process.pid}.json`);
process.env.LOCAL_STORE = '1'; process.env.LOCAL_STOCKS_FILE = FILE; delete process.env.STOCKS_TEST;
const { MARKETS, ROTATION } = await import(pathToFileURL(join(lib, 'stocks/config.js')).href), { companyQuery, NAMES, base } = await import(pathToFileURL(join(lib, 'stocks/news.js')).href);
const T0 = Date.UTC(2026, 0, 5, 5), realNow = Date.now.bind(Date), began = realNow(), R = rng(seed);
const gauss = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
const OPEN = { bist: [6.5, 7, 15], us: [14.5, 14.5, 21] };       // hours UTC: time stamp of a daily candle, open, close (no daylight saving here)
const wd = t => new Date(t).getUTCDay(), mid = t => Math.floor(t / DAY) * DAY;

// ---- the made-up Yahoo: true prices in today's money per ORIGINAL share, plus the splits and dividends of each stock
const X = {};
for (const [id, M] of Object.entries(MARKETS)) for (const s of [...M.universe, M.index, ...(M.fx ? [M.fx] : [])]) {
  const vol = s === M.index || s === M.fx ? 0.008 : 0.018, n = 560 + Math.ceil(days) + 5, c = [], drift = gauss() * 0.0012; let x = Math.log(20 + 300 * R());
  for (let i = 0; i < n; i++) { const t = mid(T0) - (560 - i) * DAY; if (wd(t) % 6 === 0) continue; const o = x; x += drift + Math.max(-0.09, Math.min(0.09, gauss() * vol)); c.push({ d: t, o: Math.exp(o), c: Math.exp(x), v: 1e6 * (0.5 + R()), w: vol / 3 * R() }); }
  X[s] = { id, c, day: new Map(c.map((k, i) => [k.d, i])), splits: [], divs: [], stray: null };
}
const at = (x, t) => { let i = x.day.get(mid(t)); if (i == null) { i = x.c.findLastIndex(k => k.d < t); return { i, f: 1 }; } const [, o, z] = OPEN[x.id], h = (t % DAY) / HOUR; return h < o ? { i: i - 1, f: 1 } : { i, f: Math.min(1, (h - o) / (z - o)) }; };
const read = new Map(), seenAt = s => read.get(s) ?? clock.now;       // when the engine last read a chart: a check can take minutes, and prices move on
const raw = (s, t = seenAt(s)) => { const x = X[s], { i, f } = at(x, Math.min(t, x.gone || t)), k = x.c[i]; return k.o + (k.c - k.o) * f; };      // price of one original share
const factor = (s, t, when = 'ex') => X[s].splits.filter(e => e[when] <= t).reduce((a, e) => a * e.ratio, 1);                 // shares today for one original share
const quote = (s, t = seenAt(s)) => raw(s, t) / factor(s, t, 'live');                 // the live price as Yahoo shows it
const fail = { charts: new Set(), mute: [], long: null }, silent = id => fail.mute.includes(id);      // long: { until, list } a gap that lasts for days · mute: markets (or 'news') whose requests are never answered
const pause = { from: T0 + 100 * DAY, to: T0 + 112 * DAY };      // no checks at all for twelve days (Wednesday to Sunday)
function chartOf(s) {
  const x = X[s], now = clock.now, { i } = at(x, now), hist = factor(s, now, 'hist'), [h0] = OPEN[x.id], ts = [], q = { open: [], high: [], low: [], close: [], volume: [] };
  // a split already traded but not yet in the history: the candles since the ex-date are on the new scale, the older ones are not
  const scale = d => { const e = x.splits.filter(e => e.ex <= now && e.hist > now); return hist * e.reduce((a, y) => a * (d >= mid(y.ex) ? y.ratio : 1), 1); };
  const open = now >= mid(now) + OPEN[x.id][1] * HOUR && x.day.has(mid(now));
  for (let j = Math.max(0, i - 300); j <= i; j++) {
    const k = x.c[j], live = j === i && open && now < k.d + OPEN[x.id][2] * HOUR, c = live ? raw(s) : k.c, m = scale(k.d), fix = x.fix?.[k.d] || 1;
    ts.push((k.d + h0 * HOUR) / 1000); q.open.push(k.o / m); q.close.push(c / m * fix); q.high.push(Math.max(k.o, c) * (1 + k.w) / m); q.low.push(Math.min(k.o, c) * (1 - k.w) / m); q.volume.push(k.v * m);
  }
  const inDay = open && now < mid(now) + OPEN[x.id][2] * HOUR, time = inDay ? now - 15 * 6e4 : mid(x.c[i].d) + OPEN[x.id][2] * HOUR;
  const dividends = Object.fromEntries(x.divs.filter(d => d.t <= now).map(d => [d.t / 1000, { date: d.t / 1000, amount: d.amount / x.splits.filter(e => e.hist <= now && e.ex > d.t).reduce((a, e) => a * e.ratio, 1) }]));
  const splits = Object.fromEntries(x.splits.filter(e => e.ex <= now && e.hist < Infinity || e.hist <= now).map(e => [e.ex / 1000, { date: e.ex / 1000, numerator: e.ratio * 100, denominator: 100 }]));
  const stray = x.stray && now < x.stray.to && now >= x.stray.t, price = stray ? quote(s) * x.stray.by : quote(s);
  if (stray && x.stray.both) q.close[q.close.length - 1] = price;
  return { chart: { result: [{ meta: { regularMarketPrice: price, regularMarketTime: time / 1000, chartPreviousClose: 1, longName: s + ' A.Ş.', currency: 'X' }, timestamp: ts, indicators: { quote: [q] }, events: { dividends, splits } }] } };
}
// ---- company figures (billions) by a stock's place in the list: growing, losing money, a bank that reports little, nothing on file, no answer;
// every month they change. told: what was sent last, and when
const FIGURES = [
  { quarterly: { TotalRevenue: [100, 100, 100, 100, 125, 125, 125, 125], NetIncome: [10, 10, 10, 10, 15, 15, 15, 15], CashAndCashEquivalents: [250, 300], TotalDebt: [120, 100], FreeCashFlow: [10, 10, 10, 10] },
    want: { revenue: 500, revGrowth: 0.25, netIncome: 60, niGrowth: 0.5, cash: 300, debt: 100, netCash: 200, margin: 0.12, fcf: 40, grade: 'güçlü' } },
  { quarterly: { TotalRevenue: [100, 100, 100, 100, 80, 80, 80, 80], NetIncome: [5, 5, 5, 5, -10, -10, -10, -10], CashAndCashEquivalents: [10], TotalDebt: [400], FreeCashFlow: [-20, -10, -10, -10] },
    want: { revenue: 320, revGrowth: -0.2, netIncome: -40, niGrowth: -3, cash: 10, debt: 400, netCash: -390, margin: -0.125, fcf: -50, grade: 'zayıf' } },
  { annual: { OperatingRevenue: [900, 1000], NetIncome: [100, 90] }, want: { revenue: 1000, revGrowth: 1 / 9, netIncome: 90, niGrowth: -0.1, cash: null, debt: null, netCash: null, margin: 0.09, fcf: null, grade: 'orta' } },
  { want: { revenue: null, revGrowth: null, netIncome: null, niGrowth: null, cash: null, debt: null, netCash: null, margin: null, fcf: null, grade: null } }, null];
const figuresOf = s => { const M = Object.values(MARKETS).find(M => M.universe.includes(s)); return FIGURES[(M.universe.indexOf(s) + Math.floor((clock.now - T0) / (30 * DAY))) % 5]; }, told = new Map(), MONEY = new Set(['revenue', 'netIncome', 'cash', 'debt', 'netCash', 'fcf']);
function figures(s) {
  const f = figuresOf(s); if (!f) return null; told.set(s, [f, clock.now]);
  return { timeseries: { result: ['quarterly', 'annual'].flatMap(p => Object.entries(f[p] || {}).map(([k, v]) => ({ meta: { type: [p + k] }, [p + k]: v.map((x, i) => ({ asOfDate: `2025-${String(i + 1).padStart(2, '0')}-28`, reportedValue: { raw: x * 1e9 } })) }))) } };
}
// ---- news: a few market headlines, and for each company something harmless, or (bads: until when) that it is bankrupt; served: what was sent last
const bads = new Map(), served = new Map(), asks = new Map(Object.values(MARKETS).flatMap(M => M.universe).map(s => [companyQuery(s), s]));
const feed = l => '<rss><channel>' + l.map(([title, h, src]) => `<item><title><![CDATA[${title} - ${src}]]></title><link>https://news.example/${encodeURIComponent(title)}?a=1&amp;b=2</link><pubDate>${new Date(clock.now - h * HOUR).toUTCString()}</pubDate><source url="https://news.example">${src}</source></item>`).join('') + '</channel></rss>';
function newsOf(q) {
  const s = asks.get(q), day = new Date(clock.now).toISOString().slice(0, 10);
  if (!s) return feed([[`Borsa İstanbul ${day} günü yükselişle başladı`, 2, 'Gazete'], [`Stocks tumble on ${day}, recession fears`, 3, 'Paper'], [`${q}: uzun uzun anlatılan sıradan bir haber`, 30, 'Gazete'], [`${q}: dört gün önceki haber`, 96, 'Gazete']]);
  const name = NAMES[base(s)]?.[0] || base(s), bad = clock.now < (bads.get(s) || 0); served.set(s, bad); served.set(s + ' t', clock.now);
  return feed([['Bambaşka bir şirket iflas etti, bankruptcy and fraud', 1, 'Gazete'], ...(bad ? [[`${name} iflas etti`, 1, 'Gazete'], [`${name} files for bankruptcy`, 2, 'Paper']] : [[`${name} yeni bir ürün tanıttı, uzun haber`, 5, 'Gazete'], [`${name} kârı arttı`, 7, 'Gazete']]), [`${name} iflas etti diye eski haber`, 80, 'Gazete']]);
}
// ---- the rule, a second time. Decisions use finished days only; the engine goes by the official hours (New York with daylight saving)
const summer = t => t >= Date.UTC(2026, 2, 8, 7) && t < Date.UTC(2026, 10, 1, 6);
const official = (id, t) => { const h = (t % DAY) / HOUR + (id === 'bist' ? 3 : summer(t) ? -4 : -5), [a, b] = id === 'bist' ? [10, 18] : [9.5, 16]; return wd(t) % 6 !== 0 && h >= a + 1 / 12 && h < b - 1 / 12; };
let gains = {}, trend = null;       // of the last market asked for: 6-month gain against the index, and the index's own averages
function wanted(id, now) {
  const M = MARKETS[id], { i, f } = at(X[M.index], now), running = f < 1, n = running && official(id, now) ? i - 1 : i;
  const candle = (s, j) => { const x = X[s], k = x.c[j], c = j === i && running ? raw(s) : k.c; return { c: c * (x.fix?.[k.d] || 1), h: Math.max(k.o, c) * (1 + k.w), l: Math.min(k.o, c) * (1 - k.w), v: k.v }; };
  const gain = s => candle(s, n).c / candle(s, n - 126).c, index = gain(M.index), mean = d => { let a = 0; for (let j = n - d + 1; j <= n; j++) a += candle(M.index, j).c; return a / d; };
  { const px = candle(M.index, n).c, s50 = mean(50), s200 = mean(200); trend = { s50, s200, r20: px / candle(M.index, n - 20).c - 1, on: px > s200 || (px > s50 && s50 > s200) }; }
  const inflow = s => {              // at the highs of the day on volume, or more volume on rising days, over 20 days
    let a = 0, b = 0; for (let j = n - 19; j <= n; j++) { const k = candle(s, j); a += (2 * k.c - k.h - k.l) / (k.h - k.l) * k.v; b += Math.sign(k.c - candle(s, j - 1).c) * k.v; } return a > 0 || b > 0;
  };
  const odd = s => X[s].stray?.both && now >= X[s].stray.t && now < X[s].stray.to;       // an impossible price in the chart: not to be bought now
  return M.universe.filter(s => !fail.charts.has(s) && !(now >= X[s].gone) && !odd(s)).map(s => ({ s, rs: gains[s] = gain(s) - index })).sort((a, b) => b.rs - a.rs)
    .filter(r => (id === 'bist' || inflow(r.s)) && !served.get(r.s)).slice(0, id === 'us' ? 5 : 8).map(r => r.s);
}
let calls = 0;
// a stock whose price cannot be used right now, for a reason this test made
const upsetNow = (s, now = clock.now) => { const x = X[s]; return fail.charts.has(s) || now >= x.gone || (x.stray && now >= x.stray.t && now < x.stray.to) || x.splits.some(e => now >= Math.min(e.live, e.hist) && now < Math.max(e.live, e.hist) && e.hist < Infinity); };
globalThis.fetch = async (url, init) => {
  const u = new URL(url); calls++;
  if (u.host.endsWith('yahoo.com') ? fail.mute.includes(X[decodeURIComponent(u.pathname.split('/').pop())]?.id) : fail.mute.includes('news')) { seen.mute = (seen.mute || 0) + 1; return new Promise((_, no) => { init.signal.hang(); init.signal.addEventListener('abort', () => no(init.signal.reason)); }); }
  const res = (b, status = 200, text = false) => ({ ok: status < 400, status, json: async () => b, text: async () => (text ? b : JSON.stringify(b)) });
  if (u.pathname.includes('/finance/chart/')) { const s = decodeURIComponent(u.pathname.split('/').pop()); return fail.charts.has(s) || clock.now >= X[s].gone ? res({}, 500) : (read.set(s, clock.now), res(chartOf(s))); }
  if (u.pathname.includes('fundamentals-timeseries')) { const f = figures(decodeURIComponent(u.pathname.split('/').pop())); return f ? res(f) : res({}, 500); }
  if (u.host === 'news.google.com') return res(newsOf(u.searchParams.get('q').replace(/ when:2d$/, '')), 200, true);
  if (u.host === 'feeds.finance.yahoo.com') return res(feed([['Apple and Microsoft rally again', 4, 'Yahoo']]), 200, true);
  throw new Error('unknown address ' + url);
};
fakeTime(T0);
{ const e = console.error; console.error = m => { if (V) e(String(m).slice(0, 200)); }; }
const { runStocks } = await import(pathToFileURL(join(lib, 'stocks/engine.js')).href);
{ // the rule that tells a split from a corrected close, on its own
  const { restated, mend } = await import(pathToFileURL(join(lib, 'stocks/shares.js')).href), days = [1, 2, 3], k = (...c) => c.map((v, i) => ({ t: days[i], o: v, h: v, l: v, c: v, v: 1 }));
  const ref = [[3, 100], [2, 90], [1, 80]];
  for (const [closes, want] of [[[80, 90, 100], 1], [[40, 45, 50], 2], [[800, 900, 1000], 0.1], [[80, 93, 100], 1], [[80, 93, 103], 1], [[40, 45, 51], 2], [[41, 45, 52], null], [[72.73, 81.82, 90.91], 1.1]]) {
    const got = restated(ref, k(...closes)); assert.ok(want === null ? got === null : Math.abs(got / want - 1) < 5e-4, `restated ${closes}: ${got}, olması gereken ${want}`);
  }
  assert.equal(restated(undefined, k(80, 90, 100)), 1); assert.equal(restated([[7, 5]], k(80, 90, 100)), 1);
  const day = 864e5, h = (...c) => c.map((v, i) => ({ t: i * day, o: v, h: v, l: v, c: v, v: 1 })), closes = (...a) => mend(...a).map(x => +x.c.toFixed(4));
  assert.deepEqual(closes(h(100, 102, 51, 52), [{ t: 2 * day, ratio: 2 }], 0.25), [50, 51, 51, 52]);         // listed, history not restated yet
  assert.deepEqual(closes(h(50, 51, 51, 52), [{ t: 2 * day, ratio: 2 }], 0.25), [50, 51, 51, 52]);           // listed and restated
  assert.deepEqual(closes(h(25, 25.5, 51, 52), [{ t: 2 * day, ratio: 2 }], 0.25), [50, 51, 51, 52]);         // restated twice
  assert.deepEqual(closes(h(100, 102, 51, 52), [], 0.25), [50, 51, 51, 52]);                                 // never listed, Borsa İstanbul: impossible as a price
  assert.deepEqual(closes(h(100, 102, 51, 52), [], undefined), [100, 102, 51, 52]);                          // never listed, US: may be a real fall, stays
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
    for (const x of st.audit?.now || []) if (!(expected && expected.test(x))) bad('panelin kendi denetimi', `${id}: ${x}`);
    const fresh = st.closed.slice(0, st.closed.length - b.closed).reverse(); b.closed = st.closed.length;
    gains = {};
    if (!st.lastError) {
      const want = wanted(id, now), g = st.regime;
      if (g.on !== trend.on || !['s50', 's200'].every(k => Math.abs(g[k] / trend[k] - 1) < 1e-5) || !(Math.abs(g.r20 - trend.r20) < 1e-4)) bad('endeksin yönü yanlış', `${id} ${JSON.stringify(g)} / ${JSON.stringify(trend)}`);
      seen.plans = (seen.plans || 0) + 1; if (want.some((s, i) => base(s) !== st.plan[i]) || st.plan.length !== want.length) bad('seçilen hisseler kurala uymuyor', `${id} ${st.plan} / olması gereken ${want.map(base)}`);
      const usable = s => !upsetNow(s, now);
      if (st.lastRebal === st.lastRun) { seen.checked = (seen.checked || 0) + 1;        // a selection was made: exactly these are held now, in equal amounts
        const extra = st.positions.filter(p => !want.includes(p.s) && usable(p.s)), lacking = want.filter(s => usable(s) && !st.positions.some(p => p.s === s)), part = st.equity / ROTATION[id].top;
        const stuck = st.positions.some(p => !want.includes(p.s)) || want.some(s => !usable(s));
        if (extra.length || (lacking.length && !stuck && !lacking.every(s => st.cash < quote(s) || part < quote(s)))) bad('eldekiler seçimle aynı değil', `${id} fazla ${extra.map(p => p.b)} · eksik ${lacking}`);
        for (const p of st.positions.filter(p => p.t === st.lastRun)) { seen.amounts = (seen.amounts || 0) + 1; const v = p.qty * p.entry, whole = M.wholeShares ? p.entry : 0; if (whole && !Number.isInteger(p.qty)) bad('yarım hisse alındı', `${id} ${p.b} ${p.qty}`); if (v > part * 1.003 || v < Math.min(part, v + st.cash) * 0.99 - whole) bad('tutarlar eşit değil', `${id} ${p.b} ${v.toFixed(2)} / ${part.toFixed(2)}`); }
        for (const s of M.universe) if (served.get(s) && wantedAnyway(id, now, s)) seen.veto = (seen.veto || 0) + 1;
      }
    }
    for (const w of st.watch) {
      const s = M.universe.find(s => base(s) === w.s), [f, when] = told.get(s) || [];
      if (gains[s] != null && !(Math.abs(w.rs - gains[s]) < 1e-4)) bad('endekse göre kazanç yanlış', `${w.s} ${w.rs} / ${gains[s]}`);
      if (!st.lastError && w.news != null && now - served.get(s + ' t') > 3 * DAY + HOUR) bad('şirket haberinin puanı eski', w.s);
      if (!w.fin) { if (checks > 12 && !silent(id) && figuresOf(s) && (now - T0) % (30 * DAY) > 9 * DAY) bad('bilanço gelmedi', w.s); continue; }
      if (figuresOf(s) && figuresOf(s) !== f && (now - T0) % (30 * DAY) > 9 * DAY && !(now > pause.from && now < pause.to + 9 * DAY)) bad('bilanço yenilenmedi', `${w.s} ${((now - when) / DAY).toFixed(1)} gün`);
      seen.figures = (seen.figures || 0) + 1;
      for (const [k, v] of Object.entries(f ? f.want : { [`cevap yokken bilanço`]: 1 })) { const x = v != null && MONEY.has(k) ? v * 1e9 : v; if (x === null || typeof x === 'string' ? w.fin[k] !== x : !(Math.abs(w.fin[k] - x) < 1e-9 * Math.abs(x))) bad('bilanço yanlış', `${w.s} ${k} ${w.fin[k]} / ${x}`); }
      if (served.has(s) && w.news != null && (w.news <= -2) !== served.get(s)) bad('şirket haberi yanlış', `${w.s} ${w.news}`);
    }
    if (st.news.some((a, i) => st.lastRun - a.t > 3 * DAY || (i && a.t > st.news[i - 1].t) || /Bambaşka|dört gün|eski haber/.test(a.title)) || new Set(st.news.map(a => a.title)).size !== st.news.length || st.news.length > 40 || (st.lastRun && !st.news.length)) bad('haber listesi', id);
    if (Object.entries(st.cnews).some(([s, c]) => c.items.some(a => /Bambaşka|eski haber/.test(a.title)))) bad('başka şirketin haberi', id);
    // a selection: never with a tenth of the list missing, except after three days of waiting
    const miss = M.universe.filter(s => fail.charts.has(s)).length;
    if (st.lastRebal && st.lastRebal !== b.rebal) {
      if (b.due && miss > M.universe.length * 0.1 && now - b.due < 2.9 * DAY) bad('seçim eksik veriyle yapıldı', `${id} ${miss} hisse eksik`);
      if (b.due && now - b.due - (now > pause.to && b.due < pause.to ? pause.to - Math.max(b.due, pause.from) : 0) > 5.1 * DAY) bad('seçim gecikti', `${id} ${((now - b.due) / DAY).toFixed(1)} gün`);
      if (miss > M.universe.length * 0.1) seen.late = (seen.late || 0) + 1;
      b.rebal = st.lastRebal; b.due = st.nextRebal; seen.chosen = (seen.chosen || 0) + 1;
    }
    // dividends whose ex-date has passed since the last check, for shares held before it
    for (const [k, h] of b.held) for (const d of X[h.s].divs) if (d.t > h.t && d.t <= now && !b.done.has(k + d.t) && !silent(id) && !fail.charts.has(h.s)) {
      b.done.add(k + d.t); const got = h.q * factor(h.s, d.t) * d.amount * (1 - TAX[id]); b.cash += got; dividends.n++; dividends.sum += got;
    }
    for (const c of fresh) { const k = c.s + c.t0, h = b.held.get(k); if (!h) { bad('bilinmeyen satış', k); continue; } b.cash += h.q * raw(c.s) * (1 - M.fee); b.held.delete(k); seen.sold = (seen.sold || 0) + 1;
      if (/borsadan çıkmış/.test(c.why)) { seen.gone = (seen.gone || 0) + 1; if (!(now - X[c.s].gone > 7 * DAY)) bad('hisse borsadayken kapatıldı', c.s); }
      if (Math.abs(c.exit / quote(c.s) - 1) > (X[c.s].gone ? 0.03 : 2e-5)) bad('satış fiyatı yanlış', `${c.s} ${c.exit} / ${quote(c.s)}`);
      if (X[c.s].gone) b.cash += c.qty * c.exit * (1 - M.fee) - h.q * raw(c.s) * (1 - M.fee); }       // its last known price, not the last trade
    for (const p of st.positions) {
      const k = p.s + p.t; if (b.held.has(k)) continue;
      const q = p.qty / factor(p.s, now, 'live'); b.held.set(k, { s: p.s, q, t: p.t }); b.cash -= q * raw(p.s) * (1 + M.fee); seen.bought = (seen.bought || 0) + 1;
      if (Math.abs(p.entry / quote(p.s) - 1) > 2e-5) bad('alış fiyatı yanlış', `${p.s} ${p.entry} / ${quote(p.s)}`);
    }
    for (const k of b.held.keys()) if (!st.positions.some(p => p.s + p.t === k)) bad('hisse kayboldu', k);
    const real = b.cash + [...b.held.values()].reduce((a, h) => a + h.q * raw(h.s), 0), tol = M.start * 1e-3;
    // while Yahoo is half-way through recording a split, or shows a stray price, the last good price counts: allow the move since then
    for (const h of b.held.values()) if (now - X[h.s].gone > 13 * DAY) bad('borsadan çıkan hisse hâlâ defterde', h.s);
    const soft = [...b.held.values()].some(h => silent(id) || fail.charts.has(h.s) || X[h.s].gone || X[h.s].stray && now < X[h.s].stray.to + DAY && now >= X[h.s].stray.t || X[h.s].splits.some(e => now >= Math.min(e.live, e.hist) && now < Math.max(e.live, e.hist) + DAY));
    if (Math.abs(st.equity - real) > (soft ? real * 0.03 : tol)) bad('sermaye gerçek hisse sayısıyla tutmuyor', `${id} ${st.equity} / ${real.toFixed(2)}`);
    if (Math.abs(st.cash - b.cash) > M.start * 2e-5 + 0.02 * (seen.sold || 0) * 0.1 + 0.02) bad('nakit tutmuyor', `${id} ${st.cash.toFixed(4)} / ${b.cash.toFixed(4)}`);
    if (st.positions.length > ROTATION[id].top) bad('çok fazla hisse', id);
  }
}

// would the stock have been chosen without its bad news?
function wantedAnyway(id, now, s) { const b = served.get(s); served.set(s, false); const w = wanted(id, now).includes(s); served.set(s, b); return w; }

// ---- what happens to the held stocks, planned as the test goes
const plan = []; let expected = null, last = null; const gone = {}, splitN = {}, kinds = ['aynı anda', 'önce fiyat', 'önce geçmiş', 'hiç'];
function upset(S, t) {
  const day = mid(t), n = Math.round((day - mid(T0)) / DAY);
  for (const [id, M] of Object.entries(MARKETS)) {
    const st = S?.markets[id]; if (!st?.positions.length || wd(day + DAY) % 6 === 0) continue;
    // once per market: a selection falls into a week without a fifth of the charts; and a held stock leaves the exchange
    if (id === 'us' && !fail.long && st.nextRebal && st.nextRebal - t < 2 * DAY && n > 20) fail.long = { until: st.nextRebal + 6 * DAY, list: M.universe.filter((s, i) => i % 5 === 0 || s === [...st.positions].sort((a, b) => a.qty * a.mark - b.qty * b.mark)[0].s) };
    // a stock that is about to be chosen (or kept) gets bad news
    if (st.nextRebal && st.nextRebal - t < 3 * DAY && book[id].badFor !== st.nextRebal) { book[id].badFor = st.nextRebal; const s = MARKETS[id].universe.find(s => base(s) === st.plan[1 + n % 3]); if (s) bads.set(s, st.nextRebal + 4 * DAY); }
    if (!gone[id] && n >= (id === 'us' ? 75 : 40)) { const s = st.positions.at(-1).s; if (!X[s].splits.some(e => e.ex > t - 5 * DAY)) { X[s].gone = t; gone[id] = s; } }
    const pick = () => st.positions[Math.floor(R() * st.positions.length)].s, [, o] = OPEN[id], ex = day + DAY + o * HOUR, free = s => !X[s].gone && !X[s].splits.some(e => Math.abs(e.ex - ex) < 6 * DAY);
    if (n % 13 === (id === 'us' ? 5 : 9)) { const s = pick(); if (free(s)) { const n = splitN[id] = (splitN[id] || 0) + 1, k = n % (id === 'bist' ? 4 : 3), ratio = [2, 1.5, 10, 0.1, 3][Math.floor(R() * 5)], late = 5 * HOUR + Math.floor(R() * 3) * 24 * HOUR; X[s].splits.push({ ex, ratio, live: k === 2 ? ex + late : ex, hist: k === 3 ? Infinity : k === 1 ? ex + late : ex - (k === 2 ? 3 * HOUR : 0) }); plan.push([id, s, kinds[k], ratio]); } }
    if (R() < 0.1) { const s = pick(); if (free(s) && !X[s].divs.some(d => ex - d.t < 20 * DAY)) X[s].divs.push({ t: ex - (id === 'bist' ? 0.5 * HOUR : 0), amount: quote(s, ex) * (0.002 + 0.02 * R()) }); }
    if (R() < 0.05) { const s = pick(); if (free(s)) X[s].stray = { t: ex, to: ex + 4 * HOUR, by: R() < 0.5 ? 0.3 : 4, both: R() < 0.5 }; }
    if (R() < 0.05) { const s = pick(); (X[s].fix ||= {})[X[s].c[at(X[s], t).i].d] = 0.97 + 0.06 * R(); }      // one close is corrected afterwards
    // data gaps, more often right when a selection is due
    const due = st.nextRebal && st.nextRebal - ex < DAY && st.nextRebal - ex > -2 * DAY;
    if (R() < (due ? 0.7 : 0.03)) for (const s of M.universe) if (R() < 0.15) fail.charts.add(s);
  }
}
const { publicStocks } = process.env.KAYIT ? await import(pathToFileURL(join(lib, 'stocks/engine.js')).href) : {};
const save = (name, S) => { if (publicStocks) writeFileSync(join(process.env.KAYIT, `borsa_${name}.json`), JSON.stringify({ now: clock.now, state: publicStocks(S) })); };
let i = 0, waited = 0, longest = 0;
for (let day = mid(T0); day < T0 + days * DAY; day += DAY) {
  const n0 = Math.round((day - mid(T0)) / DAY);
  if (wd(day) % 6 === 0 || (day >= mid(pause.from) && day < mid(pause.to))) continue;
  // one held stock per market has no chart on the last day before the pause and at the first checks after it: that is two days, not twelve
  if (day === mid(pause.from) - DAY) pause.list = Object.values(last.markets).map(m => m.positions.find(p => !X[p.s].gone)?.s).filter(Boolean);
  if (day === mid(pause.from) - DAY || day === mid(pause.to)) for (const s of pause.list) fail.charts.add(s);
  // two checks a day while each market is open (live: every two hours); more on some days, so that numbers of checks and of days are not the same thing
  for (const h of n0 > 40 && n0 % 5 === 0 ? [7.2, 7.7, 8.7, 9.7, 10.7, 11.7, 12.7, 13.7, 15.7, 16.7, 17.7, 18.7, 19.7, 20.7] : [7.7, 12.7, 15.7, 20.7]) {
    clock.now = Math.max(clock.now + 1000, day + h * HOUR);
    if (h > 12 && day !== mid(pause.from) - DAY && fail.charts.size && R() < 0.5) fail.charts.clear();
    if (clock.now < fail.long?.until) for (const s of fail.long.list) fail.charts.add(s);
    expected = /^(?!)/; const parts = [...(Object.values(MARKETS).some(M => M.universe.filter(s => upsetNow(s)).length > 2) ? ['fiyatı alınamadı'] : []), ...(fail.long ? ['gündür fiyatı alınamıyor'] : []), ...Object.keys(X).filter(s => upsetNow(s)).map(s => s.replace('.IS', '') + ': \\d+ gündür fiyatı alınamıyor')];
    if (parts.length) expected = new RegExp(parts.join('|'));
    fail.mute = i % 9 === 4 ? [['bist'], ['us'], ['bist', 'us'], ['news']][Math.floor(i / 9) % 4] : []; const start = clock.now;
    const S = await runStocks({ source: 'test' }), sec = (clock.now - start) / 1000; if (!S) { bad('kontrol çalışmadı'); continue; } longest = Math.max(longest, sec); if (sec > 230) bad('kontrol sunucunun süresine sığmıyor', `${Math.round(sec)} sn, cevap vermeyen ${fail.mute}`);
    inspect(S); last = S; i++; if (i === 1) save('ilk', S); if (n0 >= days / 2 && !save.mid) { save.mid = 1; save('orta', S); }
    if (Object.values(S.markets).some(m => m.waitFrom)) waited++;
  }
  fail.charts.clear(); upset(last, clock.now);
}
save('son', last); rmSync(FILE, { force: true });
const logs = Object.values(last.markets).flatMap(m => m.log.map(l => l.type)), n = t => logs.filter(x => x === t).length;
console.log(`hisse: ${checks} kontrol, ${days} gün · ${seen.chosen} seçim, ${seen.bought} alış, ${seen.sold || 0} satış · bölünme ${plan.length} (${kinds.map(k => `${k} ${plan.filter(p => p[2] === k).length}`).join(', ')}) · temettü ${dividends.n} · veri beklenen kontrol ${waited} · eksik veriyle yapılan seçim ${seen.late || 0} · borsadan çıkan ${seen.gone || 0} · cevapsız istek ${seen.mute}, en uzun kontrol ${Math.round(longest)} sn · sermaye ${Object.values(last.markets).map(m => `${m.id} ${m.equity}`).join(', ')} · ${((realNow() - began) / 1000).toFixed(1)} sn`);
for (const [k, l] of Object.entries(faults)) console.log(`  HATA ${l.n}× ${k}\n        ${l.slice(0, V ? 8 : 2).join('\n        ')}`);
assert.equal(Object.keys(faults).length, 0, 'hisse testi geçmedi');
if (days >= 130) assert.ok(plan.length >= 6 && dividends.n >= 5 && waited > 0 && seen.sold > 3 && seen.late && seen.gone === 2 && seen.plans > 500 && seen.veto > 1 && seen.checked === seen.chosen && seen.amounts === seen.bought && seen.figures > 1000, 'test yeterince olay denemedi ' + JSON.stringify(seen));
console.log('hisse: tamam');
