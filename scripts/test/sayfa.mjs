// Opens the five pages of public/ in the small made-up browser of dom.mjs, with samples written by the other tests, and presses everything there is to press:
//   · no script error, no broken markup, no "undefined" / "NaN" anywhere, no text of the outside world taken for HTML
//   · the numbers on the main panel are calculated a second time, also while live prices come in
//   · first visit, server errors, answers in the wrong order, no network
//   · every id a script asks for exists; every file a page links to is there; no old .gz copy that would replace a page at the build
// Run: node scripts/test/sayfa.mjs [name] · V=1 lists the cases · KAYIT=<folder with samples> (without it the samples are made first, ~15 s)
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Page, PUBLIC } from './dom.mjs';
import { run } from './piyasa.mjs';

const ROOT = join(import.meta.dirname, '../..'), PAGES = readdirSync(PUBLIC).filter(f => f.endsWith('.html'));

// ---- samples
const own = process.env.KAYIT ? null : mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'sayfa-')), DIR = process.env.KAYIT || own;
if (own) process.on('exit', () => rmSync(own, { recursive: true, force: true }));
const start = (cmd, args, out) => new Promise(done => { const p = spawn(cmd, args, { cwd: ROOT, env: { ...process.env, KAYIT: DIR, LIB: '', V: '' }, stdio: ['ignore', out ? openSync(join(DIR, out), 'w') : 'ignore', 'ignore'] }); p.on('error', () => done(-1)); p.on('close', done); });
if (own) {
  const node = (...a) => start(process.execPath, a.map((x, i) => (i ? x : `scripts/test/${x}`)));
  await Promise.all([node('motor.mjs', '3', '1'), node('hisse.mjs', '130', '1'), node('opsiyon.mjs'), node('turev.mjs'), start('python3', ['-m', 'pumpbot.tests.ornek'], 'pump.jsonl')]);
}
const read = name => JSON.parse(readFileSync(join(DIR, name + '.json'), 'utf8')), copy = x => structuredClone(x);
const pump = existsSync(join(DIR, 'pump.jsonl')) ? Object.fromEntries(readFileSync(join(DIR, 'pump.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => { const d = JSON.parse(l); return [d.name, d]; })) : {};

// ---- helpers
// Every free text of a sample gets a piece of HTML at its end. If a page puts it on the screen as HTML, dom.mjs builds an <img onerror> from it.
const EVIL = ` <img src=x onerror="hata()">&"'`, FREE = new Set(['reason', 'msg', 'title', 'why', 'text', 'name', 'src', 'desc', 'outlook', 'prot', 'lastError', 'err', 'rateNote', 'asOf', 'thoughts', 'symbol', 'veto']);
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
  }
  for (const [, u] of readFileSync(join(PUBLIC, 'sw.js'), 'utf8').match(/FILES = \[(.*?)\]/s)[1].matchAll(/'([^']+)'/g)) assert.ok(there(u), 'sw.js: ' + u);
  for (const i of JSON.parse(readFileSync(join(PUBLIC, 'manifest.webmanifest'), 'utf8')).icons) assert.ok(there(i.src), 'manifest: ' + i.src);
};

// ---- main panel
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

T['ana panel: bugünden eski bir saat, günüyle birlikte yazılır'] = async () => {
  const { now, state } = read('ana_dolu'), s = copy(state), H = 3.6e6, day = t => new Date(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }), time = t => new Date(t).toLocaleTimeString('tr-TR', { hour12: false }), old = now - 36 * H, older = now - 50 * H, today = now - 60e3;
  s.positions[0].openedAt = old; s.positions[1].openedAt = today; s.learn.lessons = [{ ...s.learn.lessons[0], t: old, text: 'ders' }];
  s.log = [[older, 'ENTER', 'AAA', 'ilk'], [older + 6e4, 'SCAN', '', 'aynı gün'], [today, 'SCAN', '', 'bugün']].map(([t, type, coin, msg]) => ({ t, type, coin, msg }));
  const p = ana(s, now); await p.pass(1500); assert.notEqual(day(old), day(today));
  assert.deepEqual(p.$$('#posList .pcard').slice(0, 2).map(c => c.textContent.match(/AÇILIŞ\s*(.*?)\s*GRAFİKLER/s)[1]), [`${day(old)} ${time(old).slice(0, 5)}`, time(today)]);
  assert.ok(p.text('#summary').includes(`Son hareket ${day(older)} ${time(older).slice(0, 5)}: AAA pozisyon açıldı`), p.text('#summary')); assert.equal(p.$('#ag-learn').title, `${day(old)} ${time(old).slice(0, 5)} · ders`);
  assert.deepEqual(p.$$('#term .ln').map(l => l.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean).map(l => l.match(/──.*──|ilk|aynı gün|bugün/)[0]), [`── ${day(older)} ──`, 'ilk', 'aynı gün', `── ${day(today)} ──`, 'bugün']); clean(p, 'günler');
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
  await p.sleep(4 * 3600e3); say(x.entry * 0.95); await p.pass(1000); assert.equal(p.chart.last.time, n + 14400); assert.equal(p.chart.last.open, x.entry * 1.07); clean(p, 'canlı mum');
  // the position closes while its chart is open
  const kept = s.positions; s.positions = kept.slice(1); await p.pass(21e3); assert.match(p.text('#chInfo'), /pozisyon kapandı/); assert.equal(p.chart.lines.length, 0); s.positions = kept;
  p.window.history.back(); await p.pass(50); assert.equal(p.$('#chModal').hidden, true, 'telefonun geri tuşu grafiği kapatır'); assert.equal(p.chart.open, false);
  okx = 'boş'; await p.pass(21e3); await p.click(p.$('.chbtn'), 200); assert.deepEqual(lines(), want, 'OKX cevap vermezse site üzerinden'); await p.click('#chClose'); assert.equal(p.$('#chModal').hidden, true); assert.equal(p.window.history.state, null);
  okx = site = 'hata'; await p.click(p.$('.chbtn'), 200); assert.match(p.text('#chMsg'), /grafik açılamadı: mum yok/); p.fire('keydown', { key: 'Escape' }); await p.pass(50); assert.equal(p.$('#chModal').hidden, true); clean(p, 'grafik hataları');
};

