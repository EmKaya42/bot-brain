// Runs the real engine for days on a made-up exchange (piyasa.mjs) and checks it after every single check, with rules written a second time here
// so that a mistake in the engine is not repeated by its own test:
//   · money: every change of the balance is explained by a closed (part of a) trade or by the basket
//   · every stop, half close, trailing stop and target is replayed minute by minute against the true price path
//   · every rule for entries, size, guard, basket and lab: kurallar.mjs
//   · limits: SHORT only, at most MAX_OPEN positions, one per coin, risk at the stop, notional, both basket sides
//   · a coin that leaves the exchange is closed after a day · an outage of 10 hours loses no stop · failing requests and stray prices break nothing
//   · no check lasts longer than the server allows (300 seconds), not even while the exchange takes requests and never answers them
//   · two coins of the basket jump by half in a few minutes: the emergency stop
//   · the bot's own self-check (lib/denetim.js) finds nothing to complain about, except the outage itself
//   · DEPO=1: the same with the live storage (depolama.mjs): every check on another server instance, and now and then one of the two copies
//     (Blob or cache) fails; no trade may be lost or doubled. A trade the Blob did not take is in the cache only: until it is written, at the next
//     check without a fault, the cache is not made to fail as well
//   · SINIR=1: with settings under which the limits are reached all the time (many more entries, 4 positions, guard at 1.7 risks, basket out of 25 coins, signals only in the 30 most traded ones)
// Run: [DEPO=1 | SINIR=1] node scripts/test/motor.mjs [days] [seed] · LIB=<another lib folder> tests other code · V=1 prints more
//      BAS=<yyyy-mm-dd> starts on another day (the turn of a year or a month)
//      KAYIT=<folder> writes what the panels get to see (first, fullest and last check) for sayfa.mjs
import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { clock, fakeTime, Market, MIN, HOUR, DAY, rng } from './piyasa.mjs';
import { kurallar } from './kurallar.mjs';

const days = +(process.argv[2] || 3), seed = +(process.argv[3] || 1), V = process.env.V === '1', tmp = process.env.TMPDIR || '/tmp';
const lib = resolve(process.env.LIB || join(import.meta.dirname, '../../lib')), FILE = join(tmp, `botbrain-motor-${process.pid}.json`);
const depo = process.env.DEPO === '1' ? await import('./depolama.mjs') : null, store = depo ? new depo.Storage() : null;
if (!depo) { process.env.LOCAL_STORE = '1'; process.env.LOCAL_STORE_FILE = FILE; }
const T0 = Date.parse((process.env.BAS || '2026-11-18') + 'T00:01:13Z'), realNow = Date.now.bind(Date), began = realNow();
const M = new Market({ t0: T0, coins: +(process.env.COINS || 40), days, seed });
fakeTime(T0); globalThis.fetch = depo ? (u, i) => (store.owns(String(u)) ? store.fetch(u, i) : M.fetch(u, i)) : M.fetch;
let { runTick } = depo ? {} : await import(pathToFileURL(join(lib, 'engine.js')).href);
// DEPO: a new server instance, or one of the last three with its old memory; one check in eight meets a fault of one of the two copies
const servers = [], R = rng(seed + 7), notes = {}; let lost = 0, owed = false;   // owed: the last trade is not in the lasting copy yet
async function serverFor(i) {
  if (!servers.length || R() < 0.6) { servers.unshift(await depo.instance('engine.js')); servers.length = Math.min(servers.length, 3); }
  store.f = {};
  if (i > 4 && R() < 0.125) {
    const [what, n] = [['get404', 1], ['getDown', 1], ['getHang', 1], ['putDown', 1], ['putDown', 99], ['putHang', 9], ['putLost', 1], ['kvDown', 9], ['kvHang', 9], ['kvSetFail', 1]][Math.floor(R() * 10)];
    if (owed && what.startsWith('kv')) notes.ertelenen = (notes.ertelenen || 0) + 1; else { store.f[what] = n; notes[what] = (notes[what] || 0) + 1; if (what.startsWith('kv')) lost = 1; }   // without its cache copy a check without a trade is lost: the lab's sums start over
  }
  return servers[Math.floor(R() * servers.length)].runTick;
}
{ const say = console.warn; console.warn = console.error = m => { if (V) say(String(m?.message || m).slice(0, 200)); }; }
const part = f => import(pathToFileURL(join(lib, f)).href), { CONFIG: C } = await part('config.js'), SINIR = process.env.SINIR === '1';
assert.ok(!(SINIR && depo), 'SINIR ve DEPO birlikte çalışmaz: her sunucu ayarları kendisi okur');
if (SINIR) { C.MAX_OPEN = 4; C.EQ_FILTER = { n: 5, open: 2 }; C.GIVEBACK = { pct: 1.7 * C.RISK, h: 6, risk: 0.5 }; C.TOP_VOL = 30; C.BASKET = { ...C.BASKET, n: 25 }; C.STRAT.roomR = 0; }

