// Is a result ever lost, doubled or overwritten? Runs the real storage code (lib/store.js → jsonstore.js) and the real Vercel libraries against a
// made-up storage server (depolama.mjs) that fails in every way we can think of, with several server instances.
// Run: node scripts/test/depo.mjs · LIB=<another lib folder> tests other code (until 24 Dec 2026 most of these cases failed)
import assert from 'node:assert/strict';
import { clock, fakeTime, DAY, HOUR, MIN } from './piyasa.mjs';
import { instance, Storage } from './depolama.mjs';

const T0 = Date.UTC(2026, 11, 20, 10, 10); fakeTime(T0);
let S; globalThis.fetch = (u, i) => S.fetch(u, i);
const quiet = []; console.warn = m => quiet.push(m); console.error = m => quiet.push(String(m?.message || m));
const server = async () => { const m = await instance('store.js'); return { load: () => m.loadState({ writer: true }), read: () => m.loadState(), save: async (d, lasting = true) => { const r = await m.saveState(d, { lasting, persist: lasting }); return typeof r === 'object' ? r : { ok: true, lasting: r, doc: d }; } }; };
const fresh = (n = 0) => ({ balance: 1000 + n, n, positions: [], basket: { net: 0, pos: {} }, lab: { books: {} }, log: [], lastTick: clock.now });
// one check by a server instance: load, add 1 to n, save
const step = async (s, lasting) => { clock.now += 15 * MIN; const d = await s.load(); if (!d) return null; d.n++; d.balance++; d.lastTick = clock.now; return s.save(d, lasting); };
const start = async () => { S = new Storage(); clock.now = T0; const a = await server(); assert.equal(await a.load(), null); await a.save(fresh()); return a; };

