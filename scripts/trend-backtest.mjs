// Research 33 (22 Dec 2026): published crypto trend-following rules on our own data, to compare with the bot's rules.
// Sources (the user asked to look at similar projects worldwide):
//  - Bui & Nguyen 2026, "Systematic Trend-Following with Adaptive Portfolio Construction" (arXiv 2602.11708): momentum over L bars
//    (6H candles), long and short perpetuals, ATR trailing stop (alpha ~2.5), top coins by market cap. Their monthly re-optimisation
//    (which they admit risks look-ahead) is left out: fixed settings here.
//  - Zarattini, Pagani & Barbon 2025, "Catching Crypto Trends" (SFI 25-80): Donchian breakouts over several look-backs, combined.
//  - Time-series momentum (TSMOM), the best documented crypto trend effect (e.g. Han, Kang & Ryu).
// Here on 4H candles (the sets have no 6H), the top-N coins by 24h $ volume, the bot's own fees, slippage, funding, 1% risk per trade
// sized on the stop (alpha x ATR), at most `mo` positions. Stops are checked on 1H candles; signals and trailing on 4H closes.
// Usage (from scratchpad bt/): node /home/user/bot-brain/scripts/trend-backtest.mjs <set> <days> <offsets comma list> <variant ...>
import fs from 'fs';
import { CONFIG as C } from '../lib/config.js';
import { volState, volFactor } from '../lib/meta.js';

const [set, daysS, offS, ...want] = process.argv.slice(2);
const days = +daysS, offsets = offS.split(',').map(Number);
const coins = [...new Set(fs.readdirSync(set).filter(f => f.endsWith('_4h.json')).map(f => f.split('_')[0]))].filter(c => fs.existsSync(`${set}/${c}_1h.json`));
const K4 = {}, K1 = {}, FUND = {}, I1 = {};
for (const c of coins) {
  K4[c] = JSON.parse(fs.readFileSync(`${set}/${c}_4h.json`)); K1[c] = JSON.parse(fs.readFileSync(`${set}/${c}_1h.json`));
  try { FUND[c] = JSON.parse(fs.readFileSync(`${set}/${c}_funding.json`)); } catch { FUND[c] = []; }
  I1[c] = new Map(K1[c].map((b, i) => [b.t, i]));
}
const H = 3.6e6, H4 = 4 * H;
// Research 38: a coin whose 1H candles end before the others' was delisted (LUNA in May 2022): its open position settles at its last close
const LAST1 = Object.fromEntries(coins.map(c => [c, K1[c].length ? K1[c][K1[c].length - 1].t + H : 0]));
const btc15 = JSON.parse(fs.readFileSync(`${set}/${coins.includes('BTC') ? 'BTC' : coins[0]}_15m.json`));
const END = btc15[btc15.length - 1].t + 15 * 6e4;   // the same window ends as scripts/backtest.mjs (OFFSET days before the data end)

// closed 4H bars up to time T (bar start + 4H <= T)
const upto4 = (c, T) => { const k = K4[c]; let lo = 0, hi = k.length; while (lo < hi) { const m = (lo + hi) >> 1; if (k[m].t + H4 <= T) lo = m + 1; else hi = m; } return lo; };
const atrOf = (k, n, end) => { if (end < n + 1) return null; let s = 0; for (let i = end - n; i < end; i++) s += Math.max(k[i].h - k[i].l, Math.abs(k[i].h - k[i - 1].c), Math.abs(k[i].l - k[i - 1].c)); return s / n; };
const volCache = new Map();
function topN(T, n) {
  const key = T; let rank = volCache.get(key);
  if (!rank) {
    const v = coins.map(c => { const i = I1[c].get(T - H); if (i == null || i < 23) return [c, 0]; let s = 0; for (let j = i - 23; j <= i; j++) s += K1[c][j].v * K1[c][j].c; return [c, s]; });
    rank = v.sort((a, b) => b[1] - a[1]).map(x => x[0]); volCache.set(key, rank);
  }
  return rank.slice(0, n);
}
const fundAt = (c, T) => { let f = null; for (const x of FUND[c]) { if (x.t > T) break; f = x.f; } return f; };