const faults = {}; let checks = 0;   // by kind; at most 40 of each are kept, so that one kind cannot hide another
const bad = (what, x = '') => { const l = (faults[what] ||= []); l.n = (l.n || 0) + 1; if (l.length < 40) l.push(`${new Date(clock.now).toISOString().slice(5, 16)} ${x}`); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
function numbers(x, path, out = []) {   // every number in the state must be a real number
  if (typeof x === 'number') { if (!Number.isFinite(x)) out.push(path); } else if (x && typeof x === 'object') for (const k in x) numbers(x[k], `${path}.${k}`, out);
  return out;
}

// The exit rules written a second time, straight from their description: stop first; at +1R half is sold and the stop goes to +0.2R; then the
// stop follows the best price at 1.5 ATR (moved only by more than 0.1R); target 3R. Walks the true 1-minute path from the entry on.
function replay(p, until) {
  const d = p.dir === 'LONG' ? 1 : -1, P = M.p[p.coin], S = C.STRAT, trail = C.MAIN_S?.trailAtr ?? S.trailAtr;
  let sl = p.entry - d * p.r, half = false, best = p.entry; const tp = p.entry + d * p.r * S.tpR, sales = [];
  for (let i = Math.ceil((p.openedAt - M.start) / MIN); M.start + i * MIN + MIN <= until; i++) {
    const up = d > 0 ? P.h[i] : P.l[i], dn = d > 0 ? P.l[i] : P.h[i], t = M.start + (i + 1) * MIN;
    if (d * (dn - sl) <= 0) return { t, px: sl, kind: 'stop', half, sales };
    if (d * (up - tp) >= 0) { if (!half) { half = true; sales.push([p.entry + d * p.r, 0.5]); } return { t, px: tp, kind: 'hedef', half, sales }; }   // +1R lies on the way to the target
    if (d * (up - best) > 0) best = up;
    if (!half && d * (up - (p.entry + d * p.r)) >= 0) { half = true; sales.push([p.entry + d * p.r, 0.5]); sl = p.entry + d * p.r * S.lockR; }
    if (half) { const x = best - d * p.atrS * trail; if (d * (x - sl) > 0 && Math.abs(x - sl) > 0.1 * p.r) sl = x; }
  }
  return { t: null, sl, half, sales };
}
const sell = (p, px, q, maker) => { const d = p.dir === 'LONG' ? 1 : -1, f = maker ? px : px * (1 - d * C.SLIP); return d * (f - p.entry) * q - q * p.entry * C.FEE - q * f * (maker ? C.MAKER_FEE : C.FEE); };   // the money of one sale
function pnlOf(p, r, exitPx, maker) {      // the money of a whole trade from its fills
  let left = p.qty0, sum = 0; for (const [px, f] of r.sales) { sum += sell(p, px, p.qty0 * f, true); left -= p.qty0 * f; }
  return sum + sell(p, exitPx, left, maker);
}
const K = kurallar({ M, C, bad, replay, sell, lib: { ...await part('indicators.js'), ...await part('strategy.js'), ...await part('lab.js') } });

const seenTrades = new Map(), firstSeen = new Map(), labSeen = new Map(); let prev = null, expected = null, sumClosed = 0, nClosed = 0, gone = null, goneAt = 0, goneLab = 0, outage = null, maxOpen = 0, entries = 0, errs = 0, longest = 0;
const why = {}, unread = new Map();
function inspect(st) {
  checks++;
  const eq = st.equity, b = st.basket, n = numbers(st, 'st');
  if (n.length) bad('sayı değil', n.slice(0, 3).join(', '));
  if (st.lastError) { errs++; if (!M.failShare) bad('kontrol hatası', st.lastError); }
  // how many checks in a row the candles of a position did not come. While requests fail that happens, at the first check after the outage, too; four times in a row would be a mistake
  for (const p of st.positions) unread.set(p.id, p.coin !== gone && st.lastTick - p.lastCheck > 3 * MIN ? (unread.get(p.id) || 0) + 1 : 0);
  // the bot's own self-check (lib/denetim.js) must stay silent, too: everything here is as it should be
  for (const x of st.audit?.now || []) {
    const c = x.match(/^(\S+): stop \d+ dakikadır kontrol edilemiyor$/)?.[1];   // true when the candles of that coin did not come at this check
    if (!(expected?.test(x) || (c && M.failShare && st.positions.some(p => p.coin === c && unread.get(p.id))))) bad('botun kendi denetimi', x);
  }
  // 1. money
  for (const c of st.closed) {
    const id = c.id; if (seenTrades.has(id)) continue;
    seenTrades.set(id, c); sumClosed += c.pnl; nClosed++;
    const w = c.why.split(' · ')[0]; why[w] = (why[w] || 0) + 1;
    // 2. exits against the true path
    if (/listeden kalkmış/.test(c.why)) {   // the coin left the exchange: closed after a day at its last price
      const d = c.dir === 'LONG' ? 1 : -1, r = replay(c, c.lastCheck), px = c.exit / (1 - d * C.SLIP), x = pnlOf(c, r, px, false);
      if (c.coin !== gone || clock.now - goneAt < 23.7 * HOUR) bad('coin listedeyken kapatıldı', c.id);
      // the last price it saw: that of the last check whose record survived (with failing storage up to an hour and a half before the coin left)
      const P = M.p[c.coin], i = Math.round((c.lastCheck - M.start) / MIN), lo = Math.min(...P.l.slice(i, i + 3)), hi = Math.max(...P.h.slice(i, i + 3)), late = (goneAt - c.lastCheck) / MIN;
      if (r.t || !near(x, c.pnl, 0.011) || px < lo * 0.9999 || px > hi * 1.0001 || late > (process.env.DEPO ? 95 : 3)) bad('listeden kalkan coin yanlış kapandı', `${c.id} bot ${c.pnl} @ ${px}, olması gereken ${x.toFixed(4)} @ ${lo} … ${hi}, son bakış ${late.toFixed(1)} dk önce ${r.kind || ''}`);
      continue;
    }
    const blind = K.known(c) < c.closedAt, r = replay(c, M.failShare ? K.known(c) : c.closedAt), byRule = /zarar durdur|stopu çalıştı|iz süren|kâr al/.test(c.why);
    if (blind && !M.failShare) bad('mumları okunmadan kapatıldı', `${c.id} ${c.why.slice(0, 30)} son okunan ${new Date(c.lastCheck).toISOString().slice(5, 16)}`);
    if (r.t && !(byRule && r.t === c.closedAt)) bad('stop/hedef kaçtı', `${c.id} ${c.dir}: gerçekte ${r.kind} ${new Date(r.t).toISOString().slice(5, 16)} @ ${r.px.toPrecision(6)}, bot ${c.why} ${new Date(c.closedAt).toISOString().slice(5, 16)}`);
    else if (byRule) {
      if (!r.t) bad('olmayan stop/hedef', `${c.id} ${c.why}`);
      else { const x = pnlOf(c, r, r.px, r.kind === 'hedef'); if (!near(x, c.pnl, 0.011)) bad('işlem sonucu yanlış', `${c.id} bot ${c.pnl}, olması gereken ${x.toFixed(4)}`); }
    } else {
      const px = c.exit / (1 - (c.dir === 'LONG' ? 1 : -1) * C.SLIP), x = pnlOf(c, r, px, false);
      if (!near(x, c.pnl, 0.011)) bad('işlem sonucu yanlış (sinyal/haber/koruma)', `${c.id} ${c.why.slice(0, 30)} bot ${c.pnl}, olması gereken ${x.toFixed(4)}`);
      if (!(c.coin === gone) && Math.abs(px / M.price(c.coin, c.closedAt) - 1) > 0.01) bad('çıkış fiyatı gerçekten uzak', `${c.id} ${px} / ${M.price(c.coin, c.closedAt)}`);
    }
  }
  const open = st.positions.reduce((a, p) => a + (p.realized || 0), 0), left = st.balance - C.START - (b?.net || 0) - sumClosed - open;
  if (!near(left, 0, 0.006 * nClosed + 0.001)) bad('bakiyede açıklanamayan para', left.toFixed(4));
  if (prev) for (const p of prev.positions) if (!st.positions.some(x => x.id === p.id) && !seenTrades.has(p.id)) bad('pozisyon kayboldu', p.id);
  if (!near(eq, st.balance + st.positions.reduce((a, p) => a + p.upnl, 0) + (b ? Object.values(b.pos).reduce((a, x) => a + x.q * (x.m - x.e), 0) : 0), 0.02)) bad('sermaye toplamı tutmuyor');
  // the same account at the true prices of that moment: a wrong price that got through anywhere shows up here
  if (!st.lastError) {
    const px = (c, m) => (c === gone ? m : M.price(c, st.lastTick)), dirOf = p => (p.dir === 'LONG' ? 1 : -1);
    const real = st.balance + st.positions.reduce((a, p) => a + dirOf(p) * (px(p.coin, p.mark) - p.entry) * p.qty, 0) + Object.entries(b?.pos || {}).reduce((a, [c, x]) => a + x.q * (px(c, x.m) - x.e), 0);
    if (!near(eq, real, 0.02 + 0.005 * st.positions.length + eq * 2e-5)) bad('sermaye gerçek fiyatlarla tutmuyor', `${eq} / ${real.toFixed(2)}`);
    for (const l of st.log) if (/acil stop/.test(l.msg) && l.t >= st.lastTick) {
      const x = prev?.basket?.[l.coin]; if (x && Math.sign(x.q) * (M.price(l.coin, st.lastTick) / x.ref - 1) > -C.BASKET.stop) bad('gereksiz acil stop', `${l.coin} ${l.msg}`);
    }
  }
  // 3. open positions
  maxOpen = Math.max(maxOpen, st.positions.length);
  if (st.positions.length > C.MAX_OPEN) bad('pozisyon sınırı aşıldı', st.positions.length);
  if (new Set(st.positions.map(p => p.coin)).size !== st.positions.length) bad('aynı coinde iki pozisyon');
  for (const p of st.positions) {
    const d = p.dir === 'LONG' ? 1 : -1;
    if (!firstSeen.has(p.id)) {
      firstSeen.set(p.id, clock.now); entries++;
      if (C.NO_LONG && p.dir === 'LONG') bad('LONG açıldı', p.id);
      const risk = p.r * p.qty0 / eq; if (risk > C.RISK * 1.002) bad('risk fazla', `${p.id} ${risk}`);
      if (p.notional > eq * C.MAX_LEV * 1.02) bad('pozisyon çok büyük', p.id);
      if (Math.abs(p.entry / (M.price(p.coin, p.openedAt) * (1 + d * C.SLIP)) - 1) > 0.006) bad('giriş fiyatı gerçekten uzak', `${p.id} ${p.entry} / ${M.price(p.coin, p.openedAt)}`);
      if (p.coin === gone) bad('listede olmayan coinde işlem', p.id);
    }
    if (p.coin === gone) { if (clock.now - goneAt > 25.5 * HOUR) bad('listeden kalkan coin hâlâ açık', p.id); continue; }
    const r = replay(p, Math.floor(clock.now / MIN) * MIN - 3 * MIN);   // the check read its candles a little before it finished
    if (r.t && r.t <= p.lastCheck) bad('stop/hedef görülmedi', `${p.id}: gerçekte ${r.kind} ${new Date(r.t).toISOString().slice(5, 16)}, kontrol ${new Date(p.lastCheck).toISOString().slice(5, 16)}`);
    if (unread.get(p.id) > (M.failShare ? 3 : 0)) bad('pozisyon kontrol edilmiyor', `${p.id} son ${new Date(p.lastCheck).toISOString().slice(5, 16)}`);
    if (!unread.get(p.id) && d * (p.mark - p.sl) < 0 && d * (M.price(p.coin) - p.sl) / p.r < -0.5) bad('stop çoktan geçilmiş', p.id);
  }
  // 4. basket
  if (b && Object.keys(b.pos).length) {
    let L = 0, S = 0; for (const [c, x] of Object.entries(b.pos)) { const v = c === gone ? 0 : x.q * x.ref; if (v > 0) L += v; else S -= v; }
    const side = C.BASKET.share / 2 * eq; if (L > side * 1.08 || S > side * 1.08) bad('sepet çok büyük', `${L.toFixed(1)} / ${S.toFixed(1)}`);
    if (!b.pos[gone] && !RUNS.some(r => r.done && !b.pos[r.done]) && Math.abs(L - S) > side * 0.12) bad('sepet dengesiz', `${L.toFixed(1)} / ${S.toFixed(1)}`);
    for (const c of Object.keys(b.pos)) if (c === gone && clock.now - goneAt > 25.5 * HOUR) bad('listeden kalkan coin sepette', c);
  }
  // 5. the lab's books: the balance follows from the closed trades and the parts already sold
  for (const [id, k] of Object.entries(st.lab.books)) {
    const s = labSeen.get(id) || { n: 0, sum: 0, ok: true, ids: new Set() }; labSeen.set(id, s);
    const fresh = k.closed.filter(c => !s.ids.has(c.coin + c.openedAt)); for (const c of fresh) { s.ids.add(c.coin + c.openedAt); s.sum += c.pnl; }
    if (fresh.length !== k.n - s.n) s.ok = false;   // more than 15 closed at once: the list does not show them all
    s.n = k.n;
    const x = k.balance - C.START - s.sum - k.positions.reduce((a, p) => a + p.realized, 0);
    if (lost) s.ok = false;
    if (s.ok && !near(x, 0, 0.006 * s.n + 0.001)) { bad('laboratuvar bakiyesi', `${id} ${x.toFixed(4)}`); s.ok = false; }
    if (k.balance <= 0) bad('laboratuvar bakiyesi eksi', id);
    if (new Set(k.positions.map(p => p.coin)).size !== k.positions.length) bad('laboratuvarda aynı coin iki kez', id);
    for (const p of k.positions) {
      if (p.coin === gone && clock.now - goneAt > 25.5 * HOUR) bad('listeden kalkan coin laboratuvarda açık', `${id} ${p.coin}`);
      if (p.coin !== gone && st.lastTick - p.lastCheck > 30 * MIN && !M.failShare && p.openedAt < st.lastTick) bad('laboratuvar pozisyonu kontrol edilmiyor', `${id} ${p.id}`);
    }
  }
  // 6. the curve on the panel runs forward in time
  for (let i = 1; i < st.curve.length; i++) if (st.curve[i][0] < st.curve[i - 1][0]) { bad('grafik zaman sırasında değil'); break; }
  K.check(st, { trades: seenTrades, total: sumClosed, first: !depo });
  prev = structuredClone({ positions: st.positions, ticks: st.ticks, lastTick: st.lastTick, basket: b?.pos || {}, basketTrades: b?.trades });
}

// DEPO: a check with a trade must be in the lasting copy at once, a quiet one only every 45 minutes (the free plan counts every write)
let wrote = 0; const saves = { işlemli: 0, sakin: 0, sonradan: 0 };
function writing(st) {
  if (!prev || st.lastTick === prev.lastTick) { wrote = store.doc()?.lastTick || 0; return; }
  const was = new Map(prev.positions.map(p => [p.id, p.qty])), fault = Object.keys(store.f).length > 0, due = owed, traded = st.positions.some(p => was.get(p.id) !== p.qty) || prev.positions.some(p => !st.positions.some(x => x.id === p.id)) || st.basket?.trades !== prev.basketTrades;
  const now = store.doc().lastTick === st.lastTick; owed = !now && (owed || traded); if (due && now) saves.sonradan++;
  if (fault) { wrote = store.doc().lastTick; return; }
  if (due && !now) bad('yazılamayan işlem sonraki kontrolde de yazılmadı');
  if (traded) { saves.işlemli++; if (!now) bad('işlem olan kontrol kalıcı yazılmadı'); }
  else if (!due && st.lastTick - wrote < 44 * MIN) { saves.sakin++; if (now && !st.log.some(l => l.t >= st.lastTick - 1000 && l.type === 'LESSON')) bad('sakin kontrol gereksiz yazıldı', `${Math.round((st.lastTick - wrote) / MIN)} dk sonra`); }
  wrote = store.doc().lastTick;
}

// samples for the page test: the more is going on, the better the sample
const { publicState } = process.env.KAYIT ? await part('engine.js') : {}; let fullest = 0;
const save = (name, st) => { if (publicState) writeFileSync(join(process.env.KAYIT, `ana_${name}.json`), JSON.stringify({ now: clock.now, state: publicState(st) })); };
function sample(st) {
  if (!publicState) return;
  const n = st.positions.length + 3 * st.positions.filter(p => p.partial).length + 2 * st.positions.filter(p => p.trail).length + (st.basket ? 5 : 0) + (st.news.length ? 1 : 0);
  if (!prev || prev.ticks <= 1) save('ilk', st); if (n > fullest) { fullest = n; save('dolu', st); } save('son', st);
}
const steps = days * 96, RUNS = [{ at: 0.3, sign: -1, pct: 0.6 }, { at: 0.6, sign: 1, pct: -0.45 }]; let i = 0;
while (i < steps) {
  clock.now = Math.max(clock.now + 1000, T0 + i * 15 * MIN + (i * 7919 % 600) * 1000);
  // the first quarter runs clean; then a coin that is held leaves the exchange, later a 10-hour outage, and requests fail in the last quarter
  if (depo) runTick = await serverFor(i);
  M.served = {}; const start = clock.now;
  const st = await runTick({ source: 'test' }), sec = (clock.now - start) / 1000; longest = Math.max(longest, sec); if (sec > 270) bad('kontrol sunucunun süresine sığmıyor', `${Math.round(sec)} sn`);
  if (!st) { bad('kontrol çalışmadı'); i++; continue; }
  if (depo) writing(st);
  inspect(st); sample(st);
  if (V && i % 24 === 0) console.log(new Date(clock.now).toISOString().slice(0, 16), 'sermaye', st.equity, 'açık', st.positions.length, 'kapanan', nClosed, 'sepet', Object.keys(st.basket?.pos || {}).length, st.basket?.net?.toFixed(2), st.lastError || '');
  if (!gone && i > steps * 0.2 && st.positions.length > 1) {
    const inLab = c => Object.values(st.lab.books).filter(b => b.positions.some(p => p.coin === c)).length;
    gone = st.positions.map(p => p.coin).sort((a, b) => inLab(b) - inLab(a))[0]; goneAt = clock.now; goneLab = inLab(gone); M.delist(gone);
    if (V) console.log(`  ${gone} listeden kalktı (${goneLab} laboratuvar defterinde de açık)`);
  }
  const last = i > steps * 0.8; expected = depo && last ? /^önceki kontrol|grafi|para akışı/ : depo ? /^önceki kontrol/ : last ? /grafi|para akışı/ : null;
  if (gone && !outage && clock.now - goneAt > 26 * HOUR && st.positions.length > 1) { outage = { open: st.positions.length, at: clock.now }; i += 40; expected = last ? /^önceki kontrol|grafi|para akışı/ : /^önceki kontrol/; if (V) console.log(`  10 saat kesinti, ${outage.open} açık pozisyon`); }
  // two coins of the basket run away: one it is SHORT rises by 60%, one it holds LONG falls by 45%
  const run = RUNS.find(r => !r.done && i >= steps * r.at);
  if (run && st.basket) {
    const { sign, pct } = run, c = Object.entries(st.basket.pos).filter(([c, x]) => Math.sign(x.q) === sign && c !== gone && c !== 'BTC').sort((a, b) => Math.abs(b[1].q * b[1].m) - Math.abs(a[1].q * a[1].m))[0]?.[0];
    if (c) { M.shock(c, pct, 25); run.done = c; if (V) console.log(`  ${c} ${pct * 100}%`); }
  }
  if (last) { M.failShare = 0.03; M.silent = [null, /market\/candles/, null, null, /rubik|funding-rate\?|binance/, null, null][i % 7]; }
  i++;
}
rmSync(FILE, { force: true });
if (Object.keys(M.pace.refused).length) bad('borsanın izin verdiğinden hızlı soruldu', JSON.stringify(M.pace.refused));
if (M.wrongPair) bad('balinalar yanlış çiftten soruldu', M.wrongPair);
console.log(`motor: ${checks} kontrol, ${days} gün, ${M.coins.length} coin · ${entries} giriş, ${nClosed} kapanış, en çok ${maxOpen} açık · ${Object.entries(why).map(([k, n]) => `${k} ${n}`).join(', ')} · listeden kalkan ${gone} (${goneLab} defterde) · kesintide ${outage?.open ?? '-'} açık · istek hatası olan kontrol ${errs} · en uzun kontrol ${Math.round(longest)} sn · cevapsız istek ${M.unanswered || 0} · sapan fiyat ${M.strays || 0} · ${((realNow() - began) / 1000).toFixed(1)} sn`);
if (depo) {
  const d = store.doc(), kept = prev.ticks / checks;
  console.log(`  depolama: ${servers.length ? 'sunucular değişerek' : ''} · kontrollerin %${(kept * 100).toFixed(0)}'i saklandı · ${store.ops.put} yazma, ${store.ops.get} okuma · hatalar ${Object.entries(notes).map(([k, n]) => `${k} ${n}`).join(', ')} · kopyalar ${JSON.stringify(d.io)}`);
  console.log(`  yazma: ${saves.işlemli} işlemli kontrol hemen kalıcı, ${saves.sakin} sakin kontrol yazılmadan geçti, ${saves.sonradan} kez yazılamayan işlem sonradan yazıldı`);
  if (kept < 0.9) bad('kontroller kayboluyor', kept.toFixed(2));
  if (store.ops.put > checks * 0.75) bad('çok fazla yazma', store.ops.put);
}
{ const { akis, elenen, ...n } = K.seen; console.log(`  kurallar: ${Object.entries(n).map(([k, x]) => `${k} ${x}`).join(', ')} · akış puanları ${JSON.stringify(akis)} · elenenler ${JSON.stringify(elenen)} · fırlayan ${RUNS.map(r => r.done || '-').join(', ')}`); }
for (const [k, l] of Object.entries(faults)) console.log(`  HATA ${l.n}× ${k}\n        ${l.slice(0, V ? 6 : 2).join('\n        ')}`);
assert.equal(Object.keys(faults).length, 0, 'motor testi geçmedi');
if (days >= 3) { assert.ok(nClosed >= 5, 'test hiçbir şey denemedi: çok az işlem'); assert.ok(gone && outage, 'listeden kalkma ya da kesinti denenmedi'); assert.ok(K.seen.emirDoldu && K.seen.emirPiyasa, `sepetin limit emirleri: ${K.seen.emirDoldu} doldu, ${K.seen.emirPiyasa} dolmadı`); if (depo) assert.ok(saves.işlemli > 5 && saves.sakin > 20, `yazma kuralı denenmedi: ${JSON.stringify(saves)}`); }
console.log('motor: tamam');
