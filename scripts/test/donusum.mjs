// Things that must not matter to the bot. The real engine runs for a day and a half on a made-up exchange, and then again on the same market with one
// thing changed that should make no difference: prices with other powers of ten, coins in another order or with other names, ten times the money, the
// same market a hundred days later, a new server for every check, one more coin that is far too small to trade. Every entry, exit, stop and the basket
// must come out the same. This finds mistakes without knowing what the right decision would have been: absolute prices or dollar amounts in a rule,
// rounding, the order or the name deciding a tie, dates, something kept in the memory of a server.
// usage: node scripts/test/donusum.mjs [part of a name] · V=1 also prints how much was compared
import { spawnSync } from 'node:child_process';
import { registerHooks } from 'node:module';
import { rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CORE, DAY, HOUR, MIN, Market, clock, fakeTime, rng, run } from './piyasa.mjs';

const CHECKS = 150, T0 = Date.UTC(2026, 10, 18, 0, 7);
if (process.argv[2] === '--kos') { await play(JSON.parse(process.argv[3])); process.exit(0); }

// ── one run: prints everything the bot did
async function play({ shift = 0, scale = {}, reverse, rename, extra, cold, seed = 5 }) {
  const lib = resolve(process.env.LIB || join(import.meta.dirname, '../../lib')), root = pathToFileURL(lib).href, FILE = join(process.env.TMPDIR || '/tmp', `botbrain-donusum-${process.pid}.json`);
  process.env.LOCAL_STORE = '1'; process.env.LOCAL_STORE_FILE = FILE;
  const M = new Market({ t0: T0 + shift, coins: 40, days: 2, seed, shift, scale });
  if (reverse) M.listing = [...M.coins].reverse();
  if (extra) {   // listed five days ago, traded for a fraction of what the bot asks for
    const p = M.p.ZZ05; M.coins.splice(12, 0, 'YENI'); M.p.YENI = { ...p, v: p.v.map(x => x / p.usd * 1.5e5), od: [], usd: 1.5e5 }; M.tfs.YENI = {}; M.born.YENI = T0 - 5 * DAY;
  }
  const flip = s => s.replace(/\bZZ(\d\d)\b/g, (_, n) => 'AB' + (99 - n)), back = s => s.replace(/\bAB(\d\d)\b/g, (_, n) => 'ZZ' + String(99 - n).padStart(2, '0'));   // the last in the alphabet becomes the first
  fakeTime(T0 + shift);
  globalThis.fetch = !rename ? M.fetch : async u => { const r = await M.fetch(back(String(u))); return { ok: r.ok, status: r.status, json: async () => JSON.parse(flip(JSON.stringify(await r.json()))), text: async () => flip(await r.text()) }; };
  registerHooks({ resolve(spec, ctx, next) { const r = next(spec, ctx), i = ctx.parentURL?.match(/\?inst=\d+/)?.[0]; return i && r.url.startsWith(root) && !r.url.includes('?') ? { ...r, url: r.url + i } : r; } });   // cold: the whole lib folder once more
  const engine = i => import(`${root}/engine.js?inst=${cold ? i : 0}`), { CONFIG: C } = await import(`${root}/config.js?inst=0`), S = C.START, name = c => (rename ? back(c) : c), k = c => 1 / (scale[name(c)] || 1);
  const at = t => (t ? Math.round((t - T0 - shift) / 1000) : t), closed = new Map(), books = {}, errors = []; let st;
  console.warn = console.error = () => {};
  for (let i = 0; i < CHECKS; i++) {
    clock.now = Math.max(clock.now + 1000, T0 + shift + i * 15 * MIN + (i * 7919 % 600) * 1000);
    st = await (await engine(i)).runTick({ source: 'test' });
    if (!st) { errors.push(`${i}: kontrol çalışmadı`); continue; } if (st.lastError) errors.push(`${i}: ${st.lastError}`);
    for (const c of st.closed) closed.set(c.id, [name(c.coin), c.dir, at(c.openedAt), at(c.closedAt), c.why.replace(/[\d.,]+/g, '#'), c.R, c.pnl / S, c.entry * k(c.coin)]);
    for (const [id, b] of Object.entries(st.lab.books)) for (const c of b.closed) (books[id] ||= {})[`${name(c.coin)}@${at(c.openedAt)}`] = [c.dir, at(c.closedAt), c.R];
  }
  rmSync(FILE, { force: true });
  const pos = p => [name(p.coin), p.dir, at(p.openedAt), p.partial, p.entry * k(p.coin), p.sl * k(p.coin), p.qty * p.entry / S], b = st.basket;
  process.stdout.write(JSON.stringify({ hatalar: errors, denetim: st.audit?.list?.map(x => x.msg ?? x) ?? [], islemler: [...closed.values()], acik: st.positions.map(pos), bakiye: st.balance / S, sermaye: st.equity / S,
    sepet: Object.fromEntries(Object.entries(b.pos).map(([c, x]) => [name(c), x.q * x.m / S]).sort()), sepetSonuc: b.net / S, sepetIslem: b.trades,
    lab: Object.fromEntries(Object.entries(st.lab.books).map(([id, x]) => [id, { n: x.n, sermaye: x.equity / S, acik: x.positions.map(pos), islemler: books[id] || {} }])) }));
}