T['ana panel: ilk ziyaret, sunucu hatası, ağ yok, eski kayıt'] = async () => {
  const { now, state } = read('ana_son'); let a = new Error('ağ yok');
  const p = ana(null, now, { answer: () => a }); await p.pass(1000); assert.match(p.text('#banner'), /bota ulaşılamıyor: ağ yok/); assert.match(p.text('#statusTag'), /ÇEVRİMDIŞI/); clean(p, 'ilk ziyaret');
  a = failed('Blob cevap vermiyor'); await p.pass(20e3); assert.match(p.text('#banner'), /Blob cevap vermiyor/); a = state; await p.pass(20e3); assert.equal(p.$('#banner').classList.contains('on'), false); assert.match(p.text('#statusTag'), /CANLI/); assert.ok(p.store.get('bb.last'));
  a = new Error('ağ yok'); await p.pass(25e3); assert.match(p.text('#statusTag'), /ÇEVRİMDIŞI/, 'yazı bir saniye sonra kaybolmaz'); a = state; await p.pass(20e3); assert.match(p.text('#statusTag'), /CANLI/);
  a = { ...state, lastError: 'fiyat listesi eksik' }; await p.pass(20e3); assert.match(p.text('#banner'), /son kontrolde hata: fiyat listesi eksik/);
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

// ---- lab
T['laboratuvar: defterler, ayrıntılar, hata ve boş durum'] = async () => {
  for (const name of ['ilk', 'dolu', 'son']) {
    const { now, state } = read('ana_' + name), s = evil(state), p = new Page('lab.html', { now, answer: () => s }); await p.pass(200); clean(p, 'lab ' + name);
    const n = s.lab.books.length; assert.equal(p.$$('tr.row').length, n); assert.equal(p.$$('.log div').length, s.lab.log.length || 1);
    for (let i = 0; i < n; i++) { await p.click(p.$$('tr.row')[i]); assert.equal(p.$$('tr.det').length, 1); clean(p, s.lab.books[i].id); const b = s.lab.books[i]; assert.equal(p.$$('.det .mini').length, b.open.length + b.closed.length, b.id); await p.click(p.$$('tr.row')[i]); assert.equal(p.$$('tr.det').length, 0); }
  }
  const { now, state } = read('ana_son'); let a = failed('durum okunamadı'); const p = new Page('lab.html', { now, answer: () => a }); await p.pass(200);
  assert.match(p.text('body'), /durum okunamadı/, 'sunucu hatası görünür'); assert.doesNotMatch(p.text('#body'), /henüz başlamadı/); a = { ...state, lab: null }; await p.pass(60e3); assert.match(p.text('#body'), /henüz başlamadı/); clean(p, 'başlamadı');
  a = state; await p.pass(60e3); assert.equal(p.$$('tr.row').length, state.lab.books.length); assert.match(p.text('#upd'), /son adım/); a = new Error('ağ'); await p.pass(60e3); assert.match(p.text('#upd'), /bağlantı hatası/); assert.equal(p.$$('tr.row').length, state.lab.books.length); clean(p, 'ağ');
};

// ---- stocks
for (const name of ['ilk', 'orta', 'son']) for (const width of [412, 1400]) T[`borsa paneli (${name}, ${width}): sekmeler, süzgeçler, sıralama, ayrıntı`] = async () => {
  const { now, state } = read('borsa_' + name), s = evil(state), p = new Page('borsa.html', { now, width, answer: () => s }); await p.pass(1000); clean(p, 'açılış');
  for (const m of [s.markets.us, s.markets.bist]) {
    await p.click(`.tab[data-mk=${m.id}]`); assert.equal(p.$$('.pc').length, m.positions.length); assert.equal(p.$$('#watch tr.row').length, m.watch.length); assert.equal(p.$$('#news a').length, m.news.length);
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
    for (const r of cands) { const w = m.watch.find(w => r.querySelector('.sym').textContent === w.s), t = r.textContent; assert.equal(t.includes('SEÇİLDİ'), !!w.plan, w.s); assert.equal(t.includes('HABER'), /haber/.test(w.veto || ''), `${w.s}: ${w.veto}`); assert.equal(t.includes('GRAFİK'), /grafi/.test(w.veto || ''), `${w.s}: ${w.veto}`); assert.equal(t.includes('yedek'), !w.plan && !w.veto, w.s); }
    if (m === us) { assert.ok(cands.some(r => r.textContent.includes('HABER')) && cands.some(r => r.textContent.includes('GRAFİK')), 'atlanan hisseler listede'); assert.match(p.text('#plan'), /200 günlük ortalamanın altında/); }
  }
  assert.equal(grades.size, 4, 'örnekte eksik not: ' + [...grades]);
  const q = new Page('borsa.html', { now, answer: () => s }); await q.pass(500); clean(q, 'HTML içeren metinler');
  // a list without any news, and a market that has never been checked
  for (const m of Object.values(state.markets)) { m.news = []; m.companyNews = {}; m.watch.forEach(w => { w.news = null; w.fin = null; w.pick = false; }); } const r = new Page('borsa.html', { now, answer: () => state }); await r.pass(500); clean(r, 'haber yok'); assert.match(r.text('#news'), /haber y/); assert.match(r.text('#plan'), /kurala uyan hisse yok/);
};
T['borsa paneli: bir borsanın hatası öbüründe görünmez, sunucu hatası'] = async () => {
  const { now, state } = read('borsa_son'); state.markets.bist.lastError = 'XU100.IS endeks verisi alınamadı'; let a = state;
  const p = new Page('borsa.html', { now, answer: () => a, saved: { 'borsa-mk': 'bist' } }), shown = () => p.$('#err').style.display === 'block' ? p.text('#err') : ''; await p.pass(300);
  assert.match(shown(), /BIST: son kontrolde hata/); await p.click('.tab[data-mk=us]'); assert.equal(shown(), '', 'ABD sekmesinde BIST hatası'); await p.click('.tab[data-mk=bist]'); assert.match(shown(), /XU100/);
  a = failed('kayıt okunamadı'); await p.pass(300e3); assert.match(shown(), /Veri alınamadı: kayıt okunamadı/); a = state; state.markets.bist.lastError = null; await p.pass(300e3); assert.equal(shown(), ''); clean(p, 'hatalar');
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
  for (const f of ['bos', 'acik', 'kapanan']) { const s = read('defter_' + f), p = new Page('turev.html', { now: s.now, hash: '#defter', answer: () => evil(s) }); await p.pass(1500); clean(p, f); assert.equal(p.$$('.bk').length, s.data.books.length); assert.equal(p.$$('.pp').length, s.data.books.reduce((a, b) => a + b.open.length, 0)); }
  // one point only in a history: a line needs two
  const one = read('defter_acik'); one.data.books[0].hist = [[one.now, 1000]]; const v = structuredClone(D.vadeli); v.data.global[0].spark = [5]; v.data.global[1].spark = [];
  let p = new Page('turev.html', { now: nowD, hash: '#vadeli', answer: turevAnswer({ vadeli: () => v, defter: () => one }) }); await p.pass(1500); clean(p, 'tek nokta'); await p.click('.tab[data-t=defter]', 1500); clean(p, 'tek nokta (defter)');
  p = new Page('turev.html', { now: nowD, hash: '#vadeli', answer: turevAnswer({ vadeli: () => D.vadeli_eksik }) }); await p.pass(1500); clean(p, 'eksik kaynak');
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
T['pump paneli: her durum, düğmeler, hatalar'] = async () => {
  if (!Object.keys(pump).length) return 'python3 yok, örnek yapılamadı';
  for (const [name, d] of Object.entries(pump)) for (const width of [412, 1400]) {
    const e = evil({ state: d.state, view: d.view }), p = new Page('pump.html', { now: d.now, width, saved: { 'pumpbot:v1': JSON.stringify(e.state), 'pumpbot:view': JSON.stringify(e.view), 'pumpbot:eq': JSON.stringify([[1, 15], [2, d.view.stats?.equity ?? 15]]) }, answer: () => e }); await p.pass(100); clean(p, name);
    assert.equal(p.$$('#open .note').length, d.state.positions.length); assert.equal(p.$$('#closed table tr').length, d.state.closed.length ? d.state.closed.length + 1 : 0); assert.equal(p.$$('#cands .note').length, d.view.cands.length);
    assert.equal(/fiyat verisi/.test(p.text('#open')), d.state.positions.some(x => x.blind), name + ': veri beklendiği yazmalı');
  }
  const { now, state, view } = pump.ilk; let a = { state, view }, sent = null; const p = new Page('pump.html', { now, answer: (url, o) => { sent = JSON.parse(o.body); return a; } }); await p.pass(100); assert.match(p.text('#since'), /henüz başlamadı/); clean(p, 'boş');
  await p.click('#run', 100); assert.equal(sent.state, null); assert.match(p.text('#run'), /Durdur/); assert.equal(p.$$('#open .note').length, 1); await p.pass(41e3); assert.equal(p.asked.length, 3, '20 saniyede bir'); assert.equal(sent.state.cash, state.cash);
  a = new Error('ağ yok'); await p.pass(20e3); assert.match(p.text('#errs'), /bağlantı hatası: ağ yok/); assert.equal(p.$$('#open .note').length, 1, 'ağ hatasında durum kaybolmaz'); a = failed('durum çok büyük'); await p.pass(20e3); assert.match(p.text('#errs'), /durum çok büyük/); clean(p, 'hatalar');
  a = { state, view }; await p.pass(20e3); assert.equal(p.text('#errs'), ''); await p.click('#run'); const n = p.asked.length; await p.pass(60e3); assert.equal(p.asked.length, n, 'durunca sormaz'); await p.click('#once', 100); assert.equal(p.asked.length, n + 1);
  // a turn without prices has no results: the last ones stay on the screen instead of "equity = cash"
  const eq = p.text('#cards'); assert.match(eq, new RegExp('ÖZSERMAYE\\$' + view.stats.equity.toFixed(2))); a = { state, view: { errors: ['tur hatası: X'] } }; await p.click('#once', 100); assert.match(p.text('#errs'), /tur hatası: X/); assert.equal(p.text('#cards'), eq); a = { state, view }; await p.click('#once', 100);
  // "one turn" while the bot runs must not start a second loop
  await p.click('#run', 100); for (let i = 0; i < 3; i++) await p.click('#once', 100); const n2 = p.asked.length; await p.pass(60e3); assert.equal(p.asked.length, n2 + 3, 'dakikada üç tur'); await p.click('#run'); await p.pass(30e3);
  // a reset while a turn is on its way: its late answer must not bring the old account back
  let send; a = new Promise(r => { send = r; }); await p.click('#once', 100); await p.click('#reset', 100); send({ state, view }); await p.pass(1000); assert.match(p.text('#since'), /henüz başlamadı/); assert.equal(p.store.size, 0); a = { state, view }; await p.click('#once', 100); assert.equal(sent.state, null); assert.equal(p.$$('#open .note').length, 1); clean(p, 'tur sırasında sıfırlama');
  a = new Promise(() => {}); await p.click('#once', 100); await p.pass(80e3); assert.match(p.text('#errs'), /sunucu cevap vermedi/); a = { state, view }; await p.click('#once', 100); assert.equal(p.text('#errs'), '');
  await p.click('#exp'); assert.equal(JSON.parse(p.saved.text).state.cash, state.cash); await p.click('#reset'); assert.equal(p.store.size, 0); assert.match(p.text('#since'), /henüz başlamadı/); clean(p, 'sıfırlama');
};

await run('sayfalar', T);
