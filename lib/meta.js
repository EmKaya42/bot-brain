// Research 39 (23 Dec 2026, the user's request: "learn from the losses"): what a signal looks like at the moment it appears.
// Used by the backtest scripts only: models trained on these features could not tell the losers in periods they had not seen (NOTLAR.md, Araştırma 39).
// Everything is known at entry time (closed candles only). d* features are oriented: positive = in the trade's direction.
import { atr } from './indicators.js';

const ret = (k, n) => k && k.length > n && k[k.length - 1 - n].c > 0 ? k[k.length - 1].c / k[k.length - 1 - n].c - 1 : null;
const logRets = (k, n) => { const x = (k || []).slice(-(n + 1)), out = []; for (let i = 1; i < x.length; i++) if (x[i - 1].c > 0) out.push(Math.log(x[i].c / x[i - 1].c)); return out; };
const sd = a => { if (a.length < 2) return null; const m = a.reduce((s, x) => s + x, 0) / a.length; return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
// efficiency ratio: |net move| / sum of |moves| over the last n closes
const effRatio = (k, n) => { if (!k || k.length < n + 1) return null; const x = k.slice(-(n + 1)); let path = 0; for (let i = 1; i < x.length; i++) path += Math.abs(x[i].c - x[i - 1].c); return path ? Math.abs(x[n].c - x[0].c) / path : null; };
const extOf = (k, price, d, a) => { if (!k || k.length < 21 || !a) return null; let e = k[0].c; const m = 2 / 21; for (const c of k) e = c.c * m + e * (1 - m); return d * (price - e) / a; };

// BTC part, the same for every coin at one moment (cache it per check). b1, b4: BTC 1H and 4H candles (150 closed candles are enough)
export function btcState(b1, b4) {
  const s1 = sd(logRets(b1, 24)), s4 = sd(logRets(b4, 120));
  return { r4: ret(b1, 4), r24: ret(b1, 24), r72: ret(b1, 72), r10d: ret(b4, 60), er: effRatio(b4, 120), vr: s1 != null && s4 ? s1 / (s4 / 2) : null };
}

// k15, k1, k4: the coin's closed 15m / 1H / 4H candles · vol24, volAvg: 24h $ volume and its average day · vrank: volume rank (0 = most traded)
export function metaFeatures({ dir, price, agree, brS, brO, brD, stopDist, k15, k1, k4, btc, vol24, volAvg, vrank, nCoins, funding, fng, now }) {
  const d = dir === 'LONG' ? 1 : -1, k1c = (k1 || []).slice(-60), a1 = k1c.length > 15 ? atr(k1c, 14) : null, k15c = (k15 || []).slice(-60);
  const r24 = ret(k1, 24), r4 = ret(k1, 4), r10 = ret(k4, 60), x4 = (k4 || []).slice(-60);
  const hi = x4.length ? Math.max(...x4.map(c => c.h)) : null, lo = x4.length ? Math.min(...x4.map(c => c.l)) : null;
  const o = v => v == null ? null : d * v, h = now == null ? null : new Date(now).getUTCHours();
  return {
    long: d > 0 ? 1 : 0, a4: agree >= 4 ? 1 : 0, brS, brO, brD: brD ?? null,
    dB4: o(btc?.r4), dB24: o(btc?.r24), dB72: o(btc?.r72), dB10: o(btc?.r10d), bEr: btc?.er ?? null, bVr: btc?.vr ?? null,
    d4a: r4 != null && a1 ? o(r4) / (a1 / price) : null, d24: o(r24), d10: o(r10), rs24: r24 != null && btc?.r24 != null ? d * (r24 - btc.r24) : null,
    stop: stopDist / price, atrp: a1 ? a1 / price : null, x1: extOf(k1c, price, d, a1), x15: k15c.length > 20 ? extOf(k15c, price, d, atr(k15c, 14)) : null,
    lv: vol24 > 0 ? Math.log10(vol24) : null, vrk: vrank == null ? null : vrank / (nCoins || 1), rv: volAvg ? vol24 / volAvg : null,
    fu: funding == null ? null : d * funding * 1e4, fg: fng ?? null, dfg: fng == null ? null : d * (fng - 50) / 50,
    rng: hi > lo ? (d > 0 ? (price - lo) / (hi - lo) : (hi - price) / (hi - lo)) : null,   // 1 = at the 10-day extreme in the trade's direction
    hs: h == null ? null : Math.sin(h / 24 * 2 * Math.PI), hc: h == null ? null : Math.cos(h / 24 * 2 * Math.PI),
    young: (k4 || []).length < 150 ? 1 : 0,   // listed less than ~25 days ago
  };
}

// Volatility of the last h hours against its own normal level: s = standard deviation of the last h hourly log returns, ref = the median of that
// measure over the last n days. k1: closed 1H candles, at least n*24 + h + 1 for the full reference. Published idea: Moreira & Muir 2017
// ("Volatility-Managed Portfolios"); for crypto momentum Grobys et al. 2025. The caller only ever makes positions SMALLER with it.
export function volState(k1, { h = 24, n = 20 } = {}) {
  const lr = logRets(k1, n * 24 + h); if (lr.length < h * 3) return null;
  let a = 0, b = 0; const sds = [];
  for (let i = 0; i < lr.length; i++) {
    a += lr[i]; b += lr[i] * lr[i]; if (i >= h) { a -= lr[i - h]; b -= lr[i - h] * lr[i - h]; }
    if (i >= h - 1) sds.push(Math.sqrt(Math.max(0, (b - a * a / h) / (h - 1))));
  }
  const s = sds[sds.length - 1], ref = [...sds].sort((x, y) => x - y)[sds.length >> 1];
  return ref > 0 ? { s, ref, x: s / ref } : null;
}
// share of the normal risk to use: 1 while calm or normal, down to `min` when the market is wild; 0 = no new entry (beyond `skip` times normal)
export const volFactor = (st, { min = 0.5, skip = 0, flat = false } = {}) => !st ? 1 : skip && st.x > skip ? 0 : flat ? 1 : Math.max(min, Math.min(1, 1 / st.x));
