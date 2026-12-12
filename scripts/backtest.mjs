// Backtest the chart rules on past candles (Binance spot klines saved as JSON by fetch script).
// Money flow and news are not available for the past, so both variants are tested on charts and exits only.
// Usage: node scripts/backtest.mjs <dataDir> [variant ...]
import fs from 'fs';
import { CONFIG as C } from '../lib/config.js';
import { readChart, atr } from '../lib/indicators.js';
import { confluence, planTrade, newPosition, stepPosition } from '../lib/strategy.js';

const dir = process.argv[2];
const TFMS = { '5m': 3e5, '15m': 9e5, '1H': 3.6e6, '4H': 1.44e7 };
const FILE = { '5m': '5m', '15m': '15m', '1H': '1h', '4H': '4h' };
// coins: COINS env (comma list), else every coin with a full set of files in the data folder
const COINS = process.env.COINS ? process.env.COINS.split(',')
  : [...new Set(fs.readdirSync(dir).filter(f => f.endsWith('_5m.json')).map(f => f.split('_')[0]))]
    .filter(c => Object.values(FILE).every(tf => fs.existsSync(`${dir}/${c}_${tf}.json`)));
const MAXO = +process.env.MAXOPEN || C.MAX_OPEN;
const data = {};
for (const coin of COINS) for (const tf of Object.keys(TFMS)) data[coin + tf] = JSON.parse(fs.readFileSync(`${dir}/${coin}_${FILE[tf]}.json`));
const fund = {}; // funding rate history (OKX), optional
for (const coin of COINS) { try { fund[coin] = JSON.parse(fs.readFileSync(`${dir}/${coin}_funding.json`)); } catch { fund[coin] = []; } }
const fundAt = (coin, T) => { let v = null; for (const x of fund[coin]) { if (x.t > T) break; v = x.f; } return v; };
const fundAvg = (coin, T, n = 21) => { const xs = fund[coin].filter(x => x.t <= T).slice(-n); return xs.length >= 6 ? xs.reduce((a, x) => a + x.f, 0) / xs.length : null; };

export const OLD = { v: 1, needH1: false, needH4: false, trendFilter: false, swingStop: false, stopPad: 0, stopMinAtr: 0, stopMaxAtr: 99, roomR: 0, tpR: 2, partialFrac: 0, lockR: 0, trailAtr: 0 };
const N = C.STRAT;
const VARIANTS = {
  old: OLD,                                                  // rules before 13 Dec 2026
  new: N,                                                    // current rules (config.js STRAT)
  v2: { ...N, fundMax: undefined },                          // 13 Dec 2026 first v2 (no funding filter)
  exitsOnly: { ...OLD, tpR: 3, partialFrac: 0.5, lockR: 0.2, trailAtr: 2 },
  noH4: { ...N, needH4: false },
  room15: { ...N, roomR: 1.5 },
  stop15m: { ...N, stopTf: '15m', stopMinAtr: 1, stopMaxAtr: 2.5, minStopPct: 0.004 },
  noTrail: { ...N, trailAtr: 0 },
  noPartial: { ...N, partialFrac: 0 },
  // 13 Dec 2026 ideas
  noAsia: { ...N, blockHours: [0, 1, 2, 3, 4, 5, 6, 7] },
  noLate: { ...N, blockHours: [20, 21, 22, 23] },
  noWeekendish: { ...N, blockHours: [22, 23, 0, 1, 2, 3, 4, 5] },
  fund3: { ...N, fundMax: 0.0003 },
  fund1: { ...N, fundMax: 0.0001 },
  fund0: { ...N, fundMax: 0 },
  retest1: { ...N, retest: 1 },
  retest2: { ...N, retest: 2 },
  atr04: { ...N, minAtrPct: 0.004 },
  atr06: { ...N, minAtrPct: 0.006 },
  time12: { ...N, timeStopH: 12 },
  time24: { ...N, timeStopH: 24 },
  fund05: { ...N, fundMax: 0.00005 },
  fundNeg: { ...N, fundMax: -0.00005 },
  f0retest: { ...N, fundMax: 0, retest: 1 },
  f0time12: { ...N, fundMax: 0, timeStopH: 12 },
  f0noH4: { ...N, fundMax: 0, needH4: false },
  f0room15: { ...N, fundMax: 0, roomR: 1.5 },
  shortOnly: { ...N, noLong: true },
  rel0: { ...N, fundRel: 0 },
  rel05: { ...N, fundRel: 0.00005 },
  relN: { ...N, fundRel: -0.00002 },
  rel0f1: { ...N, fundRel: 0, fundMax: 0.0001 },
};

function slice(coin, tf, T, n = 150) {
  const k = data[coin + tf], m = TFMS[tf];
  let hi = k.length; // binary search: last candle with t + m <= T
  let lo = 0; while (lo < hi) { const mid = (lo + hi) >> 1; if (k[mid].t + m <= T) lo = mid + 1; else hi = mid; }
  return k.slice(Math.max(0, lo - n), lo);
}

