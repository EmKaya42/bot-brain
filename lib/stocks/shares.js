// Keeps the number of shares in step with splits, bonus issues and dividends (used by lib/stocks/engine.js, tested in scripts/test/hisse.mjs).
// Yahoo restates a stock's whole price history after a split, usually at once, sometimes days late, and it leaves out rights issues on Borsa İstanbul.
// All 32 splits it lists for our 87 stocks in 2022-2026 are restated; 2 rights issues are not listed at all (HEKTS 9 Sep 2024, KONTR 1 Dec 2025).

const DAY = 864e5, far = (a, b) => Math.abs(Math.log(a / b));

// One continuous scale for a chart, that of its newest candle: a listed split that is not worked into the older candles yet, and an overnight change
// that is impossible in this market (jump; Borsa İstanbul has a daily limit of 10%), are taken out of the older candles.
export function mend(k, splits = [], jump = Infinity) {
  const out = k.slice(); let m = 1;             // m: what the older candles are divided by
  for (let i = k.length - 2; i >= 0; i--) {
    const J = k[i].c / k[i + 1].o, e = splits.find(e => Math.abs(e.t - k[i + 1].t) < 1.5 * DAY && far(e.ratio, 1) > 0.26);
    if (e) m *= [1, e.ratio, 1 / e.ratio].reduce((a, b) => (far(J, b) < far(J, a) ? b : a));
    else if (far(J, 1) > jump) m *= J;
    if (m !== 1) { const x = k[i]; out[i] = { t: x.t, o: x.o / m, h: x.h / m, l: x.l / m, c: x.c / m, v: x.v * m }; }
  }
  return out;
}

// Three closes of a chart, [time, close], kept with a held stock. When the next chart shows the same days with other prices, the history was restated.
const REFS = [1, 6, 21];
export const refsOf = k => REFS.map(n => k.at(-n)).filter(Boolean).map(x => [x.t, x.c]);
export function restated(ref, k) {              // 2 = every price has been halved (2:1), 1 = nothing happened, null = unclear
  const by = new Map(k.map(x => [x.t, x.c])), f = (ref || []).map(([t, c]) => c / by.get(t)).filter(Number.isFinite).sort((a, b) => a - b);
  if (f.length < 2) return 1;
  const pair = f.slice(1).map((v, i) => [f[i], v]).filter(([a, b]) => b / a < 1.002);   // two of the three must agree: one corrected close is not a split
  if (!pair.length) return f.some(v => far(v, 1) < 0.001) ? 1 : null;                    // one close is still the same: only single days were corrected
  const x = pair.reduce((a, b) => (far(b[0], 1) < far(a[0], 1) ? b : a)), r = Math.sqrt(x[0] * x[1]);
  return far(r, 1) < 0.003 ? 1 : +r.toFixed(5);
}

// What happened to a held stock since the last check. c: its chart (mended), closed: its finished candles, tax: withholding tax on dividends.
// Changes p (qty, entry, mark, ref, div, paid) and returns { split, cash, divs }: the value of the holding does not change through a split.
export function follow(p, c, closed, now, tax) {
  let x = restated(p.ref, closed);
  if (x == null) { if (now - p.ref[0][0] < 10 * DAY) return { split: 1, cash: 0, divs: [] }; x = 1; }     // unclear: the references stay and the next check looks again
  if (x !== 1) { p.mark = (p.mark || p.entry) / x; p.qty = +(p.qty * x).toFixed(6); p.entry /= x; }
  p.ref = refsOf(closed); p.paid = p.paid || [];                                               // paid: ex-dates already credited
  // amounts are in today's shares, so they come after the split; an ex-date that Yahoo moves by some hours is still the same dividend
  const divs = (c.divs || []).filter(d => d.t > p.t && d.t <= now && !p.paid.some(t => Math.abs(t - d.t) < 3 * DAY));
  const cash = divs.reduce((a, d) => a + p.qty * d.amount * (1 - tax), 0);
  if (divs.length) { p.div = +((p.div || 0) + cash).toFixed(4); p.paid.push(...divs.map(d => d.t)); }
  return { split: x, cash, divs };
}
