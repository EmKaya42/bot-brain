export function ema(a, p) {
  const k = 2 / (p + 1), out = new Array(a.length);
  let e = a[0];
  for (let i = 0; i < a.length; i++) { e = i ? a[i] * k + e * (1 - k) : a[0]; out[i] = e; }
  return out;
}
export function rsi(c, p = 14) {
  const out = new Array(c.length).fill(50);
  let g = 0, l = 0;
  for (let i = 1; i <= p && i < c.length; i++) { const d = c[i] - c[i - 1]; d > 0 ? (g += d) : (l -= d); }
  g /= p; l /= p;
  for (let i = p + 1; i < c.length; i++) {
    const d = c[i] - c[i - 1];
    g = (g * (p - 1) + Math.max(d, 0)) / p;
    l = (l * (p - 1) + Math.max(-d, 0)) / p;
    out[i] = l ? 100 - 100 / (1 + g / l) : g ? 100 : 50;      // a price that never moved is in the middle
  }
  return out;
}
export function macd(c) {
  const e12 = ema(c, 12), e26 = ema(c, 26);
  const line = c.map((_, i) => e12[i] - e26[i]);
  const sig = ema(line, 9);
  return { line, sig, hist: line.map((v, i) => v - sig[i]) };
}
export function atr(k, p = 14) {
  let a = 0;
  for (let i = 1; i < k.length; i++) {
    const tr = Math.max(k[i].h - k[i].l, Math.abs(k[i].h - k[i - 1].c), Math.abs(k[i].l - k[i - 1].c));
    a = i <= p ? a + tr / p : (a * (p - 1) + tr) / p;
  }
  return a;
}

// Read one chart (closed candles, oldest first) and vote LONG / SHORT / NEUTRAL.
export function readChart(k) {
  if (k.length < 60) return { vote: 'NEUTRAL', score: 0, rsi: 50, notes: ['not enough candles'] };
  const c = k.map(x => x.c), n = c.length - 1;
  const e20 = ema(c, 20), e50 = ema(c, 50), r = rsi(c), m = macd(c);
  let score = 0; const notes = [];
  if (c[n] > e20[n] && e20[n] > e50[n]) { score += 1; notes.push('fiyat>EMA20>EMA50'); }
  else if (c[n] < e20[n] && e20[n] < e50[n]) { score -= 1; notes.push('fiyat<EMA20<EMA50'); }
  const slope = (e50[n] - e50[n - 5]) / e50[n - 5];
  if (slope > 0.0005) score += 0.5; else if (slope < -0.0005) score -= 0.5;
  const h = m.hist[n], hp = m.hist[n - 1];
  if (h > 0 && h >= hp) { score += 1; notes.push('MACD yükseliyor'); }
  else if (h < 0 && h <= hp) { score -= 1; notes.push('MACD düşüyor'); }
  const R = r[n];
  if (R >= 52 && R <= 72) score += 1; else if (R <= 48 && R >= 28) score -= 1;
  if (R > 78) { score -= 0.5; notes.push('RSI aşırı alım'); } else if (R < 22) { score += 0.5; notes.push('RSI aşırı satım'); }
  const avgV = k.slice(n - 20, n).reduce((a, x) => a + x.v, 0) / 20;
  if (k[n].v > avgV * 1.3) { score += k[n].c >= k[n].o ? 0.5 : -0.5; notes.push(`hacim ${(k[n].v / avgV).toFixed(1)}x`); }
  const vote = score >= 2 ? 'LONG' : score <= -2 ? 'SHORT' : 'NEUTRAL';
  return { vote, score: +score.toFixed(1), rsi: +R.toFixed(1), notes };
}
