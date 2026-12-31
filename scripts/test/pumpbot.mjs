// The pump.fun bot round the clock: its record on the server (lib/pumpbot.js), the address the page asks (api/pumpbot.js) and the look after the main bot's
// check (api/cron.js). The real storage code runs on the made-up storage of depolama.mjs; /api/pump is a stand-in here and in the last cases the real Python
// function behind a pipe (pumpbot/tests/sunucu.py), with a made-up market of its own.
// Run: node scripts/test/pumpbot.mjs [part of a case name]
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { clock, fakeTime, DAY, HOUR, MIN, run } from './piyasa.mjs';
import { instance, lib, Storage } from './depolama.mjs';

const T0 = Date.UTC(2026, 11, 20, 10, 4, 12), T1 = T0 + 4500 /* the very first look: asked three times, with pauses, whether there really is no record */, ROOT = join(lib, '..'), PATH = 'botbrain/pump-v1.json', URL_ = 'https://bot-brain-ruby.vercel.app/api/pump'; await import('@vercel/functions'); await import('@vercel/blob'); fakeTime(T0);      // loaded beforehand: reading them from the disk takes real time, and the made-up clock runs on meanwhile
const said = []; for (const k of ['log', 'warn', 'error']) { const real = console[k]; console[k] = (...a) => { const m = a.map(String).join(' '); if (/^\s*(HATA|tamam) |durum, \d+ hata/.test(m)) real(m); else said.push(m); }; }

// ---- the stand-in: gives back the state one look later. how: what goes wrong next (a list of functions of the good answer), or `hang`
let S, bot;
class Bot {
  constructor() { this.asked = []; this.how = []; this.again = false; }
  next(st) {
    const now = clock.now / 1000, s = st ? structuredClone(st) : { v: 1, start: 15, started: now, cash: 15, positions: [], closed: [], log: [], seen: { x: now }, ticks: 0, acc: { n: 1, trades: 0, since: now, before: 0 }, old: [], curve: [], tot: { n: 0, w: 0, sum: 0, pnl: 0, best: null, worst: null, g: {} }, obs: { t: 1, open: [[1, 'mint']], done: [], n: 0, sum: {} } };
    s.ticks++; s.last = Math.round(now);
    return { state: s, view: { t: Math.round(now), stats: { equity: s.cash, gap: 0 }, errors: [], again: this.again, cands: [] } };
  }
  async fetch(init) {
    const { state } = JSON.parse(gunzipSync(init.body)), f = this.how.shift(), good = this.next(state); this.asked.push({ t: clock.now, state });
    if (f === 'hang') return new Promise((_, no) => { init.signal.hang?.(); init.signal.addEventListener('abort', () => no(init.signal.reason)); });
    if (f === 'forever') return new Promise(() => {});
    const a = f ? await f(good) : good;
    return a instanceof Response ? a : new Response(JSON.stringify(a), { status: 200 });
  }
}
globalThis.fetch = (u, i) => (S.owns(String(u)) ? S.fetch(u, i) : String(u) === URL_ ? bot.fetch(i) : Promise.reject(new Error('yalnız depolama ve pump var: ' + u)));
const begin = () => { S = new Storage(); bot = new Bot(); clock.now = T0; said.length = 0; return instance('pumpbot.js'); };
const doc = () => S.doc(PATH), later = ms => { clock.now += ms; }, server = () => instance('pumpbot.js');
const PUTS = () => S.ops.put;

