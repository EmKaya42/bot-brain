// The live bot's last two days once more, played by the past-data test (Research 85): did it make the trades the test would have made? Where it did not, the two
// follow different rules or read different numbers, and then the expectation from the past says nothing about this bot.
// Save the answer of /api/state?tick=0&r=<n> (Vercel MCP web_fetch_vercel_url), then, about once a week and whenever a rule or a source of data changed (~4 minutes):
// NODE_USE_ENV_PROXY=1 node scripts/signals-live.mjs <file> <new folder for the data> [days, 1.9: OKX keeps its 5-minute buyers and sellers for two days]
// What the bot had done before these days is told to the test (its last trades, coins with an open position). Not in the test: news.
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { CONFIG as C } from '../lib/config.js';
import { okxCandles, okxCryptoSwaps, okxFundingHistory, okxTickers, sameCoin } from '../lib/sources.js';

const [file, D, days = '1.9'] = process.argv.slice(2), raw = fs.readFileSync(file, 'utf8'), o = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)), s = typeof o.text === 'string' ? JSON.parse(o.text) : o;
fs.mkdirSync(D);   // must be new: the test reads every coin it finds there
const M15 = 9e5, HOUR = 36e5, MS = { '5m': 3e5, '15m': M15, '1H': HOUR, '4H': 4 * HOUR }, now = Date.now(), from = Math.floor((now - days * 864e5) / M15) * M15, sleep = ms => new Promise(r => setTimeout(r, ms));
const tries = async f => { for (let i = 1; ; i++) try { return await f(); } catch (e) { if (i === 4) throw e; await sleep(1500 * i); } }, save = (c, name, x) => fs.writeFileSync(join(D, `${c}_${name}.json`), JSON.stringify(x));
const asked = async url => { const d = await (await fetch('https://www.okx.com/api/v5' + url, { signal: AbortSignal.timeout(15e3) })).json(); if (d.code === '51012') return []; if (d.code !== '0') throw new Error(d.msg || d.code); return d.data; };   // 51012: OKX has no statistics about this coin
const all = [...s.closed, ...s.positions].sort((a, b) => a.openedAt - b.openedAt), live = all.filter(p => p.openedAt >= from);

