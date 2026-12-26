// Does the past-data test trade like the live bot? Every number the research believes comes from scripts/backtest.mjs, every trade from lib/engine.js.
// Here both see the same made-up market for some days: the real engine asks the exchange (piyasa.mjs) every 15 minutes, the test reads the same candles
// and money flow from files. With the settings of lib/config.js (variant `canli`) they must open and close the same trades, at the same prices.
// Left out on purpose, because the test cannot know them: news, stray last prices, the basket, the volume limit, the limit of money-flow requests per check.
// A lab book with the main bot's settings (IKIZ) runs beside it and must open the same trades too: the lab decides which rule moves to the main bot.
// Known and hidden here: the past has open interest only at full hours, the live bot compares with 60 minutes ago; so in this market it changes at full hours only.
// usage: node scripts/test/eslik.mjs [part of a name] · V=1 prints what was compared · LIB=<another lib folder> · TEST=<another backtest.mjs>
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CORE, DAY, HOUR, MIN, Market, clock, fakeTime, rng, run } from './piyasa.mjs';

const DAYS = 4, T0 = Date.UTC(2026, 10, 18), M15 = 15 * MIN;
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }, unit = s => rng(hash(s))();   // as in piyasa.mjs
if (process.argv[2] === '--motor') { await engine(JSON.parse(process.argv[3])); process.exit(0); }

// ── the live engine on the made-up exchange; the same market goes to files for the past-data test
async function engine({ seed, dir, set = {} }) {
  const lib = resolve(process.env.LIB || join(import.meta.dirname, '../../lib')), FILE = join(dir, 'kayit.json'), part = f => import(pathToFileURL(join(lib, f)).href);
  process.env.LOCAL_STORE = '1'; process.env.LOCAL_STORE_FILE = FILE;
  const M = new Market({ t0: T0, coins: 40, days: DAYS, seed }); M.news = []; M.quote = c => { const x = M.price(c); return { last: x, bid: x, ask: x }; };
  save(M, dir, seed); fakeTime(T0); globalThis.fetch = M.fetch;
  const { CONFIG: C } = await part('config.js'), { LAB } = await part('lab.js'), { runTick } = await part('engine.js');
  Object.assign(C, { BASKET: null, MIN_VOL_USD: 0, MAX_FLOW_CHECKS: 999 }, set); LAB.length = 0;
  LAB.push({ id: 'ikiz', noLong: C.NO_LONG, topVol: C.TOP_VOL, maxOpen: C.MAX_OPEN, riskX: C.RISK / C.LAB_RISK, eq: C.EQ_FILTER, noDayLoss: true, gb: C.GIVEBACK, S: C.MAIN_S });
  const closed = new Map(), twin = new Map(), errors = [], guard = []; let st; console.warn = console.error = () => {};
  for (let i = 0; i <= DAYS * 96; i++) {
    clock.now = T0 + i * M15;
    st = await runTick({ source: 'test' }); if (!st || st.lastError) errors.push(`${i}: ${st?.lastError}`);
    for (const c of st.closed) closed.set(c.id, { coin: c.coin, dir: c.dir, a: c.openedAt, z: c.closedAt, why: c.why, R: c.R, pnl: c.pnl, entry: c.entry, size: c.qty0 * c.entry });
    if (st.pauseUntil && guard.at(-1) !== st.pauseUntil) guard.push(st.pauseUntil);
    for (const x of st.lab.books.ikiz.closed) twin.set(`${x.coin} ${x.dir} ${x.openedAt}`, { coin: x.coin, dir: x.dir, a: x.openedAt, z: x.closedAt, why: x.why, R: x.R, pnl: x.pnl });
    if (clock.now > T0 + (i + 1) * M15) errors.push(`${i}: kontrol 15 dakikadan uzun sürdü`);
  }
  process.stdout.write(JSON.stringify({ errors, guard: guard.length, closed: [...closed.values()], open: st.positions.map(p => ({ coin: p.coin, dir: p.dir, a: p.openedAt, entry: p.entry, size: p.qty0 * p.entry })), cold: st.cold, balance: st.balance,
    twin: { closed: [...twin.values()], open: st.lab.books.ikiz.positions.map(p => ({ coin: p.coin, dir: p.dir, a: p.openedAt })), balance: st.lab.books.ikiz.balance } }));
}
// candles as they are when the last check runs; the money flow so that the test finds, for every moment, what the exchange answered then
function save(M, dir, seed) {
  mkdirSync(join(dir, 'veri')); writeFileSync(join(dir, 'okxcoins.json'), JSON.stringify(M.coins));   // OKX candles hold the volume in $
  const end = T0 + DAYS * DAY, put = (c, k, x) => writeFileSync(join(dir, 'veri', `${c}_${k}.json`), JSON.stringify(x)), U = (k, c, h) => unit(`${k}${seed}${c}${h}`);
  for (const c of M.coins) {
    for (const [m, k, from] of [[1, '1m', T0], [5, '5m', T0 - DAY], [15, '15m', T0 - 3 * DAY], [60, '1h', T0 - 12 * DAY], [240, '4h', 0]]) {
      const a = M.tf(c, m), x = []; for (let j = 0; j < a.o.length; j++) { const t = M.start + j * m * MIN; if (t >= from && t + m * MIN <= end) x.push({ t, o: a.o[j], h: a.h[j], l: a.l[j], c: a.c[j], v: a.v[j] }); } put(c, k, x);
    }
    const hours = Array.from({ length: DAYS * 24 + 4 }, (_, i) => T0 + (i - 3) * HOUR), h = t => Math.floor(t / HOUR), q = M.tf(c, 15), at = t => Math.round((t - M.start) / M15);
    // buyers and sellers: the exchange's newest row is the running one, so a check on the quarter hour sees the rows t … t − 25 min; here they stand as the two quarters before it
    const sum = (from, n) => Array.from({ length: n }, (_, i) => M.taker5(c, from + (i + 1) * 5 * MIN)).reduce((a, x) => ({ sell: a.sell + x.sell, buy: a.buy + x.buy }));
    put(c, 'flow', { taker: hours.map(t => ({ t: t - HOUR, ...sum(t - HOUR, 12) })), tk15: Array.from({ length: DAYS * 96 + 8 }, (_, i) => T0 + (i - 8) * M15).map(t => ({ t, ...sum(t, 3) })), oi: hours.map(t => ({ t, oi: 1e7 * (1 + 0.02 * U('o', c, h(t))) })),
      bin: ['ok', 'old'].includes(M.pair(c)) ? Array.from({ length: DAYS * 96 + 8 }, (_, i) => T0 + (i - 8) * M15).map(t => ({ t: t - (M.pair(c) === 'old' ? 400 * DAY : 0), v: 1000, b: 1000 * (0.35 + 0.3 * U('b', c, t)), o: q.o[at(t)], c: q.c[at(t)] })) : [] });
    put(c, 'funding', Array.from({ length: DAYS * 3 + 4 }, (_, i) => T0 + (i - 3) * 8 * HOUR).map(t => ({ t, f: M.funding(c, t) })));
  }
}

