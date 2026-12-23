// Research 35 (23 Dec 2026): two strategies side by side. Reads hourly equity curves ([time, equity], each book starts at 1,000 $)
// that scripts/backtest.mjs and scripts/trend-backtest.mjs write with EQOUT, and compares A alone, B alone, the average of the two
// books (half the money in each = both at half risk), their sum (both at full risk in one account) and an optional third curve C
// (e.g. A at 2% risk). Also the correlation of the two books' daily returns.
// Usage (from scratchpad bt/): node /home/user/bot-brain/scripts/combine-eq.mjs <prefix> <offsets comma list> <A> <B> [C]
//   reads <prefix>_<offset>_<name>.json
import fs from 'fs';

const [prefix, offS, A, B, Cn] = process.argv.slice(2);
const offsets = offS.split(','), START = 1000;
const load = (o, n) => new Map(JSON.parse(fs.readFileSync(`${prefix}_${o}_${n}.json`)));

// K/Z %, maxDD % (vs the running peak, from 1,000 $), worst point of a UTC day vs that day's first hour, daily returns
function stats(s) {
  let peak = START, dd = 0, dayKey = -1, dayStart = START, wd = 0; const close = new Map();
  for (const [t, e] of s) {
    peak = Math.max(peak, e); dd = Math.max(dd, (peak - e) / peak * 100);
    const dk = Math.floor(t / 864e5);
    if (dk !== dayKey) { dayKey = dk; dayStart = e; }
    wd = Math.min(wd, (e - dayStart) / dayStart * 100);
    close.set(dk, e);
  }
  const days = [...close.keys()].sort((a, b) => a - b), rets = new Map();
  for (let i = 1; i < days.length; i++) rets.set(days[i], close.get(days[i]) / close.get(days[i - 1]) - 1);
  return { pnl: (s[s.length - 1][1] / START - 1) * 100, dd, wd, rets };
}
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
function corr(ra, rb) {
  const ks = [...ra.keys()].filter(k => rb.has(k)), x = ks.map(k => ra.get(k)), y = ks.map(k => rb.get(k));
  if (ks.length < 3) return NaN;
  const mx = mean(x), my = mean(y); let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < ks.length; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : NaN;
}

const rows = { [A]: [], [B]: [], 'yarı yarıya': [], 'ikisi tam': [] };
if (Cn) rows[Cn] = [];
const cors = [];
for (const o of offsets) {
  const a = load(o, A), b = load(o, B), ts = [...a.keys()].filter(t => b.has(t)).sort((x, y) => x - y);
  rows[A].push(stats(ts.map(t => [t, a.get(t)])));
  rows[B].push(stats(ts.map(t => [t, b.get(t)])));
  rows['yarı yarıya'].push(stats(ts.map(t => [t, (a.get(t) + b.get(t)) / 2])));
  rows['ikisi tam'].push(stats(ts.map(t => [t, a.get(t) + b.get(t) - START])));
  if (Cn) { const c = load(o, Cn); rows[Cn].push(stats(ts.filter(t => c.has(t)).map(t => [t, c.get(t)]))); }
  cors.push(corr(rows[A].at(-1).rets, rows[B].at(-1).rets));
}
const f = (x, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : '-');
console.log(`${prefix} · pencereler ${offsets.join(' ')} · A = ${A}, B = ${B}${Cn ? `, C = ${Cn}` : ''} · yarı yarıya = iki defterin ortalaması, ikisi tam = A + B tek hesapta`);
console.log('seri'.padEnd(13), offsets.map(o => String(o).padStart(7)).join(''), ' |  ort.  ort.maxDD  en büyük maxDD  kötü gün ort/en  K/Z÷maxDD');
for (const [n, rs] of Object.entries(rows)) {
  const p = mean(rs.map(r => r.pnl)), d = mean(rs.map(r => r.dd));
  console.log(n.padEnd(13), rs.map(r => f(r.pnl, 2).padStart(7)).join(''), ' |', f(p).padStart(5), f(d).padStart(9), f(Math.max(...rs.map(r => r.dd))).padStart(15),
    `${f(mean(rs.map(r => r.wd)))}/${f(Math.min(...rs.map(r => r.wd)))}`.padStart(16), f(p / d, 2).padStart(10));
}
const ok = cors.filter(Number.isFinite);
console.log('A–B günlük getiri korelasyonu:', cors.map(x => f(x, 2)).join(' '), '· ort.', ok.length ? f(mean(ok), 2) : '-');
