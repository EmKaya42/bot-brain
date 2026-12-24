// Research 78: the past-data test walks 5-minute candles and enters at the very close of the candles; the live bot walks 1-minute candles and
// enters about 10 minutes later. Same trades (lists written by backtest.mjs with DUMP), exits replayed on Binance's 1-minute futures candles.
//   adim5 = lib/strategy.js in 5-minute steps (must repeat the list's own result) · adim1 = the same in 1-minute steps · adim1g5/10/15 = entry that much later
//   d1, d5, d15, d30, d60 = as orders at the exchange: half at +1R and target as limit orders, the stop is moved only every 1, 5, … minutes; a candle
//   that opens beyond the stop fills it at its opening price · d5s = d5 without that last rule (filled at the stop, as the bot books it) · d5g10 = d5, entry 10 minutes later
// The candles are fetched one day at a time and not kept. Only for the sets made from Binance futures (bn/…).
// usage: NODE_USE_ENV_PROXY=1 node scripts/r78/dakika.mjs <folder with the lists> <out.json> [part/parts]
import fs from 'node:fs';
import zlib from 'node:zlib';
import { stepPosition } from '../../lib/strategy.js';
import { CONFIG as C } from '../../lib/config.js';
const [dir, out, share = '1/1'] = process.argv.slice(2), [part, parts] = share.split('/').map(Number), M1 = 6e4, DAY = 864e5;
const S = { ...C.STRAT, ...C.MAIN_S }, BASE = 'https://s3-ap-northeast-1.amazonaws.com/data.binance.vision/data/futures/um/daily/klines';
const iso = t => new Date(t).toISOString().slice(0, 10);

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
// the coin's candles from t on, day by day (at most `days` days)
async function path(coin, t, end) { const k = []; for (let d = Math.floor(t / DAY) * DAY; d <= end; d += DAY) { const x = await day(coin, d); if (x) k.push(...x); } return k; }
const to5 = k => { const o = []; for (const c of k) { const t = Math.floor(c.t / 3e5) * 3e5, l = o.at(-1); if (l?.t === t) { l.h = Math.max(l.h, c.h); l.l = Math.min(l.l, c.l); l.c = c.c; } else o.push({ ...c, t }); } return o; };

// one position from an entry price and time on → [result in R after fees, R without fees, when, why]; `cut`: time at which the test closed it for another reason
function walk(tr, price, from, k, len, cut) {
  const d = tr.dir === 'LONG' ? 1 : -1, entry = price * (1 + d * C.SLIP), p = { dir: tr.dir, entry, r: tr.r, sl: entry - d * tr.r, tp: entry + d * tr.r * S.tpR, be: false, partial: false, best: entry, openedAt: from };
  let q = 1, net = 0, gross = 0; const sell = (px, part, maker) => { const f = maker ? px : px * (1 - d * C.SLIP), g = d * (f - entry) * part; gross += g / tr.r; net += (g - part * entry * C.FEE - part * f * (maker ? C.MAKER_FEE : C.FEE)) / tr.r; q -= part; };
  let last = null;
  for (const c of k) {
    if (c.t < from) continue;
    if (cut && c.t >= cut) { sell(last ? last.c : c.o, q, false); return [net, gross, cut, 'kesildi']; }
    last = c;
    for (const a of stepPosition(p, c, tr.atrS, S)) { if (a.type === 'partial') sell(a.price, a.frac, true); if (a.type === 'close') { sell(a.price, q, a.why.startsWith('kâr al')); return [net, gross, c.t + len, a.why]; } }
  }
  if (last) sell(last.c, q, false); return [net, gross, last?.t ?? from, 'veri bitti'];
}
const at = (k, t) => { let lo = 0, hi = k.length; while (lo < hi) { const m = (lo + hi) >> 1; if (k[m].t < t) lo = m + 1; else hi = m; } return lo; };   // first candle at or after t

