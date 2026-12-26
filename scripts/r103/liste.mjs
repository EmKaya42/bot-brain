// Research 103: the trades of the real daily step (lib/basket.js) over OKX's past days, for the question "limit order first?". Same replay as scripts/basket-test.mjs.
// usage: TAKER=<folder with taker volumes> node scripts/r103/liste.mjs <folder with daily candles> <out.json> [from yyyy-mm-dd]      out: [[midnight after the day, coin, signed $ traded, equity], …]
import fs from 'node:fs';
import { CONFIG as C } from '../../lib/config.js';
import { basketStep, basketUpnl } from '../../lib/basket.js';
const [dir, out, from = '2024-03-20'] = process.argv.slice(2), DAY = 864e5, K = {}, V = {}, TK = process.env.TAKER, read = f => JSON.parse(fs.readFileSync(f));
for (const f of fs.readdirSync(dir)) K[f.replace('.json', '')] = read(`${dir}/${f}`).filter(r => r[6] === 1).map(r => ({ t: r[0], o: r[1], h: r[2], l: r[3], c: r[4], v: r[5], done: true }));
C.BASKET = { ...C.BASKET, rest: 0 };   // the list is what the setting trades, whatever the orders do afterwards
for (const f of fs.readdirSync(TK)) V[f.replace('.json', '')] = read(`${TK}/${f}`).map(r => ({ t: r[0], s: r[1], b: r[2] }));
const coins = Object.keys(K).filter(c => !C.BASKET.skip.includes(c)), at = Object.fromEntries(coins.map(c => [c, new Map(K[c].map((x, i) => [x.t, i]))])), st = { balance: 1000, positions: [], stats: { feesPaid: 0 } }, list = [];
for (let d = Date.parse(from); d <= K.BTC.at(-1).t; d += DAY) {
  const now = d + DAY + 6e5, prices = {}, was = { ...Object.fromEntries(Object.entries(st.basket?.pos || {}).map(([c, x]) => [c, x.q])) };
  for (const c of coins) { const i = at[c].get(d); if (i != null) prices[c] = K[c][i].c; }
  const src = { daily: async c => { const i = at[c].get(d); return i == null ? [] : K[c].slice(Math.max(0, i - 99), i + 1).map(x => ({ ...x })); }, taker: async c => { const v = V[c] || [], i = v.findIndex(x => x.t === d); return i < 0 ? [] : v.slice(Math.max(0, i - 18), i + 1); }, funding: async () => [{ t: d + DAY, r: 0 }] };
  try { await basketStep(st, { now, prices, coins: Object.keys(prices), log: () => {}, runJobs: async (js, fn) => { for (const j of js) await fn(j); }, src }); } catch { continue; }
  const eq = st.balance + basketUpnl(st.basket, prices), pos = st.basket.pos;
  for (const c of new Set([...Object.keys(was), ...Object.keys(pos)])) { const dq = (pos[c]?.q || 0) - (was[c] || 0); if (dq && prices[c]) list.push([d + DAY, c, +(dq * prices[c]).toFixed(4), +eq.toFixed(2)]); }
}
fs.writeFileSync(out, JSON.stringify(list)); const days = new Set(list.map(x => x[0])).size, turn = list.reduce((a, x) => a + Math.abs(x[2]) / x[3], 0);
console.log(`${list.length} işlem, ${days} gün · günde sermayenin %${(turn / days * 100).toFixed(1)}'i · işlem başı ortanca ${(list.map(x => Math.abs(x[2]) / x[3]).sort((a, b) => a - b)[list.length >> 1] * 100).toFixed(2)}% · son sermaye ${st.balance.toFixed(0)}`);
