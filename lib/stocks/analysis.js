// Stock analysis on daily candles: trend, momentum, money flow, levels, setup and a 0-100 score.
// Shared by the live stock bot (lib/stocks/engine.js) and the backtest (scripts/stock-backtest.mjs).
// Long only. Nothing here predicts the future: the "trigger" is the price that would turn the chart up.
import { atr, rsi } from '../indicators.js';

export const sma = (a, p, end = a.length) => {
  if (end < p) return null;
  let s = 0; for (let i = end - p; i < end; i++) s += a[i];
  return s / p;
};
const maxH = (k, from, to) => { let m = -Infinity; for (let i = Math.max(0, from); i < to; i++) m = Math.max(m, k[i].h); return m; };
const minL = (k, from, to) => { let m = Infinity; for (let i = Math.max(0, from); i < to; i++) m = Math.min(m, k[i].l); return m; };

// Chaikin money flow: where the close sits in the day's range, weighted by volume (+1 = closes at the highs on volume)
export function cmf(k, p = 20, end = k.length) {
  let mv = 0, vv = 0;
  for (let i = Math.max(0, end - p); i < end; i++) {
    const { h, l, c, v } = k[i], r = h - l;
    if (r > 0 && v) { mv += ((c - l) - (h - c)) / r * v; vv += v; }
  }
  return vv ? mv / vv : 0;
}
// Net money in or out over p days: traded value on up days minus traded value on down days (currency units)
export function netFlow(k, p = 20, end = k.length) {
  let s = 0;
  for (let i = Math.max(1, end - p); i < end; i++) s += Math.sign(k[i].c - k[i - 1].c) * k[i].c * (k[i].v || 0);
  return s;
}
// On-balance volume change over p days, as a share of the traded volume in those days (-1..+1)
export function obvTrend(k, p = 20, end = k.length) {
  let o = 0, vv = 0;
  for (let i = Math.max(1, end - p); i < end; i++) { o += Math.sign(k[i].c - k[i - 1].c) * (k[i].v || 0); vv += k[i].v || 0; }
  return vv ? o / vv : 0;
}

// k: daily candles oldest first (closed days; the last one may be today's running candle when end = k.length).
// idx: the market index candles (XU100 / S&P 500) for relative strength. end: analyse as of k[end-1].
export function analyze(k, idx = null, end = k.length) {
  if (end < 210) return null;
  const c = k.slice(0, end).map(x => x.c), n = end - 1, px = c[n];
  const s50 = sma(c, 50), s200 = sma(c, 200), s50p = sma(c, 50, end - 10), s200p = sma(c, 200, end - 20);
  const a20 = atr(k.slice(end - 60, end), 20);
  const hi55 = maxH(k, end - 56, end - 1), hi20 = maxH(k, end - 21, end - 1), lo20 = minL(k, end - 21, end - 1);
  const hi250 = maxH(k, end - 250, end), lo250 = minL(k, end - 250, end);
  const ret = d => (end > d ? px / c[n - d] - 1 : 0);
  let rs = null;
  if (idx) {
    const t = k[n].t; let j = idx.length - 1; while (j > 0 && idx[j].t > t) j--;
    if (j > 126) rs = ret(126) - (idx[j].c / idx[j - 126].c - 1);
  }
  const R = rsi(c.slice(-100))[Math.min(99, c.length - 1)];
  const flow = { cmf: cmf(k, 20, end), obv: obvTrend(k, 20, end), net20: netFlow(k, 20, end), net60: netFlow(k, 60, end) };
  const v20 = sma(k.slice(0, end).map(x => x.v || 0), 20), v60 = sma(k.slice(0, end).map(x => x.v || 0), 60);
  flow.volRatio = v60 ? v20 / v60 : 1;

  // setup: what the chart is doing now, and the price that would turn it up
  const up = px > s50 && s50 > s200 && s50 >= s50p;
  const down = px < s200 && s50 < s200;
  let setup, trigger = null, why;
  if (up && px > hi55) { setup = 'breakout'; why = `55 günlük zirve (${hi55.toFixed(2)}) kırıldı`; }
  else if (up && px - s50 < 1.2 * a20) { setup = 'pullback'; trigger = hi20; why = 'yükseliş trendinde 50 günlük ortalamaya geri çekilme'; }
  else if (up) { setup = 'uptrend'; trigger = hi55; why = 'yükseliş trendi (fiyat > 50g > 200g ortalama)'; }
  else if (down) { setup = 'downtrend'; trigger = Math.max(s50, hi20); why = 'düşüş trendi (fiyat 200 günlük ortalamanın altında)'; }
  else if (flow.cmf > 0.05 && flow.obv > 0 && Math.abs(px / s50 - 1) < 0.06) { setup = 'accumulation'; trigger = hi55; why = 'yatay seyirde para girişi (birikim)'; }
  else { setup = 'range'; trigger = hi55; why = 'yatay / kararsız'; }

  // score 0-100 (charts and money flow only; fundamentals and news are added live)
  let tech = 0;
  if (px > s200) tech += 10; if (s50 > s200) tech += 8; if (s200 >= s200p) tech += 5; if (px > s50) tech += 7;
  const mom = (ret(126) > 0 ? 8 : 0) + (ret(63) > 0 ? 6 : 0) + (rs != null ? (rs > 0.05 ? 11 : rs > 0 ? 6 : 0) : 5);
  const mf = (flow.cmf > 0.1 ? 10 : flow.cmf > 0 ? 6 : 0) + (flow.obv > 0.1 ? 8 : flow.obv > 0 ? 4 : 0) + (flow.volRatio > 1.15 && ret(20) > 0 ? 7 : flow.volRatio > 1 ? 3 : 0);
  return {
    px, s50, s200, atr: a20, hi55, hi20, lo20, hi250, lo250, rsi: R, rs,
    r20: ret(20), r63: ret(63), r126: ret(126), r250: ret(250),
    fromHigh: px / hi250 - 1, flow, setup, trigger, why,
    tech, mom, mf, score: tech + mom + mf, // 0-80 here
  };
}

// Market regime from the index: risk-on when the index is above its 200-day average and that average is rising.
export function regime(idx, end = idx.length) {
  if (end < 220) return { on: true, why: 'veri yok' };
  const c = idx.slice(0, end).map(x => x.c), px = c[end - 1], s200 = sma(c, 200), s200p = sma(c, 200, end - 20), s50 = sma(c, 50);
  const on = px > s200 || (px > s50 && s50 > s200);
  return { on, px, s50, s200, rising: s200 >= s200p, why: on ? 'endeks 200 günlük ortalamanın üstünde' : 'endeks 200 günlük ortalamanın altında · yeni alım yok' };
}

// Entry rule (S = strategy knobs). Returns null or { stop, why }.
export function entrySignal(a, S) {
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
export function exitCheck(p, c, a, S) {
  if (c.l <= p.stop) return { price: Math.min(c.o, p.stop), why: 'zarar durdur' };
  p.best = Math.max(p.best, c.c);
  const trail = p.best - S.trailAtr * p.atr;
  if (trail > p.stop) p.stop = trail;
  if (S.exitSma50 && a && c.c < a.s50) return { price: c.c, why: '50 günlük ortalamanın altında kapanış' };
  return null;
}