const groups = [];
for (const f of fs.readdirSync(dir).filter(f => /^(h\d|bull|crash|luna|ftx|calm|aug|chop|oct).*\.json$/.test(f)).sort()) {
  const by = {}; for (const t of JSON.parse(fs.readFileSync(`${dir}/${f}`))) (by[t.coin] ||= []).push(t);
  for (const c in by) groups.push([f.replace(/_0\.json$/, ''), c, by[c].sort((a, b) => a.openedAt - b.openedAt)]);
}
const mine = groups.filter((_, i) => i % parts === part - 1), rows = []; let next = 0, skipped = 0;
// the exits as orders at the exchange, checked minute by minute
function resting(tr, price, from, k, every, cut, gap = true) {
  const d = tr.dir === 'LONG' ? 1 : -1, entry = price * (1 + d * C.SLIP), one = entry + d * tr.r, tp = entry + d * tr.r * S.tpR, lock = entry + d * tr.r * S.lockR;
  let sl = entry - d * tr.r, half = false, best = entry, q = 1, net = 0, gross = 0, last = null;
  const sell = (px, part, maker) => { const f = maker ? px : px * (1 - d * C.SLIP), g = d * (f - entry) * part; gross += g / tr.r; net += (g - part * entry * C.FEE - part * f * (maker ? C.MAKER_FEE : C.FEE)) / tr.r; q -= part; };
  for (const c of k) {
    if (c.t < from) continue;
    if (cut && c.t >= cut) { sell(last ? last.c : c.o, q, false); return [net, gross, cut, 'kesildi']; }
    const bad = d > 0 ? c.l : c.h, good = d > 0 ? c.h : c.l; last = c;
    if (d * (bad - sl) <= 0) { sell(gap && d * (c.o - sl) < 0 ? c.o : sl, q, false); return [net, gross, c.t + M1, half ? 'iz' : 'zarar']; }
    if (!half && d * (good - one) >= 0) { half = true; sell(one, S.partialFrac, true); }
    if (d * (good - tp) >= 0) { sell(tp, q, true); return [net, gross, c.t + M1, 'kâr al']; }
    if (d * (good - best) > 0) best = good;
    if (half && (c.t + M1) % (every * M1) === 0) { if (d * (lock - sl) > 0) sl = lock; const x = best - d * tr.atrS * S.trailAtr; if (d * (x - sl) > 0 && Math.abs(x - sl) > tr.r * 0.1) sl = x; }
  }
  if (last) sell(last.c, q, false); return [net, gross, last?.t ?? from, 'veri bitti'];
}
await Promise.all(Array.from({ length: 40 }, async () => {
  while (next < mine.length) {
    const [set, coin, trades] = mine[next++];
    for (const t of trades) {
      const cut = /^(sinyal|koruma|test sonu|listeden|zayıf)/.test(t.why) ? t.t : 0, end = (cut || t.t) + (cut ? 36e5 : 2 * DAY);
      const k = await path(coin, t.openedAt - 5 * M1, end), i0 = at(k, t.openedAt); if (!k.length || !k[i0] || k[i0].t !== t.openedAt || !k[i0 - 1]) { skipped++; continue; }
      const near = k.slice(i0), price = t.entry / (1 + (t.dir === 'LONG' ? 1 : -1) * C.SLIP), T = t.openedAt, late = (m, f) => f(k[at(k, T + m * M1) - 1]?.c, T + m * M1, cut ? cut + m * M1 : 0), res = {};
      res.adim5 = walk(t, price, T, to5(near), 3e5, cut); res.adim1 = walk(t, price, T, near, M1, cut);
      for (const m of [5, 10, 15]) res['adim1g' + m] = late(m, (px, from, c) => walk(t, px, from, near, M1, c));
      for (const m of [1, 5, 15, 30, 60]) res['d' + m] = resting(t, price, T, near, m, cut);
      res.d5s = resting(t, price, T, near, 5, cut, false); res.d5g10 = late(10, (px, from, c) => resting(t, px, from, near, 5, c));
      const row = [set, coin, T, t.dir, t.sizePct / 100 * t.r / t.entry, t.R, t.why, res];
      rows.push(row);
    }
    for (const key of cache.keys()) if (key.startsWith(coin + '|') && !mine.slice(Math.max(0, next - 41), next).some(g => g[1] === coin && g[0] !== set)) cache.delete(key);
  }
}));
fs.writeFileSync(out, JSON.stringify(rows));
console.log(`${share}: ${rows.length} işlem, ${skipped} atlandı, ${files} dosya, ${missing} yok`);
