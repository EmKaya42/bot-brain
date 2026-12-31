// Every single rule tried just below and just above its limit, with numbers worked out by hand (the random markets of motor.mjs rarely come that
// close): charts, entry plan, exits, lessons, write budget, basket, lab. Whole checks with prepared scenes: sahne.mjs · data sources: veri.mjs.
// Run: [V=1] [LIB=<another lib folder>] node scripts/test/birim.mjs [part of a name]
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import fs, { readFileSync } from 'node:fs';
import { clock, fakeTime, rng, run, MIN, HOUR, DAY } from './piyasa.mjs';
import { okunus } from './okunus.mjs';

process.env.LOCAL_STORE = '1';
const lib = resolve(process.env.LIB || join(import.meta.dirname, '../../lib')), part = f => import(pathToFileURL(join(lib, f)).href);
const T0 = Date.UTC(2026, 11, 20, 10, 0); fakeTime(T0); globalThis.fetch = async u => { throw new Error('no network in this test: ' + u); };
const { CONFIG: C } = await part('config.js'), { ema, rsi, macd, atr, readChart } = await part('indicators.js'), { swings, structure, trendLines, keyLevels, swingStop } = await part('levels.js');
const { confluence, planTrade, newPosition, stepPosition } = await part('strategy.js'), { learnFromClose, learnedGate, freshLearn, summary, entryContext } = await part('learn.js');
const { basketStep, basketTarget, universe, basketUpnl } = await part('basket.js'), { freshLab, labCoins, labStep, labSummary, LAB } = await part('lab.js'), { writesLeft, lastingNow, thinCurve } = await part('engine.js');

