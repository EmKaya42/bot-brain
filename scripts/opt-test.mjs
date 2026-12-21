// Logic test for lib/optbook.js with a fake OKX API (no network). Run: LOCAL_STORE=1 node scripts/opt-test.mjs
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
process.env.LOCAL_STORE = '1';
process.env.LOCAL_OPT_FILE = process.env.LOCAL_OPT_FILE || '/tmp/botbrain-opt-test.json';
rmSync(process.env.LOCAL_OPT_FILE, { force: true });
const { runOptions, sizeQty, OPT } = await import('../lib/optbook.js');

const T0 = Date.UTC(2026, 11, 20, 9);                 // Sun 20 Dec 2026 09:00 UTC (Friday expiry 5 days out)
const EX = Date.UTC(2026, 11, 25, 8), EX2 = Date.UTC(2027, 0, 1, 8);
const d6 = ex => new Date(ex).toISOString().slice(2, 10).replace(/-/g, '');
// fake market: BTC only quotes; ETH returns an error so the book skips it
const M = { S: 45000, settle: null, quote: null };
const strikes = [38000, 39000, 40000, 41000, 42000, 43000, 44000, 45000, 46000, 47000, 48000, 49000, 50000, 51000, 52000];
function delta(k, type) { const x = (k - M.S) / M.S; return type === 'C' ? Math.max(0.01, 0.5 - x * 5) : -Math.max(0.01, 0.5 + x * 5); }
function rows() {
  const out = [];
  for (const ex of [EX, EX2]) for (const k of strikes) for (const t of ['C', 'P']) {
    const id = `BTC-USD-${d6(ex)}-${k}-${t}`, dl = delta(k, t);
    const mid = M.quote ? M.quote(k, t, ex) : Math.max(0.0005, Math.abs(dl) * 0.03);
    out.push({ id, dl, bid: (mid * 0.97).toFixed(4), ask: (mid * 1.03).toFixed(4), mark: mid });
  }
  return out;
}
globalThis.fetch = async url => {
  const u = new URL(url), p = u.pathname.replace('/api/v5', ''), q = u.searchParams;
  const ok = data => ({ ok: true, json: async () => ({ code: '0', msg: '', data }) });
  if ((q.get('uly') || q.get('instId') || q.get('instFamily') || '').startsWith('ETH')) return { ok: false, status: 503, json: async () => ({}) };
  if (p === '/public/opt-summary') return ok(rows().map(r => ({ instId: r.id, deltaBS: String(r.dl), markVol: '0.7', fwdPx: String(M.S) })));
  if (p === '/market/tickers') return ok(rows().map(r => ({ instId: r.id, bidPx: r.bid, askPx: r.ask })));
  if (p === '/public/mark-price') return ok(rows().map(r => ({ instId: r.id, markPx: String(r.mark) })));
  if (p === '/market/index-tickers') return ok([{ idxPx: String(M.S) }]);
  if (p === '/market/index-candles') return ok(Array.from({ length: 16 }, (_, i) => [String(T0 - i * 864e5), '0', '0', '0', String(45000 * (1 + (i % 2 ? 0.01 : -0.01))), i ? '1' : '0']));
  if (p === '/public/instruments') return ok([{ instId: `BTC-USD-${d6(EX)}-45000-C`, ctMult: '0.01' }]);
  if (p === '/public/delivery-exercise-history') return ok(M.settle == null ? [] : [{ details: [EX, EX2].map(ex => ({ insId: `BTC-USD-${d6(ex)}-45000-C`, px: String(M.settle) })) }]);
  if (p === '/market/history-index-candles') return ok([]);
  throw new Error('unexpected ' + url);
};

// sizing
assert.equal(sizeQty(1000, 0.04, 2000, 0.01), 0.02);
assert.equal(sizeQty(1000, 0.04, 6000, 0.01), 0.01);   // under one contract but ≤ 2× the risk → one contract
assert.equal(sizeQty(1000, 0.04, 9000, 0.01), 0);      // one contract would be > 2× the risk → skip

// 1) first check creates the books; a main-bot BTC LONG opened after it gets a call in "yon"
let st = await runOptions({ main: [], now: T0 });
assert.equal(st.books.ic15.open.length, 1, 'ic15 opens a BTC condor');
assert.equal(st.books.ic25.open.length, 1, 'ic25 opens a BTC condor');
const c15 = st.books.ic15.open[0];
assert.equal(c15.ex, EX, 'nearest Friday expiry 4+ days out');
assert.equal(c15.legs.filter(l => l.side < 0).length, 2);
assert.ok(c15.credit > 0 && c15.maxLoss > 0);
const sc = c15.legs.find(l => l.side < 0 && l.type === 'C'), lc = c15.legs.find(l => l.side > 0 && l.type === 'C');
assert.ok(lc.k - sc.k >= 0.05 * 45000, 'wing at least 5% away');
st = await runOptions({ main: [{ id: 'BTC-1', coin: 'BTC', dir: 'LONG', openedAt: T0 + 60e3 }], now: T0 + 15 * 60e3 });
const y = st.books.yon.open[0];
assert.ok(y && y.legs[0].type === 'C' && y.dir === 'LONG', 'yon buys a call');
assert.equal(y.ex, EX2, 'follow book picks the ~10 day expiry');
assert.ok(st.log.some(l => l.ccy === 'ETH' && /açılmadı|veri/.test(l.msg)) || st.errors.ETH, 'ETH data error is reported, not fatal');

