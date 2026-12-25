// Backtest the stock rules on daily candles (Yahoo, saved by the probe script).
// Signal at the close of day t, entry at the open of day t+1. Long only, paper.
// Usage: node scripts/stock-backtest.mjs <dataDir> <bist|us> [variant ...]   env YEARS (default 4), MEND=0 (the raw data, as before 24 Dec 2026)
// Yahoo leaves out rights issues on Borsa İstanbul (HEKTS 9 Sep 2024, KONTR 1 Dec 2025) and never restated CCOLA before 1 Aug 2024; it also has days
// with a price of zero. The candles are mended here the same way as in the live engine (lib/stocks/shares.js), and what was changed is printed.
import fs from 'fs';
import { MARKETS } from '../lib/stocks/config.js';
import { analyze, regime } from '../lib/stocks/analysis.js';
import { mend } from '../lib/stocks/shares.js';

const [dir, mk] = process.argv.slice(2, 4);
const M = MARKETS[mk];
const file = s => `${dir}/${s.replace(/[^A-Za-z0-9.-]/g, '_')}.json`;
const seen = globalThis.WATCH || (rows => rows);   // scripts/test/saat.mjs checks that no candle is read before it could be known (globalThis.NOW)
const data = {};
for (const s of M.universe) if (fs.existsSync(file(s))) {
  const raw = JSON.parse(fs.readFileSync(file(s))), k = raw.filter(x => x.c > 0 && x.o > 0 && x.h > 0 && x.l > 0);
  data[s] = seen(process.env.MEND === '0' ? raw : mend(k, [], M.jump), '1d');
  const jumps = k.slice(1).map((x, i) => [x, x.o / k[i].c]).filter(([, r]) => Math.abs(Math.log(r)) > (M.jump || 0.45));
  if (jumps.length || k.length !== raw.length) console.log(`${s}: ${raw.length - k.length} boş gün · ${jumps.map(([x, r]) => `${new Date(x.t).toISOString().slice(0, 10)} ×${r.toFixed(3)}`).join(', ') || 'sıçrama yok'}`);
}
const idx = seen(JSON.parse(fs.readFileSync(file(M.index))), '1d');
const syms = Object.keys(data);
const dayKey = t => Math.floor((t + 3 * 3.6e6) / 864e5); // calendar day (shifted so BIST/US sessions stay on one day)
const pos = {}; for (const s of syms) { pos[s] = new Map(data[s].map((x, i) => [dayKey(x.t), i])); }
const idxPos = new Map(idx.map((x, i) => [dayKey(x.t), i]));

// Short-term breakout rules (never live: they trailed both indexes) and the shared knobs.
const B = {
  breakout: true, pullback: false, trend: false,
  needFlow: true,        // money flowing in: CMF(20) > 0 and OBV rising
  regime: true,          // no new buys while the index is below its 200-day average
  stopAtr: 2,            // first stop 2 x ATR(20) under the entry
  trailAtr: 3,           // then trail 3 x ATR(20) under the highest close
  exitSma50: false,
  risk: 0.015,           // risk 1.5% of the market's capital per position
  maxPosPct: 25,         // at most 25% of the capital in one stock
  maxOpen: 5,
};
// Entry rule (S = strategy knobs). Returns null or { stop, why }.
function entrySignal(a, S) {
  if (!a) return null;
  const okFlow = !S.needFlow || (a.flow.cmf > 0 && a.flow.obv > 0);
  if (!okFlow) return null;
  if (S.minScore && a.score < S.minScore) return null;
  let hit = false, why = '';
  if (S.breakout && a.setup === 'breakout') { hit = true; why = a.why; }
  if (S.pullback && a.setup === 'pullback' && a.rsi < (S.pullRsi ?? 50)) { hit = true; why = a.why; }
  if (S.trend && a.setup === 'uptrend') { hit = true; why = a.why; }
  if (!hit) return null;
  return { stop: a.px - S.stopAtr * a.atr, why };
}

// One day for an open position: c = today's candle. Returns null or { price, why } to close.
function exitCheck(p, c, a, S) {
  if (c.l <= p.stop) return { price: Math.min(c.o, p.stop), why: 'zarar durdur' };
  p.best = Math.max(p.best, c.c);
  const trail = p.best - S.trailAtr * p.atr;
  if (trail > p.stop) p.stop = trail;
  if (S.exitSma50 && a && c.c < a.s50) return { price: c.c, why: '50 günlük ortalamanın altında kapanış' };
  return null;
}