// signal on the closes of the last closed 4H bar (index end-1): +1 long, -1 short, 0 none; strength for sorting
function signal(V, k, end) {
  const i = end - 1, c = j => k[j].c;
  if (V.sig === 'mom') {
    if (i - V.L < 0) return { s: 0 };
    const m = c(i) / c(i - V.L) - 1;
    return { s: m > V.th ? 1 : m < -V.th ? -1 : 0, st: Math.abs(m) };
  }
  if (V.sig === 'dc') {   // Donchian breakout of the previous n closes; keeps the last breakout's side as the state
    if (i - V.n < 0) return { s: 0 };
    let hi = -Infinity, lo = Infinity; for (let j = i - V.n; j < i; j++) { hi = Math.max(hi, c(j)); lo = Math.min(lo, c(j)); }
    return { s: c(i) > hi ? 1 : c(i) < lo ? -1 : 0, st: (c(i) - (hi + lo) / 2) / ((hi - lo) || 1) };
  }
  if (V.sig === 'ens') {  // momentum over several look-backs: the share that agree (like the bot's 4-chart agreement)
    const Ls = V.Ls.filter(L => i - L >= 0); if (Ls.length < V.Ls.length) return { s: 0 };
    const v = Ls.map(L => Math.sign(c(i) / c(i - L) - 1)), a = v.reduce((x, y) => x + y, 0) / v.length;
    return { s: a >= V.need ? 1 : a <= -V.need ? -1 : 0, st: Math.abs(c(i) / c(i - V.Ls[V.Ls.length - 1]) - 1) };
  }
  throw new Error('unknown signal ' + V.sig);
}

// Research 39: BTC's volatility against its own last n days (lib/meta.js): V.volTgt { h, n, min, skip, flat } shrinks the risk of new positions
const bvCache = new Map();
function btcVolAt(T, { h = 24, n = 20 }) {
  const key = `${T}|${h}|${n}`, b = K1.BTC ? 'BTC' : coins[0];
  if (!bvCache.has(key)) { const i = I1[b].get(T - H); bvCache.set(key, i == null ? null : volState(K1[b].slice(Math.max(0, i - n * 24 - h), i + 1), { h, n })); }
  return bvCache.get(key);
}

// Research 41: V.mkt { n, th, med, both, exit }: LONG breakouts only while the market itself is up more than th over the last n 4H bars (BTC, or med: the
// median of all coins); both: SHORT breakouts only while it is not; exit: LONGs are closed when the market turns
const mkCache = new Map();
function mktRet(T, { n = 120, med }) {
  const key = `${T}|${n}|${med ? 1 : 0}`;
  if (!mkCache.has(key)) {
    const r = c => { const k = K4[c], e = upto4(c, T); return e > n ? k[e - 1].c / k[e - 1 - n].c - 1 : null; };
    const v = med ? coins.map(r).filter(x => x != null).sort((a, b) => a - b) : [r(K4.BTC ? 'BTC' : coins[0])];
    mkCache.set(key, v.length ? v[v.length >> 1] : null);
  }
  return mkCache.get(key);
}

