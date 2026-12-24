// Research 76: the last 500 hourly candles of every USDT spot pair Binance has closed (exchangeInfo keeps them with status BREAK): the hour of the delisting announcement shows as a joint fall
// usage: NODE_USE_ENV_PROXY=1 node spot.mjs <out folder>
import fs from 'node:fs';
const O = process.argv[2], H = 'https://data-api.binance.vision', get = async u => { for (let k = 0; ; k++) { const r = await fetch(H + u, { signal: AbortSignal.timeout(30000) }).catch(() => null); if (r?.ok) return r.json(); if (k > 4) throw new Error(u + ' ' + r?.status); await new Promise(s => setTimeout(s, 3000 * (k + 1))); } };
const info = await get('/api/v3/exchangeInfo'), all = info.symbols.filter(s => s.quoteAsset === 'USDT'), gone = all.filter(s => s.status !== 'TRADING');
console.log('USDT çifti', all.length, 'kapanmış', gone.length, [...new Set(gone.map(s => s.status))]);
let i = 0; const bad = [];
await Promise.all(Array.from({ length: 6 }, async () => { while (i < gone.length) { const s = gone[i++].symbol, f = `${O}/${s}.json`; if (fs.existsSync(f)) continue; try { const k = await get(`/api/v3/klines?symbol=${s}&interval=1h&limit=500`); fs.writeFileSync(f, JSON.stringify(k.map(x => [x[0], +x[1], +x[2], +x[3], +x[4], +x[7]]))); } catch (e) { bad.push(s); } } }));
console.log('kaydedildi', fs.readdirSync(O).length, 'olmayan', bad.join(' '));
