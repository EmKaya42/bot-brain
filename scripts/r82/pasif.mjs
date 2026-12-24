// Research 82: enter with a limit order at the current price first, at market only when it has not filled after W minutes. Rule: bt/r41/hipotez82.md
// The trades of the live rule (lists written by backtest.mjs with DUMP) are replayed from start to end on Binance's 1-minute futures candles:
//   piyasa = entry at market at the decision (as the bot does) · p<W>_<x> = limit at the decision's price; it counts as filled only when the price goes
//   x basis points THROUGH it (fee 0.02%, no slippage, no gain from the spread), otherwise market after W minutes (fee 0.05% + 0.03% slippage)
//   s<W>_<x> = the same limit, but the trade is skipped when it does not fill (for information)
//   c<x> = entry at market; the target and the half close (resting limit orders) fill only when the price goes x bp through them (Research 80, item 9)
// usage: NODE_USE_ENV_PROXY=1 node scripts/r82/pasif.mjs <folder with the lists> <out.json> [part/parts]      then: python3 -I scripts/r82/pasif.py <out.json> …
import fs from 'node:fs';
import zlib from 'node:zlib';
import { stepPosition } from '../../lib/strategy.js';
import { CONFIG as C } from '../../lib/config.js';
const [dir, out, share = '1/1'] = process.argv.slice(2), [part, parts] = share.split('/').map(Number), M1 = 6e4, DAY = 864e5;
const S = { ...C.STRAT, ...C.MAIN_S }, BASE = 'https://s3-ap-northeast-1.amazonaws.com/data.binance.vision/data/futures/um/daily/klines', iso = t => new Date(t).toISOString().slice(0, 10);
const WS = [5, 10, 15, 30], XS = [2, 3, 5], XS0 = [1, 2, 3, 5];

function unzip(b) {   // the single file of a zip
  let e = b.length - 22; while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--;
  const c = b.readUInt32LE(e + 16), size = b.readUInt32LE(c + 20), at = b.readUInt32LE(c + 42), start = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), raw = b.subarray(start, start + size);
  return b.readUInt16LE(c + 10) === 8 ? zlib.inflateRawSync(raw).toString() : raw.toString();
}
let files = 0, missing = 0; const cache = new Map();
function day(coin, t) {   // → the day's 1-minute candles, or null when the archive has none
  const key = `${coin}|${iso(t)}`;
  if (!cache.has(key)) cache.set(key, (async () => {
    for (let i = 0; ; i++) {
      try {
        const r = await fetch(`${BASE}/${coin}USDT/1m/${coin}USDT-1m-${iso(t)}.zip`, { signal: AbortSignal.timeout(30_000) });
        if (r.status === 404 || r.status === 403) { missing++; return null; }
        if (!r.ok) throw new Error('HTTP ' + r.status);
        files++;
        return unzip(Buffer.from(await r.arrayBuffer())).split('\n').filter(l => l && l.charCodeAt(0) < 58).map(l => { const x = l.split(','); return { t: +x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4] }; });
      } catch (e) { if (i >= 4) throw e; await new Promise(f => setTimeout(f, 400 * 2 ** i)); }
    }
  })());
  return cache.get(key);
}
async function path(coin, t, end) { const k = []; for (let d = Math.floor(t / DAY) * DAY; d <= end; d += DAY) { const x = await day(coin, d); if (x) k.push(...x); } return k; }
const at = (k, t) => { let lo = 0, hi = k.length; while (lo < hi) { const m = (lo + hi) >> 1; if (k[m].t < t) lo = m + 1; else hi = m; } return lo; };   // first candle at or after t

