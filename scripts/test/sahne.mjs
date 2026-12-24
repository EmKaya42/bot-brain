// Whole checks of the main bot (lib/engine.js) in prepared scenes: a small exchange where every chart, price, volume and flow is chosen, so each rule
// of the engine is tried just below and just above its limit, with sizes and results worked out by hand.
// Run: [V=1] [LIB=<another lib folder>] node scripts/test/sahne.mjs [part of a name]
import assert from 'node:assert/strict';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { clock, fakeTime, run, CORE, MIN, HOUR, DAY } from './piyasa.mjs';

const FILE = join(process.env.TMPDIR || tmpdir(), `botbrain-sahne-${process.pid}.json`);
Object.assign(process.env, { LOCAL_STORE: '1', LOCAL_STORE_FILE: FILE });
const lib = resolve(process.env.LIB || join(import.meta.dirname, '../../lib')), part = f => import(pathToFileURL(join(lib, f)).href);
const T0 = Date.UTC(2026, 11, 20, 10, 10); fakeTime(T0);
const quiet = []; console.error = m => quiet.push(String(m));
const { CONFIG: C } = await part('config.js'), { runTick, freshState } = await part('engine.js'), { newPosition } = await part('strategy.js');
const near = (a, b, what = '', tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what} ${a}, olması gereken ${b}`);

// ---- the exchange. A coin: { price, vol ($ a day), votes: 'SSSS' (5m 15m 1H 4H; S falls, L rises, N flat), taker (buys / sells), oi, funding, bin,
// chg, m1 / m5: t => [high, low] for the minute and 5-minute candles since a position was opened }
const LEN = { '1m': MIN, '5m': 5 * MIN, '15m': 15 * MIN, '1H': HOUR, '4H': 4 * HOUR }, SPOT = { '5m': 0, '15m': 1, '1H': 2, '4H': 3 };
const QUIET = [[T0 - HOUR, 'A quiet day']];
let M = {}, news = QUIET, fng = 50, asked = [], down = () => false;
const coin = o => ({ price: 100, vol: 5e6, votes: 'NNNN', taker: 1, oi: 0, funding: 0, bin: 0.5, chg: 0, ...o });
const S = o => coin({ votes: 'SSSS', ...o });
function bars(x, bar, limit, after) {
  const len = LEN[bar], now = clock.now, last = Math.floor(now / len) * len, out = [], own = bar === '1m' ? x.m1 : bar === '5m' ? x.m5 : null, v = x.votes[SPOT[bar]];
  // S: 0.6% down, 0.35% up, and so on: price under its averages, RSI 35, no old low in the way (score -3.5). L is its mirror (+3.5). N: up and down
  // on the spot (0), and so are the 1-minute candles
  const at = i => { const x = Math.ceil((i + 1) / 2) * 0.006 - Math.floor((i + 1) / 2) * 0.0035; return v === 'S' ? 1 + x : v === 'L' ? 1 - x : 1 + [0, 0.0004, 0.0008, 0.0004][i % 4]; };
  for (let t = after ? Math.min(last, after - len) : last; out.length < limit && t > last - 1440 * len; t -= len) {
    const i = Math.round((last - t) / len), c = x.price * at(i), o = x.price * at(i + 1), hl = own?.(t, now) || [Math.max(o, c) * 1.0005, Math.min(o, c) * 0.9995];
    out.push([t, o, hl[0], hl[1], c, 0, 0, 1000, t + len <= now ? '1' : '0'].map(String));
  }
  return out;
}
const okx = data => new Response(JSON.stringify({ code: '0', data }));
globalThis.fetch = async input => {
  const u = new URL(String(input)), q = u.searchParams, x = M[(q.get('ccy') || q.get('instId') || q.get('symbol') || '').replace(/-USDT-SWAP$|USDT$/, '')], p = u.pathname; asked.push(u);
  if (down(u)) return new Response('', { status: 503 });
  if (u.host.includes('coindesk')) return new Response(news.map(([t, title]) => `<item><title>${title}</title><pubDate>${new Date(t).toUTCString()}</pubDate></item>`).join(''));
  if (/cointelegraph|decrypt/.test(u.host)) return new Response('');
  if (u.host.includes('alternative.me')) return new Response(JSON.stringify({ data: [{ value: String(fng), value_classification: 'Neutral' }] }));
  if (p.endsWith('/klines')) return new Response(JSON.stringify([0, 1, 2, 3, 4].map(i => [0, '100', 0, 0, String(100 + (i === 3 ? x.chg : 0)), '10', 0, 0, 0, String(10 * x.bin)])));
  if (p.endsWith('/aggTrades')) return new Response('[]');
  if (p.endsWith('/tickers')) return okx(Object.entries(M).filter(([, x]) => x.price).map(([c, x]) => ({ instId: c + '-USDT-SWAP', last: String(x.price), bidPx: String(x.price), askPx: String(x.price), volCcy24h: String(x.vol / x.price) })));
  if (p.endsWith('/instruments')) return okx(Object.keys(M).map(c => ({ instId: c + '-USDT-SWAP', settleCcy: 'USDT', state: 'live', instCategory: '1', expTime: '' })));
  if (p.endsWith('/candles')) return okx(x ? bars(x, q.get('bar'), +q.get('limit'), +(q.get('after') || 0)) : []);
  if (p.endsWith('/taker-volume')) return okx(Array.from({ length: 6 }, (_, i) => [String(i), '100', String(100 * x.taker)]));
  if (p.endsWith('/open-interest-volume')) return okx(Array.from({ length: 13 }, (_, i) => [String(i), String(i ? 1000 : 1000 + 10 * x.oi)]));
  if (p.endsWith('/long-short-account-ratio')) return okx([['0', '1']]);
  if (p.endsWith('/funding-rate')) return okx([{ fundingRate: String(x.funding) }]);
  throw new Error('beklenmeyen istek ' + u);
};

// ---- a scene: the account after one quiet check, changed by `set`, then one check at `now`
let BASE;
const core = () => Object.fromEntries(CORE.map(c => [c, coin()]));
async function scene({ coins = {}, set, now = T0, feed = QUIET, fear = 50, fail = () => false } = {}) {
  M = { ...core(), ...coins }; news = feed; fng = fear; asked = []; down = fail; clock.now = now; quiet.length = 0;
  const st = structuredClone(BASE); st.universe = { t: now, coins: Object.keys(M) }; st.lastTick = now - 15 * MIN; set?.(st); writeFileSync(FILE, JSON.stringify(st));
  return runTick({ source: 'test' });
}
const saved = () => JSON.parse(readFileSync(FILE, 'utf8'));
const own = (name, o = {}) => ({ ...newPosition({ coin: name, dir: 'SHORT', price: 100, stopDist: 2, equity: 1000, risk: 0.002, now: T0 - HOUR }), entry: 100, sl: 102, tp: 94, best: 100, qty: 1, qty0: 1, notional: 100, strat: 2, atrS: 1, lastCheck: T0 - 15 * MIN, votes: '', reason: 'test', ctx: { v: 2, agree: 3, flow: 0, fng: 50, h4: 'with' }, ...o });
const has = (st, c) => st.positions.some(p => p.coin === c), shut = (st, c) => st.closed.find(x => x.coin === c), row = (st, c) => st.matrix.find(r => r.coin === c);
const trades = n => Array.from({ length: n }, (_, i) => `T${String(i).padStart(2, '0')}`);
const F = C.FEE, SL = C.SLIP, basket = C.BASKET; C.BASKET = null;      // the basket has its own test (birim.mjs, motor.mjs)
M = core(); { const st = freshState(); clock.now = T0 - HOUR; writeFileSync(FILE, JSON.stringify(st)); BASE = await runTick({ source: 'test' }); assert.equal(BASE.lastError, null); }

const tests = {
  // ==== entries
  'giriş: fiyat, stop, hedef ve büyüklük elle hesaplanan gibi': async () => {
    const st = await scene({ coins: { AAA: S() } }), p = st.positions[0]; assert.equal(st.lastError, null); assert.equal(st.positions.length, 1, row(st, 'AAA')?.reason); assert.equal(p.dir, 'SHORT');
    near(p.entry, 100 * (1 - SL), 'giriş'); near(p.r * p.qty, 1000 * C.RISK, 'risk'); near(p.sl, p.entry + p.r, 'stop'); near(p.tp, p.entry - 3 * p.r, 'hedef'); assert.ok(p.r >= 1 && p.r <= 4); assert.equal(st.balance, 1000); near(st.equity, 1000 + p.qty * (p.entry - 100), 'sermaye', 1e-5); assert.equal(p.openedAt, T0); assert.equal(p.lastCheck, T0);
    assert.deepEqual(saved().positions.map(x => x.coin), ['AAA']); assert.deepEqual(st.audit.list, []); },
  'giriş: 4 grafiğin 3\'ü, 1s ve 4s şart, LONG açılmaz': async () => { const st = await scene({ coins: { A3: S({ votes: 'NSSS' }), A2: S({ votes: 'NNSS' }), A1H: S({ votes: 'SSNS' }), A4H: S({ votes: 'SSSN' }), AX: S({ votes: 'LSSS' }), AL: S({ votes: 'LLLL' }) } }); assert.deepEqual(st.positions.map(p => p.coin), ['A3']); assert.match(row(st, 'AL').reason, /LONG açmıyor/); },
  'giriş: günlük hacim en az 1 milyon $': async () => { const st = await scene({ coins: { LOW: S({ vol: 999_000 }), OK: S({ vol: 1_000_100 }) } }); assert.deepEqual(st.positions.map(p => p.coin), ['OK']); },
  'giriş: haber puanı 2 ve üstü SHORT\'u engeller': async () => { const go = async t => has(await scene({ coins: { ZEC: S() }, feed: [[T0, t]] }), 'ZEC'); assert.equal(await go('ZEC hits record high'), false); assert.equal(await go('ZEC rally'), true); assert.equal(await go('ZEC hacked'), true); },
  'giriş: 10 günlük gidiş aşağı olmalı': async () => { const up = { ...S(), votes: 'SSSS' }; for (const [mom, ok] of [[-0.0001, true], [0, false], [0.0001, false], [null, false]]) { const st = await scene({ coins: { AAA: up }, set: s => { s.cache.AAA = Object.fromEntries(['1H', '4H'].map(tf => [tf, { t: T0, chk: T0, vote: 'SHORT', score: -3, rsi: 40, notes: [], mom }])); } }); assert.equal(has(st, 'AAA'), ok, `${mom}`); } },
  'giriş: kapanıştan sonra 30 dakika beklenir': async () => { for (const [t, ok] of [[1, false], [0, true]]) assert.equal(has(await scene({ coins: { AAA: S() }, set: s => { s.cooldown.AAA = T0 + t; } }), 'AAA'), ok); },
  'giriş: para akışı eksi ise yok': async () => { const at = async o => { const st = await scene({ coins: { AAA: S(o) } }); return [row(st, 'AAA').flow, has(st, 'AAA')]; };
    assert.deepEqual(await at({}), [0, true]); assert.deepEqual(await at({ taker: 1.081 }), [-1, false]); assert.deepEqual(await at({ taker: 1.08 }), [0, true]); assert.deepEqual(await at({ taker: 0.919 }), [1, true]); assert.deepEqual(await at({ taker: 0.92 }), [0, true]);
    assert.deepEqual(await at({ bin: 0.551 }), [-1, false]); assert.deepEqual(await at({ bin: 0.55 }), [0, true]); assert.deepEqual(await at({ bin: 0.449 }), [1, true]); assert.deepEqual(await at({ bin: 0.45 }), [0, true]);
    assert.deepEqual(await at({ funding: 0.00051 }), [1, true]); assert.deepEqual(await at({ funding: 0.0005 }), [0, true]); assert.deepEqual(await at({ taker: 0.5, bin: 0.4, funding: -0.00051 }), [1, false]); assert.deepEqual(await at({ taker: 0.5, bin: 0.4, funding: -0.0005 }), [2, false]);
    assert.deepEqual(await at({ oi: 0.31, chg: -1 }), [1, true]); assert.deepEqual(await at({ oi: 0.3, chg: -1 }), [0, true]); assert.deepEqual(await at({ oi: 0.31, chg: 1 }), [-1, false]); assert.deepEqual(await at({ oi: -5, chg: -1 }), [0, true]); },
  'para akışı verisi üç coinde art arda gelmezse bot bunu bildirir': async () => {
    const go = async (n, path, gap) => { const st = await scene({ coins: Object.fromEntries(trades(n).map(c => [c, S()])), fail: u => u.pathname.endsWith(path), set: s => { s.flowGap = gap; } }); assert.equal(st.lastError, null); assert.equal(st.positions.length, n, 'veri yokken giriş sürer'); return [st.audit.now.filter(x => /para akışı/.test(x)), st.flowGap]; };
    assert.deepEqual(await go(2, '/taker-volume'), [[], { taker: ['T00', 'T01'], funding: [] }]); const [t3, g3] = await go(3, '/taker-volume'); assert.match(t3.join(), /^para akışı: alıcı\/satıcı verisi art arda 3 coin için gelmedi$/); assert.equal(g3.taker.length, 3);
    assert.match((await go(1, '/funding-rate', { taker: [], funding: ['X', 'Y'] }))[0].join(), /^para akışı: fonlama verisi art arda 3 coin/); assert.deepEqual(await go(1, '/taker-volume', { taker: ['T00', 'X'], funding: [] }), [[], { taker: ['T00', 'X'], funding: [] }], 'aynı coin iki kez sayılmaz');
    assert.deepEqual(await go(1, '/yok', { taker: ['X', 'Y', 'Z'], funding: ['X', 'Y', 'Z'] }), [[], { taker: [], funding: [] }], 'veri gelince sayaç sıfırlanır');
    const lab = await scene({ coins: { LL: S({ votes: 'LLLL' }) }, fail: u => u.pathname.endsWith('/taker-volume') }); assert.deepEqual(lab.flowGap, { taker: ['LL'], funding: [] }, 'laboratuvarın sorduğu da sayılır');
  },
  'giriş: fonlama −%0.01\'in altındaysa SHORT kalabalık, girilmez': async () => { for (const [funding, ok] of [[-0.0001, true], [-0.000101, false], [0.0004, true]]) { const st = await scene({ coins: { AAA: S({ funding }) } }); assert.equal(has(st, 'AAA'), ok, `${funding}`); if (!ok) assert.match(row(st, 'AAA').reason, /fonlama/); } },
  'giriş: stoptan sonra 6 saat daha sıkı şart': async () => { const go = async (o, t = 1) => has(await scene({ coins: { AAA: S(o) }, set: s => { s.learn.rules['AAA:SHORT'] = { until: T0 + t, why: 'x' }; } }), 'AAA'); assert.deepEqual([await go({ votes: 'NSSS', taker: 0.5 }), await go({}), await go({ taker: 0.5 }), await go({ votes: 'NSSS' }, 0)], [false, false, true, true]); },
  'giriş: tek yer varsa en iyi sinyal': async () => { const was = C.MAX_OPEN; C.MAX_OPEN = 1; try { const st = await scene({ coins: { A1: S({ votes: 'NSSS' }), A2: S({ taker: 0.5 }), A3: S({ taker: 0.5, bin: 0.4 }), A4: S() }, set: s => { s.config.maxOpen = 1; } }); assert.deepEqual(st.positions.map(p => p.coin), ['A3']); assert.match(row(st, 'A2').reason, /en fazla açık pozisyon/); } finally { C.MAX_OPEN = was; } },
  'giriş: bir kontrolde en çok 12 para akışı sorgusu, laboratuvar için 4 daha': async () => { const st = await scene({ coins: Object.fromEntries(trades(20).map(c => [c, S()])) }); assert.equal(st.positions.length, 12); assert.equal(st.matrix.filter(r => /sırada/.test(r.reason)).length, 8); assert.equal(asked.filter(u => u.pathname.endsWith('/taker-volume')).length, 16); },
  'giriş: 20 pozisyon; son 40 işlem ekside ise 12': async () => { const go = async (open, list) => (await scene({ coins: Object.fromEntries(trades(26).map(c => [c, S()])), set: s => { s.positions = trades(26).slice(0, open).map(c => own(c, { qty: 0.01, qty0: 0.01 })); s.closed = list; } })), list = (n, sum) => Array.from({ length: n }, (_, i) => ({ id: 'x' + i, coin: 'X', dir: 'SHORT', R: i ? 0 : sum, pnl: 0, why: '', closedAt: T0 - DAY, openedAt: T0 - 2 * DAY }));
    assert.equal((await go(15, [])).positions.length, 20); assert.equal((await go(20, [])).positions.length, 20); assert.equal((await go(10, list(40, -0.01))).positions.length, 12); assert.equal((await go(10, list(40, 0))).positions.length, 20); assert.equal((await go(10, list(39, -5))).positions.length, 20); assert.equal((await go(14, list(40, -1))).positions.length, 14); assert.equal((await go(10, [...list(40, 1), { ...list(1, 0)[0], R: -50 }])).positions.length, 20); },
  'giriş: tek yer kalınca puanı yüksek olan, puanlar eşitse günlük hacmi büyük olan girer': async () => {   // the order of the list must not decide
    const go = async coins => { const st = await scene({ coins, set: s => { s.positions = trades(19).map(c => own(c, { qty: 0.01, qty0: 0.01 })); } }); assert.equal(st.positions.length, 20); return st.positions.map(p => p.coin).find(c => Object.hasOwn(coins, c)); };
    assert.equal(await go({ KUCUK: S({ vol: 3e6 }), BUYUK: S({ vol: 9e6 }), ORTA: S({ vol: 6e6 }) }), 'BUYUK'); assert.equal(await go({ BUYUK: S({ vol: 9e6 }), KUCUK: S({ vol: 3e6 }) }), 'BUYUK');
    assert.equal(await go({ BUYUK: S({ vol: 9e6 }), AKISLI: S({ vol: 3e6, taker: 0.5 }) }), 'AKISLI'); },
  'giriş: risk iki stoptan sonra yarı, korumadan sonraki 24 saatte yarı, sermayeye göre': async () => { const r = async set => { const p = (await scene({ coins: { AAA: S() }, set })).positions.find(p => p.coin === 'AAA'); return +(p.r * p.qty / 1000 / C.RISK).toFixed(4); };
    assert.deepEqual([await r(), await r(s => { s.learn.riskMult = 0.5; }), await r(s => { s.pauseUntil = T0 + 1; }), await r(s => { s.pauseUntil = T0; }), await r(s => { s.pauseUntil = T0 + 1; s.learn.riskMult = 0.5; }), await r(s => { s.balance = 1100; })], [1, 0.5, 0.5, 1, 0.25, 1.1]);
    near(await r(s => { s.positions = [own('ETH', { upnl: -40, entry: 100, qty: 0.01, qty0: 0.01 })]; }), 0.96, 'açık zarar', 1e-3); },
  'giriş: açık olan coine ikinci pozisyon yok': async () => { const st = await scene({ coins: { AAA: S() }, set: s => { s.positions = [own('AAA')]; } }); assert.equal(st.positions.length, 1); assert.equal(st.positions[0].entry, 100); },

  // ==== exits
  'çıkış: girişten önce açılan mum stopu çalıştırmaz, sonraki çalıştırır': async () => {
    const at = Math.floor(T0 / MIN) * MIN - 5 * MIN, go = (mark, o) => scene({ coins: { AAA: coin({ m1: t => (t === mark ? [103, 99.9] : [100.1, 99.9]) }) }, set: s => { s.positions = [own('AAA', { openedAt: at + 30e3, lastCheck: at + 30e3, ...o })]; } });
    assert.ok(has(await go(at), 'AAA')); const st = await go(at + MIN); assert.ok(!has(st, 'AAA')); const c = shut(st, 'AAA'); assert.equal(c.closedAt, at + 2 * MIN); assert.match(c.why, /zarar durdur/); near(c.exit, 102 * (1 + SL), 'stop fiyatı'); const want = (100 - 102 * (1 + SL)) - 100 * F - 102 * (1 + SL) * F; near(st.balance, 1000 + want, 'bakiye'); near(c.R, -(2 + 102 * SL) / 2, 'R', 0.005); assert.equal(st.cooldown.AAA, at + 32 * MIN); assert.equal(st.learn.rules['AAA:SHORT'].until, at + 2 * MIN + 6 * HOUR);
    const last = Math.floor(T0 / MIN) * MIN; clock.now = T0; const run2 = await scene({ now: T0 + 30e3, coins: { AAA: coin({ m1: t => (t === last ? [103, 99.9] : [100.1, 99.9]) }) }, set: s => { s.positions = [own('AAA')]; } }); assert.ok(has(run2, 'AAA'), 'süren mum sayıldı'); assert.equal(run2.positions[0].lastCheck, last); },
  'çıkış: +1R\'de yarısı, stop +0.2R, iz süren stop 1.5 ATR, hedef 3R': async () => {
    const at = Math.floor(T0 / MIN) * MIN, go = f => scene({ coins: { AAA: coin({ price: 97, m1: t => f(Math.round((at - t) / MIN)) }) }, set: s => { s.positions = [own('AAA')]; } }), half = 0.5 * 2 - 0.5 * 100 * F - 0.5 * 98 * C.MAKER_FEE;
    let st = await go(i => (i === 5 ? [99.5, 98] : [99.5, 98.1])), p = st.positions[0]; near(p.qty, 0.5); near(p.sl, 99.6); near(st.balance, 1000 + half, 'yarısı'); near(p.upnl, 0.5 * 3, 'kalan', 0.01); st = await go(i => (i === 5 ? [99, 96] : i < 5 ? [97.4, 96.5] : [100, 98.1])); near(st.positions[0].sl, 97.5, 'iz 1.5 ATR');
    st = await go(i => (i === 5 ? [99, 96] : i === 3 ? [97.5, 96.5] : i < 5 ? [97.4, 96.5] : [100, 98.1])); near(st.balance, 1000 + half + 0.5 * (100 - 97.5 * (1 + SL)) - 0.5 * (100 + 97.5 * (1 + SL)) * F, 'iz süren stop'); near(shut(st, 'AAA').R, 0.5 + 0.5 * 1.25, 'R', 0.02); assert.equal(st.stats.wins, BASE.stats.wins + 1);
    st = await go(i => (i === 5 ? [100, 93] : [100, 98.1])); near(st.balance, 1000 + half + 0.5 * 6 - 0.5 * 100 * F - 0.5 * 94 * C.MAKER_FEE, 'hedef'); near(shut(st, 'AAA').R, 0.5 * 1 + 0.5 * 3, 'hedefin R değeri', 0.03);   // through +1R and 3R in one minute: half was sold on the way
    assert.match(shut(st, 'AAA').why, /kâr al 3R/); },
  'çıkış: 3 grafik ters dönünce kapanır': async () => { const go = async votes => { const st = await scene({ coins: { AAA: coin({ votes }) }, set: s => { s.positions = [own('AAA')]; } }); return [has(st, 'AAA'), shut(st, 'AAA')?.why.slice(0, 12)]; }; assert.deepEqual([await go('NNLL'), await go('NLLL'), await go('LLLL'), await go('SSSS')], [[true, undefined], [false, 'sinyal döndü'], [false, 'sinyal döndü'], [true, undefined]]); },
  'çıkış: kontrolün kapattığı coinde 30 dakika kontrolün başından sayılır': async () => {   // counted from the moment of writing, the check 30 minutes later would come some seconds too early
    const flip = await scene({ coins: { AAA: coin({ votes: 'LLLL' }) }, set: s => { s.positions = [own('AAA')]; } }), said = await scene({ coins: { ZEC: coin() }, feed: [[T0, 'ZEC record high as approved fund soars']], set: s => { s.positions = [own('ZEC')]; } });
    const guard = await scene({ coins: { AAA: coin() }, set: s => { s.positions = [own('AAA')]; s.gbReset = 0; s.sig = [[T0 - HOUR, 1100]]; } });
    for (const [st, c, why] of [[flip, 'AAA', /^sinyal döndü/], [said, 'ZEC', /^haber/], [guard, 'AAA', /^koruma/]]) { assert.match(shut(st, c).why, why); assert.equal(shut(st, c).closedAt, T0); assert.equal(st.cooldown[c], T0 + 30 * MIN); }
    assert.ok(clock.now > T0, 'saat kontrol sırasında ilerlemedi: bu test bir şey göstermez'); },
  'çıkış: ters haber 3.5 puandan kapatır': async () => { const go = async (...t) => { const st = await scene({ coins: { ZEC: coin() }, feed: t.map(x => [T0, x]), set: s => { s.positions = [own('ZEC')]; } }); return [row(st, 'ZEC').news, has(st, 'ZEC')]; }; assert.deepEqual(await go('ZEC record high as approved fund soars'), [4, false]); assert.deepEqual(await go('ZEC inflow record high'), [3.5, false]); assert.deepEqual(await go('ZEC inflow surge'), [3, true]); assert.deepEqual(await go('ZEC hacked, exploit'), [-4, true]); },
  'çıkış: mumları okunamayan pozisyon beklenir, sonraki kontrolde aynı yerden devam': async () => { const at = T0 - 15 * MIN, st = await scene({ coins: { AAA: coin({ m1: () => [103, 99] }) }, fail: u => u.searchParams.get('bar') === '1m', set: s => { s.positions = [own('AAA')]; } }); assert.ok(has(st, 'AAA')); assert.equal(st.positions[0].lastCheck, at); assert.ok(st.log.some(l => l.type === 'ERR' && l.coin === 'AAA')); },
  'çıkış: fiyatı 24 saattir olmayan coin son fiyattan kapanır': async () => { const go = async ago => { const st = await scene({ set: s => { s.positions = [own('GONE', { mark: 99, miss: T0 - ago })]; } }); return [has(st, 'GONE'), +(st.balance - 1000).toFixed(6)]; }; assert.deepEqual(await go(DAY), [true, 0]); assert.deepEqual(await go(DAY + 1), [false, +(100 - 99 * (1 + SL) - (100 + 99 * (1 + SL)) * F).toFixed(6)]); },
  'kesinti: 30 saat önceki kontrolden sonra kaçan stop zamanında bulunur (ana bot ve laboratuvar)': async () => {
    const hit = Math.floor((T0 - 26 * HOUR) / (5 * MIN)) * 5 * MIN, st = await scene({ coins: { AAA: coin({ m5: t => (t === hit ? [103, 99.9] : [100.1, 99.9]) }) }, set: s => { s.lastTick = s.lab.lastStep = T0 - 30 * HOUR; s.positions = [own('AAA', { openedAt: T0 - 31 * HOUR, lastCheck: T0 - 30 * HOUR })]; s.lab.books.ctrl.positions = [{ ...own('AAA', { openedAt: T0 - 31 * HOUR, lastCheck: T0 - 30 * HOUR }), rSum: 0, realized: 0 }]; } });
    assert.equal(shut(st, 'AAA')?.closedAt, hit + 5 * MIN); assert.equal(st.lab.books.ctrl.closed[0]?.closedAt, hit + 5 * MIN); assert.equal(st.lab.books.ctrl.positions.length, 0); },

  // ==== the guard on the way back from a high
  'koruma: 24 saatlik zirveden hesabın %2.1\'i kadar düşünce hepsi kapanır': async () => {
    const go = async (high, ago = HOUR, o = {}) => { const st = await scene({ coins: { AAA: coin(), BBB: coin() }, set: s => { s.positions = [own('AAA'), own('BBB')]; s.gbReset = 0; s.sig = [[T0 - ago, high]]; Object.assign(s, o); } }); return [st.positions.length, st]; };
    assert.equal((await go(1020.9))[0], 2); const [n, st] = await go(1021.1); assert.equal(n, 0); assert.equal(st.pauseUntil, T0 + DAY); assert.equal(st.gbReset, T0); assert.equal(st.sig.length, 1); assert.equal(st.soft, 0.5); for (const c of ['AAA', 'BBB']) assert.equal(shut(st, c).why, 'koruma: zirveden geri düştü');
    near(st.balance, 1000 + 2 * (100 - 100 * (1 + SL) - (100 + 100 * (1 + SL)) * F), 'bakiye'); assert.equal((await go(1100, DAY + 1))[0], 2); assert.equal((await go(1100, DAY))[0], 0); assert.equal((await go(1100, HOUR, { gbReset: T0 - HOUR + 1 }))[0], 2); assert.equal((await go(1100, HOUR, { gbReset: T0 - HOUR }))[0], 0); },
  'koruma: sepetin sonucu sayılmaz; açık zarar sayılır; açık işlem yokken çalışmaz': async () => {
    const go = (set, coins = { AAA: coin() }) => scene({ coins, set: s => { s.positions = [own('AAA')]; s.gbReset = 0; s.sig = [[T0 - HOUR, 1000]]; set(s); } }); const pos = {};
    assert.equal((await go(s => { s.balance = 950; s.basket = { v: 1, since: 0, day: 0, pos, net: -50, fees: 0, fund: 0, fundT: 0, turn: 0, trades: 0, upnl: 0, hist: [] }; })).positions.length, 1); assert.equal((await go(s => { s.balance = 950; })).positions.length, 0); assert.equal((await go(s => { s.positions[0].qty = 30; s.positions[0].sl = 120; }, { AAA: coin({ price: 100.8 }) })).positions.length, 0);
    const st = await go(s => { s.balance = 950; s.positions = []; }); assert.ok(!(st.pauseUntil > T0)); assert.equal(st.gbReset, 0); },
  'koruma: ayar ilk kez değişince zirve baştan sayılır, sonra değil': async () => { const go = async prot => (await scene({ coins: { AAA: coin() }, set: s => { s.positions = [own('AAA')]; s.gbReset = 0; s.sig = [[T0 - HOUR, 1100]]; if (prot) s.config.prot = prot; } })); assert.equal((await go()).positions.length, 0); const st = await go(JSON.stringify({ r: 0.01, g: C.GIVEBACK })); assert.equal(st.positions.length, 1); assert.equal(st.gbReset, T0); assert.equal((await go(JSON.stringify({ ...JSON.parse(BASE.config.prot), d: 0.02 }))).positions.length, 0); },

  // ==== a check that goes wrong
  'fiyat listesi yarımsa kontrol durur, hiçbir şey değişmez': async () => { const list = trades(20).map(c => 'K' + c), go = n => scene({ coins: Object.fromEntries(list.slice(0, n - 10).map(c => [c, coin()])), set: s => { s.universe = { t: T0, coins: list.concat(CORE) }; s.positions = [own('GONE', { miss: T0 - 2 * DAY })]; } }); let st = await go(14); assert.match(st.lastError, /fiyat listesi eksik \(14 coin, 30/); assert.ok(has(st, 'GONE')); st = await go(15); assert.equal(st.lastError, null); assert.ok(!has(st, 'GONE')); },
  'hesabı bozan kontrol geri alınır ve yazılır': async () => {
    const st = await scene({ coins: { AAA: coin({ price: 97, m1: () => [100, 97] }), BBB: S() }, set: s => { s.positions = [own('AAA', { qty0: null, qty: 1, r: 2 }), own('BTC')]; s.positions[0].qty0 = 'x'; } }); assert.equal(st.balance, 1000); assert.deepEqual(st.positions.map(p => p.coin), ['AAA', 'BTC']); assert.equal(st.positions[0].qty, 1); assert.match(st.lastError, /geri alındı/); assert.match(JSON.stringify(st.audit.list), /bozuk sayı/); assert.equal(st.lastTick, T0); assert.equal(st.ticks, BASE.ticks + 1); assert.ok(quiet.some(m => /geri alındı/.test(m))); assert.ok(st.log.some(l => /geri alındı/.test(l.msg))); },
  'haberler, korku endeksi ya da coin listesi gelmezse kontrol sürer': async () => { const st = await scene({ coins: { AAA: S() }, fail: u => /coindesk|cointelegraph|decrypt|alternative/.test(u.host) || u.pathname.endsWith('/instruments'), set: s => { s.universe.t = T0 - 7 * HOUR; } }); assert.equal(st.lastError, null); assert.ok(has(st, 'AAA')); assert.equal(st.universe.t, T0 - 7 * HOUR); assert.ok(st.log.some(l => /coin listesi alınamadı/.test(l.msg))); assert.equal(st.fng.value, 50); },
  'fiyatlar hiç gelmezse sadece hata yazılır': async () => { const st = await scene({ coins: { AAA: S() }, fail: u => u.pathname.endsWith('/tickers') }); assert.match(st.lastError, /503/); assert.equal(st.positions.length, 0); assert.equal(st.lastTick, T0); assert.equal(asked.filter(u => u.pathname.endsWith('/tickers')).length, 2); },
  'iki kontrol arasında en az 55 saniye': async () => { for (const [ago, n] of [[54_999, 0], [55_000, 1]]) { const st = await scene({ set: s => { s.lastTick = T0 - ago; } }); assert.equal(st.ticks - BASE.ticks, n); } },
  'coin listesi 6 saatte bir yenilenir; listeden çıkan coinin grafikleri silinir': async () => { for (const [ago, n] of [[6 * HOUR, 0], [6 * HOUR + 1, 1]]) { const st = await scene({ coins: { AAA: coin() }, set: s => { s.universe.t = T0 - ago; s.cache.OLD = { '1H': { t: 1 } }; } }); assert.equal(asked.filter(u => u.pathname.endsWith('/instruments')).length, n); assert.equal(st.universe.t, n ? T0 : T0 - ago); assert.equal(st.cache.OLD, undefined); } },
  '1s ve 4s grafik sadece yeni mum kapanınca okunur': async () => { const h = Math.floor(T0 / HOUR) * HOUR, h4 = Math.floor(T0 / (4 * HOUR)) * 4 * HOUR, e = (t, o) => ({ t, chk: 0, vote: 'NEUTRAL', score: 0, rsi: 50, notes: [], ...o }), go = async (c1, c4) => { await scene({ coins: { AAA: coin() }, set: s => { s.cache.AAA = { '1H': c1, '4H': c4 }; } }); return ['1H', '4H'].map(b => asked.filter(u => u.searchParams.get('instId') === 'AAA-USDT-SWAP' && u.searchParams.get('bar') === b).length); };
    assert.deepEqual(await go(e(h - HOUR), e(h4 - 4 * HOUR)), [0, 0]); assert.deepEqual(await go(e(h - 2 * HOUR), e(h4 - 4 * HOUR)), [1, 0]); assert.deepEqual(await go(e(h - HOUR), e(h4 - 8 * HOUR)), [0, 1]); assert.deepEqual(await go(e(h - 2 * HOUR, { chk: T0 - 120_000 }), e(h4 - 4 * HOUR)), [0, 0]); assert.deepEqual(await go(e(h - 2 * HOUR, { chk: T0 - 120_001 }), e(h4 - 4 * HOUR)), [1, 0]); },
  'günün başlangıç sermayesi günün ilk kontrolünde yazılır': async () => { const go = async d => (await scene({ coins: { AAA: coin({ price: 95 }) }, set: s => { s.day = { d, eq: 5 }; s.positions = [own('AAA', { be: true, partial: true, atrS: 90, tp: 1 })]; } })).day; assert.deepEqual(await go('2026-12-19'), { d: '2026-12-20', eq: 1005 }); assert.deepEqual(await go('2026-12-20'), { d: '2026-12-20', eq: 5 }); },
  'grafik ve zirve: sermaye eğrisi, en büyük düşüş': async () => { const st = await scene({ coins: { AAA: coin({ price: 95 }) }, set: s => { s.positions = [own('AAA', { be: true, partial: true, atrS: 90, tp: 1 })]; s.stats.peak = 1010; s.stats.maxDD = 0; s.curve = [[T0 - 16 * MIN, 1000]]; } }); near(st.equity, 1005); near(st.stats.maxDD, 5 / 1010 * 100, 'düşüş'); assert.deepEqual(st.curve, [[T0 - 16 * MIN, 1000], [T0, 1005]]); assert.equal((await scene({ set: s => { s.curve = [[T0 - 15 * MIN, 1000]]; } })).curve.length, 1); },

  // ==== what the lab is given
  'laboratuvara giden sinyaller: LONG da, ana botun almadıkları da': async () => { const st = await scene({ coins: { LL: S({ votes: 'LLLL' }), SS: S({ taker: 0.5 }), COOL: S(), BAD: S({ taker: 2 }), THIN: S({ vol: 5e5 }), FUND: S({ funding: -0.0002 }) }, set: s => { s.cooldown.COOL = T0 + MIN; } }); assert.deepEqual(st.lab.books.ctrl.positions.map(p => p.coin + p.dir).sort(), ['COOLSHORT', 'LLLONG', 'SSSHORT']); assert.deepEqual(st.positions.map(p => p.coin), ['SS']); },
  'laboratuvar: ters sinyal, haber ve genişlik motordan doğru gelir': async () => { const st = await scene({ coins: { AAA: coin({ votes: 'NLLL' }), ZEC: coin(), B1: S(), B2: S() }, feed: [[T0, 'ZEC inflow record high']], set: s => { s.lab.books.ctrl.positions = ['AAA', 'ZEC', 'ETH'].map(c => ({ ...own(c), rSum: 0, realized: 0 })); } }); const b = st.lab.books.ctrl; assert.deepEqual(b.closed.map(c => c.coin + ' ' + c.why).sort(), ['AAA sinyal döndü', 'ZEC haber çıkışı']); near(st.lab.breadth.SHORT, 2 / 14, 'genişlik', 1e-6); near(st.lab.breadth.LONG, 1 / 14, 'genişlik', 1e-6); },
  // rounded before it is compared, a number moves its limit: the money flow, the guard's high and the R of closed trades were all once rounded (78, 79)
  'karar sayıları yuvarlanmadan saklanır': async () => {
    const o = { qty: 0.777, qty0: 0.777 }, st = await scene({ coins: { AAA: coin({ price: 99.98766 }), BBB: coin({ votes: 'LLLL' }), BTC: S({ vol: 1e3 }) }, set: s => { s.positions = [own('AAA', o), own('BBB', { ...o, r: 3.3, sl: 110 })]; s.day = null; delete s.cache.BTC; } });
    const won = 0.777 * (100 - 99.98766), eq = st.balance + won; near(st.positions[0].upnl, won, 'açık kazanç', 1e-4); near(st.sig.at(-1)[1], eq, 'zirve', 1e-7); near(st.day.eq, eq, 'gün başı', 1e-7); near(shut(st, 'BBB').R, -100 * SL / 3.3, 'R', 1e-4);
    near(st.lab.btcEr, 0.15 / 0.57, 'BTC gidişi', 1e-6); const x = st.cache.BTC['4H'].dc.st; assert.ok(Math.abs(x) > 0.4 && x !== +x.toFixed(3), `kırılımın yeri ${x}`); },
  'sepet hatası kontrolü durdurmaz': async () => { C.BASKET = basket; try { const st = await scene({ coins: { AAA: S() }, fail: u => u.searchParams.get('bar') === '1Dutc' }); assert.ok(has(st, 'AAA')); assert.ok(st.log.some(l => /sepet: günlük mumlar eksik/.test(l.msg))); assert.equal(st.lastError, null); } finally { C.BASKET = null; } },
};
process.on('exit', () => rmSync(FILE, { force: true }));
await run('sahne', tests);
