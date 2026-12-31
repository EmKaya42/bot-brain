// Does the health check of the live bot (scripts/saglik.mjs) see what it is there for? Takes records the made-up markets left behind (KAYIT, see
// hepsi.mjs), breaks them in one place at a time and expects exactly the matching message; the untouched records must raise nothing.
// Run: node scripts/test/saglik.mjs [name] · V=1 lists the cases · KAYIT=<folder with samples> (without it they are made first)
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { examine, open, dueStocks, py } from '../saglik.mjs';
import { pumpAnswer } from '../../lib/pumpbot.js';

const MIN = 6e4, HOUR = 36e5, DAY = 864e5, ROOT = join(import.meta.dirname, '../..');
const own = process.env.KAYIT ? null : mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'saglik-')), DIR = process.env.KAYIT || own;
if (own) for (const [f, a] of [['motor', ['3', '1']], ['hisse', ['130', '1']], ['opsiyon', []]]) spawnSync(process.execPath, [join(import.meta.dirname, f + '.mjs'), ...a], { cwd: ROOT, env: { ...process.env, KAYIT: DIR, V: '' }, stdio: 'ignore' });
if (own) writeFileSync(join(DIR, 'pump.jsonl'), spawnSync('python3', ['-B', '-m', 'pumpbot.tests.ornek'], { cwd: ROOT, encoding: 'utf8' }).stdout || '');
const read = f => { const o = JSON.parse(readFileSync(join(DIR, f), 'utf8')), data = o.state || o; return { kind: data.markets ? 'stocks' : data.lab ? 'state' : 'options', name: f, data, now: o.now }; };
const FULL = read('ana_dolu.json'), LAST = read('ana_son.json'), STOCKS = read('borsa_son.json'), OPT = read('defter_acik.json');
// the pump bot: what /api/pumpbot says after each of the samples (none without Python)
const pumps = whole => Object.fromEntries((existsSync(join(DIR, 'pump.jsonl')) ? readFileSync(join(DIR, 'pump.jsonl'), 'utf8') : '').split('\n').filter(Boolean).map(JSON.parse).map(d => {
  const data = JSON.parse(JSON.stringify(pumpAnswer({ t: d.now, st: d.state, view: d.view.stats ? d.view : { errors: d.view.errors, again: true }, page: { m: '2026-12', n: 7 }, writes: { m: '2026-12', n: 3 }, persistedAt: d.now - HOUR }, whole))), now = d.now + 5000; return [d.name, { kind: 'pump', name: 'pump ' + d.name, data: { ...data, now }, now }];
})), PUMPS = pumps(false), WHOLE = pumps(true);                     // whole: with the rows of the watch book
if (own) rmSync(own, { recursive: true, force: true });
assert.ok(FULL.data.positions.length >= 2 && Object.keys(FULL.data.basket.pos).length > 8 && LAST.data.closed.length > 3, 'test: örnek kayıtlar boş');

// what the change adds to the messages of the untouched records
const news = (docs, f, etags, time = 0) => {
  const was = examine(structuredClone(docs), {}, 0), now = structuredClone(docs); f(...now); const r = examine(now, etags, time), left = (a, b) => a.filter(x => !b.includes(x));
  return { bad: left(r.bad, was.bad), notes: left(r.notes, was.notes), looks: left(r.looks, was.looks) };
};
// each change must bring messages of one kind only: want = a pattern for "bad", or { notes: … } / { looks: … }
const each = (docs, list) => { for (const [name, f, want] of list) {
  const r = news(docs, f), [k, re] = want instanceof RegExp ? ['bad', want] : want ? Object.entries(want)[0] : ['', null];
  for (const x of ['bad', 'notes', 'looks']) if (x === k) assert.ok(r[x].length && r[x].every(m => re.test(m)), `${name}: beklenen ${re}, gelen ${JSON.stringify(r[x])}`); else assert.deepEqual(r[x], [], name);
} };
const st = f => d => f(d.data, d), shift = (d, ms) => { d.now = d.data.lastTick + ms; };

