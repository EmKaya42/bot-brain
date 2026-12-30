// Research 113: the archive's news-site headlines through the live reader. For every headline that names a coin: the coin's live news score at the check that
// first sees it (quarter hours; without the share of the market's news). In: r116/site.json [{t title, d summary, s source, at seconds}], r116/evren.json (tickers).
// Run: SCRATCH=<work folder> node scripts/r113/olay.mjs            Out: r116/olay.json, r116/olay3.json (only the bot's three feeds) = [[time, coin, score], …]
import { readFileSync, writeFileSync } from 'node:fs';
import { analyzeArticle, newsScores } from '../../lib/news.js';
const D = `${process.env.SCRATCH}/r116/`, Q = 900e3, H = 3.6e6, names = JSON.parse(readFileSync(D + 'evren.json')), OWN = /(coindesk\.com|cointelegraph\.com|decrypt\.co)$/;
const all = JSON.parse(readFileSync(D + 'site.json')).map(h => ({ ...analyzeArticle({ title: h.t, desc: h.d }, names), t: h.at * 1000, s: h.s })).sort((a, b) => a.t - b.t);
for (const [file, A] of [['olay.json', all], ['olay3.json', all.filter(a => OWN.test(a.s))]]) {
  const out = []; let i = 0, j = 0;
  for (const a of A) {
    if (!a.coins.length || !a.score) continue;
    const t = Math.ceil(a.t / Q) * Q; while (j < A.length && A[j].t <= t) j++; while (i < j && A[i].t <= t - 12 * H) i++;
    const r = newsScores(A.slice(i, j).reverse().slice(0, 60), a.coins, t), spill = Math.max(-1, Math.min(1, r.market * .3));
    for (const c of a.coins) { const s = +(r.coins[c].score - spill).toFixed(2); if (Math.abs(s) >= 1) out.push([t, c, s]); }
  }
  writeFileSync(D + file, JSON.stringify(out)); console.log(file, 'başlık', A.length, '· olay adayı (|puan| ≥ 1)', out.length, '· ≥ 2:', out.filter(x => Math.abs(x[2]) >= 2).length, '· ≥ 3:', out.filter(x => Math.abs(x[2]) >= 3).length);
}