// one position from an entry on → result in R after fees; rest: the entry was a resting limit order; cut: when the bot closed it for another reason
function walk(tr, price, from, k, rest, cut, thr = 0) {
  const d = tr.dir === 'LONG' ? 1 : -1, entry = rest ? price : price * (1 + d * C.SLIP), feeIn = rest ? C.MAKER_FEE : C.FEE, p = { dir: tr.dir, entry, r: tr.r, sl: entry - d * tr.r, tp: entry + d * tr.r * S.tpR, be: false, partial: false, best: entry, openedAt: from };
  let q = 1, net = 0, last = null; const sell = (px, part, maker) => { const f = maker ? px : px * (1 - d * C.SLIP); net += (d * (f - entry) * part - part * entry * feeIn - part * f * (maker ? C.MAKER_FEE : C.FEE)) / tr.r; q -= part; };
  for (const c of k) {
    if (c.t < from) continue;
    if (cut && c.t >= cut) { sell(last ? last.c : c.o, q, false); return net; }
    last = c;
    for (const a of stepPosition(p, !thr ? c : d > 0 ? { ...c, h: c.h * (1 - thr) } : { ...c, l: c.l * (1 + thr) }, tr.atrS, S)) { if (a.type === 'partial') sell(a.price, a.frac, true); if (a.type === 'close') { sell(a.price, q, a.why.startsWith('kâr al')); return net; } }
  }
  if (last) sell(last.c, q, false); return net;
}
function limit(tr, P, T, k, W, x, cut) {   // → [filled after … minutes or 0, result, result when skipped]
  const d = tr.dir === 'LONG' ? 1 : -1, lvl = P * (1 - d * x / 1e4), end = Math.min(T + W * M1, cut || Infinity);
  for (let i = at(k, T); i < k.length && k[i].t < end; i++) {
    const c = k[i]; if (d > 0 ? c.l > lvl : c.h < lvl) continue;
    const sl = P - d * tr.r; if (d * ((d > 0 ? c.l : c.h) - sl) <= 0) return [(c.t - T) / M1 + 1, (-tr.r - P * C.MAKER_FEE - sl * (C.FEE + C.SLIP)) / tr.r];   // the same candle ran through the stop
    return [(c.t - T) / M1 + 1, walk(tr, P, c.t + M1, k, true, cut)];
  }
  if (cut && end >= cut) return [0, 0];                                           // closed by the bot before it was ever filled
  const j = at(k, T + W * M1) - 1; return j < 0 ? [0, null] : [0, walk(tr, k[j].c, T + W * M1, k, false, cut), (P - k[j].c) * d / P * 1e4];   // runaway in bp: > 0 = the price moved against the plan… (sign: better entry)
}

const groups = [];
for (const f of fs.readdirSync(dir).filter(f => /^(h\d|bull|crash|luna|ftx|calm|aug|chop|oct).*\.json$/.test(f)).sort()) {
  const by = {}; for (const t of JSON.parse(fs.readFileSync(`${dir}/${f}`))) (by[t.coin] ||= []).push(t);
  for (const c in by) groups.push([f.replace(/_0\.json$/, ''), c, by[c].sort((a, b) => a.openedAt - b.openedAt)]);
}
const mine = groups.filter((_, i) => i % parts === part - 1), rows = []; let next = 0, skipped = 0;
await Promise.all(Array.from({ length: 40 }, async () => {
  while (next < mine.length) {
    const [set, coin, trades] = mine[next++];
    for (const t of trades) {
      const cut = /^(sinyal|koruma|test sonu|listeden|zayıf|haber)/.test(t.why) ? t.t : 0, T = t.openedAt, end = (cut || t.t) + (cut ? 36e5 : 2 * DAY), k = await path(coin, T - 5 * M1, end), i0 = at(k, T);
      if (!k.length || !k[i0] || k[i0].t !== T || !k[i0 - 1]) { skipped++; continue; }
      const near = k.slice(i0), P = t.entry / (1 + (t.dir === 'LONG' ? 1 : -1) * C.SLIP), res = { piyasa: walk(t, P, T, near, false, cut) }, info = {};
      for (const x of XS0) res['c' + x] = walk(t, P, T, near, false, cut, x / 1e4);
      for (const W of WS) for (const x of XS) { const [m, r, away] = limit(t, P, T, near, W, x, cut); res[`p${W}_${x}`] = r; res[`s${W}_${x}`] = m ? r : 0; info[`${W}_${x}`] = [m, away ?? null]; }
      rows.push([set, coin, T, t.dir, t.sizePct / 100 * t.r / t.entry, t.R, t.why, res, info, t.r / t.entry]);
    }
    for (const key of cache.keys()) if (key.startsWith(coin + '|') && !mine.slice(Math.max(0, next - 41), next).some(g => g[1] === coin && g[0] !== set)) cache.delete(key);
  }
}));
fs.writeFileSync(out, JSON.stringify(rows));
console.log(`${share}: ${rows.length} işlem, ${skipped} atlandı, ${files} dosya, ${missing} yok`);
