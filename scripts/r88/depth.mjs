// Research 89: resting orders near the price, first ~20 minutes of each day, from Binance's public archive (bookDepth, since 2023). Only the first 8 KB of a
// day's file are asked for: they unpack to about 40 snapshots. Goes on where it stopped. Node: NODE_USE_ENV_PROXY=1 node depth.mjs <folder with want.txt> [parallel] [most]
import { readFileSync, appendFileSync, existsSync } from 'node:fs';
import { inflateRawSync, constants } from 'node:zlib';
const dir = process.argv[2], N = +(process.argv[3] || 48), most = +(process.argv[4] || 1e9), B = 'https://s3-ap-northeast-1.amazonaws.com/data.binance.vision/data/futures/um/daily/bookDepth/', out = dir + '/depth.txt';
const done = new Set(existsSync(out) ? readFileSync(out, 'utf8').split('\n').map(l => l.split(' ', 2).join(' ')) : []), want = readFileSync(dir + '/want.txt', 'utf8').split('\n').filter(l => l && !done.has(l)).slice(0, most);
export function read(buf) {        // sums of the dollars waiting below and above the price, per band, over the snapshots that are complete
  const n = buf.readUInt16LE(26), x = buf.readUInt16LE(28), t = inflateRawSync(buf.subarray(30 + n + x), { finishFlush: constants.Z_SYNC_FLUSH }).toString().split('\n').slice(1, -1), by = new Map();
  for (const l of t) { const [at, p, , usd] = l.split(','); if (usd === undefined) continue; if (!by.has(at)) by.set(at, {}); by.get(at)[+p] = +usd; }
  const snaps = [...by.entries()].slice(0, -1).filter(([at]) => at.slice(11, 13) === '00').map(e => e[1]).filter(s => s[5] > 0 && s[-5] > 0), m = p => snaps.reduce((a, s) => a + (s[p] || 0), 0) / snaps.length;
  return snaps.length ? [snaps.length, ...[-5, -2, -1, 1, 2, 5].map(p => Math.round(m(p)))] : null;
}
if (process.argv[1].endsWith('depth.mjs')) {
  let i = 0, ok = 0, none = 0, bad = 0, bytes = 0, lines = []; const t0 = Date.now();
  const flush = () => { if (lines.length) appendFileSync(out, lines.join('\n') + '\n'); lines = []; };
  await Promise.all(Array.from({ length: N }, async () => { while (i < want.length) {
    const w = want[i++], [s, d] = w.split(' ');
    for (let k = 0; ; k++) try {
      const r = await fetch(`${B}${s}USDT/${s}USDT-bookDepth-${d}.zip`, { headers: { Range: 'bytes=0-8191' }, signal: AbortSignal.timeout(20000) });
      if (r.status === 404 || r.status === 403) { await r.arrayBuffer(); none++; lines.push(w + ' yok'); break; }
      if (r.status !== 206 && r.status !== 200) throw new Error('HTTP ' + r.status);
      const b = Buffer.from(await r.arrayBuffer()); bytes += b.length; const v = read(b); if (v) { ok++; lines.push(w + ' ' + v.join(' ')); } else { none++; lines.push(w + ' bos'); } break;
    } catch (e) { if (k >= 4) { bad++; if (bad < 6) console.log(w, e.message, e.cause?.message || ''); break; } await new Promise(f => setTimeout(f, 500 * 2 ** k)); }
    if (lines.length >= 500) flush();
  } }));
  flush(); console.log(`${want.length} istek · ${ok} dolu, ${none} yok, ${bad} hata · ${(bytes / 1e6).toFixed(0)} MB · ${((Date.now() - t0) / 1000).toFixed(0)} sn`);
}