const tests = {
  'başka sunucu kaydı görür': async () => { await start(); const b = await server(); assert.equal((await b.load()).n, 0); },
  'kalıcı yazılmayan kontrol kaybolmaz': async () => { const a = await start(); await step(a, false); await step(a, false); const b = await server(); assert.equal((await b.load()).n, 2); assert.equal(S.doc().n, 0); await step(b, true); assert.equal(S.doc().n, 3); },
  'panel de en yeni sonucu görür, kalıcı kopyayı okumadan': async () => { const a = await start(); await step(a, false); const g = S.ops.get, b = await server(); assert.equal((await b.read()).n, 1); assert.equal(S.ops.get, g); },
  'açık kalan panel yeni sonucu en geç bir dakikada görür': async () => { const a = await start(), b = await server(); assert.equal((await b.read()).n, 0); await step(a, false); clock.now -= 14 * MIN; assert.equal((await b.read()).n, 1); await step(a, true); clock.now -= 14 * MIN; assert.equal((await b.read()).n, 2); },
  'önbellek yokken açık kalan panel okuma hakkını bitirmez': async () => { const a = await start(); await step(a, true); S.f.kvDown = 1e9; const b = await server(), g = S.ops.get; for (let i = 0; i < 120; i++) { assert.equal((await b.read()).n, 1); clock.now += MIN; } assert.ok(S.ops.get - g <= 41, `2 saatte ${S.ops.get - g} okuma`); },
  'önbellek silinirse son kalıcı kopyadan devam': async () => { const a = await start(); await step(a, true); await step(a, false); S.kv.clear(); const b = await server(); assert.equal((await b.load()).n, 1); },
  'eski hafıza yeninin üstüne yazamaz': async () => { const a = await start(), b = await server(); await step(b, true); await step(b, true); await step(a, true); assert.equal(S.doc().n, 3); },
  'önbellek yazılamazsa eski önbellek kopyası kullanılmaz': async () => { const a = await start(), b = await server(); await step(a, false); S.f.kvSetFail = 1; await step(b, true); const c = await server(); assert.equal((await c.load()).n, 2); assert.equal((await c.load()).n, S.doc().n); },
  'aynı anda iki kontrol: biri sayılır (kalıcı)': async () => { const a = await start(), b = await server(); clock.now += 15 * MIN; const x = await a.load(), y = await b.load(); x.n = 10; x.lastTick = clock.now; y.n = 20; y.lastTick = clock.now + 5000; S.f.kvSetFail = 1; assert.equal((await a.save(x)).ok, true); const r = await b.save(y); assert.equal(r.ok, false); assert.equal(r.doc.n, 10); assert.equal(S.doc().n, 10); },
  'aynı anda iki kontrol: biri sayılır (önbellek)': async () => { const a = await start(), b = await server(); clock.now += 15 * MIN; const x = await a.load(), y = await b.load(); x.n = 10; x.lastTick = clock.now; y.n = 20; y.lastTick = clock.now + 5000; await a.save(x, false); const r = await b.save(y); assert.equal(r.ok, false); assert.equal(r.doc.n, 10); const c = await server(); assert.equal((await c.load()).n, 10); },
  'yanlış "bulunamadı" cevabı hesabı sıfırlamaz': async () => { const a = await start(); await step(a, true); S.kv.clear(); S.f.get404 = 1; const b = await server(); assert.equal((await b.load())?.n, 1); },
  'uzun süren "bulunamadı": önbellekten devam, sonra üstüne doğru yazar': async () => { const a = await start(); await step(a, false); S.f.get404 = 3; const b = await server(), d = await b.load(); assert.equal(d?.n, 1); d.n++; d.lastTick = clock.now; assert.equal((await b.save(d)).lasting, true); assert.equal(S.doc().n, 2); },
  'kopya da önbellek de yoksa yedekten devam': async () => { const a = await start(); await step(a, true); S.kv.clear(); S.files.delete('botbrain/state-v1.json'); const b = await server(); const d = await b.load(); assert.ok(d, 'yeni hesap açılacaktı'); assert.equal(d.n, 0); clock.now += MIN; d.lastTick = clock.now; assert.equal((await b.save(d)).lasting, true); assert.equal(S.doc().n, 0); },
  'yedekten devam ederken asıl kayıt geri gelirse asıl kayıt kalır': async () => { const a = await start(); await step(a, true); await step(a, true); S.kv.clear(); S.f.get404 = 3; const b = await server(), d = await b.load(); assert.equal(d?.n, 0); d.lastTick = clock.now; const r = await b.save(d); assert.equal(r.ok, false); assert.equal(S.doc().n, 2); assert.equal(r.doc.n, 2); },
  'yeni hesap var olanın üstüne açılamaz': async () => { S = new Storage(); clock.now = T0; S.write('botbrain/state-v1.json', JSON.stringify(fresh(77))); S.f.get404 = 3; const a = await server(); assert.equal(await a.load(), null); await a.save(fresh(0)); assert.equal(S.doc().n, 77); },
  'depolama cevap vermezse önbellekle devam': async () => { const a = await start(); await step(a, false); S.f.getDown = 99; const b = await server(); assert.equal((await b.load()).n, 1); assert.equal((await b.read()).n, 1); },
  'depolama da önbellek de yoksa kontrol yapılmaz, yeni hesap açılmaz': async () => { const a = await start(); await step(a, true); S.kv.clear(); S.f.getDown = 99; const b = await server(); await assert.rejects(b.load()); S.f = {}; assert.equal((await b.load()).n, 1); },
  'bozuk sayı kaydedilmez': async () => { const a = await start(), d = await a.load(); d.balance = NaN; await assert.rejects(a.save(d)); d.balance = 5; d.positions = [{ coin: 'BTC', entry: 1, qty: 1, sl: undefined, r: 1, lastCheck: 1 }]; await assert.rejects(a.save(d)); assert.equal(S.doc().balance, 1000); },
  'yarım kalmış dosya: yedekten devam ve onarım': async () => { const a = await start(); await step(a, true); S.kv.clear(); S.write('botbrain/state-v1.json', '{"balance": 1001, "n": 1, "posi'); const b = await server(), d = await b.load(); assert.equal(d?.n, 0); clock.now += MIN; d.lastTick = clock.now; await b.save(d); assert.equal(S.doc().n, 0); },
  'bozuk dosya, yedek yok: üstüne yazılmaz': async () => { S = new Storage(); clock.now = T0; S.write('botbrain/state-v1.json', '{"balance": 10'); const a = await server(); await assert.rejects(a.load()); assert.equal(S.files.get('botbrain/state-v1.json').text, '{"balance": 10'); },
  'kalıcı yazma başarısız: sonuç önbellekte, sonraki kontrol yeniden dener': async () => { const a = await start(); S.f.putDown = 99; clock.now += 15 * MIN; const t = clock.now, d = await a.load(); d.n = 5; d.lastTick = clock.now; const old = d.persistedAt, r = await a.save(d); assert.equal(r.lasting, false); assert.equal(r.doc.persistedAt, old); assert.ok(clock.now - t < 60e3, `kontrol ${Math.round((clock.now - t) / 1000)} sn bekledi`); S.f = {}; const b = await server(); await step(b, true); assert.equal(S.doc().n, 6); },
  'cevap vermeyen yazma kontrolü kilitlemez': async () => { const a = await start(); S.f.putHang = 9; const t = clock.now, d = await a.load(); d.n = 5; d.lastTick = clock.now + 1; const r = await a.save(d); assert.equal(r.lasting, false); assert.ok(clock.now - t < 60e3); },
  'cevap vermeyen okuma kontrolü kilitlemez': async () => { const a = await start(); await step(a, false); S.f.getHang = 9; const t = clock.now, b = await server(); assert.equal((await b.load()).n, 1); assert.ok(clock.now - t < 90e3); },
  'yazma ulaştı ama cevabı kayboldu: kendi yazdığımızı tanırız': async () => { const a = await start(); S.f.putLost = 1; const r = await step(a, true); assert.equal(r.ok, true); assert.equal(r.lasting, true); assert.equal(S.doc().n, 1); assert.equal((await step(a, true)).ok, true); assert.equal(S.doc().n, 2); },
  'zayıf etiket (W/) sorun olmaz': async () => { const a = await start(); S.f.weakTags = 1e9; const b = await server(); await step(b, true); assert.equal(S.ops.refused, 0); await step(a, true); assert.equal(S.doc().n, 2); assert.equal(S.ops.refused, 0); },
  'etiketler hiç tutmazsa da kayıt sürer, fazla yazma bir kez olur': async () => { const a = await start(); S.f.tagsDiffer = 1; for (let i = 0; i < 6; i++) await step(i % 2 ? a : await server(), true); assert.equal(S.doc().n, 6); assert.ok(S.ops.refused <= 2, `${S.ops.refused} reddedilen yazma`); },
  'önbellek çalışmasa da kayıt sürer': async () => { const a = await start(); S.f.kvDown = 1e9; await step(a, true); const b = await server(); await step(b, true); assert.equal(S.doc().n, 2); },
  'önbellek cevap vermezse de kayıt sürer': async () => { const a = await start(); S.f.kvHang = 1e9; const t = clock.now; await step(a, true); assert.equal(S.doc().n, 1); assert.ok(clock.now - t < 16 * MIN); },
  'yazma sayacı gerçek yazmaları sayar, her gün bir yedek, 7 dosya': async () => { let a = await start(); for (let i = 0; i < 9 * 24; i++) { clock.now += 45 * MIN; if (i % 5 === 0) a = await server(); await step(a, i % 2 === 0); } assert.equal(S.doc().writes.n, S.ops.put); const y = [...S.files.keys()].filter(k => k.includes('/yedek/')); assert.equal(y.length, 7); const newest = Math.max(...y.map(k => S.doc(k).lastTick)); assert.ok(clock.now - newest < DAY + HOUR); },
  'yeni ay: sayaç sıfırdan': async () => { const a = await start(); clock.now = Date.UTC(2027, 0, 1, 0, 1); await step(a, true); assert.deepEqual([S.doc().writes.m, S.doc().writes.n], ['2027-01', 2]); },
};

let bad = 0; const only = process.argv[2];
for (const [name, fn] of Object.entries(tests)) {
  if (only && !name.includes(only)) continue;
  quiet.length = 0;
  try { await fn(); if (process.env.V) console.log(`  tamam  ${name}`); }
  catch (e) { bad++; console.log(`  HATA   ${name}: ${String(e.message).split('\n').filter(Boolean).slice(0, 3).join(' ')}${only ? '\n' + e.stack + '\n' + quiet.join('\n') : ''}`); }
}
console.log(`depo: ${Object.keys(tests).length} durum, ${bad} hata`);
process.exit(bad ? 1 : 0);
