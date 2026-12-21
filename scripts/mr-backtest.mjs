// Research 18: mean reversion for choppy markets, tested on its own (the live strategy is not touched).
// Idea: when a coin has gone nowhere for two days (low efficiency ratio on 1H candles), a close outside its
// Bollinger band with an extreme RSI tends to come back to the middle band.
//   LONG : close < lower band (SMA20 − k·std) and RSI(14) < lo     SHORT: close > upper band and RSI > hi
//   stop 1.5 × ATR(1H) from entry · target = middle band (SMA20, updated every hour) · closed after 24 h
//   risk 1% of the balance per trade, at most 5 open, one per coin, taker fee both sides, slippage on market fills
//   entry on the next 1H candle's open (no look-ahead) · inside a candle the stop is checked before the target
// Usage: DAYS=58 node scripts/mr-backtest.mjs <data dir> [variant ...]   (same data folders as scripts/backtest.mjs)
// Paper research only: no orders are ever sent anywhere.
import fs from 'node:fs';
import { rsi } from '../lib/indicators.js';
import { CONFIG as C } from '../lib/config.js';

const dir = process.argv[2];
const H = 3.6e6;
const COINS = [...new Set(fs.readdirSync(dir).filter(f => f.endsWith('_1h.json')).map(f => f.split('_')[0]))];
const k1h = {}, k4h = {};
for (const c of COINS) k1h[c] = JSON.parse(fs.readFileSync(`${dir}/${c}_1h.json`));
k4h.BTC = fs.existsSync(`${dir}/BTC_4h.json`) ? JSON.parse(fs.readFileSync(`${dir}/BTC_4h.json`)) : [];

// efficiency ratio over n candles: net move / sum of candle-to-candle moves (1 = straight line, ~0 = back and forth)
function erArr(cl, n) {
  const out = new Array(cl.length).fill(null);
  let path = 0;
  for (let i = 1; i < cl.length; i++) {
    path += Math.abs(cl[i] - cl[i - 1]);
    if (i > n) path -= Math.abs(cl[i - n] - cl[i - n - 1]);
    if (i >= n && path > 0) out[i] = Math.abs(cl[i] - cl[i - n]) / path;
  }
  return out;
}
// Wilder ATR, same formula as lib/indicators.js atr(), as a running series
function atrArr(k, p = 14) {
  const out = new Array(k.length).fill(null);
  let a = 0;
  for (let i = 1; i < k.length; i++) {
    const tr = Math.max(k[i].h - k[i].l, Math.abs(k[i].h - k[i - 1].c), Math.abs(k[i].l - k[i - 1].c));
    a = i <= p ? a + tr / p : (a * (p - 1) + tr) / p;
    if (i >= p) out[i] = a;
  }
  return out;
}
function bands(cl, n = 20) {
  const mid = new Array(cl.length).fill(null), sd = new Array(cl.length).fill(null);
  for (let i = n - 1; i < cl.length; i++) {
    let s = 0, q = 0;
    for (let j = i - n + 1; j <= i; j++) { s += cl[j]; q += cl[j] * cl[j]; }
    const m = s / n; mid[i] = m; sd[i] = Math.sqrt(Math.max(q / n - m * m, 0));
  }
  return { mid, sd };
}
const IND = {};
for (const c of COINS) {
  const k = k1h[c], cl = k.map(x => x.c), b = bands(cl);
  IND[c] = { idx: new Map(k.map((x, i) => [x.t, i])), mid: b.mid, sd: b.sd, rsi: rsi(cl), atr: atrArr(k), er48: erArr(cl, 48) };
}
const btcEr = erArr(k4h.BTC.map(x => x.c), 120);
const btcErAt = T => { let v = null; for (let i = 0; i < k4h.BTC.length && k4h.BTC[i].t + 4 * H <= T; i++) v = btcEr[i]; return v; };
const btcErCache = new Map();
const btcErH = T => { if (!btcErCache.has(T)) btcErCache.set(T, btcErAt(T)); return btcErCache.get(T); };

const BASE = { k: 2, lo: 30, hi: 70, er: 0.25, btcEr: null, stopAtr: 1.5, maxH: 24, risk: 0.01, maxOpen: 5 };
const VARIANTS = {
  mr: BASE,                                   // the one setting chosen before the test
  mrBtc: { ...BASE, btcEr: 0.2 },             // only while BTC's 20-day efficiency ratio is under 0.2
  // robustness checks only (not candidates on their own)
  mrK25: { ...BASE, k: 2.5 },
  mrR25: { ...BASE, lo: 25, hi: 75 },
  mrEr20: { ...BASE, er: 0.2 },
  mrEr35: { ...BASE, er: 0.35 },
  mrNoEr: { ...BASE, er: null },
};