// ---- api/cron.js with stand-ins for the main bot and the options books; everything else is real
const STUB = {}; globalThis.STUB = STUB;
const virtual = { '../lib/engine.js': 'export const runTick = (...a) => globalThis.STUB.main(...a);', '../lib/optbook.js': 'export const runOptions = (...a) => globalThis.STUB.options(...a);', '../lib/store.js': "export const stateSource = () => 'cache';" };
registerHooks({ resolve: (spec, ctx, next) => (ctx.parentURL?.includes('/api/cron.js') && virtual[spec] ? { url: 'data:text/javascript,' + encodeURIComponent(virtual[spec]), format: 'module', shortCircuit: true } : next(spec, ctx)) });
let count = 1e6; const api = file => import(`${pathToFileURL(join(ROOT, 'api', file)).href}?inst=${++count}`);      // far from the numbers of instance(): the same number is the same server
async function check({ main = async () => ({ positions: [], persistedAt: 1, lastTick: 2 }), options = async () => ({}), late = 792 } = {}) {
  const order = []; STUB.main = async (...a) => { order.push('ana'); return main(...a); }; STUB.options = async (...a) => { order.push('opsiyon'); return options(...a); };
  const was = bot.fetch.bind(bot); bot.fetch = i => { order.push('pump'); return was(i); };
  const head = { 'ce-specversion': '1.0', 'ce-id': 'evt_1', 'ce-source': '/schedules/x', 'ce-type': 'com.vercel.schedule.v1beta', 'vercel-schedule-execution-id': 'x' }, { POST } = await api('cron.js'), S_ = await import('@vercel/schedules');
  Object.assign(head, { [S_.CLOUD_EVENT_SPEC_VERSION_HEADER]: '1.0', [S_.CLOUD_EVENT_ID_HEADER]: 'exec_1', [S_.CLOUD_EVENT_SOURCE_HEADER]: '/schedules', [S_.CLOUD_EVENT_TYPE_HEADER]: S_.SCHEDULE_CLOUD_EVENT_TYPE, [S_.SCHEDULE_ID_HEADER]: 'sch_1', [S_.SCHEDULE_NAME_HEADER]: 'bot-check', [S_.SCHEDULE_NAMESPACE_HEADER]: 'default', [S_.SCHEDULE_SOURCE_HEADER]: 'static', [S_.SCHEDULE_EXPRESSION_HEADER]: '6,21,36,51 * * * *', [S_.SCHEDULE_SCHEDULED_AT_HEADER]: new Date(clock.now - late * 1000).toISOString() });
  const t = clock.now, r = await POST(new Request('https://x/', { method: 'POST', headers: head, body: JSON.stringify({ scheduleId: 'sch_1', executionId: 'exec_1', name: 'bot-check', namespace: 'default', scheduledAt: new Date(clock.now - late * 1000).toISOString(), source: 'static', expression: '6,21,36,51 * * * *' }) }));
  return { status: r.status, text: await r.text(), order, took: clock.now - t };
}

// ---- the real Python function on a pipe
const python = ['python3', 'python3.14', 'python3.13', 'python3.12', 'python3.11'].find(p => spawnSync(p, ['-c', 'import sys; sys.exit(sys.version_info < (3, 10))']).status === 0);
async function real(seed, days, quiet = 0) {
  const p = spawn(python, ['-B', '-m', 'pumpbot.tests.sunucu', String(seed), String(days), String(quiet)], { cwd: ROOT, stdio: ['pipe', 'pipe', 'inherit'] }), lines = createInterface({ input: p.stdout })[Symbol.asyncIterator]();
  bot.fetch = async init => {
    bot.asked.push({ t: clock.now, state: JSON.parse(gunzipSync(init.body)).state }); const f = bot.how.shift(); if (f === 'hang') return new Bot().fetch.call({ how: ['hang'], asked: [], next: () => 0 }, init); if (f) return f();
    p.stdin.write(JSON.stringify({ now: clock.now / 1000, method: 'POST', path: '/api/pump', headers: { ...init.headers, 'Accept-Encoding': 'gzip, deflate, br' }, body: Buffer.from(init.body).toString('base64') }) + '\n');
    const { value } = await clock.hold(lines.next()), a = JSON.parse(value), body = Buffer.from(a.body, 'base64');
    return new Response(a.headers['Content-Encoding'] === 'gzip' ? gunzipSync(body) : body, { status: a.status });
  };
  return () => { p.stdin.end(); };
}

