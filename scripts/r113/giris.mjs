// Research 113 A: the live news rule on the bot's own past SHORT trades (bt/bn/trades_x*_Pqs20gsu60.json): how often would it have blocked an entry or closed
// a position, and how did those trades end?   Run: SCRATCH=<work folder> node scripts/r113/giris.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { analyzeArticle, newsScores } from '../../lib/news.js';
const S = process.env.SCRATCH, H = 3.6e6, names = JSON.parse(readFileSync(S + '/r116/evren.json')), ALIAS = { LUNA2: 'LUNA', TON: 'GRAM', FTM: 'S', EOS: 'A', MKR: 'SKY', MATIC: 'POL', RNDR: 'RENDER' };
const A = JSON.parse(readFileSync(S + '/r116/site.json')).map(h => ({ ...analyzeArticle({ title: h.t, desc: h.d }, names), t: h.at * 1000 })).sort((a, b) => a.t - b.t), T = A.map(a => a.t);
const upto = t => { let a = 0, b = T.length; while (a < b) { const m = (a + b) >> 1; if (T[m] <= t) a = m + 1; else b = m; } return a; };
const score = (coin, t) => { const j = upto(t); let i = j; while (i > 0 && T[i - 1] > t - 12 * H && j - i < 60) i--; return newsScores(A.slice(i, j).reverse(), [coin], t).coins[coin].score; };
const rows = [], seen = new Set();
for (const f of readdirSync(S + '/bt/bn').filter(f => /^trades_x.*_Pqs20gsu60\.json$/.test(f)).sort()) for (const x of JSON.parse(readFileSync(S + '/bt/bn/' + f))) {
  if (x.openedAt < Date.UTC(2021, 10, 1) || x.openedAt > Date.UTC(2025, 11, 3) || seen.has(x.coin + x.openedAt)) continue; seen.add(x.coin + x.openedAt);
  const c0 = x.coin.replace(/^(1000000|1000|1M)(?=[A-Z])/, ''), c = ALIAS[c0] || c0; let out = null;
  for (let t = Math.ceil((x.openedAt + 1) / 900e3) * 900e3; t < x.t && !out; t += 900e3) if (score(c, t) >= 3.5) out = t;
  rows.push({ R: x.R, s: score(c, x.openedAt), out });
}
const st = l => { const n = l.length, m = l.reduce((a, x) => a + x.R, 0) / n, sd = Math.sqrt(l.reduce((a, x) => a + (x.R - m) ** 2, 0) / (n - 1)); return { n, m, se: sd / Math.sqrt(n), win: l.filter(x => x.R > 0).length / n }; };
const say = (name, l, rest) => { const a = st(l), b = st(rest), t = (a.m - b.m) / Math.hypot(a.se, b.se); console.log(`${name.padEnd(34)} ${String(a.n).padStart(5)} işlem · ortalama ${a.m.toFixed(3)}R ± ${a.se.toFixed(3)} · kazanan %${(100 * a.win).toFixed(0)} · ötekilerden fark ${(a.m - b.m).toFixed(3)}R (t ${t.toFixed(1)})`); };
const all = st(rows); console.log('dönem içindeki farklı SHORT işlemi', all.n, '· ortalama', all.m.toFixed(3) + 'R'); const by = (n, f) => say(n, rows.filter(f), rows.filter(x => !f(x)));
by('engellenirdi (puan ≥ +2)', x => x.s >= 2); by('puan ≥ +1', x => x.s >= 1); by('puan ≥ +0,5', x => x.s >= .5); by('puan ≤ −1', x => x.s <= -1); by('puan ≤ −2', x => x.s <= -2); by('açıkken puan ≥ +3,5 (haber çıkışı)', x => x.out);