// ── both, and the comparison
const kind = w => (/^zarar/.test(w) ? 'stop' : /^kâr al/.test(w) ? 'hedef' : /^(iz|kâr koruma)/.test(w) ? 'iz süren' : /^sinyal/.test(w) ? 'döndü' : /^koruma/.test(w) ? 'koruma' : w);
const test = (seed, { set, env = {}, least = 25, guards = 0, halves = 0, twin = true } = {}) => () => {
  const dir = mkdtempSync(join(process.env.TMPDIR || '/tmp', 'botbrain-eslik-'));
  try {
    const go = (a, e = {}) => { const r = spawnSync(process.execPath, a, { encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, ...e } }); if (r.status !== 0) throw new Error(`çalışmadı: ${(r.stderr || r.stdout).slice(-300)}`); return r.stdout; };
    const live = JSON.parse(go([fileURLToPath(import.meta.url), '--motor', JSON.stringify({ seed, dir, set })]));
    const out = join(dir, 'islemler.json');
    go([resolve(process.env.TEST || join(import.meta.dirname, '../backtest.mjs')), join(dir, 'veri'), 'canli'], { WALK: '1m', BARS: '149', DAYS: String(DAYS), OFFSET: '0', NOHALF: '1', DUMP: 'canli', DUMPTO: out, ...(set ? { SET: JSON.stringify(set) } : {}), ...env });
    const past = JSON.parse(readFileSync(out)), A = new Map(live.closed.map(x => [`${x.coin} ${x.dir} ${iso(x.a)}`, x])), B = new Map(past.filter(x => x.why !== 'test sonu').map(x => [`${x.coin} ${x.dir} ${iso(x.openedAt)}`, x])), bad = [...live.errors.slice(0, 3)];
    for (const [k, x] of A) {
      const y = B.get(k); if (!y) { bad.push(`${k}: testte yok (canlıda ${kind(x.why)}, ${x.R}R)`); continue; }
      if (kind(x.why) !== kind(y.why) || Math.abs(x.z - y.t) > MIN) bad.push(`${k}: çıkış ${kind(x.why)} ${iso(x.z)} ↔ ${kind(y.why)} ${iso(y.t)}`);
      if (Math.abs(x.R - y.R) > 1e-4 || Math.abs(x.entry / y.entry - 1) > 1e-9) bad.push(`${k}: ${x.R}R @${x.entry} ↔ ${y.R.toFixed(3)}R @${y.entry}`);
      if (Math.abs(x.size / (y.qty * y.entry) - 1) > 2e-3) bad.push(`${k}: büyüklük ${x.size.toFixed(3)} ↔ ${(y.qty * y.entry).toFixed(3)}`);
    }
    for (const [k, x] of A) { const y = B.get(k); if (y && Math.abs(x.pnl - y.pnl) > 0.006 + 2e-3 * Math.abs(y.pnl)) bad.push(`${k}: kazanç ${x.pnl} $ ↔ ${y.pnl.toFixed(3)} $`); }
    for (const [k, y] of B) if (!A.has(k)) bad.push(`${k}: canlıda yok (testte ${kind(y.why)}, ${y.R.toFixed(2)}R)`);
    const o = x => x.map(p => `${p.coin} ${p.dir} ${iso(p.a ?? p.openedAt)}`).sort().join(', '), left = o(past.filter(x => x.why === 'test sonu')); if (o(live.open) !== left) bad.push(`sonda açık: ${o(live.open)} ↔ ${left}`);
    // the lab checks its stops on 5-minute candles, the main bot on finer ones: a trailing stop may end a little elsewhere. With few places that decides who gets the next one: no twin there
    if (twin) {
      const T = new Map(live.twin.closed.map(x => [`${x.coin} ${x.dir} ${iso(x.a)}`, x])), both = [...A.keys()].filter(k => T.has(k));
      for (const k of A.keys()) if (!T.has(k)) bad.push(`${k}: ikiz defterde yok`); for (const k of T.keys()) if (!A.has(k)) bad.push(`${k}: yalnız ikiz defterde`);
      for (const k of both) { const x = A.get(k), y = T.get(k); if (kind(x.why) !== kind(y.why) || Math.abs(x.R - y.R) > 0.2) bad.push(`${k}: ikiz defterde ${kind(y.why)} ${y.R}R, ana botta ${kind(x.why)} ${x.R}R`); else if (Math.abs(x.R) >= 0.5 && Math.abs(y.pnl / y.R / (x.pnl / x.R) - 1) > 0.05) bad.push(`${k}: büyüklük, ikiz ${y.pnl} $ (${y.R}R) ↔ ${x.pnl} $ (${x.R}R)`); }
      if (o(live.twin.open) !== o(live.open)) bad.push(`sonda açık: ikiz ${o(live.twin.open)} ↔ ${o(live.open)}`); if (Math.abs(live.twin.balance / live.balance - 1) > 1e-3) bad.push(`bakiye: ikiz ${live.twin.balance} ↔ ${live.balance}`);
    }
    const n = {}; for (const x of A.values()) n[kind(x.why)] = (n[kind(x.why)] || 0) + 1;
    if (process.env.V) console.log(`    ${A.size} işlem (${Object.entries(n).map(([k, v]) => `${k} ${v}`).join(', ')}), sonda ${live.open.length} açık, koruma ${live.guard} kez, bakiye ${live.balance.toFixed(2)}`);
    const at1R = [...A.values()].filter(x => Math.abs(x.R) >= 0.5).map(x => x.pnl / x.R), half = at1R.filter(x => x < 0.7 * Math.max(...at1R)).length;
    if (A.size < least || live.guard < guards || half < halves) bad.push(`az örnek: ${A.size} işlem, koruma ${live.guard} kez, yarım büyüklükte ${half}`);
    if (bad.length) throw new Error(`${bad.length} fark: ${bad.slice(0, 8).join(' | ')}`);
  } finally { if (!process.env.KEEP) rmSync(dir, { recursive: true, force: true }); else console.log(dir); }
};
const iso = t => new Date(t).toISOString().slice(5, 16);   // to the minute: the made-up clock moves some seconds while a check waits for answers
const { RISK } = (await import(pathToFileURL(join(resolve(process.env.LIB || join(import.meta.dirname, '../../lib')), 'config.js')).href)).CONFIG;
await run('canlı motor, geçmiş testi ve ikiz deneme defteri aynı işlemleri yapıyor', {
  'dört gün, 40 coin': test(7),
  'üst üste iki tam stoptan sonra yarım büyüklük': test(10, { least: 15, halves: 3 }),
  'koruma sık sık tetiklenir': test(17, { set: { GIVEBACK: { pct: 2.3 * RISK, h: 12, risk: 0.5 } }, least: 15, guards: 2 }),
  'yer az: en çok 4 pozisyon, kayıp serisinde 2': test(21, { set: { MAX_OPEN: 4, EQ_FILTER: { n: 5, open: 2 } }, least: 12, twin: false }),
  'LONG da açıkken': test(2, { set: { NO_LONG: false } }),
  'yalnız en çok işlem gören 14 coin': test(7, { set: { TOP_VOL: 14 }, least: 8 }),
  'üç yer var, eşit puanlarda hacmi büyük olan önce': test(33, { set: { MAX_OPEN: 3, EQ_FILTER: { n: 40, open: 3 } }, least: 8, twin: false }),   // the one market here in which the order of equal signals decides
});