function run(S, from, to) {
  let bal = C.START, peak = C.START, maxDD = 0, fees = 0;
  const open = [], list = [], lastExit = {};
  const close = (p, px, why, T) => {
    const d = p.dir === 'LONG' ? 1 : -1, fee = p.qty * px * C.FEE;
    const pnl = d * (px - p.entry) * p.qty - fee - p.fee;
    bal += pnl; fees += fee + p.fee;
    peak = Math.max(peak, bal); maxDD = Math.max(maxDD, (peak - bal) / peak * 100);
    list.push({ coin: p.coin, dir: p.dir, R: pnl / p.riskUsd, pnl, why, btcEr: p.btcEr, t: p.t, h: (T - p.t) / H });
    lastExit[p.coin] = T;
  };
  for (let T = Math.ceil(from / H) * H; T < to; T += H) {
    // 1. manage open positions on the candle [T−1h, T)
    for (let j = open.length - 1; j >= 0; j--) {
      const p = open[j], I = IND[p.coin], i = I.idx.get(T - H);
      if (i == null) continue;
      const c = k1h[p.coin][i], d = p.dir === 'LONG' ? 1 : -1;
      const adverse = d > 0 ? c.l : c.h, favor = d > 0 ? c.h : c.l;
      let done = false;
      if (d * (c.o - p.sl) <= 0) { close(p, c.o * (1 - d * C.SLIP), 'stop (boşluk)', T); done = true; }
      else if (d * (adverse - p.sl) <= 0) { close(p, p.sl * (1 - d * C.SLIP), 'stop', T); done = true; }
      else if (d * (favor - p.tp) >= 0) { close(p, p.tp, 'orta bant', T); done = true; }
      else if (T - p.t >= S.maxH * H) { close(p, c.c * (1 - d * C.SLIP), `${S.maxH} saat`, T); done = true; }
      if (done) { open.splice(j, 1); continue; }
      if (I.mid[i] != null) p.tp = I.mid[i];   // the target follows the middle band
    }
    // 2. new entries from the candle that closed at T, filled at the open of the next one
    if (S.btcEr != null) { const e = btcErH(T); if (e == null || e >= S.btcEr) continue; }
    const cands = [];
    for (const coin of COINS) {
      if (open.some(p => p.coin === coin) || lastExit[coin] === T) continue;
      const I = IND[coin], i = I.idx.get(T - H), k = k1h[coin];
      if (i == null || i + 1 >= k.length || I.mid[i] == null || I.atr[i] == null) continue;
      if (S.er != null && !(I.er48[i] != null && I.er48[i] < S.er)) continue;
      const cl = k[i].c, up = I.mid[i] + S.k * I.sd[i], dn = I.mid[i] - S.k * I.sd[i], r = I.rsi[i];
      const dir = cl < dn && r < S.lo ? 'LONG' : cl > up && r > S.hi ? 'SHORT' : null;
      if (dir) cands.push({ coin, dir, i, ext: Math.abs(r - 50) });
    }
    cands.sort((a, b) => b.ext - a.ext);
    for (const x of cands) {
      if (open.length >= S.maxOpen) break;
      const I = IND[x.coin], nxt = k1h[x.coin][x.i + 1], d = x.dir === 'LONG' ? 1 : -1;
      const entry = nxt.o * (1 + d * C.SLIP), stopDist = I.atr[x.i] * S.stopAtr, tp = I.mid[x.i];
      if (d * (tp - entry) <= 0) continue;           // already back at the middle band at the open
      let qty = bal * S.risk / stopDist;
      qty = Math.min(qty, bal * C.MAX_LEV / entry);
      open.push({ coin: x.coin, dir: x.dir, entry, qty, sl: entry - d * stopDist, tp, t: T, riskUsd: qty * stopDist,
        fee: qty * entry * C.FEE, btcEr: btcErH(T) });
    }
  }
  const n = list.length, w = list.filter(x => x.pnl > 0).length;
  const gp = list.filter(x => x.pnl > 0).reduce((a, x) => a + x.pnl, 0), gl = -list.filter(x => x.pnl < 0).reduce((a, x) => a + x.pnl, 0);
  const grp = f => { const g = list.filter(f); return { n: g.length, R: g.length ? +(g.reduce((a, x) => a + x.R, 0) / g.length).toFixed(2) : null }; };
  return {
    n, win: n ? +(w / n * 100).toFixed(0) : 0, pnl: +((bal / C.START - 1) * 100).toFixed(1), maxDD: +maxDD.toFixed(1),
    pf: gl ? +(gp / gl).toFixed(2) : null, avgR: n ? +(list.reduce((a, x) => a + x.R, 0) / n).toFixed(2) : null, fees: +fees.toFixed(1),
    chop: grp(x => x.btcEr != null && x.btcEr < 0.2), trend: grp(x => x.btcEr != null && x.btcEr >= 0.2),
    tgt: list.filter(x => x.why === 'orta bant').length, stop: list.filter(x => x.why.startsWith('stop')).length, list,
  };
}

const btc = k1h.BTC || k1h[COINS[0]];
const to = btc[btc.length - 1].t + H - (+(process.env.OFFSET || 0)) * 864e5;
const days = +(process.env.DAYS || 28), start = to - days * 864e5, half = (start + to) / 2;
const names = process.argv.slice(3).length ? process.argv.slice(3) : Object.keys(VARIANTS);
console.log(`test: ${new Date(start).toISOString().slice(0, 16)} → ${new Date(to).toISOString().slice(0, 16)} (${days} gün), ${COINS.length} coin`);
console.log('variant'.padEnd(8), 'işlem kazanç%  K/Z%  maxDD    PF  ortR komis hedef stop | BTC ER<0.2 n/ortR | ER≥0.2 n/ortR | 1.yarı 2.yarı');
for (const nm of names) {
  const S = VARIANTS[nm], r = run(S, start, to), a = run(S, start, half), b = run(S, half, to);
  console.log(nm.padEnd(8), String(r.n).padStart(5), String(r.win).padStart(6), String(r.pnl).padStart(6), String(r.maxDD).padStart(6),
    String(r.pf).padStart(5), String(r.avgR).padStart(5), String(r.fees).padStart(5), String(r.tgt).padStart(5), String(r.stop).padStart(4),
    '|', `${r.chop.n}/${r.chop.R}`.padStart(16), '|', `${r.trend.n}/${r.trend.R}`.padStart(13), '|', String(a.pnl).padStart(6), String(b.pnl).padStart(6));
  if (process.env.DUMP === nm) fs.writeFileSync(`${dir}/../mr_${dir.replace(/\/$/, '').split('/').pop()}_${nm}.json`, JSON.stringify(r.list, null, 1));
}
