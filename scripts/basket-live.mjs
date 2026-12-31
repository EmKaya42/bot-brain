// Checks the live basket: recomputes the target for the day it was last set from OKX's data and compares it with the bot's positions.
// Save the answer of /api/state?tick=0&r=<n> (Vercel MCP web_fetch_vercel_url), then: NODE_USE_ENV_PROXY=1 node scripts/basket-live.mjs <file>
import fs from 'node:fs';
import { CONFIG as C } from '../lib/config.js';
import { okxCandles, okxTakerDays } from '../lib/sources.js';
import { basketTarget, universe } from '../lib/basket.js';

const raw = fs.readFileSync(process.argv[2], 'utf8'), o = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)), s = typeof o.text === 'string' ? JSON.parse(o.text) : o;
const b = s.basket, B = C.BASKET, DAY = 864e5, day = b.day, iso = t => new Date(t).toISOString().slice(0, 16), sleep = ms => new Promise(r => setTimeout(r, ms));
const list = (await (await fetch('https://www.okx.com/api/v5/public/instruments?instType=SWAP')).json()).data.filter(x => x.settleCcy === 'USDT' && x.state === 'live' && (!x.instCategory || x.instCategory === '1') && !['pre_market', 'rebase_contract'].includes(x.ruleType)).map(x => x.instId.split('-')[0]).filter(c => !B.skip.includes(c));
const K = {}, run = async (cs, f) => { for (let i = 0; i < cs.length; i += 12) { await Promise.all(cs.slice(i, i + 12).map(c => f(c).catch(() => {}))); await sleep(700); } };
const read = async c => { K[c] = (await okxCandles(c, '1Dutc', 100)).filter(x => x.done !== false && x.t <= day); };
await run(list, read); await run(list.filter(c => !K[c]), read);
const need = [...new Set(Array.from({ length: B.tranches }, (_, i) => universe(K, day - i * DAY, B).map(r => r.coin)).flat())]; let thin = 0;
if (B.flow) await run(need, async c => { const F = new Map((await okxTakerDays(c, 25)).map(x => [x.t, x])); for (const x of K[c]) { const y = F.get(x.t); if (y) { x.b = y.b; x.s = y.s; } } const k = K[c].find(x => x.t === day); if (!k || !(k.b + k.s >= 0.9 * k.v)) thin++; });
const T = basketTarget(K, day, B), eq = b.half?.usd || B.share * s.equity, rows = [...new Set([...Object.keys(T.w), ...Object.keys(b.pos)])].map(c => ({ c, want: (T.w[c] || 0) * eq, has: b.pos[c] ? b.pos[c].q * (b.half?.w[c]?.[2] || b.pos[c].ref) : 0 }));
const diff = rows.map(r => ({ ...r, d: r.has - r.want })).sort((a, z) => Math.abs(z.d) - Math.abs(a.d)), sum = f => rows.reduce((a, r) => a + f(r), 0);
console.log(`sepet günü ${iso(day)} · kural ${b.rule || 'range'} · okunan ${Object.keys(K).length}/${list.length} coin, sıralanan ${T.n}, alıcı verisi eksik ${thin}/${need.length}`);
console.log(`hedef: ${rows.filter(r => r.want > 0).length} LONG ${sum(r => Math.max(r.want, 0)).toFixed(0)}$, ${rows.filter(r => r.want < 0).length} SHORT ${sum(r => -Math.min(r.want, 0)).toFixed(0)}$ · botta: ${rows.filter(r => r.has > 0).length} LONG ${sum(r => Math.max(r.has, 0)).toFixed(0)}$, ${rows.filter(r => r.has < 0).length} SHORT ${sum(r => -Math.min(r.has, 0)).toFixed(0)}$`);
console.log(`toplam fark ${sum(r => Math.abs(r.has - r.want)).toFixed(1)}$ (${(sum(r => Math.abs(r.has - r.want)) / sum(r => Math.abs(r.want)) * 100).toFixed(1)}%; küçük farklar normal, en az işlem ${B.minTrade * 100}%) · en büyükler: ${diff.slice(0, 8).map(r => `${r.c} ${r.has.toFixed(1)}/${r.want.toFixed(1)}`).join(' · ')}`);
// A coin tied to a dollar or to gold would get the biggest weight of its side (calmer = more) and earn nothing: it belongs into BASKET.skip.
const calm = Object.keys(K).length ? universe(K, day, B).filter(r => r.vol < 0.01).map(r => `${r.coin} (günde %${(r.vol * 100).toFixed(2)})`) : [];
console.log(calm.length ? `BAK: fiyatı neredeyse hiç oynamayan coin: ${calm.join(', ')} · lib/config.js BASKET.skip listesine mi ait?` : 'fiyatı sabit duran coin yok');
