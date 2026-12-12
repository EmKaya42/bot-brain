// Chart lines: swing highs / lows, support & resistance levels, trend lines and market structure.
// Candles are closed, oldest first: { t, o, h, l, c, v }.

// Swing points (fractals): a high with `w` lower highs on each side (or a low with `w` higher lows).
export function swings(k, w = 3) {
  const highs = [], lows = [];
  for (let i = w; i < k.length - w; i++) {
    let hi = true, lo = true;
    for (let j = i - w; j <= i + w && (hi || lo); j++) {
      if (j === i) continue;
      if (j < i ? k[j].h >= k[i].h : k[j].h > k[i].h) hi = false;
      if (j < i ? k[j].l <= k[i].l : k[j].l < k[i].l) lo = false;
    }
    if (hi) highs.push({ i, p: k[i].h, t: k[i].t });
    if (lo) lows.push({ i, p: k[i].l, t: k[i].t });
  }
  return { highs, lows };
}

// Horizontal levels: swing points close to each other merge into one level; more touches = stronger.
// A broken resistance counts as support (and the other way round), so levels are split only by price.
export function keyLevels(k, atrV, price, { w = 3, lookback = 120, merge = 0.6 } = {}) {
  const seg = k.slice(-lookback);
  const { highs, lows } = swings(seg, w);
  const pts = [...highs, ...lows].map(s => s.p).sort((a, b) => a - b);
  const lv = [];
  for (const p of pts) {
    const last = lv[lv.length - 1];
    if (last && p - last.hi <= atrV * merge) { last.sum += p; last.n++; last.hi = p; last.p = last.sum / last.n; }
    else lv.push({ p, sum: p, n: 1, hi: p });
  }
  const levels = lv.map(l => ({ p: l.p, n: l.n }));
  const support = levels.filter(l => l.p < price).sort((a, b) => b.p - a.p)[0] || null;
  const resistance = levels.filter(l => l.p > price).sort((a, b) => a.p - b.p)[0] || null;
  return { levels, support, resistance };
}

// Market structure from the last two swing highs and lows:
// higher highs + higher lows = up, lower highs + lower lows = down, anything else = range.
export function structure(k, w = 3) {
  const { highs, lows } = swings(k, w);
  const [h1, h2] = highs.slice(-2), [l1, l2] = lows.slice(-2);
  if (!h2 || !l2) return 'range';
  if (h2.p > h1.p && l2.p > l1.p) return 'up';
  if (h2.p < h1.p && l2.p < l1.p) return 'down';
  return 'range';
}

// Trend line through the last two rising swing lows (support line) or falling swing highs (resistance line),
// projected to the latest candle.
export function trendLines(k, w = 3) {
  const { highs, lows } = swings(k, w), n = k.length - 1, out = {};
  const [l1, l2] = lows.slice(-2), [h1, h2] = highs.slice(-2);
  if (l1 && l2 && l2.p > l1.p) out.up = l2.p + (l2.p - l1.p) / (l2.i - l1.i) * (n - l2.i);
  if (h1 && h2 && h2.p < h1.p) out.down = h2.p + (h2.p - h1.p) / (h2.i - h1.i) * (n - h2.i);
  return out;
}

// Nearest swing low below (LONG) or swing high above (SHORT) the price in the recent candles: where a stop belongs.
export function swingStop(k, dir, price, { w = 2, lookback = 24 } = {}) {
  const { highs, lows } = swings(k.slice(-lookback - w), w);
  if (dir === 'LONG') return lows.map(s => s.p).filter(p => p < price).sort((a, b) => b - a)[0] ?? null;
  return highs.map(s => s.p).filter(p => p > price).sort((a, b) => a - b)[0] ?? null;
}