const VARIANTS = {
  current: B,
  brk: { ...B, needFlow: false, regime: false },
  brkFlow: { ...B, regime: false },
  brkReg: { ...B, needFlow: false },
  pull: { ...B, breakout: false, pullback: true },
  pullFlow: { ...B, breakout: false, pullback: true, needFlow: true },
  mix: { ...B, pullback: true },
  trend: { ...B, breakout: false, trend: true, minScore: 60 },
  trail4: { ...B, trailAtr: 4 },
  trail25: { ...B, trailAtr: 2.5 },
  sma50: { ...B, exitSma50: true },
  stop3: { ...B, stopAtr: 3 },
  max3: { ...B, maxOpen: 3, maxPosPct: 34 },
  max8: { ...B, maxOpen: 8, maxPosPct: 15 },
  // long term: every `every` trading days hold the top N uptrend stocks by score, equal weight.
  // No trailing stop; a position is sold when it drops out of the list or (s200) closes under its 200-day average.
  rot5: { ...B, rotate: { every: 21, top: 5 }, stopAtr: 99, trailAtr: 99 },
  rot5s: { ...B, rotate: { every: 21, top: 5, s200: true }, stopAtr: 99, trailAtr: 99 },
  rot5nf: { ...B, rotate: { every: 21, top: 5 }, stopAtr: 99, trailAtr: 99, needFlow: false },
  rot5nr: { ...B, rotate: { every: 21, top: 5 }, stopAtr: 99, trailAtr: 99, regime: false },
  rot8: { ...B, rotate: { every: 21, top: 8 }, stopAtr: 99, trailAtr: 99 },
  rot5q: { ...B, rotate: { every: 63, top: 5 }, stopAtr: 99, trailAtr: 99 },
  rot5qs: { ...B, rotate: { every: 63, top: 5, s200: true }, stopAtr: 99, trailAtr: 99 },
  rot8q: { ...B, rotate: { every: 63, top: 8 }, stopAtr: 99, trailAtr: 99 },
  rot5st5: { ...B, rotate: { every: 21, top: 5 }, stopAtr: 5, trailAtr: 99 },
  rot8qst6: { ...B, rotate: { every: 63, top: 8 }, stopAtr: 6, trailAtr: 99 },
  rot8qre: { ...B, rotate: { every: 63, top: 8, reentry: true }, stopAtr: 99, trailAtr: 99 },
  rot5re: { ...B, rotate: { every: 21, top: 5, reentry: true }, stopAtr: 99, trailAtr: 99 },
  // looser long-term picks, no regime filter (trade even when the index is weak)
  u5any: { ...B, regime: false, rotate: { every: 21, top: 5, pick: 'any' }, stopAtr: 99, trailAtr: 99 },
  u5flow: { ...B, regime: false, rotate: { every: 21, top: 5, pick: 'flow' }, stopAtr: 99, trailAtr: 99 },
  u5rs: { ...B, regime: false, rotate: { every: 21, top: 5, pick: 'any', rank: 'rs' }, stopAtr: 99, trailAtr: 99 },
  u5yr: { ...B, regime: false, rotate: { every: 21, top: 5, pick: 'any', rank: 'r250' }, stopAtr: 99, trailAtr: 99 },
  b8any: { ...B, regime: false, rotate: { every: 63, top: 8, pick: 'any' }, stopAtr: 99, trailAtr: 99 },
  b8flow: { ...B, regime: false, rotate: { every: 63, top: 8, pick: 'flow' }, stopAtr: 99, trailAtr: 99 },
  b8rs: { ...B, regime: false, rotate: { every: 63, top: 8, pick: 'any', rank: 'rs' }, stopAtr: 99, trailAtr: 99 },
  b8yr: { ...B, regime: false, rotate: { every: 63, top: 8, pick: 'any', rank: 'r250' }, stopAtr: 99, trailAtr: 99 },
  b8m: { ...B, regime: false, rotate: { every: 21, top: 8, pick: 'any' }, stopAtr: 99, trailAtr: 99 },
  b8mflow: { ...B, regime: false, rotate: { every: 21, top: 8, pick: 'flow' }, stopAtr: 99, trailAtr: 99 },
  b5rs: { ...B, regime: false, rotate: { every: 63, top: 5, pick: 'any', rank: 'rs' }, stopAtr: 99, trailAtr: 99 },
  b10rs: { ...B, regime: false, rotate: { every: 63, top: 10, pick: 'any', rank: 'rs' }, stopAtr: 99, trailAtr: 99 },
  b8rsm: { ...B, regime: false, rotate: { every: 21, top: 8, pick: 'any', rank: 'rs' }, stopAtr: 99, trailAtr: 99 },
  b8rsf: { ...B, regime: false, rotate: { every: 63, top: 8, pick: 'flow', rank: 'rs' }, stopAtr: 99, trailAtr: 99 },
  b8rsr: { ...B, regime: true, rotate: { every: 63, top: 8, pick: 'any', rank: 'rs', reentry: true }, stopAtr: 99, trailAtr: 99 },
  u5rsq: { ...B, regime: false, rotate: { every: 63, top: 5, pick: 'any', rank: 'rs' }, stopAtr: 99, trailAtr: 99 },
  u8rsq: { ...B, regime: false, rotate: { every: 63, top: 8, pick: 'any', rank: 'rs' }, stopAtr: 99, trailAtr: 99 },
  u8rs: { ...B, regime: false, rotate: { every: 21, top: 8, pick: 'any', rank: 'rs' }, stopAtr: 99, trailAtr: 99 },
  u5rsf: { ...B, regime: false, rotate: { every: 21, top: 5, pick: 'flow', rank: 'rs' }, stopAtr: 99, trailAtr: 99 },
  rot8qnr: { ...B, rotate: { every: 63, top: 8 }, stopAtr: 99, trailAtr: 99, regime: false },
  rot8qnf: { ...B, rotate: { every: 63, top: 8 }, stopAtr: 99, trailAtr: 99, needFlow: false },
  ew: { ...B, rotate: { every: 99999, top: 999, all: true }, stopAtr: 99, trailAtr: 99, regime: false }, // equal-weight buy & hold of the list
};