const cases = {
  'sağlam kayıtlar sorun çıkarmaz': () => {
    for (const d of [FULL, LAST, STOCKS, OPT]) { const r = examine([d], {}, 0); assert.deepEqual([r.bad, r.looks], [[], []], d.name); assert.ok(r.n >= 6); }
    assert.ok(examine([FULL], {}, 0).n > 60); assert.equal(examine([], {}, 0).n, 0);
  },
  'ana bot: çalışıyor mu, hata var mı': () => each([FULL], [
    ['35 dakika', d => shift(d, 35 * MIN), null], ['36 dakika', d => shift(d, 36 * MIN), /^bot 36 dakikadır kontrol yapmadı/],
    ['hata', st(s => { s.lastError = 'OKX HTTP 503'; }), /son kontrolde hata: OKX HTTP 503/], ['hata alanı yok', st(s => { delete s.lastError; }), /son kontrolde hata: undefined/],
    ['denetim eski', st(s => { s.audit.t -= 1; }), /kendini denetlemedi/], ['denetim yok', st(s => { delete s.audit; }), /kendini denetlemedi/],
    ['denetim sorun buldu', st(s => { s.audit.now = ['BTC: stop yanlış yerde', 'x']; }), /^botun kendi denetimi: (BTC: stop yanlış yerde|x)$/],
  ]),
  'ana bot: ayarlar repodaki gibi mi': () => each([FULL], [
    ...[['risk', 0.0035], ['maxOpen', 21], ['minAgree', 2], ['noLong', false], ['topVol', null], ['topVol', 30], ['gb', null], ['basket', null]].map(([k, v]) => [k, st(s => { s.config[k] = v; }), new RegExp(`canlı ayar ${k} repodakinden farklı`)]),
    ['iz stop', st(s => { s.config.strat.trailAtr = 2; }), /canlı ayar strat/], ['korumanın eşiği', st(s => { s.config.gb.pct = 0.03; }), /canlı ayar gb/], ['limit emir süresi başka', st(s => { s.config.basket.rest = 0; }), /canlı ayar basket/], ['alan yok', st(s => { delete s.config.risk; }), /canlı ayar risk .*undefined/],
    ['sırası başka', st(s => { s.config.strat = Object.fromEntries(Object.entries(s.config.strat).reverse()); }), null],
  ]),
  'ana bot: para ve pozisyonlar': () => each([FULL], [
    ['sermaye 0,026 fazla', st(s => { s.equity += 0.026; }), /^sermaye .* yazıyor/], ['sermaye 0,01 fazla', st(s => { s.equity += 0.01; }), null], ['sermaye yok', st(s => { s.equity = null; }), /sermaye|sepetin bir tarafı/],
    ['21 pozisyon', st(s => { while (s.positions.length < 21) s.positions.push({ ...s.positions[0], id: 'x' + s.positions.length, coin: 'x' + s.positions.length, upnl: 0 }); }), /^21 açık pozisyon/],
    ['aynı coin', st(s => { s.positions.push({ ...s.positions[0], id: 'y', upnl: 0 }); }), /aynı coinde/],
    ['LONG', st(s => { const p = s.positions[0]; p.dir = 'LONG'; p.be = false; p.sl = p.entry - p.r; }), /LONG açık/],
    ['stop ters', st(s => { const p = s.positions[0]; p.be = false; p.sl = p.entry - p.r; }), /stop yanlış yerde/], ['kilitli stop ters', st(s => { const p = s.positions[0]; p.be = true; p.sl = p.entry + p.r; }), /stop yanlış yerde/],
    ['risk iki katı', st(s => { s.positions[0].qty0 *= 2.3; }), /: risk %/], ['risk yarım', st(s => { s.positions[0].qty0 *= 0.5; }), null],
    ['büyüklük ayarı değişmeden önce açılmış', st(s => { s.positions[0].qty0 *= 2.3; s.gbReset = s.positions[0].openedAt + 1; }), null], ['ayar değişirken açılmış', st(s => { s.positions[0].qty0 *= 2.3; s.gbReset = s.positions[0].openedAt; }), /: risk %/],
    ['stop bakılamıyor', st(s => { s.positions[0].lastCheck = s.lastTick - 46 * MIN; }), /stop 46 dakikadır/], ['fiyatı yok', st(s => { s.positions[0].lastCheck = s.lastTick - 46 * MIN; s.positions[0].miss = s.lastTick; }), null],
  ]),
  'ana bot: 40 işlem kuralı ve yarım büyüklük': () => {
    const fill = (s, R) => { s.closed = Array.from({ length: 50 }, (_, i) => ({ ...s.closed[0], id: 'k' + i, R: i < 40 ? R : -9, closedAt: s.lastTick - (i + 1) * HOUR, openedAt: s.lastTick - (i + 2) * HOUR })); };
    each([FULL], [
      ['ekside, sınır 12', st(s => { fill(s, -0.1); s.cold = true; s.maxNow = 12; }), null], ['ekside, sınır 20', st(s => { fill(s, -0.1); s.cold = false; s.maxNow = 20; }), /son 40 işlemin toplamı -4.0R/], ['ekside, yanlış sınır', st(s => { fill(s, -0.1); s.cold = true; s.maxNow = 20; }), /en fazla 20/],
      ['artıda, sınır 20', st(s => { fill(s, 0.1); s.cold = false; s.maxNow = 20; }), null], ['artıda, sınır 12', st(s => { fill(s, 0.1); s.cold = true; s.maxNow = 12; }), /toplamı 4.0R/],
      ['koruma sürüyor', st(s => { s.pauseUntil = s.lastTick + 1; s.soft = 0.5; }), null], ['koruma sürüyor, tam büyüklük', st(s => { s.pauseUntil = s.lastTick + 1; s.soft = 1; }), /büyüklük çarpanı 1/], ['koruma bitti', st(s => { s.pauseUntil = s.lastTick; s.soft = 0.5; }), /büyüklük çarpanı 0.5/],
    ]);
  },
  'ana bot: sepet': () => {
    const at = h => st((s, d) => { const day = Math.floor(s.lastTick / DAY) * DAY; s.basket.day = day - 2 * DAY; const t = day + h * HOUR; for (const k of ['lastTick', 'persistedAt']) s[k] = t; s.audit.t = s.lab.lastStep = t; for (const p of s.positions) p.lastCheck = t; s.curve = s.curve.filter(x => x[0] <= t); s.curve.push([t, s.equity]); s.pauseUntil = s.soft < 1 ? t + 1 : t; d.now = t + MIN; });
    const even = s => { const t = d => Object.values(s.basket.pos).reduce((a, x) => a + Math.max(0, d * x.q * x.ref), 0), k = t(-1) / t(1); for (const x of Object.values(s.basket.pos)) if (x.q > 0) x.ref *= k; };
    const side = (s, sign, k) => { for (const x of Object.values(s.basket.pos)) if (x.q * sign > 0) { x.ref *= k; } };
    each([FULL], [
      ['dün gece ayarlanmadı, 00:30', at(0.5), null], ['dün gece ayarlanmadı, 01:00', at(1), /sepet bugün ayarlanmadı/], ['sepet yok', st(s => { s.basket = null; }), /sepet bugün ayarlanmadı|yazıyor, bakiye/],
      ['iki taraf da büyük', st(s => { side(s, 1, 2.5); side(s, -1, 2.5); }), /sepetin bir tarafı/], ['bir taraf küçük', st(s => { even(s); side(s, 1, 0.78); }), { notes: /sepet dengesiz/ }], ['bir taraf biraz küçük', st(s => { even(s); side(s, 1, 0.82); }), null],
      ['55 günde -%9,2', st(s => { s.basket.net = -92 - s.basket.upnl; }), { looks: /^sepet son 55 günde %-9\.2/ }], ['55 günde -%9', st(s => { s.basket.net = -90 - s.basket.upnl; }), null],
      ...[[45, null], [46, /^sepetin limit emirleri 45 dakikadır sonuçlanmadı$/]].map(([m, want]) => [`limit emirleri ${m} dakikadır bekliyor`, st(s => { s.basket.wait = { t: s.lastTick - m * MIN, n: 3, o: {} }; }), want]),
      ...[[30, -0.01, { looks: /^sepetin limit emirleri son 30 gecede 0\.30 \$ kaybettirdi/ }], [30, 0.01, null], [29, -0.01, null]].map(([n, x, want]) => [`${n} gece ${x}`, st(s => { const t = s.lastTick; s.basket.hist = [...Array.from({ length: 5 }, (_, i) => [t - (40 - i) * DAY, 0, 1, 1, 0, 0, 0]), ...Array.from({ length: n + 1 }, (_, i) => [t - (n + 1 - i) * DAY, 0, 1, 1, 0, 0, 0, ...(i === 9 ? [] : [x, 3, 1, 0])])]; }), want]),
      ...[[4, null], [5, { notes: /yarısından çoğu okunamadı/ }]].map(([n, want]) => [`${n} emir okunamadı`, st(s => { s.basket.hist.at(-1).splice(7, 9, 0.02, 3, 1, n); }), want]),
      ['eski kayıp sayılmaz', st(s => { s.basket.net -= 100; const t = s.lastTick; s.basket.hist = [[t - 70 * DAY, 0], [t - 60 * DAY, -99], [t - 50 * DAY, -100], [t - DAY, -100]]; }), null],
    ]);
  },
  'ana bot: laboratuvar': () => each([FULL], [
    ['defter eksik', st(s => { s.lab.books = s.lab.books.filter(b => b.id !== 'dc60' && b.id !== 'w20'); }), /eksik defter: w20, dc60|eksik defter: dc60, w20/], ['adım atlandı', st(s => { s.lab.lastStep -= 1; }), /laboratuvar son kontrolde çalışmadı/],
    ['6 pozisyon', st(s => { const b = s.lab.books.find(x => x.id === 'ctrl'); b.open = Array(6).fill({}); }), /laboratuvar ctrl: .*6 açık/], ['w20 14 pozisyon', st(s => { s.lab.books.find(x => x.id === 'w20').open = Array(14).fill({}); }), null],
    ['sermaye yok', st(s => { s.lab.books.find(x => x.id === 'x2').equity = null; }), /laboratuvar x2: sermaye null/],
  ]),
  'ana bot: kayıtlar ve eğri': () => {
    const onDay = (day, n, m = 5) => st((s, d) => { d.now = Date.UTC(2026, 10, 1) + (day - 1) * DAY; s.writes.n = n; const t = d.now - (15 - m) * MIN; for (const k of ['lastTick', 'persistedAt']) s[k] = t; s.audit.t = s.lab.lastStep = t; s.basket.day = Math.floor(t / DAY) * DAY - DAY; for (const p of [...s.positions, ...s.closed]) { p.lastCheck = t; p.openedAt = t - HOUR; } s.pauseUntil = s.soft < 1 ? t + 1 : t; s.curve = [[t - DAY, s.equity], [t, s.equity]]; });
    each([FULL], [
    ['1.701 kayıt', st(s => { s.writes.n = 1701; }), /bu ay 1701 kalıcı kayıt/], ['sayaç yok', st(s => { delete s.writes; }), /bu ay undefined/], ['bu gidişle 1.900', onDay(16, 950), { notes: /ay sonunda 1900/ }], ['bu gidişle 1.700', onDay(16, 850), null], ['ayın başında', onDay(3.5, 200), null], ['kontrol mumdan 9 dakika sonra', onDay(16, 850, 9), { notes: /mum kapanışından 9 dakika sonra/ }], ['8 dakika sonra', onDay(16, 850, 8), null],
    ['81 dakikadır kalıcı kayıt yok', st((s, d) => { s.persistedAt = d.now - 81 * MIN; }), /kalıcı kayıt 81 dakikadır/], ['80 dakika', st((s, d) => { s.persistedAt = d.now - 80 * MIN; }), null],
    ['yedekten', st(s => { s.io = { cache: 50, backup: 1 }; }), /1 kez yedekten/], ['ortak bellek boş', st(s => { s.io = { cache: 13, blob: 7 }; }), { notes: /7\/20/ }], ['yeni başladı', st(s => { s.io = { cache: 12, blob: 7 }; }), null], ['ortak bellek iyi', st(s => { s.io = { cache: 14, blob: 6 }; }), null], ['etiketsiz', st(s => { s.noTag = true; }), { notes: /etiketsiz/ }],
    ...[[2.25, { notes: /ayda 2\.3 işlemci saati/ }], [2.15, null], [2.95, { notes: /ayda 3\.0 işlemci saati|ayda 2\.9 işlemci saati/ }], [3.05, /ayda 3\.\d işlemci saati/]].map(([h, want]) => [`işlemci ${h} saat`, st(s => { s.use = { m: '2026-11', n: 200, cpu: 200 * h * 3600 / (96 * 30) }; }), want]), ['işlemci: daha 7 kontrol', st(s => { s.use = { m: '2026-11', n: 7, cpu: 100 }; }), null],
    ['eğri sırasız', st(s => { const c = s.curve; [c[2], c[3]] = [c[3], c[2]]; }), /noktaları sırasız/], ['eğri eski', st(s => { s.curve.at(-1)[0] = s.lastTick - 21 * MIN; s.curve = s.curve.filter((x, i, l) => x[0] <= l.at(-1)[0]); }), /eğrisi son kontrolü göstermiyor/], ['eğri 20 dakika önce', st(s => { s.curve.at(-1)[0] = s.lastTick - 20 * MIN; s.curve = s.curve.filter((x, i, l) => x[0] <= l.at(-1)[0]); }), null],
    ]);
  },
  'karar isteyen eşikler': () => {
    const lab = (id, o) => st(s => { Object.assign(s.lab.books.find(b => b.id === id), o); });
    each([FULL], [
      ['dc60 30', lab('dc60', { trades: 30 }), { looks: /laboratuvar dc60: 30 işlem/ }], ['dc60 29', lab('dc60', { trades: 29 }), null], ['kararı verilmiş defterler', st(s => { s.stats.trades = 500; for (const b of s.lab.books) if (b.id !== 'dc60') b.trades = 300; }), null],
      ['lev, kararı verildi', lab('lev', { maxDD: 45 }), null], ['lev30 50', lab('lev30', { maxDD: 50 }), null], ['lev30 50,1', lab('lev30', { maxDD: 50.1 }), { looks: /lev30: .*20x/ }],
      ['iki gündür işlem yok', st(s => { for (const p of [...s.positions, ...s.closed]) p.openedAt = Math.min(p.openedAt, s.lastTick - 48 * HOUR); }), { notes: /48 saattir yeni/ }], ['47 saattir işlem yok', st(s => { for (const p of [...s.positions, ...s.closed]) p.openedAt = Math.min(p.openedAt, s.lastTick - 47 * HOUR); }), null],
    ]);
    const looks = t => examine([], {}, t).looks; assert.deepEqual(looks(Date.UTC(2027, 0, 21, 11)), []); assert.match(looks(Date.UTC(2027, 0, 21, 12))[0], /TCMB/); assert.equal(looks(Date.UTC(2027, 1, 19, 23)).length, 1); assert.match(looks(Date.UTC(2027, 1, 20))[1], /ilk 55 günü/); assert.equal(looks(Date.UTC(2027, 5, 1)).length, 3);
  },
  'iki kayıt arasında hiçbir şey kaybolmaz': () => {
    const t = (name, f, want) => [name, (a, b) => f(b.data, a.data, b, a), want], both = (s, a) => s.closed.find(c => a.closed.some(x => x.id === c.id)) || s.closed.find(c => a.positions.some(x => x.id === c.id));
    each([FULL, LAST], [
      t('hesap yeniden başladı', s => { s.createdAt += 1; }, /hesap baştan başlamış/), t('kapanan işlem kayboldu', (s, a) => { const c = both(s, a); s.closed = s.closed.filter(x => x !== c); }, /kayboldu|işlem sayacı|bakiyede işlemi/),
      t('girişi değişti', (s, a) => { both(s, a).entry *= 1.001; }, /girişi değişti/), t('yönü değişti', (s, a) => { both(s, a).dir = 'LONG'; }, /girişi değişti/),
      t('bakiye 0,026 fazla', s => { s.balance += 0.026; s.equity += 0.026; }, /bakiyede işlemi olmayan 0.03 \$/), t('bakiye 0,01 fazla', s => { s.balance += 0.01; s.equity += 0.01; }, null), t('sepetin sonucu bakiyeye işlenmedi', s => { s.basket.net += 1; }, /bakiyede işlemi olmayan −1.00 \$/),
      t('sayaç', s => { s.stats.trades += 1; }, /işlem sayacı \d+ arttı/),
    ]);
    const near = structuredClone([FULL, LAST]); near[1].data.ticks = near[0].data.ticks + Math.round((near[1].data.lastTick - near[0].data.lastTick) / (15 * MIN)) - 2; assert.deepEqual(examine(near, {}, 0).bad, []); near[1].data.ticks -= 1; assert.match(examine(near, {}, 0).bad.join(), /^3 kontrol eksik/);
    assert.equal(examine([LAST, FULL], {}, 0).newest.data.lastTick, LAST.data.lastTick, 'en yeni kayıt sıraya bakmadan bulunur');
    // the list keeps the last 50 trades: what was pushed out has not vanished, what is missing in the middle has
    const [a] = structuredClone([LAST]), T = a.data.lastTick, row = i => ({ ...LAST.data.closed[0], id: 'k' + i, coin: 'k' + i, pnl: 1, realized: 1, openedAt: T - (100 - i) * HOUR, closedAt: T - (90 - i) * HOUR });
    a.data.closed = Array.from({ length: 50 }, (_, i) => row(49 - i)); a.data.positions = []; const b = structuredClone(a); b.data.closed = [row(52), row(51), row(50), ...b.data.closed.slice(0, 47)]; b.data.stats.trades += 3; b.data.balance += 3; b.data.lastTick += 45 * MIN; b.data.ticks += 3; b.now += 45 * MIN;
    const only = f => { const x = structuredClone([a, b]); f(x[1].data, x[0].data); return examine(x, {}, 0).bad.filter(m => / → /.test(m)); };
    assert.deepEqual(only(() => {}), []); assert.match(only(s => { s.closed.splice(20, 1, row(53)); s.stats.trades++; s.balance++; }).join(), /^k\d+ kayboldu/); assert.match(only(s => { s.closed[10].pnl = 2; s.closed[10].realized = 1; }).join(), /^kapanmış k\d+ değişti: 1.00 \$ → 2.00 \$/);
    assert.match(only((s, o) => { o.positions = [{ ...row(99), closedAt: undefined, realized: 0 }]; }).join(), /^k99 kayboldu/);
    assert.match(only(s => { s.closed = s.closed.slice(0, 49); }).join(), /^k\d+ kayboldu/, 'liste 50 değilken hiçbir işlem eksik olamaz');
    // two trades of one check stand in the order they were written, not of their minutes (RAVE 20:33 behind ZRO 20:29, 31 Dec 2026): what counts is the place in the list
    assert.deepEqual(only((s, o) => { o.closed[47].closedAt = o.closed[46].closedAt + 4 * MIN; }), []); assert.match(only(s => { s.closed[49] = row(2); }).join(), /^k3 kayboldu[^,]*$/, 'yeri dolmayan işlem eksik olamaz');
    assert.match(only((s, o) => { o.closed[46].closedAt = o.closed[49].closedAt - 10 * HOUR; s.closed[49] = row(2); }).join(), /^k3 kayboldu[^,]*$/, 'en eski dakikalı işlem de yerinde durmalı');
    // more trades in between than the list can hold: said, not guessed
    const many = (k, held) => { const x = structuredClone([a, b]), l = x[1].data; if (held) x[0].data.positions = [{ ...row(99), closedAt: undefined, realized: 0 }]; l.closed = Array.from({ length: 50 }, (_, i) => row(50 + k - 1 - i)); l.stats.trades = x[0].data.stats.trades + k; l.balance = x[0].data.balance + k; const r = examine(x, {}, 0); return [r.bad.filter(m => / → /.test(m)), r.notes.filter(m => /yetmiyor/.test(m)).length]; };
    assert.deepEqual(many(49), [[], 0]); assert.deepEqual(many(50), [[], 1]); assert.deepEqual(many(60), [[], 1]); assert.match(many(49, true)[0].join(), /^k99 kayboldu/); assert.deepEqual(many(50, true)[0], []);
  },
  'borsa paneli': () => {
    const due = (...a) => new Date(dueStocks(Date.UTC(...a))).toISOString().slice(5, 16);
    assert.equal(due(2026, 11, 24, 14, 0), '12-24T13:40'); assert.equal(due(2026, 11, 24, 13, 40), '12-24T13:40'); assert.equal(due(2026, 11, 24, 13, 39), '12-24T11:40'); assert.equal(due(2026, 11, 24, 7, 39), '12-23T21:40'); assert.equal(due(2026, 11, 26, 12), '12-25T21:40'); assert.equal(due(2026, 11, 28, 7), '12-25T21:40'); assert.equal(due(2026, 11, 28, 23), '12-28T21:40');
    const m = f => d => { const x = d.data.markets.bist; f(x, d.data); }, T = STOCKS.data.markets.bist.lastRun, less = STOCKS.data.markets.bist.positions.length - 1;      // the sample may already have an empty place
    each([STOCKS], [
      ['kontrol kaçtı', m(x => { x.lastRun -= 5 * DAY; x.audit.t = x.lastRun; }), /borsa BIST: .* kontrolü yapılmadı/], ['hata', m(x => { x.lastError = 'Yahoo'; }), /BIST: son kontrolde hata: Yahoo/], ['denetlemedi', m(x => { x.audit.t--; }), /BIST: son kontrolde kendini/], ['denetim sorun buldu', m(x => { x.audit.now = ['abc']; }), /BIST: kendi denetimi: abc/],
      ['sermaye', m(x => { x.equity += 0.026; }), /BIST: sermaye/], ['nakit −0,02', m(x => { x.equity -= x.cash + 0.02; x.cash = -0.02; }), /BIST: nakit/], ['nakit −0,008 (yuvarlama)', m(x => { x.equity -= x.cash + 0.008; x.cash = -0.008; }), null], ['nakit eksi', m(x => { x.equity -= x.cash + 5; x.cash = -5; }), /BIST: nakit -5/], ['9 hisse', m(x => { while (x.positions.length < 9) x.positions.push({ b: 'X' + x.positions.length, qty: 0, mark: 1, t: T, seen: T }); }), /BIST: 9 hisse/], ['bir hisse eksik', m(x => { x.equity -= x.positions[less].qty * x.positions[less].mark; x.positions.length = less; }), { notes: new RegExp(`BIST: ${less}/8 hisse`) }],
      ['seçim gecikti', m((x, d) => { x.nextRebal = d.serverTime - 5 * DAY; }), /BIST: hisse seçimi/], ['fiyat gelmiyor', m((x, d) => { x.positions[0].seen = d.serverTime - 6 * DAY; }), /BIST: \S+ fiyatı .* gelmiyor/], ['veri hataları', m(x => { x.errors = ['a', 'b', 'c', 'd', 'e']; }), { notes: /BIST: veri hataları: a · b · c ve 2 tane daha/ }], ['üç veri hatası', m(x => { x.errors = ['a', 'b', 'c']; }), { notes: /BIST: veri hataları: a · b · c$/ }], ['pazar yok', d => { delete d.data.markets.us; }, /borsa us: kayıt yok/],
    ]);
  },
  'opsiyon defterleri': () => each([OPT], [
    ['65 dakika', d => { d.data.data.audit.t = d.data.data.lastRun = d.now - 65 * MIN; }, null], ['66 dakika', d => { d.data.data.lastRun = d.now - 66 * MIN; }, /66 dakikadır bakılmadı/], ['denetim eski', d => { d.data.data.audit.t = d.now - 66 * MIN; }, /kendini denetlemedi/], ['denetim yok', d => { d.data.data.audit = null; }, /kendini denetlemedi/], ['denetim sorun buldu', d => { d.data.data.audit.now = ['ic15: abc']; }, /opsiyon denetimi: ic15: abc/],
    ['defter eksik', d => { d.data.data.books.pop(); }, /2 opsiyon defteri/], ['sermaye', d => { d.data.data.books[0].eqLive = null; }, /opsiyon ic15: sermaye/], ['yon 30 işlem', d => { d.data.data.books[2].trades = 30; }, { looks: /opsiyon yon: 30 işlem/ }], ['yon 29 işlem', d => { d.data.data.books[2].trades = 29; }, null], ['ic25 300 işlem (kararı geçmiş veride verildi, 92)', d => { d.data.data.books[1].trades = 300; }, null], ['veri hatası', d => { d.data.data.errors = { BTC: 'HTTP 500' }; }, { notes: /opsiyon verisi BTC: HTTP 500/ }],
  ]),
  'pump botu': () => {
    if (!Object.keys(PUMPS).length) return 'python3 yok';
    assert.deepEqual([py('MAX_HOLD_S'), py('HARD_SL'), py('KEEP_CLOSED'), py('PUMP_FEE'), py('MAX_OPEN')], [2700, -0.18, 100, 0.0125, 3]); assert.throws(() => py('YOK'), /config.py: YOK/);
    // untouched records raise nothing; a first look without prices is no record
    let fine = 0; for (const [name, d] of Object.entries(PUMPS)) { const r = examine([d], {}, 0); if (!d.data.view.stats) { assert.deepEqual(r.bad, ['pump botu: kayıt yok (SOL fiyatı alınamadı)'], name); continue; } assert.deepEqual([r.bad, r.notes, r.looks], [[], [], []], name); assert.ok(r.n >= 12); fine++; } assert.ok(fine >= 9, 'örnek sayısı ' + fine);
    const say = JSON.stringify({ ...PUMPS.ilk.data, seen: 1 }), o = open('p', say); assert.deepEqual([o.kind, o.now], ['pump', PUMPS.ilk.now]); assert.equal(open('p', JSON.stringify({ now: 5, t: null, view: null, st: null, page: { n: 0 } })).kind, 'pump');
    const S = f => d => f(d.data.st, d.data, d), P = f => d => f(d.data.st.positions[0], d.data), sec = PUMPS.ilk.now / 1000, one = PUMPS.ilk, many = PUMPS['iyi gunler'], few = PUMPS.zararlar; assert.ok(one.data.st.positions.length === 1 && many.data.st.closed.length === 100 && few.data.st.closed.length === 7);
    each([one], [
      ['40 dakika', d => { d.data.view.t = sec - 40 * 60; d.data.st.positions[0].opened = d.data.view.t; }, null], ['41 dakika', d => { d.data.view.t = sec - 41 * 60; d.data.st.positions[0].opened = d.data.view.t; }, /^pump botu: 41 dakikadır tam bakış yok \(nedeni yazılmamış\)$/], ['nedeni belli', d => { d.data.view.t = sec - 41 * 60; d.data.st.positions[0].opened = d.data.view.t; d.data.view.errors = ['SOL fiyatı alınamadı']; }, /tam bakış yok \(SOL fiyatı alınamadı\)$/],
      ['kayıt yok', d => { d.data.st = null; }, /pump botu: kayıt yok/], ['bir bakış yapılamadı', d => { d.data.fail = { n: 2, t: 1, why: 'HTTP 502' }; }, { notes: /^pump botu: son bakış yapılamadı \(HTTP 502\)$/ }], ['üç bakış', d => { d.data.fail = { n: 3, t: 1, why: 'HTTP 502' }; }, /^pump botu: son 3 bakış yapılamadı \(HTTP 502\)$/], ['kod hatası', d => { d.data.view.broke = 'KeyError: x'; }, /değerlendirilemedi: KeyError: x$/],
      ['nakit 0,02 fazla', S(s => { s.cash += 0.02; }), /hesap .* yazıyor|ilk günden beri|işlemi olmayan/], ['nakit 0,005 fazla', S(s => { s.cash += 0.005; }), null], ['sayaçta kâr', S(s => { s.tot.pnl += 0.02; }), /işlemi olmayan −0.02 \$|listede 0 kapanan/], ['toplam', S((s, d) => { d.view.stats.total += 0.02; }), /^pump botu: ilk günden beri/], ['hesap', S((s, d) => { d.view.stats.equity += 0.02; }), /^pump botu: hesap/],
      ['yarısının parası iki kez', P(p => { p.got += 0.02; }), /^pump botu: işlemi olmayan −0.02 \$$/],
      ['4 pozisyon', S((s, d) => { while (s.positions.length < 4) s.positions.push({ ...s.positions[0], id: 90 + s.positions.length, mint: 'M' + s.positions.length, cost: 1e-9, got: 0, tokens: 1e-12 }); }), /^pump botu: 4 açık pozisyon \(sınır 3\)$/], ['aynı coin', S(s => { s.positions.push({ ...s.positions[0], id: 91, cost: 1e-9, got: 0, tokens: 1e-12 }); }), /aynı coinde iki pozisyon/],
      ['45 dakika açık', P((p, d) => { p.opened = d.view.t - 2700; }), null], ['46 dakika açık', P((p, d) => { p.opened = d.view.t - 2760; }), /GOOD.*: 46 dakikadır açık$/], ['dakikaları bekliyor', P((p, d) => { p.opened = d.view.t - 2760; p.wait = { t: sec - 60 * 60, n: 3 }; }), null], ['bir saatten uzun bekliyor', P(p => { p.wait = { t: sec - 61 * 60, n: 5 }; }), /dakikalık fiyatları 61 dakikadır bekliyor$/],
      ['fiyatı yok', P((p, d) => { p.opened = d.view.t - 5400; p.blind = { t: sec - 90 * 60, n: 2 }; }), null], ['fiyatı 91 dakikadır yok', P(p => { p.blind = { t: sec - 91 * 60, n: 9 }; }), /fiyatı 91 dakikadır bilinmiyor/],
      ...[[0.819, /fiyatı stopun altında/], [0.821, null]].map(([x, want]) => ['fiyat girişin ' + x + ' katı', P((p, d) => { const was = p.tokens * p.last_px * 0.9875; p.last_px = p.entry * x; const v = p.tokens * p.last_px * 0.9875 - was; d.view.stats.equity += v; d.view.stats.total += v; }), want]),
      ['eğri', S(s => { s.curve = [[2, 0], [1, 0]]; }), /eğrinin noktaları sırasız/], ['200 kayıt', d => { d.data.writes.n = 200; }, null], ['201 kayıt', d => { d.data.writes.n = 201; }, /bu ay 201 kalıcı kayıt/], ['sayaç yok', d => { d.data.writes = null; }, /bu ay undefined kalıcı kayıt/], ['kalıcı kayıt 9 saatlik', d => { d.data.persistedAt = d.now - 9 * HOUR; }, null], ['kalıcı kayıt 10 saatlik', d => { d.data.persistedAt = d.now - 10 * HOUR; }, /kalıcı kayıt 10 saattir/],
      ['sayfanın payı %80', d => { d.data.page.n = 9600; }, null], ['sayfanın payı bitiyor', d => { d.data.page.n = 9601; }, { notes: /12000 bakışın 9601 tanesini/ }],
    ]);
    each([few], [['listede eksik', S(s => { s.closed.pop(); }), /listede 6 kapanan işlem .*, sayaçta 7/], ['listedeki kâr başka', S(s => { s.closed[3].pnl += 0.02; }), /listede 7 kapanan işlem/], ['sayaç bir fazla', S(s => { s.tot.n++; }), /listede 7 kapanan işlem .*, sayaçta 8/]]);
    each([many], [['dolu listenin sayacı küçük', S(s => { s.tot.n = 99; s.tot.g = {}; }), /listede 100 kapanan işlem .*, sayaçta 99/]]);
    // the watch book
    const W = f => d => f(d.data.view.watch, d.data.st, d.data), part = w => w.rows.find(r => r[0] === 'sayıları bota uyan'), first = w => w.rows[0], with_ = structuredClone(many); with_.data.st.obs = { t: 1, open: Array.from({ length: many.data.view.watch.open }, () => [many.data.view.t - 95 * 60, 'mint', ...Array(22).fill(null)]), done: Array.from({ length: 120 }, () => [1, 'mint', ...Array(25).fill(null)]), n: many.data.view.watch.n, sum: {}, w: 24 }; assert.ok(many.data.view.watch.n > 200 && many.data.view.watch.open > 1 && many.data.view.scout.passed > 0);
    each([many], [
      ['defter yok', d => { delete d.data.view.watch; }, /^pump botu: gözlem defteri yazılamadı \(yok\)$/], ['defterde hata', d => { d.data.view.watch = { error: 'KeyError: x' }; }, /^pump botu: gözlem defteri yazılamadı \(KeyError: x\)$/],
      ['65 dakikadır yazılmadı', d => { d.data.view.watch.t = d.now / 1000 - 65 * 60; }, null], ['66 dakikadır yazılmadı', d => { d.data.view.watch.t = d.now / 1000 - 66 * 60; }, /^pump botu: gözlem defterine 66 dakikadır coin yazılmadı$/], ['yazılacak coin yok', d => { d.data.view.watch.t = d.now / 1000 - 66 * 60; d.data.view.scout.passed = 0; }, null], ['alım kapalı', d => { d.data.view.watch.t = d.now / 1000 - 66 * 60; d.data.view.scout = {}; }, null],
      ['hiç yazılmadı', d => { d.data.view.watch.t = null; }, /gözlem defterine \d+ dakikadır coin yazılmadı$/],
      ['150 coin', W(w => { w.open = 150; }), null], ['151 coin', W(w => { w.open = 151; }), /^pump botu: gözlem defteri: 151 coin izleniyor/], ['tablo yok', W(w => { w.rows = []; }), /^pump botu: gözlem defteri: \d+ coin izleniyor, \d+ coin bitti$/],
      ...[[200, null], [201, /olamayacak bir sayı$/]].map(([k, want]) => [`bütün coinler 200, grup ${k}`, W(w => { for (const r of w.rows) r[1][0] = Math.min(r[1][0], 200); part(w)[1][0] = k; }), want]), ['bütün, bitenlerden çok', W(w => { first(w)[1][0] = w.n + 1; }), /olamayacak bir sayı$/], ['ortalama 5\'ten büyük', W(w => { part(w)[2][1] = 5.01; }), /olamayacak bir sayı$/], ['ortalama 5', W(w => { part(w)[2][1] = 5; }), null], ['ortalama eksi', W(w => { part(w)[2][1] = -0.01; }), /olamayacak bir sayı$/], ['ortalama yok', W(w => { part(w)[2][1] = null; }), /olamayacak bir sayı$/], ['yüzde yok', W(w => { part(w)[2][2] = null; }), /olamayacak bir sayı$/], ['yüzde 101', W(w => { part(w)[3][2] = 101; }), /olamayacak bir sayı$/], ['sütun eksik', W(w => { part(w).pop(); }), /olamayacak bir sayı$/],
      ['boş grup', W(w => { part(w)[3] = [0, null, null]; }), null], ['boş grupta sayı', W(w => { part(w)[3] = [0, 1, 0]; }), /olamayacak bir sayı$/],
      ['son fiyatların yarısı okunamıyor', W(w => { w.n += w.n % 2; for (const r of w.rows) r[3][0] = Math.min(r[3][0], w.n / 2); }), null], ['yarıdan azı okunuyor', W(w => { w.n += w.n % 2; for (const r of w.rows) r[3][0] = Math.min(r[3][0], w.n / 2 - 1); }), /biten \d+ coinin yalnız \d+ tanesinin son fiyatı okunabildi$/],
    ]);
    each([with_], [['satırlar', () => {}, null], ['96 dakikadır izlenen', S(s => { s.obs.open[1][0] -= 60; }), /^pump botu: gözlem defteri: 1 coin bir buçuk saattir izleniyor$/], ['satır eksik', S(s => { s.obs.open.pop(); }), /satırları tabloyla aynı değil$/], ['biten satır eksik', S(s => { s.obs.done.pop(); }), /satırları tabloyla aynı değil$/], ['sayaç başka', S(s => { s.obs.n++; }), /satırları tabloyla aynı değil$/],
      ...[['açık satır kısa', s => s.obs.open[0].pop(), 1], ['açık satırda iki fiyat', s => s.obs.open[1].push(1, null), 0], ['açık satırda üç fiyat', s => s.obs.open[1].push(1, 1, 1), 1], ['biten satır kısa', s => s.obs.done[5].pop(), 1], ['biten satır uzun', s => s.obs.done[5].push(1), 1],
        ['sütun sayısını söylemeyen eski defter', s => { delete s.obs.w; for (const r of [...s.obs.open, ...s.obs.done]) r.splice(21, 3); }, 0], ['söylemiyor ama satırlar yeni', s => { delete s.obs.w; }, 1], ['satırlar eski, sayı yeni', s => { for (const r of s.obs.done) r.splice(21, 3); }, 1]]
        .map(([name, f, bad]) => [name, S(f), bad ? /^pump botu: gözlem defterinde sütunu eksik ya da fazla satır$/ : null])]);
    each([PUMPS['az coin']], [['99 coin, hiç son fiyat yok', W(w => { w.n = 99; for (const r of w.rows) r[3] = [0, null, null]; }), null], ['100 coin, hiç son fiyat yok', W(w => { w.n = 100; for (const r of w.rows) r[3] = [0, null, null]; }), /biten 100 coinin yalnız 0 tanesinin/]]);
    // what a trade cost, next to the coin's page at the same look
    let met = 0; for (const [name, d] of Object.entries(WHOLE)) if (d.data.view.stats) { assert.deepEqual(examine([d], {}, 0).bad, [], name); met += [...d.data.st.positions, ...d.data.st.closed].filter(x => [...d.data.st.obs.open, ...d.data.st.obs.done].some(r => r[0] === Math.round(x.opened) && r[1] === x.mint)).length; } assert.ok(met > 30, 'defterde satırı olan işlem: ' + met);
    const cost = k => (p, r) => { p.mcap = r[2] * 1e9 * k; }, open1 = f => d => f(d.data.st.positions[0], d.data.st.obs.open.find(r => r[1] === 'c1')), shut = f => d => f(d.data.st.closed[0], d.data.st.obs.done.find(r => r[1] === 'c1')), dear = /^pump botu: C1: alış \d+\.\d\d \$ piyasa değerinden yazıldı, coinin sayfası o anda 13000\.00 \$ diyordu$/;
    for (const [doc, at] of [[WHOLE.sayfadan, open1], [WHOLE['az coin'], shut]]) each([doc], [
      ['üçte bir fiyat', at(cost(0.31)), dear], ['0,79 katı', at(cost(0.79)), dear], ['0,80 katı', at(cost(0.8)), null], ['1,255 katı', at(cost(1.255)), null], ['1,265 katı', at(cost(1.265)), dear], ['fiyatı bilinmiyor', at(p => { p.mcap = null; }), /^pump botu: C1: alış/],
      ['saniyenin kesri önde', at((p, r) => { cost(0.31)(p, r); p.opened -= 0.4; }), dear], ['saniyenin kesri arkada', at((p, r) => { cost(0.31)(p, r); p.opened += 0.4; }), dear],
      ['başka bir bakışta', at((p, r) => { cost(0.31)(p, r); r[0]--; }), null], ['adresin ilk sekiz harfi', at((p, r) => { cost(0.31)(p, r); p.mint = 'ABCDEFGHJKLM'; r[1] = 'ABCDEFGH'; }), dear], ['başka bir coin', at((p, r) => { cost(0.31)(p, r); p.mint = 'ABCDEFGHJKLM'; r[1] = 'ABCDEFGX'; }), null],
    ]);
    // two records of the same bot
    const later = (f, base = few, mins = 60) => { const x = structuredClone(base), y = structuredClone(base); y.now += mins * MIN; y.data.now = y.now; y.data.t += mins * MIN; y.data.view.t += mins * 60; y.data.persistedAt += mins * MIN; y.data.st.ticks += Math.round(mins / 15); f(y.data.st, x.data.st, y.data); return examine([y, x], {}, 0).bad; };
    assert.deepEqual(later((s, was, d) => { d.view.watch.n = many.data.view.watch.n; }, many), []); assert.match(later((s, was, d) => { const w = d.view.watch; w.n--; for (const r of w.rows) for (const c of r.slice(1)) c[0] = Math.min(c[0], w.n); }, many).join('|'), /^pump botu: gözlem defterinin sayacı geriye gitmiş: \d+ → \d+ \([^|]*$/);
    assert.deepEqual(later(() => {}), []); assert.deepEqual(later(s => { s.ticks -= 2; }), []); assert.match(later(s => { s.ticks -= 3; }).join('|'), /^pump botu: 3 bakış eksik \(\d\d-\d\d .* → .*\)$/); assert.deepEqual(later(s => { s.ticks -= 6; }, few, 600), [], '40 bakışın 6 tanesi'); assert.match(later(s => { s.ticks -= 7; }, few, 600).join(), /7 bakış eksik/);
    assert.match(later(s => { s.started += 1; }).join('|'), /^pump botu: kayıt baştan başlamış \([^|]*$/); assert.match(later(s => { s.ticks -= 5; }).join('|'), /^pump botu: kayıt geriye gitmiş \([^|]*$/);
    assert.match(later(s => { s.closed[2] = { ...s.closed[2], id: 99 }; }).join('|'), /^pump botu: G<4> kayboldu \([^|]*$/); assert.match(later(s => { const c = s.closed[2]; s.closed[2] = { ...c, opened: c.opened - 60 }; }).join('|'), /^pump botu: G<4> değişti \([^|]*$/); assert.match(later((s, was) => { was.closed[0].pnl -= 0.001; }).join('|'), /^pump botu: G<6> değişti \([^|]*$/);
    assert.deepEqual(later(() => {}, one, 30), [], 'açık pozisyon hâlâ açık'); assert.match(later(s => { s.positions = []; }, one, 30).join('|'), /pump botu: GOOD kayboldu \([^|]*$/);
    // a trade taken out of the record on purpose (pipeline._undo) has not vanished: once, and only that one
    const out = (say = true) => (s, was, d) => { const [x] = s.closed.splice(2, 1); s.tot.n--; s.tot.pnl -= x.pnl; s.cash -= x.pnl; d.view.stats.equity -= x.pnl; d.view.stats.total -= x.pnl; if (say) s.undone = [{ id: x.id, symbol: x.symbol, pnl: x.pnl }]; return x; };
    assert.deepEqual(later(out()), []); assert.match(later(out(false)).join('|'), /^pump botu: kayıt geriye gitmiş \([^|]*$/); assert.match(later((s, was, d) => { out()(s, was, d); was.undone = s.undone; }).join('|'), /^pump botu: kayıt geriye gitmiş \([^|]*$/);
    assert.match(later((s, was, d) => { out()(s, was, d); s.closed.splice(3, 1, { ...s.closed[3], id: 99 }); }).join('|'), /^pump botu: G<2> kayboldu \([^|]*$/); assert.match(later(s => { s.undone = [{ id: s.closed[2].id }]; }).join('|'), /^pump botu: G<4> değişti \([^|]*$/);
    // a full list pushes the oldest out: they have not vanished
    const add = k => (s, was) => { const rows = Array.from({ length: k }, (_, i) => ({ ...s.closed[0], id: 5000 + i, pnl: 0 })); s.closed = [...rows, ...s.closed].slice(0, 100); s.tot.n += k; };
    assert.deepEqual(later(add(5), many), []); assert.deepEqual(later(add(150), many), []); assert.match(later((s, was) => { add(5)(s, was); s.closed.splice(50, 1); s.closed.push({ ...s.closed[0], id: 7000, pnl: 0 }); }, many).join('|'), /^pump botu: \S+ kayboldu \([^|]*$/);
    assert.deepEqual(later(s => { s.closed.unshift({ ...s.closed[0], id: 0, pnl: 0 }); s.tot.n++; }), [], 'yeni kapanan işlem');
  },
  'sayfalar ve cevaplar': () => {
    const lab = readFileSync(join(ROOT, 'public/lab.html'), 'utf8'), wrap = (text, o = {}) => JSON.stringify({ success: true, status: 200, text, headers: { date: 'Thu, 24 Dec 2026 14:42:01 GMT', ...o.headers }, ...o.top }), head = { headers: { 'content-disposition': 'inline; filename="lab.html"' } };
    const page = open('x', wrap(lab, head)); assert.deepEqual([page.kind, page.name, page.now], ['page', 'lab.html', Date.UTC(2026, 11, 24, 14, 42, 1)]); assert.deepEqual(examine([page], {}, 0).bad, []); assert.match(examine([open('x', wrap(lab.replace('SANAL', 'sanal'), head))], {}, 0).bad.join(), /canlı sayfa lab.html repodakinden farklı/);
    assert.equal(open('x', readFileSync(join(ROOT, 'public/index.html'), 'utf8')).name, 'index.html'); const tag = createHash('md5').update(lab).digest('hex'); assert.deepEqual(examine([], { 'lab.html': `W/"${tag}"` }, 0).bad, []); assert.match(examine([], { 'lab.html': tag.replace(/^./, 'x') }, 0).bad.join(), /lab.html .*etag/);
    const state = open('s', 'Sonuç:\n' + wrap(JSON.stringify({ ...FULL.data, serverTime: 5 }), { headers: { 'x-kayit': 'iad1 cache' } })); assert.deepEqual([state.kind, state.now, state.src], ['state', 5, 'iad1 cache']); assert.equal(open('s', JSON.stringify(STOCKS.data)).kind, 'stocks'); assert.equal(open('s', JSON.stringify({ t: 'defter', at: 7, data: {} })).now, 7);
    for (const [text, re] of [[wrap('{}', { top: { status: 500 } }), /HTTP 500/], [wrap('{"error":"depo"}'), /depo/]]) assert.match(examine([open('cevap', text)], {}, 0).bad.join(), re); assert.throws(() => open('garip', '{"a":1}'), /anlaşılmadı/);
  },
};

const only = process.argv[2] || ''; let bad = 0, n = 0;
for (const [name, f] of Object.entries(cases)) {
  if (!name.includes(only)) continue; n++;
  try { f(); if (process.env.V) console.log(`  tamam  ${name}`); } catch (e) { bad++; console.log(`  HATA   ${name}: ${String(e.message).replace(/\s+/g, ' ').slice(0, 500)}`); }
}
console.log(`saglik: ${n} durum, ${bad} hata`); process.exit(bad ? 1 : 0);
