// Does the bot's self-check (lib/denetim.js) find what it is there for? Runs the engine on the made-up exchange until it holds trades and a basket,
// then breaks the books of a real check in many ways, one at a time: each of them must be reported, and the untouched books must not.
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { clock, fakeTime, Market, MIN, HOUR } from './piyasa.mjs';

const FILE = join(process.env.TMPDIR || '/tmp', `botbrain-denetim-${process.pid}.json`), T0 = Date.UTC(2026, 10, 18, 0, 7);
Object.assign(process.env, { LOCAL_STORE: '1', LOCAL_STORE_FILE: FILE });
const M = new Market({ t0: T0, coins: 30, days: 2, seed: 4 }); fakeTime(T0); globalThis.fetch = M.fetch; console.error = () => {};
const { runTick } = await import('../../lib/engine.js'), { auditMain, keepAudit } = await import('../../lib/denetim.js'), { CONFIG: C } = await import('../../lib/config.js');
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

const books = Object.keys(close[1].lab.books), cases = {
  'bakiyeye para eklendi': [close, q => { q.balance += 0.05; }, /bakiyede açıklanamayan/],
  'zarar iki kez yazıldı': [close, q => { q.balance += q.closed[0].realized; }, /bakiyede açıklanamayan/],
  'sepet sonucu bakiyeye işlenmedi': [close, q => { q.basket.net += 0.4; }, /bakiyede açıklanamayan/],
  'sermaye yanlış toplandı': [close, q => { q.equity += 0.5; }, /sermaye toplamı/],
  'fiyat 10 kat okundu': [close, q => { const p = q.positions[0]; const d = p.dir === 'LONG' ? 1 : -1; const was = p.upnl; p.mark *= 10; p.upnl = d * (p.mark - p.entry) * p.qty; q.equity += p.upnl - was; }, /sermaye tek kontrolde|stopu çoktan/],
  'pozisyon kayboldu': [close, (q, p) => { const id = p.positions.find(x => q.positions.some(y => y.id === x.id)).id; q.positions = q.positions.filter(x => x.id !== id); }, /kayıtsız kayboldu/],
  'kapanan işlem listeye girmedi': [close, q => { q.closed.shift(); }, /kayıtsız kayboldu|açıklanamayan/],
  'eski işlem değişti': [close, (q, p) => { q.closed.find(c => p.closed.some(x => x.id === c.id)).pnl += 1; }, /eski işlem değişti/],
  'işlem iki kez kaydedildi': [close, q => { q.closed.push({ ...q.closed[0] }); }, /iki kez kayıtlı|açıklanamayan/],
  '21 pozisyon': [close, q => { while (q.positions.length < 21) q.positions.push({ ...q.positions[0], id: 'X' + q.positions.length, coin: 'X' + q.positions.length, realized: 0, upnl: 0 }); }, /açık pozisyon \(sınır/],
  'aynı coinde ikinci pozisyon': [close, q => { q.positions.push({ ...q.positions[0], id: 'ikinci', realized: 0, upnl: 0 }); }, /iki pozisyon/],
  'LONG açıldı': [close, q => { const p = q.positions[0]; q.positions.push({ ...p, id: 'yeni', coin: 'YENI', dir: 'LONG', sl: p.entry - p.r, be: false, realized: 0, upnl: 0 }); }, /LONG açıldı/],
  'risk iki katı': [close, q => { const p = q.positions[0]; q.positions.push({ ...p, id: 'yeni', coin: 'YENI', qty: p.qty0 * 3, qty0: p.qty0 * 3, realized: 0, upnl: 0 }); }, /risk %/],
  'stop girişin yanlış tarafında': [close, q => { const p = q.positions.find(x => !x.be) || q.positions[0]; p.be = false; p.sl = p.entry - (p.dir === 'LONG' ? -1 : 1) * p.r; }, /stop (yanlış yerde|geriye)/],
  'stop uzağa taşındı': [close, (q, o) => { const p = q.positions.find(x => o.positions.some(y => y.id === x.id)); p.sl += (p.dir === 'LONG' ? -1 : 1) * p.r * 0.5; }, /stop (yanlış yerde|geriye)/],
  'miktar eksi': [close, q => { q.positions[0].qty = -1; }, /miktar yanlış/],
  'mumlar okunmuyor': [close, q => { q.positions[0].lastCheck -= 2 * HOUR; }, /kontrol edilemiyor/],
  'stop atlandı': [close, q => { const p = q.positions[0], d = p.dir === 'LONG' ? 1 : -1; p.mark = p.sl - d * 1.2 * p.r; }, /fiyat stopu çoktan geçmiş/],
  'zarar stopun çok ötesinde': [close, q => { q.closed[0].R = -2.4; }, /zarar stoptan büyük/],
  'kapanış açılıştan önce': [close, q => { q.closed[0].closedAt = q.closed[0].openedAt - 1; }, /kapanış zamanı/],
  'sepet iki katı': [set, q => { for (const x of Object.values(q.basket.pos)) x.q *= 2; }, /sepet çok büyük/],
  'sepetin SHORT tarafı eksik': [set, q => { for (const [c, x] of Object.entries(q.basket.pos)) if (x.q < 0) delete q.basket.pos[c]; }, /sepet dengesiz/],
  'sepet bugün ayarlanmadı': [close, (q, p) => { p.basket.day = q.basket.day -= 24 * HOUR; const now = Math.floor(close[2] / (24 * HOUR)) * 24 * HOUR + 9 * HOUR; p.lastTick = now - 15 * MIN; for (const x of q.positions) x.lastCheck = now; return { now }; }, /sepet bugün/],
  'laboratuvar bakiyesi': [close, q => { q.lab.books[books[3]].balance -= 0.3; }, /laboratuvar .*açıklanamayan/],
  'laboratuvarda fazla pozisyon': [close, q => { const b = q.lab.books.ctrl; for (let i = 0; i < 6; i++) b.positions.push({ coin: 'L' + i, openedAt: 1, realized: 0 }); }, /laboratuvar ctrl: \d+ açık/],
  'uzun ara': [close, (q, p) => { p.lastTick -= 3 * HOUR; }, /önceki kontrol/],
  'fiyat listesi eksik': [close, () => ({ prices: { BTC: 1 } }), /fiyatı yok/],
  'haber yok': [close, () => ({ news: [] }), /haber okunamadı/],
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
// the same problem is written to the log once, not at every check
const s = {}; assert.equal(keepAudit(s, ['XRP: stop 46 dakikadır kontrol edilemiyor'], 1).length, 1); assert.equal(keepAudit(s, ['XRP: stop 61 dakikadır kontrol edilemiyor'], 2).length, 0);
assert.equal(keepAudit(s, [], 3).length, 0); assert.equal(keepAudit(s, ['XRP: stop 46 dakikadır kontrol edilemiyor'], 4).length, 1); assert.deepEqual([s.audit.n, s.audit.list.length], [4, 2]);
console.log(`denetim: ${Object.keys(cases).length} bozuk kayıt, ${bad} yakalanmayan`);
process.exit(bad ? 1 : 0);