const tests = {
  'ilk bakış hesabı açar, sonraki kaldığı yerden sürer': async () => {
    const a = await begin(), d = await a.pumpLook(); assert.deepEqual([bot.asked[0].state, d.st.ticks, d.t, doc().st.ticks, doc().persistedAt], [null, 1, T1, 1, T1]);
    later(15 * MIN); await (await server()).pumpLook(); assert.deepEqual(bot.asked[1].state, d.st); assert.equal((await (await server()).readPump()).st.ticks, 2); },
  'her bakış ortak belleğe, 8 saatte bir kalıcı kopyaya': async () => {
    await begin(); let puts = 0; const at = [];
    for (let i = 0; i < 4 * 24; i++) { const n = PUTS(); await (await server()).pumpLook(); if (PUTS() > n) at.push(i); puts += PUTS() - n; assert.equal((await (await server()).readPump()).st.ticks, i + 1); later(15 * MIN); }
    assert.deepEqual([at, puts, doc().writes], [[0, 32, 64], 4, { m: '2026-12', n: 4 }], 'dört yazma: üç kopya ve bir yedek'); assert.equal(doc().st.ticks, 65); assert.ok(S.ops.get <= 12, `${S.ops.get} kalıcı okuma`); },
  'cevap gelmez ya da bozuksa kayıt olduğu gibi kalır, sonraki bakış sürdürür': async () => {
    const a = await begin(); await a.pumpLook(); const bad = [
      ['hang', /^55 saniyede cevap gelmedi$/], [() => { throw new TypeError('fetch failed'); }, /^fetch failed$/], [() => new Response('<h1>', { status: 502 }), /^HTTP 502$/], [() => new Response('<h1>'), /^HTTP 200, okunamayan cevap$/], [() => new Response('{"error":"geçersiz JSON"}', { status: 400 }), /^HTTP 400: geçersiz JSON$/],
      [g => ({ state: g.state, view: { errors: ['tur hatası: KeyError: x'] } }), /^tur hatası: KeyError: x$/], [() => ({}), /^boş cevap$/], [g => ({ view: g.view }), /^boş cevap$/], [g => ({ state: g.state }), /^boş cevap$/], [() => null, /okunamayan/],
      [g => (g.state.ticks++, g), /^kaydın devamı değil \(tur 1 → 3\)$/], [g => (g.state.ticks--, g), /kaydın devamı değil/], [g => (g.state.started++, g), /kaydın devamı değil/],
      ...[g => { g.state.cash = null; }, g => { g.state.cash = -5; }, g => { g.state.tot.pnl = 'x'; }, g => { delete g.state.acc; }, g => { g.state.closed = null; }, g => { g.state.positions = [{ id: 1, opened: 1, looked: 1, entry: 1, tokens: 0, cost: 1, got: 0, last_px: 1 }]; },
        g => { g.state.positions = [{ id: 1, opened: 1, looked: 1, entry: 1, tokens: 1, cost: 1, got: 0 }]; }, g => { g.state.closed = [{ id: 1, closed: 1, cost: 1, got: 1, pnl: null, mult: 1 }]; }, g => { g.state.closed = [null]; }].map(f => [g => (f(g), g), /^bozuk sayı: /])];
    let n = 0; const first = structuredClone(doc().st), t1 = clock.now + 15 * MIN;
    for (const [f, why] of bad) { later(15 * MIN); bot.how = [f]; const d = await (await server()).pumpLook(); n++; assert.match(d.fail.why, why); assert.deepEqual([d.fail.n, d.fail.t, d.st, d.view.t], [n, t1, first, Math.round(T1 / 1000)], String(f)); assert.deepEqual((await (await server()).readPump()).fail, d.fail); }
    assert.equal(said.filter(m => m.startsWith('[pump] look failed: ')).length, n); assert.equal(n, 22);
    later(15 * MIN); const d = await (await server()).pumpLook(); assert.deepEqual([d.st.ticks, d.fail, bot.asked.at(-1).state], [2, undefined, first]); },
  'hiç bakış yapılamadıysa kayıt açılmaz': async () => {
    const a = await begin(); bot.how = ['hang']; const d = await a.pumpLook(); assert.deepEqual([d.st, d.fail.n, doc(), S.kv.size], [undefined, 1, null, 0]); const x = a.pumpAnswer(d); assert.deepEqual([x.st, x.view, x.fail.n, x.page.n], [null, null, 1, 0]);
    assert.deepEqual(await a.readPump(), null); const e = a.pumpAnswer(null); assert.deepEqual([e.st, e.view, e.t, e.page], [null, null, null, { m: null, n: 0, most: 12000 }]); },
  'açık sayfa: 25 saniyeden sık bakmaz, ayda 12.000 bakıştan sonra yalnız kontrol bakar': async () => {
    const a = await begin(); await a.pumpLook(); const n = async (page, ms) => { later(ms); const k = bot.asked.length; const d = await (await server()).pumpLook({ page }); return [bot.asked.length - k, d.page.n]; };
    assert.deepEqual(await n(true, 24999), [0, 0]); assert.deepEqual(await n(true, 1), [1, 1]); assert.deepEqual(await n(true, 25000), [1, 2]); assert.deepEqual(await n(false, 14999), [0, 2]); assert.deepEqual(await n(false, 1), [1, 2]);
    assert.equal(a.PUMP.pageTurns, 12000); bot.how = [g => g]; later(MIN); const d = await (await server()).pumpLook({ page: true }); d.page.n = 11999; d.t = clock.now += MIN; const B = await server(); await B.pumpLook(); S.kv.clear(); S.write(PATH, JSON.stringify({ ...doc(), ...d, wid: 'el', persistedAt: clock.now }));
    assert.deepEqual(await n(true, MIN), [1, 12000]); assert.deepEqual(await n(true, MIN), [0, 12000]); assert.deepEqual(await n(true, 15 * MIN), [0, 12000]); assert.deepEqual(await n(false, 1), [1, 12000], 'kontrolün bakışı sürer');
    clock.now = Date.UTC(2027, 0, 1, 0, 0, 30); assert.deepEqual(await n(true, 0), [1, 1], 'yeni ay'); assert.equal((await (await server()).readPump()).page.m, '2027-01'); },
  'başarısız bakış da sayılır: sayfa cevap vermeyen sunucuyu art arda yormaz': async () => {
    const a = await begin(); await a.pumpLook(); later(MIN); bot.how = [() => new Response('', { status: 500 })]; await (await server()).pumpLook({ page: true }); later(10e3); const k = bot.asked.length, d = await (await server()).pumpLook({ page: true }); assert.deepEqual([bot.asked.length, d.page.n, d.fail.n], [k, 1, 1]); },
  'aynı anda iki bakış: biri sayılır': async () => {
    const a = await begin(); await a.pumpLook(); later(MIN); const k = bot.asked.length, [x, y] = await Promise.all([a.pumpLook({ page: true }), a.pumpLook()]); assert.deepEqual([bot.asked.length - k, x.st.ticks, y.st.ticks], [1, 2, 2]);
    later(MIN); const b = await server(), c = await server(); let open; bot.how = [g => new Promise(r => { open = () => r(g); })]; const slow = b.pumpLook(); while (!open) await new Promise(r => setImmediate(r)); clock.now += 1000; const fast = await c.pumpLook({ page: true }); open(); const s = await slow;
    assert.deepEqual([fast.st.ticks, s.st.ticks, s.t, (await (await server()).readPump()).t], [3, 3, fast.t, fast.t], 'yavaş kalan, ötekinin sonucunu görür'); assert.ok(said.some(m => m.includes('is dropped'))); },
  'iki hesap aynı anda açılamaz': async () => {
    const a = await begin(), b = await server(); let open; bot.how = [g => new Promise(r => { open = () => r(g); })]; const slow = a.pumpLook(); while (!open) await new Promise(r => setImmediate(r)); clock.now += 2000; const d = await b.pumpLook(); open(); const s = await slow; assert.equal(s.st.started, d.st.started); assert.equal(doc().st.started, d.st.started); },
  'kaynak meşgulse 20 saniye sonra ikinci bakış, başka zaman yok': async () => {
    const n = async (set, opt, was = false) => { const a = await begin(); bot.again = was; await a.pumpLook(); later(15 * MIN); set(); const k = bot.asked.length, t = clock.now; await a.pumpCheck(opt); return [bot.asked.length - k, Math.round((clock.now - t) / 1000)]; };
    assert.deepEqual(await n(() => { bot.again = true; }), [2, 20]); assert.deepEqual(await n(() => {}), [1, 0]); assert.deepEqual(await n(() => { bot.again = true; bot.how = [() => new Response('', { status: 500 })]; }, {}, true), [1, 0], 'cevap vermeyen sunucuya hemen yeniden sorulmaz');
    assert.deepEqual(await n(() => { bot.again = true; }, { limit: 29e3 }), [1, 0], 'süre yetmiyorsa ikinci bakış yok'); assert.deepEqual(await n(() => { bot.how = ['hang']; }), [1, 55]); assert.deepEqual(await n(() => { bot.how = ['hang']; }, { limit: 30e3 }), [1, 30], 'bakış, kalan süreden uzun sürmez');
    assert.deepEqual(await n(() => { bot.again = true; bot.how = [null, 'hang']; }), [2, 75]); },
  'fiyat alınamayan bakış son sonucu silmez': async () => {
    const a = await begin(); await a.pumpLook(); later(15 * MIN); bot.how = [g => ({ state: g.state, view: { t: g.view.t, scout: {}, cands: [], errors: ['SOL fiyatı alınamadı'], again: true } })]; const d = await a.pumpLook();
    assert.deepEqual([d.st.ticks, d.view.t, d.view.stats.equity, d.view.errors, d.view.again, d.fail], [2, Math.round(T1 / 1000), 15, ['SOL fiyatı alınamadı'], true, undefined]); },
  'kayıt okunamıyorsa bakış yok, yeni hesap açılmaz': async () => {
    const a = await begin(); await a.pumpLook(); later(9 * HOUR); await (await server()).pumpLook(); later(MIN); S.kv.clear(); S.f.getDown = 99; const k = bot.asked.length; await assert.rejects((await server()).pumpLook()); await assert.rejects((await server()).pumpCheck()); assert.equal(bot.asked.length, k); S.f = {};
    const d = await (await server()).pumpLook(); assert.equal(d.st.ticks, 3); S.kv.clear(); S.write(PATH, JSON.stringify({ ...doc(), st: { ...doc().st, cash: null } })); later(MIN); const e = await (await server()).pumpLook(); assert.deepEqual([e.fail, e.st.cash, e.st.started, e.st.ticks], [undefined, 15, d.st.started, 2], 'bozuk kopya yerine yedek'); },
  'para tutmuyorsa günlüğe yazılır': async () => {
    const a = await begin(); bot.how = [g => (g.view.stats.gap = 0.02, g)]; await a.pumpLook(); assert.ok(said.some(m => m === '[pump] the money does not add up: 0.02 $')); said.length = 0; later(MIN); bot.how = [g => (g.view.stats.gap = 0.009, g)]; await a.pumpLook(); assert.deepEqual(said, []); },

  'sayfanın adresi: kayıt, bakış, hata': async () => {
    await begin(); const { GET } = await api('pumpbot.js'), ask = async q => { const r = await GET(new Request('https://x/api/pumpbot' + q)); return { code: r.status, cc: r.headers.get('cache-control'), d: await r.json() }; };
    let r = await ask(''); assert.deepEqual([r.code, r.cc, r.d.st, r.d.view, bot.asked.length], [200, 'public, s-maxage=20', null, null, 0], 'bakmadan okur');
    r = await ask('?tur=1'); assert.deepEqual([r.code, r.d.st.ticks, r.d.t, r.d.now, r.d.page.n, r.d.view.stats.equity, bot.asked.length, 'seen' in r.d.st, 'wid' in r.d], [200, 1, T1, T1, 1, 15, 1, false, false]);
    assert.equal('obs' in r.d.st, false, 'gözlem defterinin satırları yalnız istenince'); r = await ask('?tam=1'); assert.deepEqual([r.d.st.obs, 'seen' in r.d.st, r.d.st.ticks, bot.asked.length], [{ t: 1, open: [[1, 'mint']], done: [], n: 0, sum: {} }, false, 1, 1]);
    later(20e3); r = await ask('?tur=1'); assert.deepEqual([r.d.st.ticks, r.d.now - r.d.t], [1, 20e3]); later(5e3); r = await ask('?tur=1&r=5'); assert.equal(r.d.st.ticks, 2); later(60e3); for (const q of ['', '?tam=1', '?r=5', '?turu=1']) { r = await ask(q); assert.deepEqual([r.d.st.ticks, bot.asked.length], [2, 2], `${q}: yalnız okur`); }
    S.f.getDown = 99; S.kv.clear(); later(HOUR); const { GET: other } = await api('pumpbot.js'), e = await other(new Request('https://x/api/pumpbot?tur=1')); assert.deepEqual([e.status, e.headers.get('cache-control'), Object.keys(await e.json())], [502, 'no-store', ['error']]); },

  'kontrol: önce ana bot, sonra opsiyon, en son pump': async () => {
    await begin(); let r = await check(); assert.deepEqual([r.status, r.order, doc()?.st.ticks], [200, ['ana', 'opsiyon', 'pump'], 1], `${r.text} ${r.took} ms ${said.join(' | ')}`); assert.ok(said.some(m => m.startsWith('[cron] run exec_1 · 792s late · checked')), said.join('\n'));
    later(15 * MIN); r = await check({ main: async () => null }); assert.deepEqual([r.status, r.order], [200, ['ana', 'opsiyon', 'pump']]); later(15 * MIN); r = await check({ options: async () => { throw new Error('opsiyon bozuk'); } }); assert.deepEqual([r.status, r.order], [200, ['ana', 'opsiyon', 'pump']]);
    r = await check({ late: 1201 }); assert.deepEqual([r.status, r.order], [200, []], 'çok geç kalan çağrı'); },
  'kontrol: pump takılır, cevap vermez ya da kaydı okunamazsa ana bot etkilenmez': async () => {
    await begin(); await check(); const n = async (set, opt) => { later(15 * MIN); set(); said.length = 0; return check(opt); };
    let r = await n(() => { bot.how = [() => new Response('', { status: 500 })]; }); assert.deepEqual([r.status, r.took], [200, 0], `${r.took} ms ${said.join(' | ')}`); assert.ok(said.includes('[pump] look failed: HTTP 500'));
    r = await n(() => { bot.how = ['hang']; }); assert.deepEqual([r.status, r.took], [200, 55e3]);
    r = await n(() => { bot.how = ['forever']; }); assert.deepEqual([r.status, r.took], [200, 150e3], 'hiç bitmeyen istek: sunucunun 300 saniyelik sınırından çok önce bırakılır'); assert.ok(said.includes('[pump] failed: no end after 150 seconds'));
    r = await n(() => { S.f.getDown = 99; S.kv.clear(); }); assert.deepEqual([r.status, r.order], [200, ['ana', 'opsiyon']]); assert.ok(said.some(m => m.startsWith('[pump] failed: '))); S.f = {};
    r = await n(() => {}, { main: async () => { clock.now += 119e3; return null; } }); assert.deepEqual(r.order, ['ana', 'opsiyon', 'pump']); r = await n(() => {}, { main: async () => { clock.now += 120e3; return null; } }); assert.deepEqual(r.order, ['ana', 'opsiyon'], 'yavaş kontrolde pump beklemez'); assert.ok(said.includes('[pump] no look: the check took too long')); },
  'süreler sunucunun sınırına sığar': async () => {
    const { PUMP } = await begin(), v = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8')).functions, cron = readFileSync(join(ROOT, 'api/cron.js'), 'utf8'), { config } = await api('pumpbot.js'), py = readFileSync(join(ROOT, 'pumpbot/config.py'), 'utf8'), n = k => +py.match(new RegExp(`^${k} = (\\d+)`, 'm'))[1];
    assert.ok(cron.includes('Date.now() - t0 < 120e3') && cron.includes('PUMP.limit + 30e3')); assert.ok(120 + PUMP.limit / 1e3 + 30 <= v['api/cron.js'].maxDuration - 20); assert.ok(PUMP.timeout / 1e3 < v['api/pump.py'].maxDuration && PUMP.timeout / 1e3 < config.maxDuration); assert.ok(n('TICK_BUDGET_S') + 2 * n('HTTP_TIMEOUT_S') < PUMP.timeout / 1e3); assert.ok(PUMP.pageGap / 1e3 < 30 && PUMP.pageGap / 1e3 > 20); },
};

