// Does the bot's self-check (lib/denetim.js) find what it is there for? Runs the engine on the made-up exchange until it holds trades and a basket,
// then breaks the books of a real check in many ways, one at a time: each of them must be reported, and the untouched books must not.
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { clock, fakeTime, Market, MIN, HOUR } from './piyasa.mjs';

const FILE = join(process.env.TMPDIR || '/tmp', `botbrain-denetim-${process.pid}.json`), T0 = Date.UTC(2026, 10, 18, 0, 7);
Object.assign(process.env, { LOCAL_STORE: '1', LOCAL_STORE_FILE: FILE });
const M = new Market({ t0: T0, coins: 30, days: 2, seed: 4 }); fakeTime(T0); globalThis.fetch = M.fetch; console.error = () => {};
const lib = resolve(process.env.LIB || join(import.meta.dirname, '../../lib')), part = f => import(pathToFileURL(join(lib, f)).href);
const { runTick } = await part('engine.js'), { auditMain, auditOpt, auditMarket, keepAudit } = await part('denetim.js'), { OPT } = await part('optbook.js');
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
quiet(set, (q, p) => { q.basket.turn += q.equity * 0.3; p.basket.day -= 24 * HOUR; }, 'bir gün atlayan sepet ayarı');
quiet(set, (q, p) => { q.basket.turn += q.equity * 0.3; p.basket.rule = 'range'; }, 'kuralı değişen sepet');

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
  'sepetin yarısından çoğu bir günde değişti': [set, q => { q.basket.turn += q.equity * 0.26; }, /bir günde çok değişti/],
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
// the same problem is written to the log once, not at every check
const s = {}; assert.equal(keepAudit(s, ['XRP: stop 46 dakikadır kontrol edilemiyor'], 1).length, 1); assert.equal(keepAudit(s, ['XRP: stop 61 dakikadır kontrol edilemiyor'], 2).length, 0);
assert.equal(keepAudit(s, [], 3).length, 0); assert.equal(keepAudit(s, ['XRP: stop 46 dakikadır kontrol edilemiyor'], 4).length, 1); assert.deepEqual([s.audit.n, s.audit.list.length], [4, 2]);
console.log(`denetim: ${Object.keys({ ...cases, ...options, ...stocks }).length} bozuk kayıt, ${bad} yakalanmayan`);
process.exit(bad ? 1 : 0);
