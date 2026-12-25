// Loaded before a past-data test by saat.mjs (node --import): does the test look into the future? Every number from its data files knows from when on
// it could be known, and whenever one is read this is compared with the simulated clock, globalThis.NOW, which the test's main loop sets. Reading a
// number too early is counted, with the place in the code. At the end: "okunan: <how many numbers were read> · erken: <how many of them too early>".
import fs from 'node:fs';
const H = 36e5, SPAN = { '1m': 6e4, '5m': 3e5, '15m': 9e5, '1h': H, '4h': 4 * H, '1d': 12 * H, gun: 24 * H };   // 1d: a stock market's day, over after at most 12 hours
const readFile = fs.readFileSync, parse = JSON.parse, kindOf = p => /_(1m|5m|15m|1h|4h|funding|fre|flow|ovol|met)\.json$/.exec(String(p))?.[1];

const early = new Map(); let reads = 0, total = 0, now = Infinity;
Object.defineProperty(globalThis, 'NOW', { get: () => now, set: v => { now = v ?? Infinity; } });   // undefined: the simulation is over, everything may be read
function seen(known, what, t) {
  reads++; if (known <= now) return;
  total++; const at = new Error().stack.split('\n').slice(3, 6).map(l => l.trim().replace(/^at /, '').replace(/file:\/\/\S*\//, '')).join(' < ');
  const k = `${what} · ${at}`, x = early.get(k) || { n: 0, ex: `${new Date(t).toISOString().slice(0, 16)} satırı, saat ${new Date(now).toISOString().slice(0, 16)} iken` }; x.n++; early.set(k, x);
}
const watch = (o, known, what, open = []) => {   // open: the fields that are known from the row's own time on (the opening price of a candle)
  const r = { t: o.t };
  for (const k of Object.keys(o)) if (k !== 't') { const v = o[k], kn = open.includes(k) ? o.t : known; Object.defineProperty(r, k, { enumerable: true, get() { seen(kn, `${what}.${k}`, o.t); return v; } }); }
  return r;
};
const RULES = {   // what the backtests' files hold, and when it could be known
  funding: j => j.map(r => watch(r, r.t, 'fonlama')), fre: j => { const f = []; j.f.forEach((v, i) => Object.defineProperty(f, i, { enumerable: true, get() { const t = j.t0 + i * j.step; seen(t, 'ilan edilen fonlama', t); return v; } })); return { ...j, f }; },
  ovol: j => j.map(r => watch(r, r.t + H, 'hacim')),
  flow: j => ({ ...j, taker: (j.taker || []).map(r => watch(r, r.t + H, 'alıcı/satıcı')), ...(j.tk15 ? { tk15: j.tk15.map(r => watch(r, r.t + 9e5, 'alıcı/satıcı 15m')) } : {}), ...(j.tk5 ? { tk5: j.tk5.map(r => watch(r, r.t + 3e5, 'alıcı/satıcı 5m')), oi5: j.oi5.map(r => watch(r, r.t + 3e5, 'açık pozisyon 5m')) } : {}), bin: (j.bin || []).map(r => watch(r, r.t + 9e5, 'spot', ['o'])), oi: (j.oi || []).map(r => watch(r, r.t, 'açık pozisyon')) }),
  met: j => j.map(r => { const o = [r[0]]; for (let i = 1; i < r.length; i++) { const v = r[i]; Object.defineProperty(o, i, { enumerable: true, get() { seen(r[0], `oran[${i}]`, r[0]); return v; } }); } return o; }),
};
const candles = (rows, kind) => rows.map(r => watch(r, r.t + SPAN[kind], 'mum ' + kind, ['o']));

fs.readFileSync = (p, ...x) => { const s = readFile(p, ...x), kind = kindOf(p); if (!kind) return s; const b = Buffer.isBuffer(s) ? s : Buffer.from(s); b.kind = kind; return b; };
JSON.parse = (x, ...y) => { const j = parse(x, ...y), kind = x?.kind; return !kind || !j ? j : SPAN[kind] ? candles(j, kind) : RULES[kind](j); };
globalThis.WATCH = candles;   // for candles a script has worked on before its loop
process.on('exit', () => {
  console.log(`okunan: ${reads} · erken: ${total}`); for (const [k, x] of [...early].sort((p, q) => q[1].n - p[1].n).slice(0, 5)) console.log(`   ${x.n} × ${k} · ${x.ex}`);
});
