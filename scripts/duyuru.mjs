// What the exchanges announce about the addresses this project reads: OKX's change log and Binance's spot change log. Nobody tells a program when an address is
// going to be closed: only by chance I saw on 30 Dec 2026 that OKX shuts the port of the panel's live prices on 11 Jan 2027.
// usage: NODE_USE_ENV_PROXY=1 node scripts/duyuru.mjs <day of the last look, yyyy-mm-dd>
// Prints what is announced for the future and every section since that day; ">>" and the whole text where it touches something the project uses.
// Then OKX's own notices since that day (coins that leave or are exchanged, API changes), the crypto contracts with an end date and the planned breaks of the exchange.
const since = process.argv[2] || '';
if (!/^\d{4}-\d\d-\d\d$/.test(since)) { console.error('kullanım: node scripts/duyuru.mjs <son bakılan gün, yyyy-aa-gg>'); process.exit(2); }
const get = async u => { const r = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(60e3) }); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.text(); };
// the names their logs use for what lib/, api/ and public/ read (paths are rarely written there)
const OURS = {
  okx: /instruments|ticker|candle|funding rate|open interest|option (summary|market)|mark price|index price|delivery|exercise|taker|trading (data|statistics)|wss:|websocket|ws\.okx|www\.okx|domain|breaking|rename|rebase|delist|discontinu|decommission|retire|instCategory|trading fee|fee (scheme|rates?\b)/i,
  binance: /kline|aggtrade|data-api|market data only|base endpoint|breaking|decommission|retire|delist/i,
};
const plain = h => h.replace(/<(script|style)[^>]*>[^]*?<\/\1>/g, '').replace(/<h([1-3])[^>]*>([^]*?)<\/h\1>/g, (_, n, x) => `\n\n${'#'.repeat(n)} ${x.replace(/<[^>]+>/g, '').trim()}\n`)
  .replace(/<(li|p|tr|br|div)[^>]*>/g, '\n').replace(/<[^>]+>/g, '').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n');
let trouble = 0;
function show(name, text, head, ours) {
  const parts = text.split(new RegExp(`\\n(?=${head} (?:Upcoming|\\d{4}-\\d\\d-\\d\\d))`)).filter(p => p.startsWith(head + ' ')), days = parts.filter(p => /^#+ \d/.test(p));
  // a page that was rebuilt must not look like "nothing new"
  if (days.length < 30) { trouble++; console.log(`${name}: sayfa beklenen gibi değil (${days.length} tarihli bölüm): elle bak`); return; }
  const fresh = parts.filter(p => /^#+ Upcoming/.test(p) || p.match(/\d{4}-\d\d-\d\d/)[0] >= since);
  console.log(`\n${name}: ${days.length} tarihli bölüm, en yenisi ${days.map(p => p.match(/\d{4}-\d\d-\d\d/)[0]).sort().at(-1)} · ${since} gününden beri ya da ileri tarihli ${fresh.length}`);
  for (const p of fresh) {
    const [first, ...rest] = p.split('\n'), day = first.replace(/^#+ /, ''), items = rest.join('\n').split(new RegExp(`\\n(?=${head}# )`)).filter(x => x.trim());
    for (const x of items) {
      const hit = ours.test(x), t = x.trim().replace(/^#+ /, '').split('\n'); console.log(`${hit ? '>>' : '  '} ${day} · ${t[0].slice(0, 150)}`);
      if (hit) console.log(t.slice(1).join(' ').slice(0, 900).replace(/^/, '      '));
    }
  }
}
for (const [name, url, head, ours, read] of [
  ['OKX', 'https://www.okx.com/docs-v5/log_en/', '#', OURS.okx, plain],
  ['Binance', 'https://raw.githubusercontent.com/binance/binance-spot-api-docs/master/CHANGELOG.md', '###', OURS.binance, x => x],
]) { try { show(name, '\n' + read(await get(url)), head, ours); } catch (e) { trouble++; console.log(`${name}: okunamadı (${e.message})`); } }
const api = async p => { const j = JSON.parse(await get('https://www.okx.com/api/v5' + p)); if (j.code !== '0') throw new Error(`${p}: ${j.msg || j.code}`); return j.data; }, when = ms => new Date(+ms).toISOString().slice(0, 16).replace('T', ' ');
try {
  const swaps = (await api('/public/instruments?instType=SWAP')).filter(x => x.settleCcy === 'USDT' && x.instCategory === '1'), ours = new Set(swaps.map(x => x.instId.split('-')[0]));
  if (ours.size < 100) throw new Error(`yalnız ${ours.size} kripto kontratı geldi`);
  console.log(`\nOKX duyuruları (${since} gününden beri; >> = adı geçen coinin vadelisi var)`); let n = 0;
  for (const type of ['announcements-delistings', 'announcements-api']) for (const x of (await api(`/support/announcements?annType=${type}&page=1`))[0].details) {
    if (when(x.pTime) < since) continue;
    const c = [...new Set(x.title.match(/\b[A-Z0-9]{2,}\b/g))].filter(k => k !== 'API' && ours.has(k)); n++; console.log(`${c.length || type.endsWith('api') ? '>>' : '  '} ${when(x.pTime).slice(0, 10)} · ${x.title.trim()}${c.length ? ` [${c.join(' ')}]` : ''}`);
  }
  if (!n) console.log('   yeni duyuru yok');
  const end = swaps.filter(x => x.expTime); console.log(`bitiş günü konmuş kripto kontratı: ${end.map(x => `${x.instId.split('-')[0]} ${when(x.expTime)} UTC`).join(' · ') || 'yok'}`);
  const stop = await api('/system/status'); console.log(`planlı bakım: ${stop.map(x => `${when(x.begin)} – ${when(x.end)} UTC ${x.title} (${x.state})`).join(' · ') || 'yok'}`);
} catch (e) { trouble++; console.log(`OKX duyuruları: okunamadı (${e.message})`); }
process.exit(trouble ? 1 : 0);
