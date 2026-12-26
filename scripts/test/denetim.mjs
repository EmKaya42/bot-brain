// Does the bot's self-check (lib/denetim.js) find what it is there for? Runs the engine on the made-up exchange until it holds trades and a basket,
// then breaks the books of a real check in many ways, one at a time: each of them must be reported, and the untouched books must not.
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { clock, fakeTime, Market, MIN, HOUR } from './piyasa.mjs';
import { okunus } from './okunus.mjs';

const FILE = join(process.env.TMPDIR || '/tmp', `botbrain-denetim-${process.pid}.json`), T0 = Date.UTC(2026, 10, 18, 0, 7);
Object.assign(process.env, { LOCAL_STORE: '1', LOCAL_STORE_FILE: FILE });
const M = new Market({ t0: T0, coins: 30, days: 2, seed: 4 }); fakeTime(T0); globalThis.fetch = M.fetch; console.error = () => {};
const lib = resolve(process.env.LIB || join(import.meta.dirname, '../../lib')), part = f => import(pathToFileURL(join(lib, f)).href);
const { runTick } = await part('engine.js'), { auditMain, auditOpt, auditMarket, keepAudit, noteFlow } = await part('denetim.js'), { OPT } = await part('optbook.js'), { CONFIG: C } = await part('config.js');
// two neighbouring checks: one in which a trade closes while others stay open, and the one in which the basket is set
let a = null, close = null, set = null;
for (let i = 0; i < 180 && !(close && set); i++) {
  clock.now = Math.max(clock.now + 1000, T0 + i * 15 * MIN); const b = await runTick({ source: 'test' });
  if (a && b.closed.length > a.closed.length && b.positions.length > 1 && !close) close = [a, structuredClone(b), clock.now];
  if (a && a.basket?.day && b.basket?.day !== a.basket.day) set = [a, structuredClone(b), clock.now];
  a = structuredClone(b);
}
rmSync(FILE, { force: true });
assert.ok(close && set, 'test: uygun kontrol bulunamadı');
const run = ([x, y, now], f = () => {}, info = {}) => { const p = structuredClone(x), q = structuredClone(y); const r = f(q, p) || {}; return auditMain(p, q, r.now || now, { ...info, ...r }); };
assert.deepEqual(run(close), [], 'temiz kontrolde sorun bildirildi'); assert.deepEqual(run(set), [], 'temiz sepet kontrolünde sorun bildirildi');

// n trades of the last 24 hours that were opened and closed again; n more positions, each half as large as the account, with a very close stop
const trades = (q, n, coin, from = 0) => { for (let i = 0; i < n; i++) { const t = close[2] - from - (i + 1) * 5 * MIN; q.closed.push({ ...q.closed[0], id: 'G' + i, coin: coin(i), openedAt: t, closedAt: t + MIN, realized: 0, pnl: 0, R: 0 }); } };
const wide = (q, n) => { for (let i = 0; i < n; i++) { const e = q.equity * 0.5; q.positions.push({ ...q.positions[0], id: 'W' + i, coin: 'W' + i, dir: 'SHORT', entry: 100, mark: 100, r: 1e-3, sl: 100 + 1e-3, qty: e / 100, qty0: e / 100, notional: e, be: false, realized: 0, upnl: 0, lastCheck: close[2] }); } };
// what is normal must not be reported: a busy day, many positions, a coin that left the basket, a basket that was set again after a gap or with other rules
const quiet = (pair, f, name) => assert.deepEqual(run(pair, f), [], name + ' için yanlış alarm');
assert.ok(Object.keys(close[1].basket.pos).length > 5, 'test: kapanış anında sepet boş');
quiet(close, q => { q.closed = q.closed.filter(c => close[2] - c.openedAt < 0 || close[0].closed.some(x => x.id === c.id) || c.id === q.closed[0].id); trades(q, 12, () => 'DONGU'); }, 'günde 12 giriş');
quiet(close, q => { trades(q, 13, () => 'DONGU', 24 * HOUR); }, 'dünkü 13 giriş');
quiet(close, q => { trades(q, 150, i => 'D' + i); }, 'günde 150 giriş');
quiet(close, q => { wide(q, 5); }, 'hesabın 2,5 katı açık pozisyon');
quiet(close, q => { const c = Object.keys(q.basket.pos)[0], x = q.basket.pos[c], u = x.q * (x.m - x.e); delete q.basket.pos[c]; q.basket.net += u; q.balance += u; }, 'sepetten çıkan coin');
quiet(set, q => { q.basket.turn += q.equity * 0.05; }, 'olağan sepet ayarı');
quiet(set, (q, p) => { q.basket.turn += q.equity * 0.4; p.basket.day -= 24 * HOUR; }, 'bir gün atlayan sepet ayarı');
quiet(set, (q, p) => { q.basket.turn += q.equity * 0.4; p.basket.rule = 'range'; }, 'kuralı değişen sepet');
quiet(close, (q, p) => { delete p.basket.wait; delete q.basket.wait; q.basket.hist.at(-1)[7] = 50; }, 'limit emirleri önceki kontrolde sonuçlanmış sepet'); quiet(close, (q, p) => { p.basket.wait = q.basket.wait = { t: 0, n: 3, o: {} }; q.basket.hist.at(-1)[7] = 50; }, 'limit emirleri daha bekleyen sepet');