function run(V, from, to) {
  let bal = C.START, peak = bal, maxDD = 0, dayKey = -1, dayStart = bal, worstDay = 0, fees = 0, fundSum = 0;
  let pauseUntil = 0, guards = 0, dayStop = false, dlKey = -1, dlStart = bal; const roll = [];   // Research 38: V.gb { pct, h } and V.dayLoss, as in the live bot
  const open = [], trades = [], eqs = [];   // eqs: hourly [time, equity] for EQOUT (Research 35)
  const fill = (p, px, why, T) => {
    const d = p.dir === 'LONG' ? 1 : -1, f = px * (1 - d * C.SLIP), fee = p.qty * f * C.FEE;
    const pnl = d * (f - p.entry) * p.qty - fee; bal += pnl; fees += fee;
    trades.push({ coin: p.coin, dir: p.dir, R: (d * (f - p.entry) * p.qty - fee - p.feeIn - p.fund) / p.risk$, pnl: pnl - p.feeIn - p.fund, why, t: T, openedAt: p.t });
    open.splice(open.indexOf(p), 1);
  };
  const lastPx = (c, T) => { const i = I1[c].get(T - H); return i == null ? null : K1[c][i].c; };
  for (let T = Math.ceil(from / H) * H; T <= to; T += H) {
    globalThis.NOW = T;   // the simulated clock, for scripts/test/saat.mjs
    // 1. stops inside the 1H bar that just closed (gaps fill at the bar's open)
    for (const p of [...open]) {
      const i = I1[p.coin].get(T - H); if (i == null) continue; const b = K1[p.coin][i];
      if (p.dir === 'LONG' && b.l <= p.sl) fill(p, Math.min(p.sl, b.o), 'iz süren stop', T);
      else if (p.dir === 'SHORT' && b.h >= p.sl) fill(p, Math.max(p.sl, b.o), 'iz süren stop', T);
    }
    // funding every 8 hours: longs pay a positive rate, shorts receive it
    if (V.funding !== false && T % (8 * H) === 0) for (const p of open) {
      const f = fundAt(p.coin, T), px = lastPx(p.coin, T); if (f == null || px == null) continue;
      const pay = (p.dir === 'LONG' ? 1 : -1) * f * p.qty * px; bal -= pay; p.fund += pay; fundSum += pay;
    }
    for (const p of [...open]) if (LAST1[p.coin] < T - H) fill(p, K1[p.coin][K1[p.coin].length - 1].c, 'listeden çıktı', T);
    if (V.gb || V.dayLoss) {
      const eqNow = bal + open.reduce((s, p) => { const px = lastPx(p.coin, T); return px == null ? s : s + (p.dir === 'LONG' ? 1 : -1) * (px - p.entry) * p.qty; }, 0);
      const dk = Math.floor(T / 864e5); if (dk !== dlKey) { dlKey = dk; dlStart = eqNow; dayStop = false; }
      if (V.dayLoss && eqNow - dlStart <= -V.dayLoss * dlStart) dayStop = true;   // no new entries until the next UTC day
      if (V.gb) {   // equity pct below its 24h high → close all, no entries for h hours (scripts/backtest.mjs S.gb)
        roll.push({ T, eq: eqNow }); while (roll.length && roll[0].T < T - 864e5) roll.shift();
        const hi = roll.reduce((a, x) => Math.max(a, x.eq), 0);
        if (V.gb.keep) {   // gb.keep: only pause new entries while below (and h hours after); the open positions keep their own stops
          if (eqNow < hi * (1 - V.gb.pct)) { if (T >= pauseUntil) guards++; pauseUntil = T + V.gb.h * H; }
        } else if (open.length && eqNow < hi * (1 - V.gb.pct)) {
          for (const p of [...open]) { const px = lastPx(p.coin, T); if (px != null) fill(p, px, 'koruma', T); }
          pauseUntil = T + V.gb.h * H; guards++; roll.length = 0; roll.push({ T, eq: bal });
        }
      }
    }
    // 2. on 4H closes: trail the stops, exit on an opposite signal, open new positions
    if (T % H4 === 0) {
      const sigs = {}, mk = V.mkt ? mktRet(T, V.mkt) : null, up = mk != null && mk > (V.mkt?.th || 0);
      for (const p of [...open]) {
        const k = K4[p.coin], end = upto4(p.coin, T); if (end < 2) continue;
        const a = atrOf(k, V.atrN, end), cl = k[end - 1].c; if (!a) continue;
        if (p.dir === 'LONG') p.sl = Math.max(p.sl, cl - V.a * a); else p.sl = Math.min(p.sl, cl + V.a * a);
        const sg = (sigs[p.coin] = signal(V, k, end));
        if (V.flipExit && sg.s === (p.dir === 'LONG' ? -1 : 1)) fill(p, cl, 'sinyal döndü', T);
        else if (V.mkt?.exit && p.dir === 'LONG' && !up) fill(p, cl, 'piyasa döndü', T);
      }
      const vF = V.volTgt ? volFactor(btcVolAt(T, V.volTgt), V.volTgt) : 1;
      const uni = (T < pauseUntil || dayStop || !vF) ? [] : topN(T, V.top), cand = [];
      for (const c of uni) {
        if (open.some(p => p.coin === c)) continue;
        const k = K4[c], end = upto4(c, T); if (end < 30 || k[end - 1].t + H4 !== T) continue;
        const sg = sigs[c] || signal(V, k, end); if (!sg.s || (V.longOnly && sg.s < 0)) continue;
        if (V.mkt && (sg.s > 0 ? !up : V.mkt.both && up)) continue;
        const a = atrOf(k, V.atrN, end); if (!a) continue;
        if (V.maxStop && V.a * a / k[end - 1].c > V.maxStop) continue;   // skip very wide stops (wild new listings)
        cand.push({ c, s: sg.s, st: sg.st, a, px: k[end - 1].c });
      }
      cand.sort((x, y) => y.st - x.st);
      const eq = bal + open.reduce((s, p) => { const px = lastPx(p.coin, T); return px == null ? s : s + (p.dir === 'LONG' ? 1 : -1) * (px - p.entry) * p.qty; }, 0);
      for (const x of cand) {
        if (open.length >= V.mo) break;
        if (V.maxDir && open.filter(p => p.dir === (x.s > 0 ? 'LONG' : 'SHORT')).length >= V.maxDir) continue;
        const d = x.s, stopDist = V.a * x.a, entry = x.px * (1 + d * C.SLIP);
        let qty = eq * V.risk * vF / stopDist; qty = Math.min(qty, eq * C.MAX_LEV / entry);
        const feeIn = qty * entry * C.FEE; bal -= feeIn; fees += feeIn;
        open.push({ coin: x.c, dir: d > 0 ? 'LONG' : 'SHORT', entry, qty, sl: entry - d * stopDist, risk$: stopDist * qty, feeIn, fund: 0, t: T });
      }
    }
    // equity, drawdown, worst day (on 1H closes)
    const eq = bal + open.reduce((s, p) => { const px = lastPx(p.coin, T); return px == null ? s : s + (p.dir === 'LONG' ? 1 : -1) * (px - p.entry) * p.qty; }, 0);
    peak = Math.max(peak, eq); maxDD = Math.max(maxDD, (peak - eq) / peak * 100);
    const dk = Math.floor(T / 864e5); if (dk !== dayKey) { dayKey = dk; dayStart = eq; }
    worstDay = Math.min(worstDay, (eq - dayStart) / dayStart * 100);
    eqs.push([T, +eq.toFixed(2)]);
  }
  for (const p of [...open]) { const px = lastPx(p.coin, Math.floor(to / H) * H); if (px != null) fill(p, px, 'test sonu', to); }
  const wins = trades.filter(t => t.pnl > 0).length;
  return { eqs, n: trades.length, win: trades.length ? Math.round(wins / trades.length * 100) : 0, pnl: +((bal - C.START) / C.START * 100).toFixed(2), dd: +maxDD.toFixed(1), wd: +worstDay.toFixed(1), fees: +fees.toFixed(1), fund: +fundSum.toFixed(1), guards,
    longR: +trades.filter(t => t.dir === 'LONG').reduce((a, t) => a + t.R, 0).toFixed(1), shortR: +trades.filter(t => t.dir === 'SHORT').reduce((a, t) => a + t.R, 0).toFixed(1) };
}

