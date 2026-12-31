// Backtest the chart rules on past candles (Binance spot klines saved as JSON by fetch script).
// Money flow and news are not available for the past, so both variants are tested on charts and exits only.
// Usage: node scripts/backtest.mjs <dataDir> [variant ... | --list]
import fs from 'fs';
import { CONFIG as C } from '../lib/config.js';
import { readChart, atr } from '../lib/indicators.js';
import { confluence, planTrade, newPosition, stepPosition } from '../lib/strategy.js';
import { tmPool, timeMachine } from '../lib/timemachine.js';
import { quality, freshLearn, learnFromClose, learnedGate } from '../lib/learn.js';
import { btcState, metaFeatures, volState, volFactor } from '../lib/meta.js';

if (process.env.SET) Object.assign(C, JSON.parse(process.env.SET));   // other values for some of the settings in lib/config.js
const dir = process.argv[2];
const TFMS = { '5m': 3e5, '15m': 9e5, '1H': 3.6e6, '4H': 1.44e7 };
const FILE = { '5m': '5m', '15m': '15m', '1H': '1h', '4H': '4h' };
// coins: COINS env (comma list), else every coin with a full set of files in the data folder
const COINS = process.env.COINS ? process.env.COINS.split(',')
  : [...new Set(fs.readdirSync(dir).filter(f => f.endsWith('_5m.json')).map(f => f.split('_')[0]))]
    .filter(c => Object.values(FILE).every(tf => fs.existsSync(`${dir}/${c}_${tf}.json`)));
const MAXO = +process.env.MAXOPEN || C.LAB_MAX_OPEN;   // 5, the lab's base (the live bot has its own MAX_OPEN)
const MAKER = 0.0002; // OKX regular maker fee
const data = {};
for (const coin of COINS) for (const tf of Object.keys(TFMS)) data[coin + tf] = JSON.parse(fs.readFileSync(`${dir}/${coin}_${FILE[tf]}.json`));
// SHIFT=<minutes> (Research 91): the 1H and 4H candles are built anew from the 5-minute ones and start that much later than usual (240: built anew, not moved).
// 5 or 10 (GRID): the 15-minute candles and the minutes of the checks move too (money flow stays as it is, so it is 5 or 10 minutes older then)
const GRID = ((+process.env.SHIFT || 0) % 15) * 6e4;
if (+process.env.SHIFT) for (const coin of COINS) for (const tf of GRID ? ['15m', '1H', '4H'] : ['1H', '4H']) {
  const len = TFMS[tf], off = (process.env.SHIFT * 6e4) % len, out = [], k5 = data[coin + '5m']; let b = null;
  for (const c of k5) {
    const t = Math.floor((c.t - off) / len) * len + off;
    if (b?.t !== t) out.push(b = { t, o: c.o, h: c.h, l: c.l, c: c.c, v: c.v });
    else { b.h = Math.max(b.h, c.h); b.l = Math.min(b.l, c.l); b.c = c.c; b.v += c.v; }
  }
  if (out[0]?.t < k5[0]?.t) out.shift();   // the first one is not whole
  while (out.length && out[out.length - 1].t + len > k5[k5.length - 1].t + 3e5) out.pop();
  data[coin + tf] = out;
}
// WALK=1m: exits on 1-minute candles (<COIN>_1m.json), as the live bot walks them, instead of 5-minute ones · BARS: candles read per chart (live: 149 closed ones)
const WALK = process.env.WALK === '1m' ? '1m' : '5m', WMS = WALK === '1m' ? 6e4 : 3e5, BARS = +process.env.BARS || 150;
if (WALK === '1m') for (const coin of COINS) data[coin + '1m'] = JSON.parse(fs.readFileSync(`${dir}/${coin}_1m.json`));
// Research 37: a coin whose candles end before the others' was delisted (LUNA in May 2022): no signals after its
// last candle, and an open position settles at its last close (else it would sit on a frozen price until the test end)
const LAST = Object.fromEntries(COINS.map(c => { const k = data[c + '5m']; return [c, k.length ? k[k.length - 1].t + 3e5 : 0]; }));
const fund = {}; // funding rate history (OKX), optional
for (const coin of COINS) { try { fund[coin] = JSON.parse(fs.readFileSync(`${dir}/${coin}_funding.json`)); } catch { fund[coin] = []; } }
// The rate that was charged last. how = 'shown' (Research 85): the one the exchange showed at that moment for the next charge, which the live bot read until 25 Dec 2026;
// sets with <COIN>_fre.json only (scripts/fetch-premium.py), else as usual
const shown = {}, fundAt = (coin, T, how) => {
  if (how === 'shown') {
    const e = shown[coin] ??= (() => { try { return JSON.parse(fs.readFileSync(`${dir}/${coin}_fre.json`)); } catch { return { t0: 0, step: 1, f: [] }; } })(), i = Math.floor((T - e.t0) / e.step);
    if (e.f[i] != null) return e.f[i] / 1e7;
  }
  let v = null; for (const x of fund[coin]) { if (x.t > T) break; v = x.f; } return v;
};
// Fear & Greed history (api.alternative.me, daily), optional: FNG env = path to [{t, v}]
// Trades from before the test's first moment (scripts/signals-live.mjs), in the order they closed: [{ coin, dir, R, t: when it closed }]. Their coin waits until then, their stops count
const BEFORE = process.env.BEFORE ? JSON.parse(fs.readFileSync(process.env.BEFORE)) : [];
const FNG = process.env.FNG ? JSON.parse(fs.readFileSync(process.env.FNG)) : [];
const fngAt = T => { let v = null; for (const x of FNG) { if (x.t > T) break; v = x.v; } return v; };
// Money flow history (scripts: fetchFlow): OKX 1H taker volume + open interest, Binance spot 15m taker-buy share.
// Same vote as the live flowScore (engine.js). Buyers/sellers: the last 30 minutes as in the live bot where the file has 15-minute rows (tk15, scripts/r79/akis.mjs),
// otherwise (the old OKX sets) or with S.flow.m = 60 the last closed hour. S.flow.skip leaves one part out (tk, bn, oi or fr); S.noFlow: the data is not looked at at all.
const flowData = {};
for (const coin of COINS) { try { flowData[coin] = JSON.parse(fs.readFileSync(`${dir}/${coin}_flow.json`)); } catch { flowData[coin] = null; } }
const lastBefore = (arr, T, span) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m].t + span <= T) lo = m + 1; else hi = m; } return lo - 1; };
let flowParts = null;   // Research 8b: the last flowAt() call's parts (taker, binance buy share, OI, funding), each -1..+1
function flowAt(coin, dir, T, o = {}) {
  const F = flowData[coin]; flowParts = null; if (!F) return null;
  const d = dir === 'LONG' ? 1 : -1; let s = 0, n = 0; const P = (flowParts = { tk: 0, bn: 0, oi: 0, fr: 0 });
  const five = o.m === 5 && F.tk5 && F.oi5, half = o.m !== 60 && F.tk15, i = half ? lastBefore(F.tk15, T, 9e5) : lastBefore(F.taker, T, 3.6e6);
  if (five) {   // S.flow.m = 5: the six newest rows of five minutes and the open interest an hour before the newest, exactly as the live bot reads them (scripts/signals-live.mjs)
    const e = lastBefore(F.tk5, T, 3e5), k = F.tk5.slice(Math.max(0, e - 5), e + 1).filter(x => T - x.t < 45 * 6e4), buy = k.reduce((a, x) => a + x.buy, 0), sell = k.reduce((a, x) => a + x.sell, 0), r = buy / (sell || 1);
    if (buy + sell > 0) { P.tk = d * (r > 1.08 ? 1 : r < 0.92 ? -1 : 0); s += P.tk; n++; }
  } else if (i >= (half ? 1 : 0) && T - (half ? F.tk15 : F.taker)[i].t < (half ? 45 : 180) * 6e4) {   // rows that stopped are unknown, here and below, as in the live bot
    const x = half ? { buy: F.tk15[i].buy + F.tk15[i - 1].buy, sell: F.tk15[i].sell + F.tk15[i - 1].sell } : F.taker[i], r = x.buy / (x.sell || 1);
    if (o.skip !== 'tk') P.tk = d * (r > 1.08 ? 1 : r < 0.92 ? -1 : 0); s += P.tk; n++;
  }
  const j = lastBefore(F.bin, T, 9e5);
  let binChg = null;
  if (j >= 3 && T - F.bin[j - 3].t < 75 * 6e4) {   // a pair that stopped trading (DEGO, FTM, MATIC …) no longer says anything
    const k = F.bin.slice(j - 3, j + 1), vol = k.reduce((a, x) => a + x.v, 0), buy = k.reduce((a, x) => a + x.b, 0), bb = buy / (vol || 1);
    if (o.skip !== 'bn') P.bn = (o.inv === 'bn' ? -d : d) * (bb > 0.55 ? 1 : bb < 0.45 ? -1 : 0); s += P.bn; n++;
    binChg = (k[3].c - k[0].o) / k[0].o * 100;
  }
  const q = five ? lastBefore(F.oi5, T, 3e5) : lastBefore(F.oi, T, 0);
  if (five) {
    let k = q; while (k >= 0 && F.oi5[q].t - F.oi5[k].t < 36e5) k--;
    if (k >= 0 && T - F.oi5[q].t < 45 * 6e4 && binChg != null && (F.oi5[q].oi - F.oi5[k].oi) / F.oi5[k].oi * 100 > 0.3) { P.oi = d * Math.sign(binChg); s += P.oi; }
  } else if (q >= 1 && T - F.oi[q].t < 2 * 36e5 && binChg != null && o.skip !== 'oi') { const chg = (F.oi[q].oi - F.oi[q - 1].oi) / F.oi[q - 1].oi * 100; if (Math.abs(chg) > 0.3 && chg > 0) { P.oi = d * Math.sign(binChg); s += P.oi; } }
  const fr = fundAt(coin, T, o.fr);
  if (fr != null && o.skip !== 'fr') { P.fr = d * (fr > 0.0005 ? -1 : fr < -0.0005 ? 1 : 0); s += P.fr; }
  return n ? s : null;
}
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
// Research 2 (13 Dec 2026). Backtest-only knobs: swap (replace a faded position), riskHalf (half risk after 2 full stops),
// maxSizePct (notional cap), btcTf (no trade against BTC's chart), dayLoss (stop entries after this daily loss),
// tm (Time Machine: bootstrap the coin's own recent 5m bars and require P(+1R before -1R) >= tm.minP).
const LIVE = { ...N, swap: 4, riskHalf: true };
Object.assign(VARIANTS, {
  live: LIVE,
  noSwap: { ...LIVE, swap: 0 },
  cap50: { ...LIVE, maxSizePct: 50 },
  cap100: { ...LIVE, maxSizePct: 100 },
  btc4h: { ...LIVE, btcTf: '4H' },
  btc1h: { ...LIVE, btcTf: '1H' },
  dll2: { ...LIVE, dayLoss: 0.02 },
  dll3: { ...LIVE, dayLoss: 0.03 },
  tm50: { ...LIVE, tm: { minP: 0.5 } },
  tm55: { ...LIVE, tm: { minP: 0.55 } },
  tm60: { ...LIVE, tm: { minP: 0.6 } },
  tm55d3: { ...LIVE, tm: { minP: 0.55, days: 3 } },
  tm55d5: { ...LIVE, tm: { minP: 0.55, days: 5 } },
  tm55btc: { ...LIVE, tm: { minP: 0.55 }, btcTf: '4H' },
  tm55dll: { ...LIVE, tm: { minP: 0.55 }, dayLoss: 0.03 },
  tm55new: { ...N, tm: { minP: 0.55 } },
});
// Round 2: no swap (it lost 31.7R on 60 coins) + the survivors. mom = 10-day momentum (last 60 4H closes) in the trade's direction.
const NS = { ...N, riskHalf: true, swap: 0 };
Object.assign(VARIANTS, {
  ns: NS,
  nsDll2: { ...NS, dayLoss: 0.02 },
  nsTm55: { ...NS, tm: { minP: 0.55 } },
  nsTm60: { ...NS, tm: { minP: 0.6 } },
  nsMom10: { ...NS, mom: { bars: 60, min: 0 } },
  nsMom5: { ...NS, mom: { bars: 30, min: 0 } },
  nsMom10x: { ...NS, mom: { bars: 60, min: 0.03 } },
  nsMom10Dll2: { ...NS, mom: { bars: 60, min: 0 }, dayLoss: 0.02 },
  nsTm55Dll2: { ...NS, tm: { minP: 0.55 }, dayLoss: 0.02 },
});
// Research 3 (14 Dec 2026): exits and the live learned rules. B = the live rules after Research 2.
const B = { ...NS, mom: { bars: 60, min: 0 }, dayLoss: 0.02 };
Object.assign(VARIANTS, {
  base: B,
  lock0: { ...B, lockR: 0 }, lock05: { ...B, lockR: 0.5 },
  p15: { ...B, partialR: 1.5 }, p33: { ...B, partialFrac: 0.33 }, p70: { ...B, partialFrac: 0.7 },
  trail15: { ...B, trailAtr: 1.5 }, trail3: { ...B, trailAtr: 3 }, trail4: { ...B, trailAtr: 4 },
  tp25: { ...B, tpR: 2.5 }, tp4: { ...B, tpR: 4 }, tp5: { ...B, tpR: 5 },
  fear4: { ...B, fear4: 15 }, stop6: { ...B, stopRuleH: 6 }, learned: { ...B, fear4: 15, stopRuleH: 6 },
  all4: { ...B, minAgree: 4 }, room15: { ...B, roomR: 1.5 }, room25: { ...B, roomR: 2.5 },
  cool120: { ...B, coolMin: 120 }, cool240: { ...B, coolMin: 240 },
  noRiskHalf: { ...B, riskHalf: false },
});
// Research 3b: money flow (live rule: skip when flow < 0, learned rules need 4/4 + flow >= 1)
Object.assign(VARIANTS, {
  fl0: { ...B, flow: { min: 0 } },
  fl1: { ...B, flow: { min: 1 } },
  flm1: { ...B, flow: { min: -1 } },
  flLive: { ...B, flow: { min: 0, fear: 15, stopH: 6 } },
  flStop: { ...B, flow: { min: 0, stopH: 6 } },
  flStopM1: { ...B, flow: { min: -1, stopH: 6 } }, flStopM1T15: { ...B, flow: { min: -1, stopH: 6 }, trailAtr: 1.5 },
  flFear: { ...B, flow: { min: 0, fear: 15 } },
  fl0t15: { ...B, flow: { min: 0 }, trailAtr: 1.5 },
  flStopT15: { ...B, flow: { min: 0, stopH: 6 }, trailAtr: 1.5 },
  flLiveT15: { ...B, flow: { min: 0, fear: 15, stopH: 6 }, trailAtr: 1.5 },
  t15: { ...B, trailAtr: 1.5 }, t125: { ...B, trailAtr: 1.25 }, t1: { ...B, trailAtr: 1 }, t175: { ...B, trailAtr: 1.75 },
  t15stop: { ...B, trailAtr: 1.5, stopRuleH: 6 }, t175stop: { ...B, trailAtr: 1.75, stopRuleH: 6 }, t125stop: { ...B, trailAtr: 1.25, stopRuleH: 6 }, t2stop: { ...B, stopRuleH: 6 }, t15all4: { ...B, trailAtr: 1.5, minAgree: 4 },
});
// Research 4 (16 Dec 2026): sticky daily loss limit and the first hours after 00:00 UTC (live losses right after the limit lifted)
const L3 = { ...B, flow: { min: 0, stopH: 6 } };   // the live rules after Research 3 (needs *_flow.json)
const L3nf = { ...B, stopRuleH: 6 };               // the same without past money flow
Object.assign(VARIANTS, {
  r4: L3, r4sticky: { ...L3, daySticky: true }, r4h01: { ...L3, blockHours: [0, 1] }, r4h0: { ...L3, blockHours: [0] },
  r4dl3: { ...L3, dayLoss: 0.03 }, r4dl3s: { ...L3, dayLoss: 0.03, daySticky: true }, r4nodl: { ...L3, dayLoss: 0 },
  n4: L3nf, n4sticky: { ...L3nf, daySticky: true }, n4h01: { ...L3nf, blockHours: [0, 1] }, n4h0: { ...L3nf, blockHours: [0] },
  r4x2: { ...L3, risk: 0.02, dayLoss: 0.04 }, r4x3: { ...L3, risk: 0.03, dayLoss: 0.06 },
  n4x2: { ...L3nf, risk: 0.02, dayLoss: 0.04 }, n4x3: { ...L3nf, risk: 0.03, dayLoss: 0.06 },
  n4dl3: { ...L3nf, dayLoss: 0.03 }, n4dl3s: { ...L3nf, dayLoss: 0.03, daySticky: true }, n4nodl: { ...L3nf, dayLoss: 0 },
});