function run(S, from, to) {
  let cash = M.start, peak = M.start, maxDD = 0;
  const open = [], trades = [], pending = [];
  const days = idx.filter(x => x.t >= from && x.t <= to);
  let eq = M.start, nDay = 0;
  for (const day of days) {
    const dk = dayKey(day.t); globalThis.NOW = day.t + 3.6e6;   // the market has opened: today's open is known, its close is not
    // 1. fill pending entries at today's open
    for (const e of pending.splice(0)) {
      const i = pos[e.s].get(dk); if (i == null) continue;
      const k = data[e.s][i], entry = k.o * (1 + M.fee / 3);
      const stopDist = entry - e.stop; if (stopDist <= 0) continue;
      let qty = e.w ? Math.min(eq * e.w / entry, cash / entry / (1 + M.fee)) : Math.min(eq * S.risk / stopDist, eq * S.maxPosPct / 100 / entry, cash / entry / (1 + M.fee));
      if (M.wholeShares) qty = Math.floor(qty);
      if (qty <= 0 || (!S.rotate && open.length >= S.maxOpen)) continue;
      const cost = qty * entry * (1 + M.fee); cash -= cost;
      open.push({ s: e.s, qty, entry, cost, stop: e.stop, best: entry, atr: e.atr, t: k.t, why: e.why });
    }
    globalThis.NOW = day.t + 13 * 3.6e6;   // the market has closed
    // 2. manage open positions on today's candle
    for (const p of [...open]) {
      const i = pos[p.s].get(dk); if (i == null) continue;
      const k = data[p.s][i], a = S.exitSma50 || S.rotate?.s200 ? analyze(data[p.s], idx, i + 1) : null;
      const x = S.rotate?.s200 && a && k.c < a.s200 ? { price: k.c, why: '200 günlük ortalamanın altında kapanış' } : exitCheck(p, k, a, S);
      if (x) {
        const got = p.qty * x.price * (1 - M.fee); cash += got;
        trades.push({ s: p.s, pnl: got - p.cost, ret: got / p.cost - 1, days: (k.t - p.t) / 864e5, why: x.why });
        open.splice(open.indexOf(p), 1);
      }
    }
    // 3. mark to market
    eq = cash + open.reduce((a, p) => { const i = pos[p.s].get(dk); return a + p.qty * (i != null ? data[p.s][i].c : p.entry); }, 0);
    peak = Math.max(peak, eq); maxDD = Math.max(maxDD, (peak - eq) / peak * 100);
    // 4a. rotation (long term)
    if (S.rotate) {
      nDay++;
      // reentry: while fully in cash, look every day instead of waiting for the next rebalance date
      const dueDay = nDay % S.rotate.every === 1 || (S.rotate.all && nDay === 1);
      if (!dueDay && S.rotate.every > 1 && !(S.rotate.reentry && open.length === 0 && pending.length === 0)) continue;
      const ii = idxPos.get(dk), riskOn = !S.regime || ii == null || regime(idx, ii + 1).on;
      const scored = [];
      for (const s of syms) {
        const i = pos[s].get(dk); if (i == null) continue;
        const a = analyze(data[s], idx, i + 1); if (!a) continue;
        const ok = S.rotate.all || S.rotate.pick === 'any' || (S.rotate.pick === 's200' ? a.px > a.s200
          : S.rotate.pick === 'flow' ? a.flow.cmf > 0 || a.flow.obv > 0
          : S.rotate.pick === 'rs' ? (a.rs ?? -1) > 0
          : a.px > a.s200 && a.s50 > a.s200 && (!S.needFlow || a.flow.cmf > 0));
        if (ok) scored.push({ s, a });
      }
      const rank = S.rotate.rank === 'rs' ? x => x.a.rs ?? -9 : S.rotate.rank === 'r250' ? x => x.a.r250 : x => x.a.score;
      scored.sort((x, y) => rank(y) - rank(x));
      const top = Math.min(S.rotate.top, S.rotate.all ? syms.length : S.rotate.top);
      const keep = new Set(riskOn ? scored.slice(0, top).map(x => x.s) : []);
      for (const p of [...open]) {
        const i = pos[p.s].get(dk); if (i == null || keep.has(p.s)) continue;
        const got = p.qty * data[p.s][i].c * (1 - M.fee); cash += got;
        trades.push({ s: p.s, pnl: got - p.cost, ret: got / p.cost - 1, days: (data[p.s][i].t - p.t) / 864e5, why: 'listeden çıktı' });
        open.splice(open.indexOf(p), 1);
      }
      const slots = top - open.length;
      const buy = scored.filter(x => keep.has(x.s) && !open.some(p => p.s === x.s)).slice(0, slots);
      for (const x of buy) pending.push({ s: x.s, stop: x.a.px - S.stopAtr * x.a.atr, atr: x.a.atr, why: 'aylık seçim', w: 1 / top });
      continue;
    }
    // 4. signals at today's close -> buy tomorrow
    const ii = idxPos.get(dk);
    if (S.regime && ii != null && !regime(idx, ii + 1).on) continue;
    if (open.length >= S.maxOpen) continue;
    const cands = [];
    for (const s of syms) {
      if (open.some(p => p.s === s)) continue;
      const i = pos[s].get(dk); if (i == null) continue;
      const a = analyze(data[s], idx, i + 1); const sig = entrySignal(a, S);
      if (sig) cands.push({ s, stop: sig.stop, atr: a.atr, score: a.score, why: sig.why });
    }
    cands.sort((x, y) => y.score - x.score);
    pending.push(...cands.slice(0, S.maxOpen - open.length));
  }
  globalThis.NOW = undefined; const last = days.at(-1), lk = dayKey(last.t);
  for (const p of open) { const i = pos[p.s].get(lk) ?? data[p.s].length - 1; const got = p.qty * data[p.s][i].c * (1 - M.fee); trades.push({ s: p.s, pnl: got - p.cost, ret: got / p.cost - 1, days: 0, why: 'test sonu' }); cash += got; }
  const w = trades.filter(t => t.pnl > 0), l = trades.filter(t => t.pnl <= 0);
  const gw = w.reduce((a, t) => a + t.pnl, 0), gl = -l.reduce((a, t) => a + t.pnl, 0);
  const idx0 = days[0].c, idx1 = last.c;
  let ip = 0, idd = 0; for (const d of days) { ip = Math.max(ip, d.c); idd = Math.max(idd, (ip - d.c) / ip * 100); }
  return {
    ret: +((cash / M.start - 1) * 100).toFixed(1), idd: +idd.toFixed(1), bh: +((idx1 / idx0 - 1) * 100).toFixed(1), maxDD: +maxDD.toFixed(1),
    n: trades.length, win: trades.length ? Math.round(w.length / trades.length * 100) : 0, pf: gl ? +(gw / gl).toFixed(2) : null,
    hold: trades.length ? Math.round(trades.reduce((a, t) => a + t.days, 0) / trades.length) : 0,
  };
}

const years = +(process.env.YEARS || 4);
const to = idx.at(-1).t, from = to - years * 365.25 * 864e5, mid = (from + to) / 2;
console.log(`${M.name}: ${new Date(from).toISOString().slice(0, 10)} → ${new Date(to).toISOString().slice(0, 10)} (${years} yıl), ${syms.length} hisse, başlangıç ${M.start} ${M.cur}`);
console.log('variant'.padEnd(10), ' getiri%  endeks%  maxDD(endeks)  işlem kazanç%   PF  gün | 1.yarı (endeks) | 2.yarı (endeks)');
for (const n of process.argv.slice(4).length ? process.argv.slice(4) : Object.keys(VARIANTS)) {
  const S = VARIANTS[n], r = run(S, from, to), a = run(S, from, mid), b = run(S, mid, to);
  console.log(n.padEnd(10), String(r.ret).padStart(8), String(r.bh).padStart(8), `${r.maxDD}(${r.idd})`.padStart(13), String(r.n).padStart(6), String(r.win).padStart(7), String(r.pf).padStart(6), String(r.hold).padStart(4),
    '|', `${a.ret} (${a.bh})`.padStart(15), '|', `${b.ret} (${b.bh})`.padStart(15));
}