const base = { sig: 'mom', L: 42, th: 0.03, a: 2.5, atrN: 14, top: 15, mo: 5, risk: 0.01, flipExit: true };
const VARIANTS = {
  m42: base, m21: { ...base, L: 21 }, m84: { ...base, L: 84 }, m12: { ...base, L: 12 },
  m42th0: { ...base, th: 0 }, m42th8: { ...base, th: 0.08 },
  m42a2: { ...base, a: 2 }, m42a35: { ...base, a: 3.5 },
  m42t30: { ...base, top: 30 }, m42t50: { ...base, top: 50 }, m42mo10: { ...base, mo: 10 }, m42lo: { ...base, longOnly: true },
  m42d3: { ...base, maxDir: 3 }, m42nf: { ...base, flipExit: false },
  dc30: { ...base, sig: 'dc', n: 30 }, dc60: { ...base, sig: 'dc', n: 60 }, dc120: { ...base, sig: 'dc', n: 120 }, dc60t30: { ...base, sig: 'dc', n: 60, top: 30 },
  ens: { ...base, sig: 'ens', Ls: [6, 18, 42, 84], need: 1 }, ens75: { ...base, sig: 'ens', Ls: [6, 18, 42, 84], need: 0.75 },
  ens30: { ...base, sig: 'ens', Ls: [6, 18, 42, 84], need: 1, top: 30 },
  dc60t30s15: { ...base, sig: 'dc', n: 60, top: 30, maxStop: 0.15 }, dc60t30s25: { ...base, sig: 'dc', n: 60, top: 30, maxStop: 0.25 },
  dc60t20: { ...base, sig: 'dc', n: 60, top: 20 }, dc60t40: { ...base, sig: 'dc', n: 60, top: 40 }, dc48t30: { ...base, sig: 'dc', n: 48, top: 30 }, dc72t30: { ...base, sig: 'dc', n: 72, top: 30 },
  dc60t30a2: { ...base, sig: 'dc', n: 60, top: 30, a: 2 }, dc60t30a3: { ...base, sig: 'dc', n: 60, top: 30, a: 3 }, dc60t30m3: { ...base, sig: 'dc', n: 60, top: 30, mo: 3 }, dc60t30m8: { ...base, sig: 'dc', n: 60, top: 30, mo: 8 },
};
// Research 38 (23 Dec 2026): the lab rule dc60t30s15 (D) with the live bot's guards, and its neighbours with the 15% stop cap
{ const D = VARIANTS.dc60t30s15; Object.assign(VARIANTS, {
  D, Dg3: { ...D, gb: { pct: 0.03, h: 24 } }, Dg4: { ...D, gb: { pct: 0.04, h: 24 } }, Dg5: { ...D, gb: { pct: 0.05, h: 24 } }, Dg3h12: { ...D, gb: { pct: 0.03, h: 12 } },
  Dd2: { ...D, dayLoss: 0.02 }, Da2: { ...D, a: 2 }, Da3: { ...D, a: 3 }, Dt20: { ...D, top: 20 }, Dt40: { ...D, top: 40 },
  Dm3: { ...D, mo: 3 }, Dm7: { ...D, mo: 7 }, Dr05: { ...D, risk: 0.005 }, Dn48: { ...D, n: 48 }, Dn72: { ...D, n: 72 },
  Dp3: { ...D, gb: { pct: 0.03, h: 24, keep: true } }, Dp3h12: { ...D, gb: { pct: 0.03, h: 12, keep: true } }, Dp4: { ...D, gb: { pct: 0.04, h: 24, keep: true } },
  Dg3h6: { ...D, gb: { pct: 0.03, h: 6 } }, Dg4h12: { ...D, gb: { pct: 0.04, h: 12 } },
  // Research 39: smaller positions (never larger) while BTC is wilder than its own last 20 days; s = no new entries beyond x times normal
  Dv24: { ...D, volTgt: { h: 24, n: 20, min: 0.5 } }, Dv72: { ...D, volTgt: { h: 72, n: 20, min: 0.5 } }, Dv24m3: { ...D, volTgt: { h: 24, n: 20, min: 0.33 } }, Dv72m3: { ...D, volTgt: { h: 72, n: 20, min: 0.33 } },
  Ds24x2: { ...D, volTgt: { h: 24, n: 20, skip: 2, flat: true } }, Ds24x15: { ...D, volTgt: { h: 24, n: 20, skip: 1.5, flat: true } },
  // Research 40: the breakout rule with many small positions (w), LONG only (l): a partner for the main bot's SHORT-only rules in rising markets
  Dl: { ...D, longOnly: true }, Dw: { ...D, top: 60, mo: 20, risk: 0.0025 }, Dwl: { ...D, top: 60, mo: 20, risk: 0.0025, longOnly: true }, Dw30l: { ...D, mo: 20, risk: 0.0025, longOnly: true },
  Dwl120: { ...D, n: 120, top: 60, mo: 20, risk: 0.0025, longOnly: true }, Dwla3: { ...D, a: 3, top: 60, mo: 20, risk: 0.0025, longOnly: true }, Dwlg: { ...D, top: 60, mo: 20, risk: 0.0025, longOnly: true, gb: { pct: 0.03, h: 24 } } });
  // Research 41: LONG breakouts only in a rising market. l = 5 x 1%, w = 20 x 0.25%; m = BTC over 20 days above 0 (10, 24: days; 5: above 5%), d = the median coin
  const m = { n: 120, th: 0 }, l = VARIANTS.Dl, w = VARIANTS.Dwl;
  Object.assign(VARIANTS, { lm: { ...l, mkt: m }, lm10: { ...l, mkt: { n: 60, th: 0 } }, lm24: { ...l, mkt: { n: 144, th: 0 } }, lm5: { ...l, mkt: { n: 120, th: 0.05 } }, lmx: { ...l, mkt: { ...m, exit: true } },
    ld: { ...l, mkt: { ...m, med: true } }, ld10: { ...l, mkt: { n: 60, th: 0, med: true } }, ld5: { ...l, mkt: { n: 120, th: 0.05, med: true } }, ldx: { ...l, mkt: { ...m, med: true, exit: true } },
    wm: { ...w, mkt: m }, wd: { ...w, mkt: { ...m, med: true } }, wdx: { ...w, mkt: { ...m, med: true, exit: true } }, Dm: { ...D, mkt: { ...m, both: true } }, Dd: { ...D, mkt: { ...m, med: true, both: true } } }); }