if (python) Object.assign(tests, {
  'gerçek Python botuyla iki gün: her 15 dakikada bir bakış, para ve sıra tutuyor': async () => {
    const m0 = Date.UTC(2027, 0, 15); await begin(); clock.now = m0; const end = await real(5, 2), a = await server(); let trades = 0, moved = 0, seen = 0, size = 0;
    for (let t = m0 + 252e3; t < m0 + 2 * DAY; t += 15 * MIN) {
      clock.now = t; const before = bot.asked.length, d = await (await server()).pumpCheck(); moved += bot.asked.length - before; assert.equal(d.fail, undefined, d.fail?.why); assert.deepEqual(a.broken(d), []); assert.equal(d.st.ticks, bot.asked.length); assert.ok(Math.abs(d.view.stats.gap) < 0.01, `${d.view.stats.gap}`); assert.equal(d.view.broke, undefined); assert.equal(d.view.watch.error, undefined); assert.ok(d.view.watch.n >= seen); seen = d.view.watch.n; size = Math.max(size, gzipSync(JSON.stringify(d)).length);
      const s = d.st, paid = s.positions.reduce((x, p) => x + p.cost - p.got, 0); assert.ok(Math.abs(s.cash + paid - s.start + s.acc.before - s.tot.pnl) < 0.01); assert.ok(s.tot.n >= trades); trades = s.tot.n; assert.equal(bot.asked.at(-1).state?.ticks ?? 0, s.ticks - 1); }
    end(); assert.ok(seen > 100, `${seen} coin izlendi`); assert.ok(size < 40e3, `kayıt sıkıştırılmış ${size} bayt`); assert.ok(trades > 40, `${trades} işlem`); assert.ok(moved >= 192 && moved < 230, `${moved} bakış`); assert.equal(said.filter(m => m.startsWith('[pump]')).length, 0, said.join('\n')); assert.ok(doc().writes.n >= 6 && doc().writes.n <= 8, `${doc().writes.n} kalıcı yazma`); },
  'gerçek Python botuyla: açık sayfa, düşen sunucu, silinen bellek, yarım kalan bakışlar': async () => {
    const m0 = Date.UTC(2027, 0, 15); await begin(); clock.now = m0; const end = await real(6, 2, 0.3); let n = 0, fails = 0, page = 0, wiped = 0, last = null; const ids = new Set(), R = (s => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646)(77);
    for (let t = m0 + 252e3; t < m0 + 1.5 * DAY; t += 15 * MIN) {
      const step = async (at, look) => { clock.now = Math.max(clock.now + 1000, at); if (last && R() < 0.12) bot.how = [R() < 0.5 ? 'hang' : () => new Response('', { status: 502 })]; if (R() < 0.02) { wiped++; S.kv.clear(); } const d = await look(await server()); bot.how = []; n++; fails += !!d.fail; assert.ok(Math.abs(d.view?.stats?.gap || 0) < 0.01); assert.ok(!last || d.st.started === last.st.started); assert.ok(d.st.positions.length <= 3); for (const c of d.st.closed) ids.add(`${c.id} ${c.closed}`); last = d; };
      await step(t, m => m.pumpCheck()); if (t % (6 * HOUR) < 2 * HOUR) for (let i = 1; i < 12; i++) { page++; await step(t + i * 60e3, m => m.pumpLook({ page: true })); } }
    end(); assert.ok(fails > 20 && page > 300 && wiped > 5 && ids.size > 50, `${n} bakış, ${fails} başarısız, ${wiped} silinme, ${ids.size} işlem`); assert.ok(last.page.n <= page); assert.equal(said.filter(m => m.includes('does not add up')).length, 0); },
});
await run('pump kaydı', tests);
