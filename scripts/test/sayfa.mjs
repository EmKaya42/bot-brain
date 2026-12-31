// Opens the five pages of public/ in the small made-up browser of dom.mjs, with samples written by the other tests, and presses everything there is to press:
//   · no script error, no broken markup, no "undefined" / "NaN" anywhere, no text of the outside world taken for HTML
//   · the numbers on the main panel are calculated a second time, also while live prices come in
//   · first visit, server errors, answers in the wrong order, no network
//   · a page left open asks the server no more often than there is something new
//   · every id a script asks for exists; every file a page links to is there; no old .gz copy that would replace a page at the build
// Run: node scripts/test/sayfa.mjs [name] · V=1 lists the cases · KAYIT=<folder with samples> (without it the samples are made first, ~15 s)
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Page, PUBLIC } from './dom.mjs';
import { run } from './piyasa.mjs';
import { okunus } from './okunus.mjs';
import { LABELS } from '../../lib/news.js';

const ROOT = join(import.meta.dirname, '../..'), PAGES = readdirSync(PUBLIC).filter(f => f.endsWith('.html'));

// ---- samples
const own = process.env.KAYIT ? null : mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'sayfa-')), DIR = process.env.KAYIT || own;
if (own) process.on('exit', () => rmSync(own, { recursive: true, force: true }));
const start = (cmd, args, out) => new Promise(done => { const p = spawn(cmd, args, { cwd: ROOT, env: { ...process.env, KAYIT: DIR, LIB: '', V: '' }, stdio: ['ignore', out ? openSync(join(DIR, out), 'w') : 'ignore', 'ignore'] }); p.on('error', () => done(-1)); p.on('close', done); });
if (own) {
  const node = (...a) => start(process.execPath, a.map((x, i) => (i ? x : `scripts/test/${x}`)));
  await Promise.all([node('motor.mjs', '3', '1'), node('hisse.mjs', '130', '1'), node('opsiyon.mjs'), node('turev.mjs'), start('python3', ['-m', 'pumpbot.tests.ornek'], 'pump.jsonl')]);
}
// the storage reads its setting once, when it is loaded: here every record is a local file, also for the answers of api/ below
const FILE = join(DIR, `acik-${process.pid}.json`); Object.assign(process.env, { LOCAL_STORE: '1', LOCAL_STORE_FILE: FILE, LOCAL_STOCKS_FILE: FILE });
const { pumpAnswer } = await import('../../lib/pumpbot.js');
const read = name => JSON.parse(readFileSync(join(DIR, name + '.json'), 'utf8')), copy = x => structuredClone(x);
const pump = existsSync(join(DIR, 'pump.jsonl')) ? Object.fromEntries(readFileSync(join(DIR, 'pump.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => { const d = JSON.parse(l); return [d.name, d]; })) : {};

// ---- helpers
// Every free text of a sample gets a piece of HTML at its end. If a page puts it on the screen as HTML, dom.mjs builds an <img onerror> from it.
const EVIL = ` <img src=x onerror="hata()">&"'`, FREE = new Set(['reason', 'msg', 'title', 'why', 'text', 'past', 'name', 'src', 'desc', 'outlook', 'prot', 'lastError', 'err', 'rateNote', 'asOf', 'thoughts', 'symbol', 'veto', 'errors', 'venue', 'blocked', 'broke', 'error']);
function evil(x, key) {
  if (typeof x === 'string') return FREE.has(key) ? x + EVIL : x;
  if (Array.isArray(x)) return x.map(y => evil(y, key)); if (!x || typeof x !== 'object') return x;
  return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, evil(v, k)]));
}
const num = s => { const t = String(s).replace(/\s/g, ''), m = t.match(/[−-]?\$?[−-]?[\d,]*\.?\d+/); return m ? +m[0].replace(/[$,]/g, '').replace('−', '-') : NaN; };      // "−$1,234.50" → -1234.5
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, beklenen ${b}`);
const clean = (p, what) => { p.scan(what); for (const e of p.document.body.walk()) if (e.tag === 'img' && e.attrs.has('onerror')) p.report(`${what}: metin HTML olarak yorumlandı (${e.parent.tag}.${e.parent.className})`); assert.deepEqual(p.trouble, [], what); };
const failed = msg => ({ status: 500, data: { error: msg } });

const T = {};

T['bütün sayfalar: kimlikler, bağlantılar, dosyalar'] = async () => {
  assert.deepEqual(PAGES, ['borsa.html', 'index.html', 'lab.html', 'pump.html', 'turev.html']);
  const files = []; const list = d => { for (const f of readdirSync(join(PUBLIC, d), { withFileTypes: true })) f.isDirectory() ? list(join(d, f.name)) : files.push(join(d, f.name)); }; list('');
  assert.deepEqual(files.filter(f => /\.(gz|br|bak|orig)$|~$/.test(f)), [], 'kopya dosya: derlemede sayfanın üstüne yazılabilir');
  const there = u => u === '/' || u === './' || files.includes(u.replace(/^\.?\//, '').split(/[?#]/)[0]) || /^\.?\/?icons\/.*\.png$/.test(u);      // the PNG icons are drawn at the build (scripts/icons.mjs)
  for (const f of PAGES) {
    const html = readFileSync(join(PUBLIC, f), 'utf8'), scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]); assert.equal(scripts.length, 1, f);
    const ids = new Set([...html.matchAll(/\bid="([\w-]+)"/g)].map(m => m[1])), asked = new Set([...scripts[0].matchAll(/\$\('([\w-]+)'\)/g)].map(m => m[1]));
    assert.deepEqual([...asked].filter(x => !ids.has(x)), [], `${f}: olmayan kimlik isteniyor`);
    const css = new Set([...html.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1])), used = new Set([...html.matchAll(/var\((--[\w-]+)/g)].map(m => m[1]));
    assert.deepEqual([...used].filter(x => !css.has(x) && !scripts[0].includes(`'${x}'`)), [], `${f}: tanımsız renk değişkeni`);
    for (const [, u] of html.replace(/<script>[\s\S]*<\/script>/g, '').matchAll(/\b(?:href|src)="([^"]+)"/g)) if (!/^(https?:|data:|#)/.test(u)) assert.ok(there(u), `${f}: dosya yok: ${u}`);
    assert.match(html, /<meta name="viewport" content="[^"]*width=device-width/, f); assert.match(html, /<html lang="tr"/, f);
    assert.doesNotMatch(scripts[0], /\.to(Upper|Lower)Case\(\)/, `${f}: Türkçede i'nin büyüğü İ: toLocaleUpperCase('tr')`);
  }
  for (const [, u] of readFileSync(join(PUBLIC, 'sw.js'), 'utf8').match(/FILES = \[(.*?)\]/s)[1].matchAll(/'([^']+)'/g)) assert.ok(there(u), 'sw.js: ' + u);
  for (const i of JSON.parse(readFileSync(join(PUBLIC, 'manifest.webmanifest'), 'utf8')).icons) assert.ok(there(i.src), 'manifest: ' + i.src);
};