// Research 6 (20 Dec 2026): add to winners (pyramid), signal-flip exits, conviction tiers, maker fees on take-profits.
// R6 = the live rules today (L3 + 5 positions via MAXOPEN env); R6nf = the same without past money flow.
const R6 = L3, R6nf = L3nf;
const LEVX = { tpR: 2, lockR: 0.5, trailAtr: 1.5 };
Object.assign(VARIANTS, {
  r6: R6, n6: R6nf,
  r6pyr50: { ...R6, pyr: 0.5, lockR: 0.5 }, r6pyr100: { ...R6, pyr: 1, lockR: 0.5 }, r6pyr50l2: { ...R6, pyr: 0.5 },
  n6pyr50: { ...R6nf, pyr: 0.5, lockR: 0.5 }, n6pyr100: { ...R6nf, pyr: 1, lockR: 0.5 }, n6pyr50l2: { ...R6nf, pyr: 0.5 },
  r6flip4: { ...R6, flipMin: 4 }, r6noflip: { ...R6, noFlip: true }, r6flipBe: { ...R6, flipKeepBe: true },
  n6flip4: { ...R6nf, flipMin: 4 }, n6noflip: { ...R6nf, noFlip: true }, n6flipBe: { ...R6nf, flipKeepBe: true },
  r6maker: { ...R6, makerExit: true }, n6maker: { ...R6nf, makerExit: true },
  r6tier: { ...R6, tier: { top: [3, 5], mid: [2, 4] } }, r6tierLev: { ...R6, ...LEVX, tier: { top: [3, 5], mid: [2, 4] } },
  r6levx: { ...R6, ...LEVX }, r6x3: { ...R6, risk: 0.03, dayLoss: 0.06 },
  r6tierTop: { ...R6, tier: { top: [3, 5], mid: [1, 3] } },
  r6m3: { ...R6, maxOpen: 3 }, r6m4: { ...R6, maxOpen: 4 }, r6eq10: { ...R6, eqFilter: { n: 10, open: 3 } }, r6eq20: { ...R6, eqFilter: { n: 20, open: 3 } },
  r6dir3: { ...R6, maxDir: 3 }, r6eq10m: { ...R6, eqFilter: { n: 10, open: 3 }, makerExit: true },
  n6m3: { ...R6nf, maxOpen: 3 }, n6m4: { ...R6nf, maxOpen: 4 }, n6eq10: { ...R6nf, eqFilter: { n: 10, open: 3 } }, n6eq20: { ...R6nf, eqFilter: { n: 20, open: 3 } },
  n6dir3: { ...R6nf, maxDir: 3 }, n6eq10m: { ...R6nf, eqFilter: { n: 10, open: 3 }, makerExit: true },
  // pyramid details: no partial at all (keep 100%), add 30%, add 50% with the stop at the combined break-even (+1/3R)
  r6nopart: { ...R6, partialFrac: 0 }, r6pyr30l2: { ...R6, pyr: 0.3 }, r6pyr50be: { ...R6, pyr: 0.5, lockR: 1 / 3 },
  n6nopart: { ...R6nf, partialFrac: 0 }, n6pyr30l2: { ...R6nf, pyr: 0.3 }, n6pyr50be: { ...R6nf, pyr: 0.5, lockR: 1 / 3 },
  // combinations: equity-curve filter (5 → 3 positions while the last 10 trades are below 0R) + add to winners
  r6c1: { ...R6, eqFilter: { n: 10, open: 3 }, pyr: 0.5 }, r6c2: { ...R6, eqFilter: { n: 10, open: 3 }, partialFrac: 0 },
  r6c3: { ...R6, eqFilter: { n: 10, open: 3 }, pyr: 0.5, lockR: 1 / 3 }, r6c1m: { ...R6, eqFilter: { n: 10, open: 3 }, pyr: 0.5, makerExit: true },
  n6c1: { ...R6nf, eqFilter: { n: 10, open: 3 }, pyr: 0.5 }, n6c2: { ...R6nf, eqFilter: { n: 10, open: 3 }, partialFrac: 0 },
  n6c3: { ...R6nf, eqFilter: { n: 10, open: 3 }, pyr: 0.5, lockR: 1 / 3 }, n6c1m: { ...R6nf, eqFilter: { n: 10, open: 3 }, pyr: 0.5, makerExit: true },
  r6c1h: { ...R6, eqFilter: { n: 10, open: 3 }, pyr: 0.5, pyrHot: true }, n6c1h: { ...R6nf, eqFilter: { n: 10, open: 3 }, pyr: 0.5, pyrHot: true },
  r6c1hm: { ...R6, eqFilter: { n: 10, open: 3 }, pyr: 0.5, pyrHot: true, makerExit: true }, n6c1hm: { ...R6nf, eqFilter: { n: 10, open: 3 }, pyr: 0.5, pyrHot: true, makerExit: true },
  r6eq10m2: { ...R6, eqFilter: { n: 10, open: 3 }, makerExit: true },
});
// Clean exit test: no position cap, no daily limit, no half risk, so every variant takes the same trades and only the exit
// differs (no path noise). Compare avgR. x = without money flow, y = with past money flow. Names: xb (live exits),
// xnp (no partial), x{add}_{lock} e.g. x50_20 = add 50% at +1R, stop to +0.20R.
for (const [pre, base] of [['x', R6nf], ['y', R6]]) {
  const B0 = { ...base, maxOpen: 99, dayLoss: 0, riskHalf: false };
  VARIANTS[pre + 'b'] = B0; VARIANTS[pre + 'np'] = { ...B0, partialFrac: 0 };
  for (const a of [30, 50, 70, 100]) for (const l of [0, 10, 20, 33, 50]) VARIANTS[`${pre}${a}_${l}`] = { ...B0, pyr: a / 100, lockR: l / 100 };
  for (const l of [0, 10, 33, 50]) VARIANTS[`${pre}np_${l}`] = { ...B0, partialFrac: 0, lockR: l / 100 };
}

// Time Machine (lib/timemachine.js): pool of the coin's last `days` of 5m bars, rebuilt once a day.
const tmCache = {};
function tmCheck(coin, dir, T, stopPct, { days = 10, ...o } = {}) {
  // pool = closed 5m bars before 00:00 UTC of T's day: the same for every caller, no look-ahead
  const day0 = Math.floor(T / 864e5) * 864e5, key = `${coin}|${days}|${day0}`;
  const pool = tmCache[key] || (tmCache[key] = tmPool(slice(coin, '5m', day0, days * 288)));
  return timeMachine(pool, dir, T, stopPct, o);
}