const near = (a, b, what = '', tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what} ${a}, olması gereken ${b}`);
const MAIN = { ...C.STRAT, ...C.MAIN_S };
// candles from closes: each opens at the close before it, the wicks go w further
const bars = (closes, { len = HOUR, w = 0.02, v = 1000 } = {}) => closes.map((c, i) => { const o = closes[i - 1] ?? c; return { t: T0 - (closes.length - i) * len, o, h: Math.max(o, c) + w, l: Math.min(o, c) - w, c, v }; });
const line = (from, to, n = 120) => Array.from({ length: n }, (_, i) => from + (to - from) * i / (n - 1));
const walk = (n, seed, vol = 0.01, drift = 0) => { const R = rng(seed), out = []; let c = 100; for (let i = 0; i < n; i++) { const o = c; c = o * Math.exp(drift + (R() + R() + R() - 1.5) * vol * 2); out.push({ t: T0 - (n - i) * HOUR, o, h: Math.max(o, c) * (1 + R() * vol / 2), l: Math.min(o, c) * (1 - R() * vol / 2), c, v: 1000 * (0.5 + R()) }); } return out; };

// ---- entry plan: a quiet market falls to 100 (or rises to 100); spikes at chosen candles make levels, structure and trend lines
const spikes = (dir, at = {}, w = 0.02) => { const k = bars(dir === 'SHORT' ? line(112, 100) : line(88, 100), { w }); for (const [i, [side, p]] of Object.entries(at)) k[i][side] = p; return k; };
const plan = (dir, at, { w, funding = 0, S = C.STRAT } = {}) => planTrade(dir, 100, spikes(dir, {}, 0.02), spikes(dir, at, w), S, { now: T0, funding });
const flip = at => Object.fromEntries(Object.entries(at).map(([i, [s, p]]) => [i, [s === 'l' ? 'h' : 'l', 200 - p]]));    // the same picture upside down
const both = (at, o, fn) => { fn(plan('SHORT', at, o), 'SHORT'); fn(plan('LONG', flip(at), { ...o, funding: -(o?.funding || 0) }), 'LONG'); };

const times = (k, f) => k.map(x => ({ ...x, o: x.o * f, h: x.h * f, l: x.l * f, c: x.c * f }));
const sample = i => { const d = i % 2 ? 1 : -1, k1 = walk(150, 1000 + i, 0.006, d * 0.0015 * (1 + i % 4)), k = walk(150, 5000 + i, 0.003, d * 0.0008); return { dir: d > 0 ? 'LONG' : 'SHORT', k1, k15: times(k, k1[149].c / k[149].c) }; };

// ---- a position with round numbers: entry 100, risk 2
const pos = (dir = 'SHORT', o = {}) => { const d = dir === 'LONG' ? 1 : -1; return { coin: 'AAA', dir, entry: 100, r: 2, sl: 100 - 2 * d, tp: 100 + 6 * d, qty: 1, qty0: 1, best: 100, be: false, partial: false, openedAt: T0, lastCheck: T0, ...o }; };
const bar = (dir, bad, good, c = 100) => (dir === 'SHORT' ? { t: T0, o: 100, h: 100 + bad, l: 100 - good, c } : { t: T0, o: 100, h: 100 + good, l: 100 - bad, c });   // bad / good: how far it went against / for the trade
const acts = (p, c, a = 1, S = MAIN) => stepPosition(p, c, a, S).map(x => [x.type, +x.price.toFixed(6)]);
const at = (dir, x) => (dir === 'SHORT' ? 100 - x : 100 + x);

// ---- lab: one candidate, and which books take it
const NORMAL = LAB.filter(v => v.kind !== 'dc').map(v => v.id), row = o => ({ coin: 'AAA', dir: 'SHORT', agree: 4, flow: 2, q: 6, news: 0, price: 100, vol: 1e8, vrank: 5, plan: { ok: true, stopDist: 2, atrS: 1 }, whale: o?.dir === 'LONG' ? 0.5 : -0.5, ...o });
const lstep = (lab, o = {}) => { labStep(lab, { now: clock.now, prices: { AAA: 100, BBB: 100 }, matrix: [], k5: () => null, rows: [], fng: 50, newsOf: () => 0, breadth: { LONG: 0.3, SHORT: 0.3 }, btcEr: 0.5, ...o }); return lab; };
const holds = lab => NORMAL.filter(id => lab.books[id].positions.length), refused = (lab, r, o) => { lstep(lab, { ...o, rows: [row(r)] }); return NORMAL.filter(id => !lab.books[id].positions.some(p => p.coin === (r?.coin || 'AAA'))); };
const no = (list, r, o, set) => { clock.now = o?.now || T0; const lab = freshLab(clock.now); set?.(lab); assert.deepEqual(refused(lab, r, o), typeof list === 'function' ? NORMAL.filter(list) : list, JSON.stringify([r, o])); return lab; };
const each = (lab, f) => { for (const id of NORMAL) f(lab.books[id], id); };
const risk = b => +(b.positions[0].r * b.positions[0].qty0 / 1000 * 100).toFixed(5);          // in % of 1,000 $
const five = (...hl) => coin => (coin === 'AAA' ? hl.map(([h, l, o = 100], i) => ({ t: T0 + i * 5 * MIN, o, h, l, c: (h + l) / 2 })) : null);

// ---- basket: 40 coins with 100 daily candles, buyers and sellers included; the last closed day is yesterday
const DAY0 = Math.floor(T0 / DAY) * DAY - DAY;
const coinDays = (seed, { vol = 0.04, v = 1e7, days = 100, drift = 0 } = {}) => { const R = rng(seed), out = []; let c = 10; for (let i = days - 1; i >= 0; i--) { c *= Math.exp(drift + (R() + R() + R() - 1.5) * vol * 2); const x = v * (0.8 + 0.4 * R()), s = 0.4 + 0.2 * R(); out.push({ t: DAY0 - i * DAY, c, v: x, b: x * s, s: x * (1 - s), done: true }); } return out; };
const market = (n = 40) => Object.fromEntries(Array.from({ length: n }, (_, i) => ['C' + String(i).padStart(2, '0'), coinDays(100 + i, { v: 1e7 * (1 + i / 10) })]));
const account = () => ({ balance: 1000, positions: [], stats: { feesPaid: 0 } });
const lastPx = K => Object.fromEntries(Object.entries(K).map(([c, k]) => [c, k[k.length - 1].c]));
async function bstep(st, K, o = {}) {
  const said = [], asked = [], flows = [], minuted = [], prices = o.prices || lastPx(K), shy = (list, seen, c) => { if (list?.includes(c) && seen.filter(x => x === c).length === 1) throw new Error('ilk seferde okunamadı'); };
  const src = { daily: async c => { asked.push(c); shy(o.onceDaily, asked, c); if (!K[c] || o.noCandles?.includes(c)) throw new Error('okunamadı'); return (o.oldCandles?.includes(c) ? K[c].slice(0, -1) : K[c]).map(({ b, s, ...x }) => x); }, taker: async c => { flows.push(c); shy(o.onceTaker, flows, c); if (o.noTaker?.includes(c)) throw new Error('okunamadı'); return K[c].map(x => ({ t: x.t, b: x.b, s: x.s })).slice(-20).map(x => (o.taker ? o.taker(c, x) : x)).filter(Boolean); }, funding: async (c, since) => { if (o.noFunding?.includes(c)) throw new Error('okunamadı'); return [...(o.funding || []), ...(o.unpaid?.includes(c) ? [] : [{ t: Math.floor(clock.now / DAY) * DAY, r: 0 }])].filter(f => f.t > since && (!f.c || f.c === c)); } };
  if (o.minutes) src.minutes = async (c, since) => { minuted.push([c, since]); return { k: o.minutes(c), len: MIN }; }; else delete st.basket?.wait;   // a scene about something else: the orders of the last setting are long settled
  const done = await basketStep(st, { now: clock.now, prices, coins: Object.keys(K), log: (t, c, m) => said.push([c, m]), runJobs: async (l, f) => { if (o.jobs != null && o.jobs-- <= 0) return false; await Promise.all(l.map(f)); return true; }, src });
  return { done, said, asked, flows, minuted, prices };
}
const opened = async (K = market(), o) => { clock.now = T0; const st = account(); await bstep(st, K, o); return { st, K, b: st.basket, px: lastPx(K) }; };
const total = (st, prices) => st.balance + basketUpnl(st.basket, prices);
const nextDay = (K, move = () => 1) => { for (const [i, k] of Object.values(K).entries()) { const x = k[k.length - 1]; k.push({ ...x, t: x.t + DAY, c: x.c * move(i) }); } };

const tests = {
  'yazı: sayıdan sonra gelen ek okunduğu gibi, sunucuda ve sayfada': async () => {
    const { ek } = await part('yazi.js'), page = new Function(readFileSync(join(import.meta.dirname, '../../public/index.html'), 'utf8').match(/^const ek = [^]*?; };$/m)[0] + ' return ek;')();
    assert.deepEqual([0, 6, 10, 50, 100, 1000, 2.4, 1.35, 32.5, '10.0'].map(okunus), ["'ı", "'sı", "'u", "'si", "'ü", "'i", "'ü", "'i", "'i", "'u"], 'okunuş');
    for (let n = 0; n <= 2100; n++) for (const x of [n, n / 10, -n, (n / 10).toFixed(1)]) for (const f of [ek, page]) assert.equal(f(x), okunus(x), `${f === ek ? 'sunucu' : 'sayfa'}: ${x}`);
    for (const x of [0.1125, 2.05, 7.5, '2.50', 99.99]) for (const f of [ek, page]) assert.equal(f(x), okunus(x), String(x)); },
  // ==== charts
  'sermaye eğrisi: son 3 gün bütün, eskilerin en düşük ve en yüksek noktaları, ilk nokta hep kalır': () => {
    const now = Date.UTC(2026, 11, 26), six = 6 * HOUR, b = Math.floor((now - 5 * DAY) / six) * six, d = Math.floor((now - 40 * DAY) / DAY) * DAY, t = Math.floor((now - 130 * DAY) / (3 * DAY)) * 3 * DAY;
    const of = c => thinCurve(c, now).map(([, v]) => v), start = [t - DAY, 1000];
    assert.deepEqual(of([start, [b, 5], [b + HOUR, 7], [b + 2 * HOUR, 3], [b + 3 * HOUR, 4], [b + six - 1, 6], [b + six, 6.5]]), [1000, 7, 3, 6.5], '6 saat'); assert.deepEqual(of([start, [b, 5], [b + HOUR, 5], [b + 2 * HOUR, 5]]), [1000, 5], 'düz çizgi: bir nokta');
    assert.deepEqual(of([start, [d, 5], [d + 7 * HOUR, 7], [d + 14 * HOUR, 3], [d + DAY - 1, 4], [d + DAY, 6]]), [1000, 7, 3, 6], 'gün'); assert.deepEqual(of([start, [t, 5], [t + DAY, 7], [t + 2 * DAY, 3], [t + 3 * DAY - 1, 4], [t + 3 * DAY, 6]]), [1000, 7, 3, 6], '3 gün');
    // three rising points in one span: while the last of them is exactly 3 (30, 120) days old it still counts as younger and all three stay; a millisecond later the middle one goes
    for (const [age, w] of [[3 * DAY, six], [30 * DAY, DAY], [120 * DAY, 3 * DAY]]) { const x = Math.floor((now - age) / w) * w + w / 2, left = at => thinCurve([[x - 200 * DAY, 1000], [x, 5], [x + 1, 6], [x + 2, 7]], at).map(([, v]) => v); assert.deepEqual(left(x + 2 + age), [1000, 5, 6, 7], `${age / DAY} gün`); assert.deepEqual(left(x + 3 + age), [1000, 5, 7], `${age / DAY} günden eski`); }
    // 200 days of checks, thinned at every one of them as in the bot: never long, in order, and every finished span still has its lowest and highest point
    const R = rng(11), all = [], step = 15 * MIN; let c = [], v = 1000; const from = now - 200 * DAY; for (let i = 0; i <= 200 * 96; i++) { v = +(v * (1 + (R() - 0.5) * 0.004)).toFixed(2); const p = [from + i * step, v]; all.push(p); c = thinCurve([...c, p], p[0]); if (c.length > 900) assert.fail(`${c.length} nokta`); }
    assert.deepEqual(c[0], all[0]); assert.ok(c.every((p, i) => !i || p[0] > c[i - 1][0]), 'sıra'); assert.deepEqual(c.filter(p => now - p[0] <= 3 * DAY), all.filter(p => now - p[0] <= 3 * DAY)); let spans = 0;
    for (const [w, a, z] of [[six, 3, 30], [DAY, 30, 120], [3 * DAY, 120, 200]]) for (let x = Math.ceil((now - z * DAY) / w) * w; x + w < now - a * DAY; x += w) { const full = all.filter(p => p[0] >= x && p[0] < x + w), kept = c.filter(p => p[0] >= x && p[0] < x + w), lo = full.reduce((m, p) => (p[1] < m[1] ? p : m)), hi = full.reduce((m, p) => (p[1] > m[1] ? p : m)); spans++; assert.deepEqual(kept.filter(p => p !== all[0] && p[0] !== all[0][0]), [lo, hi].sort((p, q) => p[0] - q[0]), `${w / HOUR} saatlik dilim`); }
    assert.ok(spans > 200, `${spans} dilim`); assert.equal(thinCurve(Array.from({ length: 1300 }, (_, i) => [now - 1300 + i, i]), now).length, 1200); assert.deepEqual(thinCurve([], now), []);
  },
  'RSI: bilinen örnek (StockCharts, 14 gün)': () => {
    const c = [44.3389, 44.0902, 44.1497, 43.6124, 44.3278, 44.8264, 45.0955, 45.4245, 45.8433, 46.0826, 45.8931, 46.0328, 45.614, 46.282, 46.282, 46.0028, 46.0328, 46.4116, 46.2222, 45.6439, 46.2122, 46.2521, 45.7137, 46.4515, 45.7835, 45.3548, 44.0288, 44.1783, 44.2181, 44.5672, 43.4205, 42.6628, 43.1314];
    const want = [66.32, 66.55, 69.41, 66.36, 57.97, 62.93, 63.26, 56.06, 62.38, 54.71, 50.42, 39.99, 41.46, 41.87, 45.46, 37.3, 33.08, 37.77], r = rsi(c);
    want.forEach((x, i) => near(r[15 + i], x, `RSI ${i}`, 0.0005)); },
  'EMA, MACD ve ATR: kapalı formüller': () => {
    const e = ema([0, ...Array(9).fill(1)], 4); near(e[9], 1 - 0.6 ** 9, 'EMA');                                  // a step from 0 to 1
    const m = macd(line(0, 999, 1000)); near(m.line[999], 7, 'MACD', 1e-6); near(m.sig[999], 7, 'MACD sinyal', 1e-6);   // a straight line: the lags are 12.5 and 5.5
    const k = bars(Array(60).fill(100), { w: 1 }); near(atr(k), 2, 'ATR'); k[59].h = 109; near(atr(k), 2 + 8 / 14, 'ATR'); k[59].h = 101; k[59].o = k[59].c = 90; k[59].l = 90; k[59].h = 91; near(atr(k), 2 + 8 / 14, 'ATR boşluk'); },
  'grafik okuma: 400 örnekte 24 Aralık 2026 ile aynı sonuç': () => {
    const n = { LONG: 0, SHORT: 0, NEUTRAL: 0 }; let score = 0, r = 0, dirs = '';
    for (let i = 0; i < 400; i++) { const x = readChart(walk(150, i, 0.004 + i % 7 * 0.002, (i % 5 - 2) * 0.0006)); n[x.vote]++; score += x.score * (i % 3 + 1); r += x.rsi; if (i < 40) dirs += x.vote[0]; }
    assert.deepEqual([n, +score.toFixed(1), +r.toFixed(1), dirs], GOLD.charts);
    assert.equal(readChart(walk(59, 1)).vote, 'NEUTRAL'); },
  'grafik okuma ikinci kez, kapalı formüllerle: 6.000 grafik (durgun, dik, çok ucuz, çok pahalı, hacimsiz)': () => {
    // a mean that forgets: the first value (or the mean of the first `first` values) and then every later one with weight a
    const fading = (x, a, first = 1) => { let y = x.slice(0, first).reduce((s, v) => s + v, 0) / first * (1 - a) ** (x.length - first); for (let i = first; i < x.length; i++) y += x[i] * a * (1 - a) ** (x.length - 1 - i); return y; };
    const EMA = (x, p) => fading(x, 2 / (p + 1)), moves = c => c.slice(1).map((x, i) => x - c[i]), seen = {}, note = k => { seen[k] = (seen[k] || 0) + 1; };
    const RSI = c => { const m = moves(c), up = fading(m.map(x => Math.max(x, 0)), 1 / 14, 14), down = fading(m.map(x => Math.max(-x, 0)), 1 / 14, 14); return up + down ? 100 * up / (up + down) : 50; };
    const HIST = c => { const line = c.map((_, i) => EMA(c.slice(0, i + 1), 12) - EMA(c.slice(0, i + 1), 26)); return [line.at(-1) - EMA(line, 9), line.at(-2) - EMA(line.slice(0, -1), 9)]; };
    const R = rng(77), LENGTHS = [60, 61, 75, 150], SCALE = [1e-7, 1, 1e5];
    for (let i = 0; i < 6000; i++) {
      const vol = 10 ** (-4.3 + 2.6 * R()), drift = vol * (R() - 0.5) * (i % 3 ? 0.8 : 4), v0 = 10 ** (-3 + 9 * R()), still = i % 500 === 499, k = walk(LENGTHS[i % 4], 9000 + i, still ? 0 : vol, still ? 0 : drift).map(x => ({ ...x, ...times([x], SCALE[i % 3])[0], v: v0 * (0.5 + R()) })), last = k.at(-1);
      if (i % 11 === 0) last.o = last.c; if (i % 5 === 0) last.v *= 1.4;
      const c = k.map(x => x.c), e20 = EMA(c, 20), e50 = EMA(c, 50), was = EMA(c.slice(0, -5), 50), slope = e50 / was - 1, [h, hp] = HIST(c), r = RSI(c), many = last.v / (k.slice(-21, -1).reduce((a, x) => a + x.v, 0) / 20), px = last.c;
      const parts = { ort: px > e20 && e20 > e50 ? 1 : px < e20 && e20 < e50 ? -1 : 0, eğim: slope > 0.0005 ? 0.5 : slope < -0.0005 ? -0.5 : 0, macd: h > 0 && h >= hp ? 1 : h < 0 && h <= hp ? -1 : 0, rsi: r >= 52 && r <= 72 ? 1 : r >= 28 && r <= 48 ? -1 : r > 78 ? -0.5 : r < 22 ? 0.5 : 0, hacim: many > 1.3 ? (px >= last.o ? 0.5 : -0.5) : 0 };
      if (still) Object.assign(parts, { ort: 0, macd: 0 });                                                        // nothing moves: only rounding noise is left
      if ([h, h - hp, r - 52, r - 72, r - 48, r - 28, r - 78, r - 22].some(x => Math.abs(x) < 1e-9 * (Math.abs(x) > 1 ? 1 : Math.min(1, px))) && !still) continue;   // exactly on a limit either answer will do
      const score = Object.values(parts).reduce((a, x) => a + x, 0), x = readChart(k); for (const [n, y] of Object.entries(parts)) note(n + y);
      assert.deepEqual([x.score, x.vote], [score, score >= 2 ? 'LONG' : score <= -2 ? 'SHORT' : 'NEUTRAL'], `${i}: ${JSON.stringify(parts)} ${x.notes}`); near(x.rsi, r, `${i} RSI`, 0.051 / Math.max(1, r)); near(rsi(c).at(-1), r, `${i} RSI`, 1e-6);
      const tr = k.slice(1).map((y, j) => Math.max(y.h, c[j]) - Math.min(y.l, c[j])); near(atr(k), fading(tr, 1 / 14, 14), `${i} ATR`, 1e-6);
      if (!still && Math.abs(slope) < 0.0006 && Math.abs(slope) > 0.0004) note('eğim sınırda'); note(x.vote);
    }
    const all = ['ort1', 'ort-1', 'ort0', 'eğim0.5', 'eğim-0.5', 'eğim0', 'macd1', 'macd-1', 'macd0', 'rsi1', 'rsi-1', 'rsi0', 'rsi0.5', 'rsi-0.5', 'hacim0', 'hacim0.5', 'hacim-0.5', 'eğim sınırda', 'LONG', 'SHORT', 'NEUTRAL']; assert.deepEqual(all.filter(n => !(seen[n] >= 60)), [], JSON.stringify(seen));
    const few = readChart(walk(59, 1, 0.01, 0.01)); assert.deepEqual(few, { vote: 'NEUTRAL', score: 0, rsi: 50, notes: ['not enough candles'] }); assert.notDeepEqual(readChart(walk(60, 1, 0.01, 0.01)).notes, few.notes); assert.equal(rsi(line(1, 60, 60)).at(-1), 100); },
  'tepe, dip, seviye, yapı ve çizgiler ikinci kez: 3.000 grafik, yarısında fiyat adımı kaba (eşit tepeler)': () => {
    const R = rng(78), seen = {}, note = k => { seen[k] = (seen[k] || 0) + 1; }, top = (l, n, d) => l.slice(-n)[d];
    for (let i = 0; i < 3000; i++) {
      const step = i % 2 ? 0.5 : 0, f = x => (step ? Math.round(x / step) * step : x), n = 30 + Math.floor(130 * R()), k = walk(n, 20000 + i, 0.002 + 0.012 * R(), (R() - 0.5) * 0.002).map(x => ({ ...x, o: f(x.o), h: f(x.h), l: f(x.l), c: f(x.c) })), px = k.at(-1).c, a = atr(k);
      // a peak is higher than the w candles before it and not lower than the w after it: of equal ones the first counts
      const ends = (w, key, s) => k.flatMap((x, j) => (j >= w && j + w < n && s * x[key] > Math.max(...k.slice(j - w, j).map(y => s * y[key])) && s * x[key] >= Math.max(...k.slice(j + 1, j + w + 1).map(y => s * y[key])) ? [{ i: j, p: x[key], t: x.t }] : []));
      for (const w of [2, 3]) assert.deepEqual(swings(k, w), { highs: ends(w, 'h', 1), lows: ends(w, 'l', -1) }, `${i} tepe ve dip`);
      const H = ends(3, 'h', 1), L = ends(3, 'l', -1), up = (l, s) => l.length > 1 && s * top(l, 2, 1).p > s * top(l, 2, 0).p, way = up(H, 1) && up(L, 1) ? 'up' : up(H, -1) && up(L, -1) ? 'down' : 'range'; assert.equal(structure(k), way, `${i} yapı`); note(way); if (H.length > 1 && top(H, 2, 0).p === top(H, 2, 1).p) note('eşit tepe');
      const at = l => { const [x, y] = l.slice(-2), slope = (y.p - x.p) / (y.i - x.i); return x.p + slope * (n - 1 - x.i); }, lines = trendLines(k); assert.deepEqual(Object.keys(lines), [...(up(L, 1) ? ['up'] : []), ...(up(H, -1) ? ['down'] : [])], `${i} çizgiler`); if (lines.up) near(lines.up, at(L), `${i} alttaki çizgi`); if (lines.down) near(lines.down, at(H), `${i} üstteki çizgi`);
      // levels from the last `back` candles: peaks and lows no further than 0.6 ATR from the next one belong together
      const back = [40, 96, 120][i % 3], from = Math.max(0, n - back), seg = k.slice(-back), P = ['h', 'l'].flatMap(key => ends(3, key, key === 'h' ? 1 : -1).filter(x => x.i - from >= 3).map(x => x.p)).sort((x, y) => x - y);
      if (P.some((x, j) => j && Math.abs(x - P[j - 1] - 0.6 * a) < 1e-9)) continue; const groups = []; P.forEach((x, j) => { if (j && x - P[j - 1] < 0.6 * a) groups.at(-1).push(x); else groups.push([x]); });
      const want = groups.map(g => ({ p: g.reduce((s, x) => s + x, 0) / g.length, n: g.length })), got = keyLevels(k, a, px, { lookback: back }), below = want.filter(l => l.p < px).at(-1) || null, above = want.filter(l => l.p > px)[0] || null; assert.equal(seg.length, n - from);
      assert.deepEqual(got.levels.map(l => l.n), want.map(l => l.n), `${i} seviyeler`); got.levels.forEach((l, j) => near(l.p, want[j].p, `${i} seviye`)); if (want.some(l => l.p === px)) note('tam seviyede'); else if (want.some(l => Math.abs(l.p - px) < 1e-9)) continue; for (const [x, y] of [[got.support, below], [got.resistance, above]]) { assert.equal(!x, !y, `${i} destek/direnç`); if (x) { near(x.p, y.p); assert.equal(x.n, y.n); note(x.n > 1 ? 'birleşen' : 'tek'); } }
      // where the stop belongs: the nearest peak above (low below) among the last 24 or 12 candles
      for (const b of [12, 24]) { const near2 = (key, s) => ends(2, key, s).filter(x => x.i >= n - b && s * x.p > s * px).map(x => x.p).sort((x, y) => s * (x - y))[0] ?? null; assert.deepEqual([swingStop(k, 'SHORT', px, { lookback: b }), swingStop(k, 'LONG', px, { lookback: b })], [near2('h', 1), near2('l', -1)], `${i} stop yeri`); note(near2('h', 1) ? 'tepe var' : 'tepe yok'); }
    }
    assert.deepEqual(['up', 'down', 'range', 'eşit tepe', 'birleşen', 'tek', 'tepe var', 'tepe yok', 'tam seviyede'].filter(x => !(seen[x] >= 100)), [], JSON.stringify(seen)); },
  'yön: en az 3 grafik, ters grafik yok, 1s ve 4s şart': () => {
    const v = { L: 'LONG', S: 'SHORT', N: 'NEUTRAL' }, dir = s => confluence(Object.fromEntries(C.TFS.map((tf, i) => [tf, { vote: v[s[i]] }]))).dir;    // 5m 15m 1H 4H
    for (const [s, d] of Object.entries({ SSSS: 'SHORT', NSSS: 'SHORT', SNSS: 'SHORT', SSNS: null, SSSN: null, NNSS: null, LSSS: null, SLSS: null, SSSL: null, SSLS: null, LLLL: 'LONG', NLLL: 'LONG', LNLL: 'LONG', LLNL: null, LLLN: null, SLLL: null, NNNN: null })) assert.equal(dir(s), d, s); },

  // ==== entry plan
  'stop en az %1, en çok %4 uzakta': () => {
    both({}, {}, p => { assert.ok(p.ok); near(p.stopDist, 1, 'en yakın'); }); both({}, { w: 3 }, p => { assert.ok(p.ok); near(p.stopDist, 4, 'en uzak'); }); },
  'stop son dip/tepenin 0.2 ATR ötesinde, 1.2–3 ATR arası': () => {
    const a = (at, w) => atr(spikes('SHORT', at, w).slice(-60)), A = { 112: ['h', 102] }, far = { 112: ['h', 109] }, close = { 117: ['h', 101.05] };
    both(A, { w: 0.5 }, p => { near(p.stopDist, 2 + 0.2 * a(A, 0.5), 'tepe'); assert.equal(p.stopWhy, 'dip/tepe'); near(p.atrS, a(A, 0.5), 'ATR'); });
    both(far, {}, p => near(p.stopDist, 3 * a(far, 0.02), 'en çok 3 ATR')); both(close, { w: 0.5 }, p => near(p.stopDist, 1.2 * a(close, 0.5), 'en az 1.2 ATR'));
    both({ 100: ['h', 103] }, { w: 0.5 }, p => { assert.equal(p.stopWhy, 'ATR'); near(p.stopDist, 1.5 * a({ 100: ['h', 103] }, 0.5), 'yakında tepe yok'); }); },
  'destek ya da dirence en az 2R yer': () => {
    both({ 40: ['l', 98.01] }, {}, p => { assert.equal(p.ok, false); assert.match(p.reason, /çok yakın/); }); both({ 40: ['l', 97.99] }, {}, p => { assert.ok(p.ok, p.reason); assert.equal(p.info.roomR, 2.01); });
    both({ 20: ['l', 95], 50: ['l', 96] }, {}, p => assert.match(p.reason, /çok yakın.*1\.7R/)); both({ 20: ['l', 94.1], 50: ['l', 95] }, {}, p => assert.ok(p.ok, p.reason)); },     // the line through two rising lows counts, too
  '1 saatlik yapı ters ise işlem yok': () => {
    const up = { 20: ['h', 115], 35: ['l', 90], 50: ['h', 116], 55: ['l', 91] }, mixed = { ...up, 50: ['h', 114] };
    both(up, {}, p => { assert.equal(p.ok, false); assert.match(p.reason, /trende karşı/); }); both(mixed, {}, p => assert.ok(p.ok, p.reason)); },
  'fonlama kalabalığı: SHORT için −%0.01 altı, LONG için +%0.01 üstü': () => {
    both({}, { funding: -0.000101 }, p => { assert.equal(p.ok, false); assert.match(p.reason, /fonlama/); }); both({}, { funding: -0.0001 }, p => assert.ok(p.ok)); both({}, { funding: 0.001 }, p => assert.ok(p.ok)); },
  'giriş planı: 300 örnekte 24 Aralık 2026 ile aynı sonuç': () => {
    const n = {}; let stop = 0, room = 0;
    for (let i = 0; i < 300; i++) { const { dir, k1, k15 } = sample(i), p = planTrade(dir, k1[149].c, k15, k1, C.STRAT, { now: T0, funding: 0 }), why = p.ok ? 'tamam' : p.reason.split(' ')[0]; n[why] = (n[why] || 0) + 1; if (p.ok) stop += p.stopDist / k1[149].c; room += Math.min(p.info.roomR ?? 9, 9); }
    assert.deepEqual([n, +stop.toFixed(5), +room.toFixed(2)], GOLD.plans); },
  'bakılan süre: ATR 60 mum, seviyeler ve yapı 120 saat, 15 dakikalık seviyeler 96 mum': () => {
    const { dir, k1, k15 } = sample(1), i = planTrade(dir, k1[149].c, k15, k1).info, wilder = k => { let a = 0; for (let j = 1; j < k.length; j++) { const r = Math.max(k[j].h, k[j - 1].c) - Math.min(k[j].l, k[j - 1].c); a = j <= 14 ? a + r / 14 : (a * 13 + r) / 14; } return a; };
    near(i.atrS, wilder(k1.slice(90)), 'ATR 1s', 1e-12); near(i.atr15, wilder(k15.slice(90)), 'ATR 15dk', 1e-12); assert.ok(Math.abs(i.atrS / wilder(k1.slice(89)) - 1) > 1e-9);
    // 150 candles; a low three candles inside the window counts, one candle earlier it does not
    const quiet = () => bars(line(115, 100, 150)), low = (k, at) => { for (const [j, p] of Object.entries(at)) k[j].l = p; return k; }, go = (h, q) => planTrade('SHORT', 100, low(quiet(), q), low(quiet(), h), C.STRAT, { now: T0 });
    assert.deepEqual([go({ 33: 98.5 }, {}).ok, go({ 32: 98.5 }, {}).ok], [false, true], '1s seviye'); assert.deepEqual([go({}, { 57: 98.5 }).ok, go({}, { 56: 98.5 }).ok], [false, true], '15dk seviye');
    assert.deepEqual([go({ 33: 94, 90: 96.1 }, {}).ok, go({ 32: 94, 90: 96.1 }, {}).ok], [false, true], 'çizgi');
    const rise = at => { const k = quiet(); k[at].h = 120; k[40].l = 90; k[60].h = 121; k[70].l = 91; return planTrade('SHORT', 100, quiet(), k, C.STRAT, { now: T0 }); }; assert.match(rise(33).reason, /trende karşı/); assert.ok(rise(32).ok, 'yapı'); },
  'fiyatın büyüklüğü hiçbir kuralı değiştirmez (0,0001 $ da olsa 100.000 $ da)': () => {        // powers of two: the same digits, only smaller or larger
    for (const f of [2 ** -20, 2 ** 10]) for (let i = 0; i < 300; i++) {
      const { dir, k1, k15 } = sample(i), price = k1[149].c, a = planTrade(dir, price, k15, k1, C.STRAT, { now: T0, funding: 0 }), b = planTrade(dir, price * f, times(k15, f), times(k1, f), C.STRAT, { now: T0, funding: 0 }), back = x => (x == null ? x : x / f), I = b.info, n = r => r?.replace(/\(\S+ ·/, '(');
      assert.deepEqual({ ...b, reason: n(b.reason), ...(b.ok ? { stopDist: b.stopDist / f, atrS: b.atrS / f } : {}), info: { ...I, atr15: I.atr15 / f, atrS: I.atrS / f, support: back(I.support), resistance: back(I.resistance), lineUp: back(I.lineUp), lineDown: back(I.lineDown) } }, { ...a, reason: n(a.reason) }, `${i} × ${f}`);
      // the way out: three days of candles, moved by hand to the position's side in every third example
      const k = walk(200, 9000 + i, 0.004, (i % 3 - 1) * 0.0004), open = m => newPosition({ coin: 'A', dir, price: k[0].o * m, stopDist: k[0].o * m * 0.012, equity: 1000, risk: 0.002, now: T0, S: MAIN }), p = open(1), q = open(f), said = (x, c, m) => stepPosition(x, m === 1 ? c : times([c], m)[0], k[0].o * m * 0.004, i % 2 ? MAIN : { ...MAIN, pyr: 0.5 }).map(y => [y.type, y.price / m, y.frac, y.why]);
      for (const c of k) { const x = said(p, c, 1), y = said(q, c, f); assert.deepEqual(y, x, `çıkış ${i} × ${f}`); if (x.some(z => z[0] === 'close')) break; }
    }
    // one candle through +1R and the target, in a coin of 0.0001 $: half of it was sold at +1R there, too
    for (const d of ['SHORT', 'LONG']) { const f = 1e-6, p = pos(d); for (const x of ['entry', 'r', 'sl', 'tp', 'best']) p[x] *= f; assert.deepEqual(stepPosition(p, times([bar(d, 1.99, 6.5)], f)[0], f, MAIN).map(x => x.type), ['partial', 'close']); }
    // the line through two rising lows is a wall for a cheap coin, too
    const f = 1e-6, wall = { 20: ['l', 95], 50: ['l', 96] }; assert.match(planTrade('SHORT', 100 * f, times(spikes('SHORT'), f), times(spikes('SHORT', wall), f), C.STRAT, { now: T0 }).reason, /desteğe çok yakın .*1\.7R/); },
  'gerekçe yazıları': () => {
    assert.equal(plan('SHORT', {}, { funding: -0.000123 }).reason, 'fonlama aşırı (-0.0123%) · SHORT tarafı kalabalık'); assert.equal(plan('SHORT', { 40: ['l', 98.5] }).reason, 'desteğe çok yakın (98.5000 · 1.5R yer var, 2R gerekli)');
    assert.equal(plan('SHORT', { 20: ['h', 115], 35: ['l', 90], 50: ['h', 116], 55: ['l', 91] }).reason, '1s yapı yükselen (tepe ve dipler yükseliyor) · trende karşı işlem yok'); assert.equal(plan('LONG', flip({ 20: ['h', 115], 35: ['l', 90], 50: ['h', 116], 55: ['l', 91] })).reason, '1s yapı düşen (tepe ve dipler alçalıyor) · trende karşı işlem yok');
    assert.deepEqual(stepPosition(pos(), bar('SHORT', 0, 2), 5, MAIN).map(x => x.why), ["+1R · pozisyonun %50'si kârla kapatıldı", "stop +0.2R'ye çekildi (kâr kilitlendi)"]); },
  'işlem büyüklüğü: riskten, en çok sermayenin 3 katı': () => {
    const a = newPosition({ coin: 'A', dir: 'SHORT', price: 100, stopDist: 2, equity: 1000, risk: 0.00175, now: T0 }), b = newPosition({ coin: 'A', dir: 'LONG', price: 100, stopDist: 0.5, equity: 1000, risk: 0.02, now: T0 });
    near(a.qty, 0.875); near(a.entry, 100 * (1 - C.SLIP)); near(a.sl, a.entry + 2); near(a.tp, a.entry - 6); near(b.qty * b.entry, 3000); near(b.entry, 100 * (1 + C.SLIP)); near(b.sl, b.entry - 0.5); assert.equal(a.lastCheck, T0); },

  // ==== exits
  'aynı mumda hem stop hem hedef: stop sayılır': () => { for (const d of ['SHORT', 'LONG']) assert.deepEqual(acts(pos(d), bar(d, 2, 6)), [['close', at(d, -2)]]); },
  'stop tam fiyatında, bir tık önce değil': () => { for (const d of ['SHORT', 'LONG']) { assert.deepEqual(acts(pos(d), bar(d, 1.99, 0)), []); assert.deepEqual(acts(pos(d), bar(d, 2, 0)), [['close', at(d, -2)]]); const h = { be: true, partial: true }; assert.deepEqual(acts(pos(d, h), bar(d, 1.99, 6)), [['close', at(d, 6)]]); assert.equal(stepPosition(pos(d, h), bar(d, 1.99, 6), 1, MAIN)[0].why, 'kâr al 3R'); } },
  'bir mum +1R ile hedefi birlikte geçerse: yarısı yine +1R\'den satılmıştır': () => { for (const d of ['SHORT', 'LONG']) {   // until 24 Dec 2026 all of it was booked at the target
    assert.deepEqual(acts(pos(d), bar(d, 1.99, 6.5)), [['partial', at(d, 2)], ['close', at(d, 6)]]); assert.deepEqual(acts(pos(d), bar(d, 1.99, 6.5), 1, { ...MAIN, partialFrac: 0 }), [['close', at(d, 6)]]);
    assert.deepEqual(acts(pos(d), bar(d, 1.99, 6.5), 1, { ...MAIN, pyr: 0.5 }), [['add', at(d, 2)], ['close', at(d, 6)]]); assert.deepEqual(acts(pos(d, { tp: at(d, 1.5) }), bar(d, 1.99, 6.5)), [['close', at(d, 1.5)]], 'hedef +1R\'den önce'); } },
  '+1R: yarısı satılır, stop +0.2R, bir kez': () => { for (const d of ['SHORT', 'LONG']) {
    assert.deepEqual(acts(pos(d), bar(d, 0, 1.99)), []); const p = pos(d); assert.deepEqual(acts(p, bar(d, 0, 2), 5), [['partial', at(d, 2)], ['move', at(d, 0.4)]]); near(p.sl, at(d, 0.4)); assert.ok(p.be && p.partial); assert.deepEqual(acts(p, bar(d, -1, 2.5), 5), []);
    const s = stepPosition(p, bar(d, -0.4, 1), 5, MAIN); assert.equal(s[0].why, 'kâr koruma stopu çalıştı'); near(s[0].price, at(d, 0.4)); } },
  'iz süren stop: en iyi fiyatın 1.5 ATR gerisi, 0.1R\'den küçük adım yok, geri gitmez': () => { for (const d of ['SHORT', 'LONG']) {
    const p = pos(d, { be: true, partial: true, sl: at(d, 0.4), best: at(d, 2) }); assert.deepEqual(acts(p, bar(d, -1, 2.09)), []); assert.deepEqual(acts(p, bar(d, -1, 2.11)), [['trail', at(d, 0.61)]]); assert.deepEqual(acts(p, bar(d, -1, 2.3)), []); assert.deepEqual(acts(p, bar(d, -2, 4)), [['trail', at(d, 2.5)]]); assert.deepEqual(acts(p, bar(d, -3, 3.5)), []);
    assert.deepEqual(acts(p, bar(d, -2.5, 3)), [['close', at(d, 2.5)]]); assert.equal(stepPosition(p, bar(d, -2.5, 3), 1, MAIN)[0].why, 'iz süren stop çalıştı'); } },

  // ==== lessons
  'tam stop (≤ −0.8R): 6 saat daha sıkı şart, iki tanesi üst üste: yarı risk': () => {
    const L = freshLearn(), close = (R, coin = 'AAA') => learnFromClose(L, { coin, dir: 'SHORT', R, pnl: R, why: 'x', closedAt: T0, ctx: { v: 2, agree: 3, flow: 0, fng: 50, h4: 'with' } });
    close(-0.79); assert.equal(L.rules['AAA:SHORT'], undefined); close(-0.8); assert.equal(L.rules['AAA:SHORT'].until, T0 + 6 * HOUR); assert.equal(L.riskMult, 1); close(-1.01, 'BBB'); assert.equal(L.riskMult, 0.5); close(-0.79, 'CCC'); assert.equal(L.riskMult, 1); close(-0.8); assert.equal(L.riskMult, 1); },
  'daha sıkı şart: 4/4 grafik ve para akışı ≥ 1, sadece süre içinde, sadece o coin ve yön': () => {
    const L = freshLearn(); L.rules['AAA:SHORT'] = { until: T0 + 1, why: 'x' }; const g = (agree, flow, now = T0, coin = 'AAA', dir = 'SHORT') => !learnedGate(L, { coin, dir, longs: dir === 'LONG' ? agree : 0, shorts: dir === 'SHORT' ? agree : 0, charts: { '4H': { vote: dir } } }, flow, { value: 50 }, now);
    assert.deepEqual([g(3, 0), g(3, 5), g(4, 0), g(4, 1), g(3, 0, T0 + 1), g(3, 0, T0, 'BBB'), g(3, 0, T0, 'AAA', 'LONG')], [false, false, false, true, true, true, true]); },
  'zayıf görünen kurulum sadece not edilir, girişi engellemez': () => {
    const L = freshLearn(); for (let i = 0; i < 20; i++) learnFromClose(L, { coin: 'X' + i, dir: 'SHORT', R: i % 2 ? -1 : 0.1, pnl: 0, why: 'x', closedAt: T0 - 9 * HOUR, ctx: { v: 2, agree: 3, flow: 0, fng: 50, h4: 'with' } });
    assert.ok(L.buckets['dir:SHORT'].weak); assert.equal(learnedGate(L, { coin: 'AAA', dir: 'SHORT', longs: 0, shorts: 3, charts: { '4H': { vote: 'SHORT' } } }, 0, { value: 50 }, T0), null);
    const weak = R => { const K = freshLearn(); for (let i = 0; i < 5; i++) learnFromClose(K, { coin: 'X' + i, dir: 'SHORT', R, pnl: 0, why: 'x', closedAt: T0 - 9 * HOUR, ctx: { v: 2, agree: 3, flow: 0, fng: 50, h4: 'with' } }); return K.buckets['dir:SHORT'].weak; };
    assert.deepEqual([weak(-0.2499), weak(-0.25)], [false, true], 'sınır yuvarlanmış ortalamayla karşılaştırılıyor'); },

  'derslerin yazısı ve zamanı': () => {
    const L = freshLearn(), at = [], close = (R, coin, h = 0) => { const t = T0 + h * HOUR, out = learnFromClose(L, { coin, dir: 'SHORT', R, pnl: R, why: 'x', closedAt: t, ctx: { v: 2, agree: 3, flow: 0, fng: 50, h4: 'with' } }); at.push(...out.map(l => l.t - t)); return out.map(l => l.text).filter(x => !/ (zayıf|toparlandı): /.test(x)); };   // the setup notes have their own test below
    const stop = (coin, R) => `${coin} SHORT stop oldu (${R}) · 6 saat boyunca ${coin} SHORT için 4/4 uyum ve para akışı ≥1 şartı`;
    assert.deepEqual(close(0.5, 'A'), []); assert.deepEqual(close(-1.01, 'B', 1), [stop('B', '-1.01R')]); assert.deepEqual(close(-0.8, 'C', 2), [stop('C', '-0.80R'), 'üst üste 2 tam stop · son iki işlem tam stop olmaktan çıkana kadar işlem başı risk yarıda']);
    assert.deepEqual(close(-1.2, 'D', 3), [stop('D', '-1.20R')]); assert.deepEqual(close(0, 'E', 4), ['son işlem küçük zararla kapandı, tam stop serisi bitti · işlem başı risk yeniden %0.1125']);
    close(-1, 'F', 5); close(-1, 'G', 6); assert.equal(L.riskMult, 0.5); const won = close(0.05, 'H', 7); assert.equal(won.at(-1), 'kazanç geldi · işlem başı risk yeniden %0.1125'); assert.equal(at[0], 0); assert.equal(L.lessons[0].text, won.at(-1)); assert.equal(L.trades.length, 8);
    assert.equal(learnedGate(L, { coin: 'G', dir: 'SHORT', longs: 0, shorts: 3, charts: {} }, 2, null, T0 + 7 * HOUR), 'ders: G SHORT -1.00R sonrası 4/4 + para akışı ≥1 gerekli (3/4, akış 2)');
    const s = summary(L, T0 + 11.5 * HOUR); assert.deepEqual(s.rules, [{ key: 'G:SHORT', until: T0 + 12 * HOUR, why: 'G SHORT -1.00R' }]); assert.deepEqual([s.riskMult, s.lessons.length], [1, L.lessons.length]);
    for (let i = 0; i < 50; i++) close(-1, 'K' + i, 20 + i); assert.deepEqual([L.lessons.length, summary(L).lessons.length], [40, 15]); assert.match(L.lessons[0].text, /^K49 /); for (let i = 0; i < 300; i++) close(0.01, 'Z', 100); assert.equal(L.trades.length, 300); },
  'girişte yazılanlar: kaç grafik, para akışı, duygu, 4H yönü': () => {
    const ctx = (o, flow = 1, fng = { value: 40 }) => entryContext({ dir: 'SHORT', longs: 0, shorts: 3, charts: { '4H': { vote: 'SHORT' } }, ...o }, flow, fng);
    assert.deepEqual(ctx({}), { v: 2, agree: 3, flow: 1, fng: 40, h4: 'with' }); assert.deepEqual(ctx({ shorts: 4, charts: { '4H': { vote: null } } }, 0, null), { v: 2, agree: 4, flow: 0, fng: null, h4: 'neutral' });
    assert.deepEqual(ctx({ dir: 'LONG', longs: 4, shorts: 0, charts: {} }, -1, { value: 0 }), { v: 2, agree: 4, flow: -1, fng: 0, h4: 'neutral' }); },
  'dersler 300 işlemden sonra da her seferinde yazılır': () => {   // the record keeps 300 trades: a lesson named after their number was written only once from there on
    const L = freshLearn(), said = {}; for (let i = 0; i < 640; i++) for (const l of learnFromClose(L, { coin: 'A' + i % 7, dir: 'SHORT', R: i % 40 < 20 ? (i % 4 < 2 ? -1 : -0.1) : 0.5, pnl: 0, why: 'x', closedAt: T0 + i * MIN, ctx: { v: 2, agree: 3, flow: 0, fng: 50, h4: 'with' } })) { const k = l.text.replace(/^A\d/, 'A#').replace(/[-+][\d.]+R.*/, ''); (said[k] ||= [0, 0])[i < 320 ? 0 : 1]++; }
    assert.deepEqual(said['üst üste 2 tam stop · son iki işlem tam stop olmaktan çıkana kadar işlem başı risk yarıda'], [40, 40]);
    assert.deepEqual([said['A# SHORT stop oldu ('], said['son işlem küçük zararla kapandı, tam stop serisi bitti · işlem başı risk yeniden %0.1125'], said['SHORT işlemler zayıf: 5 işlemde ortalama '], said['SHORT işlemler zayıf: 20 işlemde ortalama '], said['SHORT işlemler toparlandı: son 20 işlemde ortalama ']], [[80, 80], [40, 40], [1, 0], [7, 8], [8, 8]]); },
  'kurulum istatistiği: her kurulumun bu sürümdeki son 20 işlemi; zayıflayınca ve toparlanınca birer not': () => {
    const L = freshLearn(), run = (n, R, ctx = {}, dir = 'SHORT') => { const out = []; for (let i = 0; i < n; i++) out.push(...learnFromClose(L, { coin: 'X', dir, R, pnl: R, why: 'x', closedAt: T0, ctx: { v: 2, agree: 3, flow: 0, fng: 50, h4: 'with', ...ctx } }).map(l => l.text)); return out.filter(x => !/ stop oldu | risk /.test(x)); };
    const b = k => L.buckets[k] && [L.buckets[k].n, L.buckets[k].wins, L.buckets[k].avgR, L.buckets[k].weak];
    run(30, -3, { v: 1 }); run(30, -3, { v: undefined }); for (let i = 0; i < 30; i++) learnFromClose(L, { coin: 'X', dir: 'SHORT', R: -3, pnl: -3, why: 'x', closedAt: T0 }); assert.deepEqual(L.buckets, {}); assert.deepEqual(run(4, -0.5), []); assert.deepEqual(b('dir:SHORT'), [4, 0, -0.5, false]);
    const note = 'sadece not: bu kadar az işlemden kural çıkarmak geçmiş testte kârı düşürdü, girişi engellemiyor';
    assert.deepEqual(run(1, -0.5), ['SHORT işlemler', '3/4 uyumlu girişler', 'para akışı 0 olan girişler', '4H aynı yöndeyken', 'normal duygu ortamı'].map(x => `${x} zayıf: 5 işlemde ortalama -0.50R · ${note}`)); assert.deepEqual(summary(L).noted.map(x => [x.label, x.n, x.avgR]), [['SHORT işlemler', 5, -0.5], ['3/4 uyumlu girişler', 5, -0.5], ['para akışı 0 olan girişler', 5, -0.5], ['4H aynı yöndeyken', 5, -0.5], ['normal duygu ortamı', 5, -0.5]]); assert.deepEqual(summary(L).weak, []);
    assert.deepEqual(run(1, 1.1), ['SHORT işlemler', '3/4 uyumlu girişler', 'para akışı 0 olan girişler', '4H aynı yöndeyken', 'normal duygu ortamı'].map(x => `${x} toparlandı: son 6 işlemde ortalama -0.23R`)); assert.deepEqual(b('dir:SHORT'), [6, 1, -0.23, false]);
    run(19, 0.1); assert.deepEqual(b('dir:SHORT'), [20, 20, 0.15, false]); run(1, 0.1); assert.deepEqual(b('dir:SHORT'), [20, 20, 0.1, false]);
    run(1, 1, { agree: 4, flow: 1, h4: 'neutral', fng: 15 }); run(1, 1, { agree: 4, flow: 2, h4: 'neutral', fng: 16 }); run(1, 1, { fng: 85 }, 'LONG'); run(1, 1, { fng: 84 }, 'LONG'); run(1, 1, { fng: null }, 'LONG');
    assert.deepEqual(['agree:4', 'flow:1+', '4h:neutral', 'dir:LONG', 'fng:contra'].map(k => L.buckets[k].n), [2, 2, 2, 3, 2]); assert.equal(L.buckets['fng:mid'].n, 20); },
  'zayıf kurulum kuralı açıksa (sadece geçmiş testinde): 4/4 ve akış ≥ 1 olmadan giriş yok': () => {
    const L = freshLearn({ min: 3, bad: -0.1, win: 4, weak: true }), row = (shorts, dir = 'SHORT') => ({ coin: 'Q', dir, longs: dir === 'LONG' ? shorts : 0, shorts: dir === 'SHORT' ? shorts : 0, charts: { '4H': { vote: 'SHORT' } } }), one = R => learnFromClose(L, { coin: 'X', dir: 'SHORT', R, pnl: R, why: 'x', closedAt: T0, ctx: { v: 2, agree: 3, flow: 0, fng: 50, h4: 'with' } }).map(l => l.text);
    one(-0.1); one(-0.1); assert.equal(learnedGate(L, row(3), 0, { value: 50 }, T0), null); assert.match(one(-0.1)[0], /^SHORT işlemler zayıf: 3 işlemde ortalama -0\.10R · bu tip girişler artık 4\/4 uyum ve para akışı ≥1 istiyor$/);
    assert.equal(learnedGate(L, row(3), 0, { value: 50 }, T0), 'ders: SHORT işlemler zayıf (ort -0.10R) · 4/4 + akış ≥1 gerekli'); assert.deepEqual([learnedGate(L, row(4), 1, { value: 50 }, T0), learnedGate(L, row(3, 'LONG'), 1, null, T0)], [null, 'ders: 3/4 uyumlu girişler zayıf (ort -0.10R) · 4/4 + akış ≥1 gerekli']);
    assert.deepEqual([summary(L).weak.length, summary(L).noted.length], [5, 0]); assert.match(one(0.5)[0], /^SHORT işlemler toparlandı: son 4 işlemde ortalama \+0\.05R · ek şart kaldırıldı$/); one(-1); assert.equal(L.buckets['dir:SHORT'].n, 4); },

  // ==== lasting writes of the state
  'ayda en çok ~1.560 kalıcı kayıt, her kontrolde işlem olsa bile': () => {
    for (const [events, max, min] of [[() => true, 1625, 1500], [() => false, 800, 750], [i => i % 7 === 0, 1625, 850]]) {
      const from = Date.UTC(2027, 0, 1, 0, 10), st = { writes: { m: '2026-12', n: 900 }, persistedAt: from - 30 * MIN }; let bak = -1;
      for (let i = 0; i < 31 * 96; i++) { const now = from + i * 15 * MIN; if (lastingNow(st, now, events(i), false)) { const d = Math.floor(now / DAY); st.writes.n += d === bak ? 1 : 2; bak = d; st.persistedAt = now; } }
      assert.equal(st.writes.m, '2027-01'); assert.ok(st.writes.n <= max && st.writes.n >= min, `${st.writes.n} yazma`);
    } },

  'kalıcı kayıt: işlem varsa hemen, yoksa 45 dakikada bir': () => {
    const t = Date.UTC(2026, 11, 16, 12), go = (ago, events, n = 750, shared = false) => lastingNow({ writes: { m: '2026-12', n }, persistedAt: ago === null ? undefined : t - ago }, t, events, shared);
    assert.deepEqual([go(45 * MIN, false), go(45 * MIN + 1, false), go(MIN, true), go(MIN, false)], [false, true, true, false]); assert.deepEqual([go(MIN, true, 809), go(MIN, true, 810), go(45 * MIN + 1, true, 810)], [true, false, true], 'bütçe aşılınca işlem de beklenir'); assert.deepEqual([go(null, false), go(MIN, false, 750, true)], [true, true], 'hiç yazılmamışsa ve yerel dosyada her zaman'); },

  // ==== basket
  'sepet listesi: 24 Aralık 2026 ile aynı ağırlıklar, iki taraf eşit': () => {
    const T = basketTarget(market(), DAY0, { ...C.BASKET, n: 30 }), w = Object.values(T.w); near(w.filter(x => x > 0).reduce((a, x) => a + x, 0) + w.filter(x => x < 0).reduce((a, x) => a + x, 0), 0, 'denge', 1e-12);
    assert.equal(T.used, 5); assert.deepEqual(Object.entries(T.w).sort((a, b) => b[1] - a[1]).filter((_, i, a) => i < 3 || i > a.length - 4).map(([c, x]) => `${c} ${x.toFixed(4)}`), GOLD.basket); },
  'sepet evreni: son 30 günün ortalama hacmine göre, eksik günü olan coin yok': () => {
    const K = { A: coinDays(1, { v: 100 }), B: coinDays(2, { v: 80 }), D: coinDays(3, { v: 900 }) }; K.A.forEach(x => { x.v = 100; }); K.B.forEach(x => { x.v = 50; }); K.B[99].v = 1000; K.D.splice(80, 1);     // B's mean is 81.7
    assert.deepEqual(universe(K, DAY0, { ...C.BASKET, n: 1 }).map(r => r.coin), ['A']); assert.deepEqual(universe(K, DAY0, C.BASKET).map(r => r.coin), ['A', 'B']); assert.equal(universe(K, DAY0, C.BASKET)[1].v.toFixed(1), '81.7'); },
  'sepet puanları: 20/40/60 günlük aralıktaki yer, 10 günün alıcı ağırlığı; günü eksik olan sıralanmaz': () => {
    const K = market(), C6 = K.C06, bare = x => ({ t: x.t, c: x.c, v: x.v, done: true }); K.C00 = K.C00.slice(-60); K.C01 = K.C01.slice(-59); K.C02 = K.C02.slice(-30); K.C03 = K.C03.slice(-29); K.C04[90] = bare(K.C04[90]); K.C05[89] = bare(K.C05[89]); C6.slice(-20).forEach(x => { x.c = 7; });   // C06: 20 days without a move count as the middle
    const place = c => [20, 40, 60].map(n => { const x = K[c].slice(-n).map(r => r.c), lo = Math.min(...x), hi = Math.max(...x); return hi > lo ? (x[n - 1] - lo) / (hi - lo) : 0.5; }).reduce((a, x) => a + x, 0) / 3, press = c => { const x = K[c].slice(-10), b = x.reduce((a, r) => a + r.b, 0), s = x.reduce((a, r) => a + r.s, 0); return (b - s) / (b + s); };
    const T = basketTarget(K, DAY0, { ...C.BASKET, tranches: 1 }), names = Object.keys(K), short = { score: ['C01', 'C02', 'C03'], flow: ['C03', 'C04'] };
    for (const [key, f] of [['score', place], ['flow', press]]) assert.deepEqual(T[key], Object.fromEntries(names.filter(c => !short[key].includes(c)).map(c => [c, +f(c).toFixed(4)])), key);
    assert.equal(T.n, 37); assert.equal(T.used, 1); const u = Object.fromEntries(universe(K, DAY0, C.BASKET).map(r => [r.coin, r.vol])), x = K.C02.map((r, i, a) => (i ? Math.log(r.c / a[i - 1].c) : 0)), m = x.reduce((a, y) => a + y, 0) / 30;
    assert.equal(u.C03, undefined); near(u.C02, Math.sqrt(x.reduce((a, y) => a + (y - m) ** 2, 0) / 30), 'oynaklık', 1e-6);
    assert.deepEqual([14, 15].map(n => { const T2 = basketTarget(market(n), DAY0); return [T2.used, Object.keys(T2.w).length > 0]; }), [[0, false], [5, true]]); },
  'sepet payı: sakin coine çok, ama %3 oynaklığın altı fark etmez': () => {
    const K = market(20), flat = (k, a) => k.forEach((x, i) => { x.c = 10 * 1.02 ** i * (i % 2 ? 1 + a : 1); }); flat(K.C00, 0.002); flat(K.C01, 0.02); flat(K.C02, 0.08);        // all three rise all the time
    const T = basketTarget(K, DAY0, { ...C.BASKET, flow: null, tranches: 1 }), u = Object.fromEntries(universe(K, DAY0, C.BASKET).map(r => [r.coin, r.vol])); assert.ok(u.C00 < 0.01 && u.C01 < 0.03 && u.C02 > 0.06, JSON.stringify([u.C00, u.C01, u.C02]));
    near(T.w.C00, T.w.C01, 'taban'); near(T.w.C00 / T.w.C02, u.C02 / 0.03, 'pay'); },
  'sepette eşit puan: kalan yer eşit paylaşılır, isim ve fiyatın büyüklüğü seçmez (Araştırma 74)': () => {
    const B = { ...C.BASKET, flow: null, tranches: 1 }, wave = (end, big = 1) => coinDays(1).map((x, i) => ({ ...x, c: big * (10 + (i < 99 ? 0.05 * ((i * 7) % 10) : end)) })), id = i => 'C' + String(i).padStart(2, '0');   // calm coins: all get the same share
    // 40 coins, 8 places a side. Bottom: 3 at their low, then 10 with the same score for the 5 places left. Top: 12 at their high for 8 places. The rest in the middle.
    const kind = i => (i < 3 ? -0.1 : i < 13 ? 0.01 : i < 25 ? 0.6 : 0.1 + i / 1000), part = i => (i < 3 ? -1 / 8 : i < 13 ? -0.5 / 8 : i < 25 ? 1 / 12 : 0) / 2;
    const check = (name, coins) => { const { w } = basketTarget(coins, DAY0, B); for (let i = 0; i < 40; i++) near(w[name(i)] || 0, part(i), name(i), 1e-9); };
    check(id, Object.fromEntries(Array.from({ length: 40 }, (_, i) => [id(i), wave(kind(i))]))); check(i => id(39 - i), Object.fromEntries(Array.from({ length: 40 }, (_, i) => [id(39 - i), wave(kind(i))])));
    check(id, Object.fromEntries(Array.from({ length: 40 }, (_, i) => [id(i), wave(kind(i), 2 ** (i % 12 * 4 - 30))]))); },
  'sepette 60 gün hiç kıpırdamayan coin en zayıf sayılmaz': () => {
    const K = market(20); K.C00.forEach(x => { x.c = 1; }); assert.equal(basketTarget(K, DAY0, { ...C.BASKET, flow: null, tranches: 1 }).w.C00, undefined); },
  'fonlama: LONG öder, SHORT alır, her ödeme bir kez': async () => {
    const { st, K, b, px } = await opened(), before = total(st, px), pos0 = structuredClone(b.pos), pay = [{ t: T0 - 1, r: 0.01 }, { t: T0 + 6 * HOUR, r: 0.001 }, { t: T0 + 14 * HOUR, r: 0.002 }, { t: T0 + 40 * HOUR, r: 0.05 }];
    const next = K2 => { for (const k of Object.values(K2)) { const x = k[k.length - 1]; k.push({ ...x, t: x.t + DAY }); } }; next(K); clock.now = T0 + 15 * HOUR; const free = structuredClone(st); await bstep(free, K, { prices: px }); const st2 = structuredClone(st); await bstep(st2, K, { prices: px, funding: pay });
    const want = -Object.entries(pos0).reduce((a, [c, x]) => a + x.q * px[c] * 0.003, 0); assert.ok(Math.abs(want) < before); near(st2.basket.fund, want, 'fonlama', 1e-9);
    assert.equal(st2.basket.fundT, clock.now); near(st2.basket.net - free.basket.net, want, 'sonuç', 0.001);
    const one = Object.entries(pos0).find(([, x]) => x.q > 0)[0], st3 = structuredClone(st); await bstep(st3, K, { prices: px, funding: pay.slice(1, 2).map(f => ({ ...f, c: one })) }); near(st3.basket.fund, -pos0[one].q * px[one] * 0.001, 'LONG öder'); assert.ok(st3.basket.fund < 0);
    next(K); clock.now = T0 + 39 * HOUR; const f0 = st2.basket.fund; await bstep(st2, K, { prices: px, funding: pay }); near(st2.basket.fund, f0, 'ikinci kez sayıldı'); },
  'fonlama: gece yarısının ödemesi borsanın listesinde yoksa sepet bekler (en çok 06:00\'ya kadar, onda bire kadar eksik önemsiz); hiçbir ödeme kaybolmaz': async () => {
    const { st, K, px } = await opened(), held = Object.keys(st.basket.pos), night = DAY0 + 2 * DAY, one = night + MIN, six = night + 6 * HOUR, few = Math.floor(held.length * 0.1), pay = [{ t: night - 4 * HOUR, r: 0.0005 }, { t: night, r: 0.001 }]; nextDay(K); assert.ok(few >= 1);
    const want = -held.reduce((a, c) => a + st.basket.pos[c].q * px[c] * 0.0015, 0), copy = () => structuredClone(st), day = async (at, o, s = copy()) => { clock.now = at; await bstep(s, K, { prices: px, ...o }); return s; };
    const early = { funding: pay.slice(0, 1), unpaid: held }, late = { funding: pay };                                       // a minute after midnight the newest charge is not listed yet
    const a = copy(), was = structuredClone(a); await assert.rejects(day(one, early, a), new RegExp(`fonlama ödemesi daha listede yok \\(${held.length}/${held.length} coin\\), sonraki kontrolde yeniden denenecek`));
    assert.deepEqual([a.balance, a.basket.fund, a.basket.fundT, a.basket.day, a.basket.trades], [was.balance, was.basket.fund, was.basket.fundT, was.basket.day, was.basket.trades], 'beklerken hiçbir şey yazılmaz');
    await day(one + 15 * MIN, late, a); near(a.basket.fund, want, 'iki ödeme de bir kez', 1e-9); assert.equal(a.basket.day, night - DAY);
    near((await day(one, late)).basket.fund, want, 'liste hazırsa beklenmez', 1e-9);
    for (const how of ['unpaid', 'noFunding']) {                                                                              // not listed, or no answer at all
      await assert.rejects(day(one, { ...late, [how]: held.slice(0, few + 1), ...(how === 'unpaid' ? { funding: pay.slice(0, 1) } : {}) }), /fonlama ödemesi daha listede yok/, `${how} ${few + 1}`);
      assert.equal((await day(one, { funding: pay.slice(0, 1), [how]: held.slice(0, few) })).basket.day, night - DAY, `${how} ${few}`);
      await assert.rejects(day(six - 1, { funding: pay.slice(0, 1), [how]: held }), /daha listede yok/, `${how} 05:59`); assert.equal((await day(six, { funding: pay.slice(0, 1), [how]: held })).basket.day, night - DAY, `${how} 06:00`);
    }
    const fresh = copy(); fresh.basket.fundT = night; assert.equal((await day(one, early, fresh)).basket.day, night - DAY, 'gece yarısı zaten sayıldıysa beklenmez');
    const later = copy(); for (const x of Object.values(later.basket.pos)) x.o = night + 1; assert.equal((await day(one, early, later)).basket.day, night - DAY, 'gece yarısından sonra açılana ödeme beklenmez'); },
  'süre biterse sepete hiç dokunulmaz ve hiçbir şey yazılmaz; sonraki kontrol tamamını yapar': async () => {
    const { st, K, px } = await opened(); delete st.basket.wait; const pay = [{ t: T0 + 6 * HOUR, r: 0.001 }]; nextDay(K, i => 1 + (i % 7 - 3) / 100); clock.now = T0 + 15 * HOUR; const prices = lastPx(K), whole = structuredClone(st); await bstep(whole, K, { prices, funding: pay }); assert.ok(whole.basket.fund && whole.basket.trades > st.basket.trades);
    for (const jobs of [0, 1, 2, 3, 4]) {
      const cut = structuredClone(st); await assert.rejects(bstep(cut, K, { prices, funding: pay, jobs }), /kontrolün süresi yetmedi, sonraki kontrolde yeniden denenecek/, `${jobs}`);
      const clean = structuredClone(st), marks = b => { for (const [c, x] of Object.entries(b.pos)) x.m = prices[c]; b.upnl = +basketUpnl(b, prices).toFixed(2); b.tryAt = T0 + 15 * HOUR; }; marks(clean.basket); assert.deepEqual(cut, clean, `${jobs}. listeden sonra`);
      clock.now = T0 + 15 * HOUR + 15 * MIN; await bstep(cut, K, { prices, funding: pay }); for (const k of ['day', 'net', 'fund', 'fees', 'trades']) assert.equal(cut.basket[k], whole.basket[k], `${jobs} ${k}`); assert.equal(cut.balance, whole.balance); clock.now = T0 + 15 * HOUR;
    } },
  'elde tutulan coinin dünkü mumu yoksa 06:00\'ya kadar beklenir, satılmaz; sonra o coin olduğu gibi kalır, öbürleri ayarlanır': async () => {
    const setup = async () => { const x = await opened(), held = Object.keys(x.st.basket.pos)[0], other = Object.keys(x.K).find(c => !x.st.basket.pos[c]); for (const k of Object.values(x.K)) k.push({ ...k[k.length - 1], t: DAY0 + DAY }); return { ...x, held, other, six: DAY0 + 2 * DAY + 6 * HOUR }; };
    for (const [way, o] of [['okunamıyor', 'noCandles'], ['cevap bir gün eski', 'oldCandles']]) {   // the second: an answer, but without the closed day
      const { st, K, held, other, six } = await setup(), was = structuredClone(st.basket.pos[held]);
      clock.now = six - 1; await assert.rejects(bstep(st, K, { [o]: [held] }), /günlük mumlar eksik \(1\/40/, way); assert.deepEqual([st.basket.pos[held].q, st.basket.day], [was.q, DAY0], way);
      const a = structuredClone(st); a.basket.tryAt = 0; clock.now = six; const n = a.basket.trades, px = { ...lastPx(K), [held]: was.m * 1.01 };
      await bstep(a, K, { [o]: [held], prices: px });
      assert.deepEqual([a.basket.pos[held].q, a.basket.pos[held].ref, a.basket.day], [was.q, was.m * 1.01, DAY0 + DAY], way); assert.ok(a.basket.trades > n, 'öbür coinler ayarlanmadı');
      const f = structuredClone(st); f.basket.tryAt = 0; clock.now = six - 1; await bstep(f, K, { [o]: [other] }); assert.equal(f.basket.day, DAY0 + DAY, `${way}: elde olmayan coin beklemeyi gerektirmez`);
    }
    // no wait for a coin that is listed since today, or that has had no candle for days
    const { st, K, held } = await setup(), free = Object.keys(K).filter(c => !st.basket.pos[c] && !st.basket.half.w[c]).slice(0, 3); assert.equal(free.length, 3); K.YENI = [{ ...K[held].at(-1), t: DAY0 + 2 * DAY, done: false }]; for (const c of free) K[c] = K[c].slice(0, -3);
    clock.now = DAY0 + 2 * DAY + 10 * MIN; await bstep(st, K); assert.equal(st.basket.day, DAY0 + DAY); },
  'mumların %5\'inden fazlası eksikse ayar beklenir': async () => {
    const K = market(), c = Object.keys(K); clock.now = T0; const a = account(); await assert.rejects(bstep(a, K, { noCandles: c.slice(0, 3) }), /günlük mumlar eksik/); assert.deepEqual(a.basket.pos, {}); assert.equal(a.balance, 1000); const b = account(); await bstep(b, K, { noCandles: c.slice(0, 2) }); assert.ok(Object.keys(b.basket.pos).length > 10); },
  'başarısız ayar 10 dakika sonra yeniden denenir, daha önce değil': async () => {
    const K = market(), c = Object.keys(K).slice(0, 9), st = account(); clock.now = T0; await assert.rejects(bstep(st, K, { noCandles: c })); clock.now = T0 + 10 * MIN; assert.equal((await bstep(st, K)).asked.length, 0); clock.now += 1; assert.ok((await bstep(st, K)).asked.length > 30); assert.ok(Object.keys(st.basket.pos).length); },
  'gün içinde ikinci ayar yok': async () => { const { st, K } = await opened(); clock.now = T0 + 13 * HOUR; const r = await bstep(st, K); assert.equal(r.asked.length, 0); assert.equal(r.done, false); clock.now = T0 + 14 * HOUR; for (const k of Object.values(K)) k.push({ ...k[k.length - 1], t: DAY0 + DAY }); assert.ok((await bstep(st, K)).asked.length); },
  'alıcı verisi yarım gelirse 06:00\'ya kadar beklenir': async () => {
    const K = market(), four = Object.keys(K).slice(0, 4), five5 = Object.keys(K).slice(0, 5), half = list => ({ taker: (c, x) => (list.includes(c) && x.t === DAY0 ? { ...x, b: x.b * 0.89, s: x.s * 0.89 } : x) }), early = DAY0 + DAY + 6 * HOUR - 1;
    clock.now = early; const a = account(); await assert.rejects(bstep(a, K, half(five5)), /alıcı\/satıcı hacmi eksik \(5\/40/); assert.deepEqual(a.basket.pos, {}); const b = account(); await bstep(b, K, half(four)); assert.equal(b.basket.half.f, 0.5);
    clock.now = early + 1; const d = account(), r = await bstep(d, K, half(five5)); assert.equal(d.basket.half.f, 0); assert.match(JSON.stringify(r.said), /açıldı/);
    const only = basketTarget(K, DAY0, C.BASKET, null).w, px = lastPx(K); for (const [c, x] of Object.entries(d.basket.pos)) near(x.q * px[c] / 650, only[c], c, 0.01); },
  'alıcı listesindeki coinin dünkü alıcı satırı yoksa 06:00\'ya kadar beklenir; listede olmayan coin beklemeyi gerektirmez': async () => {
    const { st, K } = await opened(), w = st.basket.half.w, listed = Object.keys(w).find(c => w[c][1]), other = Object.keys(w).find(c => w[c][0] && !w[c][1]), without = c => ({ taker: (x, r) => (x === c && r.t === DAY0 + DAY ? null : r) }), six = DAY0 + 2 * DAY + 6 * HOUR; nextDay(K);
    clock.now = six - 1; const a = structuredClone(st); await assert.rejects(bstep(a, K, without(listed)), /alıcı\/satıcı hacmi eksik \(1\/40/); assert.equal(a.basket.day, DAY0); const b = structuredClone(st); await bstep(b, K, without(other)); assert.equal(b.basket.day, DAY0 + DAY); assert.equal(b.basket.half.f, 0.5);
    clock.now = six; const d = structuredClone(st), r = await bstep(d, K, without(listed)); assert.deepEqual([d.basket.day, d.basket.half.f, d.basket.half.day], [DAY0 + DAY, 0.5, DAY0 + DAY]); assert.doesNotMatch(r.said.at(-1)[1], /okunamadı/); },
  'alıcı verisi hiç gelmezse önceki alıcı listesi en çok 3 gün kalır': async () => {
    const { st, K } = await opened(), h0 = Object.fromEntries(Object.entries(st.basket.half.w).map(([c, x]) => [c, x[1]])), all = Object.keys(K);
    for (let d = 1; d <= 6; d++) { for (const k of Object.values(K)) k.push({ ...k[k.length - 1], t: DAY0 + d * DAY }); clock.now = DAY0 + (d + 1) * DAY + 7 * HOUR; await bstep(st, K, { noTaker: all }); const h = Object.fromEntries(Object.entries(st.basket.half.w).map(([c, x]) => [c, x[1]])); if (d <= 3) { assert.equal(st.basket.half.f, 0.5, `gün ${d}`); for (const c of Object.keys(h0)) near(h[c] || 0, h0[c], c, 1e-4); assert.equal(st.basket.half.day, DAY0); } else { assert.equal(st.basket.half.f, 0); const px = lastPx(K); const full = Object.values(basketTarget(K, DAY0 + d * DAY, C.BASKET, null).w).reduce((a, w) => a + Math.abs(w) * 0.65, 0); assert.ok(full > 0.45); near(Object.entries(st.basket.pos).reduce((a, [c, x]) => a + Math.abs(x.q * px[c]), 0) / total(st, px), full, `gün ${d}: toplam büyüklük`, 0.01); } } },
  'aradaki bir günün alıcı verisi hiç yoksa sepet haftalarca durmaz: 06:00\'ya kadar bekler, sonra önceki listeyle, o da yoksa fiyat gücüyle sürer': async () => {
    const K = market(), gap = { taker: (c, x) => (x.t === DAY0 - 3 * DAY ? null : x) }, six = DAY0 + DAY + 6 * HOUR;
    clock.now = six - 1; const a = account(); await assert.rejects(bstep(a, K, gap), /sepet sıralaması eksik/); assert.deepEqual(a.basket.pos, {});
    clock.now = six; const d = account(); await bstep(d, K, gap); assert.equal(d.basket.half.f, 0); const only = basketTarget(K, DAY0, C.BASKET, null).w, px = lastPx(K); assert.ok(Object.keys(d.basket.pos).length > 10); for (const [c, x] of Object.entries(d.basket.pos)) near(x.q * px[c] / 650, only[c], c, 0.01);
    const { st } = await opened(K), h0 = Object.entries(st.basket.half.w).filter(([, x]) => x[1]).map(([c, x]) => [c, x[1]]).sort(); nextDay(K); clock.now = six + DAY; const r = await bstep(st, K, gap);
    assert.deepEqual([st.basket.half.f, st.basket.half.day, st.basket.day], [0.5, DAY0, DAY0 + DAY]); assert.deepEqual(Object.entries(st.basket.half.w).filter(([, x]) => x[1]).map(([c, x]) => [c, x[1]]).sort(), h0); assert.match(r.said.at(-1)[1], /alıcı verisi okunamadı, o yarı önceki listeyle kaldı$/); },
  'okunamayan coin aynı kontrolde bir kez daha denenir; eski günlerin listesindeki coinin alıcı verisi de okunur': async () => {
    const K = market(), c = Object.keys(K), was = C.BASKET; clock.now = T0; const st = account(), r = await bstep(st, K, { onceDaily: c.slice(0, 10), onceTaker: c.slice(5, 20) }), T = basketTarget(K, DAY0); assert.deepEqual([r.asked.length, r.flows.length, st.basket.half.f], [50, 55, 0.5]);
    for (const x of c) assert.deepEqual((st.basket.half.w[x] || [0, 0]).slice(0, 2).map(y => +y.toFixed(5)), [T.e[x] || 0, T.h[x] || 0].map(y => +y.toFixed(5)), x);
    // C00 is no longer among the 30 largest (its big day is 31 days old), but was so three and four days ago
    K.C00.forEach(x => { x.b = x.v * 0.9; x.s = x.v * 0.1; }); Object.assign(K.C00[67], { v: 1e10, b: 9e9, s: 1e9 }); C.BASKET = { ...was, n: 30 };
    try { const T2 = basketTarget(K, DAY0), s2 = account(); assert.ok(!universe(K, DAY0).some(x => x.coin === 'C00')); assert.ok(T2.h.C00 > 0); const r2 = await bstep(s2, K); assert.ok(r2.flows.includes('C00')); near(s2.basket.half.w.C00[1], T2.h.C00, 'C00', 1e-5); } finally { C.BASKET = was; } },
  'fiyatı o an gelmeyen coin: ayarda olduğu gibi kalır, fonlaması ve satışı bilinen son fiyatla': async () => {
    const { st, K, b, px } = await opened(), [c, x] = Object.entries(b.pos)[0], q = x.q, prices = { ...px }; delete prices[c]; nextDay(K); clock.now = T0 + DAY; await bstep(st, K, { prices, funding: [{ t: T0 + HOUR, r: 0.002, c }] });
    assert.deepEqual([b.day, b.pos[c].q], [DAY0 + DAY, q]); near(b.fund, -q * px[c] * 0.002, 'fonlama'); assert.ok([st.balance, b.net, b.upnl, b.turn, ...Object.values(b.pos).flatMap(y => [y.q, y.e, y.m])].every(Number.isFinite), 'sayı bozuldu');
    const was = C.BASKET, before = st.balance, open = Object.entries(b.pos), all = open.reduce((a, [k, y]) => { const p = px[k] * (1 - Math.sign(y.q) * C.SLIP); return a + y.q * (p - y.e) - Math.abs(y.q) * p * C.FEE; }, 0);
    C.BASKET = null; try { const r = await bstep(st, K, { prices }); assert.deepEqual(b.pos, {}); near(st.balance - before, all, 'kapanış', 1e-9); assert.equal(b.upnl, 0); assert.match(r.said[0][1], /^sepet kapatıldı · toplam sonuç -\$\d/); } finally { C.BASKET = was; } },
  'sepetin defteri: yazılar, gün gün geçmiş, iki yarının ayrı kazancı; büyüklük açık işlemlerin sonucuyla': async () => {
    const K = market(), money = v => (v < 0 ? '-$' : '+$') + Math.abs(v).toFixed(2), side = (b, s) => Object.entries(b.pos).filter(([, x]) => Math.sign(x.q) === s).sort((x, y) => Math.abs(y[1].q * y[1].m) - Math.abs(x[1].q * x[1].m)).map(([c]) => c), say = b => [1, -1].map(s => side(b, s)).map(l => [l.length, l.slice(0, 4).join(', ')]);
    clock.now = T0; const st = { ...account(), positions: [{ upnl: 40 }, { upnl: -15 }, {}] }, r1 = await bstep(st, K), b = st.basket, seen = new Set(); let [[nL, L], [nS, S]] = say(b), T = basketTarget(K, DAY0), px = lastPx(K), usd = 666.25, e = 0, h = 0;
    assert.equal(r1.done, true); assert.equal(b.half.usd, usd); assert.deepEqual(r1.said, [['', `güçlü–zayıf sepeti açıldı · en güçlü ${nL} coin LONG (${L}…) · en zayıf ${nS} coin SHORT (${S}…) · her taraf sermayenin %32.5'i`]]);
    assert.deepEqual(b.hist, [[T0, 0, nL, nS, +(b.turn / 1025).toFixed(3), 0, 0]]); near(b.turn, Object.values(T.w).filter(w => Math.abs(w) * usd >= 1.025).reduce((a, w) => a + Math.abs(w) * usd, 0), 'alınan', 1e-9); assert.ok(nL > 4 && nS > 4);
    b.hist = [...Array.from({ length: 399 }, (_, i) => [i]), b.hist[0]];
    for (const [d, sign] of [[1, 1], [2, -1], [3, 1]]) {
      const was = structuredClone(b), prev = b.hist.at(-1)[1]; nextDay(K, i => 1 + sign * ((i * 7) % 11 - 5) / 50); const p2 = lastPx(K), before = was.net + basketUpnl(was, p2), eq = st.balance + 25 + basketUpnl(was, p2); clock.now = T0 + d * DAY;
      for (const c of Object.keys(K)) { const g = (p2[c] / px[c] - 1) * usd / 2; e += (T.e[c] || 0) * g; h += (T.h[c] || 0) * g; }
      const r = await bstep(st, K), row = b.hist.at(-1); [[nL, L], [nS, S]] = say(b); seen.add(before > prev);
      assert.equal(r.done, true); assert.deepEqual(r.said, [['', `sepet günlük ayarlandı · ${nL} LONG (${L}…) · ${nS} SHORT (${S}…) · son gün ${money(before - prev)} · başından beri ${money(b.net + basketUpnl(b, p2))}`]]);
      assert.deepEqual([b.hist.length, b.hist[0][0], ...row.slice(0, 5)], [400, d, clock.now, +before.toFixed(2), nL, nS, +((b.turn - was.turn) / eq).toFixed(3)]); near(row[5], e, 'fiyat gücü yarısı', 0.02); near(row[6], h, 'alıcı yarısı', 0.02); assert.ok(Math.abs(e) > 0.3 && Math.abs(h) > 0.3, `${e} ${h}`);
      near(b.half.usd, eq * 0.65, 'pay', 1e-5); assert.equal(b.upnl, +basketUpnl(b, p2).toFixed(2)); px = p2; T = basketTarget(K, DAY0 + d * DAY); usd = eq * 0.65;
    }
    assert.equal(seen.size, 2, 'hem kazanan hem kaybeden gün olmalı'); },
  'küçük fark için alım satım yok, sıfıra inecek pozisyon kapanır': async () => {
    const { st, K, b, px } = await opened(), [x, y] = Object.keys(b.pos); clock.now = T0 + DAY; for (const k of Object.values(K)) k.push({ ...k[k.length - 1], t: DAY0 + DAY }); const T = basketTarget(K, DAY0 + DAY), eq = total(st, px), want = c => T.w[c] * 0.65 * eq / px[c];
    for (const c of Object.keys(b.pos)) if (T.w[c]) b.pos[c].q = want(c); b.pos[x].q += 0.0009 * eq / px[x]; b.pos[y].q += 0.0012 * eq / px[y]; b.pos.ZZZ = { q: 0.0005 * eq, e: 1, o: T0, ref: 1, m: 1 }; const q = b.pos[x].q, n = b.trades, rest = Object.keys({ ...T.w, ...b.pos }).filter(c => c !== 'ZZZ' && (!T.w[c] || (!b.pos[c] && Math.abs(T.w[c] * 0.65) >= 0.001))).length; K.ZZZ = coinDays(5, { days: 5 }); K.ZZZ.push({ ...K.ZZZ.at(-1), t: DAY0 + DAY }); await bstep(st, K, { prices: { ...px, ZZZ: 1 } });
    assert.equal(b.pos[x].q, q); near(b.pos[y].q, want(y), 'büyük fark', 0.002); assert.equal(b.pos.ZZZ, undefined); assert.equal(b.trades, n + 2 + rest); },
  'hedefi bir kuruşun altında kalan coin bütünüyle satılır: artık bırakılmaz, parası eksik yazılmaz': async () => {   // (long trial, 26 Dec) the last cents were neither sold nor booked
    const { st, K, b, px } = await opened(), was = structuredClone(b.pos), n = Object.keys(was).length; nextDay(K, i => 1 + (i % 7 - 3) / 100); const p2 = lastPx(K); clock.now = T0 + DAY; st.balance = 0.1 - basketUpnl(b, p2);   // an account of 10 cents: every target is under one
    const all = Object.entries(was).reduce((a, [c, x]) => { const p = p2[c] * (1 - Math.sign(x.q) * C.SLIP); return a + x.q * (p - x.e) - Math.abs(x.q) * p * C.FEE; }, 0), net = b.net; delete b.wait; await bstep(st, K);
    assert.deepEqual([b.pos, Object.keys(b.wait.o).sort()], [{}, Object.keys(was).sort()]); assert.ok(n > 10); for (const [c, x] of Object.entries(was)) assert.equal(b.wait.o[c][0], -x.q, c); near(b.net - net, all, 'para', 1e-12); },
  'altın ve sabit paralar sepete girmez': async () => { const K = market(); for (const c of C.BASKET.skip) K[c] = coinDays(7, { v: 1e12, drift: 0.05 }); const { st } = await opened(K); for (const c of ['XAUT', 'PAXG', 'USDC']) assert.equal(st.basket.pos[c], undefined, c); K.GOLD = coinDays(7, { v: 1e12, drift: 0.05 }); const r = await opened(K); assert.ok(r.b.pos.GOLD?.q > 0); },
  'yön değişen coinin giriş fiyatı ve zamanı yenilenir': async () => {
    for (const big of [1, 1e4]) { const K0 = market(), [c] = Object.entries((await opened(K0)).b.pos).find(([, x]) => x.q > 0); K0[c] = K0[c].map(x => ({ ...x, c: x.c * big })); const { st, K, b, px } = await opened(K0), x = b.pos[c], p2 = px[c] * 1.1; assert.equal(x.q < 1, big > 1); clock.now = T0 + DAY; for (const k of Object.values(K)) k.push({ ...k[k.length - 1], t: DAY0 + DAY }); const T = basketTarget(K, DAY0 + DAY); assert.ok(T.w[c] > 0);
    b.pos[c] = { ...x, q: -x.q, e: px[c] }; const bal = st.balance, others = structuredClone(b.pos); void others; await bstep(st, K, { prices: { ...px, [c]: p2 } }); near(b.pos[c].e, p2 * (1 + C.SLIP), 'giriş', 1e-9); assert.equal(b.pos[c].o, clock.now); assert.ok(b.pos[c].q > 0); assert.ok(st.balance < bal - x.q * px[c] * 0.09, 'ters pozisyonun zararı yazılmadı'); } },
  'sepette acil stop: son ayardaki fiyata göre %40, girişe göre değil': async () => {
    const { st, K, b, px } = await opened(), [L] = Object.entries(b.pos).find(([, x]) => x.q > 0), [S] = Object.entries(b.pos).find(([, x]) => x.q < 0), go = async (c, f, set) => { const s = structuredClone(st); set?.(s.basket.pos[c]); clock.now = T0 + HOUR; const x = { ...s.basket.pos[c] }, p = px[c] * f, r = await bstep(s, K, { prices: { ...px, [c]: p } }), gone = !s.basket.pos[c], win = x.q * (p - x.e); assert.equal(r.done, gone); assert.deepEqual(r.said, gone ? [[c, `sepetteki ${x.q > 0 ? 'LONG' : 'SHORT'} acil stop · fiyat bir günde %${Math.round(Math.abs(p / x.ref - 1) * 100)} ters gitti · açıldığından beri ${win < 0 ? '-$' : '+$'}${Math.abs(win).toFixed(2)}`]] : []); return gone; };
    assert.deepEqual([await go(L, 0.601), await go(L, 0.599), await go(S, 1.399), await go(S, 1.401), await go(L, 1.5), await go(S, 0.5)], [false, true, false, true, false, false]);
    assert.equal(await go(L, 0.7, x => { x.e = px[L] * 2; }), false); assert.equal(await go(L, 1, x => { x.ref = px[L] * 1.7; }), true); },
  'fiyatı 24 saat olmayan sepet coini son fiyattan kapanır': async () => { const { st, K, b, px } = await opened(), [c, x] = Object.entries(b.pos)[0], q = x.q, prices = { ...px }; delete prices[c]; clock.now = T0 + HOUR; await bstep(st, K, { prices }); clock.now = T0 + 25 * HOUR - 1; for (const k of Object.values(K)) k.push({ ...k[k.length - 1], t: DAY0 + DAY }); st.basket.day = DAY0 + DAY; await bstep(st, K, { prices }); assert.equal(b.pos[c]?.q, q); const bal = st.balance; clock.now = T0 + 25 * HOUR + 1; const r = await bstep(st, K, { prices }); assert.equal(r.done, true); assert.deepEqual(r.said, [[c, 'fiyatı 24 saattir yok (listeden kalkmış olabilir) · son fiyattan kapatıldı']]); assert.equal(b.pos[c], undefined); near(st.balance - bal, q * (px[c] * (1 - Math.sign(q) * C.SLIP) - x.e) - Math.abs(q) * px[c] * (1 - Math.sign(q) * C.SLIP) * C.FEE, 'kapanış', 1e-9); },
  'sepetin parası: alış ve satışta ücret ve kayma, bakiye = 1000 + sonuç': async () => { const { st, b, px } = await opened(); near(st.balance, 1000 + b.net); const cost = Object.entries(b.pos).reduce((a, [c, x]) => a + Math.abs(x.q) * px[c] * (1 + Math.sign(x.q) * C.SLIP) * C.FEE, 0); near(b.fees, cost); near(b.net, -cost); near(basketUpnl(b, px), -Object.entries(b.pos).reduce((a, [c, x]) => a + Math.abs(x.q) * px[c] * C.SLIP, 0)); near(st.stats.feesPaid, cost); },
  'sepetin limit emirleri: o gün alınan ve satılan her şey önce limit emirdir; değişmeyen kısım değil': async () => {
    const K = market(), { st, b, px } = await opened(K), all = Object.entries(b.pos); assert.ok(all.some(([, x]) => x.q > 0) && all.some(([, x]) => x.q < 0));
    assert.deepEqual(b.wait, { t: T0, n: 3, o: Object.fromEntries(all.map(([c, x]) => [c, [x.q, px[c]]])) });
    const was = structuredClone(b.pos); nextDay(K, i => 1 + ((i * 7) % 11 - 5) / 50); clock.now = T0 + DAY; await bstep(st, K, { minutes: () => [] }); const p2 = lastPx(K), moved = [...new Set([...Object.keys(was), ...Object.keys(b.pos)])].map(c => [c, (b.pos[c]?.q || 0) - (was[c]?.q || 0)]).filter(([, d]) => d);
    assert.deepEqual([b.wait.t, b.wait.n, Object.keys(b.wait.o).sort()], [T0 + DAY, 3, moved.map(([c]) => c).sort()]); for (const [c, d] of moved) { near(b.wait.o[c][0], d, c); assert.equal(b.wait.o[c][1], p2[c]); }
    assert.ok(moved.length < Object.keys({ ...was, ...b.pos }).length && moved.some(([c, d]) => d < 0 && was[c]?.q > 0) && moved.some(([c, d]) => d > 0 && was[c]?.q < 0), 'değişmeyen coin, küçülen LONG ve küçülen SHORT da olmalı');
    const off = C.BASKET; C.BASKET = { ...off, rest: 0 }; try { assert.equal((await opened(K)).b.wait, undefined); } finally { C.BASKET = off; } },
  'sepetin limit emirleri: ilk tam dakikanın fiyatından bekler; üç dakikada fiyat onun ötesine geçtiyse düşük ücretle doldu, yoksa sonunda piyasadan': async () => {
    for (const late of [0, 13e3]) {   // set on the full minute, and 13 seconds after it
      const K = market(), px = lastPx(K), st = account(), t = T0 + late, from = late ? T0 + MIN : T0; clock.now = t; await bstep(st, K); const b = st.basket;
      const L = Object.keys(b.pos).filter(c => b.pos[c].q > 0), S = Object.keys(b.pos).filter(c => b.pos[c].q < 0), at = c => px[c] * 1.002, up = 1 + 1e-9, dn = 1 - 1e-9;   // the minute opens a little away from the price at the setting
      const flat = c => ({ o: at(c), l: at(c), h: at(c), c: at(c) }), times = (c, f) => { const x = px[c] * f; return Array(3).fill({ o: x, h: x, l: x, c: x }); };
      // coin → what its three minutes were, and what it must come to: [price, limit?] or null = the market order stands
      const day = {
        [L[0]]: [[{}, {}, { c: at(L[0]) * 1.01, h: at(L[0]) * 1.01 }], [at(L[0]) * 1.01, 0]],                                        // only touched, then away: bought at the market afterwards, dearer
        [L[1]]: [[{}, { l: at(L[1]) * dn }, { o: at(L[1]) * 0.96, c: at(L[1]) * 0.95, l: at(L[1]) * 0.95 }], [at(L[1]), 1]],         // gone through in the second minute: the price of the order, whatever came later
        [L[2]]: [[{ h: at(L[2]) * 1.05 }, {}, { c: at(L[2]) * 1.0005 }], [at(L[2]) * 1.0005, 0]],                                     // a price above it does not fill a purchase
        [S[0]]: [[{}, {}, { c: at(S[0]) * 0.99, l: at(S[0]) * 0.99 }], [at(S[0]) * 0.99, 0]], [S[1]]: [[{}, {}, { h: at(S[1]) * up }], [at(S[1]), 1]], [S[2]]: [[{ l: at(S[2]) * 0.95 }, {}, {}], [at(S[2]), 0]],
        [L[3]]: [[{ l: at(L[3]) * 0.9 }, {}], null], [S[3]]: [[{ h: at(S[3]) * 1.1 }, {}, { done: false }], null], [L[4]]: [null, null],   // a minute missing, not closed yet, or no answer at all
        [S[4]]: [[{ o: px[S[4]] * 0.69, l: px[S[4]] * 0.69 }, {}, {}], null], [L[5]]: [[{}, {}, { c: px[L[5]] * 1.31, h: px[L[5]] * 1.31 }], null], [S[5]]: [times(S[5], 0.71), [px[S[5]] * 0.71, 0]], [L[6]]: [times(L[6], 1.29), [px[L[6]] * 1.29, 0]],   // a price that cannot be true, and one just inside
      };
      const minutes = c => { const d = c in day ? day[c][0] : [{}, {}, {}]; if (!d) throw new Error('okunamadı'); const wild = { o: px[c] * 1.2, l: px[c] * 0.5, h: px[c] * 2, c: px[c] * 1.2 };   // the minutes before and after do not count
        return [{ t: from - MIN, ...wild }, ...d.map((x, i) => ({ t: from + i * MIN, ...flat(c), ...x })), { t: from + 3 * MIN, ...wild }].map(x => ({ v: 0, done: true, ...x })); };
      const before = structuredClone(st), n = Object.keys(b.wait.o).length; clock.now = from + 4 * MIN - 1; const early = await bstep(st, K, { minutes }); assert.deepEqual([early.minuted, early.said, st.balance, b.wait, b.hist], [[], [], before.balance, before.basket.wait, before.basket.hist]);
      clock.now++; const r = await bstep(st, K, { minutes }); assert.equal(r.done, false); assert.deepEqual(r.minuted.sort(), Object.keys(before.basket.wait.o).map(c => [c, t]).sort()); assert.equal(b.wait, undefined);
      // by hand: what leaves the account now, and what had left it before
      let saved = 0, fees = 0; for (const c of Object.keys(b.pos)) { const want = c in day ? day[c][1] : [at(c), 0]; if (!want) continue; const q = Math.abs(b.pos[c].q), s = Math.sign(b.pos[c].q), p0 = px[c] * (1 + s * 0.0003), p1 = want[0] * (want[1] ? 1 : 1 + s * 0.0003), f0 = q * p0 * 0.0005, f1 = q * p1 * (want[1] ? 0.0002 : 0.0005); saved += s * q * (p0 - p1) + f0 - f1; fees += f1 - f0; }
      assert.ok(Math.abs(saved) > 0.05, String(saved)); near(st.balance - before.balance, saved, 'bakiye', 1e-9); near(b.net - before.basket.net, saved, 'sepetin sonucu', 1e-9); near(b.fees - before.basket.fees, fees, 'ücret', 1e-9); near(st.stats.feesPaid - before.stats.feesPaid, fees, 'bütün ücretler', 1e-9);
      assert.deepEqual(b.hist.at(-1), [...before.basket.hist.at(-1), +saved.toFixed(4), 2, n - 7, 5]); assert.deepEqual([b.pos, b.trades, b.turn, b.day], [before.basket.pos, before.basket.trades, before.basket.turn, before.basket.day]);
      assert.deepEqual(r.said, [['', `sepet emirleri: ${n} emrin 2'si beklediği fiyattan doldu · beklemek $${Math.abs(saved).toFixed(2)} ${saved < 0 ? 'kaybettirdi' : 'kazandırdı'} · 5 emrin fiyatı okunamadı`]]);
      clock.now += 15 * MIN; const again = await bstep(st, K, { minutes }); assert.deepEqual([again.minuted, again.said], [[], []], 'iki kez hesaplandı');
    } },
  'sepetin limit emirleri: hiçbiri okunamazsa piyasa emri olduğu gibi kalır; kazanç da kayıp da doğru yazılır; sepet kapatılırken önce emirler sonuçlanır': async () => {
    const K = market(), px = lastPx(K), go = async o => { const { st, b } = await opened(K), was = structuredClone(st), n = Object.keys(b.wait.o).length; clock.now = T0 + 9 * MIN; const r = await bstep(st, K, o); assert.equal(b.wait, undefined); return { st, b, was, n, r, got: st.balance - was.balance }; };
    const three = f => c => [0, 1, 2].map(i => ({ t: T0 + i * MIN, ...f(px[c], c), done: true })), through = three(p => ({ o: p, h: p * 1.01, l: p / 1.01, c: p }));
    for (const o of [{ minutes: () => { throw new Error('okunamadı'); } }, { minutes: () => [] }]) { const { st, b, was, n, r } = await go(o); assert.deepEqual([st.balance, st.stats, b.net, b.fees], [was.balance, was.stats, was.basket.net, was.basket.fees]); assert.deepEqual(b.hist.at(-1).slice(7), [0, 0, 0, n]); assert.deepEqual(r.said, [['', `sepet emirleri: ${n} emrin 0'ı beklediği fiyattan doldu · beklemek $0.00 kazandırdı · ${n} emrin fiyatı okunamadı`]]); }
    const all = await go({ minutes: through }), usd = all.b.turn; assert.ok(usd > 400); near(all.got, usd * 0.0006, 'hepsi doldu: kayma yok, ücret %0,05 yerine %0,02', 1e-3); assert.deepEqual(all.r.said, [['', `sepet emirleri: ${all.n} emrin ${all.n}${okunus(all.n)} beklediği fiyattan doldu · beklemek $${all.got.toFixed(2)} kazandırdı`]]);
    const no = await go({ minutes: three((p, c) => { const x = p * (all.b.pos[c].q > 0 ? 1.01 : 0.99); return { o: p, h: Math.max(p, x), l: Math.min(p, x), c: x }; }) }); near(no.got, -usd * 0.01, 'hiçbiri dolmadı', 1e-2); assert.deepEqual(no.r.said, [['', `sepet emirleri: ${no.n} emrin 0'ı beklediği fiyattan doldu · beklemek $${(-no.got).toFixed(2)} kaybettirdi`]]);
    // no time to read all of them: nothing changes, and the next check does it
    { const { st, b } = await opened(K), was = structuredClone(st); clock.now = T0 + 9 * MIN; const r = await bstep(st, K, { jobs: 0, minutes: through }); assert.deepEqual([r.said, r.minuted, st], [[], [], { ...was, basket: b }]); assert.deepEqual([b.wait, b.hist, b.net], [was.basket.wait, was.basket.hist, was.basket.net]); clock.now = T0 + 24 * MIN; await bstep(st, K, { minutes: through }); assert.deepEqual([st.balance, b.wait, b.hist], [all.st.balance, undefined, all.b.hist]); }
    const { st, b } = await opened(K), was = C.BASKET; clock.now = T0 + 9 * MIN; C.BASKET = null; try { const r = await bstep(st, K, { minutes: through }); assert.deepEqual([r.said.map(x => x[1].slice(0, 15)), b.wait, b.pos], [['sepet emirleri:', 'sepet kapatıldı'], undefined, {}]); near(st.balance - 1000, usd * (0.0006 - 0.0016), 'kapanınca', 1e-3); } finally { C.BASKET = was; } },
  'sepet kapatılırsa hepsi satılır': async () => { const { st, K } = await opened(), was = C.BASKET; C.BASKET = null; try { assert.equal((await bstep(st, K)).done, true); assert.deepEqual(st.basket.pos, {}); near(st.balance, 1000 + st.basket.net); assert.equal((await bstep(st, K)).done, false); } finally { C.BASKET = was; } },

  // ==== lab: the settings of every book, written a second time: a book whose rule changes half way can not be compared with the others any more
  'laboratuvar: defterlerin ayarları': () => {
    const gb = { pct: 0.03, h: 24, risk: 0.5 }, skip = [0.05, 0.2]; assert.deepEqual(Object.fromEntries(LAB.map(({ id, name, desc, ...v }) => { assert.ok(name && desc, id); return [id, v]; })), { ctrl: {}, h0: { h0: true }, contra: { contra: true }, sticky: { sticky: true }, nodl: { noDayLoss: true }, nonews: { noNews: true }, max5: { maxOpen: 5, noEq: true }, max3: { maxOpen: 3 },
      t15: { S: { trailAtr: 1.5 } }, x2: { riskX: 2 }, x3: { riskX: 3 }, whaleV: { whaleVeto: 0.4 }, whaleN: { whaleNeed: 0.2 }, flow1: { flowMin: 1 }, pyr: { S: { pyr: 0.5 } }, rej: { regime: { er: 0.2, risk: 0.5 } }, tp25: { S: { tpR: 2.5 } }, top30: { topVol: 30 },
      brx: { brSkip: skip }, brx25: { brSkip: skip, brLone: 0.05, S: { tpR: 2.5 } }, brup: { brSkip: skip, brLone: 0.05, brUp: true, S: { tpR: 2.5 } }, w20: { maxOpen: 20, riskX: 0.25, eq: { n: 40, open: 12 }, noDayLoss: true, gb, S: { trailAtr: 1.5 } }, short5: { noLong: true, noDayLoss: true, gb, S: { trailAtr: 1.5 } },
      genis: { noLong: true, maxOpen: 20, riskX: 0.001125 / 0.01, eq: { n: 40, open: 12 }, noDayLoss: true, gb: { pct: 0.0135, h: 24, risk: 0.5 }, S: { trailAtr: 1.5 } },   // the main bot's rules without its list limit
      lev: { conviction: true, S: { tpR: 2, lockR: 0.5, trailAtr: 1.5 } }, lev30: { iso: true, dayX: 5, S: { tpR: 2, lockR: 0.5, trailAtr: 1.5 } }, dc60: { kind: 'dc', a: 2.5, maxOpen: 5, maxStop: 0.15 } }); },
  // ==== lab: who takes a candidate
  'laboratuvar: iyi bir sinyali her defter alır': () => { no([], {}); no(['short5', 'genis'], { dir: 'LONG' }); no(NORMAL, { plan: { ok: false } }); },
  'laboratuvar: haber': () => { no([], { news: 1.99 }); no(id => id !== 'nonews', { news: 2 }); no([], { news: -5 }); no(id => id !== 'nonews', { dir: 'LONG', news: -2 }); no(['short5', 'genis'], { dir: 'LONG', news: -1.99 }); },
  'laboratuvar: para akışı': () => { no(['flow1'], { flow: 0 }); no([], { flow: 1 }); no(NORMAL, { flow: -1 }); },
  'laboratuvar: kapatılan defter kayıttan silinir, coinlerinin grafiği artık istenmez': () => {
    const lab = no([], {}); lab.books.kapandi = structuredClone(lab.books.ctrl); lab.books.kapandi.positions[0].coin = 'YALNIZ'; assert.deepEqual(labCoins(lab), ['AAA', 'YALNIZ']); const was = lab.books.ctrl.positions[0].id;
    lstep(lab); assert.deepEqual(Object.keys(lab.books), LAB.map(v => v.id)); assert.deepEqual(labCoins(lab), ['AAA']); assert.equal(lab.books.ctrl.positions[0].id, was); },
  'laboratuvar: gece yarısı': () => { const d = Date.UTC(2026, 11, 21); no(['h0'], {}, { now: d }); no(['h0'], {}, { now: d + HOUR - 1 }); no([], {}, { now: d + HOUR }); no([], {}, { now: d - 1 }); },
  'laboratuvar: korku dersi (contra)': () => { no(['flow1', 'contra'].sort((a, b) => NORMAL.indexOf(a) - NORMAL.indexOf(b)), { flow: 0 }, { fng: 15 }); no(['flow1'], { flow: 0 }, { fng: 16 }); no([], { flow: 1 }, { fng: 5 }); no(['contra', 'flow1', 'short5', 'genis'], { flow: 0, dir: 'LONG' }, { fng: 85 }); no(['flow1', 'short5', 'genis'], { flow: 0, dir: 'LONG' }, { fng: 84 }); no(['flow1'], { flow: 0 }, { fng: 90 }); },
  'laboratuvar: en hacimli 30 (ana botun 60 sınırı hiçbir defterde yok)': () => { no([], { vrank: 29 }); no(['top30'], { vrank: 30 }); no(['top30'], { vrank: 250 }); },
  'laboratuvar: piyasa genişliği': () => { const br = x => ({ breadth: { LONG: 0.3, SHORT: x } }); no([], {}, br(0.049)); no(['brx', 'brx25', 'brup'], {}, br(0.05)); no(['brx', 'brx25', 'brup'], {}, br(0.199)); no([], {}, br(0.2)); no(['brx', 'brx25', 'short5', 'genis', 'brup'].sort((a, b) => NORMAL.indexOf(a) - NORMAL.indexOf(b)), { dir: 'LONG' }, { breadth: { LONG: 0.1, SHORT: 0.3 } }); },
  'laboratuvar: genişlik azalıyorsa (brup)': () => { const h = (x, ago = 4 * HOUR) => lab => { lab.brHist = [{ t: T0 - ago, LONG: 0, SHORT: x }]; }; no(['brup'], {}, {}, h(0.31)); no([], {}, {}, h(0.3)); no(['brup'], {}, {}, h(0.3001)); no(NORMAL.filter(x => x === 'brup' || x === 'short5' || x === 'genis'), { dir: 'LONG' }, {}, lab => { lab.brHist = [{ t: T0 - 4 * HOUR, LONG: 0.3001, SHORT: 0 }]; }); no([], {}, {}, h(0.31, 4 * HOUR + 46 * MIN)); no(['brup'], {}, {}, h(0.31, 3 * HOUR + 15 * MIN)); for (const [near, far, who] of [[0.31, 0.2, ['brup']], [0.2, 0.31, []]]) for (const s of [1, -1]) no(who, {}, {}, lab => { lab.brHist = [[40 * s, far], [-5 * s, near]].map(([m, x]) => ({ t: T0 - 4 * HOUR - m * MIN, LONG: 0, SHORT: x })).sort((a, b) => a.t - b.t); }); no([], {}, { breadth: { LONG: 0, SHORT: 0.04 } }, h(0.31)); no(['brup'], {}, { breadth: { LONG: 0, SHORT: 0.2 } }, h(0.21)); no([], {}, { breadth: { LONG: 0, SHORT: 0.2 } }, h(0.2)); },
  'laboratuvar: balinalar': () => { no(['whaleN'], { whale: 0.39 }); no(['whaleV', 'whaleN'], { whale: 0.4 }); no(['whaleN'], { whale: -0.19 }); no([], { whale: -0.2 }); no(['whaleN'], { whale: null }); no(['whaleV', 'whaleN', 'short5', 'genis'], { dir: 'LONG', whale: -0.4 }); no(['whaleN', 'short5', 'genis'], { dir: 'LONG', whale: -0.39 }); no(['whaleN', 'short5', 'genis'], { dir: 'LONG', whale: 0.19 }); no(['short5', 'genis'], { dir: 'LONG', whale: 0.2 }); },
  'laboratuvar: kapanıştan sonra 30 dakika, stoptan sonra 6 saat sıkı şart': () => {
    no(NORMAL, {}, {}, lab => each(lab, b => { b.cooldown.AAA = T0 + 1; })); no([], {}, {}, lab => each(lab, b => { b.cooldown.AAA = T0; })); const rule = t => lab => each(lab, b => { b.stopRule['AAA:SHORT'] = t; });
    no(NORMAL, { agree: 3 }, {}, rule(T0 + 1)); no(NORMAL, { flow: 0 }, {}, rule(T0 + 1)); no([], { flow: 1 }, {}, rule(T0 + 1)); no([], { agree: 3 }, {}, rule(T0)); no(['short5', 'genis'], { agree: 3, dir: 'LONG' }, {}, rule(T0 + 1)); },
  'laboratuvar: kapanış kuralları yazar (bekleme, 6 saat, son sonuçlar)': () => {
    const lab = no([], {}); clock.now = T0 + 5 * MIN; lstep(lab, { k5: five([102, 99]) }); const b = lab.books.ctrl; assert.equal(b.positions.length, 0); assert.equal(b.cooldown.AAA, T0 + 35 * MIN); assert.equal(b.stopRule['AAA:SHORT'], T0 + 5 * MIN + 6 * HOUR); assert.equal(b.n, 1); assert.equal(b.wins, 0); assert.ok(b.r10[0] < -1 && b.r10[0] > -1.03); assert.deepEqual(b.lastR, b.r10);
    const lose = R => { const l = no([], {}); clock.now = T0 + 5 * MIN; lstep(l, { matrix: [{ coin: 'AAA', longs: 3, shorts: 0 }], prices: { AAA: (100 * (1 - C.SLIP) - 2 * R) / (1 + C.SLIP) } }); near(l.books.ctrl.sumR, R, 'R'); return l.books.ctrl.stopRule['AAA:SHORT']; }; assert.deepEqual([lose(-0.79), lose(-0.81)], [undefined, T0 + 5 * MIN + 6 * HOUR]); },
  'laboratuvar: defterin hesabı, üst üste 18 işlem': () => {   // each in a coin of its own; the book's numbers are added up a second time after every one
    const lab = freshLab(T0), b = lab.books.nodl, e = 100 * (1 - C.SLIP), Rs = [], done = []; let bal = 1000, fees = 0, wins = 0; clock.now = T0;
    assert.deepEqual(b, { balance: 1000, positions: [], closed: [], n: 0, wins: 0, sumR: 0, fees: 0, peak: 1000, maxDD: 0, cooldown: {}, stopRule: {}, day: null, lastR: [], r10: [], since: T0 });
    for (const [i, kind] of ['stop', 'stop', 'hedef', 'stop', 'az kâr', 'hedef', 'az zarar', 'stop', 'stop', 'stop', 'hedef', 'az kâr', 'stop', 'stop', 'hedef', 'az zarar', 'stop', 'hedef'].entries()) {
      const c = 'K' + i, from = clock.now, half = Rs.length > 1 && Rs.slice(-2).every(x => x <= -0.8), q = bal * 0.01 * (half ? 0.5 : 1) / 2; lstep(lab, { rows: [row({ coin: c })], prices: { [c]: 100 } }); near(b.positions[0].qty, q, kind + ' ' + i);
      const k = (h, l) => ({ k5: x => (x === c ? [{ t: from, o: 100, h, l, c: 100 }] : null), prices: { [c]: 100 } }), flip = px => ({ matrix: [{ coin: c, longs: 3, shorts: 0 }], prices: { [c]: px } }); clock.now += 10 * MIN;
      lstep(lab, kind === 'stop' ? k(e + 2, 99) : kind === 'hedef' ? k(100, e - 6) : flip(kind === 'az kâr' ? 99.8 : 99.9)); const at = clock.now; clock.now += 20 * MIN;
      // [part of the position, price, paid as a maker], the sum of the parts is the trade
      const parts = kind === 'hedef' ? [[0.5, e - 2, 1], [0.5, e - 6, 1]] : [[1, (kind === 'stop' ? e + 2 : kind === 'az kâr' ? 99.8 : 99.9) * (1 + C.SLIP), 0]], cost = parts.reduce((a, [f, px, m]) => a + q * f * (e * 0.0005 + px * (m ? 0.0002 : 0.0005)), 0), R = parts.reduce((a, [f, px]) => a + f * (e - px) / 2, 0), pnl = R * 2 * q - cost;
      bal += pnl; fees += cost; Rs.push(R); if (pnl > 0) wins++; done.unshift({ coin: c, dir: 'SHORT', R: +R.toFixed(2), pnl: +pnl.toFixed(2), why: kind === 'stop' ? 'zarar durdur −1R' : kind === 'hedef' ? 'kâr al 3R' : 'sinyal döndü', openedAt: from, closedAt: kind.startsWith('az') ? at : from + 5 * MIN });
      near(b.balance, bal, 'bakiye'); near(b.fees, fees, 'ücret'); near(b.sumR, Rs.reduce((a, x) => a + x, 0), 'toplam R'); assert.deepEqual([b.n, b.wins, b.lastR.length, b.r10.length], [i + 1, wins, Math.min(2, i + 1), Math.min(10, i + 1)]);
      Rs.slice(-2).forEach((x, j) => near(b.lastR[j], x, 'son iki')); Rs.slice(-10).forEach((x, j) => near(b.r10[j], x, 'son on')); assert.deepEqual(b.closed, done.slice(0, 15));
      assert.deepEqual(lab.log.filter(l => l.id === 'nodl').at(-1), { t: done[0].closedAt, id: 'nodl', coin: c, msg: `SHORT kapandı · ${done[0].why} · ${R >= 0 ? '+' : ''}${R.toFixed(2)}R` });
    }
    assert.equal(wins, 7); assert.ok(done.some(d => d.pnl > 0 && d.pnl < 1) && done.some(d => d.pnl < 0 && d.R > 0), 'küçük kâr ve masrafın yediği kâr da olmalı'); },
  'testin saati, gerçek bir iş sürerken durur': async () => {      // however slow the machine is; without a wait it jumps to the next timer
    const t = clock.now, turns = async n => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); }; let rang = 0, done; const far = setTimeout(() => { rang = 1; }, 150e3);
    for (let i = 0; i < 50; i++) await fs.promises.stat(import.meta.filename); assert.deepEqual([rang, clock.now - t], [0, 0], 'dosyaya bakarken');
    const answer = clock.hold(new Promise(r => { done = r; })); await turns(20); assert.deepEqual([rang, clock.now - t], [0, 0], 'cevap beklerken'); done(7); assert.equal(await answer, 7);
    await assert.rejects(clock.hold(Promise.reject(new Error('olmadı')))); await turns(5); assert.deepEqual([rang, clock.now - t], [1, 150e3], 'iş bitince saat yürür'); clearTimeout(far); clock.now = t; },
  'laboratuvar: panele giden özet': () => {
    assert.equal(labSummary(null), null); const lab = freshLab(T0), P = { coin: 'AAA', dir: 'LONG', entry: 100, sl: 98, tp: 106, upnl: 1.5, partial: true, openedAt: T0, lev: 0.51, tier: 'emin', mlev: 20, margin: 70.004, liqPx: 95 }, closed = Array.from({ length: 12 }, (_, i) => ({ coin: 'C' + i }));
    lab.books.ctrl.balance = 990; Object.assign(lab.books.max3, { balance: 1010, equity: 1012.345, n: 7, wins: 5, sumR: 3.456, maxDD: 4.567, fees: 1.236, cold: true, guard: true, closed, positions: [{ ...P, qty: 5, mark: 102, r: 2 }, { ...P, coin: 'BBB', qty: 2, mark: 100, margin: undefined }] }); lab.log = Array.from({ length: 60 }, (_, i) => ({ t: i })); lab.lastStep = T0 + 1; lab.brD = { LONG: 0, SHORT: 0.1 };
    const s = labSummary(lab), { name, desc, ...m } = s.books.find(b => b.id === 'max3'), W = LAB.find(v => v.id === 'max3'), { qty, mark, r, ...open } = { ...P, qty: 0, mark: 0, r: 0 }; void [qty, mark, r];
    assert.deepEqual([name, desc], [W.name, W.desc]); assert.deepEqual(m, { id: 'max3', equity: 1012.35, pnlPct: 1.23, vsCtrl: 2.23, trades: 7, win: 71, avgR: 0.49, sumR: 3.46, maxDD: 4.6, fees: 1.24, cold: true, open: [open, { ...open, coin: 'BBB', margin: undefined }], lev: 0.7, guard: true, margin: 70, closed: closed.slice(0, 8) });
    const { name: n2, desc: d2, ...c } = s.books[0]; void [n2, d2]; assert.deepEqual(c, { id: 'ctrl', equity: 990, pnlPct: -1, vsCtrl: 0, trades: 0, win: null, avgR: null, sumR: 0, maxDD: 0, fees: 0, cold: false, open: [], lev: 0, guard: false, margin: 0, closed: [] }); assert.deepEqual(s.books.map(b => b.id), LAB.map(v => v.id));
    assert.deepEqual({ ...s, books: 0, log: s.log.map(l => l.t) }, { started: T0, lastStep: T0 + 1, btcEr: null, breadth: null, brD: { LONG: 0, SHORT: 0.1 }, books: 0, log: Array.from({ length: 40 }, (_, i) => 20 + i) }); },
  'laboratuvar: pozisyon sayısı': () => {
    const fill = (id, r10) => { const lab = freshLab(T0), rows = Array.from({ length: 25 }, (_, i) => row({ coin: 'K' + i })), prices = Object.fromEntries(rows.map(r => [r.coin, 100])); if (r10) lab.books[id].r10 = r10; clock.now = T0; lstep(lab, { rows, prices }); return lab.books[id].positions.length; }, ten = x => [...Array(9).fill(0), x], forty = x => [...Array(39).fill(0), x];
    assert.deepEqual([fill('ctrl'), fill('max3'), fill('max5'), fill('w20'), fill('short5'), fill('genis')], [5, 3, 5, 20, 5, 20]); assert.deepEqual([fill('ctrl', ten(-0.01)), fill('ctrl', ten(0)), fill('ctrl', ten(-0.01).slice(1)), fill('max5', ten(-1)), fill('w20', forty(-0.01)), fill('w20', forty(0)), fill('w20', ten(-1)), fill('genis', forty(-0.01)), fill('genis', forty(0))], [3, 5, 5, 5, 12, 20, 20, 12, 20]); },
  'laboratuvar: önce en iyi sinyal, brx25\'te önce tek başına olan': () => {
    const lab = freshLab(T0); clock.now = T0; const rows = [row({ coin: 'L1', dir: 'LONG', q: 7 }), row({ coin: 'S1', q: 5 }), row({ coin: 'S2', q: 4 })], prices = { L1: 100, S1: 100, S2: 100 }; for (const id of ['ctrl', 'brx25', 'brx']) lab.books[id].r10 = Array(10).fill(-1); for (const id of ['ctrl', 'brx25', 'brx']) lab.books[id].positions = [0, 1].map(i => ({ ...pos('SHORT', { coin: 'Z' + i }), mark: 100, rSum: 0, realized: 0, atrS: 1 }));
    lstep(lab, { rows, prices, breadth: { LONG: 0.3, SHORT: 0.03 } }); const third = id => lab.books[id].positions[2]?.coin; assert.deepEqual([third('ctrl'), third('brx'), third('brx25')], ['L1', 'L1', 'S1']);
    const R = rng(5); for (let i = 0; i < 40; i++) {   // seven candidates in any order: the lone ones first, each group in the order it came
      const rows = Array.from({ length: 7 }, (_, j) => row({ coin: 'K' + j, dir: R() < 0.5 ? 'LONG' : 'SHORT' })), l = freshLab(T0), names = x => x.map(r => r.coin).slice(0, 5); lstep(l, { rows, prices: Object.fromEntries(rows.map(r => [r.coin, 100])), breadth: { LONG: 0.3, SHORT: 0.03 } });
      assert.deepEqual([names(l.books.brx25.positions), names(l.books.brx.positions)], [names([...rows.filter(r => r.dir === 'SHORT'), ...rows.filter(r => r.dir === 'LONG')]), names(rows)]); } },
  // ==== lab: sizes
  'laboratuvar: işlem başı risk': () => {
    const want = { ctrl: 1, x2: 2, x3: 3, w20: 0.25, short5: 1, genis: 0.1125, rej: 1, lev: 1.5 }, lab = no([], {}); for (const [id, x] of Object.entries(want)) assert.equal(risk(lab.books[id]), x, id);
    const half = no([], {}, {}, l => each(l, b => { b.lastR = [-0.8, -1]; })); for (const [id, x] of Object.entries(want)) assert.equal(risk(half.books[id]), x / 2, id); assert.equal(risk(no([], {}, {}, l => each(l, b => { b.lastR = [-1, -0.79]; })).books.ctrl), 1);
    assert.deepEqual([risk(no([], {}, { btcEr: 0.199 }).books.rej), risk(no([], {}, { btcEr: 0.2 }).books.rej), risk(no([], {}, { btcEr: 0.199 }).books.ctrl)], [0.5, 1, 1]); },
  'laboratuvar: kaldıraç kademeleri (lev)': () => {
    const t = (r, set) => { const p = no(r.whale === 0.2 ? ['whaleN'] : r.agree === 3 || r.flow < 9 ? id => (r.whale === undefined ? false : id === 'whaleN' && !(-r.whale >= 0.2)) : [], r, {}, set).books.lev.positions[0]; return [+(p.r * p.qty0 / 10).toFixed(3), +(p.qty0 * p.entry / 1000).toFixed(3)]; }, tight = { ok: true, stopDist: 0.1, atrS: 1 };
    assert.deepEqual([t({ flow: 3 })[0], t({ flow: 2 })[0], t({ flow: 1 })[0], t({ flow: 3, agree: 3 })[0], t({ flow: 3, whale: 0.2 })[0], t({ flow: 3, whale: 0.19 })[0]], [2, 1.5, 1, 1, 1.5, 2]); assert.deepEqual([t({ flow: 3, plan: tight })[1], t({ flow: 2, plan: tight })[1], t({ flow: 1, plan: tight })[1]], [4, 3.5, 3]);
    const dd = (peak, guard) => l => { l.books.lev.peak = peak; l.books.lev.guard = guard; }; assert.deepEqual([t({ flow: 3 }, dd(1000 / 0.8501))[0], t({ flow: 3 }, dd(1000 / 0.8499))[0], t({ flow: 3 }, dd(1000 / 0.9199, true))[0], t({ flow: 3 }, dd(1000 / 0.9201, true))[0]], [2, 1, 1, 2]);
    const full = q => l => { l.books.lev.positions = [{ ...pos('SHORT', { coin: 'BBB' }), qty: q, qty0: q, mark: 100, rSum: 0, realized: 0, atrS: 1 }]; }, l1 = no([], { flow: 3, plan: tight }, {}, full(60)); near(l1.books.lev.positions[1].qty0 * l1.books.lev.positions[1].entry, 2000, 'kalan yer'); no(['lev'], { flow: 3, plan: tight }, {}, full(79.1));
    near(no([], { flow: 3, plan: tight }, {}, full(78.95)).books.lev.positions[1].notional, 105, 'kalan yer: sermayenin 0,105 katı'); { const p = no([], { flow: 3, plan: tight }, { prices: { AAA: 100 } }, full(60)).books.lev.positions[1]; near(p.notional, 2000, 'fiyatı gelmeyen coin son fiyatıyla'); }
    const tier = (flow, peak) => { const p = no([], { flow }, {}, dd(peak)).books.lev.positions[0]; return [p.tier, +(p.r * p.qty0 / 10).toFixed(3)]; }; assert.deepEqual([tier(3, 1200), tier(2, 1200), tier(1, 1200), tier(3, 1000)], [['çok emin (düşüş koruması: ×1)', 1], ['emin (düşüş koruması: ×1)', 1], ['normal', 1], ['çok emin', 2]]);
    { const l = no([], { plan: { ok: true, stopDist: 3, atrS: 1 } }, { prices: { AAA: 100.123, BBB: 100 } }), p = l.books.ctrl.positions[0], u = (p.entry - 100.123) * p.qty; assert.deepEqual([p.lev, p.upnl, l.books.ctrl.equity], [0.33, +u.toFixed(4), +(1000 + u).toFixed(2)]); assert.equal(p.qty * 3, 10); } },
  'laboratuvar: 30x kademeleri, teminat, likidasyon (lev30)': () => {
    const t = (r, set) => { const p = no(r.whale === 0.2 ? ['whaleN'] : [], { plan: { ok: true, stopDist: 20, atrS: 1 }, ...r }, {}, set).books.lev30.positions[0]; return [p.mlev, p.margin, +(p.qty0 * p.entry).toFixed(1), p.liqStop]; };
    assert.deepEqual([t({ flow: 3 }), t({ flow: 2 }), t({ flow: 1 }), t({ flow: 3, whale: 0.2 }), t({ flow: 3, agree: 3 })], [[30, 100, 3000, true], [20, 70, 1400, true], [10, 40, 400, true], [20, 70, 1400, true], [10, 40, 400, true]]);
    const used = m => l => { l.books.lev30.positions = [{ ...pos('SHORT', { coin: 'BBB' }), margin: m, mark: 100, rSum: 0, realized: 0, atrS: 1 }]; }, dd = (peak, guard) => l => { l.books.lev30.peak = peak; l.books.lev30.guard = guard; }; assert.deepEqual([t({ flow: 3 }, dd(1000 / 0.7501))[0], t({ flow: 3 }, dd(1000 / 0.7499))[0], t({ flow: 3 }, dd(1000 / 0.8799, true))[0], t({ flow: 3 }, dd(1000 / 0.8801, true))[0]], [30, 10, 10, 30]);
    assert.deepEqual(t({ flow: 3 }, dd(1000 / 0.7499)), [10, 40, 400, true]); assert.deepEqual([dd(1500), dd(1000)].map(s => no([], { flow: 3 }, {}, s).books.lev30.positions[0].tier), ['çok emin (düşüş koruması: 10x)', 'çok emin']);
    { const p = no([], { flow: 3 }, {}, l => { used(351.337)(l); l.books.lev30.peak = 1000; }).books.lev30.positions[1]; assert.deepEqual([p.margin, p.lev, p.rSum, p.realized, p.atrS], [48.66, 1.46, 0, 0, 1]); near(p.notional, 48.663 * 30, 'kalan teminatın tamamı'); }
    near(no([], { flow: 3 }, {}, used(350)).books.lev30.positions[1].margin, 50, 'kalan teminat'); no(['lev30'], { flow: 3 }, {}, used(380.1)); no([], { flow: 3 }, {}, used(379.5));
    const e = 100 * (1 - C.SLIP), p = no([], { flow: 3, plan: { ok: true, stopDist: 20, atrS: 1 } }).books.lev30.positions[0]; near(p.liqPx, e * (1 + 1 / 30 - 0.005), 'likidasyon'); near(p.sl, p.liqPx, 'stop'); near(p.bankPx, e * (1 + 1 / 30), 'iflas fiyatı'); near(no([], { flow: 3 }).books.lev30.positions[0].sl, e + 2, 'yakın stop'); },
  'laboratuvar: girişte yazılanlar': () => {
    const said = (id, r, o = {}, who = []) => { const lab = no(who, r, o), l = lab.log.filter(x => x.id === id), p = lab.books[id].positions[0]; assert.equal(l.length, 1); assert.deepEqual([l[0].t, l[0].coin], [T0, 'AAA']); return [l[0].msg, p.lev, p.tier ?? null, p.mlev ?? null, p.margin ?? null]; }, far = { ok: true, stopDist: 20, atrS: 1 };
    assert.deepEqual(said('ctrl', {}), ['SHORT açıldı @ 100 · 4/4 · akış 2', 0.5, null, null, null]); assert.deepEqual(said('rej', {}, { btcEr: 0.1994 }), ['SHORT açıldı @ 100 · 4/4 · akış 2 · yatay piyasa (BTC 0.199): risk %0.5', 0.25, null, null, null]); assert.deepEqual(said('rej', {}, { btcEr: 0.2 })[0], 'SHORT açıldı @ 100 · 4/4 · akış 2');
    assert.deepEqual(said('lev', {}), ['SHORT açıldı @ 100 · 4/4 · akış 2 · emin · risk %1.5 · 0.75x', 0.75, 'emin', null, null]); assert.deepEqual(said('lev', { flow: 3 }), ['SHORT açıldı @ 100 · 4/4 · akış 3 · çok emin · risk %2.0 · 1x', 1, 'çok emin', null, null]); assert.deepEqual(said('lev', { agree: 3, dir: 'LONG' }, {}, ['short5', 'genis']), ['LONG açıldı @ 100 · 3/4 · akış 2 · normal · risk %1.0 · 0.5x', 0.5, 'normal', null, null]);
    assert.deepEqual(said('lev30', {}), ['SHORT açıldı @ 100 · 4/4 · akış 2 · emin · 20x · teminat $70 · pozisyon $1400 · likidasyon 104.47', 1.4, 'emin', 20, 70]); assert.deepEqual(said('lev30', { plan: far, dir: 'LONG', flow: 1 }, {}, ['short5', 'genis']), ['LONG açıldı @ 100 · 4/4 · akış 1 · normal · 10x · teminat $40 · pozisyon $400 · likidasyon 90.527 (stop = likidasyon)', 0.4, 'normal', 10, 40]); },
  // ==== lab: exits
  'laboratuvar: stop, yarı kapama, hedef, ekleme, likidasyon': () => {
    const go = (r, ...hl) => { const lab = no([], r); clock.now = T0 + 15 * MIN; lstep(lab, { k5: five(...hl), prices: { AAA: 97, BBB: 100 } }); return lab; }, e = 100 * (1 - C.SLIP), fee = (q, px, f) => q * e * C.FEE + q * px * f, taker = px => px * (1 + C.SLIP), W = id => LAB.find(v => v.id === id);
    let b = go({}, [e + 2, 99]).books.ctrl; near(b.balance, 1000 + 5 * (e - taker(e + 2)) - fee(5, taker(e + 2), C.FEE), 'stop'); assert.match(b.closed[0].why, /zarar durdur/); assert.equal(b.closed[0].closedAt, T0 + 5 * MIN);
    b = go({}, [100, e - 2]).books.ctrl; near(b.balance, 1000 + 2.5 * 2 - fee(2.5, e - 2, C.MAKER_FEE), 'yarı kapama'); near(b.positions[0].sl, e - 0.4); near(b.positions[0].qty, 2.5); assert.equal(b.positions[0].lastCheck, T0 + 5 * MIN);
    b = go({}, [100, e - 6.1]).books; assert.match(b.ctrl.closed[0].why, /kâr al 3R/); near(b.ctrl.balance, 1000 + 2.5 * 2 + 2.5 * 6 - fee(2.5, e - 2, C.MAKER_FEE) - fee(2.5, e - 6, C.MAKER_FEE), 'hedef'); assert.match(b.tp25.closed[0].why, /kâr al 2.5R/); assert.match(b.lev.closed[0].why, /kâr al 2R/);
    b = go({}, [100, e - 2]).books; near(b.lev.positions[0].sl, e - 1, 'lev kilidi 0.5R'); const p = b.pyr.positions[0], px = (e - 2) * (1 - C.SLIP); near(p.qty, 7.5); near(p.entry, (e * 5 + px * 2.5) / 7.5, 'ortalama'); near(b.pyr.balance, 1000);
    { const l = no(['short5', 'genis'], { dir: 'LONG' }), up = 100 * (1 + C.SLIP); clock.now = T0 + 15 * MIN; lstep(l, { k5: five([up + 2, 100]), prices: { AAA: 102 } }); const P = l.books.pyr.positions[0]; near(P.entry, (up * 5 + (up + 2) * (1 + C.SLIP) * 2.5) / 7.5, 'LONG ortalaması'); near(P.qty, 7.5); assert.deepEqual(l.log.filter(x => x.id === 'pyr').at(-1), { t: T0 + 5 * MIN, id: 'pyr', coin: 'AAA', msg: 'LONG +1R · pozisyona %50 eklendi, stop başa baş noktasında' }); }
    b = go({}, [100, e - 4], [e - 2.4, e - 4]).books; near(b.ctrl.positions[0].sl, e - 2, 'iz 2 ATR'); assert.match(b.t15.closed[0].why, /iz süren/); near(b.t15.closed[0].R, 0.5 + 0.5 * 1.25, 'iz 1.5 ATR', 0.02);
    b = go({ flow: 3, plan: { ok: true, stopDist: 20, atrS: 1 } }, [e * (1 + 1 / 30 - 0.005) + 0.001, 99]).books.lev30; assert.match(b.closed[0].why, /likidasyon/); near(b.balance, 1000 - 100 - 3000 / e * (taker(e * (1 + 1 / 30)) - e * (1 + 1 / 30)) - fee(3000 / e, taker(e * (1 + 1 / 30)), C.FEE), 'teminat gider', 1e-9); void W; },
  'laboratuvar: kapanan işlem bir kez kapanır': () => {
    const lab = no([], {}), e = 100 * (1 - C.SLIP), out = (e + 2) * (1 + C.SLIP); clock.now = T0 + 20 * MIN; lstep(lab, { k5: five([e + 2, 99], [e + 3, 90], [e + 4, 80]) }); each(lab, (b, id) => assert.deepEqual([b.n, b.closed.length, b.positions.length, b.closed[0].closedAt], [1, 1, 0, T0 + 5 * MIN], id)); near(lab.books.ctrl.balance, 1000 - 5 * (out - e) - 5 * (out + e) * C.FEE); },
  'laboratuvar: sermaye açık işlemlerin kâr ve zararını da sayar': () => {   // LONG +20 $; the SHORT's coin has no price now: its last one, −10 $
    const open = [{ ...pos('LONG', { coin: 'UP' }), qty: 5, qty0: 5, mark: 100, rSum: 0, realized: 0, atrS: 1 }, { ...pos('SHORT', { coin: 'YOK' }), qty: 5, qty0: 5, mark: 102, rSum: 0, realized: 0, atrS: 1 }], lab = freshLab(T0); clock.now = T0; each(lab, b => { b.positions = structuredClone(open); }); lstep(lab, { rows: [row()], prices: { AAA: 100, UP: 104 } });
    for (const [id, share] of [['ctrl', 0.01], ['x2', 0.02], ['w20', 0.0025]]) { const b = lab.books[id]; assert.equal(b.positions.length, 3); near(b.positions[2].qty * 2, 1010 * share, id); assert.equal(b.day.eq, 1010); near(b.peak, 1010 - b.positions[2].qty * 100 * C.SLIP, 'zirve', 1e-6); } },
  'laboratuvar: günlük sınır açık zararla da dolar; kalıcı olan o gün açılmaz': () => {
    const lab = no([], {}), took = o => { lstep(lab, o); return ['ctrl', 'sticky', 'nodl'].map(id => lab.books[id].positions.some(p => p.coin === 'BBB')); }, r = [row({ coin: 'BBB' })], loss = x => ({ prices: { AAA: 100 * (1 - C.SLIP) + x / 5, BBB: 100 } }), start = lab.books.ctrl.day.eq; assert.equal(start, 1000); clock.now = T0 + 15 * MIN; const sum = x => 1000 - x - (1000 - lab.books.ctrl.balance);
    each(lab, b => { b.day.eq = sum(0); }); assert.deepEqual(took({ rows: r, ...loss(19.9) }), [true, true, true]); each(lab, b => { b.positions = b.positions.filter(p => p.coin !== 'BBB'); }); assert.deepEqual(took({ rows: r, ...loss(20.1) }), [false, false, true]); clock.now += 15 * MIN; assert.deepEqual(took({ rows: r, ...loss(5) }), [true, false, true]); clock.now = T0 + DAY; assert.deepEqual(took({ rows: r, ...loss(5) }), [true, true, true]); },
  'laboratuvar: ters sinyal ve ters haber kapatır': () => {
    const go = (o, r) => { const lab = no(r?.dir === 'LONG' ? ['short5', 'genis'] : [], r); clock.now = T0 + 15 * MIN; lstep(lab, { ...o }); return NORMAL.filter(id => lab.books[id].positions.length); }, m = (longs, shorts) => ({ matrix: [{ coin: 'AAA', longs, shorts }] }), noS5 = NORMAL.filter(x => x !== 'short5' && x !== 'genis');
    assert.deepEqual([go(m(2, 0)), go(m(3, 0)), go(m(0, 4))], [NORMAL, [], NORMAL]); assert.deepEqual([go({ ...m(0, 3), newsOf: () => 3.49 }), go({ ...m(0, 3), newsOf: () => 3.5 }), go({ ...m(0, 3), newsOf: () => -4 })], [NORMAL, ['nonews'], NORMAL]); assert.deepEqual([go({ ...m(3, 0), newsOf: () => -3.5 }, { dir: 'LONG' }), go(m(0, 3), { dir: 'LONG' })], [['nonews'], []]); void noS5; },
  'laboratuvar: günlük kayıp sınırı (%2; ×2 %4, ×3 %6, lev %4, lev30 %10), kalıcı olan o gün açılmaz': () => {
    const day = lab => each(lab, b => { b.day = { d: '2026-12-20', eq: 1000, hit: false }; }), at = (eq, set) => { const lab = freshLab(T0); clock.now = T0; day(lab); each(lab, b => { b.balance = eq; b.eqH = [[T0 - 25 * HOUR, 2000]]; }); set?.(lab); return refused(lab, {}); }, free = ['nodl', 'w20', 'short5', 'genis'], who = l => NORMAL.filter(x => !free.includes(x) && !l.includes(x));
    assert.deepEqual(at(980.1), []); assert.deepEqual(at(980), who(['x2', 'x3', 'lev', 'lev30'])); assert.deepEqual(at(960), who(['x3', 'lev30'])); assert.deepEqual(at(940), who(['lev30'])); assert.deepEqual(at(900), who([])); assert.deepEqual(at(1000, l => each(l, b => { b.day.hit = true; })), ['sticky']); const l = freshLab(T0); day(l); each(l, b => { b.balance = 900; b.day.hit = true; b.day.d = '2026-12-19'; }); assert.deepEqual(refused(l, {}), []); },
  'laboratuvar: w20 ve short5 koruması %3, sonra 24 saat yarım büyüklük': () => {
    { const lab = freshLab(T0); clock.now = T0; each(lab, b => { b.balance = 1000.1234; }); lstep(lab, {}); assert.deepEqual([lab.books.w20.eqH.at(-1)[1], lab.books.ctrl.day.eq], [1000.1234, 1000.1234], 'zirve ya da gün başı yuvarlandı'); }
    const go = (hi, ago = HOUR) => { const lab = no([], {}, {}, l => each(l, b => { b.eqH = [[T0 - HOUR, 1000]]; })); clock.now = T0 + 15 * MIN; each(lab, b => { b.eqH = [[clock.now - ago, hi]]; }); lstep(lab, { prices: { AAA: 100, BBB: 100 }, rows: [row({ coin: 'BBB' })] }); return lab; };
    let l = go(1000 / 0.9705); assert.equal(l.books.w20.positions.length, 2); l = go(1000 / 0.9695); for (const id of ['w20', 'short5']) { assert.deepEqual(l.books[id].positions.map(p => p.coin), ['BBB']); assert.match(l.books[id].closed[0].why, /koruma/); assert.equal(l.books[id].pause, clock.now + DAY); near(l.books[id].positions[0].r * l.books[id].positions[0].qty0 / l.books[id].balance, (id === 'w20' ? 0.0025 : 0.01) / 2, 'yarım', 1e-6); } assert.equal(l.books.ctrl.positions.length, 2);
    { const shut = (o, prices) => { const x = freshLab(T0); clock.now = T0; x.books.w20.eqH = [[T0 - HOUR, 2000]]; x.books.w20.positions = [{ ...pos('SHORT'), mark: 99, rSum: 0, realized: 0, atrS: 1, ...o }]; lstep(x, { prices }); return [x.books.w20.closed[0].why, x.books.w20.closed[0].R]; }, R = px => +((100 - px * (1 + C.SLIP)) / 2).toFixed(2), why = 'koruma: 24 saatlik zirveden %3 düşüş'; assert.deepEqual([shut({}, { AAA: 98 }), shut({}, {})], [[why, R(98)], [why, R(99)]]); }
    l = go(2000, DAY + 1); assert.equal(l.books.w20.positions.length, 2); l = freshLab(T0); clock.now = T0; each(l, b => { b.pause = T0; }); lstep(l, { rows: [row()] }); assert.equal(risk(l.books.w20), 0.25); },
  'laboratuvar: fiyatı olmayan coin 24 saat sonra son fiyattan kapanır': () => { const lab = no([], {}); clock.now = T0 + HOUR; lstep(lab, { prices: { AAA: 98 } }); clock.now += 1; const t = clock.now; lstep(lab, { prices: {} }); clock.now = t + DAY; lstep(lab, { prices: {} }); assert.deepEqual(holds(lab), NORMAL); clock.now += 1; lstep(lab, { prices: {}, k5: c => [{ t: clock.now, o: 100, h: 200, l: 1, c: 100 }] }); assert.deepEqual(holds(lab), []); each(lab, (b, id) => assert.equal(b.n, 1, id + ' iki kez kapandı')); assert.match(lab.books.ctrl.closed[0].why, /24 saattir yok/); near(lab.books.ctrl.closed[0].R, 0.97, 'R', 0.05); },
  'laboratuvar: hisse gibi sayılar: sermaye, zirve, düşüş': () => { const lab = no([], {}); clock.now = T0 + HOUR; lstep(lab, { prices: { AAA: 98 } }); const b = lab.books.ctrl; near(b.equity, 1000 + 5 * (100 * (1 - C.SLIP) - 98), 'sermaye', 1e-5); lstep(lab, { prices: { AAA: 103 } }); near(b.maxDD, 5 * 5 / b.peak * 100, 'düşüş', 1e-4); },
  // ==== the breakout book
  'kırılım defteri: SHORT tarafı, yazılar, sermaye': () => {
    const H4 = 4 * HOUR, bar4 = Math.floor(T0 / H4) * H4 - H4, x = (o = {}) => ({ t: bar4, c: 100, s: -1, st: -0.6, atr: 2, ...o }), D = lab => lab.books.dc60, go = (lab, X, o = {}) => lstep(lab, { dcTop: Object.keys(X), dcOf: c => X[c] || null, prices: Object.fromEntries(Object.keys(X).map(c => [c, 100])), ...o }), fresh = (X, o) => { clock.now = T0; return go(freshLab(T0), X, o); }, e = 100 * (1 - C.SLIP);
    let lab = fresh({ AAA: x() }), p = D(lab).positions[0]; assert.deepEqual({ ...p }, { id: 'AAA-' + T0, coin: 'AAA', dir: 'SHORT', entry: e, qty: 2, qty0: 2, notional: 2 * e, r: 5, sl: e + 5, tp: null, be: false, partial: false, openedAt: T0, lastCheck: T0, trailT: bar4, rSum: 0, realized: 0, lev: 0.2, mark: 100, upnl: -0.06 }); assert.equal(D(lab).balance, 1000); assert.equal(D(lab).equity, 999.94); near(D(lab).maxDD, 0.006, 'düşüş', 1e-6); assert.equal(D(lab).peak, 1000);
    assert.deepEqual(lab.log, [{ t: T0, id: 'dc60', coin: 'AAA', msg: 'SHORT açıldı @ 100 · 10 günlük en düşük kapanış kırıldı · stop 104.97 (2.5 ATR)' }]); assert.equal(fresh({ AAA: x({ s: 1 }) }).log[0].msg, 'LONG açıldı @ 100 · 10 günlük en yüksek kapanış kırıldı · stop 95.030 (2.5 ATR)'); near(D(fresh({ AAA: x({ atr: 0.1 }) })).positions[0].notional, 3000, 'en fazla 3 katı'); assert.equal(D(fresh({ AAA: x({ atr: 0.7 }) })).positions[0].lev, 0.57);
    clock.now = T0 + 10 * MIN; go(lab, { AAA: x() }, { k5: five([e + 4.9, 95], [e + 4.9, 95]) }); assert.equal(p.lastCheck, T0 + 10 * MIN); assert.equal(D(lab).n, 0); go(lab, { AAA: x() }, { k5: five([e + 9, 95], [e + 9, 95]) }); assert.equal(D(lab).n, 0, 'bakılan mum bir daha sayılmaz');
    clock.now = T0 + H4; go(lab, { AAA: x({ t: bar4 + H4, c: 90, s: 0 }) }); near(p.sl, 95, 'stop iz sürer'); clock.now += H4; go(lab, { AAA: x({ t: bar4 + 2 * H4, c: 93, s: 0 }) }); near(p.sl, 95, 'geri gitmez'); const twin = structuredClone(lab), fee = px => 2 * (e + px) * C.FEE; clock.now += H4;
    go(lab, { AAA: x({ t: bar4 + 3 * H4, c: 101, s: 1 }) }); assert.equal(D(lab).closed[0].why, 'ters yönde kırılım'); assert.deepEqual(D(lab).positions.map(q => q.dir), ['LONG']); near(D(lab).balance, 1000 + 2 * (e - 100 * (1 + C.SLIP)) - fee(100 * (1 + C.SLIP)), 'ters kırılım');
    const at = clock.now - 5 * MIN, k = (o, h, l) => ({ k5: () => [{ t: at, o, h, l, c: o }, { t: at + 5 * MIN, o, h: 200, l, c: o }] }), px = s => s * (1 + C.SLIP); for (const [o, fill] of [[94, 95], [97, 97]]) { const l = structuredClone(twin); go(l, { AAA: x({ t: bar4 + 3 * H4, c: 93, s: 0 }) }, k(o, 98, 93)); assert.equal(D(l).n, 1); assert.deepEqual([D(l).closed[0].why, D(l).closed[0].closedAt], ['iz süren stop', at + 5 * MIN]); near(D(l).balance, 1000 + 2 * (e - px(fill)) - fee(px(fill)), 'SHORT stopu ' + o); }
    // equity: the open results count in the size of the next one; a coin without a price keeps its last one, after 24 hours it is closed there
    const l = structuredClone(twin), now = clock.now, w = { t: bar4 + 3 * H4, s: 0, c: 93 }; go(l, { AAA: x(w), BBB: x({ ...w, s: 1 }) }, { prices: { AAA: 80, BBB: 100 } }); near(D(l).positions[1].qty * 5, (1000 + 2 * (e - 80)) * 0.01, 'boyut'); near(D(l).equity, 1000 + 2 * (e - 80) - D(l).positions[1].qty * 0.03, 'sermaye', 1e-5);
    clock.now = now + MIN; go(l, {}, { prices: { BBB: 100 } }); assert.deepEqual(D(l).positions.map(q => [q.coin, q.mark]), [['AAA', 80], ['BBB', 100]]); clock.now = now + MIN + DAY; go(l, {}, { prices: { BBB: 100 } }); assert.equal(D(l).n, 0); clock.now += 1; go(l, {}, { prices: { BBB: 100 }, k5: c => (c === 'AAA' ? [{ t: clock.now, o: 200, h: 200, l: 1, c: 100 }] : null) }); assert.deepEqual([D(l).n, D(l).closed[0].why], [1, 'fiyatı 24 saattir yok (listeden kalkmış olabilir) · son fiyattan kapatıldı']); near(D(l).balance, 1000 + 2 * (e - px(80)) - fee(px(80)), 'son fiyat'); },
  'kırılım defteri (dc60)': () => {
    const H4 = 4 * HOUR, bar4 = Math.floor(T0 / H4) * H4 - H4, x = (o = {}) => ({ t: bar4, c: 100, s: 1, st: 0.6, atr: 2, ...o }), D = lab => lab.books.dc60, go = (lab, X, o = {}) => lstep(lab, { dcTop: Object.keys(X), dcOf: c => X[c] || null, prices: Object.fromEntries(Object.keys(X).map(c => [c, 100])), ...o }), fresh = X => { clock.now = T0; return go(freshLab(T0), X); };
    let b = D(fresh({ AAA: x(), BBB: x({ s: -1, st: -0.7 }), CCC: x({ s: 0 }), OLD: x({ t: bar4 - H4 }), WILD: x({ atr: 6.01 }), OK15: x({ atr: 5.99 }) })); assert.deepEqual(b.positions.map(p => p.coin + ' ' + p.dir), ['BBB SHORT', 'AAA LONG', 'OK15 LONG']);        // the strongest first
    const p = b.positions[1], e = 100 * (1 + C.SLIP); near(p.sl, e - 5, 'stop 2.5 ATR'); near(p.r * p.qty0, 10, 'risk %1'); assert.equal(D(fresh(Object.fromEntries(Array.from({ length: 9 }, (_, i) => ['K' + i, x()])))).positions.length, 5);
    let lab = fresh({ AAA: x() }); clock.now = T0 + 15 * MIN; go(lab, { AAA: x({ c: 110 }) }); near(D(lab).positions[0].sl, e - 5, 'aynı mumda stop oynamaz'); clock.now = T0 + H4; go(lab, { AAA: x({ t: bar4 + H4, c: 110, s: 1 }) }); near(D(lab).positions[0].sl, 105, 'stop iz sürer'); clock.now += H4; go(lab, { AAA: x({ t: bar4 + 2 * H4, c: 107, s: 0 }) }); near(D(lab).positions[0].sl, 105, 'geri gitmez');
    clock.now += H4; go(lab, { AAA: x({ t: bar4 + 3 * H4, c: 99, s: -1 }) }); assert.match(D(lab).closed[0].why, /ters yönde kırılım/); assert.deepEqual(D(lab).positions.map(q => q.dir), ['SHORT']);
    lab = fresh({ AAA: x() }); clock.now = T0 + 5 * MIN; go(lab, { AAA: x() }, { k5: five([101, e - 5, 100]) }); assert.match(D(lab).closed[0].why, /iz süren stop/); near(D(lab).balance, 1000 - 2 * (e - (e - 5) * (1 - C.SLIP)) - 2 * (e + (e - 5) * (1 - C.SLIP)) * C.FEE, 'stop fiyatı'); assert.deepEqual(D(lab).positions, [], 'aynı mumda yeniden girdi');
    lab = fresh({ AAA: x() }); clock.now = T0 + 5 * MIN; go(lab, { AAA: x() }, { k5: five([91, 89, 90]) }); near(D(lab).balance, 1000 - 2 * (e - 90 * (1 - C.SLIP)) - 2 * (e + 90 * (1 - C.SLIP)) * C.FEE, 'boşluklu açılış'); },
};
// Results of the code of 24 Dec 2026, whose charts and plans were checked against the backtest: a change that is not meant to touch them must keep them.
const GOLD = {
  charts: [{ LONG: 105, SHORT: 128, NEUTRAL: 167 }, -60, 20139.2, 'SSLSSSNLLLNNSNLSNSLLNSNNSLNLNNNLNLSSNNNN'],
  plans: [{ tamam: 116, 'desteğe': 92, dirence: 84, '1s': 8 }, 2.2746, 1162.82],
  basket: ['C15 0.0506', 'C20 0.0417', 'C21 0.0410', 'C38 -0.0396', 'C10 -0.0430', 'C34 -0.0523'],
};
await run('birim', tests);