const books = Object.keys(close[1].lab.books), cases = {
  'bakiyeye para eklendi': [close, q => { q.balance += 0.05; }, /bakiyede açıklanamayan/],
  'zarar iki kez yazıldı': [close, q => { q.balance += q.closed[0].realized; }, /bakiyede açıklanamayan/],
  'sepet sonucu bakiyeye işlenmedi': [close, q => { q.basket.net += 0.4; }, /bakiyede açıklanamayan/],
  'sermaye yanlış toplandı': [close, q => { q.equity += 0.5; }, /sermaye toplamı/],
  'sermaye bir kontrolde %8 arttı': [close, q => { const x = q.equity * 0.08; q.equity += x; q.positions[0].upnl += x; }, /sermaye tek kontrolde/],
  'fiyat 10 kat okundu': [close, q => { const p = q.positions[0]; const d = p.dir === 'LONG' ? 1 : -1; const was = p.upnl; p.mark *= 10; p.upnl = d * (p.mark - p.entry) * p.qty; q.equity += p.upnl - was; }, /fiyat stopu çoktan geçmiş/],
  'pozisyon kayboldu': [close, (q, p) => { const id = p.positions.find(x => q.positions.some(y => y.id === x.id)).id; q.positions = q.positions.filter(x => x.id !== id); }, /kayıtsız kayboldu/],
  'kapanan işlem listeye girmedi': [close, q => { q.closed.shift(); }, /kayıtsız kayboldu/],
  'eski işlem değişti': [close, (q, p) => { q.closed.find(c => p.closed.some(x => x.id === c.id)).pnl += 1; }, /eski işlem değişti/],
  'işlem iki kez kaydedildi': [close, q => { q.closed.push({ ...q.closed[0] }); }, /iki kez kayıtlı/],
  '21 pozisyon': [close, q => { while (q.positions.length < 21) q.positions.push({ ...q.positions[0], id: 'X' + q.positions.length, coin: 'X' + q.positions.length, realized: 0, upnl: 0 }); }, /açık pozisyon \(sınır/],
  'aynı coinde ikinci pozisyon': [close, q => { q.positions.push({ ...q.positions[0], id: 'ikinci', realized: 0, upnl: 0 }); }, /iki pozisyon/],
  'listede olmayan coin': [close, q => { const p = q.positions[0]; q.positions.push({ ...p, id: 'yeni', coin: 'YENI', vrank: 60, sl: p.entry + p.r, be: false, realized: 0, upnl: 0 }); }, /^YENI: en çok işlem gören 60 coin arasında değil \(60\)$/],
  'LONG açıldı': [close, q => { const p = q.positions[0]; q.positions.push({ ...p, id: 'yeni', coin: 'YENI', dir: 'LONG', sl: p.entry - p.r, be: false, realized: 0, upnl: 0 }); }, /LONG açıldı/],
  'risk iki katı': [close, q => { const p = q.positions[0]; q.positions.push({ ...p, id: 'yeni', coin: 'YENI', qty: p.qty0 * 3, qty0: p.qty0 * 3, realized: 0, upnl: 0 }); }, /risk %/],
  'pozisyon hesabın 3 katından büyük': [close, q => { const p = q.positions[0]; q.positions.push({ ...p, id: 'yeni', coin: 'YENI', notional: q.equity * 3.2, realized: 0, upnl: 0 }); }, /pozisyon çok büyük/],
  'stop girişin yanlış tarafında': [close, q => { const p = q.positions.find(x => !x.be) || q.positions[0]; p.be = false; p.sl = p.entry - (p.dir === 'LONG' ? -1 : 1) * p.r; }, /stop yanlış yerde/],
  'stop uzağa taşındı': [close, (q, o) => { const p = q.positions.find(x => o.positions.some(y => y.id === x.id)); p.sl += (p.dir === 'LONG' ? -1 : 1) * p.r * 0.5; }, /stop yanlış yerde/],
  'kârdaki stop geriye çekildi': [close, (q, o) => { const p = q.positions.find(x => o.positions.some(y => y.id === x.id)), was = o.positions.find(y => y.id === p.id), d = p.dir === 'LONG' ? 1 : -1; was.be = p.be = true; was.sl = p.entry + d * p.r * 0.5; p.sl = p.entry + d * p.r * 0.2; }, /stop geriye çekildi/],
  'miktar eksi': [close, q => { q.positions[0].qty = -1; }, /miktar yanlış/],
  'mumlar okunmuyor': [close, q => { q.positions[0].lastCheck -= 2 * HOUR; }, /kontrol edilemiyor/],
  'stop atlandı': [close, q => { const p = q.positions[0], d = p.dir === 'LONG' ? 1 : -1; p.mark = p.sl - d * 1.2 * p.r; }, /fiyat stopu çoktan geçmiş/],
  'zarar stopun çok ötesinde': [close, q => { q.closed[0].R = -2.4; }, /zarar stoptan büyük/],
  'kapanış açılıştan önce': [close, q => { q.closed[0].closedAt = q.closed[0].openedAt - 1; }, /kapanış zamanı/],
  'aynı coinde günde 13 giriş': [close, q => { trades(q, 13, () => 'DONGU'); }, /^DONGU: 24 saatte 13 giriş/],
  'günde 200 giriş': [close, q => { trades(q, 200, i => 'D' + i); }, /^24 saatte 2\d\d giriş/],
  'açık pozisyonların toplamı hesabın 3 katından büyük': [close, q => { wide(q, 7); }, /açık pozisyonların toplamı/],
  'sepete gün ortasında alım': [close, q => { Object.values(q.basket.pos)[0].q *= 1.01; }, /gün ortasında değişti/],
  'sepete gün ortasında yeni coin': [close, q => { q.basket.pos.YENI = { ...Object.values(q.basket.pos)[0] }; }, /gün ortasında değişti \(YENI/],
  'sepetin yarısından çoğu bir günde değişti': [set, q => { q.basket.turn += q.equity * 0.33; }, /bir günde çok değişti/],
  'sepet iki katı': [set, q => { for (const x of Object.values(q.basket.pos)) x.q *= 2; }, /sepet çok büyük/],
  'sepetin SHORT tarafı eksik': [set, q => { for (const [c, x] of Object.entries(q.basket.pos)) if (x.q < 0) delete q.basket.pos[c]; }, /sepet dengesiz/],
  'sepet bugün ayarlanmadı': [close, (q, p) => { p.basket.day = q.basket.day -= 24 * HOUR; const now = Math.floor(close[2] / (24 * HOUR)) * 24 * HOUR + 9 * HOUR; p.lastTick = now - 15 * MIN; for (const x of q.positions) x.lastCheck = now; return { now }; }, /sepet bugün/],
  'laboratuvar bakiyesi': [close, q => { q.lab.books[books[3]].balance -= 0.3; }, /laboratuvar .*açıklanamayan/],
  'laboratuvarda fazla pozisyon': [close, q => { const b = q.lab.books.ctrl; for (let i = 0; i < 6; i++) b.positions.push({ coin: 'L' + i, openedAt: 1, realized: 0 }); }, /laboratuvar ctrl: \d+ açık/],
  'laboratuvarda aynı coin iki kez': [close, q => { const b = q.lab.books.dc60; b.positions = [1, 2].map(t => ({ coin: 'L', openedAt: t, realized: 0 })); }, /laboratuvar dc60: aynı coinde/],
  'saat geri gitti': [close, (q, p) => { p.lastTick = close[2] + 2 * HOUR; }, /saat geri/],
  'uzun ara': [close, (q, p) => { p.lastTick -= 3 * HOUR; }, /önceki kontrol/],
  'fiyat listesi eksik': [close, () => ({ prices: { BTC: 1 } }), /fiyatı yok/],
  'haber yok': [close, () => ({ news: [] }), /haber okunamadı/],
  'alıcı/satıcı verisi yok': [close, q => { q.flowGap = { taker: ['A', 'B', 'C'], funding: ['A', 'B'] }; }, /^para akışı: alıcı\/satıcı verisi art arda 3 coin/],
  'fonlama verisi yok': [close, q => { q.flowGap = { taker: ['A', 'B'], funding: ['A', 'B', 'C', 'D'] }; }, /^para akışı: fonlama verisi art arda 4 coin/],
  'grafikler eski': [close, q => { q.scan.fresh1 = Math.floor(q.scan.coins * 0.5); }, /güncel/],
  'kayıt sınırı': [close, q => { q.writes = { m: '2026-11', n: 1750 }; }, /kayıt yazıldı/],
};
// a coin of the basket without a price (it left the exchange) cannot be sold for a day: one side is then smaller, and that is no mistake
{ const c = Object.entries(set[1].basket.pos).sort((a, b) => Math.abs(b[1].q * b[1].ref) - Math.abs(a[1].q * a[1].ref))[0][0];
  assert.deepEqual(run(set, q => { Object.assign(q.basket.pos[c], { miss: 1 }); q.basket.pos.KALKAN = { ...q.basket.pos[c], q: -q.basket.pos[c].q, e: q.basket.pos[c].m }; delete q.basket.pos[c].miss; }), [], 'fiyatsız sepet coini için yanlış alarm'); }
let bad = 0;
for (const [name, [pair, f, want]] of Object.entries(cases)) {
  const found = run(pair, f); if (found.some(x => want.test(x))) continue;
  bad++; console.log(`  HATA   yakalanmadı: ${name} → ${found.join(' | ') || 'sorun yok dedi'}`);
}
// the options books and the stock panel: two made-up checks with nothing wrong, then the same kinds of mistakes
const DAY = 24 * HOUR, now = T0 + 40 * DAY, few = (o, f) => { const x = structuredClone(o); return [x, f?.(x)]; };
const cond = (id, ccy, x = {}) => ({ id, ccy, kind: 'condor', ex: now + 5 * DAY, maxLoss: 39, fees: 0.4, legs: [], ...x });
const o0 = { audit: { since: now - 9 * DAY }, dataAt: { BTC: now - 15 * MIN, ETH: now - 15 * MIN }, books: { ic15: { eq: 1010, open: [cond('a', 'BTC'), cond('b', 'ETH')], closed: [{ id: 'e', pnl: 10 }] }, ic25: { eq: 1000, open: [], closed: [] }, yon: { eq: 990, open: [], closed: [] } } };
const o1 = structuredClone(o0); o1.dataAt = { BTC: now, ETH: now }; { const b = o1.books.ic15, [p] = b.open.splice(0, 1); b.closed.unshift({ ...p, pnl: -30.12, closedAt: now }); b.eq -= 30.12; b.open.push(cond('c', 'BTC', { ex: now + 7 * DAY })); }
const options = {
  'defter bakiyesi': [y => { y.books.ic15.eq += 0.5; }, /defterde açıklanamayan/], 'opsiyon kayboldu': [y => { y.books.ic15.open = y.books.ic15.open.filter(p => p.id !== 'b'); }, /ETH pozisyonu kayıtsız/],
  'aynı coinde iki opsiyon': [y => { y.books.ic15.open.push(cond('d', 'ETH')); }, /iki pozisyon/], 'opsiyon riski büyük': [y => { y.books.ic15.open.find(p => p.id === 'c').maxLoss = 300; }, /sınırın dışında/],
  'en çok zarar bilinmiyor': [y => { y.books.ic15.open.find(p => p.id === 'c').maxLoss = null; }, /sınırın dışında/], 'vade dolmuş, uzlaşma yok': [y => { y.books.ic15.open.find(p => p.id === 'b').ex = now - 4 * HOUR; }, /vadesi 4 saat/],
  'zarar en çoktan büyük': [y => { const b = y.books.ic15; b.closed[0].pnl -= 60; b.eq -= 60; }, /en çok .* olabilirdi/], 'opsiyon fiyatı gelmiyor': [y => { y.dataAt.BTC = now - 3 * HOUR; }, /BTC opsiyon fiyatları 3 saattir/],
};
const share = (s, x = {}) => ({ s: s + '.IS', b: s, t: now - 20 * DAY, qty: 10, entry: 100, cost: 1002, mark: 110, seen: now, miss: 0, ...x });
const h0 = { sym: '₺', cash: 500, equity: 500 + 3300, positions: [share('A'), share('B'), share('C')], closed: [{ s: 'Z.IS', t0: 1, t1: 2, pnl: 5 }], nextRebal: now + 30 * DAY, gaps: [] };
const h1 = structuredClone(h0); { const [a] = h1.positions.splice(0, 1); h1.closed.unshift({ s: a.s, b: a.b, t0: a.t, t1: now, pnl: +(1097.8 + 20 - 1002).toFixed(2), div: 20 }); h1.cash += 1097.8 + 20; h1.positions[0].div = 12.75; h1.cash += 12.75; h1.positions.push(share('D', { t: now, mark: 100 })); h1.cash -= 1002; h1.equity = h1.cash + 1100 + 1100 + 1000; }
const stocks = {
  'nakit': [y => { y.cash += 1; y.equity += 1; }, /nakitte açıklanamayan/], 'temettü iki kez': [y => { y.positions[0].div += 12.75; }, /nakitte açıklanamayan/], 'nakit eksi': [y => { y.cash = -3; }, /nakit eksiye/],
  'hisse kayboldu': [y => { y.positions.splice(0, 1); }, /B kayıtsız kayboldu/], 'aynı hisse iki kez': [y => { y.positions.push(share('C', { t: now + 1 })); }, /iki kez alındı/],
  'fazla hisse': [y => { for (const s of 'EFGHIJ') y.positions.push(share(s, { t: now })); }, /9 hisse var \(sınır 8\)/], 'sermaye toplamı': [y => { y.equity += 2; }, /sermaye toplamı/],
  'bölünme kaydedilmedi': [y => { y.positions[0].mark = 11; }, /değeri iki kontrol arasında %-90/], 'fiyat katlandı': [y => { y.positions[0].mark = 220; }, /değeri iki kontrol arasında %100/],
  'bölünmede alış fiyatı kaldı': [y => { Object.assign(y.positions[0], { qty: 100, mark: 11 }); }, /adet ve alış fiyatı/], 'uzun süre fiyatsız': [y => { Object.assign(y.positions[1], { miss: 9, seen: now - 3 * DAY }); }, /C: 3 gündür fiyatı/],
  'seçim gecikti': [y => { y.nextRebal = now - 11 * DAY; }, /11 gün gecikti/], 'çok hissenin fiyatı yok': [y => { y.gaps = ['A', 'B', 'C']; }, /3 hissenin fiyatı/],
};
assert.deepEqual(auditOpt(o0, o1, now, OPT), [], 'temiz opsiyon defterinde sorun bildirildi'); assert.deepEqual(auditMarket(h0, h1, now, { top: 8 }), [], 'temiz hisse kaydında sorun bildirildi');
// a split that is written down correctly is no problem
assert.deepEqual(auditMarket(h0, few(h1, y => { const p = y.positions[0]; Object.assign(p, { qty: 100, entry: 10, mark: 11 }); })[0], now, { top: 8 }), [], 'doğru kaydedilmiş bölünmede yanlış alarm');
for (const [list, check] of [[options, y => auditOpt(o0, y, now, OPT)], [stocks, y => auditMarket(h0, y, now, { top: 8 })]]) for (const [name, [f, want]] of Object.entries(list)) {
  const found = check(few(list === options ? o1 : h1, f)[0]); if (found.some(x => want.test(x))) continue;
  bad++; console.log(`  HATA   yakalanmadı: ${name} → ${found.join(' | ') || 'sorun yok dedi'}`);
}
// every limit: just inside nothing is reported, just outside exactly this text. [name, change(after, v, before) → info, inside, outside, text(v, after)]
const money = (v, sym = '$') => (v < 0 ? '-' : '') + sym + Math.abs(v).toFixed(2), worth = q => q.balance + q.positions.reduce((s, x) => s + (x.upnl || 0), 0) + Object.values(q.basket.pos).reduce((s, x) => s + x.q * (x.m - x.e), 0);
const fresh = (q, f) => { const x = q.positions[0]; q.positions.push({ ...x, id: 'yeni', coin: 'YENI', realized: 0, upnl: 0, ...f(x) }); }, twin = (q, p, be) => { const y = q.positions.find(x => x.be === be); return [y, p.positions.find(x => x.id === y.id)]; };
const both = (q, l, s) => { const side = C.BASKET.share / 2 * q.equity, size = [1, -1].map(d => Object.values(q.basket.pos).reduce((a, x) => a + Math.max(0, d * x.q * x.ref), 0)); for (const x of Object.values(q.basket.pos)) { const u = x.q * (x.m - x.e); x.q *= x.q > 0 ? l * side / size[0] : s * side / size[1]; x.e = x.m - u / x.q; } return side; };
const midnight = Math.floor(close[2] / DAY) * DAY, first = close[1].positions[0], coin = first.coin, dir = first.dir === 'LONG' ? 1 : -1, sideOf = q => C.BASKET.share / 2 * q.equity, dc = (q, p, x, y) => { Object.assign(p.lab.books.dc60, { n: 0, closed: [], positions: [], ...x }); Object.assign(q.lab.books.dc60, { n: 0, closed: [], positions: [], balance: p.lab.books.dc60.balance, ...y(p.lab.books.dc60.balance) }); };
const edges = [
  ['bakiye', (q, v) => { q.balance += v; q.equity += v; }, 0.0009, 0.0011, () => 'bakiyede açıklanamayan $0.00'], ['bakiye eksi', (q, v) => { q.balance += v; q.equity += v; }, -0.0009, -5.5, () => 'bakiyede açıklanamayan -$5.50'],
  ['ilk sepet', (q, v, p) => { q.balance += q.basket.net + v; q.equity += q.basket.net + v; delete p.basket; p.basket = { pos: q.basket.pos, day: q.basket.day }; }, 0, 0.0011, () => 'bakiyede açıklanamayan $0.00'],
  ['sermaye', (q, v) => { q.equity = worth(q) + v; }, 0.0199, 0.0201, (v, q) => `sermaye toplamı tutmuyor (${money(q.equity)}, olması gereken ${money(worth(q))})`],
  ['sermaye sıçradı', (q, v, p) => { p.equity = q.equity / (1 + v); }, 0.0599, 0.0601, () => 'sermaye tek kontrolde %6.0 değişti'], ['sermaye düştü', (q, v, p) => { p.equity = q.equity / (1 + v); }, -0.0599, -0.0612, () => 'sermaye tek kontrolde %-6.1 değişti'],
  ['eski işlem', (q, v, p) => { p.closed = Array.from({ length: 60 }, (_, i) => ({ ...p.closed[0], id: 'E' + i, openedAt: 1, closedAt: 2 })); q.closed = [q.closed[0], ...structuredClone(p.closed)]; q.closed[v + 1].pnl += 1; }, 50, 49, () => 'eski işlem değişti: E49'],
  ['açık pozisyon', (q, v) => { while (q.positions.length < v) q.positions.push({ ...q.positions[0], id: 'X' + q.positions.length, coin: 'X' + q.positions.length, realized: 0, upnl: 0 }); }, C.MAX_OPEN, C.MAX_OPEN + 1, v => `${v} açık pozisyon (sınır ${v - 1})`],
  ['risk', (q, v) => { fresh(q, x => { const n = v * C.RISK * q.equity / x.r; return { qty: n, qty0: n }; }); }, 1.029, 1.031, v => `YENI: risk %${(C.RISK * v * 100).toFixed(4)} (sınır %0.1125)`],
  ['büyüklük', (q, v) => { fresh(q, () => ({ notional: v * q.equity })); }, C.MAX_LEV * 1.029, C.MAX_LEV * 1.031, (v, q) => `YENI: pozisyon çok büyük (${money(v * q.equity)})`],
  ['stop geri', (q, v, p) => { const [y] = twin(q, p, false); y.sl -= (y.dir === 'LONG' ? 1 : -1) * v * y.entry; }, 5e-10, 2e-9, () => `${coin}: stop geriye çekildi`],
  ['stop başabaşta', (q, v, p) => { for (const x of twin(q, p, true)) x.sl = x.entry - (x.dir === 'LONG' ? 1 : -1) * v; }, 0, 1e-6, (v, q) => { const y = q.positions.find(x => x.be); return `${y.coin}: stop yanlış yerde (${y.sl})`; }],
  ...[[0.001, 0], [1.0009, 1.0011]].map(([i, o]) => ['stopun yeri ' + o, (q, v, p) => { for (const x of twin(q, p, false)) { x.sl = x.entry - dir * v * x.r; x.mark = x.entry; } }, i, o, (v, q) => `${coin}: stop yanlış yerde (${q.positions[0].sl})`]),
  ...[[1.0000009, 1.0000011], [1e-9, 0]].map(([i, o]) => ['miktar ' + o, (q, v) => { q.positions[0].qty = q.positions[0].qty0 * v; }, i, o, (v, q) => `${coin}: miktar yanlış (${q.positions[0].qty})`]),
  ['fiyatsız coin', (q, v) => { Object.assign(q.positions[0], { miss: v, lastCheck: close[2] - 3 * HOUR }); }, 1, 0, () => `${coin}: stop 180 dakikadır kontrol edilemiyor`], ['son kontrol', (q, v) => { q.positions[0].lastCheck = close[2] - v * MIN; }, 45, 46, () => `${coin}: stop 46 dakikadır kontrol edilemiyor`],
  ['stop geçildi', (q, v) => { const x = q.positions[0]; x.mark = x.sl - dir * v * x.r; }, 0.999, 1.001, () => `${coin}: fiyat stopu çoktan geçmiş`], ['zarar', (q, v) => { q.closed[0].R = v; }, -1.5, -1.51, (v, q) => `${q.closed[0].coin}: zarar stoptan büyük (-1.51R)`],
  ['kapanış ileride', (q, v) => { q.closed[0].closedAt = close[2] + v; }, 10 * MIN, 10 * MIN + 1, (v, q) => `${q.closed[0].coin}: kapanış zamanı yanlış`], ['kapanış önce', (q, v) => { q.closed[0].closedAt = q.closed[0].openedAt - v; }, 0, 1, (v, q) => `${q.closed[0].coin}: kapanış zamanı yanlış`],
  ['13. giriş', (q, v) => { trades(q, 13, () => 'DONGU'); q.closed.at(-1).openedAt = close[2] - DAY + v; }, 0, 1, () => 'DONGU: 24 saatte 13 giriş'], ['günde giriş', (q, v) => { trades(q, v - [...q.positions, ...q.closed].filter(x => close[2] - x.openedAt < DAY).length, i => 'D' + i); }, 199, 200, () => '24 saatte 200 giriş'],
  ['açık toplam', (q, v) => { wide(q, 6); const x = q.positions.at(-1); x.qty = x.qty0 = (v * q.equity - q.positions.slice(0, -1).reduce((s, y) => s + y.qty * y.mark, 0)) / x.mark; }, C.MAX_LEV * 1.029, C.MAX_LEV * 1.031, v => `açık pozisyonların toplamı sermayenin %${Math.round(v * 100)}${okunus(Math.round(v * 100))} (sınır %${C.MAX_LEV * 100})`],
  ...[1, -1].map(s => ['sepetin limit emirleri ' + s, (q, v, p) => { p.basket.wait = { t: 0, n: 3, o: {} }; delete q.basket.wait; q.basket.hist.at(-1)[7] = v * q.equity; }, s * 0.00499, s * 0.00501, (v, q) => `sepetin limit emirleri hesabı çok değiştirdi (${money(v * q.equity)})`]),
  ['sepet ayarı', (q, v, p) => { p.basket.day = q.basket.day = midnight - DAY; const t = midnight + DAY + 8 * HOUR + v; p.lastTick = t - 15 * MIN; for (const x of q.positions) x.lastCheck = t; return { now: t }; }, 0, 1, () => 'sepet bugün hâlâ ayarlanamadı'],
  ['laboratuvar 0 işlem', (q, v, p) => { dc(q, p, {}, b => ({ balance: b + v })); }, 0.0009, 0.0011, () => 'laboratuvar dc60: bakiyede açıklanamayan $0.00'], ['laboratuvar 1 işlem', (q, v, p) => { dc(q, p, {}, b => ({ balance: b + 3 + v, n: 1, closed: [{ coin: 'L', openedAt: 1, pnl: 3 }] })); }, 0.0069, 0.0071, () => 'laboratuvar dc60: bakiyede açıklanamayan $0.01'],
  ['laboratuvar yarı satış', (q, v, p) => { dc(q, p, { positions: [{ coin: 'L', openedAt: 1, realized: 2 }] }, b => ({ balance: b + 3 + v, positions: [{ coin: 'L', openedAt: 1, realized: 5 }] })); }, 0, -4, () => 'laboratuvar dc60: bakiyede açıklanamayan -$4.00'],
  ['laboratuvarda yer', (q, v, p) => { const l = n => Array.from({ length: n }, (_, i) => ({ coin: 'L' + i, openedAt: 1 })); dc(q, p, { positions: l(6) }, () => ({ positions: l(v) })); }, 6, 7, () => 'laboratuvar dc60: 7 açık pozisyon'],
  ['ara', (q, v, p) => { p.lastTick = close[2] - v * MIN; }, 50, 51, () => 'önceki kontrol 51 dakika önceydi'], ['saat', (q, v, p) => { p.lastTick = close[2] - v * MIN; }, 0, -1, () => 'saat geri gitti'],
  ['hedefin yönü', (q, v) => { const x = q.positions[0]; x.tp = x.entry + dir * v; }, 1e-6, 0, (v, q) => `${coin}: hedef yanlış yerde (${q.positions[0].tp})`], ['hedef sıfır', (q, v) => { q.positions[0].tp = v; }, 1e-9, 0, () => `${coin}: hedef yanlış yerde (0)`],
  ['hedef yok', (q, v) => { q.positions[0].tp = v ? q.positions[0].tp : undefined; }, 1, 0, () => `${coin}: hedef yanlış yerde (undefined)`], ['iz süren stop', (q, v) => { q.positions[0].atrS = v; }, 1e-9, 0, () => `${coin}: iz süren stopun mesafesi yok (0)`],
  ['4 saatlik grafik', (q, v) => { q.scan.fresh4 = v; }, 24, 23, () => 'grafiklerin sadece %77\'si güncel'], ['küçük grafik, az coin', (q, v) => { Object.assign(q.scan, { deep: 10, lost: v }); }, 2, 3, () => '3 coinin 5 ya da 15 dakikalık grafiği okunamadı'],
  ['küçük grafik, çok coin', (q, v) => { Object.assign(q.scan, { deep: 40, lost: v }); }, 4, 5, () => '5 coinin 5 ya da 15 dakikalık grafiği okunamadı'],
  ['fiyatı olmayan', (q, v) => ({ prices: Object.fromEntries(q.universe.coins.slice(v).map(c => [c, 0.01])) }), 3, 4, () => 'coinlerin onda birinden fazlasının fiyatı yok'], ['grafik', (q, v) => { q.scan.fresh1 = v; }, 24, 23, () => 'grafiklerin sadece %77\'si güncel'],
  ['akış', (q, v) => { q.flowGap = { taker: 'ABC'.slice(0, v).split(''), funding: [] }; }, 2, 3, () => 'para akışı: alıcı/satıcı verisi art arda 3 coin için gelmedi'], ['kayıt sayısı', (q, v) => { q.writes = { m: '2026-11', n: v }; }, 1700, 1701, () => 'bu ay 1701 kayıt yazıldı (ücretsiz sınır 2.000)'],
].map(x => [close, ...x]).concat([
  ['sepet büyüklüğü', (q, v) => { both(q, v, v - 0.1); }, 1.079, 1.081, (v, q) => `sepet çok büyük (LONG ${money(v * sideOf(q))}, SHORT ${money((v - 0.1) * sideOf(q))}, sınır ${money(sideOf(q))})`], ['sepetin SHORT tarafı', (q, v) => { both(q, v - 0.1, v); }, 1.079, 1.081, (v, q) => `sepet çok büyük (LONG ${money((v - 0.1) * sideOf(q))}, SHORT ${money(v * sideOf(q))}, sınır ${money(sideOf(q))})`],
  ['sepet dengesi', (q, v) => { both(q, 1, 1 - v); }, 0.119, 0.121, (v, q) => `sepet dengesiz (LONG ${money(sideOf(q))}, SHORT ${money((1 - v) * sideOf(q))})`], ['sepet devri', (q, v, p) => { p.basket.half.usd = q.basket.half.usd; q.basket.turn = p.basket.turn + v * q.equity; }, 0.324, 0.326, () => 'sepet bir günde çok değişti (sermayenin %33\'ü alınıp satıldı)'],
  // the day after the basket was made larger, or smaller, in the settings: that part is bought or sold on top
  ...[0.5, 0.8].map(was => ['sepet devri, büyüklük ' + was, (q, v, p) => { q.basket.half.usd = 0.65 * q.equity; p.basket.half.usd = was * q.equity; q.basket.turn = p.basket.turn + v * q.equity; }, 0.474, 0.476, () => 'sepet bir günde çok değişti (sermayenin %48\'i alınıp satıldı)']),
].map(x => [set, ...x]));
const R15 = OPT.books.ic15.risk * 2.1, optEdges = [
  ['defter', (y, v) => { y.books.ic15.eq += v; }, 0.0069, 0.0071, () => 'ic15: defterde açıklanamayan $0.01'], ['en çok zarar', (y, v) => { y.books.ic15.open.find(p => p.id === 'c').maxLoss = R15 * y.books.ic15.eq + v; }, -0.01, 0.01, (v, y) => `ic15: BTC en çok zarar ${money(R15 * y.books.ic15.eq + v)}, sınırın dışında`],
  ['en çok zarar sıfır', (y, v) => { y.books.ic15.open.find(p => p.id === 'c').maxLoss = v; }, 0.01, 0, () => 'ic15: BTC en çok zarar $0.00, sınırın dışında'], ['vade', (y, v) => { y.books.ic15.open.find(p => p.id === 'b').ex = now - 3 * HOUR - v; }, 0, 1, () => 'ic15: ETH vadesi 3 saat önce doldu, uzlaşma fiyatı bulunamadı'],
  ['kapanan zarar', (y, v) => { const b = y.books.ic15, x = -(39.4 + v) - b.closed[0].pnl; b.closed[0].pnl += x; b.eq += x; }, 0.019, 0.021, () => 'ic15: BTC zarar -$39.42, en çok $39.00 olabilirdi'], ['fiyatın yaşı', (y, v) => { y.dataAt.BTC = now - 2 * HOUR - v; }, 0, 1, () => 'BTC opsiyon fiyatları 2 saattir alınamıyor'],
], stockEdges = [
  ['nakit', (y, v) => { y.cash += v; y.equity += v; }, 0.0239, 0.0241, () => 'nakitte açıklanamayan ₺0.02'], ['nakit eksik', (y, v) => { y.cash += v; y.equity += v; }, -0.0239, -0.5, () => 'nakitte açıklanamayan -₺0.50'], ['eksi nakit', (y, v, x) => { x.cash += v - y.cash; y.equity += v - y.cash; y.cash = v; }, -0.01, -0.011, () => 'nakit eksiye düştü (-₺0.01)'],
  ['hisse sayısı', (y, v, x) => { const l = (z, n) => { for (let i = 0; i < n; i++) z.positions.push(share('X' + i, { cost: 0, qty: 0, mark: 0 })); }; l(x, 6); l(y, v - 3); }, 9, 10, () => '10 hisse var (sınır 8)'], ['sermaye', (y, v) => { y.equity += v; }, 0.0199, 0.0201, (v, y) => `sermaye toplamı tutmuyor (${money(y.equity, '₺')}, olması gereken ${money(y.equity - v, '₺')})`],
  ...[[1.449, 1.451, 45], [0.691, 0.689, -31]].map(([i, o, pct]) => ['değer ' + pct, (y, v) => { const p = y.positions[0]; y.equity += p.qty * p.mark * (v - 1); p.mark *= v; }, i, o, () => `B: değeri iki kontrol arasında %${pct} değişti (kaydedilmemiş bölünme olabilir)`]),
  ['adet', (y, v) => { const p = y.positions[0]; y.equity += p.qty * p.mark * (v - 1); p.qty *= v; }, 1.0009, 1.0011, () => 'B: adet ve alış fiyatı birbirini tutmuyor'], ['fiyatsız kaç kez', (y, v) => { Object.assign(y.positions[1], { miss: v, seen: now - 3 * DAY }); }, 5, 6, () => 'C: 3 gündür fiyatı alınamıyor'], ['fiyatsız kaç gün', (y, v) => { Object.assign(y.positions[1], { miss: 9, seen: now - 2 * DAY - v }); }, 0, 1, () => 'C: 2 gündür fiyatı alınamıyor'],
  ['hiç fiyatı görülmemiş', (y, v) => { Object.assign(y.positions[1], { miss: 9, seen: v }); }, now, undefined, () => 'C: 20 gündür fiyatı alınamıyor'], ['seçim', (y, v) => { y.nextRebal = now - 10 * DAY - v; }, 0, 1, () => 'hisse seçimi 10 gün gecikti'], ['fiyatı alınamayan', (y, v) => { y.gaps = 'ABC'.slice(0, v).split(''); }, 2, 3, () => '3 hissenin fiyatı alınamadı'],
];
for (const [kind, list, go] of [['', edges, ([pair], f) => { let q; const r = run(pair, (y, x) => { q = y; return f(y, x); }); return [r, q]; }], ['opsiyon ', optEdges.map(x => [0, ...x]), (_, f) => { const x = structuredClone(o0), y = structuredClone(o1); f(y, x); return [auditOpt(x, y, now, OPT), y]; }], ['hisse ', stockEdges.map(x => [0, ...x]), (_, f) => { const x = structuredClone(h0), y = structuredClone(h1); f(y, x); return [auditMarket(x, y, now, { top: 8 }), y]; }]])
  for (const row of list) { const [, name, f, inside, outside, text] = row, [calm] = go(row, (y, x) => f(y, inside, x)), [found, y] = go(row, (y, x) => f(y, outside, x)), want = text(outside, y); if (!calm.length && found.includes(want)) continue; bad++; console.log(`  HATA   sınır ${kind}${name}: içeride ${JSON.stringify(calm)}, dışarıda ${JSON.stringify(found)}, beklenen "${want}"`); }
// normal, though one half of it looks strange: a book that is new, a basket that was switched off, an old option above today's limit, dividends of earlier checks
quiet(close, (q, p) => { delete p.lab.books.tp25; }, 'yeni eklenen laboratuvar defteri'); { const was = C.BASKET; C.BASKET = null; try { quiet(close, () => {}, 'kapatılmış sepet'); } finally { C.BASKET = was; } }
{ const x = structuredClone(o0), y = structuredClone(o1); for (const s of [x, y]) s.books.ic15.open.find(p => p.id === 'b').maxLoss = 90; y.books.yeni = { eq: 500, open: [cond('n', 'BTC')], closed: [] }; assert.deepEqual(auditOpt(x, y, now, OPT), [], 'eski opsiyon ya da yeni defter için yanlış alarm');
  const first = structuredClone(o0); delete first.books.ic15; assert.deepEqual(auditOpt(first, structuredClone(o1), now, OPT), [], 'kuralı olan yeni defter için yanlış alarm');
  const h = structuredClone(h0), k = structuredClone(h1); h.positions.find(p => p.b === 'C').div = k.positions.find(p => p.b === 'C').div = 7; assert.deepEqual(auditMarket(h, k, now, { top: 8 }), [], 'önceki temettü için yanlış alarm');
  const out = structuredClone(h1); Object.assign(out, { lastError: 'endeks verisi alınamadı', gaps: ['A', 'B', 'C', 'D'] }); assert.deepEqual(auditMarket(h0, out, now, { top: 8 }), [], 'hiç okunamayan borsada önceki kontrolün eksik listesi yinelendi');
  const usd = structuredClone(h1); delete usd.sym; usd.equity += 2; assert.match(auditMarket(h0, usd, now, { top: 8 })[0], /^sermaye toplamı tutmuyor \(\d+\.\d\d, olması/); }
// which coins had no answer: each once, the last 20, forgotten as soon as one is known again
{ const st = {}; for (const c of ['A', 'A', 'B', 'C', 'B']) noteFlow(st, { coin: c, taker: null, funding: 0 }); assert.deepEqual(st.flowGap, { taker: ['A', 'B', 'C'], funding: [] }); noteFlow(st, { coin: 'D', taker: 1, funding: null }); assert.deepEqual(st.flowGap, { taker: [], funding: ['D'] }); for (let i = 0; i < 25; i++) noteFlow(st, { coin: 'N' + i, taker: null }); assert.deepEqual([st.flowGap.taker.length, st.flowGap.taker[0], st.flowGap.funding.length], [20, 'N5', 20]); }
{ const st = {}, l = n => Array.from({ length: 25 }, (_, i) => n + String.fromCharCode(65 + i)); keepAudit(st, l('x'), 1); keepAudit(st, l('y'), 2); assert.deepEqual([st.audit.now.length, st.audit.list.length, st.audit.list[0], st.audit.t, st.audit.since], [20, 30, [1, 'xU'], 2, 1]); }
// the same problem is written to the log once, not at every check
const s = {}; assert.equal(keepAudit(s, ['XRP: stop 46 dakikadır kontrol edilemiyor'], 1).length, 1); assert.equal(keepAudit(s, ['XRP: stop 61 dakikadır kontrol edilemiyor'], 2).length, 0);
assert.equal(keepAudit(s, [], 3).length, 0); assert.equal(keepAudit(s, ['XRP: stop 46 dakikadır kontrol edilemiyor'], 4).length, 1); assert.deepEqual([s.audit.n, s.audit.list.length], [4, 2]);
console.log(`denetim: ${Object.keys({ ...cases, ...options, ...stocks }).length} bozuk kayıt, ${edges.length + optEdges.length + stockEdges.length} sınır, ${bad} yakalanmayan`);
process.exit(bad ? 1 : 0);