// Research 53: neighbours of Dd / Dm (breakouts in the market's own direction), the second side of the main bot
{ const D = VARIANTS.D, g = (n, med, x = {}) => ({ ...D, ...x, mkt: { n, th: 0, med, both: true } });
  Object.assign(VARIANTS, { E10: g(60, true), E15: g(90, true), E24: g(144, true), F10: g(60, false), F15: g(90, false), F24: g(144, false),
    En48: g(120, true, { n: 48 }), En72: g(120, true, { n: 72 }), Ea2: g(120, true, { a: 2 }), Ea3: g(120, true, { a: 3 }), Et20: g(120, true, { top: 20 }), Et40: g(120, true, { top: 40 }),
    Em3: g(120, true, { mo: 3 }), Em8: g(120, true, { mo: 8 }), Fn48: g(120, false, { n: 48 }), Fn72: g(120, false, { n: 72 }), Fa2: g(120, false, { a: 2 }), Fa3: g(120, false, { a: 3 }), Ft20: g(120, false, { top: 20 }), Ft40: g(120, false, { top: 40 }) }); }
const names = want.length ? want : Object.keys(VARIANTS);
console.log(`set ${set} · ${days} gün · pencereler ${offsets.join(' ')} · ${coins.length} coin · 4s mumlarla trend kuralları (Araştırma 33)`);
console.log('varyant'.padEnd(10), offsets.map(o => String(o).padStart(7)).join(''), ' |  ort.  ort.maxDD  kötü gün ort/en  işlem  kazanç%  longR shortR fonlama koruma');
for (const n of names) {
  const V = VARIANTS[n]; if (!V) { console.log(n, 'yok'); continue; }
  const rs = offsets.map(o => { const to = END - o * 864e5; return run(V, to - days * 864e5, to); });
  if (process.env.EQOUT) rs.forEach((r, i) => fs.writeFileSync(`${process.env.EQOUT}_${offsets[i]}_${n}.json`, JSON.stringify(r.eqs)));   // Research 35
  const m = a => a.reduce((x, y) => x + y, 0) / a.length;
  console.log(n.padEnd(10), rs.map(r => String(r.pnl).padStart(7)).join(''), ' |', m(rs.map(r => r.pnl)).toFixed(1).padStart(5), m(rs.map(r => r.dd)).toFixed(1).padStart(9),
    `${m(rs.map(r => r.wd)).toFixed(1)}/${Math.min(...rs.map(r => r.wd)).toFixed(1)}`.padStart(16), String(Math.round(m(rs.map(r => r.n)))).padStart(6), String(Math.round(m(rs.map(r => r.win)))).padStart(8),
    m(rs.map(r => r.longR)).toFixed(1).padStart(6), m(rs.map(r => r.shortR)).toFixed(1).padStart(6), m(rs.map(r => r.fund)).toFixed(1).padStart(7), m(rs.map(r => r.guards)).toFixed(1).padStart(6));
}