// 2) options lose value (time passes, price calm) → condors take profit at half the credit
M.quote = (k, t, ex) => ex === EX ? 0.0005 : Math.max(0.0005, Math.abs(delta(k, t)) * 0.03);
st = await runOptions({ main: [{ id: 'BTC-1', coin: 'BTC', dir: 'LONG', openedAt: T0 + 60e3 }], now: T0 + 30 * 60e3 });
assert.equal(st.books.ic15.open.length, 0, 'ic15 closed');
assert.match(st.books.ic15.closed[0].why, /kâr al/);
assert.ok(st.books.ic15.closed[0].pnl > 0, 'take-profit is a win after fees');
assert.ok(Math.abs(st.books.ic15.eq - (1000 + st.books.ic15.closed[0].pnl)) < 0.01);
// a new condor opens right away on the same check (no position on BTC any more)
assert.equal(st.books.ic15.open.length + st.books.ic15.closed.length, 1, 'the closing check does not reopen in the same pass');

// 3) the main bot closes its BTC position → the follow book sells its call
st = await runOptions({ main: [], now: T0 + 45 * 60e3 });
assert.equal(st.books.yon.open.length, 0);
assert.equal(st.books.yon.closed[0].why, 'ana bot kapattı');

// 4) new condor, then a crash: the put side blows up → stop at 2× the credit
M.quote = null;
assert.match(st.books.ic25.closed[0].why, /kâr al/, 'ic25 took profit in step 2 too');
st = await runOptions({ main: [], now: T0 + 60 * 60e3 });
assert.equal(st.books.ic15.open.length, 1, 'ic15 reopened once prices are normal again');
M.S = 40500; M.quote = (k, t) => (t === 'P' ? Math.max(0, k - M.S) / M.S + 0.006 : 0.0005);
st = await runOptions({ main: [], now: T0 + 90 * 60e3 });
const stop = st.books.ic15.closed[0];
assert.match(stop.why, /zarar durdur/);
assert.ok(stop.pnl < 0 && -stop.pnl <= stop.maxLoss + 0.01, 'loss never exceeds the defined maximum');

// a gap so deep that closing costs more than the wing width → hold to expiry (loss capped there)
M.S = 45000; M.quote = null;
st = await runOptions({ main: [], now: T0 + 95 * 60e3 });
assert.equal(st.books.ic15.open.length, 1, 'reopened');
M.S = 30000; M.quote = (k, t) => (t === 'P' ? Math.max(0, k - M.S) / M.S + 0.01 : 0.0005);
st = await runOptions({ main: [], now: T0 + 100 * 60e3 });
assert.equal(st.books.ic15.open.length, 1, 'not closed at a loss beyond the cap');
assert.ok(st.books.ic15.open[0].hold && st.log.some(l => /vade bekleniyor/.test(l.msg)));
M.settle = 30000;
st = await runOptions({ main: [], now: EX + 5 * 60e3 });
const capped = st.books.ic15.closed[0];
assert.equal(capped.why, 'vade doldu');
assert.ok(capped.pnl < 0 && -capped.pnl <= capped.maxLoss + 0.01, 'expiry loss within the defined maximum');
M.settle = null;

// 5) expiry settles at OKX's delivery price
M.S = 45000; M.quote = null;
const EX3 = Date.UTC(2027, 0, 1, 8);
st = await runOptions({ main: [], now: EX + 20 * 60e3 });
assert.equal(st.books.ic15.open.length, 1);
assert.equal(st.books.ic15.open[0].ex, EX3, 'next condor uses the next Friday');
M.settle = 45200;
st = await runOptions({ main: [], now: EX3 + 10 * 60e3 });
const exp = st.books.ic15.closed[0];
assert.equal(exp.why, 'vade doldu');
assert.equal(exp.settle, 45200);
assert.ok(exp.pnl > 0, 'settled between the short strikes → the credit is kept');
for (const b of Object.values(st.books)) assert.ok(b.maxDD >= 0 && b.peak >= OPT.start - 1e-9);
console.log('opt-test ok ·', Object.entries(st.books).map(([k, b]) => `${k} ${b.eq.toFixed(2)} (${b.closed.length} kapandı)`).join(' · '));