// Research 17: dollar volume. Binance spot candles have base volume (c×v); OKX fallback candles already hold quote (USDT) volume.
// okxcoins.json (next to the data folders) lists the coins fetched from OKX.
const OKXC = (() => { try { return new Set(JSON.parse(fs.readFileSync(`${dir}/../okxcoins.json`, 'utf8'))); } catch { return new Set(); } })();
// Research 21: <coin>_ovol.json (OKX perpetual 1H quote volume, scratchpad bt/fetchOvol.mjs) is what the live bot ranks by; use it when present.
const OVOL = Object.fromEntries(COINS.map(c => { try { return [c, JSON.parse(fs.readFileSync(`${dir}/${c}_ovol.json`))]; } catch { return [c, null]; } }));
const usdVol = (coin, T, n) => {
  const k = OVOL[coin];
  if (k) { let lo = 0, hi = k.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (k[mid].t + 3.6e6 <= T) lo = mid + 1; else hi = mid; }
    return k.slice(Math.max(0, lo - n), lo).reduce((a, x) => a + x.v, 0); }
  return slice(coin, '1H', T, n).reduce((a, x) => a + (OKXC.has(coin) ? x.v : x.c * x.v), 0);
};
// Research 31: SEED=<n> shuffles the order of equally ranked signals (repeatable, FNV-1a hash of seed, coin and bar time),
// to measure how much a result depends on which of several equal signals got the free position slot. No SEED: unchanged.
const SEED = process.env.SEED || '';
function tieKey(coin, T) { let h = 2166136261; for (const ch of `${SEED}:${coin}:${T}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const rankCache = new Map();
function volRank(T) {
  let m = rankCache.get(T);
  if (!m) {
    const v = COINS.map(c => [c, usdVol(c, T, 24)]).sort((a, b) => b[1] - a[1]);
    m = new Map(v.map(([c], i) => [c, i]));
    if (rankCache.size > 2000) rankCache.clear();
    rankCache.set(T, m);
  }
  return m;
}
// Research 49: a steadier list: rank by the $ volume of the last d days, renewed once a day at 00:00 UTC
function volRankD(T, d) {
  const t = Math.floor(T / 864e5) * 864e5, key = `${t}|${d}`;
  if (!rankCache.has(key)) rankCache.set(key, new Map(COINS.map(c => [c, usdVol(c, t, 24 * d)]).sort((a, b) => b[1] - a[1]).map(([c], i) => [c, i])));
  return rankCache.get(key);
}
// o.top: keep only the top fraction by 24h $ volume · o.half 'hi'/'lo': upper / lower half · o.rv: 24h volume vs its own 20-day daily average (>0: at least, <0: below)
function volOk(coin, T, o) {
  if (o.min && usdVol(coin, T, 24) < o.min) return false;   // Research 21: absolute 24h $ volume floor
  if (o.d) return volRankD(T, o.d).get(coin) < o.n;         // Research 49
  if (o.top != null || o.half || o.n) {
    const i = volRank(T).get(coin), n = COINS.length;
    if (o.n && i >= o.n) return false;                        // Research 21: only the o.n most traded coins
    if (o.top != null && i >= Math.ceil(o.top * n)) return false;
    if (o.half === 'hi' && i >= n / 2) return false;
    if (o.half === 'lo' && i < n / 2) return false;
  }
  if (o.rv) {
    const d20 = usdVol(coin, T, 480) / 20, rv = d20 ? usdVol(coin, T, 24) / d20 : 1;
    if (o.rv > 0 ? rv < o.rv : rv >= -o.rv) return false;
  }
  return true;
}

function slice(coin, tf, T, n = 150) {
  const k = data[coin + tf], m = TFMS[tf];
  let hi = k.length; // binary search: last candle with t + m <= T
  let lo = 0; while (lo < hi) { const mid = (lo + hi) >> 1; if (k[mid].t + m <= T) lo = mid + 1; else hi = mid; }
  return k.slice(Math.max(0, lo - n), lo);
}

// Research 39 (speed): the chart vote only changes when a candle of that timeframe closes, so it is read once per closed candle and
// shared by every variant of the run (same numbers as calling readChart every time; everything here only uses .vote)
const voteTab = {}, VOTE = [{ vote: 'NEUTRAL' }, { vote: 'LONG' }, { vote: 'SHORT' }];
const firstAfter = (k, t) => { let lo = 0, hi = k.length; while (lo < hi) { const m = (lo + hi) >> 1; if (k[m].t < t) lo = m + 1; else hi = m; } return lo; };   // first candle with c.t >= t
function voteAt(coin, tf, T) {
  const key = coin + tf, k = data[key], n = firstAfter(k, T - TFMS[tf] + 1), a = (voteTab[key] ||= new Int8Array(k.length + 1).fill(-1));
  if (a[n] < 0) { const v = readChart(k.slice(Math.max(0, n - BARS), n)).vote; a[n] = v === 'LONG' ? 1 : v === 'SHORT' ? 2 : 0; }
  return VOTE[a[n]];
}

// Research 47: the long/short ratio of all accounts, hourly: <COIN>_met.json [[t = usable from, ratio, open interest, top traders' ratio, taker]] (Binance's
// metrics archive; OKX's own ratio for w1). lsRank(T): coin → { v: ratio, p: place among the coins, 0 = fewest longs … 1 = most longs }
const metData = {}, metCache = new Map();
function lsRank(T, lagH = 0) {
  const t = Math.floor(T / 3.6e6 - lagH) * 3.6e6;
  if (!metCache.has(t)) {
    const a = [];
    for (const c of COINS) {
      const m = metData[c] ??= fs.existsSync(`${dir}/${c}_met.json`) ? JSON.parse(fs.readFileSync(`${dir}/${c}_met.json`)) : [];
      let lo = 0, hi = m.length; while (lo < hi) { const k = (lo + hi) >> 1; if (m[k][0] <= t) lo = k + 1; else hi = k; }
      if (lo && t - m[lo - 1][0] <= 6 * 3.6e6 && m[lo - 1][1] > 0) a.push([c, m[lo - 1][1]]);
    }
    a.sort((x, y) => x[1] - y[1]);
    metCache.set(t, new Map(a.length < 10 ? [] : a.map(([c, v], i) => [c, { v, p: i / (a.length - 1) }])));
  }
  return metCache.get(t);
}
// Research 48: futures taker buyers / sellers of a coin over the last h hours (mean of the hourly log ratios in <COIN>_met.json); null when unknown
function takerRatio(coin, T, h) {
  const m = metData[coin] ??= fs.existsSync(`${dir}/${coin}_met.json`) ? JSON.parse(fs.readFileSync(`${dir}/${coin}_met.json`)) : [];
  let lo = 0, hi = m.length; while (lo < hi) { const k = (lo + hi) >> 1; if (m[k][0] <= T) lo = k + 1; else hi = k; }
  let s = 0, n = 0; for (let i = lo - 1; i >= 0 && m[i][0] > T - h * 3.6e6; i--) if (m[i][4] != null) { s += m[i][4]; n++; }
  return n >= Math.max(1, h * 0.7) ? Math.exp(s / n) : null;
}
// Research 41: how much the market has moved over the last n closed 4H candles: BTC, or with med the median of all coins (cached per 4H candle)
const mktCache = new Map();
function mktRet(T, { n = 120, med }) {
  const t = Math.floor(T / 1.44e7) * 1.44e7, key = `${t}|${n}|${med ? 1 : 0}`;
  if (!mktCache.has(key)) {
    const r = c => { const k = slice(c, '4H', t, n + 1); return k.length > n ? k[k.length - 1].c / k[0].c - 1 : null; };
    const v = med ? COINS.map(r).filter(x => x != null).sort((a, b) => a - b) : [r(COINS.includes('BTC') ? 'BTC' : COINS[0])];
    mktCache.set(key, v.length ? v[v.length >> 1] : null);
  }
  return mktCache.get(key);
}
// Research 39: BTC volatility state, cached per hour
const volCache = new Map();
function volAt(T, { h = 24, n = 20 }) {
  const t = Math.floor(T / 3.6e6) * 3.6e6, key = `${t}|${h}|${n}`;
  if (!volCache.has(key)) volCache.set(key, volState(slice(COINS.includes('BTC') ? 'BTC' : COINS[0], '1H', t, n * 24 + h + 1), { h, n }));
  return volCache.get(key);
}

// Research 68: are the entries better than luck? S.rnd { mode, seed }: the same engine with the entry times of the real run (S without rnd), but
// C = a random coin at the same moment · Z = the same coins at times shifted together by a random amount · B = both. Same stop formula, exits, risk and guard.
const rndBase = {}, mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
function rndEntries(S, from, to) {
  const { rnd, ...base } = S, key = `${from}|${to}|${rnd.key}`, list = rndBase[key] ??= run(base, { from, to }).list.map(t => [t.openedAt, t.coin]).sort((x, y) => x[0] - y[0]);
  let h = 2166136261; for (const ch of `${rnd.seed}:${rnd.mode}:${from}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  const rng = mulberry(h >>> 0), span = to - from, sh = rnd.mode === 'C' ? 0 : Math.round((1728e5 + rng() * (span - 3456e5)) / 9e5) * 9e5, at = new Map();   // shift: at least 2 days either way
  for (const [t, c] of list) { const x = from + (t - from + sh) % span; if (!at.has(x)) at.set(x, []); at.get(x).push(c); }
  return { at, rng, n: list.length };
}

function run(S, { from, to }) {
  const X = S.rnd ? rndEntries(S, from, to) : null; let xSkip = 0;
  let balance = C.START, peak = C.START, maxDD = 0, feeSum = 0, swaps = 0, dayKey = -1, dayStart = C.START, blocked = 0, dayHit = false, regimeBars = 0;
  const open = [], trades = [], cooldown = {}, stopRule = {}, brHist = new Map();
  let worstDay = 0, pauseUntil = 0; const rollEq = [], btcBlock = { LONG: 0, SHORT: 0 };   // Research 32
  const eqs = [];   // Research 35: hourly [time, equity] for EQOUT
  const L = S.learn ? freshLearn(S.learn === true ? null : S.learn) : null;   // Research 39: S.learn = the live bot's own learning memory (lib/learn.js), weak setups included
  // Research 53: a second side in the same account. S.dc { n, a, top, mo, risk, maxStop, mkt, keep, full }: breakouts of the last n closed 4H closes among the `top` most
  // traded coins, LONG only while the market (S.dc.mkt, see mktRet) is up and SHORT only while it is not; stop a x ATR(4H), trailed on 4H closes, out on the opposite
  // breakout. One position per coin over both sides. keep: the guard leaves these positions to their own stops · full: they are not halved after the guard fired.
  const D = S.dc, dcOpen = [], dcTr = [], H4 = TFMS['4H'], sigEq = []; let dcPnl = 0;   // dcPnl: booked result of this side (S.gb.own: the guard looks at the signal side alone)
  const dcFill = (p, px, why, t) => {
    const d = p.dir === 'LONG' ? 1 : -1, f = px * (1 - d * C.SLIP), fee = p.qty * f * C.FEE, pnl = d * (f - p.entry) * p.qty - fee; balance += pnl; dcPnl += pnl; feeSum += fee;
    dcTr.push({ coin: p.coin, dir: p.dir, pnl: pnl - p.feeIn - p.fund, R: d * (f - p.entry) / p.r, nR: (pnl - p.feeIn - p.fund) / (p.r * p.qty), why, t, openedAt: p.openedAt, dc: true }); dcOpen.splice(dcOpen.indexOf(p), 1);
  };
  const dcSig = (coin, T) => {
    const k = slice(coin, '4H', T, D.n + 16); if (k.length < D.n + 15 || k[k.length - 1].t + H4 !== T) return null;
    const i = k.length - 1; let hi = -Infinity, lo = Infinity, tr = 0; for (let j = i - D.n; j < i; j++) { hi = Math.max(hi, k[j].c); lo = Math.min(lo, k[j].c); }
    for (let j = i - 13; j <= i; j++) tr += Math.max(k[j].h - k[j].l, Math.abs(k[j].h - k[j - 1].c), Math.abs(k[j].l - k[j - 1].c));
    return { c: k[i].c, s: k[i].c > hi ? 1 : k[i].c < lo ? -1 : 0, st: Math.abs((k[i].c - (hi + lo) / 2) / ((hi - lo) || 1)), a: tr / 14 };
  };
  // maker = a resting limit order (take-profit, partial): maker fee, no slippage. Entry fee is p.feeIn (taker unless a limit entry).
  const fill = (p, price, qty, maker = false) => {
    const d = p.dir === 'LONG' ? 1 : -1, f = maker ? price : price * (1 - d * C.SLIP);
    const fees = qty * p.entry * ((p.feeIn ?? C.FEE) + (S.xc || 0)) + qty * f * ((maker ? MAKER : C.FEE) + (S.xc || 0)), pnl = d * (f - p.entry) * qty - fees;   // S.xc: extra cost per traded dollar, each way (Research 80)
    p.realized += pnl; p.rSum += d * (f - p.entry) * qty / (p.qty0 * p.r); p.qty -= qty; balance += pnl; feeSum += fees;
  };
  const close = (p, price, why, t, maker = false) => {
    fill(p, price, p.qty, maker);
    trades.push({ coin: p.coin, dir: p.dir, pnl: p.realized, R: p.rSum, why, t, openedAt: p.openedAt, entry: p.entry, qty: p.qty0, r: p.r, atrS: p.atrS, sizePct: p.sizePct, agree: p.agree, flow: p.flow, riskX: p.riskX, added: !!p.added, choppy: !!p.choppy, ext15: p.ext15, ext1h: p.ext1h, parts: p.parts, pull: p.pull, brS: p.brS, brO: p.brO, brD: p.brD, ...(p.conf == null ? {} : { conf: p.conf }), ...(p.feat ? { nR: p.realized / (p.qty0 * p.r), feat: p.feat } : {}) });
    if (L && p.ctx) learnFromClose(L, { coin: p.coin, dir: p.dir, R: p.rSum, pnl: p.realized, why, closedAt: t, ctx: p.ctx });
    open.splice(open.indexOf(p), 1); closed(p.coin, p.dir, p.rSum, t);
  };
  const closed = (coin, dir, R, t) => {
    cooldown[coin] = t + (S.coolMin ?? C.COOLDOWN_MIN) * 6e4;
    const sh = S.stopRuleH || S.flow?.stopH; if (sh && R <= -0.8) stopRule[coin + dir] = t + sh * 3.6e6;
  };
  const past = BEFORE.filter(x => x.t <= from); trades.push(...past); for (const x of BEFORE) closed(x.coin, x.dir, x.R, x.t);
  const riskNow = () => {
    const R0 = S.risk ?? C.LAB_RISK ?? C.RISK;  // 1x base = the lab's 1% (the live bot runs 2% since 20 Dec: variants with risk 0.02)
    if (!S.riskHalf) return R0;
    if (S.riskHalf !== true) { const [n, k] = S.riskHalf, l = trades.slice(-n); return l.length === n && l.filter(t => t.R <= -0.8).length >= k ? R0 / 2 : R0; }   // Research 64: k full stops among the last n
    const last = trades.slice(-2);
    return last.length === 2 && last.every(t => t.R <= -0.8) ? R0 / 2 : R0;
  };
  const late = (S.late || 0) * 6e4;   // Research 78: the same decisions so many minutes after the candles closed, at the prices of that moment (live: about 1, until 25 Dec 2026 10)
  const step = (S.step || 15) * 6e4;  // Research 87: minutes between two checks
  for (let T0 = Math.ceil((from - GRID) / step) * step + GRID; T0 + late <= to; T0 += step) {
    const T = T0 + late; globalThis.NOW = T;   // the simulated clock: scripts/test/saat.mjs checks that nothing is read before it could be known
    // 1. walk the 5m (WALK) candles since the last check
    for (const p of [...open]) {
      const k5 = data[p.coin + WALK];
      for (let i5 = firstAfter(k5, p.lastCheck); i5 < k5.length; i5++) {
        let c = k5[i5];
        if (c.t < p.lastCheck) continue;
        if (c.t + WMS > T) break;
        if (S.thr) c = p.dir === 'LONG' ? { ...c, h: c.h * (1 - S.thr) } : { ...c, l: c.l * (1 + S.thr) };   // S.thr: how far through a limit order the price must go (Research 80); only once the candle is over
        let done = false;
        for (const a of stepPosition(p, c, p.atrS, S)) {
          if (a.type === 'partial') fill(p, a.price, p.qty0 * a.frac, !!S.makerExit);
          if (a.type === 'add') {
            // pyramid: buy more at +1R (market order), entry becomes the average price
            const d = p.dir === 'LONG' ? 1 : -1, px = a.price * (1 + d * C.SLIP), q = p.qty0 * a.frac;
            // averaged entry: entry * qty stays the total bought, so fill() charges the entry-side fee of both parts on close
            p.entry = (p.entry * p.qty + px * q) / (p.qty + q); p.qty += q; p.added = true;
          }
          if (a.type === 'close') { const tp = a.why.startsWith('kâr al'); close(p, a.price, a.why, c.t + WMS, tp && !!S.makerExit); done = true; }
        }
        if (done) break;
        p.lastCheck = c.t + WMS;
      }
    }
    for (const p of [...open]) if (LAST[p.coin] < T - 36e5) close(p, data[p.coin + '5m'].at(-1).c, 'listeden çıktı', LAST[p.coin]);
    if (D) for (const p of [...dcOpen]) {
      const k5 = data[p.coin + '5m'], up = p.dir === 'LONG'; let out = false;
      for (let i = firstAfter(k5, p.lastCheck); i < k5.length && k5[i].t + 3e5 <= T; i++) {
        const c = k5[i]; p.lastCheck = c.t + 3e5;
        if (up ? c.l <= p.sl : c.h >= p.sl) { dcFill(p, up ? Math.min(p.sl, c.o) : Math.max(p.sl, c.o), 'iz süren stop', c.t + 3e5); out = true; break; }
      }
      if (out) continue;
      if (LAST[p.coin] < T - 36e5) { dcFill(p, k5.at(-1).c, 'listeden çıktı', LAST[p.coin]); continue; }
      if (T0 % (8 * 3.6e6) === 0) { const f = fundAt(p.coin, T), px = slice(p.coin, '5m', T, 1)[0]?.c; if (f != null && px) { const pay = (up ? 1 : -1) * f * p.qty * px; balance -= pay; dcPnl -= pay; p.fund += pay; } }
      if (T0 % H4 === 0) {
        const x = dcSig(p.coin, T); if (!x) continue;
        p.sl = up ? Math.max(p.sl, x.c - D.a * x.a) : Math.min(p.sl, x.c + D.a * x.a);
        if (x.s === (up ? -1 : 1)) dcFill(p, x.c, 'ters yönde kırılım', T);
      }
    }
    // 2. read the charts, close on signal flip, open new positions
    const rows = COINS.filter(coin => LAST[coin] >= T - 36e5).map(coin => {
      const charts = {}; for (const tf of C.TFS) charts[tf] = voteAt(coin, tf, T);
      const price = slice(coin, '5m', T, 1)[0]?.c;
      return { coin, charts, price, ...confluence(charts, S) };
    }).filter(r => r.price != null);
    for (const p of [...open]) {
      const r = rows.find(x => x.coin === p.coin);
      if (!r) continue;
      if (!S.noFlip && (p.dir === 'LONG' ? r.shorts : r.longs) >= (S.flipMin || C.MIN_AGREE) && !(S.flipKeepBe && p.be)) close(p, r.price, 'sinyal döndü', T);
    }
    const equity = balance + [...open, ...dcOpen].reduce((a, p) => { const r = rows.find(x => x.coin === p.coin); if (!r) return a; return a + (p.dir === 'LONG' ? 1 : -1) * (r.price - p.entry) * p.qty; }, 0);
    peak = Math.max(peak, equity); maxDD = Math.max(maxDD, (peak - equity) / peak * 100);
    if ((T0 - GRID) % 3.6e6 === 0) eqs.push([T0, +equity.toFixed(2)]);
    // daily loss limit (UTC day): no new entries once the day's loss reaches S.dayLoss of the day's starting equity
    const dk = Math.floor(T / 864e5);
    if (dk !== dayKey) { dayKey = dk; dayStart = equity; dayHit = false; }
    let dayStop = S.dayLoss && equity - dayStart <= -S.dayLoss * dayStart;
    if (dayStop) dayHit = true;
    if (S.daySticky && dayHit) dayStop = true;  // once hit, no new entries until the next UTC day
    worstDay = Math.min(worstDay, (equity - dayStart) / dayStart);   // the worst point of any UTC day vs that day's start
    // Research 32 (22 Dec 2026, after the evening BTC squeeze took all five SHORTs at once): drawdown protections.
    // S.dayClose: the day limit also closes the open positions · S.gb { pct, h }: equity pct below its 24h high → close all, no entries for h hours
    // S.btcExit { h, pct, block }: BTC moved pct within h hours → close the positions on the losing side, no entries that way for `block` hours
    // S.btcShock { h, pct }: no new entries against a BTC move of pct within h hours · S.heat: total open risk cap (share of equity)
    const pxOf = coin => rows.find(x => x.coin === coin)?.price;
    const closeWhere = (f, why) => { for (const p of [...open]) if (f(p)) { const q = pxOf(p.coin); if (q != null) close(p, q, why, T); } };
    if (S.dayClose && dayStop && open.length) closeWhere(() => true, 'koruma: günlük limit');
    if (S.gb?.own) {
      const q = balance - dcPnl + open.reduce((a, p) => { const x = pxOf(p.coin); return x == null ? a : a + (p.dir === 'LONG' ? 1 : -1) * (x - p.entry) * p.qty; }, 0);
      sigEq.push({ T, q }); while (sigEq.length && sigEq[0].T < T - 864e5) sigEq.shift();
      if (open.length && sigEq.reduce((a, x) => Math.max(a, x.q), -Infinity) - q > equity * S.gb.pct) { closeWhere(() => true, 'koruma: 24s zirveden düşüş'); pauseUntil = T + S.gb.h * 3.6e6; sigEq.length = 0; sigEq.push({ T, q: balance - dcPnl }); }
    } else if (S.gb) {
      rollEq.push({ T, eq: equity }); while (rollEq.length && rollEq[0].T < T - 864e5) rollEq.shift();
      const hi = rollEq.reduce((a, x) => Math.max(a, x.eq), 0);
      // S.gb.keep: the open positions stay (their stops go on working) · S.gb.risk: entries go on at that share of the normal risk instead of a pause
      if ((open.length || dcOpen.length) && equity < hi * (1 - S.gb.pct)) {
        if (!S.gb.keep) closeWhere(() => true, 'koruma: 24s zirveden düşüş');
        if (D && !D.keep) for (const p of [...dcOpen]) { const q = pxOf(p.coin); if (q != null) dcFill(p, q, 'koruma', T); }
        pauseUntil = T + S.gb.h * 3.6e6; rollEq.length = 0; rollEq.push({ T, eq: S.gb.keep || dcOpen.length ? equity : balance });
      }
    }
    const btcRetH = h => { const k = slice(COINS.includes('BTC') ? 'BTC' : COINS[0], '5m', T, h * 12 + 1); return k.length > h * 12 ? k[k.length - 1].c / k[0].c - 1 : 0; };
    if (S.btcExit) {
      const x = btcRetH(S.btcExit.h);
      for (const [dir, bad] of [['SHORT', x >= S.btcExit.pct], ['LONG', x <= -S.btcExit.pct]]) if (bad) { closeWhere(p => p.dir === dir, 'koruma: BTC ani hareket'); btcBlock[dir] = T + (S.btcExit.block ?? S.btcExit.h) * 3.6e6; }
    }
    const shockRet = S.btcShock ? btcRetH(S.btcShock.h) : 0;
    const btc = S.btcTf ? rows.find(x => x.coin === 'BTC')?.charts[S.btcTf]?.vote : null;
    // Research 26: relative strength = the coin's 24h return minus BTC's, in the trade's direction
    const ret24 = coin => { const k = slice(coin, '1H', T, 25); return k.length >= 25 ? k[k.length - 1].c / k[0].c - 1 : null; };
    const btcRet = S.rsSort || S.rsMin != null ? ret24(COINS.includes('BTC') ? 'BTC' : COINS[0]) : null;
    const rsOf = r => { if (r.rs !== undefined) return r.rs; const x = ret24(r.coin); return (r.rs = x == null || btcRet == null ? 0 : (r.dir === 'LONG' ? 1 : -1) * (x - btcRet)); };
    // Research 25: market breadth = share of coins whose charts agree (3+/4) in each direction right now (causal, no look-ahead)
    // S.brTop: measure breadth among the N most traded coins only (Research 27: is the share tied to the universe size?)
    const brRows = S.brTop ? rows.filter(r => (volRank(T).get(r.coin) ?? 999) < S.brTop) : rows;
    const brN = { LONG: 0, SHORT: 0 }; for (const r of brRows) if (r.dir) brN[r.dir]++;
    const br = { LONG: brN.LONG / (brRows.length || 1), SHORT: brN.SHORT / (brRows.length || 1) };
    // Research 28: breadth 4 hours ago, to see whether the move is widening or fading
    brHist.set(T, br); const br4 = brHist.get(T - (S.brLb || 4) * 3600e3) || null;   // S.brLb: look-back in hours
    const brD = d => br4 ? br[d] - br4[d] : null;
    // Research 34: S.qSort = the live order: quality = charts that agree + money-flow score (lib/learn.js quality), ties by 24h volume;
    // S.volSort = charts that agree, ties by 24h volume (no flow). Both are deterministic, so seeds do not change them.
    const qOf = r => (r.q ??= quality(Math.max(r.longs, r.shorts), (S.noFlow ? null : flowAt(r.coin, r.dir, T, S.flow)) ?? 0));
    const volOf = r => (r.v24 ??= usdVol(r.coin, T, 24));
    const dcEntries = () => {
      if (!D || T0 % H4 !== 0 || (pauseUntil > T && !S.gb?.risk)) return;
      const mk = D.mkt ? mktRet(T, D.mkt) : null, up = mk != null && mk > 0, vr = volRank(T);
      const c4 = rows.filter(r => (vr.get(r.coin) ?? 999) < D.top && !open.some(p => p.coin === r.coin) && !dcOpen.some(p => p.coin === r.coin)).map(r => ({ r, x: dcSig(r.coin, T) }))
        .filter(({ x }) => x && x.s && (!D.mkt || (x.s > 0) === up)).sort((a, b) => b.x.st - a.x.st);
      for (const { r, x } of c4) {
        if (dcOpen.length >= D.mo) break;
        const d = x.s, stop = D.a * x.a, entry = r.price * (1 + d * C.SLIP); if (stop / r.price > D.maxStop) continue;
        const qty = Math.min(equity * D.risk * (pauseUntil > T && S.gb?.risk && !D.full ? S.gb.risk : 1) / stop, equity * C.MAX_LEV / entry), feeIn = qty * entry * C.FEE; if (!(qty > 0)) continue;
        balance -= feeIn; dcPnl -= feeIn; feeSum += feeIn; dcOpen.push({ coin: r.coin, dir: d > 0 ? 'LONG' : 'SHORT', entry, qty, r: stop, sl: entry - d * stop, feeIn, fund: 0, openedAt: T, lastCheck: T });
      }
    };
    dcEntries();
    let cands = rows.filter(r => r.dir && !open.some(p => p.coin === r.coin) && !dcOpen.some(p => p.coin === r.coin) && (cooldown[r.coin] || 0) <= T)
      .sort((a, b) => (S.brSort ? br[b.dir] - br[a.dir] : 0) || (S.brLone ? (br[a.dir] < S.brLone ? 0 : 1) - (br[b.dir] < S.brLone ? 0 : 1) : 0)
        || (S.qSort ? qOf(b) - qOf(a) || volOf(b) - volOf(a) : 0)
        || (S.rsSort ? rsOf(b) - rsOf(a) : 0) || Math.max(b.longs, b.shorts) - Math.max(a.longs, a.shorts)
        || (S.volSort ? volOf(b) - volOf(a) : 0) || (SEED ? tieKey(a.coin, T) - tieKey(b.coin, T) : 0));
    // Research 6: how many positions may be open. S.maxOpen overrides MAXOPEN; S.eqFilter = { n, open }: when the last n closed
    // trades sum below 0R, at most `open` positions (trading the bot's own equity curve); S.maxDir: at most this many in one direction.
    const maxBase = S.maxOpen || MAXO;
    const maxNow = S.eqFilter && trades.length >= S.eqFilter.n && trades.slice(-S.eqFilter.n).reduce((a, x) => a + x.R, 0) < 0 ? Math.min(maxBase, S.eqFilter.open) : maxBase;
    // Research 7: market regime. S.regime = { n, er, open, risk, med }: efficiency ratio (|net move| / sum of |moves|) of BTC's
    // last n 1H closes (med: median over all coins). Below `er` the market counts as choppy: at most `open` positions and/or risk x `risk`.
    let choppy = false;
    if (S.regime) {
      const erOf = coin => { const k = slice(coin, S.regime.tf || '1H', T, S.regime.n + 1); if (k.length < S.regime.n + 1) return null;
        let path = 0; for (let i = 1; i < k.length; i++) path += Math.abs(k[i].c - k[i - 1].c); return path ? Math.abs(k[k.length - 1].c - k[0].c) / path : null; };
      let er;
      if (S.regime.med) { const v = COINS.map(erOf).filter(x => x != null).sort((a, b) => a - b); er = v.length ? v[v.length >> 1] : null; }
      else er = erOf(COINS.includes('BTC') ? 'BTC' : COINS[0]);
      choppy = er != null && er < S.regime.er;
      if (choppy) regimeBars++;
    }
    const maxReg = choppy && S.regime.open ? Math.min(maxNow, S.regime.open) : maxNow;
    if (X) {
      const free = r => !open.some(p => p.coin === r.coin) && (cooldown[r.coin] || 0) <= T && r.longs < (S.flipMin || C.MIN_AGREE);   // a coin whose charts say LONG would be closed at the next check
      for (const c0 of X.at.get(T) || []) {
        const pool = open.length < maxNow ? rows.filter(r => free(r) && (S.rnd.mode === 'Z' ? r.coin === c0 : !S.vol || volOk(r.coin, T, S.vol))) : [], r = pool[Math.floor(X.rng() * pool.length)];
        const plan = r && planTrade('SHORT', r.price, slice(r.coin, '15m', T), slice(r.coin, '1H', T), { ...S, trendFilter: false, roomR: 0, fundMax: undefined, fundRel: undefined, blockHours: undefined }, { now: T });
        if (!plan?.ok || !(plan.stopDist > 0)) { xSkip++; continue; }
        const p = newPosition({ coin: r.coin, dir: 'SHORT', price: r.price, stopDist: plan.stopDist, equity, risk: riskNow() * (pauseUntil > T && S.gb?.risk ? S.gb.risk : 1), now: T, S });
        p.sizePct = p.notional / equity * 100; p.rSum = 0; p.atrS = plan.atrS; open.push(p);
      }
      continue;
    }
    // Research 78: S.sel { score, max }: the live bot's own way to choose: by charts that agree, then |1H + 4H score|, at most `max` money-flow lookups per check (the rest
    // waits for the next one); equal quality keeps that order (score: as live until 24 Dec 2026) or goes by 24h volume (as here, and live since)
    if (S.sel && cands.length) {
      const sc = r => (r.sc ??= Math.abs(['1H', '4H'].reduce((a, tf) => a + readChart(slice(r.coin, tf, T, 149)).score, 0))), nv = r => Math.max(r.longs, r.shorts);
      const momOk = r => { const k4 = slice(r.coin, '4H', T, S.mom.bars + 1); return !(k4.length < S.mom.bars + 1 || (r.dir === 'LONG' ? 1 : -1) * (k4[k4.length - 1].c / k4[0].c - 1) <= S.mom.min); };
      const el = []; let n = 0;
      for (const r of cands.filter(r => !(S.noLong && r.dir === 'LONG') && momOk(r) && (!S.vol || volOk(r.coin, T, S.vol))).sort((a, b) => nv(b) - nv(a) || sc(b) - sc(a))) {
        if (!planTrade(r.dir, r.price, slice(r.coin, '15m', T), slice(r.coin, '1H', T), S, { now: T }).ok) continue;
        if (n++ < (S.sel.max || 999)) el.push(r);
      }
      cands = el.sort((a, b) => qOf(b) - qOf(a) || (S.sel.score ? 0 : volOf(b) - volOf(a)));
    }
    let btcSt;   // Research 39: BTC's state at this bar, computed once
    // Research 41: S.shortMkt { n, th, med }: no SHORT while the market is up more than th · S.longMkt: LONG only while it is up more than th
    const mkS = S.shortMkt ? mktRet(T, S.shortMkt) : null, mkL = S.longMkt ? mktRet(T, S.longMkt) : null;
    // Research 39: S.volTgt { h, n, min, skip, flat }: risk shrinks (never grows) while BTC is wilder than its own last n days
    const vF = S.volTgt ? volFactor(volAt(T, S.volTgt), S.volTgt) : 1;
    for (const r of cands) {
      if (dayStop) { blocked++; break; }
      if (S.entryH && T0 % (S.entryH * 3.6e6) !== 0) break;   // Research 40: new positions only every entryH hours
      if ((pauseUntil > T && !S.gb?.risk) || vF === 0) break;
      if (btcBlock[r.dir] > T) continue;
      if (S.btcShock && (r.dir === 'SHORT' ? shockRet >= S.btcShock.pct : shockRet <= -S.btcShock.pct)) continue;
      if (choppy && (S.regime.skip || open.length >= maxReg)) break;
      if (btc && r.coin !== 'BTC' && btc === (r.dir === 'LONG' ? 'SHORT' : 'LONG')) continue;
      if (open.length >= maxNow && !S.swap) break;
      if (S.maxDir && open.filter(p => p.dir === r.dir).length >= S.maxDir) continue;
      if (S.brMin && br[r.dir] < S.brMin) continue;                                        // Research 25: only with enough coins agreeing
      if (S.brMaj && br[r.dir] < br[r.dir === 'LONG' ? 'SHORT' : 'LONG'] * S.brMaj) continue;  // ... and not against the majority
      if (S.brSkip && br[r.dir] >= S.brSkip[0] && br[r.dir] < S.brSkip[1]) continue;
      // Research 29: S.brOSkip [lo, hi]: skip while the share agreeing in the OPPOSITE direction is in this band
      if (S.brOSkip) { const o = br[r.dir === 'LONG' ? 'SHORT' : 'LONG']; if (o >= S.brOSkip[0] && o < S.brOSkip[1]) continue; }
      // S.brTrend 'up' / 'down': market-wide signals (share >= 20%) only while breadth is rising / falling vs 4h ago
      if (S.brTrend && br[r.dir] >= 0.2 && brD(r.dir) != null && (S.brTrend === 'up' ? brD(r.dir) < -(S.brTol || 0) : brD(r.dir) > 0)) continue;   // S.brTol: falling by more than this
      if (S.rsMin != null && rsOf(r) < S.rsMin) continue;                                        // Research 26: only coins stronger than BTC in the trade's direction             // ... skip the middle band (neither alone nor market-wide)
      const ctx = { now: T, funding: fundAt(r.coin, T, S.fr), fundingAvg: fundAvg(r.coin, T) }, k15 = slice(r.coin, '15m', T), planAt = px => planTrade(r.dir, px, k15, slice(r.coin, '1H', T), S, ctx);
      // Research 119: would the plan also hold at the last closed 15-minute price? A check some minutes later can see a level broken that the candle had not broken.
      // S.conf: only when it holds at both prices (no better: +0.2 points per 55 days, t 0.7)
      const plan = planAt(r.price), closed = S.late && k15.length ? planAt(k15.at(-1).c) : plan;
      if (S.conf && !closed.ok) continue;
      if (!plan.ok || (S.noLong && r.dir === 'LONG') || (S.noShort && r.dir === 'SHORT')) continue;
      const agree = Math.max(r.longs, r.shorts);
      let flow = null;
      if (S.flow) {
        flow = flowAt(r.coin, r.dir, T, S.flow);
        if (flow == null) { if (S.flow.need) continue; flow = 0; }
        if (S.flowNoBin && flowParts) flow -= flowParts.bn;            // Research 8b: score without the Binance spot buy share
        if (S.flowBinInv && flowParts) flow -= 2 * flowParts.bn;       // ... or with it counted against
        if (flow < S.flow.min) continue;
        const strong = agree >= 4 && flow >= 1;
        if (S.flow.fear != null && !strong) { const f = fngAt(T); if (f != null && ((r.dir === 'SHORT' && f <= S.flow.fear) || (r.dir === 'LONG' && f >= 100 - S.flow.fear)) && flow < 1) continue; }
        if (S.flow.stopH && !strong && (stopRule[r.coin + r.dir] || 0) > T) continue;
      }
      // S.learn: sets without past money flow count as flow 1, so there a weak setup needs 4/4 charts only (as stopRuleH does)
      if (L && learnedGate(L, r, flow ?? 1, { value: fngAt(T) }, T)) continue;
      // Research 39, rules read off the losing signals of 10 periods: no SHORT in a coin that already fell S.d24S in 24h · LONG only in the more
      // traded S.longVol share of coins · LONG only when at least S.longBr of the coins agree · LONG at S.longX of the normal risk (below)
      if (S.shortMkt && r.dir === 'SHORT' && mkS != null && mkS > S.shortMkt.th) continue;
      if (S.longMkt && r.dir === 'LONG' && !(mkL > S.longMkt.th)) continue;
      if (S.d24S != null && r.dir === 'SHORT') { const x = ret24(r.coin); if (x != null && -x > S.d24S) continue; }
      // Research 47: S.ls { min: SHORT only in coins from this place up (most crowded longs = 1), abs: ... with at least this ratio, w: risk by thirds, longMax: LONG only below this place, lagH }
      let lsX = 1;
      if (S.ls) {
        const q = lsRank(T, S.ls.lagH).get(r.coin);
        if (r.dir === 'LONG') { if (S.ls.longMax != null && !(q && q.p < S.ls.longMax)) continue; }
        else if (q) {
          if (S.ls.min != null && q.p < S.ls.min) continue;
          if (S.ls.abs != null && q.v < S.ls.abs) continue;
          if (S.ls.w) lsX = S.ls.w[q.p < 1 / 3 ? 0 : q.p < 2 / 3 ? 1 : 2];
        }
      }
      // Research 48: S.tk { h, max: SHORT only while the taker ratio of the last h hours is below max, w: [risk below 0.90, 0.90-0.95, above], x: risk }
      if (S.tk && r.dir === 'SHORT') {
        const q = takerRatio(r.coin, T, S.tk.h);
        if (q != null) { if (S.tk.max != null && q >= S.tk.max) continue; if (S.tk.w) lsX *= S.tk.w[q < 0.9 ? 0 : q < 0.95 ? 1 : 2]; }
        if (S.tk.x) lsX *= S.tk.x;
      }
      if (S.longVol != null && r.dir === 'LONG' && volRank(T).get(r.coin) >= COINS.length * S.longVol) continue;
      if (S.longBr != null && r.dir === 'LONG' && br.LONG < S.longBr) continue;
      if (S.d24Max != null) { const x = ret24(r.coin); if (x != null && (r.dir === 'LONG' ? x : -x) > S.d24Max) continue; }   // Research 39: do not chase a coin that already ran
      // live learned rules, approximated without money flow: they need 4/4 charts
      if (S.fear4 != null && agree < 4) { const f = fngAt(T); if (f != null && ((r.dir === 'SHORT' && f <= S.fear4) || (r.dir === 'LONG' && f >= 100 - S.fear4))) continue; }
      if (S.stopRuleH && agree < 4 && (stopRule[r.coin + r.dir] || 0) > T) continue;
      if (S.mom) {
        const k4 = slice(r.coin, '4H', T, S.mom.bars + 1);
        if (k4.length < S.mom.bars + 1 || (r.dir === 'LONG' ? 1 : -1) * (k4[k4.length - 1].c / k4[0].c - 1) <= S.mom.min) continue;
      }
      if (S.vol && !volOk(r.coin, T, S.vol)) continue;
      if (S.tm && tmCheck(r.coin, r.dir, T, plan.stopDist / r.price, S.tm).pT < S.tm.minP) continue;
      if (open.length >= maxBase) {
        // S.swap, the live rule of 13 Dec 2026 (rejected by Research 2, taken out of the bot): replace a position 2h+ old, not at +1R, not in profit, whose own signal faded to <= 1 chart
        const q = Math.max(r.longs, r.shorts); // money flow is not known for the past, so the score is the chart count
        const stale = open.map(p => ({ p, row: rows.find(x => x.coin === p.coin) }))
          .filter(({ p, row }) => row && !p.be && T - p.openedAt >= 2 * 3.6e6 && (p.dir === 'LONG' ? 1 : -1) * (row.price - p.entry) <= 0
            && (p.dir === 'LONG' ? row.longs : row.shorts) <= 1)
          .sort((a, b) => (a.p.dir === 'LONG' ? 1 : -1) * (a.row.price - a.p.entry) * a.p.qty - (b.p.dir === 'LONG' ? 1 : -1) * (b.row.price - b.p.entry) * b.p.qty)[0];
        if (!stale || q < S.swap) continue;
        close(stale.p, stale.row.price, 'zayıf pozisyon değiştirildi', T); swaps++;
      }
      // conviction tiers (lab 'lev' book): bigger risk and leverage cap on 4/4 charts with strong money flow
      let riskX = 1, maxLev = C.MAX_LEV;
      if (S.tier) {
        const fl = flow ?? -9;
        if (agree >= 4 && fl >= 3) [riskX, maxLev] = S.tier.top; else if (agree >= 4 && fl >= 2) [riskX, maxLev] = S.tier.mid;
      }
      if (S.longX != null && r.dir === 'LONG') riskX *= S.longX;
      riskX *= lsX;
      if (S.volRiskLo && !volOk(r.coin, T, { rv: 1 })) riskX *= S.volRiskLo; // Research 17: smaller risk when the coin trades below its own average volume
      // Research 28: target by breadth group: S.tpWide for market-wide signals (>= 20%), S.tpLone for lone ones (< brLone)
      const Sp = S.tpWide && br[r.dir] >= 0.2 ? { ...S, tpR: S.tpWide } : S.tpLone && br[r.dir] < (S.brLone ?? 0.05) ? { ...S, tpR: S.tpLone } : S;
      const p = newPosition({ coin: r.coin, dir: r.dir, price: r.price, stopDist: plan.stopDist, equity, risk: riskNow() * riskX * vF * (pauseUntil > T && S.gb?.risk ? S.gb.risk : 1) * (choppy && S.regime.risk ? S.regime.risk : 1), now: T, S: Sp, maxLev });
      if (S.heat) { const heat = open.reduce((a, q) => a + Math.max(0, (q.dir === 'LONG' ? q.entry - q.sl : q.sl - q.entry) * q.qty), 0); if ((heat + p.r * p.qty) / equity > S.heat + 1e-9) continue; }
      // Research 8: how stretched the entry is: distance from the 15m and 1H EMA20 in ATRs (in the trade's direction)
      const extOf = (k, a) => { if (!k || k.length < 21 || !a) return null; let e = k[0].c; const m = 2 / 21; for (const c of k) e = c.c * m + e * (1 - m); return +((r.dir === 'LONG' ? 1 : -1) * (r.price - e) / a).toFixed(2); };
      const k1h = slice(r.coin, '1H', T, 60);
      Object.assign(p, { agree, flow, riskX, choppy, ...(S.late ? { conf: closed.ok } : {}), brS: +br[r.dir].toFixed(3), brO: +br[r.dir === 'LONG' ? 'SHORT' : 'LONG'].toFixed(3), brD: brD(r.dir) == null ? null : +brD(r.dir).toFixed(3), parts: S.flow ? flowParts : null, ext15: extOf(slice(r.coin, '15m', T, 60), plan.atrS), ext1h: extOf(k1h, atr(k1h, 14)) });
      // Research 39: FEAT=1 adds the signal's features (lib/meta.js) and its result after fees (nR) to the DUMP list
      if (process.env.FEAT) {
        const B = COINS.includes('BTC') ? 'BTC' : COINS[0], v6 = usdVol(r.coin, T, 144) / 6;
        p.feat = metaFeatures({ dir: r.dir, price: r.price, agree, brS: br[r.dir], brO: br[r.dir === 'LONG' ? 'SHORT' : 'LONG'], brD: brD(r.dir), stopDist: plan.stopDist,
          k15: slice(r.coin, '15m', T, 60), k1: slice(r.coin, '1H', T), k4: slice(r.coin, '4H', T), btc: (btcSt ??= btcState(slice(B, '1H', T), slice(B, '4H', T))),
          vol24: usdVol(r.coin, T, 24), volAvg: v6, vrank: volRank(T).get(r.coin), nCoins: COINS.length, funding: fundAt(r.coin, T), fng: fngAt(T), now: T });
        for (const k in p.feat) if (typeof p.feat[k] === 'number') p.feat[k] = +p.feat[k].toPrecision(5);
      }
      // Research 9 (label only): would a resting limit order k×ATR(15m) better than the signal price have filled within
      // h 15-minute bars? pull[`${k}_${h}`] = entry gain in R if filled, else null (the trade would have been missed).
      // The only place that looks ahead (a label for the DUMP list, never a decision), so it is left out of every other run: scripts/test/saat.mjs
      if (process.env.DUMP) {
        const d = r.dir === 'LONG' ? 1 : -1, fut = slice(r.coin, '15m', T + 8 * TFMS['15m'], 8).filter(c => c.t >= T);
        p.pull = {};
        for (const k of [0.25, 0.5, 1]) for (const h of [2, 4, 8]) {
          const lvl = r.price - d * k * plan.atrS, f = fut.slice(0, h);
          const hit = f.some(c => d > 0 ? c.l <= lvl : c.h >= lvl);
          p.pull[`${k}_${h}`] = hit ? +(k * plan.atrS / plan.stopDist).toFixed(3) : null;
        }
      }
      if (S.pyrHot && maxNow < maxBase) p.noPyr = true;   // add to winners only while the equity filter is off (the bot is 'hot')
      if (S.maxSizePct && p.notional > equity * S.maxSizePct / 100) {
        const k = equity * S.maxSizePct / 100 / p.notional; p.qty *= k; p.qty0 = p.qty; p.notional *= k;
      }
      p.sizePct = p.notional / equity * 100;
      if (L) p.ctx = { v: C.STRAT.v, agree, flow: flow ?? 1, fng: fngAt(T), h4: r.charts['4H']?.vote === r.dir ? 'with' : 'neutral' };
      p.rSum = 0; p.atrS = plan.atrS; open.push(p);
    }
  }
  globalThis.NOW = to;   // the last check can be up to 15 minutes before the end
  for (const p of [...open]) close(p, slice(p.coin, '5m', to, 1)[0].c, 'test sonu', to);
  for (const p of [...dcOpen]) dcFill(p, slice(p.coin, '5m', to, 1)[0].c, 'test sonu', to);
  trades.splice(0, past.length); trades.push(...dcTr);
  const wins = trades.filter(t => t.pnl > 0), losses = trades.filter(t => t.pnl <= 0);
  const gw = wins.reduce((a, t) => a + t.pnl, 0), gl = -losses.reduce((a, t) => a + t.pnl, 0);
  const sumR = trades.reduce((a, t) => a + t.R, 0);
  const longs = trades.filter(t => t.dir === 'LONG'), shorts = trades.filter(t => t.dir === 'SHORT');
  return {
    trades: trades.length, win: trades.length ? +(wins.length / trades.length * 100).toFixed(0) : 0,
    pnlPct: +((balance - C.START) / C.START * 100).toFixed(2), maxDD: +maxDD.toFixed(1), worstDay: +(worstDay * 100).toFixed(1),
    pf: gl ? +(gw / gl).toFixed(2) : null, avgR: trades.length ? +(sumR / trades.length).toFixed(3) : 0,
    longR: +longs.reduce((a, t) => a + t.R, 0).toFixed(1), shortR: +shorts.reduce((a, t) => a + t.R, 0).toFixed(1),
    fees: +feeSum.toFixed(1), swaps, blocked, regimeBars, eqs,
    chopR: +trades.filter(t => t.choppy).reduce((a, t) => a + t.R, 0).toFixed(1), chopN: trades.filter(t => t.choppy).length,
    swapR: +trades.filter(t => t.why === 'zayıf pozisyon değiştirildi').reduce((a, t) => a + t.R, 0).toFixed(1),
    list: trades,
  };
}

// Research 7 (20 Dec 2026): market regime filter. t* = tag only (no rule change), to see how trades opened in a choppy market did.
{
  const EQ = { eqFilter: { n: 10, open: 3 }, makerExit: true };
  const R7 = { ...R6, ...EQ }, R7nf = { ...R6nf, ...EQ };
  const V = {};
  for (const [pre, base] of [['r7', R7], ['n7', R7nf]]) {
    V[pre] = base;
    for (const n of [24, 72, 168]) for (const er of [0.1, 0.2]) {
      V[`${pre}t${n}e${er * 10}`] = { ...base, regime: { n, er } };
      V[`${pre}m${n}e${er * 10}`] = { ...base, regime: { n, er, med: true } };
    }
    for (const n of [42, 120]) for (const er of [0.1, 0.2]) {
      V[`${pre}T${n}e${er * 10}`] = { ...base, regime: { tf: '4H', n, er } };
      V[`${pre}M${n}e${er * 10}`] = { ...base, regime: { tf: '4H', n, er, med: true } };
    }
    for (const er of [0.15, 0.2, 0.25]) {
      const e = Math.round(er * 100);
      V[`${pre}H${e}`] = { ...base, regime: { tf: '4H', n: 120, er, risk: 0.5 } };
      V[`${pre}O${e}`] = { ...base, regime: { tf: '4H', n: 120, er, open: 3 } };
      V[`${pre}HO${e}`] = { ...base, regime: { tf: '4H', n: 120, er, risk: 0.5, open: 3 } };
    }
    for (const n of [24, 72]) for (const er of [0.1, 0.2]) {
      V[`${pre}o${n}e${er * 10}`] = { ...base, regime: { n, er, open: 2 } };
      V[`${pre}h${n}e${er * 10}`] = { ...base, regime: { n, er, risk: 0.5 } };
      V[`${pre}z${n}e${er * 10}`] = { ...base, regime: { n, er, skip: true } };
      V[`${pre}mo${n}e${er * 10}`] = { ...base, regime: { n, er, open: 2, med: true } };
    }
  }
  V.r7t15 = { ...R7, trailAtr: 1.5 }; V.n7t15 = { ...R7nf, trailAtr: 1.5 }; V.r7t25 = { ...R7, trailAtr: 2.5 }; V.n7t25 = { ...R7nf, trailAtr: 2.5 };
  // Research 24 (22 Dec 2026): every signal the live rules would take, with no position limit, equity filter or daily limit (signal-level check vs live)
  V.r7all = { ...V.r7t15, maxOpen: 99, eqFilter: undefined, dayLoss: 0 }; V.n7all = { ...V.n7t15, maxOpen: 99, eqFilter: undefined, dayLoss: 0 };
  // Research 24: more, smaller positions with the same total risk (5 × 1% → 10 × 0.5% / 15 × 0.33%); bursts of many signals at once did best
  for (const [pre, b] of [['r7', V.r7t15], ['n7', V.n7t15]]) {
    V[`${pre}o10h`] = { ...b, maxOpen: 10, risk: 0.005, eqFilter: { n: 10, open: 6 } };
    V[`${pre}o15t`] = { ...b, maxOpen: 15, risk: 0.01 / 3, eqFilter: { n: 10, open: 9 } };
    V[`${pre}o10`] = { ...b, maxOpen: 10, eqFilter: { n: 10, open: 6 } };
  }
  // Research 25: market breadth variants (share of coins agreeing in the trade's direction)
  for (const [pre, b] of [['r7', V.r7t15], ['n7', V.n7t15]]) {
    for (const x of [3, 5, 8, 12]) V[`${pre}b${x}`] = { ...b, brMin: x / 100 };
    V[`${pre}bs`] = { ...b, brSort: true }; V[`${pre}bm`] = { ...b, brMaj: 1 }; V[`${pre}bm2`] = { ...b, brMaj: 2 };
    V[`${pre}bsm`] = { ...b, brSort: true, brMaj: 1 };
    // Research 26: combinations and lone-signal priority
    V[`${pre}bxtp25`] = { ...b, brSkip: [0.05, 0.2], tpR: 2.5 }; V[`${pre}n30bx`] = { ...b, brSkip: [0.05, 0.2], vol: { n: 30 } };
    V[`${pre}blf`] = { ...b, brLone: 0.05 }; V[`${pre}rs`] = { ...b, rsSort: true }; V[`${pre}rs0`] = { ...b, rsMin: 0 };
    V[`${pre}bxrs`] = { ...b, brSkip: [0.05, 0.2], rsSort: true }; V[`${pre}bxlf`] = { ...b, brSkip: [0.05, 0.2], brLone: 0.05 }; V[`${pre}bxlftp25`] = { ...b, brSkip: [0.05, 0.2], brLone: 0.05, tpR: 2.5 }; V[`${pre}blftp25`] = { ...b, brLone: 0.05, tpR: 2.5 };
    // Research 27: neighbouring thresholds of brx25 (lone = below the skipped band) and breadth among the most traded coins only
    for (const [lo, hi] of [[3, 20], [4, 20], [6, 20], [5, 15], [5, 25], [4, 25], [6, 15], [7, 20]])
      V[`${pre}bq${lo}_${hi}`] = { ...b, brSkip: [lo / 100, hi / 100], brLone: lo / 100, tpR: 2.5 };
    // Research 28: brx25 with a different target for market-wide (w) or lone (l) signals, and breadth direction for wide ones
    const bl = { ...b, brSkip: [0.05, 0.2], brLone: 0.05, tpR: 2.5 };
    for (const x of [2, 3, 4, 99]) { V[`${pre}bw${x}`] = { ...bl, tpWide: x }; V[`${pre}bl${x}`] = { ...bl, tpLone: x }; }
    V[`${pre}bup`] = { ...bl, brTrend: 'up' }; V[`${pre}bdn`] = { ...bl, brTrend: 'down' };
    for (const h of [2, 3, 6, 8]) V[`${pre}bup${h}h`] = { ...bl, brTrend: 'up', brLb: h };
    for (const [lo, hi] of [[5, 10], [4, 10], [3, 10], [5, 8], [5, 15], [6, 12]]) V[`${pre}bo${lo}_${hi}`] = { ...bl, brTrend: 'up', brOSkip: [lo / 100, hi / 100] };
    // Research 30: older ideas re-tested on top of brup in the wide universe: no trade against BTC's chart, longer wait after closing a coin
    const bu = { ...bl, brTrend: 'up' };
    V[`${pre}bub4`] = { ...bu, btcTf: '4H' }; V[`${pre}bub1`] = { ...bu, btcTf: '1H' };
    for (const m of [0, 15, 120, 240, 720]) V[`${pre}buc${m}`] = { ...bu, coolMin: m };
    for (const x of [2, 5]) V[`${pre}bupt${x}`] = { ...bl, brTrend: 'up', brTol: x / 100 };
    for (const n of [50, 100]) V[`${pre}bt${n}`] = { ...b, brSkip: [0.05, 0.2], brLone: 0.05, tpR: 2.5, brTop: n };
    V[`${pre}bx`] = { ...b, brSkip: [0.05, 0.2] }; V[`${pre}bx8`] = { ...b, brSkip: [0.08, 0.2] }; V[`${pre}bx3`] = { ...b, brSkip: [0.03, 0.2] };
  }
  V.r7nb = { ...R7, flowNoBin: true }; V.r7bi = { ...R7, flowBinInv: true };
  // Research 11 (21 Dec 2026, user's video: trailing stop types): same entries and +1R rules, different trail after +1R
  for (const [pre, base] of [['r7', R7], ['n7', R7nf]]) {
    for (const x of [1, 2, 3]) V[`${pre}p${x}`] = { ...base, trailMode: 'pct', trailPct: x / 100 };
    for (const n of [12, 36]) V[`${pre}s${n}`] = { ...base, trailMode: 'swing', swingN: n };
    for (const n of [60, 150]) V[`${pre}e${n}`] = { ...base, trailMode: 'ema', emaN: n };
  }
  // Research 13 (21 Dec 2026): time stop on top of the live 1.5 ATR trail. b = best price never reached +0.3R by h hours, n = price below +0.3R at h hours.
  for (const [pre, base] of [['r7', V.r7t15], ['n7', V.n7t15]]) {
    for (const h of [4, 8, 12]) {
      V[`${pre}tb${h}`] = { ...base, timeStop: { h, minR: 0.3 } };
      V[`${pre}tn${h}`] = { ...base, timeStop: { h, minR: 0.3, now: true } };
    }
    // Research 19 (21 Dec 2026): the lab's h0 book (no new entries 00:00-01:00 UTC) leads ctrl live after 30+ trades;
    // re-test it with today's rules before any promotion (it was fragile on the old rules).
    V[`${pre}h0`] = { ...base, blockHours: [0] }; V[`${pre}h01`] = { ...base, blockHours: [0, 1] };
    // 10-day trend filter re-check on today's rules (user asked 21 Dec why a 4/4 TRUMP short was skipped): off / 5 days
    V[`${pre}nm`] = { ...base, mom: undefined };
    V[`${pre}m5`] = { ...base, mom: { bars: 30, min: 0 } };
    // Research 14: the other live entry filters, one at a time
    V[`${pre}nr`] = { ...base, roomR: 0 }; V[`${pre}r1`] = { ...base, roomR: 1 };
    V[`${pre}nf`] = { ...base, fundMax: undefined, fundRel: undefined };
    V[`${pre}nd`] = { ...base, dayLoss: 0 };
    V[`${pre}ntf`] = { ...base, trendFilter: false };
    // Research 15: exits again on the 1.5 ATR trail (Research 3 tested them on 2 ATR)
    for (const x of [2.5, 4, 5]) V[`${pre}tp${x * 10}`] = { ...base, tpR: x };
    V[`${pre}pf33`] = { ...base, partialFrac: 0.33 }; V[`${pre}pf70`] = { ...base, partialFrac: 0.7 };
    V[`${pre}lk0`] = { ...base, lockR: 0 }; V[`${pre}lk5`] = { ...base, lockR: 0.5 };
    V[`${pre}pr15`] = { ...base, partialR: 1.5 };
    // Research 16: skip wide structural stops instead of capping them at 4%
    for (const x of [2.5, 3, 4]) V[`${pre}ms${x * 10}`] = { ...base, maxStopPct: x / 100 };
    // Research 17: coin selection by dollar volume (cross-coin rank) and by relative volume (vs the coin's own 20-day average)
    V[`${pre}vt33`] = { ...base, vol: { top: 1 / 3 } }; V[`${pre}vhi`] = { ...base, vol: { half: 'hi' } }; V[`${pre}vlo`] = { ...base, vol: { half: 'lo' } };
    V[`${pre}rv10`] = { ...base, vol: { rv: 1 } }; V[`${pre}rv15`] = { ...base, vol: { rv: 1.5 } }; V[`${pre}rvlo`] = { ...base, vol: { rv: -1 } };
    V[`${pre}rvh`] = { ...base, volRiskLo: 0.5 };
    // Research 21 (22 Dec 2026): wide universe (150 OKX coins): top-n by OKX 24h $ volume, or an absolute volume floor
    for (const n of [30, 50, 75, 100]) V[`${pre}n${n}`] = { ...base, vol: { n } };
    for (const m of [5, 10, 20, 50]) V[`${pre}vm${m}`] = { ...base, vol: { min: m * 1e6 } };   // vm, not m: ${pre}m5 is the 5-day momentum variant
    V[`${pre}n50tp25`] = { ...base, tpR: 2.5, vol: { n: 50 } };
    // Research 22 (22 Dec 2026): the old entry/exit rules again on the wide universe, alone and with the top-30 filter
    for (const x of ['nm', 'nr', 'nf', 'ntf', 'nd', 'tp25']) V[`${pre}n30${x}`] = { ...V[`${pre}${x}`], vol: { n: 30 } };
    V[`${pre}n30t2`] = { ...base, trailAtr: 2, vol: { n: 30 } };
  }
  // Research 32 (22 Dec 2026): drawdown protections on the live settings (2% risk, 4% day limit) and on brx25 at 2%
  V.L2 = { ...V.r7t15, risk: 0.02, dayLoss: 0.04 }; V.L1 = { ...V.r7t15, risk: 0.01, dayLoss: 0.02 };
  V.B2 = { ...V.r7bxlftp25, risk: 0.02, dayLoss: 0.04 }; V.B1 = { ...V.r7bxlftp25, risk: 0.01, dayLoss: 0.02 };
  for (const [pre, b] of [['L2', V.L2], ['B2', V.B2], ['L1', V.L1], ['B1', V.B1]]) {
    for (const x of [2, 3, 4, 6, 8]) V[`${pre}h${x}`] = { ...b, heat: x / 100 };
    for (const x of [2, 3, 4, 6]) V[`${pre}gb${x}`] = { ...b, gb: { pct: x / 100, h: 12 } };
    for (const x of [3, 5]) for (const h of [6, 24]) V[`${pre}gb${x}p${h}`] = { ...b, gb: { pct: x / 100, h } };
    for (const x of [2, 3]) V[`${pre}d${x}`] = { ...b, maxDir: x };
    V[`${pre}bs`] = { ...b, btcShock: { h: 1, pct: 0.015 } }; V[`${pre}bs2`] = { ...b, btcShock: { h: 2, pct: 0.02 } };
    V[`${pre}bx`] = { ...b, btcExit: { h: 1, pct: 0.02, block: 4 } }; V[`${pre}bx3`] = { ...b, btcExit: { h: 2, pct: 0.03, block: 4 } };
    for (const x of [5, 8]) V[`${pre}gb${x}`] = { ...b, gb: { pct: x / 100, h: 12 } };
    V[`${pre}dc`] = { ...b, dayClose: true };
  }
  // Research 34 (23 Dec 2026): the live order of candidates (quality = agree + flow) vs. the seeded tie-break, on the protected settings
  V.P = { ...V.L1, gb: { pct: 0.03, h: 24 } }; V.PB = { ...V.B1, gb: { pct: 0.03, h: 24 } };
  V.PU = { ...V.r7bup, risk: 0.01, dayLoss: 0.02, gb: { pct: 0.03, h: 24 } };
  for (const [pre, b] of [['P', V.P], ['PB', V.PB], ['PU', V.PU]]) { V[`${pre}q`] = { ...b, qSort: true }; V[`${pre}v`] = { ...b, volSort: true }; }
  // ... and the open lab ideas (tp25: target 2.5R, n30: only the 30 most traded coins) on the protected live settings, seeded and in live order
  for (const [pre, b] of [['P', V.P], ['Pq', V.Pq]]) { V[`${pre}tp25`] = { ...b, tpR: 2.5 }; V[`${pre}n30`] = { ...b, vol: { n: 30 } }; }
  // Research 35: the same at 2% risk (day limit 4%, same 3%/24h guard), and the no-flow versions for the old sets d4, d5, d90 (N = n7t15)
  V.P2 = { ...V.P, risk: 0.02, dayLoss: 0.04 }; V.P2q = { ...V.Pq, risk: 0.02, dayLoss: 0.04 };
  V.Nq = { ...V.n7t15, risk: 0.01, dayLoss: 0.02, gb: { pct: 0.03, h: 24 }, qSort: true, noFlow: true };   // noFlow: also not for the order, since the long-history sets have flow files too (Research 79)
  V.N2q = { ...V.Nq, risk: 0.02, dayLoss: 0.04 };
  // ... and 2% risk with the guard scaled up (4/5/6% below the 24h high), since at 2% the 3% guard fires about twice as often
  for (const x of [4, 5, 6]) { V[`P2q${x}`] = { ...V.P2q, gb: { pct: x / 100, h: 24 } }; V[`N2q${x}`] = { ...V.N2q, gb: { pct: x / 100, h: 24 } }; }
  V.P2g4 = { ...V.P2, gb: { pct: 0.04, h: 24 } };   // seeded 2% with the 4% guard
  // Research 36 (23 Dec 2026): the chop rule of the lab book rej (BTC 4H 120-bar = 20-day efficiency ratio below 0.2 → half risk) on the
  // protected live base, in live order (Pq), seeded (P) and without flow data (Nq); neighbours er 0.15/0.25, no new entries (s), 10 days (60);
  // R0 only labels the choppy bars (same trades as the base; the output adds the trades opened while choppy)
  for (const [pre, b] of [['Pq', V.Pq], ['Nq', V.Nq], ['P', V.P]]) {
    V[`${pre}R`] = { ...b, regime: { tf: '4H', n: 120, er: 0.2, risk: 0.5 } };
    V[`${pre}R15`] = { ...b, regime: { tf: '4H', n: 120, er: 0.15, risk: 0.5 } };
    V[`${pre}R10`] = { ...b, regime: { tf: '4H', n: 120, er: 0.1, risk: 0.5 } };
    V[`${pre}R25`] = { ...b, regime: { tf: '4H', n: 120, er: 0.25, risk: 0.5 } };
    V[`${pre}Rs`] = { ...b, regime: { tf: '4H', n: 120, er: 0.2, skip: true } };
    V[`${pre}R60`] = { ...b, regime: { tf: '4H', n: 60, er: 0.2, risk: 0.5 } };
    V[`${pre}R0`] = { ...b, regime: { tf: '4H', n: 120, er: 0.2 } };
  }
  // brx25 and brup with the same protection and live order on the old sets without flow data (n7 = no flow)
  const prot = { risk: 0.01, dayLoss: 0.02, gb: { pct: 0.03, h: 24 }, qSort: true };
  V.NBq = { ...V.n7bxlftp25, ...prot }; V.NUq = { ...V.n7bup, ...prot };
  // Research 37: the live rules before the 22 Dec guard (2% risk, 4% day limit, no give-back guard), for the long-history sets
  V.N2u = { ...V.n7t15, risk: 0.02, dayLoss: 0.04, qSort: true };
  V.N1u = { ...V.n7t15, risk: 0.01, dayLoss: 0.02, qSort: true };   // ... and the live 1% risk without the guard: the guard's own effect
  // ... and is the half-risk book (rej) better because of the chop rule or only because half risk trips the 3% guard less often?
  V.Nh = { ...V.Nq, risk: 0.005 }; V.Nq4 = { ...V.Nq, gb: { pct: 0.04, h: 24 } }; V.Nq5 = { ...V.Nq, gb: { pct: 0.05, h: 24 } };
  // ... and the middle-band skip alone (brx, without brx25's lone-first order and 2.5R target), with its neighbours
  // 23 Dec 2026, the user's request: no daily loss limit. The live rules without it (D0), and the 3% guard with a 12-hour wait (12)
  for (const [pre, b] of [['Pq', V.Pq], ['Nq', V.Nq], ['P', V.P]]) {
    V[`${pre}D0`] = { ...b, dayLoss: 0 }; V[`${pre}12`] = { ...b, gb: { pct: 0.03, h: 12 } };
    V[`${pre}D012`] = { ...b, dayLoss: 0, gb: { pct: 0.03, h: 12 } }; V[`${pre}D0g0`] = { ...b, dayLoss: 0, gb: undefined };
    // Research 39: smaller risk while BTC is wilder than usual, on the live rules without the day limit
    const L = V[`${pre}D0`];
    V[`${pre}v24`] = { ...L, volTgt: { h: 24, n: 20, min: 0.5 } }; V[`${pre}v72`] = { ...L, volTgt: { h: 72, n: 20, min: 0.5 } };
    V[`${pre}v24m3`] = { ...L, volTgt: { h: 24, n: 20, min: 0.33 } }; V[`${pre}v72m3`] = { ...L, volTgt: { h: 72, n: 20, min: 0.33 } };
    V[`${pre}s24x2`] = { ...L, volTgt: { h: 24, n: 20, skip: 2, flat: true } }; V[`${pre}s24x15`] = { ...L, volTgt: { h: 24, n: 20, skip: 1.5, flat: true } };
    // a softer guard: after a 3% fall from the 24h high trade on at half / a quarter of the risk for 24 hours instead of a full stop
    V[`${pre}gs`] = { ...L, gb: { pct: 0.03, h: 24, risk: 0.5 } }; V[`${pre}gs25`] = { ...L, gb: { pct: 0.03, h: 24, risk: 0.25 } }; V[`${pre}gk`] = { ...L, gb: { pct: 0.03, h: 24, risk: 0.5, keep: true } };
    // the same total risk spread over more, smaller positions; the live learning memory; no entry into a coin that already ran x in 24h
    V[`${pre}w10`] = { ...L, maxOpen: 10, risk: 0.005, eqFilter: { n: 20, open: 6 } }; V[`${pre}w20`] = { ...L, maxOpen: 20, risk: 0.0025, eqFilter: { n: 40, open: 12 } };
    V[`${pre}lrn`] = { ...L, learn: { weak: true } };
    V[`${pre}lr10`] = { ...L, learn: { weak: true, min: 10, win: 40, bad: -0.25 } }; V[`${pre}lr20`] = { ...L, learn: { weak: true, min: 20, win: 40, bad: -0.25 } }; V[`${pre}lr40`] = { ...L, learn: { weak: true, min: 40, win: 80, bad: -0.2 } };
    // the other learned rules switched off one at a time: half risk after two full stops, 6 hours on a stopped coin + direction, 3 positions after a losing run
    const noStop = { stopRuleH: 0, ...(L.flow ? { flow: { ...L.flow, stopH: 0 } } : {}) };
    V[`${pre}nrh`] = { ...L, riskHalf: false }; V[`${pre}nst`] = { ...L, ...noStop }; V[`${pre}neq`] = { ...L, eqFilter: undefined }; V[`${pre}nl`] = { ...L, riskHalf: false, eqFilter: undefined, ...noStop };
    V[`${pre}c5`] = { ...L, d24Max: 0.05 }; V[`${pre}c10`] = { ...L, d24Max: 0.10 };
    // lessons from the losers, one at a time and together
    V[`${pre}xs`] = { ...L, d24S: 0.2 }; V[`${pre}xs15`] = { ...L, d24S: 0.15 }; V[`${pre}xs30`] = { ...L, d24S: 0.3 };
    V[`${pre}lv`] = { ...L, longVol: 0.5 }; V[`${pre}lv33`] = { ...L, longVol: 1 / 3 }; V[`${pre}lb`] = { ...L, longBr: 0.2 }; V[`${pre}lh`] = { ...L, longX: 0.5 }; V[`${pre}l0`] = { ...L, noLong: true };
    V[`${pre}A`] = { ...L, d24S: 0.2, longVol: 0.5 }; V[`${pre}B`] = { ...L, d24S: 0.2, longVol: 0.5, longBr: 0.2 }; V[`${pre}C`] = { ...L, d24S: 0.2, longX: 0.5 };
    V[`${pre}Aw`] = { ...V[`${pre}A`], maxOpen: 20, risk: 0.0025, eqFilter: { n: 40, open: 12 } }; V[`${pre}Bw`] = { ...V[`${pre}B`], maxOpen: 20, risk: 0.0025, eqFilter: { n: 40, open: 12 } };
  }
  // after the 27 untouched periods: SHORT signals only with more, smaller positions; LONG only for comparison
  for (const pre of ['Pq', 'Nq', 'P']) {
    const L = V[`${pre}D0`], small = (n, r) => ({ maxOpen: n, risk: r, eqFilter: { n: n * 2, open: Math.round(n * 0.6) } });
    V[`${pre}s20`] = { ...L, noLong: true, ...small(20, 0.0025) }; V[`${pre}s10`] = { ...L, noLong: true, ...small(10, 0.005) };
    V[`${pre}s20r`] = { ...L, noLong: true, ...small(20, 0.005) }; V[`${pre}o0`] = { ...L, noShort: true };
    // ... its neighbours: 15 and 30 positions, no guard, a 12-hour guard wait, the weak-setup lessons on, no SHORT after a 20% fall in 24h
    const s20 = V[`${pre}s20`]; V[`${pre}s15`] = { ...L, noLong: true, ...small(15, 0.00333) }; V[`${pre}s30`] = { ...L, noLong: true, ...small(30, 0.00167) };
    V[`${pre}s20g0`] = { ...s20, gb: undefined }; V[`${pre}s20h12`] = { ...s20, gb: { pct: 0.03, h: 12 } }; V[`${pre}s20lr`] = { ...s20, learn: { weak: true } }; V[`${pre}s20xs`] = { ...s20, d24S: 0.2 };
    // Research 40: fewer, longer SHORT trades (fees and slippage are a large share): wider target and trail, longer wait on a coin, 4/4 charts only,
    // new positions only on the hour / at 4H closes
    const x40 = { tp25: { tpR: 2.5 }, tp3: { tpR: 3 }, t2: { trailAtr: 2 }, t25: { trailAtr: 2.5 }, slow: { tpR: 3, trailAtr: 2.5 }, c2: { coolMin: 120 }, c8: { coolMin: 480 }, a4: { minAgree: 4 }, e1: { entryH: 1 }, e4: { entryH: 4 } };
    for (const k in x40) V[`${pre}s20${k}`] = { ...s20, ...x40[k] };
    // Research 45: the entry settings were chosen when the bot also traded LONG; the same settings one by one on SHORT only. 55% of the SHORTs hit the 4% stop cap
    const x45 = { cap3: { stopCap: 0.03 }, cap6: { stopCap: 0.06 }, cap8: { stopCap: 0.08 }, cap12: { stopCap: 0.12 }, sx4: { stopMaxAtr: 4, stopCap: 0.08 }, sm16: { stopMinAtr: 1.6 },
      rm15: { roomR: 1.5 }, rm25: { roomR: 2.5 }, mb30: { mom: { bars: 30, min: 0 } }, mb90: { mom: { bars: 90, min: 0 } }, fr0: { fundMax: 0 } };
    for (const k in x45) V[`${pre}s20${k}`] = { ...s20, ...x45[k] };
    for (const n of [100, 75, 60, 40, 30]) V[`${pre}s20n${n}`] = { ...s20, vol: { n } };   // Research 46: only the n most traded coins (150-coin sets bn/x…, as live)
    // Research 47: SHORT where the crowd is long (long/short account ratio): ls33/50/67 = skip the coins below that place, lsw = risk 0.5 / 1 / 1.5 by thirds,
    // lsx = skip the lowest third and 1.5x on the highest, la12/15/20 = fixed ratio, lag = yesterday's ratio, Ls33 = LONG too, only where the crowd is short
    const x47 = { ls33: { min: 1 / 3 }, ls50: { min: 0.5 }, ls67: { min: 2 / 3 }, lsw: { w: [0.5, 1, 1.5] }, lsx: { min: 1 / 3, w: [1, 1, 1.5] }, la12: { abs: 1.2 }, la15: { abs: 1.5 }, la20: { abs: 2 }, lag: { min: 0.5, lagH: 24 } };
    for (const k in x47) V[`${pre}s20${k}`] = { ...s20, ls: x47[k] };
    V[`${pre}Ls33`] = { ...s20, noLong: false, ls: { longMax: 1 / 3 } }; V[`${pre}Ls50`] = { ...s20, noLong: false, ls: { min: 0.5, longMax: 1 / 3 } };
    // Research 48: SHORT only while futures takers are net sellers (hours h, ratio below max); w = risk by the ratio, x = more risk on the fewer trades
    const x48 = { tk95: { h: 4, max: 0.95 }, tk90: { h: 4, max: 0.9 }, tk100: { h: 4, max: 1 }, tk95a: { h: 1, max: 0.95 }, tk95b: { h: 12, max: 0.95 }, tkw: { h: 4, w: [1.6, 1.2, 0.5] }, tk95r: { h: 4, max: 0.95, x: 1.8 } };
    for (const k in x48) V[`${pre}s20${k}`] = { ...s20, tk: x48[k] };
    // Research 53: SHORT signals (70% of the risk) + breakouts in the market's own direction (5 x 0.35%) in one account
    const gs = { ...s20, gb: { pct: 0.03, h: 24, risk: 0.5 } }, dc = { n: 60, a: 2.5, top: 30, mo: 5, risk: 0.0035, maxStop: 0.15, mkt: { n: 120, med: true } }, two = (x = {}, rs = 0.7) => ({ ...gs, risk: s20.risk * rs, dc: { ...dc, ...x } });
    V[`${pre}P1`] = two(); V[`${pre}P2`] = two({ keep: true }); V[`${pre}P3`] = two({ keep: true, full: true }); V[`${pre}PF`] = two({ keep: true, mkt: { n: 90 } });
    V[`${pre}P5`] = two({ keep: true, risk: 0.005 }, 0.5); V[`${pre}P0`] = two({ keep: true, mkt: null });
    const own = (x = {}, pct = 0.021, rs = 0.7) => ({ ...two({ keep: true, full: true, ...x }, rs), gb: { pct, h: 24, risk: 0.5, own: true } });
    V[`${pre}PD`] = { ...s20, gb: null, noShort: true, noLong: true, dc: { ...dc, risk: 0.01, keep: true, full: true } };
    V[`${pre}P6`] = own(); V[`${pre}P7`] = own({}, 0.03); V[`${pre}PF6`] = own({ mkt: { n: 90 } }); V[`${pre}P6b`] = own({ a: 3 });
    // Research 52 (user: the bot should keep trading): after the guard's trigger go on with smaller positions instead of a pause (c = closes all, k = keeps the open ones)
    for (const [k, g] of [['gs', { risk: 0.5 }], ['gs25', { risk: 0.25 }], ['gk', { risk: 0.5, keep: true }], ['gk25', { risk: 0.25, keep: true }], ['gc', { h: 0 }]]) V[`${pre}s20${k}`] = { ...s20, gb: { pct: 0.03, h: 24, ...g } };
    // Research 50: both weak signs at once, only as a split of the same total risk (no trade is skipped)
    for (const [k, h] of [['r0', false], ['r3', [3, 3]], ['r4', [4, 3]]]) V[`${pre}s20gs${k}`] = { ...V[`${pre}s20gs`], riskHalf: h };   // Research 64: the half-risk rule after two full stops
    // Research 78: every check m minutes late · the live bot's own selection · the exit settings again, since the half at +1R is booked where it belongs
    for (const m of [5, 10, 14]) V[`${pre}s20gsL${m}`] = { ...V[`${pre}s20gs`], late: m };
    for (const n of [100, 75, 60, 45, 30]) V[`${pre}s20gsu${n}`] = { ...V[`${pre}s20gs`], vol: { n } };   // Research 98: signal trades only in the n coins with the largest 24-hour volume
    for (const m of [5, 10]) { V[`${pre}s20gsu60L${m}`] = { ...V[`${pre}s20gsu60`], late: m }; V[`${pre}s20gsu60L${m}c`] = { ...V[`${pre}s20gsu60L${m}`], conf: true }; }   // Research 119
    V[`${pre}s20gsu60d30`] = { ...V[`${pre}s20gs`], vol: { n: 60, d: 30 } };   // Research 99: … with the largest volume of the last 30 days
    for (const [k, h] of [['h0', [0]], ['h01', [0, 1]], ['h230', [23, 0]], ['h12', [12]]]) V[`${pre}s20gsu60${k}`] = { ...V[`${pre}s20gsu60`], blockHours: h };   // Research 101: the lab's h0 and tp25 on the live rules
    for (const [k, r] of [['tp225', 2.25], ['tp25', 2.5], ['tp275', 2.75]]) V[`${pre}s20gsu60${k}`] = { ...V[`${pre}s20gsu60`], tpR: r };
    {   // Research 102: the other lab books on the live rules: breadth of the market (bx, bu), half size while BTC goes nowhere (rj), money flow of at least 1 (f1)
      const u = V[`${pre}s20gsu60`], up = brLb => ({ brSkip: [0.05, 0.2], brTrend: 'up', brLb }), rg = er => ({ regime: { tf: '4H', n: 120, er, risk: 0.5 } });
      const x = { bx: { brSkip: [0.05, 0.2] }, bx15: { brSkip: [0.05, 0.15] }, bx25: { brSkip: [0.05, 0.25] }, bu: up(4), bu3: up(3), bu5: up(5), rj: rg(0.2), rj15: rg(0.15), rj25: rg(0.25), ...(u.flow && { f1: { flow: { ...u.flow, min: 1 } } }) };
      for (const k in x) V[`${pre}s20gsu60${k}`] = { ...u, ...x[k] };
    }
    for (const m of [5, 30, 60]) V[`${pre}s20gsT${m}`] = { ...V[`${pre}s20gs`], step: m };   // Research 87
    for (const [k, o] of [['S', { score: true }], ['M', { max: 12 }], ['SM', { score: true, max: 12 }]]) V[`${pre}s20gs${k}`] = { ...V[`${pre}s20gs`], sel: o };
    for (const [k, o] of [['tp2', { tpR: 2 }], ['tp25', { tpR: 2.5 }], ['tp4', { tpR: 4 }], ['tp0', { tpR: 99 }], ['pf0', { partialFrac: 0 }], ['pf3', { partialFrac: 1 / 3 }], ['tr1', { trailAtr: 1 }], ['tr2', { trailAtr: 2 }], ['tr25', { trailAtr: 2.5 }]]) V[`${pre}s20gs${k}`] = { ...V[`${pre}s20gs`], ...o };
    // Research 79: the money-flow rule with the live bot's 30-minute window (m30, since then the same as Pqs20gs), with the last full hour (m60; in the folder r79
    // this was called s20gs), each part left out (x…), and the bot without the rule and its data (nf)
    if (pre === 'Pq') { const f = V.Pqs20gs.flow; for (const m of [30, 60]) V[`Pqs20gsm${m}`] = { ...V.Pqs20gs, flow: { ...f, m } }; for (const k of ['tk', 'bn', 'oi', 'fr']) V[`Pqs20gsx${k}`] = { ...V.Pqs20gs, flow: { ...f, m: 30, skip: k } }; V.Pqs20gsbi = { ...V.Pqs20gs, flow: { ...f, inv: 'bn' } }; }   // bi: Research 84, the Binance spot buy share counts against the trade
    if (pre === 'Nq') V.Pqs20gsnf = V.Nqs20gs;
    // Research 85: the funding rate as the exchange showed it at that moment (frL; frS: for the filter only), and no funding filter at all (fr0)
    { const g = V[`${pre}s20gs`]; V[`${pre}s20gsfrL`] = { ...g, fr: 'shown', flow: g.flow && { ...g.flow, fr: 'shown' } }; V[`${pre}s20gsfrS`] = { ...g, fr: 'shown' }; V[`${pre}s20gsfr0`] = { ...g, fundMax: undefined }; }
    // Research 80 (audit): extra cost each way in basis points · a limit order is only filled when the price goes 3 bp through it · neighbours of the live settings
    for (const c of [5, 10, 20]) V[`${pre}s20gsc${c}`] = { ...V[`${pre}s20gs`], xc: c / 1e4 };
    const g = V[`${pre}s20gs`], x80 = { n15: small(15, 0.00333), n30: small(30, 0.00167), g25: { gb: { ...g.gb, pct: 0.025 } }, g35: { gb: { ...g.gb, pct: 0.035 } }, cap3: { stopCap: 0.03 }, cap5: { stopCap: 0.05 }, b15: { coolMin: 15 }, b60: { coolMin: 60 }, m48: { mom: { bars: 48, min: 0 } }, m72: { mom: { bars: 72, min: 0 } }, eq0: { eqFilter: undefined }, thr: { thr: 3e-4 } };
    for (const k in x80) V[`${pre}s20gs${k}`] = { ...g, ...x80[k] };
    for (const m of ['C', 'Z', 'B']) for (let i = 1; i <= 20; i++) V[`${pre}s20gs${m}${i}`] = { ...V[`${pre}s20gs`], rnd: { mode: m, seed: i, key: `${pre}s20gs` } };   // Research 68
    for (const m of ['C', 'Z', 'B']) for (let i = 1; i <= 20; i++) V[`${pre}s20gsu60${m}${i}`] = { ...V[`${pre}s20gsu60`], rnd: { mode: m, seed: i, key: `${pre}s20gsu60` } };   // Research 108: … with the live list (C, B: a random coin of the 60)
    V[`${pre}s20gsu60ls`] = { ...V[`${pre}s20gsu60`], noLong: false };   // … and with the LONG side, as the lab book w20 but with the live list
    V[`${pre}s20cw`] = { ...s20, ls: { w: [0.5, 1, 1.5] }, tk: { h: 4, w: [1.6, 1.2, 0.5], x: 0.94 } };
    V[`${pre}s20cwl`] = { ...s20, ls: { w: [0.7, 1, 1.3] }, tk: { h: 4, w: [1.3, 1.1, 0.75] } };
    V[`${pre}s20cw12`] = { ...s20, ls: { w: [0.5, 1, 1.5] }, tk: { h: 12, w: [1.6, 1.2, 0.5], x: 0.94 } };
    for (const [k, n, d] of [['v20', 20, 10], ['v40', 40, 10], ['v50', 50, 10], ['v30', 30, 10], ['v45', 45, 10], ['v60', 60, 10], ['v60l', 60, 20], ['v75', 75, 10], ['v100', 100, 10]]) V[`${pre}s20${k}`] = { ...s20, vol: { n, d } };   // Research 49
    // Research 41: the market's 20-day direction (m = BTC, d = the median coin; 0, 5, 10 = threshold in %): S = no SHORT while it is up, L = LONG too while it is up
    for (const [k, med] of [['m', false], ['d', true]]) for (const th of [0, 5, 10]) {
      const mk = { n: 120, th: th / 100, med };
      V[`${pre}S${k}${th}`] = { ...s20, shortMkt: mk }; V[`${pre}L${k}${th}`] = { ...s20, noLong: false, longMkt: mk }; V[`${pre}SL${k}${th}`] = { ...s20, noLong: false, longMkt: mk, shortMkt: mk };
    }
  }
  // the signal side of the live bot with the numbers of lib/config.js (canliN: without money flow): scripts/test/eslik.mjs compares its trades with the real engine's
  for (const [k, pre] of [['canli', 'Pq'], ['canliN', 'Nq']]) V[k] = { ...V[`${pre}s20`], ...C.MAIN_S, risk: C.RISK, maxOpen: C.MAX_OPEN, eqFilter: C.EQ_FILTER, noLong: !!C.NO_LONG, gb: C.GIVEBACK ? { ...C.GIVEBACK, own: true } : undefined, ...(C.TOP_VOL ? { vol: { n: C.TOP_VOL } } : {}) };
  // … and the way its checks really run, for its own days (scripts/signals-live.mjs): LATE minutes after the candles closed (0, 5, 10), at most 12 money-flow lookups, coins from $1M
  // a day; 5: with OKX's rows of five minutes
  for (const k of ['canli', 'canliN']) V[`${k}L`] = { ...V[k], late: +(process.env.LATE || 0), sel: { max: 12 }, vol: { min: C.MIN_VOL_USD, ...(C.TOP_VOL ? { n: C.TOP_VOL } : {}) } };
  V.canliL5 = { ...V.canliL, flow: { ...V.canliL.flow, m: 5 } };
  V.NXq = { ...V.Nq, brSkip: [0.05, 0.2] }; V.NXq4 = { ...V.Nq, brSkip: [0.04, 0.2] }; V.NXq25 = { ...V.Nq, brSkip: [0.05, 0.25] }; V.NXq15 = { ...V.Nq, brSkip: [0.05, 0.15] };
  Object.assign(VARIANTS, V);
}

const all = data[(COINS.includes('BTC') ? 'BTC' : COINS[0]) + '15m'];
const to = all[all.length - 1].t + TFMS['15m'] - (+(process.env.OFFSET || 0)) * 864e5;
const days = +(process.env.DAYS || 28);
const start = to - days * 864e5;
const list = process.argv[3] === '--list', names = list ? [] : process.argv.slice(3).length ? process.argv.slice(3) : Object.keys(VARIANTS);
if (list) console.log(JSON.stringify(VARIANTS));   // for scripts/test/saat.mjs
const half = (start + to) / 2;
console.log(`test: ${new Date(start).toISOString().slice(0, 16)} → ${new Date(to).toISOString().slice(0, 16)} (${days} gün), ${COINS.length} coin, en fazla ${MAXO} açık pozisyon`);
console.log('variant'.padEnd(13), 'işlem kazanç%  K/Z%   maxDD   PF   ortR   longR shortR  komis değiş(R) | 1.yarı K/Z% 2.yarı K/Z%  kötü gün%');
for (const n of names) {
  const S = VARIANTS[n];
  // NOHALF=1 skips the two half-period runs (3x faster; Research 23 window runs only need the whole period)
  const r = run(S, { from: start, to }), skip = { pnlPct: '-' };
  const a = process.env.NOHALF ? skip : run(S, { from: start, to: half }), b = process.env.NOHALF ? skip : run(S, { from: half, to });
  console.log(n.padEnd(13), String(r.trades).padStart(5), String(r.win).padStart(6), String(r.pnlPct).padStart(7), String(r.maxDD).padStart(6), String(r.pf).padStart(6), String(r.avgR).padStart(7), String(r.longR).padStart(6), String(r.shortR).padStart(6), String(r.fees).padStart(6), `${r.swaps}(${r.swapR})`.padStart(9), '|', String(a.pnlPct).padStart(9), String(b.pnlPct).padStart(10), String(r.worstDay).padStart(7), S.regime ? `| yatay ${r.chopN} işlem ${r.chopR}R (ort ${r.chopN ? (r.chopR / r.chopN).toFixed(2) : '-'}) · diğer ${r.trades - r.chopN} işlem ${+(r.avgR * r.trades - r.chopR).toFixed(1)}R` : '');
  if (process.env.EQOUT) fs.writeFileSync(`${process.env.EQOUT}_${n}.json`, JSON.stringify(r.eqs));   // Research 35: hourly equity, for scripts/combine-eq.mjs
  if (process.env.DUMP === n) fs.writeFileSync(process.env.DUMPTO || `${dir}/../trades_${dir.replace(/\/$/, "").split("/").pop()}_${n}.json`, JSON.stringify(r.list, null, 1));
}
