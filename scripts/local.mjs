// Local test: run one or more checks against live market data with a file-based store.
import { runTick } from '../lib/engine.js';
const n = +(process.argv[2] || 1);
for (let i = 0; i < n; i++) {
  const t0 = Date.now();
  const st = await runTick({ source: 'local', force: true });
  console.log(`tick ${st.ticks} in ${Date.now() - t0}ms · charts ${st.stats.charts} · equity ${st.equity} · open ${st.positions.length} · err ${st.lastError}`);
  for (const r of st.matrix) console.log(' ', r.coin.padEnd(5), Object.values(r.charts).map(c => c.vote[0]).join(''), `${r.longs}▲${r.shorts}▼`, 'news', r.news, '→', r.decision, '|', r.reason);
  console.log('  news:', st.news.slice(0, 4).map(a => `[${a.score}${a.coins.length ? ' ' + a.coins : ''}] ${a.title.slice(0, 70)}`).join('\n        '));
  console.log('  log tail:\n   ', st.log.slice(-8).map(l => `${new Date(l.t).toISOString().slice(11, 19)} ${l.type} ${l.coin} ${l.msg}`).join('\n    '));
}
