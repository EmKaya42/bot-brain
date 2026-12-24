// Research 79: the money-flow rule was never part of the long-history tests (only the OKX sets of late 2026 have flow data). This fetches it for the sets made
// from Binance futures: buyers and sellers of the futures and the share bought at market on the spot exchange (15-minute rows of the public archive), and the
// open interest already saved in <COIN>_met.json. Written as <COIN>_flow.json in the form backtest.mjs reads; tk15 = the futures' 15-minute rows, so that the
// last 30 minutes can be used as the live bot does.
// usage: NODE_USE_ENV_PROXY=1 node scripts/r79/akis.mjs <folder bn> <days of the test> [part/parts] [set …]
import fs from 'node:fs';
import zlib from 'node:zlib';
const [root, days, share = '1/1', ...only] = process.argv.slice(2), [part, parts] = share.split('/').map(Number), DAY = 864e5, H = 36e5;
const BASE = 'https://s3-ap-northeast-1.amazonaws.com/data.binance.vision/data';
function unzip(b) {   // the single file of a zip
  let e = b.length - 22; while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--;
  const c = b.readUInt32LE(e + 16), size = b.readUInt32LE(c + 20), at = b.readUInt32LE(c + 42), start = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), raw = b.subarray(start, start + size);
  return b.readUInt16LE(c + 10) === 8 ? zlib.inflateRawSync(raw).toString() : raw.toString();
}
let files = 0, none = 0; const memo = new Map();   // periods overlap: a month is fetched once while its neighbours are worked on
async function rows(kind, sym, ym) {   // → [t, open, close, $ volume, $ bought at market]
  const key = `${kind}|${sym}|${ym}`; if (memo.has(key)) return memo.get(key);
  const p = (async () => {
    for (let i = 0; ; i++) {
      try {
        const r = await fetch(`${BASE}/${kind}/monthly/klines/${sym}/15m/${sym}-15m-${ym}.zip`, { signal: AbortSignal.timeout(40_000) });
        if (r.status === 404 || r.status === 403) { none++; return []; } if (!r.ok) throw new Error('HTTP ' + r.status); files++;
        return unzip(Buffer.from(await r.arrayBuffer())).split('\n').filter(l => l && l.charCodeAt(0) < 58).map(l => { const x = l.split(','), t = +x[0]; return [t > 1e14 ? Math.round(t / 1000) : t, +x[1], +x[4], +x[7], +x[10]]; });
      } catch (e) { if (i >= 5) throw new Error(`${key}: ${e.message}`); await new Promise(f => setTimeout(f, 500 * 2 ** i)); }
    }
  })();
  memo.set(key, p); if (memo.size > 900) memo.delete(memo.keys().next().value); return p;
}
const months = (a, b) => { const o = []; for (let d = new Date(a); d.getTime() <= b;) { o.push(d.toISOString().slice(0, 7)); d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)); } return o; }, n5 = x => +x.toPrecision(5);
const sets = fs.readdirSync(root).filter(s => only.length ? only.includes(s) : /^(h\d|bull|crash|luna|ftx|calm|aug|chop|oct)[^.]*$/.test(s)).sort(), jobs = sets.flatMap(s => fs.readdirSync(`${root}/${s}`).filter(f => f.endsWith('_15m.json')).map(f => [s, f.slice(0, -9)])).filter((_, i) => i % parts === part - 1);
let done = 0; const noSpot = {};
async function one([set, coin]) {
  const out = `${root}/${set}/${coin}_flow.json`; if (fs.existsSync(out)) { done++; return; }
  const k = JSON.parse(fs.readFileSync(`${root}/${set}/${coin}_15m.json`)); if (!k.length) { done++; return; }   // not listed yet in that period
  const end = k.at(-1).t + 9e5, from = Math.floor((end - days * DAY - DAY) / H) * H, ms = months(from, end - 1);
  const get = async (kind, sym) => (await Promise.all(ms.map(m => rows(kind, sym, m)))).flat().filter(r => r[0] >= from && r[0] < end);
  const fut = await get('futures/um', coin + 'USDT'), spot = await get('spot', coin.replace(/^1000+(?=[A-Z])/, '') + 'USDT'), hour = new Map();
  for (const [t, , , q, b] of fut) { const h = Math.floor(t / H) * H, x = hour.get(h) || { t: h, buy: 0, sell: 0, n: 0 }; x.buy += b; x.sell += q - b; x.n++; hour.set(h, x); }
  let met = []; try { met = JSON.parse(fs.readFileSync(`${root}/${set}/${coin}_met.json`)); } catch { /* the archive begins in December 2021 */ }
  if (!spot.length) (noSpot[set] ||= []).push(coin);
  fs.writeFileSync(out, JSON.stringify({ taker: [...hour.values()].filter(x => x.n === 4).map(({ t, buy, sell }) => ({ t, buy: n5(buy), sell: n5(sell) })), tk15: fut.map(([t, , , q, b]) => ({ t, buy: n5(b), sell: n5(q - b) })),
    oi: met.filter(r => r[2] > 0 && r[0] >= from).map(r => ({ t: r[0], oi: r[2] })), bin: spot.map(([t, o, c, q, b]) => ({ t, o, c, v: n5(q), b: n5(b) })) }));
  if (++done % 60 === 0) console.log(`${new Date().toISOString().slice(11, 19)} ${done}/${jobs.length} · ${files} dosya, ${none} yok`);
}
await Promise.all(Array.from({ length: 8 }, async () => { while (jobs.length) await one(jobs.shift()); }));
console.log('bitti', done, 'coin-dönem ·', files, 'dosya,', none, 'yok · spotu olmayan', JSON.stringify(Object.fromEntries(Object.entries(noSpot).map(([s, c]) => [s, c.length]))));
