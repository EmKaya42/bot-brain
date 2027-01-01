// A made-up exchange for the tests: every price path is generated here, so a test knows exactly what should have happened. No network at all.
// It answers the same requests as OKX, Binance spot, the news feeds and the fear-and-greed page, only with data up to the test clock's "now".
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { setImmediate as soon } from 'node:timers';

export const MIN = 60_000, HOUR = 36e5, DAY = 864e5;
export const clock = { now: 0 };
// From here on Date.now() and new Date() are the test clock and timers run on it: when nothing else is left to do, the clock jumps to the next timer. The time limit
// of a request (AbortSignal.timeout) runs out like a real one while something waits; a made-up server that lets a request hang calls signal.hang().
// Math.random comes from a fixed seed, too (the libraries use it for their retry pauses): the same code always gives the same result.
// Files are read and written at once: a real one takes as long as the machine likes, and the test clock would run through every waiting timer meanwhile.
// Any other real work (a file looked at, a module loaded late) and an answer waited for with clock.hold() stop the clock until it is there: the result
// must not depend on the machine (30 Dec: green here a hundred times, red on Vercel's build machine).
const RealDate = Date, REAL = /^(FSReq|CloseReq|GetAddrInfo|GetNameInfo)/; let held = 0;
clock.hold = async p => { held++; try { return await p; } finally { held--; } };
export function fakeTime(t0) {
  clock.now = t0;
  globalThis.Date = class Date extends RealDate { constructor(...a) { if (a.length) super(...a); else super(Date.now()); } static now() { return Math.round(clock.now); } };
  Math.random = rng(+(process.env.SEED || 20261224));
  for (const f of ['readFile', 'writeFile']) fs.promises[f] = async (...a) => fs[f + 'Sync'](...a);
  syncBuiltinESMExports();
  let timers = [], limits = [], id = 0, due = false;      // limits: in the order they run out
  const first = l => l.reduce((a, b) => (b.at < a.at || (b.at === a.at && b.id < a.id) ? b : a));
  const plan = () => { if (!due && timers.length) { due = true; soon(next); } };
  const next = () => {
    if (timers.length && (held || process.getActiveResourcesInfo().some(x => REAL.test(x)))) return void soon(next);
    due = false; if (!timers.length) return;
    const t = first(timers), run = x => { clock.now = Math.max(clock.now, x.at); x.fn(); };
    while (limits.length && limits[0].at <= t.at) {     // a limit somebody waits for, or one that ended a wait (a retry pause): let that go on first
      const l = limits.shift(), n = timers.length; run(l); if (l.waited || timers.length !== n) return plan();
    }
    timers = timers.filter(y => y !== t); run(t); plan();
  };
  clock.fresh = () => { timers = []; limits = []; };     // nobody waits any more: what the scene before this one left behind must not move the clock
  globalThis.setTimeout = (fn, ms = 0, ...a) => { const t = { id: ++id, at: clock.now + ms, fn: () => fn(...a), ref: () => t, unref: () => t }; timers.push(t); plan(); return t; };
  globalThis.clearTimeout = t => { timers = timers.filter(x => x !== t); };
  AbortSignal.timeout = ms => {
    const c = new AbortController();
    const l = { at: clock.now + ms, fn: () => c.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError')) };
    let i = limits.length; while (i && limits[i - 1].at > l.at) i--; limits.splice(i, 0, l);
    c.signal.hang = () => { l.waited = true; return globalThis.setTimeout(() => {}, ms); };
    return c.signal;
  };
}
export function rng(seed) {
  let a = seed | 0;
  return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
// Runs the cases of a test file one after the other. `only`: just those with this text in their name (then with the place of the mistake).
// PART=2/3: only the second of three shares, so that a long file can run in several processes at once. ORDER=<seed>: in another order; a case must not
// live on what the one before it left behind.
export async function run(title, tests, only = process.argv[2]) {
  let bad = 0, n = 0; const [part, of] = (process.env.PART || '1/1').split('/').map(Number);
  const list = [...Object.entries(tests).entries()], R = process.env.ORDER && rng(+process.env.ORDER); if (R) for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  for (const [i, [name, fn]] of list) {
    if (i % of !== part - 1 || (only && !name.includes(only))) continue;
    n++; clock.fresh?.();
    const t0 = performance.now();
    try { await fn(); if (process.env.V) console.log(`  tamam  ${name} · ${Math.round(performance.now() - t0)} ms`); }
    catch (e) { bad++; console.log(`  HATA   ${name}: ${String(e.message).split('\n').filter(Boolean).slice(0, 12).join(' ').slice(0, 400)}${only ? '\n' + e.stack : ''}`); }
  }
  console.log(`${title}: ${n} durum, ${bad} hata`);
  process.exit(bad || !n ? 1 : 0);
}
const gauss = R => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const unit = s => rng(hash(s))();     // the same text always gives the same number between 0 and 1
export const CORE = ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'ADA', 'AVAX', 'LINK', 'SUI'];
const BAR = { '1m': 1, '5m': 5, '15m': 15, '1H': 60, '4H': 240, '1Dutc': 1440 };

// OKX answers only so many requests in 2 seconds (candles 40, each of these statistics 5 per address); what comes on top is refused
const CAP = { '/market/candles': 40, '/rubik/stat/taker-volume': 5, '/rubik/stat/contracts/open-interest-volume': 5 };
export const pace = () => ({ hits: {}, refused: {}, over(p) { const now = clock.now, l = (this.hits[p] ||= []); while (l.length && !(l[0] > now - 2000 && l[0] <= now)) l.shift(); if (l.length >= CAP[p]) { this.refused[p] = (this.refused[p] || 0) + 1; return true; } l.push(now); return false; } });

export class Market {
  // coins: how many · days: length of the test after t0 · warm: minute candles before t0 · old: daily candles before those
  // for donusum.mjs · shift: the same market so many ms later · scale: coin → factor for its prices
  constructor({ t0, coins = 40, days = 4, seed = 1, warm = 27, old = 80, crash = null, shift = 0, scale = {} }) {
    this.shift = shift; this.born = {};   // born: coin → time of its first candle
    this.start = Math.floor(t0 / DAY) * DAY - warm * DAY; this.n = (warm + days + 2) * 1440; this.warm = warm;
    this.coins = [...CORE, ...Array.from({ length: Math.max(0, coins - CORE.length) }, (_, i) => 'ZZ' + String(i + 1).padStart(2, '0'))];
    this.gone = {};          // coin → time it left the exchange
    this.asked = {}; this.served = {};   // for the tests: when each chart was last asked for, and the money-flow answers that were given, per coin
    this.calls = {}; this.pace = pace(); this.failShare = 0; this.failR = rng(seed + 99);
    this.p = {}; this.tfs = {}; this.seed = seed;
    const n = this.n, R = rng(seed), mk = new Float64Array(n);
    let mu = 0;
    for (let i = 0; i < n; i++) { if (i % 2880 === 0) mu = gauss(R) * 0.02 / 1440; mk[i] = mu + gauss(R) * 0.025 / 38; }
    if (crash) for (let i = 0; i < crash.min; i++) mk[Math.floor((crash.t - this.start) / MIN) + i] += Math.log(1 + crash.pct) / crash.min;   // a sudden move of everything at once
    for (const coin of this.coins) {
      const beta = 0.5 + R(), vol = 0.025 + 0.045 * R(), sm = vol / 38, o = new Float64Array(n), h = new Float64Array(n), l = new Float64Array(n), c = new Float64Array(n), v = new Float32Array(n);
      const base = coin === 'BTC' ? 50000 : 10 ** (R() * 5 - 3), usd = coin === 'BTC' ? 3e9 : 10 ** (5.6 + 3 * R());   // 24h volume between 0.4M and 400M $
      let x = Math.log(base), drift = 0, left = 0, prev = base;
      for (let i = 0; i < n; i++) {
        if (left-- <= 0) { drift = gauss(R) * 0.05 / 1440; left = 1440 * (1 + 5 * R()); }     // trends of 1–6 days
        x += drift + beta * mk[i] + gauss(R) * sm;
        const cl = Math.exp(x);
        const wick = () => Math.max(0, Math.abs(gauss(R)) - 0.47) * sm * 0.7;   // on OKX 36% of the minutes have no wick on one side (measured on 295,300 of them, 26 Dec 2026)
        o[i] = prev; c[i] = cl; h[i] = Math.max(prev, cl) * (1 + wick()); l[i] = Math.min(prev, cl) * (1 - wick());
        v[i] = usd / 1440 * (0.4 + 1.2 * R()); prev = cl;
      }
      // daily candles from before the minute data, oldest first; the last one ends at the first minute's price
      const od = []; let y = Math.log(base);
      for (let d = 1; d <= old; d++) { const y0 = y - gauss(R) * vol; od.unshift({ t: this.start - d * DAY, o: Math.exp(y0), c: Math.exp(y), h: Math.exp(Math.max(y, y0)) * (1 + vol / 4), l: Math.exp(Math.min(y, y0)) * (1 - vol / 4), v: usd * (0.7 + 0.6 * R()) }); y = y0; }
      if (scale[coin]) { const k = scale[coin]; for (const a of [o, h, l, c]) for (let i = 0; i < n; i++) a[i] *= k; for (const d of od) for (const q of ['o', 'h', 'l', 'c']) d[q] *= k; }
      this.p[coin] = { o, h, l, c, v, od, usd }; this.tfs[coin] = {};
    }
    // headlines through the test: some name a coin and are strong enough to block or close a position
    const good = ['surges after record high as ETF inflows rally', 'soars as SEC approves spot ETF'], bad = ['plunges after bridge hacked, $90M stolen', 'crashes as exploit drains funds'];
    this.news = Array.from({ length: Math.ceil((days + 1) * 14) }, (_, i) => {
      const k = R(), t = t0 - DAY + R() * (days + 1) * DAY, coin = CORE[Math.floor(R() * CORE.length)], names = { BTC: 'Bitcoin', ETH: 'Ethereum', SOL: 'Solana', DOGE: 'Dogecoin', ADA: 'Cardano', AVAX: 'Avalanche', LINK: 'Chainlink' };
      const who = names[coin] || coin;
      return { t, title: k < 0.12 ? `${who} ${bad[i % 2]} (${i})` : k < 0.24 ? `${who} ${good[i % 2]} (${i})` : `Crypto market update number ${i}: traders wait for data` };
    });
    this.fetch = this.fetch.bind(this);
  }
  minute(t = clock.now) { return Math.floor((t - this.start) / MIN); }
  // the price at a moment inside a minute: on the straight line from the minute's open to its close
  price(coin, t = clock.now) { const p = this.p[coin], i = this.minute(t), f = (t - this.start) / MIN - i; return p.o[i] + (p.c[i] - p.o[i]) * f; }
  // the ticker: now and then the last trade is a stray one, far away from the bid and the ask
  quote(coin, t = clock.now) { const px = this.price(coin, t), s = unit(`s${this.seed}${coin}${Math.floor((t - this.shift) / MIN)}`); return { last: s < 0.001 ? px * 0.4 : s < 0.002 ? px * 1.9 : px, bid: px * 0.9999, ask: px * 1.0001 }; }
  // from now on one coin moves by pct within `min` minutes and stays there (the past does not change)
  shock(coin, pct, min) {
    const p = this.p[coin], i0 = this.minute() + 1, k = i => (1 + pct) ** Math.min(1, Math.max(0, i - i0 + 1) / min);
    for (let i = i0; i < this.n; i++) { p.o[i] *= k(i - 1); p.c[i] *= k(i); p.h[i] = Math.max(p.h[i] * k(i - 1), p.o[i], p.c[i]); p.l[i] = Math.min(p.l[i] * k(i), p.o[i], p.c[i]); }
    this.tfs[coin] = {};
  }
  live(coin, t = clock.now) { return !!this.p[coin] && !(t >= this.gone[coin]); }
  delist(coin, t = clock.now) { this.gone[coin] = t; }
  // closed candles of one timeframe over the whole path, built once
  tf(coin, m) {
    if (this.tfs[coin][m]) return this.tfs[coin][m];
    const p = this.p[coin]; if (m === 1) return (this.tfs[coin][1] = p);
    const N = Math.floor(this.n / m), a = { o: new Float64Array(N), h: new Float64Array(N), l: new Float64Array(N), c: new Float64Array(N), v: new Float64Array(N) };
    for (let j = 0; j < N; j++) {
      let hi = -Infinity, lo = Infinity, v = 0; const s = j * m;
      for (let i = s; i < s + m; i++) { if (p.h[i] > hi) hi = p.h[i]; if (p.l[i] < lo) lo = p.l[i]; v += p.v[i]; }
      a.o[j] = p.o[s]; a.c[j] = p.c[s + m - 1]; a.h[j] = hi; a.l[j] = lo; a.v[j] = v;
    }
    return (this.tfs[coin][m] = a);
  }
  // the candle that is still open: whole minutes so far plus the running minute up to now
  running(coin, m, j) {
    const p = this.p[coin], cur = this.minute(), s = j * m, px = this.price(coin); let hi = -Infinity, lo = Infinity, v = 0;
    for (let i = s; i < cur; i++) { hi = Math.max(hi, p.h[i]); lo = Math.min(lo, p.l[i]); v += p.v[i]; }
    return { o: p.o[s], h: Math.max(hi, p.o[cur], px), l: Math.min(lo, p.o[cur], px), c: px, v: v + p.v[cur] * 0.5 };
  }
  candles(coin, bar, limit, after) {
    const m = BAR[bar], len = m * MIN, a = this.tf(coin, m), cur = Math.floor((clock.now - this.start) / len), from = after ? Math.min(cur, Math.ceil((after - this.start) / len) - 1) : cur, out = [];
    const row = (j, x, end) => [String(this.start + j * len), String(x.o), String(x.h), String(x.l), String(x.c), '0', String(x.v / x.c), String(x.v), end], done = (a.rows ||= []);   // a closed candle never changes: its row is written once
    for (let j = from; j > from - limit && j > cur - 1440; j--) {
      if (this.start + j * len < this.born[coin]) break;
      if (j === cur) { out.push(row(j, this.running(coin, m, j), '0')); continue; }
      if (j >= 0) { out.push(done[j] ||= row(j, { o: a.o[j], h: a.h[j], l: a.l[j], c: a.c[j], v: a.v[j] }, '1')); continue; }
      const x = m === 1440 && this.p[coin].od[this.p[coin].od.length + j]; if (!x) break;
      out.push(row(j, x, '1'));
    }
    return out;
  }
  vol24(coin, t = clock.now) { const a = this.tf(coin, 60), j = Math.floor((t - this.start) / HOUR); let v = 0; for (let i = j - 24; i < j; i++) v += a.v[i]; return v; }
  // one coin's day, bought and sold with market orders (r = its candle): a slow-moving share that differs per coin
  taker(coin, r) {
    const t = +r[0], s = 0.47 + 0.06 * unit(`${this.seed}${coin}${Math.floor((t - this.shift) / DAY / 6)}`) + 0.01 * unit(`${this.seed}${coin}${t - this.shift}`);
    return [r[0], String(+r[7] * (1 - s)), String(+r[7] * s)];
  }
  // all contracts of a coin in the five minutes from t on: every row differs, so a window of the wrong length gives another answer
  taker5(coin, t) {
    const k = t - this.shift, s = 0.3 + 0.28 * unit(`t${this.seed}${coin}${Math.floor(k / HOUR)}`) + 0.12 * unit(`t5${this.seed}${coin}${k}`), v = 1e5 * (0.5 + unit(`v5${this.seed}${coin}${k}`));
    return { sell: v * (1 - s), buy: v * s };
  }
  // The coin's pair on Binance: the well-known coins have one. Of the others one in four has none; one has a pair that stopped trading long ago, one a pair of
  // another coin with the same ticker, one a pair 10% away from its contract. Those three tell of buyers and sellers who have nothing to do with the contract:
  // nearly all buyers or nearly all sellers, so that listening to them changes trades
  pair(coin) { return CORE.includes(coin) ? 'ok' : [null, 'old', 'other', 'far'][+coin.slice(2) % 4]; }
  spot(coin, limit) {
    const kind = this.pair(coin), rows = this.candles(coin, '15m', limit).reverse(), last = +rows.at(-1)[4], ok = kind === 'ok', u = (k, t) => unit(`${k}${this.seed}${coin}${t - this.shift}`);
    return rows.map(r => {
      const t = +r[0], b = ok ? 0.35 + 0.3 * u('b', t) : u('w', t - t % HOUR) < 0.5 ? 0.02 : 0.98, at = kind === 'old' ? t - 400 * DAY : t, x = kind === 'other' ? last * (0.99 + 0.02 * u('p', t)) / r[4] : kind === 'far' ? 0.9 : 1;
      return [at, ...[1, 2, 3, 4].map(i => (x === 1 ? r[i] : String(r[i] * x))), '1000', at + 15 * MIN - 1, '0', 0, String(1000 * b)];
    });
  }
  funding(coin, t) { return +((unit(`f${this.seed}${coin}${Math.floor((t - this.shift) / (8 * HOUR))}`) - 0.45) * 0.0004).toFixed(6); }

  async fetch(url, init) {
    const u = new URL(url), P = u.pathname, q = u.searchParams, now = clock.now, key = u.host + P;
    this.calls[key] = (this.calls[key] || 0) + 1;
    if (this.silent?.test(url)) { this.unanswered = (this.unanswered || 0) + 1; return new Promise((_, no) => { init.signal.hang(); init.signal.addEventListener('abort', () => no(init.signal.reason)); }); }   // taken, never answered
    const res = (body, status = 200, text = false) => ({ ok: status < 400, status, json: async () => body, text: async () => (text ? body : JSON.stringify(body)) });
    if (this.failShare && this.failR() < this.failShare) { if (this.failR() < 0.5) throw new TypeError('fetch failed'); return res({}, this.failR() < 0.5 ? 500 : 429); }
    const ok = data => res({ code: '0', msg: '', data }), coin = (q.get('instId') || '').replace('-USDT-SWAP', '') || q.get('ccy'), note = (c, k, x) => { (this.served[c] ||= {})[k] = x; return x; };
    if (u.host === 'www.okx.com') {
      const p = P.replace('/api/v5', ''); if (this.pace.over(p)) return res({ code: '50011', msg: 'Too Many Requests', data: [] }, 429);
      const live = (this.listing || this.coins).filter(c => this.live(c));
      if (p === '/market/tickers') return ok(live.map(c => {
        const px = this.price(c), y = this.quote(c); if (y.last !== px) this.strays = (this.strays || 0) + 1;
        return { instId: c + '-USDT-SWAP', last: String(y.last), bidPx: String(y.bid), askPx: String(y.ask), volCcy24h: String(this.vol24(c) / px) };
      }));
      if (p === '/public/instruments') return ok([...live.map(c => ({ instId: c + '-USDT-SWAP', settleCcy: 'USDT', state: 'live', instCategory: '1' })), { instId: 'TSLA-USDT-SWAP', settleCcy: 'USDT', state: 'live', instCategory: '3' }]);
      if (coin && !this.live(coin)) return res({ code: '51001', msg: "Instrument ID doesn't exist.", data: [] });
      if (p === '/market/candles' && !q.get('after')) this.asked[coin + q.get('bar')] = now;
      if (p === '/market/candles') return ok(this.candles(coin, q.get('bar'), Math.min(+q.get('limit') || 100, 300), +q.get('after') || 0));
      const five = Math.floor(now / (5 * MIN)) * 5 * MIN;
      if (p === '/rubik/stat/taker-volume') return ok(note(coin, 'taker', Array.from({ length: 24 }, (_, i) => { const t = five - i * 5 * MIN, x = this.taker5(coin, t); return [String(t), String(x.sell), String(x.buy)]; })));
      if (p === '/rubik/stat/contracts/open-interest-volume') return ok(note(coin, 'oi', Array.from({ length: 20 }, (_, i) => [String(five - i * 5 * MIN), String(1e7 * (1 + 0.02 * unit(`o${this.seed}${coin}${Math.floor((five - i * 5 * MIN - this.shift) / HOUR)}`))), '1000'])));
      if (p === '/public/funding-rate') return ok([{ instId: q.get('instId'), fundingRate: String(this.funding(coin, now + 8 * HOUR)), settFundingRate: String(note(coin, 'fund', this.funding(coin, now))), settState: 'settled' }]);   // shown for the next charge, charged last
      if (p === '/public/funding-rate-history') return ok(Array.from({ length: 30 }, (_, i) => { const t = Math.floor(now / (8 * HOUR)) * 8 * HOUR - i * 8 * HOUR; return { fundingTime: String(t), realizedRate: String(this.funding(coin, t)), fundingRate: String(this.funding(coin, t)) }; }));
      if (p === '/rubik/stat/taker-volume-contract') return ok(this.candles(coin, '1Dutc', +q.get('limit')).map(r => this.taker(coin, r)));
    }
    if (u.host === 'data-api.binance.vision') {
      const c = (q.get('symbol') || '').replace(/USDT$/, ''), kind = this.pair(c);
      if (!kind) return res({ code: -1121, msg: 'Invalid symbol.' }, 400);
      if (P.endsWith('/klines')) { const k = this.spot(c, +q.get('limit')); return res(kind === 'ok' ? note(c, 'spot', k) : k); }
      if (P.endsWith('/aggTrades') && kind !== 'ok') this.wrongPair = c;
      if (P.endsWith('/aggTrades')) return res([{ p: '100', q: '200', m: unit(`w${c}${Math.floor((now - this.shift) / HOUR)}`) < 0.5, T: now - 1000 }]);
    }
    if (u.host === 'api.alternative.me') return res({ data: [{ value: String(20 + Math.floor(60 * unit('g' + Math.floor((now - this.shift) / DAY)))), value_classification: 'Neutral' }] });
    if (/coindesk|cointelegraph|decrypt/.test(u.host)) {
      const k = ['www.coindesk.com', 'cointelegraph.com', 'decrypt.co'].indexOf(u.host);
      const its = this.news.filter((a, i) => i % 3 === k && a.t <= now && now - a.t < 2 * DAY).sort((a, b) => b.t - a.t);
      return res(`<rss><channel>${its.map(a => `<item><title><![CDATA[${a.title}]]></title><link>https://x</link><pubDate>${new Date(a.t).toUTCString()}</pubDate><description></description></item>`).join('')}</channel></rss>`, 200, true);
    }
    throw new Error('the test exchange does not know ' + url);
  }
}