// ── comparing two runs: the words and times exactly, the numbers up to the rounding of cents
function differences(a, b, path = '', out = []) {
  if (typeof a === 'number' && typeof b === 'number') { const tol = /islemler\.[^.]+\.(5|2)$/.test(path) ? 0.0101 : /sepet\./.test(path) ? 1e-4 : 2e-4; if (Math.abs(a - b) > tol * (/\.(4|5|7)$/.test(path) && Math.abs(a) > 1 ? Math.abs(a) : 1)) out.push(`${path}: ${a} ↔ ${b}`); }
  else if (a && b && typeof a === 'object' && typeof b === 'object') { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) differences(a[k], b[k], path ? `${path}.${k}` : k, out); }
  else if (a !== b) out.push(`${path}: ${JSON.stringify(a)?.slice(0, 120)} ↔ ${JSON.stringify(b)?.slice(0, 120)}`);
  return out;
}
const go = (o, env = {}) => { const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--kos', JSON.stringify(o)], { encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, ...env } }); if (r.status !== 0) throw new Error(`motor çalışmadı: ${r.stderr.slice(-800)}`); return JSON.parse(r.stdout); };
let base; const first = () => (base ||= go({}));
const same = (o, env) => () => {
  const a = first(), b = go(o, env), d = differences(a, b); if (process.env.V) console.log(`    ${a.islemler.length} işlem, ${a.acik.length} açık, sepette ${Object.keys(a.sepet).length} coin, ${Object.values(a.lab).reduce((x, k) => x + k.n, 0)} laboratuvar işlemi`);
  if (d.length) throw new Error(`${d.length} fark: ${d.slice(0, 6).join(' | ')}`);
};
const COINS = [...CORE, ...Array.from({ length: 30 }, (_, i) => 'ZZ' + String(i + 1).padStart(2, '0'))], POW = [2 ** -20, 2 ** 10, 2 ** -10, 1, 2 ** 5, 2 ** -30];   // powers of two: nothing changes but the size of the numbers
const cases = {
  'ilk koşu gerçekten işlem yapıyor': () => { const a = first(); if (a.hatalar.length || a.islemler.length < 5 || Object.keys(a.sepet).length < 10 || Object.values(a.lab).reduce((x, k) => x + k.n, 0) < 60) throw new Error(JSON.stringify([a.hatalar, a.islemler.length, Object.keys(a.sepet).length])); },
  'fiyatların büyüklüğü önemsiz (0,000001 ile 100.000 arası)': same({ scale: Object.fromEntries(COINS.slice(1).map((c, i) => [c, POW[i % 6]])) }),
  'borsanın coin sırası önemsiz': same({ reverse: true }),
  'coinlerin adı önemsiz': same({ rename: true }),
  'on kat para: aynı kararlar': same({}, { START_BALANCE: '10000' }),
  'yüz gün sonra aynı piyasa: aynı kararlar': same({ shift: 100 * DAY }),
  'her kontrol yeni sunucuda: aynı kararlar': same({ cold: true }),
  'işlem görmeyen yeni bir coin hiçbir şeyi değiştirmez': same({ extra: true }),
};
await run('önemsiz değişiklikler kararı değiştirmiyor', cases);
