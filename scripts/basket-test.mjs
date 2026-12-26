// Checks lib/basket.js against the Python research code (Research 54, 58) and runs the real daily step over past OKX days.
// usage: [TAKER=<folder with <COIN>.json [t, sells, buys] per UTC day>] node scripts/basket-test.mjs <folder with <COIN>.json daily candles [t,o,h,l,c,quoteVolume,done]> [reference weights .json] [from yyyy-mm-dd]
// Without TAKER the buyer half (BASKET.flow) is switched off. MIN=<x> tries another BASKET.minTrade.
import fs from 'fs';
import { CONFIG as C } from '../lib/config.js';
import { basketTarget, basketStep, basketUpnl } from '../lib/basket.js';
const [dir, ref, from = '2023-05-01'] = process.argv.slice(2), DAY = 864e5, K = {}, TK = process.env.TAKER, V = {};
C.BASKET = { ...C.BASKET, rest: 0 };   // what the limit orders save (Research 103, about 0.15 points in 55 days) is not in here: that takes minute candles
if (!TK) C.BASKET = { ...C.BASKET, flow: null };
if (process.env.MIN) C.BASKET = { ...C.BASKET, minTrade: +process.env.MIN };
for (const f of fs.readdirSync(dir)) K[f.replace('.json', '')] = JSON.parse(fs.readFileSync(`${dir}/${f}`)).map(r => ({ t: r[0], o: r[1], h: r[2], l: r[3], c: r[4], v: r[5], done: r[6] === 1 }));
if (TK) for (const f of fs.readdirSync(TK)) { const c = f.replace('.json', ''), M = new Map(JSON.parse(fs.readFileSync(`${TK}/${f}`)).map(r => [r[0], { t: r[0], s: r[1], b: r[2] }])); V[c] = [...M.values()]; for (const x of K[c] || []) { const y = M.get(x.t); if (y) { x.s = y.s; x.b = y.b; } } }
const seen = globalThis.WATCH || (rows => rows);   // scripts/test/saat.mjs checks that no day is read before it is over (globalThis.NOW)
for (const c of Object.keys(V)) V[c] = seen(V[c], 'gun');
const coins = Object.keys(K).filter(c => !C.BASKET.skip.includes(c)), KS = Object.fromEntries(coins.map(c => [c, seen(K[c].filter(x => x.done), 'gun')]));
if (ref) {   // the same weights as the research code?
  const R = JSON.parse(fs.readFileSync(ref)); let worst = 0, n = 0;
  for (const [d, w] of Object.entries(R)) {
    const T = basketTarget(KS, +d).w;
    for (const c of new Set([...Object.keys(w), ...Object.keys(T)])) { const e = Math.abs((w[c] || 0) - (T[c] || 0)); n++; if (e > worst) worst = e; if (e > 1e-6) console.log('fark', new Date(+d).toISOString().slice(0, 10), c, w[c], T[c]); }
  }
  console.log(`ağırlık karşılaştırması: ${Object.keys(R).length} gün, ${n} ağırlık, en büyük fark ${worst.toExponential(1)}`);
}
// the real step, one check per day at 00:10 UTC, fills at the daily close; no signal positions
const at = Object.fromEntries(coins.map(c => [c, new Map(KS[c].map((x, i) => [x.t, i]))]));
const st = { balance: 1000, positions: [], stats: { feesPaid: 0 } }, log = [], days = [], bad = [];
const last = Math.max(...KS.BTC.map(x => x.t));
for (let d = Date.parse(from); d <= last; d += DAY) {
  const now = globalThis.NOW = d + DAY + 6e5, prices = {};
  for (const c of coins) { const i = at[c].get(d); if (i != null) prices[c] = KS[c][i].c; }
  const src = { daily: async c => { const i = at[c].get(d); return i == null ? [] : KS[c].slice(Math.max(0, i - 99), i + 1).map(({ b, s, ...x }) => x); }, taker: async c => { const v = V[c] || [], i = v.findIndex(x => x.t === d); return i < 0 ? [] : v.slice(Math.max(0, i - 18), i + 1); }, funding: async () => [{ t: d + DAY, r: 0 }] };   // funding is not counted here; the step waits for the charge of midnight
  try { await basketStep(st, { now, prices, coins: Object.keys(prices), log: (t, c, m) => log.push(`${new Date(now).toISOString().slice(0, 10)} ${c} ${m}`), runJobs: async (js, fn) => { for (const j of js) await fn(j); }, src }); } catch (e) { bad.push(`${new Date(now).toISOString().slice(0, 10)} ${e.message}`); }
  days.push([d, st.balance + basketUpnl(st.basket, prices)]);
}
const eq = days.map(x => x[1]), r = eq.slice(1).map((x, i) => x / eq[i] - 1), m = r.reduce((a, x) => a + x, 0) / r.length, sd = Math.sqrt(r.reduce((a, x) => a + (x - m) ** 2, 0) / r.length);
let pk = 0, dd = 0; for (const x of eq) { pk = Math.max(pk, x); dd = Math.max(dd, (pk - x) / pk); }
console.log(`gerçek kodla ${days.length} gün: 1000 → ${eq[eq.length - 1].toFixed(1)} $ · Sharpe ${(m / sd * Math.sqrt(365)).toFixed(2)} · en büyük düşüş %${(dd * 100).toFixed(1)} · komisyon ${st.stats.feesPaid.toFixed(1)} $ · işlem ${st.basket.trades} · bakiye − sonuç farkı ${(st.balance - 1000 - st.basket.net).toExponential(1)}`);
const y = {}; days.slice(1).forEach(([d], i) => { const k = new Date(d).getUTCFullYear(); y[k] = (y[k] || 0) + r[i]; }); console.log('yıllar (%):', Object.entries(y).map(([k, v]) => `${k} ${(v * 100).toFixed(1)}`).join(' · '));
console.log('acil stop:', log.filter(x => x.includes('acil stop')).length, '· fiyatı kaybolan:', log.filter(x => x.includes('24 saattir')).length); console.log(log.slice(0, 2).join('\n')); console.log(log.slice(-2).join('\n'));
console.log(`atlanan gün: ${bad.length}`, bad.slice(0, 4).join(' | ')); if (st.basket.parts) console.log(`fiyat gücü yarısı ${st.basket.parts.e.toFixed(1)} $, alıcı ağırlığı yarısı ${st.basket.parts.h.toFixed(1)} $ (masrafsız) · durum boyutu ${JSON.stringify(st.basket).length} bayt`);
if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify(days));