// 1. every coin that is big enough, or was yesterday: candles, hourly volume, funding that was charged, and Binance's spot candles when they are of the same coin
const { vols } = await okxTickers(), coins = [...new Set(['BTC', ...live.map(p => p.coin), ...(await okxCryptoSwaps()).filter(c => vols[c] >= C.MIN_VOL_USD * 0.4)])], own = {}, spot = {}, bad = [];
async function read(c) {
  for (const [bar, ms] of Object.entries(MS)) {
    let k = [], p; const first = from - 160 * ms;
    do { p = await tries(() => okxCandles(c, bar, Math.min(300, Math.ceil(((k[0]?.t || now) - first) / ms) + 1), k[0]?.t)); k = [...p, ...k]; } while (p.length > 1 && p[0].t > first);
    k = k.filter(x => x.done).map(({ done, ...x }) => x); if (k.some((x, i) => i && x.t - k[i - 1].t !== ms)) bad.push(`${c} ${bar}: boşluk`);
    save(c, bar.toLowerCase(), k); if (bar === '15m') own[c] = k; if (bar === '1H') save(c, 'ovol', k.map(x => ({ t: x.t, c: x.c, v: x.v })));
  }
  save(c, 'funding', (await tries(() => okxFundingHistory(c, from - 10 * 864e5))).map(x => ({ t: x.t, f: x.r })).sort((a, b) => a.t - b.t));
  const r = await tries(() => fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(c)}USDT&interval=15m&startTime=${from - 864e5}&limit=1000`)), k = r.ok ? (await r.json()).filter(x => x[6] < now) : [];
  spot[c] = sameCoin(k.slice(-96), own[c]) ? k.map(x => ({ t: x[0], v: +x[5], b: +x[9], o: +x[1], c: +x[4] })) : [];
}
const queue = [...coins]; await Promise.all(Array.from({ length: 6 }, async () => { while (queue.length) { const c = queue.shift(); await read(c).catch(e => bad.push(`${c}: ${e.message}`)); } }));

// 2. the test, as the live checks run. OKX answers 5 questions about buyers and sellers in 2 seconds, too few for every coin: only those the test opens are asked
// for, and then it runs again, until it opens no coin that was not asked for
const flow = async c => {
  const get = path => tries(() => asked(`/rubik/stat/${path}&ccy=${encodeURIComponent(c)}&period=5m`)).catch(e => { bad.push(`${c}: ${e.message}`); return []; }), tk = new Map();
  for (let t = from - HOUR; t < now; t += 6 * HOUR) { for (const r of await get(`taker-volume?instType=CONTRACTS&begin=${t - 1}&end=${t + 6 * HOUR}`)) tk.set(+r[0], { t: +r[0], sell: +r[1], buy: +r[2] }); await sleep(420); }
  const oi5 = (await get('contracts/open-interest-volume?')).map(r => ({ t: +r[0], oi: +r[1] })).sort((a, b) => a.t - b.t);
  return { taker: [], oi: [], bin: spot[c] || [], tk5: [...tk.values()].sort((a, b) => a.t - b.t), oi5 };
};
const to = own.BTC.at(-1).t + M15, env = { ...process.env, DAYS: String((to - from) / 864e5), LATE: String(Math.floor(s.lastTick % M15 / 3e5) * 5), NOHALF: '1', BARS: '149', DUMP: 'canliL5', DUMPTO: join(D, 'islemler.json'), BEFORE: join(D, 'once.json') }, known = new Set(), none = []; let test;
fs.writeFileSync(env.BEFORE, JSON.stringify(all.filter(p => p.openedAt < from).map(p => ({ coin: p.coin, dir: p.dir, R: p.R || 0, t: p.closedAt || 1e15 })).sort((a, b) => a.t - b.t)));
for (const c of coins) save(c, 'flow', { taker: [], oi: [], bin: spot[c] || [], tk5: [], oi5: [] });
for (;;) {
  const r = spawnSync(process.execPath, [join(import.meta.dirname, 'backtest.mjs'), D, 'canliL5'], { env, encoding: 'utf8' }); if (r.status) throw new Error(r.stderr);
  test = JSON.parse(fs.readFileSync(env.DUMPTO)); const more = [...new Set([...test, ...live].map(t => t.coin))].filter(c => !known.has(c) && own[c]); if (!more.length) break;
  for (const c of more) { const x = await flow(c); if (!x.tk5.length) none.push(c); save(c, 'flow', x); known.add(c); }
}

// 3. side by side
const at = t => new Date(t).toISOString().slice(8, 16).replace('T', ' '), pct = p => (p.r / p.entry * 100).toFixed(2), say = (p, end) => `${at(p.openedAt)} giriş ${+p.entry.toPrecision(6)} stop %${pct(p)} · ${end}`, used = new Set(); let same = 0;
console.log(`${at(from)} – ${at(to)} UTC · ${coins.length} coin, sorun ${bad.length}${bad.length ? ': ' + bad.slice(0, 5).join(' · ') : ''} · alıcı/satıcı verisi sorulan ${known.size}, olmayan ${none.length} ${none.join(' ')}`);
for (const p of live) {
  const near = test.filter(q => q.coin === p.coin && q.dir === p.dir && !used.has(q) && Math.abs(q.openedAt - p.openedAt) <= HOUR).sort((a, b) => Math.abs(a.openedAt - p.openedAt) - Math.abs(b.openedAt - p.openedAt))[0];
  if (near) { used.add(near); if (Math.abs(near.openedAt - p.openedAt) < 12e4) same++; }
  console.log(`${p.coin.padEnd(9)} ${p.dir}  canlı ${say(p, p.why ? `${(+p.R).toFixed(2)}R ${p.why}` : 'açık')}\n${' '.repeat(16)}test  ${near ? say(near, `${near.R.toFixed(2)}R ${near.why}`) : 'YOK'}`);
}
for (const q of test.filter(q => !used.has(q))) console.log(`${q.coin.padEnd(9)} ${q.dir}  yalnız testte ${say(q, `${q.R.toFixed(2)}R ${q.why}`)}`);
console.log(`canlıda ${live.length} giriş, testte de olan ${used.size} (aynı dakikada ${same}) · yalnız testte ${test.length - used.size}`);