// ---- main panel
// A rule for a narrow screen counts only when no general rule for the same thing stands further down in the file (30 Dec 2026: seven phone rules of the derivatives page had never worked)
T['telefon kuralları: sonra gelen genel bir kural onları ezmez'] = () => {
  const cancelled = html => {
    const css = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('').replace(/\/\*[\s\S]*?\*\//g, ''), rules = [], out = [];
    const list = (text, media) => { for (let i = 0; i < text.length;) { const j = text.indexOf('{', i); if (j < 0) break; const head = text.slice(i, j).trim(); let k = j + 1; for (let d = 1; d; k++) d += text[k] === '{' ? 1 : text[k] === '}' ? -1 : 0; const body = text.slice(j + 1, k - 1); i = k;
      if (head.startsWith('@media')) list(body, head); else if (!head.startsWith('@')) rules.push({ media, sel: head.split(',').map(s => s.trim()), props: body.split(';').filter(p => p.includes(':')).map(p => [p.slice(0, p.indexOf(':')).trim(), p.slice(p.indexOf(':') + 1).trim()]) }); } };
    list(css, ''); assert.ok(rules.length > 30 && rules.some(r => r.media.includes('width')));
    const same = (p, q) => p === q || p !== 'border-radius' && p.startsWith(q + '-');      // font also sets font-size
    rules.forEach((r, i) => { if (/width|height/.test(r.media)) for (const s of r.sel) for (const [p, v] of r.props) for (const q of rules.slice(i + 1)) if (!q.media && q.sel.includes(s)) for (const [p2, v2] of q.props) if (same(p, p2) && v !== v2 && !v.includes('!important')) out.push(`${s} { ${p}: ${v} } ← ${p2}: ${v2}`); });
    return out;
  };
  for (const f of PAGES) assert.deepEqual(cancelled(readFileSync(join(PUBLIC, f), 'utf8')), [], f);
  assert.deepEqual(cancelled('<style>' + '.a{top:0}'.repeat(31) + '@media(max-width:600px){.b{font-size:9px;gap:1px}.c{gap:2px}}.b{font:700 17px x;gap:1px}@media(max-width:500px){.c{gap:9px}}</style>'), ['.b { font-size: 9px } ← font: 700 17px x']);
};
// A thing the page hides stays hidden: `.more{display:block}` had shown a button that was not there (30 Dec 2026)
T['gizlenen şey gizli kalır: hiçbir kural onu yeniden göstermez'] = () => {
  const weight = s => [(s.match(/#[\w-]+/g) || []).length, (s.match(/\.[\w-]+|\[[^\]]+\]/g) || []).length, s.split(/\s+/).filter(x => /^[a-z]/i.test(x)).length], above = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i]; return true; };
  const visible = (file, html) => {
    const p = new Page(file, { answer: () => new Promise(() => {}) }), rules = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('').replace(/\/\*[\s\S]*?\*\//g, '').replace(/@[^{]*\{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g, '$1').matchAll(/([^{}]+)\{([^{}]*)\}/g);
    const display = [...rules].flatMap(([, sel, body], i) => { const v = body.match(/(?:^|;)\s*display\s*:\s*([^;!]+)(!important)?/); return v ? sel.split(',').map(s => s.trim()).filter(s => !/[:>+~]/.test(s)).map(s => ({ s, v: v[1].trim(), rank: [v[2] ? 1 : 0, ...weight(s), i] })) : []; });
    const ids = new Set([...html.matchAll(/\$\('([\w-]+)'\)\.hidden = /g)].map(m => m[1])), out = [];
    for (const e of p.document.walk()) if (e.hidden || ids.has(e.id)) { e.hidden = true; const best = display.filter(r => e.matches(r.s)).reduce((a, r) => (!a || above(r.rank, a.rank) ? r : a), null); if (best && best.v !== 'none') out.push(`${e.tag}#${e.id}.${e.className}: ${best.s} { display: ${best.v} }`); }
    return [out, ids.size];
  };
  const all = {}; for (const f of PAGES) { const [out, n] = visible(f, readFileSync(join(PUBLIC, f), 'utf8')); assert.deepEqual(out, [], f + ': gizlenen şey görünür'); all[f] = n; } assert.ok(all['index.html'] >= 2 && all['pump.html'] >= 5, 'gizlenen şey sayısı ' + JSON.stringify(all));
  assert.deepEqual(visible('pump.html', readFileSync(join(PUBLIC, 'pump.html'), 'utf8').replace('[hidden]{display:none!important}', ''))[0], ['button#more.more: .more { display: block }']);
};
const ana = (s, now, opt = {}) => new Page('index.html', { now, answer: url => (url.startsWith('api/state') ? s : new Error('no answer')), ...opt });
async function everything(p, clicks, what) { for (const [name, sel, n = 99] of clicks) { const l = typeof sel === 'string' ? p.$$(sel) : sel(); for (const el of l.slice(0, n)) { await p.click(el); p.scan(`${what} · ${name}`); } } }

for (const name of ['ilk', 'dolu', 'son']) for (const width of [412, 1400]) T[`ana panel (${name}, ${width}): açılış, düğmeler, sayılar`] = async () => {
  const { now, state } = read('ana_' + name), s = evil(state), p = ana(s, now, { width }); await p.pass(1500); clean(p, 'açılış');
  assert.equal(num(p.text('#equity')), s.equity); assert.equal(num(p.text('#rNow')), s.equity); assert.equal(num(p.text('#s-bal')), +s.balance.toFixed(2));
  near(num(p.text('#mDD').replace('%', '')), -s.stats.maxDD, 0.051, 'düşüş');
  assert.equal(p.$$('#posList .pcard').length, s.positions.length); assert.equal(p.$$('#mxBody tr').length, s.matrix.length || 1); assert.equal(p.$$('#newsList a').length, s.news.length);
  assert.equal(p.text('#kT'), String(s.stats.trades)); assert.equal(p.text('#kW'), String(s.stats.wins)); assert.equal(p.text('#s-ticks'), String(s.ticks));
  const lose = s.positions.map(x => (x.dir === 'SHORT' ? x.sl - x.entry : x.entry - x.sl) * x.qty).filter(x => x > 0).reduce((a, x) => a + x, 0); near(+p.text('#s-risk').match(/%([\d.]+)$/)[1], lose / s.equity * 100, 0.0051, 'açık risk');
  assert.equal(p.text('#posInfo'), `${s.positions.length}/${s.maxNow ?? s.config.maxOpen}`); assert.match(p.text('#statusTag'), /CANLI/);
  const b = s.basket, rows = p.$$('#bskG .br'); assert.equal(p.$('#bsk').hidden, !b); assert.equal(rows.length, Object.keys(b?.pos || {}).length);
  if (b) { near(num(p.text('#bkT')), b.net + rows.reduce((a, r) => a + num(r.querySelector('span').textContent), 0), 0.006 * rows.length + 0.006, 'sepet toplamı'); near(num(p.text('#bkT')), b.net + Object.values(b.pos).reduce((a, x) => a + x.q * (x.m - x.e), 0), 0.006, 'sepet toplamı'); }
  assert.ok(p.drawn > 50, 'eğri çizilmedi');
  await everything(p, [['tüm coinler', '#mxMore'], ['coin satırı', '#mxBody tr[data-why]'], ['pozisyon', '.pcard'], ['tüm pozisyonlar', '#posMore'], ['sepet', '#bskMore'], ['kontrol', '#checkBtn'], ['ekranı açık tut', '#wakeBtn']], name);
  assert.equal(p.$$('.whyrow').length, 0, 'yenilemeden sonra açık satır kalmadı'); await p.pass(60e3); clean(p, 'düğmelerden sonra');
  if (width < 900 && s.matrix.length) { const tr = p.$('#mxBody tr'); await p.click(tr); assert.equal(p.text('.whyrow td'), s.matrix[0].reason.replace(/\s+/g, ' ').trim()); clean(p, 'neden satırı'); await p.click(tr); assert.equal(p.$$('.whyrow').length, 0); }
};

T['ana panel: canlı fiyatlar gelince bütün tutarlar birlikte değişir'] = async () => {
  const { now, state: s } = read('ana_dolu'), p = ana(s, now); await p.pass(1000);
  const ws = p.sockets[0]; ws.readyState = 1; ws.onopen(); const subs = JSON.parse(ws.sent[0]).args.map(a => a.instId.replace('-USDT-SWAP', ''));
  assert.deepEqual([...subs].sort(), [...new Set([...s.matrix.map(r => r.coin), ...s.positions.map(x => x.coin), ...Object.keys(s.basket.pos)])].sort(), 'abone olunan coinler');
  const base = Object.fromEntries([...s.matrix.map(r => [r.coin, r.price]), ...Object.entries(s.basket.pos).map(([c, x]) => [c, x.m]), ...s.positions.map(x => [x.coin, x.mark])]);
  for (let round = 1; round <= 3; round++) {
    const px = Object.fromEntries(subs.map((c, i) => [c, +(base[c] * (1 + 0.01 * Math.sin(i * 7 + round * 3))).toPrecision(8)]));
    ws.onmessage({ data: 'pong' }); ws.onmessage({ data: 'not json' }); ws.onmessage({ data: JSON.stringify({ event: 'subscribe' }) });
    ws.onmessage({ data: JSON.stringify({ data: subs.map(c => ({ instId: c + '-USDT-SWAP', last: String(px[c]) })) }) }); await p.pass(1200); clean(p, 'canlı ' + round);
    const upnl = s.positions.map(x => (x.dir === 'LONG' ? 1 : -1) * (px[x.coin] - x.entry) * x.qty), bk = Object.entries(s.basket.pos).map(([c, x]) => [c, x.q * (px[c] - x.e)]), sum = l => l.reduce((a, x) => a + x, 0), eq = s.balance + sum(upnl) + sum(bk.map(x => x[1]));
    near(num(p.text('#equity')), eq, 0.0051, 'sermaye'); near(num(p.text('#bkT')), s.basket.net + sum(bk.map(x => x[1])), 0.0051, 'sepet');
    near(num(p.text('#eqDelta')), eq - s.startBalance, 0.0051, 'fark'); near(num(p.text('#kD')), eq - s.day.eq, 0.0051, 'bugün'); near(num(p.text('#rNow')), eq, 0.0051, 'sonuç kutusu');
    assert.ok(p.text('#summary').includes(`$${eq.toFixed(2)}`), `özet başka bir tutar gösteriyor: ${p.text('#summary').slice(0, 120)}, sermaye ${eq.toFixed(2)}`);
    s.positions.forEach((x, i) => near(num(p.text('#pu-' + x.id)), upnl[i], 0.0051, x.id)); for (const [c, v] of bk) near(num(p.text('#bk-' + c)), v, 0.0051, c);
    for (const r of s.matrix) near(+p.text('#px-' + r.coin).replace(/,/g, ''), px[r.coin], px[r.coin] * 1e-3, r.coin);
  }
  ws.onclose(); await p.pass(6000); assert.equal(p.sockets.length, 2, 'bağlantı koparsa yeniden bağlanır'); clean(p, 'yeniden bağlanma');
  // a refresh of the page falls into the five seconds before the reconnect: still one connection only
  p.sockets[1].readyState = 1; p.sockets[1].onopen(); p.sockets[1].onclose(); await p.click('#checkBtn'); await p.pass(20e3); assert.equal(p.sockets.length, 3, 'aynı anda iki bağlantı');
};

// The bot's rules changed last on 26 December 2026 03:34 UTC at 963.83 $. The panel says what the account earned since then and what the same number of days brought in the past.
T['ana panel: bugünkü kuralların sonucu ve geçmişteki aralık'] = async () => {
  const since = Date.UTC(2026, 11, 26, 3, 34), { state } = read('ana_dolu'), line = async (days, o = {}) => {
    const s = { ...copy(state), createdAt: since - 11 * 864e5, lastTick: since + days * 864e5, ...o }, p = ana(s, s.lastTick + 6e4); await p.pass(1500); clean(p, `${days} gün`);
    const t = p.text('#summary').match(/Bugünkü kurallarla.*?\.(?= )/)?.[0]; if (t) near(num(p.text('#smR')), s.equity - 963.83, 0.0051, 'sonuç'); return t; };
  const won = `+$${(state.equity - 963.83).toFixed(2)}`, past = (mid, bad, good) => `Bugünkü kurallarla (26 Ara'dan beri) ${won}; geçmişte bu kadar günde ortası ${mid}, kötüsü ${bad}, iyisi ${good} oldu.`;
  assert.equal(await line(2.5), past('+$0', '−$18', '+$28')); assert.equal(await line(45), past('+$29', '−$56', '+$138')); assert.equal(await line(75), past('+$53', '−$58', '+$178')); assert.equal(await line(120), past('+$91', '−$45', '+$247'));
  for (const days of [0.5, 120.01]) assert.equal(await line(days), `Bugünkü kurallarla (26 Ara'dan beri) ${won}.`);
  assert.equal(await line(-0.1), undefined, 'kurallar başlamadan'); assert.equal(await line(9, { createdAt: since + 1 }), undefined, 'hesap sonradan açılmışsa');
};

T['ana panel: işlem başı risk ve koruma sınırı yuvarlanmadan yazar'] = async () => {
  const { state } = read('ana_dolu'), show = async (o, mult) => { const s = copy(state); Object.assign(s.config, o); s.learn.riskMult = mult; const p = ana(s, s.lastTick + 6e4); await p.pass(1500); clean(p, 'risk ' + s.config.risk); return [p.text('#r-risk'), p.$('#ag-size').title, p.text('#s-learn')]; };
  assert.deepEqual([state.config.risk, state.config.gb.pct], [0.001125, 0.0135]); const [line, title, half] = await show({}, 0.5);
  assert.match(line, /^%0\.1125 risk · .* · koruma %1\.35$/); assert.match(title, /hesabın %1\.35'i kadar geri verirse/); assert.match(half, /^risk %0\.056[23]$/);
  const [old, was, full] = await show({ risk: 0.01, gb: { pct: 0.03, h: 24, risk: 0.5 } }, 1); assert.match(old, /^%1 risk · .* · koruma %3$/); assert.match(was, /hesabın %3'ü kadar geri verirse/); assert.match(full, /^\d+ kural$/);
};
T['ana panel: sayıların eki okunduğu gibi'] = async () => {
  const { state } = read('ana_dolu'), n = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 101, 110, 142, 200, 1000, 1100];
  for (let i = 0; i < n.length; i += 2) {
    const [w, l] = [n[i], n[i + 1]], s = copy(state); Object.assign(s.stats, { wins: w, losses: l, trades: w + l }); s.scan.liquid = l; const p = ana(s, s.lastTick + 6e4); await p.pass(1500); clean(p, w + ' ve ' + l);
    assert.ok(p.text('#summary').includes(`Kapanan ${w + l} işlemin ${w}${okunus(w)} kazandı, ${l}${okunus(l)} kaybetti.`), p.text('#summary').slice(-90)); assert.ok(p.text('#r-charts').includes(` · ${l}${okunus(l)}${/[ıu]$/.test(okunus(l)) ? 'nda' : 'nde'} işlem açılabilir`), p.text('#r-charts'));
  }
};
T['ana panel: sermaye grafiğinde kapanan işlemler çizginin üstünde, yeni kuralların başladığı yer işaretli'] = async () => {
  const since = Date.UTC(2026, 11, 26, 3, 34), H = 3.6e6, { state } = read('ana_dolu'), t0 = since - 40 * H, now = since + 60 * H, shut = (h, pnl) => ({ ...state.closed[0], coin: 'AAA', dir: 'SHORT', pnl, R: pnl, why: 'x', entry: 1, exit: 1, openedAt: t0, closedAt: t0 + h * H });
  const draw = async o => { const s = { ...copy(state), createdAt: t0, startBalance: 1000, equity: 1000, lastTick: now, curve: [[t0, 1000], [t0 + 20 * H, 1200], [t0 + 30 * H, 900]], closed: [shut(20, 1), shut(5, 1), shut(25, -1), shut(100, -1), shut(-1, 1), shut(101, 1)], ...o }, p = ana(s, now + 6e4); await p.pass(1500); clean(p, 'grafik'); return p.drawing; };
  const d = await draw(), at = d.filter(x => x[0] === 'arc').map(x => x.slice(1, 3)), line = d.slice(d.findLastIndex(x => x[0] === 'moveTo' && Math.abs(x[1] - 50) < 1e-9)).filter(x => x[0] === 'moveTo' || x[0] === 'lineTo').slice(0, 4).map(x => x.slice(1));
  const X = h => line[0][0] + (line[3][0] - line[0][0]) * h / 100, Y = v => line[0][1] + (line[1][1] - line[0][1]) * (v - 1000) / 200;
  assert.equal(at.length, 5, 'dört kapanış ve bugün; ilk noktadan önceki ve son kontrolden sonraki çizilmez'); [[20, 1200], [5, 1050], [25, 1050], [100, 1000], [100, 1000]].forEach(([h, v], i) => { near(at[i][0], X(h), 1e-6, `${h}. saat`); near(at[i][1], Y(v), 1e-6, `${v} $`); });
  const mark = x => x.findIndex(k => k[0] === 'fillText' && k[1] === 'yeni kurallar'), i = mark(d), stroke = d.slice(0, i).findLast(k => k[0] === 'moveTo'); assert.ok(i > 0, 'işaret yok'); near(stroke[1], X(40), 1e-6, 'işaretin yeri'); assert.ok(d[i][2] > X(40), 'yazı çizginin sağında');
  assert.ok((m => m[mark(m)][2] < 50 + (X(100) - 50) * 0.8)(await draw({ curve: [[since - 80 * H, 1000], [since + H, 990]], lastTick: since + 20 * H })), 'sağa yakınsa yazı solunda');
  assert.equal(mark(await draw({ createdAt: since + 1 })), -1); assert.equal(mark(await draw({ curve: [[since + H, 990], [since + 2 * H, 991]] })), -1, 'grafik daha sonra başlıyorsa');
};

T['ana panel: bugünden eski bir saat, günüyle birlikte yazılır'] = async () => {
  const { now, state } = read('ana_dolu'), s = copy(state), H = 3.6e6, day = t => new Date(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }), time = t => new Date(t).toLocaleTimeString('tr-TR', { hour12: false }), old = now - 36 * H, older = now - 50 * H, today = now - 60e3;
  s.positions[0].openedAt = old; s.positions[1].openedAt = today; s.learn.lessons = [{ ...s.learn.lessons[0], t: old, text: 'ders' }];
  s.log = [[older, 'ENTER', 'AAA', 'ilk'], [older + 6e4, 'SCAN', '', 'aynı gün'], [today, 'SCAN', '', 'bugün']].map(([t, type, coin, msg]) => ({ t, type, coin, msg }));
  const p = ana(s, now); await p.pass(1500); assert.notEqual(day(old), day(today));
  assert.deepEqual(p.$$('#posList .pcard').slice(0, 2).map(c => c.textContent.match(/AÇILIŞ\s*(.*?)\s*GRAFİKLER/s)[1]), [`${day(old)} ${time(old).slice(0, 5)}`, time(today)]);
  assert.ok(p.text('#summary').includes(`Son hareket ${day(older)} ${time(older).slice(0, 5)}: AAA pozisyonu açıldı`), p.text('#summary')); assert.equal(p.$('#ag-learn').title, `${day(old)} ${time(old).slice(0, 5)} · ders`);
  assert.deepEqual(p.$$('#term .ln').map(l => l.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean).map(l => l.match(/──.*──|ilk|aynı gün|bugün/)[0]), [`── ${day(older)} ──`, 'ilk', 'aynı gün', `── ${day(today)} ──`, 'bugün']); clean(p, 'günler');
};

T['ana panel: son hareket, bir kısmı kapanan işlemle tamamı kapananı ayırır'] = async () => {
  const { now, state } = read('ana_dolu'), line = async (type, msg) => { const s = copy(state); s.log = [{ t: now - 60e3, type, coin: 'AAA', msg }]; const p = ana(s, now); await p.pass(500); clean(p, msg); return p.text('#summary').match(/Son hareket [\d:]+: (.*?)\./)?.[1]; };
  assert.equal(await line('EXIT', "SHORT +1R · pozisyonun %50'si kârla kapatıldı · +$0.97 · kalan %50 · bakiye $1000.97"), 'AAA pozisyonunun bir kısmı kapandı');   // the texts of lib/engine.js, fixed in sahne.mjs
  assert.equal(await line('EXIT', 'SHORT iz süren stop çalıştı · +1.1R · +$2.15 (toplam) · bakiye $1002.15'), 'AAA pozisyonu kapandı');
  assert.equal(await line('EXIT', 'SHORT sinyal döndü · 3/4 grafik LONG · -0.5R · -$0.64 · bakiye $952.55'), 'AAA pozisyonu kapandı');
  assert.equal(await line('ENTER', 'SHORT 4/4'), 'AAA pozisyonu açıldı');
};

T['ana panel: haber puanının sebebi Türkçe yazılır'] = async () => {
  const { now, state } = read('ana_dolu'), s = copy(state), one = hits => ({ title: 'x', src: 'y', link: 'https://a.b', t: now, score: -1, coins: [], hits }), why = async list => { s.news = list.map(one); const p = ana(s, now); await p.pass(500); clean(p, 'haber sebepleri'); return p.$$('#newsList .nitem small').map(x => x.textContent.split(' · ').slice(2).join(' · ')); };
  assert.ok(LABELS.length > 100); const all = await why(LABELS.map(w => [w])); LABELS.forEach((w, i) => assert.ok(all[i] && all[i] !== w && !/undefined/.test(all[i]), `"${w}" sözcüğünün Türkçesi yok: "${all[i]}"`));
  assert.deepEqual(await why([['liquidat', 'bear market'], ['drop', 'falls', 'hack'], ['surge (dolar)', 'onay'], ['yeni bir sözcük'], []]), ['likidasyon, ayı piyasası', 'düşüş, siber saldırı', 'sert yükseliş (dolar), onay', 'yeni bir sözcük', '']);
};

T['ana panel: telefon uyuyup uyanınca eski fiyat "canlı" diye kalmaz'] = async () => {
  const { now, state: s } = read('ana_dolu'), p = ana(s, now); await p.pass(1000); const ws = p.sockets[0], c = s.positions[0].coin; ws.readyState = 1; ws.onopen();
  const say = (w, v) => w.onmessage({ data: JSON.stringify({ data: [{ instId: c + '-USDT-SWAP', last: String(v) }] }) }); say(ws, s.positions[0].mark * 1.2); await p.pass(1000); assert.match(p.text('#eqDelta'), /canlı/); assert.notEqual(num(p.text('#equity')), s.equity);
  // quiet for a while, but the exchange still answers: the prices stay
  for (let i = 0; i < 8; i++) { await p.pass(25e3); ws.onmessage({ data: 'pong' }); } assert.match(p.text('#eqDelta'), /canlı/); assert.equal(p.sockets.length, 1);
  await p.sleep(3600e3); await p.pass(2000); assert.doesNotMatch(p.text('#eqDelta'), /canlı/); assert.equal(num(p.text('#equity')), s.equity, 'uyanınca kayıttaki değer'); assert.equal(num(p.text('#rNow')), s.equity); assert.equal(p.sockets.length, 2, 'yeniden bağlanır'); assert.equal(ws.readyState, 3, 'eski bağlantı kapanır');
  say(ws, 1e9); await p.pass(1000); assert.equal(num(p.text('#equity')), s.equity, 'eski bağlantıdan geç gelen fiyat'); const w2 = p.sockets[1]; w2.readyState = 1; w2.onopen(); say(w2, s.positions[0].mark); await p.pass(1000); assert.match(p.text('#eqDelta'), /canlı/); clean(p, 'uyanınca');
  // the connection closes and there is no network for a new one
  p.window.WebSocket = class { constructor() { throw new Error('ağ yok'); } }; w2.onclose(); await p.pass(70e3); assert.doesNotMatch(p.text('#eqDelta'), /canlı/); clean(p, 'ağ yok');
};
T['sunucu hiç cevap vermezse sayfalar takılı kalmaz'] = async () => {
  const cases = [['index.html', read('ana_son'), '#banner', '#rNow'], ['lab.html', read('ana_son'), '#upd', 'tr.row'], ['borsa.html', read('borsa_son'), '#err', '#kpis .kpi'], ['turev.html', { now: nowD, state: D.us }, '#view .err', '.chain tbody tr']];
  for (const [file, { now, state }, err, ok] of cases) {
    let hang = true; const p = new Page(file, { now, answer: () => (hang ? new Promise(() => {}) : state) }); await p.pass(80e3); assert.match(p.text(err), /sunucu cevap vermedi/, file); clean(p, file);
    hang = false; if (file === 'turev.html') await p.click('#refresh', 1500); else await p.pass(400e3); assert.ok(p.$$(ok).length, file + ' toparlandı'); assert.doesNotMatch(p.text(err), /cevap vermedi/, file); clean(p, file);
    // a page of the platform instead of our answer
    const q = new Page(file, { now, answer: () => ({ status: 504, raw: '<html>An error occurred' }) }); await q.pass(1000); assert.match(q.text(err), /HTTP 504/, file); clean(q, file);
  }
};
T['uyuyan telefon uyanınca sayfa hemen yenilenir'] = async () => {
  for (const [file, { now, state }] of [['index.html', read('ana_son')], ['lab.html', read('ana_son')], ['borsa.html', read('borsa_son')], ['turev.html', { now: nowD, state: D.us }]]) {
    const p = new Page(file, { now, answer: () => state }); await p.pass(1500); const n = p.asked.length; p.now += 3600e3; p.document.hidden = false; p.fire('visibilitychange'); await p.settle(); assert.equal(p.asked.length, n + 1, file); clean(p, file);
  }
};

const candles = (now, sec, n, px) => Array.from({ length: n }, (_, i) => { const t = Math.floor(now / 1000 / sec) * sec - i * sec, o = px * (1 + 0.02 * Math.sin(i / 9)), c = px * (1 + 0.02 * Math.sin((i - 1) / 9)); return [String(t * 1000), String(o), String(Math.max(o, c) * 1.002), String(Math.min(o, c) * 0.998), String(c), '1', '1', '1', i ? '1' : '0']; });
T['ana panel: mum grafiği, zaman dilimleri, geri tuşu, hatalar'] = async () => {
  const { now, state: s } = read('ana_dolu'), x = s.positions[0], SEC = { '15m': 900, '1H': 3600, '4H': 14400 }; let okx = 'ok', site = 'ok';
  const answer = url => {
    if (url.startsWith('api/state')) return s; const tf = new URL(url, 'https://a/').searchParams.get('bar') || new URL(url, 'https://a/').searchParams.get('tf'), l = () => candles(p.now, SEC[tf], 300, x.entry);
    if (url.startsWith('https://www.okx.com/api/v5/market/candles')) { assert.ok(url.includes(`instId=${x.coin}-USDT-SWAP`)); return okx === 'ok' ? { code: '0', data: l() } : okx === 'boş' ? { code: '51001', data: [] } : new Error('ağ'); }
    if (url.startsWith('api/candles')) return site === 'ok' ? { data: l().reverse().map(r => ({ t: +r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4] })) } : failed('mum yok');
    return new Error('?');
  };
  const p = ana(s, now, { answer }); await p.pass(1000);
  for (const [i, el] of p.$$('.chbtn').entries()) if (!i) await p.click(el, 200);
  const lines = () => Object.fromEntries(p.chart.lines.map(l => [l.title.replace(/ \(.*/, ''), l.price])), want = { 'GİRİŞ': x.entry, STOP: x.sl, HEDEF: x.tp };
  assert.equal(p.$('#chModal').hidden, false); assert.equal(p.$('#chMsg').hidden, true, p.text('#chMsg')); assert.deepEqual(lines(), want); assert.equal(p.chart.bars.length, 300); assert.equal(p.chart.markers.length, 1); clean(p, 'grafik');
  assert.deepEqual(p.chart.range(), { minValue: Math.min(1, x.sl, x.tp, x.entry), maxValue: Math.max(2, x.sl, x.tp, x.entry) }, 'stop ve hedef ekranda');
  for (const b of p.$$('#chTf button')) { await p.click(b, 200); assert.equal(p.store.get('bb.chtf'), b.dataset.tf); assert.ok(b.classList.contains('on')); assert.deepEqual(lines(), want); const c = p.chart.bars; assert.equal(c[1].time - c[0].time, SEC[b.dataset.tf]); clean(p, b.dataset.tf); }
  // live prices move the last candle, and open a new one when its time has come
  const ws = p.sockets[0]; ws.readyState = 1; ws.onopen(); const say = v => ws.onmessage({ data: JSON.stringify({ data: [{ instId: x.coin + '-USDT-SWAP', last: String(v) }] }) }), n = p.chart.bars.at(-1).time;
  say(x.entry * 1.07); await p.pass(1000); assert.equal(p.chart.last.close, x.entry * 1.07); assert.equal(p.chart.last.high, x.entry * 1.07); assert.equal(p.chart.last.time, n);
  // after a sleep the old price must not draw one: the page takes a new connection first
  await p.sleep(4 * 3600e3, () => p.fire('visibilitychange')); assert.equal(p.chart.last.time, n, 'uykudan önceki fiyattan mum çizildi'); assert.equal(p.sockets.length, 2);
  const fresh = p.sockets[1]; fresh.readyState = 1; fresh.onopen(); fresh.onmessage({ data: JSON.stringify({ data: [{ instId: x.coin + '-USDT-SWAP', last: String(x.entry * 0.95) }] }) }); await p.pass(1000);
  assert.equal(p.chart.last.time, n + 14400); assert.equal(p.chart.last.open, x.entry * 1.07); assert.equal(p.chart.last.close, x.entry * 0.95); clean(p, 'canlı mum');
  // the position closes while its chart is open
  const kept = s.positions; s.positions = kept.slice(1); await p.click('#checkBtn', 1000); assert.match(p.text('#chInfo'), /pozisyon kapandı/); assert.equal(p.chart.lines.length, 0); s.positions = kept;
  p.window.history.back(); await p.pass(50); assert.equal(p.$('#chModal').hidden, true, 'telefonun geri tuşu grafiği kapatır'); assert.equal(p.chart.open, false);
  okx = 'boş'; await p.click('#checkBtn', 1000); await p.click(p.$('.chbtn'), 200); assert.deepEqual(lines(), want, 'OKX cevap vermezse site üzerinden'); await p.click('#chClose'); assert.equal(p.$('#chModal').hidden, true); assert.equal(p.window.history.state, null);
  okx = site = 'hata'; await p.click(p.$('.chbtn'), 200); assert.match(p.text('#chMsg'), /grafik açılamadı: mum yok/); p.fire('keydown', { key: 'Escape' }); await p.pass(50); assert.equal(p.$('#chModal').hidden, true); clean(p, 'grafik hataları');
};

T['ana panel: ilk ziyaret, sunucu hatası, ağ yok, eski kayıt'] = async () => {
  const { now, state } = read('ana_son'); let a = new Error('ağ yok');
  const p = ana(null, now, { answer: () => a }); await p.pass(1000); assert.match(p.text('#banner'), /bota ulaşılamıyor: ağ yok/); assert.match(p.text('#statusTag'), /ÇEVRİMDIŞI/); clean(p, 'ilk ziyaret');
  a = failed('Blob cevap vermiyor'); await p.pass(20e3); assert.match(p.text('#banner'), /Blob cevap vermiyor/); a = state; await p.pass(20e3); assert.equal(p.$('#banner').classList.contains('on'), false); assert.match(p.text('#statusTag'), /CANLI/); assert.ok(p.store.get('bb.last'));
  a = new Error('ağ yok'); await p.pass(5 * 60e3 + 5e3); assert.match(p.text('#statusTag'), /ÇEVRİMDIŞI/, 'yazı bir saniye sonra kaybolmaz'); a = state; await p.pass(20e3); assert.match(p.text('#statusTag'), /CANLI/);
  a = { ...state, lastError: 'fiyat listesi eksik' }; await p.pass(5 * 60e3 + 5e3); assert.match(p.text('#banner'), /son kontrolde hata: fiyat listesi eksik/);
  // the page keeps showing the last state while the server is silent, and says how old it is
  a = new Error('kesinti'); await p.sleep(3 * 3600e3); assert.match(p.text('#statusTag'), /ÇEVRİMDIŞI|ESKİ/); assert.equal(num(p.text('#rNow')), state.equity); assert.match(p.text('#ago'), /3 sa önce/); clean(p, 'kesinti');
  const q = ana(null, now, { answer: () => new Error('ağ yok'), saved: { 'bb.last': JSON.stringify(state) } }); await q.pass(500); assert.equal(num(q.text('#rNow')), state.equity, 'kayıtlı son durum ağ olmadan da görünür'); clean(q, 'kayıtlı durum');
  const r = ana(state, now, { saved: { 'bb.last': '{bozuk' } }); await r.pass(500); assert.equal(num(r.text('#rNow')), state.equity); clean(r, 'bozuk kayıt');
};

T['ana panel: kontrolün yaşı ve kendi kendini denetleme'] = async () => {
  const { now, state } = read('ana_son'), age = async min => { const s = { ...state, lastTick: now - min * 60e3, serverTime: now }, p = ana(s, now); await p.pass(1500); clean(p, min + ' dk'); return p; };
  // a check every 15 minutes, about 10 minutes late now and then
  assert.match((await age(2)).text('#statusTag'), /CANLI/); assert.match((await age(19)).text('#statusTag'), /CANLI/); assert.match((await age(31)).text('#statusTag'), /BEKLEMEDE/); assert.match((await age(61)).text('#statusTag'), /ESKİ/);
  assert.doesNotMatch((await age(5)).text('#nextLbl'), /45 dk/, 'panel artık her kontrolü gösteriyor');
  const with_ = async audit => { const p = ana({ ...state, audit }, now); await p.pass(1500); clean(p, 'denetim'); return p.text('#ag-log'); };
  const old = [now - 7200e3, 'önceki kontrol 60 dakika önceydi'], a = { since: now - 864e5, n: 96, t: now, now: [], list: [] };
  assert.match(await with_(a), /öz denetim: 96 kontrolde sorun yok/); assert.match(await with_({ ...a, list: [old] }), /öz denetim: şu an sorun yok · 96 kontrolde 1 uyarı/); assert.match(await with_({ ...a, now: ['sepet dengesiz'], list: [old, [now, 'sepet dengesiz']] }), /öz denetim: sepet dengesiz(?! \(\+)/);
  assert.match(await with_({ ...a, now: ['sepet <b>dengesiz</b>', 'x', 'y'], list: [] }), /öz denetim: sepet <b>dengesiz<\/b> \(\+2\)/); assert.match(await with_(undefined), /sebepsiz işlem yok/); assert.doesNotMatch(await with_(undefined), /öz denetim/);
};

// ---- what a page left open costs: the site runs on a free plan (4 processor hours, 10 GB, a million cache units a month), and a plan used up stops the
// bot for 30 days. The real answers of api/ with their real Cache-Control header, behind a made-up CDN.
const at = async (t, f) => { const real = Date.now; Date.now = () => t; try { return await f(); } finally { Date.now = real; } };
const site = async name => (await import(pathToFileURL(join(process.env.API || join(ROOT, 'api'), name)).href)).GET;
const record = (state, t) => ({ ...state, learn: null, lab: null, seenNews: [], lastTick: t }), maxAge = r => +(/\bs-maxage=(\d+)/.exec(r.headers.get('cache-control'))?.[1] ?? 0);
T['site cevapları: kayıt değişemeyeceği sürece saklanır, hata hiç saklanmaz'] = async () => {
  const GET = await site('state.js'), { now, state } = read('ana_son'), S = 1e3, get = (GET, st) => { writeFileSync(FILE, typeof st === 'string' ? st : JSON.stringify(st)); return at(now, () => GET(new Request('https://a/api/state?tick=0'))); };
  for (const [age, keep] of [[0, 900], [60 * S, 840], [14.5 * 60 * S, 30], [14.9 * 60 * S, 15], [15 * 60 * S, 15], [26 * 3600 * S, 15], [-5 * S, 900]]) { const r = await get(GET, record(state, now - age)); assert.equal(r.status, 200); assert.equal(maxAge(r), keep, `${age / S} sn önceki kontrol`); assert.equal((await r.json()).lastTick, now - age); }
  const none = await get(GET, 'null'); assert.equal(none.status, 200); assert.equal(await none.json(), null); assert.equal(maxAge(none), 15, 'ilk kontrolden önce');
  const bad = await get(GET, '{bozuk'); assert.equal(bad.status, 500); assert.equal(bad.headers.get('cache-control'), 'no-store'); assert.ok((await bad.json()).error);
  const stocks = await site('stocks.js'), b = read('borsa_son').state; for (const m of Object.values(b.markets)) m.cnews = {};
  const r = await get(stocks, b); assert.equal(r.status, 200); assert.equal(maxAge(r), 300); assert.equal((await get(stocks, '{bozuk')).headers.get('cache-control'), 'no-store');
  assert.equal(JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8')).schedules['bot-check'].schedule, '6,21,36,51 * * * *', 'kontrol saatleri değişti: 15 dakikada bir değilse lib/config.js EVERY_MS ve sayfalar da değişmeli; dakikalar api/cron.js başındaki nota göre');
};
T['açık kalan sayfa sunucuyu boşuna çağırmaz, yeni kontrolü yine hemen gösterir'] = async () => {
  const GET = await site('state.js'), { now, state } = read('ana_son'), MIN = 60e3, H = 3600e3, time = t => new Date(t).toLocaleTimeString('tr-TR', { hour12: false }), tm = t => new Date(t).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const ago = ms => (ms < MIN ? Math.round(ms / 1e3) + ' sn önce' : ms < H ? Math.round(ms / MIN) + ' dk önce' : Math.round(ms / H) + ' sa önce');
  // every 15 minutes, a few seconds early or late; saved 25 seconds later, after a full hour 50; after the sixth none for more than an hour
  const LATE = 6, checks = Array.from({ length: 8 }, (_, i) => { const t = now - 2 * MIN + i * 15 * MIN + ((i * 7) % 5 - 2) * 3e3 + (i >= LATE ? 65 * MIN : 0); return { t, saved: t + (i % 4 ? 25e3 : 50e3) }; });
  for (const [file, off, hours] of [['index.html', 0, 3], ['index.html', 4 * MIN, 1], ['index.html', -4 * MIN, 1], ['lab.html', 0, 3]]) {      // off: the clock of the phone is wrong
    const kept = {}, shown = new Map(), count = []; let made = 0; const newest = t => checks.filter(c => c.saved <= t).at(-1) || checks[0], main = file === 'index.html';
    const answer = async (url, t) => {
      if (!/^\/?api\/state/.test(url)) return new Error('no answer'); const c = kept[url]; if (c && t < c.until) return { status: 200, data: c.data, headers: { age: String(Math.floor((t - c.t) / 1e3)) } };
      const { t: tick } = newest(t); writeFileSync(FILE, JSON.stringify(record(state, tick))); const r = await at(t, () => GET(new Request('https://a/api/state?tick=0'))), data = { ...await r.json(), learn: state.learn, lab: { ...state.lab, lastStep: tick } }; made++;
      if (maxAge(r)) kept[url] = { t, until: t + maxAge(r) * 1e3, data }; return { status: 200, data, headers: { age: '0' } };
    };
    const p = new Page(file, { now: now + off, answer: (u, _, page) => page.real(answer(u, page.now - off)) }); await p.pass(1000);
    for (let i = 0; i < hours * 360; i++) {
      await p.pass(10e3); const t = p.now - off, text = main ? p.text('#clock') : p.text('#upd'), on = checks.findLast(c => text.includes(main ? time(c.t) : tm(c.t))); assert.ok(on, `${file}: ${text}`);
      assert.ok(p.asked.length <= 3 + (i + 1) / 2, `${file}: ${i + 1}0 saniyede ${p.asked.length} istek`); if (!shown.has(on)) shown.set(on, t); if (i % 360 === 359) count.push([p.asked.filter(u => /api\/state/.test(u)).length, made]);
      if (main) assert.ok([-1500, 0, 1500].some(d => p.text('#ago') === ago(t - on.t + d)), `kontrolün yaşı: ${p.text('#ago')}, doğrusu ${ago(t - on.t)}`), near(parseFloat(p.$('#prog').style.width), Math.min(100, (t - on.t) / 9e3), 0.2, 'sonraki kontrole giden yol');
    }
    const seen = checks.slice(1).filter(c => c.saved < now + hours * H - 90e3); assert.equal(seen.length, hours > 1 ? 7 : 3);
    for (const c of seen) { const wait = (shown.get(c) - c.saved) / 1e3, most = c === checks[LATE] || !main ? 80 : 30; assert.ok(wait <= most, `${file}: yeni kontrol ${wait} sn sonra göründü`); }
    const perHour = count.map(([a, m], i) => [a - (count[i - 1]?.[0] || 0), m - (count[i - 1]?.[1] || 0)]); if (process.env.V) console.log(`   ${file} ${off / MIN} dk: saatte istek/hesap ${perHour.map(x => x.join('/')).join(' ')}`);
    assert.ok(perHour[0][0] <= 26 && perHour[0][1] <= 18, `${file}: saatte ${perHour[0]} (istek, hesap)`); assert.ok(perHour.every(([a]) => a <= 80), 'kontrol gelmeyince: ' + perHour); clean(p, file);
  }
  // the stock panel: a check every two hours; after an error it asks again after a minute
  const { now: nb, state: b } = read('borsa_son'); b.markets.bist.lastRun = nb - 20 * MIN; let a = b; const q = new Page('borsa.html', { now: nb, answer: () => a }); await q.pass(1000); await q.click('.tab[data-mk=bist]');
  for (let i = 1; i <= 4; i++) { await q.pass(3 * MIN); assert.equal(q.text('#upd'), `son kontrol ${20 + 3 * i} dk önce`); } assert.equal(q.asked.length, 1); await q.pass(H); assert.ok(q.asked.length <= 5, 'borsa: saatte ' + q.asked.length); assert.equal(new Set(q.asked).size, 1, 'her istek aynı adrese');
  a = new Error('ağ yok'); await q.pass(16 * MIN); assert.match(q.text('#err'), /ağ yok/); a = b; await q.pass(70e3); assert.doesNotMatch(q.text('#err'), /ağ yok/); clean(q, 'borsa');
};

// ---- lab
T['laboratuvar: defterler, ayrıntılar, hata ve boş durum'] = async () => {
  for (const name of ['ilk', 'dolu', 'son']) {
    const { now, state } = read('ana_' + name), s = evil(state), p = new Page('lab.html', { now, answer: () => s }); await p.pass(200); clean(p, 'lab ' + name);
    const n = s.lab.books.length; assert.equal(p.$$('tr.row').length, n); assert.equal(p.$$('.log div').length, s.lab.log.length || 1);
    for (let i = 0; i < n; i++) { await p.click(p.$$('tr.row')[i]); assert.equal(p.$$('tr.det').length, 1); clean(p, s.lab.books[i].id); const b = s.lab.books[i]; assert.equal(p.$$('.det .mini').length, b.open.length + b.closed.length, b.id); await p.click(p.$$('tr.row')[i]); assert.equal(p.$$('tr.det').length, 0); }
  }
  const { now, state } = read('ana_son'); let a = failed('durum okunamadı'); const p = new Page('lab.html', { now, answer: () => a }); await p.pass(200);
  assert.match(p.text('body'), /durum okunamadı/, 'sunucu hatası görünür'); assert.doesNotMatch(p.text('#body'), /henüz başlamadı/); a = { ...state, lab: null }; await p.pass(65e3); assert.match(p.text('#body'), /henüz başlamadı/); clean(p, 'başlamadı');
  a = state; await p.pass(305e3); assert.equal(p.$$('tr.row').length, state.lab.books.length); assert.match(p.text('#upd'), /son adım/); a = new Error('ağ'); await p.pass(305e3); assert.match(p.text('#upd'), /bağlantı hatası/); assert.equal(p.$$('tr.row').length, state.lab.books.length); a = state; await p.pass(65e3); assert.match(p.text('#upd'), /son adım/); clean(p, 'ağ');
};

// ---- stocks
for (const name of ['ilk', 'orta', 'son']) for (const width of [412, 1400]) T[`borsa paneli (${name}, ${width}): sekmeler, süzgeçler, sıralama, ayrıntı`] = async () => {
  const { now, state } = read('borsa_' + name), s = evil(state), p = new Page('borsa.html', { now, width, answer: () => s }); await p.pass(1000); clean(p, 'açılış');
  for (const m of [s.markets.us, s.markets.bist]) {
    await p.click(`.tab[data-mk=${m.id}]`); assert.match(p.text('#chsub'), m.curve?.length ? /^\d+ ölçüm · \d+ \p{L}+ 2026 tarihinden beri$/u : /^$/); assert.equal(p.$$('.pc').length, m.positions.length); assert.equal(p.$$('#watch tr.row').length, m.watch.length); assert.equal(p.$$('#news a').length, m.news.length);
    await everything(p, [['hisse kartı', '.pc'], ['süzgeç', '#filt button'], ['tümü', '#filt [data-f=all]'], ['tüm hisseler', '#wmore'], ['başlık', 'th.s'], ['başlık ters', 'th.s']], m.id);
    for (let i = 0; i < m.watch.length; i += 7) { const id = p.$$('#watch tr.row')[i].dataset.s; await p.click(p.$$('#watch tr.row')[i]); assert.equal(p.$$('tr.det').length, 1, id); p.scan(id); }
    for (const x of [-50, 0, 100, 300, 379, 900]) { p.event(p.$('#svg'), 'mousemove', { clientX: x }); p.scan('grafik'); } p.event(p.$('#svg'), 'mouseleave'); clean(p, m.id);
  }
};
T['borsa paneli: şirketin parası ve haberleri, atlanan hisseler'] = async () => {
  const { now, state } = read('borsa_orta'), us = state.markets.us, bad = us.watch.find(w => w.pick && !w.plan && !w.veto); assert.ok(us.watch.some(w => /haber/.test(w.veto || '')), 'örnekte haber yüzünden atlanan hisse yok');
  bad.veto = 'grafiğinde açıklanamayan sıçrama var'; bad.fin = null; us.watch.push(us.watch.splice(us.watch.indexOf(bad), 1)[0]); us.watch.unshift(us.watch.pop()); us.regime.on = false;
  const p = new Page('borsa.html', { now, answer: () => state }), s = evil(state); await p.pass(500); const tr = x => (x == null ? '—' : /[\d,]+/.exec(Math.abs(x).toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }))[0]);
  const grades = new Set();      // not every market has every grade on a given day, both together have
  for (const m of [state.markets.us, state.markets.bist]) {
    await p.click(`.tab[data-mk=${m.id}]`); await p.click('#filt [data-f=all]'); const row = w => p.$$('#watch tr.row').find(r => r.dataset.s === w.s);
    const open = async w => { await p.click(row(w)); const d = p.$$('tr.det'); assert.equal(d.length, 1, w.s); clean(p, w.s); const t = d[0].textContent, kv = Object.fromEntries(d[0].querySelectorAll('.kv').map(x => x.querySelectorAll('span').map(y => y.textContent))); await p.click(row(w)); assert.equal(p.$$('tr.det').length, 0); return [t, kv, row(w).textContent]; };
    for (const g of ['güçlü', 'orta', 'zayıf', null]) {
      const w = m.watch.find(w => w.fin && w.fin.grade === g); if (!w) continue; grades.add(g); const [t, kv, r] = await open(w), f = w.fin; assert.ok(r.includes(g || 'yok') || r.includes('—'), `${w.s} ${g}`); assert.doesNotMatch(t, /bilanço verisi sıradaki/);
      for (const [name, x] of [['Nakit', f.cash], ['Borç', f.debt], ['Net nakit', f.netCash], ['Ciro (12 ay)', f.revenue], ['Net kâr (12 ay)', f.netIncome], ['Serbest nakit akışı', f.fcf]]) {
        const v = kv[name]; assert.equal(v === '—', x == null, `${w.s} ${name}: ${v}`); if (x == null) continue; near(+v.replace(/[^\d,]/g, '').replace(',', '.'), Math.abs(x) / 1e9 >= 1000 ? Math.abs(x) / 1e12 : Math.abs(x) / 1e9, 0.51, `${w.s} ${name}`); assert.match(v, Math.abs(x) >= 1e12 ? /trilyon/ : /milyar/); assert.equal(v.startsWith('−'), x < 0, `${w.s} ${name} ${v}`);
      }
      for (const [name, x] of [['Ciro büyümesi', f.revGrowth], ['Kâr büyümesi', f.niGrowth], ['Net kâr marjı', f.margin]]) { const v = kv[name]; if (x == null) assert.equal(v, '—'); else { assert.equal(v.replace(/[+−%]/g, ''), tr(x * 100), `${w.s} ${name}`); assert.equal(v[0], x < 0 ? '−' : '+'); } }
    }
    const none = m.watch.find(w => !w.fin); if (none) assert.match((await open(none))[0], /bilanço verisi sıradaki kontrolde gelir/);
    let n = 0; for (const [b, items] of Object.entries(m.companyNews)) { const w = m.watch.find(w => w.s === b); if (!w) continue; const [t] = await open(w); for (const a of items) assert.ok(t.includes(a.title), `${b}: ${a.title}`); n++; } assert.ok(n >= 5, 'şirket haberi');
    for (const w of m.watch.filter(w => w.veto)) assert.equal((await open(w))[1]['Neden atlanıyor'], w.veto);
    const silent = m.watch.find(w => !m.companyNews[w.s]); assert.match((await open(silent))[0], /son 3 günde haber yok/);
    await p.click('#filt [data-f=fin]'); assert.equal(p.$$('#watch tr.row').length, m.watch.filter(w => w.fin?.grade === 'güçlü').length); await p.click('#filt [data-f=all]');
    for (const a of m.news) assert.ok(p.text('#news').includes(a.title)); const cands = p.$$('#plan tr').slice(1);
    for (const r of cands) { const w = m.watch.find(w => r.querySelector('.sym').textContent === w.s), t = r.textContent; assert.equal(t.includes(`ilk ${m.rule.top}`), !!w.plan, w.s); assert.equal(t.includes('HABER'), /haber/.test(w.veto || ''), `${w.s}: ${w.veto}`); assert.equal(t.includes('GRAFİK'), /grafi/.test(w.veto || ''), `${w.s}: ${w.veto}`); assert.equal(t.includes('yedek'), !w.plan && !w.veto, w.s); }
    if (m === us) { assert.ok(cands.some(r => r.textContent.includes('HABER')) && cands.some(r => r.textContent.includes('GRAFİK')), 'atlanan hisseler listede'); assert.match(p.text('#plan'), /200 günlük ortalamanın altında/); }
  }
  assert.equal(grades.size, 4, 'örnekte eksik not: ' + [...grades]);
  const q = new Page('borsa.html', { now, answer: () => s }); await q.pass(500); clean(q, 'HTML içeren metinler');
  // a list without any news, and a market that has never been checked
  for (const m of Object.values(state.markets)) { m.news = []; m.companyNews = {}; m.watch.forEach(w => { w.news = null; w.fin = null; w.pick = false; }); } const r = new Page('borsa.html', { now, answer: () => state }); await r.pass(500); clean(r, 'haber yok'); assert.match(r.text('#news'), /haber y/); assert.match(r.text('#plan'), /kurala uyan hisse yok/);
};
// today's order is not what the bot holds: a share it never bought was shown as "SEÇİLDİ" (30 Dec 2026)
T['borsa paneli: bugünkü sıra alım listesi sanılmaz, ilk alımdan önce ise alım listesidir'] = async () => {
  let differ = 0, first = 0;
  for (const name of ['ilk', 'orta', 'son']) for (const fresh of [false, true]) {
    const { now, state } = read('borsa_' + name), p = new Page('borsa.html', { now, answer: () => state }); for (const m of Object.values(state.markets)) if (fresh) { m.lastRebal = 0; m.nextRebal = null; m.positions = []; m.watch.forEach(w => { w.held = false; }); } await p.pass(500);
    for (const m of Object.values(state.markets)) {
      await p.click(`.tab[data-mk=${m.id}]`); await p.click('#filt [data-f=all]'); const t = p.text('#plan'), sub = p.text('#plansub'), list = p.$$('#watch tr.row').map(r => [m.watch.find(w => w.s === r.dataset.s), r.querySelector('td').textContent]), top = `ilk ${m.rule.top}`;
      if (m.lastRebal) {
        assert.doesNotMatch(t, /SEÇİLDİ|Bekleyen/, `${name} ${m.id}`); assert.match(t, /bugünkü sıra, alım listesi değil/); assert.match(sub, /^bugünkü sıra · /); for (const x of [m.lastRebal, m.nextRebal]) assert.ok(t.includes(new Date(x).toLocaleDateString('tr-TR', { day: '2-digit', month: 'long', year: 'numeric' })), `${name} ${m.id}: ${t.slice(0, 260)}`);
        for (const [w, s] of list) { assert.equal(s.includes(top), !!w.plan, w.s); assert.ok(!s.includes('seçim'), w.s); } differ += m.watch.filter(w => w.plan && !w.held).length;
      } else { first++; assert.match(t, /Bekleyen alımlar/); assert.match(sub, /^ilk alım · /); assert.doesNotMatch(t, /bugünkü sıra/); assert.ok(m.watch.some(w => w.plan)); for (const [w, s] of list) { assert.equal(s.includes('seçim'), !!w.plan, w.s); assert.ok(!s.includes(top), w.s); } assert.equal((t.match(/SEÇİLDİ/g) || []).length, m.watch.filter(w => w.plan).length, name); }
    } clean(p, name);
  }
  assert.ok(differ > 0, 'örnekte sırası ilk N olup elde olmayan hisse yok'); assert.ok(first >= 6);
};
T['borsa paneli: bir borsanın hatası öbüründe görünmez, sunucu hatası'] = async () => {
  const { now, state } = read('borsa_son'); state.markets.bist.lastError = 'XU100.IS endeks verisi alınamadı'; let a = state;
  const p = new Page('borsa.html', { now, answer: () => a, saved: { 'borsa-mk': 'bist' } }), shown = () => p.$('#err').style.display === 'block' ? p.text('#err') : ''; await p.pass(300);
  assert.match(shown(), /BIST: son kontrolde hata/); await p.click('.tab[data-mk=us]'); assert.equal(shown(), '', 'ABD sekmesinde BIST hatası'); await p.click('.tab[data-mk=bist]'); assert.match(shown(), /XU100/);
  a = failed('kayıt okunamadı'); await p.pass(905e3); assert.match(shown(), /Veri alınamadı: kayıt okunamadı/); a = state; state.markets.bist.lastError = null; await p.pass(65e3); assert.equal(shown(), ''); clean(p, 'hatalar');
  const q = new Page('borsa.html', { now, answer: () => failed('x') }); await q.pass(300); assert.match(q.text('#err'), /Veri alınamadı/); clean(q, 'ilk ziyarette hata');
};

// ---- derivatives
const D = Object.fromEntries(['us', 'kripto', 'bist', 'varant', 'vadeli', 'vadeli_eksik'].map(k => [k, read('turev_' + k)])), nowD = D.us.now;
const turevAnswer = (special = {}) => url => { const q = new URL(url, 'https://a/').searchParams, t = q.get('t'); return special[t]?.(q) ?? (t === 'defter' ? read('defter_acik') : D[t]) ?? new Error('?'); };
T['türev paneli: her sekme, dayanak, vade ve grafik'] = async () => {
  for (const width of [412, 1400]) {
    const p = new Page('turev.html', { now: nowD, width, answer: url => { const r = turevAnswer()(url); return r instanceof Error ? r : evil(r); } }); await p.pass(1500); clean(p, 'ABD');
    const move = () => { for (const s of p.$$('.chart svg')) for (const x of [0, 90, 250, 379]) { p.event(s, 'mousemove', { clientX: x }); p.scan('grafik'); p.event(s, 'mouseleave'); } for (const g of p.$$('g[data-k]')) { p.event(g, 'mousemove'); p.scan('açık pozisyon'); } };
    assert.equal(p.$$('.chain tbody tr').length, new Set([...D.us.data.calls, ...D.us.data.puts].map(x => x.k)).size); assert.equal(p.$$('#expbar .chip').length, Math.min(14, D.us.data.exps.length)); move();
    for (const [opt, key] of [['kripto', 'kripto'], ['bist', 'bist'], ['us', 'us']]) {
      await p.click(`[data-opt=${opt}]`, 1500); clean(p, opt); move(); assert.ok(p.asked.some(u => u.includes(`t=${key}&`)), key);
      for (let i = 0; i < p.$$('#expbar [data-e]').length; i++) { const e = p.$$('#expbar [data-e]')[i].dataset.e; await p.click(p.$$('#expbar [data-e]')[i], 1200); assert.ok(p.asked.some(u => u.includes(`t=${key}&`) && u.includes(`&e=${e}`)), `${opt} vade ${e}`); }
      for (let i = 0; i < p.$$('#sub [data-u]').length; i += 5) { const u = p.$$('#sub [data-u]')[i].dataset.u; await p.click(p.$$('#sub [data-u]')[i], 1200); assert.ok(p.asked.some(x => x.includes(`t=${key}&u=${u}`)), u); assert.equal(p.$('#sub .chips .on').dataset.u, u); } clean(p, opt + ' seçimleri');
    }
    for (const t of ['varant', 'vadeli', 'defter', 'opsiyon']) { await p.click(`.tab[data-t=${t}]`, 1500); assert.equal(p.window.location.hash || '#' + t, '#' + t); clean(p, t); move(); await p.click('#refresh', 1500); clean(p, t + ' yenile'); }
    await p.click('.tab[data-t=vadeli]', 1500); assert.equal(p.$$('.fc').length, D.vadeli.data.global.filter(f => !f.error).length); await p.pass(11 * 60e3); clean(p, 'kendiliğinden yenileme');
    p.window.innerWidth = width + 200; p.fire('resize'); await p.pass(1000); clean(p, 'döndürme');
  }
};
T['türev paneli: varant hesaplayıcı'] = async () => {
  const p = new Page('turev.html', { now: nowD, hash: '#varant', answer: turevAnswer() }); await p.pass(1500); clean(p, 'varant'); const d = D.varant.data, out = () => p.$('#cout').children.map(x => x.querySelector('b').textContent);
  for (let i = 0; i < d.list.length; i++) {
    await p.click(p.$$('tr.wr')[i]); clean(p, 'varant ' + i); const w = d.list[i], tr = n => +n.replace(/\./g, '').replace(',', '.').replace(/[^\d.-]/g, '');
    near(+p.$('#rk').value, w.k / d.price * 100, 0.51, 'kullanım'); if (w.days >= 7 && w.days <= 180) assert.equal(+p.$('#rd').value, w.days);
    assert.ok(p.$(`[data-ct=${w.type}]`).classList.contains('on')); const px = tr(out()[0]); if (w.price > 0.5) assert.ok(px / w.price > 0.6 && px / w.price < 1.6, `${px} / ${w.price}`);      // the slider knows whole percents only
  }
  for (const type of ['C', 'P']) for (const [rk, rd, rs, ri] of [[70, 7, 10, 1000], [130, 7, 10, 1000], [130, 7, 40, 100000], [70, 180, 120, 100000], [100, 60, 35, 10000]]) {
    await p.click(`[data-ct=${type}]`); Object.entries({ rk, rd, rs, ri }).forEach(([k, v]) => { p.$('#' + k).value = v; }); p.$('#rk').oninput(); await p.pass(20); const what = `${type} ${rk}% ${rd} gün ${rs}%`; clean(p, what);
    for (const x of out()) assert.doesNotMatch(x, /∞|e\+/, what); const lev = +out()[2].replace(/\./g, '').replace(',', '.').replace('x', ''); assert.ok(isNaN(lev) || lev >= 0 && lev < 400, `${what}: kaldıraç ${out()[2]}`);
  }
};
T['türev paneli: defter, eksik kaynaklar, hatalar'] = async () => {
  for (const f of ['bos', 'acik', 'kapanan']) { const s = read('defter_' + f), p = new Page('turev.html', { now: s.now, hash: '#defter', answer: () => evil(s) }); await p.pass(1500); clean(p, f); assert.equal(p.$$('.bk').length, s.data.books.length); assert.equal(p.$$('.pp').length, s.data.books.reduce((a, b) => a + b.open.length, 0)); assert.ok(s.data.books.length && s.data.books.every(b => b.past), 'geçmişteki sonuç cevapta yok'); assert.equal(p.$$('.bk .past').length, s.data.books.length, 'geçmişteki sonuç her defterde yazar');
    // numbers with a comma as on the rest of the page; the result of a closed trade stands before its reason (a phone shows the first three columns)
    for (const x of p.$$('.lg')) assert.doesNotMatch(x.textContent.slice(x.querySelector('.m').textContent.length), /\d\.\d/); for (const x of p.$$('.pp .m')) assert.doesNotMatch(x.textContent, /^\d+\.\d* (BTC|ETH)/);
    const done = s.data.books.flatMap(b => b.closed); if (done.length) { const t = p.$$('table').find(x => x.textContent.includes('NEDEN')); assert.deepEqual(t.querySelectorAll('th').map(x => x.textContent), ['DEFTER', 'COİN', 'SONUÇ', 'NEDEN', 'TARİH']); assert.ok(t.querySelectorAll('tbody tr').every(r => r.querySelectorAll('td')[2].textContent.includes('$'))); } }
  // one point only in a history: a line needs two
  const one = read('defter_acik'); one.data.books[0].hist = [[one.now, 1000]]; const v = structuredClone(D.vadeli); v.data.global[0].spark = [5]; v.data.global[1].spark = [];
  let p = new Page('turev.html', { now: nowD, hash: '#vadeli', answer: turevAnswer({ vadeli: () => v, defter: () => one }) }); await p.pass(1500); clean(p, 'tek nokta'); await p.click('.tab[data-t=defter]', 1500); clean(p, 'tek nokta (defter)');
  p = new Page('turev.html', { now: nowD, hash: '#vadeli', answer: turevAnswer({ vadeli: () => D.vadeli_eksik }) }); await p.pass(1500); clean(p, 'eksik kaynak');
  // dated futures: the page writes the mark price and the distance from the index; the hours between two fundings and the ratio of a warrant come from the data
  p = new Page('turev.html', { now: nowD, hash: '#vadeli', answer: turevAnswer() }); await p.pass(1500); const text = p.text('#view'), num = x => +x.replace(/[^\d,−-]/g, '').replace(',', '.').replace('−', '-'), every = [...new Set(D.vadeli.data.perps.map(x => x.every))].sort((a, b) => b - a); assert.deepEqual(every, [8, 4]); assert.ok(text.includes('fonlama 8 / 4 saatte bir')); assert.equal((text.match(/\/ 4 sa(?!at)/g) || []).length, 1, 'dört saatte bir ödeyen tek coin SOL');
  for (const w of ['ENDEKS', 'EMTİA', 'FAİZ', 'DÖVİZ', 'KRİPTO']) assert.ok(text.includes(w + ' · '), w);
  for (const x of D.vadeli.data.cryptoDated) { const c = p.$$('tr').find(r => r.textContent.includes(x.id)).querySelectorAll('td').map(y => y.textContent); near(num(c[2]), x.px, 0.51, x.id); near(num(c[3]), x.basis * 100, 0.0051, x.id); if (x.apr == null) assert.equal(c[4], '–'); else near(num(c[4]), x.apr * 100, 0.051, x.id); }
  p = new Page('turev.html', { now: nowD, hash: '#varant', answer: turevAnswer() }); await p.pass(1500); assert.match(p.text('#view'), /1 varant = (0,001 endeks|0,1 pay|1 pay)/); assert.doesNotMatch(p.text('#view'), /\b0\.\d/);
  let broken = true; p = new Page('turev.html', { now: nowD, answer: turevAnswer({ us: () => broken ? { status: 502, data: { t: 'us', error: 'Yahoo <b>HTTP 429</b>' } } : D.us }) }); await p.pass(1500); assert.match(p.text('#view'), /Veri alınamadı: Yahoo <b>HTTP 429<\/b>/); clean(p, 'hata');
  broken = false; await p.click('#refresh', 1500); assert.ok(p.$$('.chain tbody tr').length > 5); clean(p, 'hatadan sonra');
};
T['türev paneli: geç gelen cevap yeni sekmeyi bozmaz, başarısız yenileme eski veriyi silmez'] = async () => {
  let us = 0; const p = new Page('turev.html', { now: nowD, answer: async (url, _, page) => { const q = new URL(url, 'https://a/').searchParams; if (q.get('t') === 'us') { await new Promise(r => page.window.setTimeout(r, 5000)); us++; } return turevAnswer()(url); } });
  await p.pass(200); await p.click('[data-opt=kripto]', 1000); const bar = p.text('#expbar'), view = p.text('#view'); assert.ok(bar.length > 10); assert.equal(us, 0); await p.pass(8000); assert.equal(us, 1, 'geç cevap geldi');
  assert.equal(p.text('#expbar'), bar, 'ABD vadeleri kripto sekmesinde'); assert.equal(p.text('#view'), view); clean(p, 'geç cevap');
  let ok = true; const q = new Page('turev.html', { now: nowD, answer: () => (ok ? D.us : failed('Yahoo HTTP 429')) }); await q.pass(1500); const rows = q.$$('.chain tbody tr').length; assert.ok(rows > 5); ok = false; await q.pass(6 * 60e3);
  assert.equal(q.$$('.chain tbody tr').length, rows, 'eski veri kalmalı'); assert.match(q.text('#view'), /Yenilenemedi: Yahoo HTTP 429/); await q.pass(5 * 60e3); assert.equal(q.$$('#view .err').length, 1); ok = true; await q.pass(5 * 60e3); assert.equal(q.$$('#view .err').length, 0); clean(q, 'yenileme hatası');
};

// ---- pump.fun
// what the server says after a look (lib/pumpbot.js): `kept` changes the record, `say` the answer
const month = t => new Date(t).toISOString().slice(0, 7);
const pumpSays = ({ now, state, view }, kept = {}, say = {}) => ({ ...pumpAnswer({ t: now, st: state, view: view.stats ? view : { errors: view.errors, again: true }, page: { m: month(now), n: 7 }, writes: { m: month(now), n: 3 }, persistedAt: now - 3600e3, ...kept }), now, ...say });
const pumpConf = readFileSync(join(ROOT, 'pumpbot/config.py'), 'utf8'), C = k => { const m = pumpConf.match(new RegExp(`^${k} = (-?[\\d.]+)`, 'm')); assert.ok(m, 'config.py: ' + k); return +m[1]; }, total = l => l.reduce((a, x) => a + x, 0);
const seenErr = p => (p.$('#err').hidden ? '' : p.text('#err')), day = t => new Date(t * 1000).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }), ACT = { BUY: 'AL', PASS: 'PAS', WAIT: 'BEKLE' };

T['pump paneli: her durum, iki boyda, sayılar bir kez daha hesaplanır'] = async () => {
  if (!Object.keys(pump).length) return 'python3 yok, örnek yapılamadı';
  const seen = {}; for (const [name, d] of Object.entries(pump)) for (const width of [412, 1400]) {
    const st = d.state, s = d.view.stats, p = new Page('pump.html', { now: d.now + 4000, width, answer: (u, o, page) => ({ ...evil(pumpSays(d)), now: page.now }) }); await p.pass(100); clean(p, name); const count = x => { seen[x] = (seen[x] || 0) + 1; };
    const eq = st.cash + total(st.positions.map(x => x.tokens * x.last_px * (1 - C('PUMP_FEE')))), all = eq - st.start + st.acc.before, L = st.closed, hero = p.$$('#hero b').map(e => num(e.textContent)), card = Object.fromEntries(p.$$('#cards .card').map(e => [e.querySelector('small').textContent, e.querySelector('b').textContent]));
    near(hero[0], eq, 0.0051, name + ': hesap'); near(hero[1], all, 0.0051, name + ': ilk günden beri'); assert.match(p.text('#hero'), new RegExp(`${st.acc.n}\\. hesap · \\$15\\.00 ile başladı\\s*×${(eq / 15).toFixed(2)}${s ? ' · en büyük düşüş %' + (st.max_dd * 100).toFixed(0) : ''}`)); assert.equal(/biten hesaplar dahil/.test(p.text('#hero')), st.old.length > 0); if (Math.abs(eq / 15 - 1) > 0.006) assert.equal(p.$('#hero i').className, eq > 15 ? 'pos' : 'neg'); near(num(card['NAKİT']), st.cash, 0.0051, name + ': nakit'); assert.equal(card['AÇIK'], `${st.positions.length} / ${C('MAX_OPEN')}`);
    if (all < -0.005) { assert.ok(p.$$('#hero b')[1].classList.contains('neg') && p.text('#hero').includes('−$'), name); count('zararda'); } if (all > 0.005) { assert.ok(p.$$('#hero b')[1].classList.contains('pos') && /BERİ\+\$/.test(p.text('#hero')), p.text('#hero')); count('kârda'); }
    if (!s) { assert.equal(p.text('#alive'), 'ilk bakış bekleniyor'); assert.equal(p.text('#when'), ''); assert.match(seenErr(p), /SOL fiyatı alınamadı/); count('fiyatsız'); }
    else { assert.equal(p.text('#alive'), '● 7/24 çalışıyor'); assert.match(p.text('#when'), /^son bakış \d\d:\d\d:\d\d · 4 sn önce$/); assert.equal(seenErr(p), ''); assert.equal(p.$('#state').className, 'panel state'); }
    const n = st.tot.n, won = L.filter(c => c.pnl > 0).length;
    if (n) {
      const o = st.tot, m = L.map(c => c.mult); if (n === L.length) { assert.equal(o.w, won); near(o.sum, total(m), 0.001 * n, 'toplam çarpan'); assert.equal(o.best, Math.max(...m)); assert.equal(o.worst, Math.min(...m)); } else assert.ok(n > L.length && L.length === C('KEEP_CLOSED') && o.best >= Math.max(...m) && o.worst <= Math.min(...m));
      assert.equal(card['KAZANMA'], '%' + (o.w / n * 100).toFixed(0)); assert.match(p.text('#hero'), new RegExp(`${n} kapanan işlem · ${o.w} kârlı`)); near(+card['ORT. ÇARPAN'].slice(1), o.sum / n, 0.0055, 'ortalama çarpan'); near(+card['EN İYİ'].slice(1), o.best, 0.0051, 'en iyi'); near(+card['EN KÖTÜ'].slice(1), o.worst, 0.0051, 'en kötü'); if (o.best > o.worst) count('en iyi ve en kötü ayrı');
    }
    assert.equal(p.text('#since'), `başladı: ${day(st.started)} ${new Date(st.started * 1000).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })} · ${st.ticks} bakış`);
    if (!n) { assert.equal(card['KAZANMA'], '—'); assert.match(p.text('#hero'), /henüz kapanan işlem yok/); }
    // open positions
    const open = p.$$('#open .note'); assert.equal(open.length, st.positions.length, name); st.positions.forEach((x, i) => { const t = open[i].textContent, r = Math.round((x.last_px / x.entry - 1) * 100); assert.ok(t.startsWith(x.symbol) && t.includes(`$${x.cost.toFixed(2)} yatırıldı`) && t.includes(`${r > 0 ? '+' : r < 0 ? '−' : ''}%${Math.abs(r)}`), t); assert.equal(/fiyat verisi yok/.test(t), !!x.blind, name); assert.equal(/dakikalık fiyatlar bekleniyor/.test(t), !!x.wait && !x.blind, name); assert.equal(/yarısı kârla satıldı/.test(t), x.tp1, name);
      count(x.blind ? 'fiyatı bilinmeyen' : x.wait ? 'dakika bekleyen' : 'açık'); if (x.tp1) count('yarısı satılan'); });
    // closed trades: twelve at first, all of them after a touch
    const rows = () => p.$$('#closed tr').slice(1).map(r => r.querySelectorAll('td')), line = i => rows()[i].map(e => e.textContent), days = () => rows().forEach((r, i) => { const t = r[0].textContent, today = day(L[i].closed) === day(p.now / 1000); assert.equal(t.includes(day(L[i].closed)), !today, t); count(today ? 'bugün kapanan' : 'başka gün kapanan'); const h = L[i].hold_s, why = r[4].textContent; assert.ok(why.startsWith(L[i].why) && why.replace(/^.*\D(?=\d+ (sn|dk) tutuldu$)/, '') === (h < 90 ? Math.round(h) + ' sn' : Math.round(h / 60) + ' dk') + ' tutuldu', why); }); assert.equal(rows().length, Math.min(12, L.length));
      // a sign and its number stay on one line (−%18 had been cut in two on the phone)
      const signs = () => { const n = l => l.reduce((a, e) => a + (e.textContent.match(/[−+]%\d/g) || []).length, 0), whole = p.$$('#closed em, #log em, #cands em, #open .th em, #pipe em'); assert.equal(n(whole), whole.length); assert.equal(n(p.$$('#closed td.mut, #log, #cands .th, #open .th, #pipe')), whole.length, name + ': işaret sayısından ayrılabilir'); if (whole.length) count('işaretli yüzde'); }; signs(); assert.equal(p.$('#more').hidden, L.length <= 12);
    if (L.length > 12) { await p.click('#more'); assert.equal(rows().length, L.length); days(); clean(p, name + ' bütün işlemler'); signs();  near(total(rows().map(r => num(r[3].textContent))), total(L.map(c => c.pnl)), 0.005 * L.length, 'K/Z sütunu'); await p.click('#more'); assert.equal(rows().length, 12); count('uzun liste'); }
    if (L.length) { const [coin, cost, mult, pnl, why] = line(0), c = L[0]; assert.ok(coin.startsWith(c.symbol), coin); near(num(cost), c.cost, 0.0051, 'yatan'); near(+mult.slice(1), c.mult, 0.0051, 'çarpan'); near(num(pnl), c.pnl, 0.0051, 'K/Z'); assert.ok(why.startsWith(c.why), why); days(); assert.equal(p.text('#closedN'), n > L.length ? `toplam ${n}, son ${L.length} tanesi` : `${n} işlem`); }
    // used-up accounts, groups, record, candidates, pipeline
    assert.equal(p.$('#oldP').hidden, !st.old.length); if (st.old.length) { const o = st.old.at(-1), t = p.$$('#old tr')[1].textContent; assert.equal(p.$$('#old tr').length, st.old.length + 1); assert.ok(t.startsWith(`${o.n}. hesap`) && t.endsWith(`${o.trades}$${o.start.toFixed(2)} → $${o.end.toFixed(2)}`), t); count('biten hesap'); }
    const groups = p.$$('#groups tr').slice(1).map(r => r.querySelectorAll('td').map(e => e.textContent)); if (s) { assert.equal(groups.length, 11); assert.equal(total(groups.slice(0, 2).map(g => +g[1])), n, 'etiketler'); groups.forEach(([k, t, w, m]) => { const g = s.groups[k]; assert.equal(+t, g.trades); assert.equal(w, g.trades ? '%' + g.win_rate.toFixed(0) : '—'); assert.equal(m, g.trades ? '×' + g.avg_mult.toFixed(2) : '—'); }); }
    const log = p.$$('#log div').filter(e => !e.classList.contains('empty')); assert.equal(log.length, st.log.length); if (log.length) assert.ok(log[0].textContent.includes(st.log.at(-1).msg) && log.at(-1).textContent.includes(st.log[0].msg), 'kaydın sırası');
    // the watch book, worked out from its table once more
    const w = d.view.watch, wr = p.$$('#watch tr').map(r => r.querySelectorAll('td')), wn = p.text('#watchN'); assert.equal(p.$$('#watch tr').length, w?.rows.length ? w.rows.length + 1 : 0, name + ': gözlem tablosu');
    if (w?.rows.length) {
      assert.deepEqual(p.$$('#watch th').map(e => e.textContent), ['COIN', 'ADET', '15 DK', '30 DK', '1 SAAT']);
      w.rows.forEach(([g, ...c], i) => { const td = wr[i + 1]; assert.deepEqual([td[0].textContent, +td[1].textContent], [g, Math.max(...c.map(x => x[0]))]); c.forEach(([k, avg, win], j) => { const e = td[j + 2]; assert.equal(e.textContent, k ? `×${avg.toFixed(2)}%${win}` : '—'); const x = k && +e.textContent.match(/^×([\d.]+)%/)[1], look = k < 30 ? 'dim' : x >= 1.06 ? 'pos' : x < 1 ? 'neg' : ''; assert.equal(e.className.replace(/^n ?/, ''), look, `${name} ${g} ${avg}`); count('satır ' + (look || 'arada')); if (!k) count('fiyatı okunamayan satır'); }); });
      assert.ok(wn.includes('ancak ×1.06 ve üstü kazançtır') && wn.includes(`${w.n} coinin saati doldu`) && wn.includes('5 kattan fazlası 5 sayılır'), wn); count('gözlem tablosu');
    } else if (w) { assert.match(wn, /^Bir saati dolan coin henüz yok\./); assert.ok(!/coinin saati doldu|soluk/.test(wn), wn); if (w.open) count('saati dolmayan'); } else assert.equal(wn, s ? 'Defter ilk bakışta açılacak.' : 'Defter ilk bakışta açılacak.');
    if (w) assert.ok(wn.includes(`Şu an ${w.open} coin izleniyor`), wn);
    const cands = p.$$('#cands .note'); assert.equal(cands.length, d.view.cands.length); d.view.cands.forEach((c, i) => { const t = cands[i].textContent; assert.equal(/yalnız sayılarına bakıldı/.test(t), !!c.page); assert.equal(/alım baskısı [\d.]+ · risk \d+\/100/.test(t), !c.page && !!c.tape, t); if (c.page) { assert.ok(/PAS/.test(t)); count('sayfadan elenen'); } }); d.view.cands.forEach((c, i) => assert.ok(cands[i].textContent.startsWith(c.symbol) && cands[i].textContent.includes(ACT[c.brain.action]) && cands[i].textContent.includes(c.brain.thoughts[0].slice(0, 60)), cands[i].textContent)); for (const c of d.view.cands) count(c.brain.action); d.view.cands.forEach((c, i) => assert.equal(/veri bekleniyor/.test(cands[i].textContent), !c.tape));
    const mods = p.$$('#pipe .mod').map(e => e.textContent); assert.deepEqual(mods.map(t => t.match(/^[A-ZİI]+/)[0].slice(0, 4)), ['SCOU', 'CHEC', 'TAPE', 'BEYİ', 'RISK', 'ROUT', 'EXIT']); assert.equal(mods[0].match(/ → (\d+) uygun$/)?.[1], d.view.scout?.read ? String(d.view.scout.fit) : undefined, mods[0]); if (d.view.scout?.read) count('sayıları okunan'); if (d.view.blocked) { assert.ok(mods[4].includes(d.view.blocked)); count('alım kapalı'); } else if (s) assert.ok(mods[4].includes(`%${C('STAKE_PCT') * 100}–${C('STAKE_PCT_HIGH') * 100}`), mods[4]);
    const src = d.view.errors.length; assert.equal(/istek cevapsız/.test(p.text('#srcN')), src > 0); for (const e of d.view.errors) assert.ok(p.text('#src').includes(e)); if (src) count('cevapsız kaynak');
    // the line since the first day: every point inside the picture, the last one at the right edge; the zero line between them
    const pts = [...(p.$('#eq polyline')?.attrs.get('points') || '').matchAll(/([-\d.]+),([-\d.]+)/g)].map(m => [+m[1], +m[2]]); assert.equal(pts.length, p.$('#chart').hidden ? 0 : pts.length, name + ': gizli eğri'); assert.equal(pts.length, !s || st.curve.length + (d.view.t > st.curve.at(-1)[0]) < 2 ? 0 : st.curve.length + (d.view.t > st.curve.at(-1)[0]), name + ': eğri');
    if (pts.length) { assert.ok(pts.every(([x, y], i) => x >= 0 && x <= 300 && y >= 0 && y <= 84 && (!i || x >= pts[i - 1][0]))); assert.equal(pts.at(-1)[0], 300); const end = d.view.t > st.curve.at(-1)[0] ? s.total : st.curve.at(-1)[1], ys = [...st.curve.map(x => x[1]), end, 0]; const lo = Math.min(...ys), hi = Math.max(...ys), y = v => 80 - (v - lo) / (hi - lo) * 76; near(+p.$('#eq line').attrs.get('y1'), y(0), 0.06, 'sıfır çizgisi'); near(+p.$('#eq line').attrs.get('y2'), y(0), 0.06, 'sıfır çizgisi'); near(pts.at(-1)[1], y(end), 0.06, 'son nokta'); near(pts[0][1], y(st.curve[0][1]), 0.06, 'ilk nokta'); count('eğri'); }
    if (width < 900) assert.equal(p.asked.length, 1, 'taze kayıt: hemen yeni bakış istenmez');
  }
  for (const x of ['zararda', 'kârda', 'fiyatsız', 'fiyatı bilinmeyen', 'dakika bekleyen', 'açık', 'yarısı satılan', 'uzun liste', 'biten hesap', 'BUY', 'PASS', 'WAIT', 'bugün kapanan', 'başka gün kapanan', 'alım kapalı', 'cevapsız kaynak', 'eğri', 'işaretli yüzde', 'en iyi ve en kötü ayrı', 'gözlem tablosu', 'saati dolmayan', 'sayfadan elenen', 'sayıları okunan', 'satır pos', 'satır neg', 'satır dim', 'satır arada']) assert.ok(seen[x] >= 2, 'örneklerde olmayan durum: ' + x);
  assert.equal(C('START_USD'), 15, 'sayfa 15 $ yazıyor');
};

// the server's rule: a look when the last one is 25 seconds ago; the record otherwise
function pumpServer(d, ago = 0) {
  const s = { t: d.now - ago, looks: 0, fail: null, n: 7, most: 12000, slow: null, wrong: 0, broken: null, alone: false };      // alone: only the looks of the main bot's check, every 15 minutes
  s.answer = (url, o, p) => {
    assert.match(url, /^\/api\/pumpbot(\?tur=1)?$/); assert.ok(!o.method || o.method === 'GET', 'sayfa sunucuya bir şey göndermez'); if (s.broken) return s.broken;
    const now = p.now - s.wrong; if (s.alone) s.t = Math.max(s.t, Math.floor(now / 900e3) * 900e3); if (url.includes('tur') && now - s.t >= 25e3 && s.n < s.most) { s.t = now; s.looks++; s.n++; }
    const a = pumpSays({ ...d, view: { ...d.view, t: Math.round((s.old ?? s.t) / 1000) } }, { t: s.t, fail: s.fail, page: { m: month(now), n: s.n } }, { now }); a.page.most = s.most;
    return url.includes('tur') && s.slow ? s.slow.then(() => a) : a;
  }; return s;
}
const [REC, LOOK] = ['/api/pumpbot', '/api/pumpbot?tur=1'];
T['pump paneli: kayıt hemen görünür, sayfa açıkken yarım dakikada bir bakılır, gizliyken hiç'] = async () => {
  if (!pump.ilk) return 'python3 yok'; const d = pump.ilk, s = pumpServer(d, 600e3); let go; s.slow = new Promise(r => { go = r; });
  const p = new Page('pump.html', { now: d.now, answer: s.answer }); await p.pass(3000); assert.deepEqual(p.asked, [REC, LOOK], 'önce kayıt, eskiyse ardından bakış'); assert.equal(p.$$('#open .note').length, 1, 'bakış sürerken kayıt görünür'); assert.match(p.text('#when'), /10 dk önce · bakıyor…$/); clean(p, 'bakış sürüyor');
  go(); await p.pass(1000); assert.match(p.text('#when'), /· [1-5] sn önce$/); assert.equal(s.looks, 1); s.slow = null;
  await p.pass(10 * 60e3); assert.ok(s.looks >= 19 && s.looks <= 21, '10 dakikada ' + s.looks + ' bakış'); assert.ok(p.asked.slice(2).every(u => u === LOOK)); assert.equal(p.asked.length, s.looks + 1, 'boşa giden istek yok');
  const hide = on => { p.document.hidden = on; p.fire('visibilitychange'); }; hide(true); const n = p.asked.length; await p.pass(20 * 60e3); assert.equal(p.asked.length, n, 'gizliyken sormaz');
  s.old = p.now - 5 * 60e3; hide(false); assert.doesNotMatch(p.text('#alive'), /bakamadı/); await p.settle(); assert.deepEqual(p.asked.slice(n), [REC, LOOK], 'yeniden görününce hemen'); s.old = undefined;
  // a page that slept for hours has an old answer; that is not a bot that did not look
  hide(true); await p.sleep(13 * 3600e3); p.document.hidden = false; await p.pass(1000); assert.equal(p.text('#alive'), '● 7/24 çalışıyor'); p.fire('visibilitychange'); await p.settle(); assert.equal(p.asked.at(-1), LOOK, 'yeniden açmak da dokunmaktır'); assert.match(p.text('#when'), /· [0-2] sn önce$/); clean(p, 'uyandı');
  // hidden for a moment, also while a look is under way: one loop goes on, not two and not none
  let k = p.asked.length; hide(true); await p.pass(1000); hide(false); await p.pass(100); assert.equal(p.asked.length, k); await p.pass(60e3); assert.equal(p.asked.length, k + 2, 'tek döngü');
  s.slow = new Promise(r => { go = r; }); await p.pass(30e3); k = p.asked.length; hide(true); go(); await p.pass(1000); s.slow = null; await p.pass(120e3); assert.equal(p.asked.length, k); hide(false); await p.pass(100); assert.deepEqual(p.asked.slice(k), [REC, LOOK]); await p.pass(60e3); assert.equal(p.asked.length, k + 4);
  for (const back of [500, 8000]) {      // hidden and opened again while a look is under way: no second question, and afterwards nothing is left behind that asks in the dark
    s.slow = new Promise(r => { go = r; }); await p.pass(30e3); k = p.asked.length; hide(true); await p.pass(back); hide(false); await p.pass(1000); assert.equal(p.asked.length, k); go(); await p.pass(1000); s.slow = null; assert.equal(p.asked.length, k); await p.pass(60e3); assert.equal(p.asked.length, k + 2, 'bakış sırasında gizlenip açılınca');
    s.slow = new Promise(r => { go = r; }); await p.pass(30e3); hide(true); hide(false); go(); await p.pass(100); s.slow = null; k = p.asked.length; hide(true); await p.pass(60e3); assert.equal(p.asked.length, k, 'gizliyken unutulmuş bir zamanlayıcı'); hide(false); await p.pass(100);
  }
  clean(p, 'döngü');
};
T['pump paneli: unutulan sayfa ve biten pay seyrek sorar'] = async () => {
  if (!pump.ilk) return 'python3 yok'; const d = pump.ilk, s = pumpServer(d), p = new Page('pump.html', { now: d.now, answer: s.answer }); await p.pass(1000);
  const during = async ms => { const [n, l] = [p.asked.length, s.looks]; await p.pass(ms); return [p.asked.slice(n), s.looks - l]; };
  await p.sleep(11 * 3600e3); p.fire('pointerdown'); await p.sleep(11 * 3600e3); await p.pass(1000); let [asked, looks] = await during(300e3); assert.equal(asked.length, 10); assert.equal(looks, 10, 'dokunulan sayfa bakmayı sürdürür');
  s.alone = true; await p.sleep(2 * 3600e3); await p.pass(31e3); [asked, looks] = await during(3600e3); assert.ok(asked.length >= 11 && asked.length <= 13 && asked.every(u => u === REC), '12 saat dokunulmadı: ' + asked.length); assert.equal(looks, 0); assert.equal(p.text('#alive'), '● 7/24 çalışıyor'); clean(p, 'unutuldu'); s.alone = false;
  let go; const answer = s.answer; s.answer = null; p.answer = (...a) => new Promise(r => { go = () => r(answer(...a)); }); await p.pass(300e3); const w = p.asked.length; p.fire('pointerdown'); await p.pass(1000); p.fire('keydown'); await p.pass(1000); assert.equal(p.asked.length, w, 'cevap beklerken dokunmak ikinci bir istek göndermez'); p.answer = answer; go(); await p.pass(100); assert.deepEqual(p.asked.slice(w), [LOOK]); await p.sleep(12.1 * 3600e3); await p.pass(31e3); assert.equal(p.asked.at(-1), REC);
  p.fire('pointerdown'); await p.pass(100); assert.deepEqual(p.asked.slice(-2), [REC, LOOK], 'dokununca hemen'); [asked, looks] = await during(300e3); assert.equal(looks, 10); let k = p.asked.length; p.fire('pointerdown'); p.fire('keydown'); await p.pass(100); assert.equal(p.asked.length, k, 'her dokunuş bir istek değildir');
  // the page's share of the month
  s.n = s.most; s.alone = true; await p.pass(31e3); assert.match(seenErr(p), /bu ayki payı doldu/); [asked, looks] = await during(3600e3); assert.ok(asked.length >= 11 && asked.length <= 13 && asked.every(u => u === REC), 'pay bitti: ' + asked.length); assert.equal(looks, 0); assert.equal(p.text('#alive'), '● 7/24 çalışıyor'); p.fire('pointerdown'); await p.pass(1000); assert.equal(p.asked.at(-1), REC); clean(p, 'pay bitti');
  s.n = 0; s.alone = false; await p.pass(301e3); assert.equal(seenErr(p), ''); [asked, looks] = await during(300e3); assert.equal(looks, 10, 'yeni ay'); clean(p, 'yeni ay');
};
T['pump paneli: hatalar ekranı silmez, sorun açıkça yazar'] = async () => {
  if (!pump.ilk) return 'python3 yok'; const d = pump.ilk, s = pumpServer(d), p = new Page('pump.html', { now: d.now, answer: s.answer }); await p.pass(1000); const kept = () => assert.equal(p.$$('#open .note').length, 1, 'ekran silindi');
  for (const [broken, text] of [[new Error('ağ yok'), /Bağlantı hatası: ağ yok/], [{ status: 502, data: { error: 'depo okunamadı' } }, /depo okunamadı/], [{ status: 504, raw: '<html>An error' }, /HTTP 504/], [{ status: 200, raw: 'null' }, /HTTP 200/], [{ status: 200, data: {} }, /HTTP 200/]]) {
    s.broken = broken; const n = p.asked.length; await p.pass(30e3); assert.match(seenErr(p), text); assert.equal(p.$('#state').className, 'panel state warn'); assert.equal(p.text('#alive'), '● 7/24 çalışıyor'); kept(); clean(p, String(text)); assert.equal(p.asked.length, n + 1); s.broken = null; await p.pass(31e3); assert.equal(seenErr(p), ''); assert.equal(p.$('#state').className, 'panel state');
  }
  s.broken = new Error('ağ yok'); await p.pass(200e3); assert.equal(p.text('#alive'), 'sunucuya ulaşılamıyor'); assert.ok(p.asked.length < 25); kept(); s.broken = new Promise(() => {}); await p.pass(120e3); assert.match(seenErr(p), /sunucu cevap vermedi/); s.broken = null; await p.pass(101e3); assert.equal(p.text('#alive'), '● 7/24 çalışıyor'); assert.equal(seenErr(p), '');
  // a look that failed, several of them, and none for 40 minutes
  s.fail = { n: 1, t: d.now, why: '55 saniyede cevap gelmedi' }; await p.pass(31e3); assert.match(seenErr(p), /^Son bakış yapılamadı \(55 saniyede cevap gelmedi\)/); assert.equal(p.$('#state').className, 'panel state warn'); s.fail.n = 3; await p.pass(31e3); assert.match(seenErr(p), /^Son 3 bakış yapılamadı/); s.fail = null;
  s.old = p.now - 39 * 60e3; await p.pass(31e3); assert.equal(p.text('#alive'), '● 7/24 çalışıyor'); s.old = p.now - 41 * 60e3; await p.pass(31e3); assert.equal(p.text('#alive'), '● 42 dk bakamadı'); assert.equal(p.$('#state').className, 'panel state bad'); s.old = p.now - 5 * 3600e3; await p.pass(31e3); assert.match(p.text('#alive'), /^● 5\.0 sa bakamadı$/); clean(p, 'bakamadı'); s.old = undefined; await p.pass(31e3); assert.equal(p.$('#state').className, 'panel state');
  // the watch book: a record from before it, a look that could not write it, a group without a single later price
  for (const [w, text, rows] of [[undefined, /^Defter ilk bakışta açılacak\.$/, 0], [{ error: 'KeyError: x' }, /^Defter bu bakışta yazılamadı \(KeyError: x/, 0], [{ t: 1, n: 40, open: 3, after: [15, 30, 60], win: 1.06, cap: 5, rows: [['bütün coinler', [40, 1.055, 33], [30, 0.995, 0], [0, null, null]], ['yaşı <5 dk', [30, 1.056, 100], [29, 0.2, 0], [30, 0.996, 3]]] }, /40 coinin saati doldu/, 3]]) {
    const q = new Page('pump.html', { now: d.now, answer: pumpServer({ ...d, view: { ...d.view, watch: w, scout: { listed: 4, passed: 2, dropped: {} } } }).answer }); await q.pass(500); assert.match(q.text('#watchN'), text); assert.equal(q.$$('#watch tr').length, rows); clean(q, 'gözlem defteri'); assert.doesNotMatch(q.text('#pipe'), / uygun/);
    if (rows) assert.deepEqual(q.$$('#watch td').map(e => [e.textContent, e.className]), [['bütün coinler', ''], ['40', 'n'], ['×1.05%33', 'n '], ['×0.99%0', 'n neg'], ['—', 'n dim'], ['yaşı <5 dk', ''], ['30', 'n'], ['×1.06%100', 'n pos'], ['×0.20%0', 'n dim'], ['×1.00%3', 'n ']]);
  }
  // new coins could not be judged; the first visit of all; no server at the first visit
  const e = pumpServer({ ...d, view: { ...d.view, broke: 'KeyError: x' } }), q = new Page('pump.html', { now: d.now, answer: e.answer }); await q.pass(500); assert.match(seenErr(q), /Yeni coinler değerlendirilemedi \(KeyError: x\)/); clean(q, 'broke');
  let a = { ...pumpAnswer(null), now: d.now }; const r = new Page('pump.html', { now: d.now, answer: () => a }); await r.pass(500); assert.equal(r.text('#alive'), 'ilk bakış bekleniyor'); assert.deepEqual(r.asked, [REC, LOOK]); clean(r, 'boş kayıt'); a = { ...pumpAnswer(null), now: d.now, fail: { n: 1, t: 1, why: 'HTTP 500' } }; await r.pass(31e3); assert.match(seenErr(r), /HTTP 500/); a = pumpSays(d); await r.pass(31e3); assert.equal(r.$$('#open .note').length, 1); clean(r, 'ilk bakış geldi');
  const z = new Page('pump.html', { now: d.now, answer: () => new Error('ağ yok') }); await z.pass(1000); assert.equal(z.text('#alive'), 'sunucuya ulaşılamıyor'); assert.match(seenErr(z), /ağ yok/); await z.pass(60e3); assert.equal(z.asked.length, 3); clean(z, 'ilk ziyarette ağ yok');
};
T['pump paneli: telefonun saati, ağdaki kopya, geç gelen eski cevap'] = async () => {
  if (!pump.ilk) return 'python3 yok'; const d = pump.ilk;
  for (const wrong of [-3 * 3600e3, 0, 3 * 3600e3]) { const s = pumpServer(d, 600e3); s.wrong = wrong; const p = new Page('pump.html', { now: d.now + wrong, answer: s.answer }); await p.pass(3400); assert.match(p.text('#when'), /· 3 sn önce$/, 'saat farkı ' + wrong); assert.equal(s.looks, 1); await p.pass(300e3); assert.equal(s.looks, 11); assert.match(p.text('#open'), / · 5 dk · /); clean(p, 'saat ' + wrong); }
  // the network kept the answer for 15 seconds
  const p = new Page('pump.html', { now: d.now + 15e3, answer: () => ({ status: 200, data: pumpSays(d), headers: { age: '15' } }) }); await p.pass(200); assert.match(p.text('#when'), /· 15 sn önce$/); assert.equal(p.asked.length, 1);
  // two kept copies: the one of the record may be older than the look we already have
  const now = d.now, old = pumpSays(d), fresh = pumpSays({ ...d, now: now + 30e3, state: { ...d.state, cash: 12.34 }, view: { ...d.view, t: d.view.t + 30 } }); let a = fresh; const q = new Page('pump.html', { now: now + 30e3, answer: () => a }); await q.pass(100); assert.match(q.text('#cards'), /\$12\.34/); a = old; await q.pass(30e3); assert.match(q.text('#cards'), /\$12\.34/, 'eski cevap ekrandakini geri aldı'); clean(q, 'eski cevap');
};
T['pump paneli: cihazda kalan eski deneme durur, kayıt indirilir'] = async () => {
  if (!pump.ilk) return 'python3 yok'; const d = pump.ilk, old = { ticks: 12, cash: 9.5, positions: [], closed: [{ pnl: 1 }, { pnl: -2 }, { pnl: -0.5 }] }, saved = { 'pumpbot:v1': JSON.stringify(old), 'pumpbot:view': JSON.stringify({ stats: { equity: 11.25 } }), 'pumpbot:eq': '[[1,15]]', 'pumpbot:ay': '{"m":"2026-12","n":9}' };
  const p = new Page('pump.html', { now: d.now, answer: pumpServer(d).answer, saved: { ...saved } }); await p.pass(500); assert.equal(p.$('#mine').hidden, false); assert.match(p.text('#mine'), /\$11\.25 · 12 tur · 3 kapanan işlem, 1 kârlı/); await p.click('#exp'); const out = JSON.parse(p.saved.text); assert.equal(out.sunucu.st.cash, d.state.cash); assert.equal(out.cihaz.cash, 9.5); assert.deepEqual(Object.fromEntries(p.store), saved, 'cihazdaki kayda dokunulmaz'); clean(p, 'eski deneme');
  for (const v of [{}, { 'pumpbot:v1': '{bozuk' }, { 'pumpbot:v1': 'null' }, { 'pumpbot:v1': '{"ticks":0}' }]) { const q = new Page('pump.html', { now: d.now, answer: pumpServer(d).answer, saved: v }); await q.pass(500); assert.equal(q.$('#mine').hidden, true); await q.click('#exp'); assert.ok(JSON.parse(q.saved.text).sunucu); clean(q, JSON.stringify(v)); }
  const no = new Page('pump.html', { now: d.now, answer: pumpServer(d).answer }); no.window.localStorage.getItem = () => { throw new Error('SecurityError'); }; await no.pass(500); clean(no, 'depo kapalı');
};

await run('sayfalar', T);
