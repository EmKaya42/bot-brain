// Time Machine: before an entry, replay the coin's own recent 5m bars many times and count how often the price
// reaches +1R before -1R. Idea from github.com/Jakeschincariol/day-trader-skill (MIT), adapted to 24/7 crypto.
// Bars are drawn from the same UTC hour (±1) so the time-of-day rhythm is kept. Inside a bar the stop is checked
// before the target (the pessimistic order). Shared by the live bot (engine.js) and the backtest.

export function rng(seed) {
  return () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// k5: closed 5m candles, oldest first. Returns 24 buckets (UTC hour) of [high, low, close] / previous close.
export function tmPool(k5) {
  const pool = Array.from({ length: 24 }, () => []);
  for (let i = 1; i < k5.length; i++) {
    const pc = k5[i - 1].c, c = k5[i];
    if (pc > 0) pool[new Date(c.t).getUTCHours()].push([c.h / pc, c.l / pc, c.c / pc]);
  }
  return pool;
}

// stopPct: stop distance as a fraction of price (1R). Returns pT (+1R first), pS (-1R first), n replays.
export function timeMachine(pool, dir, now, stopPct, { hours = 24, n = 400 } = {}) {
  const d = dir === 'LONG' ? 1 : -1, rand = rng(now % 2147483647), steps = hours * 12, h0 = new Date(now).getUTCHours();
  let win = 0, loss = 0;
  for (let i = 0; i < n; i++) {
    let px = 1, res = 0;
    for (let s = 0; s < steps && !res; s++) {
      const b = pool[(h0 + Math.floor(s / 12) + 24 + Math.floor(rand() * 3) - 1) % 24];
      if (!b.length) continue;
      const [h, l, c] = b[Math.floor(rand() * b.length)];
      const adverse = d > 0 ? px * l : px * h, favor = d > 0 ? px * h : px * l;
      if (d * (adverse - (1 - d * stopPct)) <= 0) res = -1;
      else if (d * (favor - (1 + d * stopPct)) >= 0) res = 1;
      px *= c;
    }
    if (res > 0) win++; else if (res < 0) loss++;
  }
  return { pT: win / n, pS: loss / n, n };
}