function run(S, { from, to }) {
  let balance = C.START, peak = C.START, maxDD = 0;
  const open = [], trades = [], cooldown = {};
  const fill = (p, price, qty) => {
    const d = p.dir === 'LONG' ? 1 : -1, f = price * (1 - d * C.SLIP);
    const fees = (qty * p.entry + qty * f) * C.FEE, pnl = d * (f - p.entry) * qty - fees;
    p.realized += pnl; p.rSum += d * (f - p.entry) * qty / (p.qty0 * p.r); p.qty -= qty; balance += pnl;
  };
  const close = (p, price, why, t) => {
    fill(p, price, p.qty);
    trades.push({ coin: p.coin, dir: p.dir, pnl: p.realized, R: p.rSum, why, t, openedAt: p.openedAt });
    open.splice(open.indexOf(p), 1); cooldown[p.coin] = t + C.COOLDOWN_MIN * 6e4;
  };
  for (let T = from; T <= to; T += TFMS['15m']) {
    // 1. walk 5m candles since the last check
    for (const p of [...open]) {
      const k5 = data[p.coin + '5m'];
      for (const c of k5) {
        if (c.t < p.lastCheck) continue;
        if (c.t + 3e5 > T) break;
        let done = false;
        for (const a of stepPosition(p, c, p.atrS, S)) {
          if (a.type === 'partial') fill(p, a.price, p.qty0 * a.frac);
          if (a.type === 'close') { close(p, a.price, a.why, c.t + 3e5); done = true; }
        }
        if (done) break;
        p.lastCheck = c.t + 3e5;
      }
    }
    // 2. read the charts, close on signal flip, open new positions
    const rows = COINS.map(coin => {
      const charts = {}; for (const tf of C.TFS) charts[tf] = readChart(slice(coin, tf, T));
      const price = slice(coin, '5m', T, 1)[0]?.c;
      return { coin, charts, price, ...confluence(charts, S) };
    }).filter(r => r.price != null);
    for (const p of [...open]) {
      const r = rows.find(x => x.coin === p.coin);
      if (!r) continue;
      if ((p.dir === 'LONG' ? r.shorts : r.longs) >= C.MIN_AGREE) close(p, r.price, 'sinyal döndü', T);
    }
    const equity = balance + open.reduce((a, p) => { const r = rows.find(x => x.coin === p.coin); if (!r) return a; return a + (p.dir === 'LONG' ? 1 : -1) * (r.price - p.entry) * p.qty; }, 0);
    peak = Math.max(peak, equity); maxDD = Math.max(maxDD, (peak - equity) / peak * 100);
    const cands = rows.filter(r => r.dir && !open.some(p => p.coin === r.coin) && (cooldown[r.coin] || 0) <= T)
      .sort((a, b) => Math.max(b.longs, b.shorts) - Math.max(a.longs, a.shorts));
    for (const r of cands) {
      if (open.length >= MAXO) break;
      const plan = planTrade(r.dir, r.price, slice(r.coin, '15m', T), slice(r.coin, '1H', T), S, { now: T, funding: fundAt(r.coin, T), fundingAvg: fundAvg(r.coin, T) });
      if (!plan.ok || (S.noLong && r.dir === 'LONG')) continue;
      const p = newPosition({ coin: r.coin, dir: r.dir, price: r.price, stopDist: plan.stopDist, equity, risk: C.RISK, now: T, S });
      p.rSum = 0; p.atrS = plan.atrS; open.push(p);
    }
  }
  for (const p of [...open]) close(p, slice(p.coin, '5m', to, 1)[0].c, 'test sonu', to);
  const wins = trades.filter(t => t.pnl > 0), losses = trades.filter(t => t.pnl <= 0);
  const gw = wins.reduce((a, t) => a + t.pnl, 0), gl = -losses.reduce((a, t) => a + t.pnl, 0);
  const sumR = trades.reduce((a, t) => a + t.R, 0);
  const longs = trades.filter(t => t.dir === 'LONG'), shorts = trades.filter(t => t.dir === 'SHORT');
  return {
    trades: trades.length, win: trades.length ? +(wins.length / trades.length * 100).toFixed(0) : 0,
    pnlPct: +((balance - C.START) / C.START * 100).toFixed(2), maxDD: +maxDD.toFixed(1),
    pf: gl ? +(gw / gl).toFixed(2) : null, avgR: trades.length ? +(sumR / trades.length).toFixed(3) : 0,
    longR: +longs.reduce((a, t) => a + t.R, 0).toFixed(1), shortR: +shorts.reduce((a, t) => a + t.R, 0).toFixed(1),
    list: trades,
  };
}

const all = data[(COINS.includes('BTC') ? 'BTC' : COINS[0]) + '15m'];
const to = all[all.length - 1].t + TFMS['15m'] - (+(process.env.OFFSET || 0)) * 864e5;
const days = +(process.env.DAYS || 28);
const start = to - days * 864e5;
const names = process.argv.slice(3).length ? process.argv.slice(3) : Object.keys(VARIANTS);
const half = (start + to) / 2;
console.log(`test: ${new Date(start).toISOString().slice(0, 16)} → ${new Date(to).toISOString().slice(0, 16)} (${days} gün), ${COINS.length} coin, en fazla ${MAXO} açık pozisyon`);
console.log('variant'.padEnd(13), 'işlem kazanç%  K/Z%   maxDD   PF   ortR   longR shortR | 1.yarı K/Z% 2.yarı K/Z%');
for (const n of names) {
  const S = VARIANTS[n];
  const r = run(S, { from: start, to }), a = run(S, { from: start, to: half }), b = run(S, { from: half, to });
  console.log(n.padEnd(13), String(r.trades).padStart(5), String(r.win).padStart(6), String(r.pnlPct).padStart(7), String(r.maxDD).padStart(6), String(r.pf).padStart(6), String(r.avgR).padStart(7), String(r.longR).padStart(6), String(r.shortR).padStart(6), '|', String(a.pnlPct).padStart(9), String(b.pnlPct).padStart(10));
  if (process.env.DUMP === n) fs.writeFileSync(`${dir}/../trades_${n}.json`, JSON.stringify(r.list, null, 1));
}
