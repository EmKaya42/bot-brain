// Test for the derivatives panel's data (lib/derivs.js) on a made-up Yahoo and OKX: chains, greeks, max pain, expected move, theoretical prices, warrants,
// futures. The numbers are recomputed here in another way (numeric integration, finite differences, brute force), not with the formulas of the library.
// Run: node scripts/test/turev.mjs [name] · V=1 lists the cases · LIB=<another lib folder> · KAYIT=<folder> writes the panel's answers for sayfa.mjs
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { clock, fakeTime, run, rng, DAY, HOUR } from './piyasa.mjs';

const lib = resolve(process.env.LIB || join(import.meta.dirname, '../../lib')), T0 = Date.UTC(2026, 11, 24, 15, 5);   // Thursday, New York is open
fakeTime(T0); const D = await import(pathToFileURL(join(lib, 'derivs.js')).href);
const near = (a, b, tol, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what} ${a}, beklenen ${b}`);
const utc = (y, m, d, h = 0) => Date.UTC(y, m - 1, d, h), ymd = t => new Date(t).toISOString().slice(2, 10).replace(/-/g, '');

// ---- the second opinion: a price from the distribution itself (sum over 40,000 outcomes), greeks from small moves of the price
function value(type, S, K, T, r, sig, q = 0) {
  const n = 40000, m = Math.log(S) + (r - q - sig * sig / 2) * T, s = sig * Math.sqrt(T); let a = 0;
  for (let i = 0; i < n; i++) { const z = -8 + 16 * (i + 0.5) / n, x = Math.exp(m + s * z); a += Math.max(0, type === 'C' ? x - K : K - x) * Math.exp(-z * z / 2); }
  return a * 16 / n / Math.sqrt(2 * Math.PI) * Math.exp(-r * T);
}

// ---- the made-up exchanges
const W = { px: {}, down: new Set(), crumb: 'abc/=', bad: 0, calls: [], quote: {}, months: 13 };
const R = rng(5), PRICE = { SPY: 612.4, AAPL: 251.3, 'XU030.IS': 13250.5, 'XU100.IS': 11900, 'THYAO.IS': 302.5, 'SASA.IS': 4.12, 'SISE.IS': 41.3, '^IRX': 3.61, '^GSPC': 6120, 'ES=F': 6151.25, '^NDX': 22100, 'NQ=F': 22260, 'GC=F': 4310.5, 'USDTRY=X': 47.2, 'EURTRY=X': 55.4 };
const price = s => PRICE[s] ?? (PRICE[s] = +(20 + 200 * R()).toFixed(2));
// Futures with the names and exchanges as Yahoo writes them (30 Dec 2026) and the contract behind each on 24 Dec; the continuous symbol moved to it today, so its older candles
// belong to another contract (+7%). The neighbours of a contract stand 1.5% away; what has expired is not found
const FUT = { 'ES=F': ['E-Mini S&P 500 Mar 27', 'ESH27.CME'], 'NQ=F': ['Nasdaq 100 Mar 27', 'NQH27.CME'], 'YM=F': ['Mini Dow Jones Indus.-$5 Mar 27', 'YMH27.CBT'], 'RTY=F': ['E-mini Russell 2000 Index Futur', 'RTYH27.CME'],
  'GC=F': ['Gold Feb 27', 'GCG27.CMX'], 'SI=F': ['Silver Mar 27', 'SIH27.CMX'], 'HG=F': ['Copper Mar 27', 'HGH27.CMX'], 'CL=F': ['Crude Oil Feb 27', 'CLG27.NYM'], 'BZ=F': ['Brent Crude Oil Last Day Financ', 'BZH27.NYM'], 'NG=F': ['Natural Gas Dec 26', 'NGZ26.NYM'],
  'ZW=F': ['Chicago SRW Wheat Futures,Mar-2', 'ZWH27.CBT'], 'ZN=F': ['10-Year T-Note Futures,Mar-2027', 'ZNH27.CBT'], '6E=F': ['Euro FX Futures,Mar-2027', '6EH27.CME'], 'BTC=F': ['Bitcoin Futures,Nov-2027', 'BTCX27.CME'] };
const OWN = Object.fromEntries(Object.entries(FUT).map(([s, [, o]]) => [o, s])), NEAR = { 'BZG27.NYM': 'BZ=F' };
function chart(sym, range) {
  const n = { '5d': 5, '1mo': 22, '1y': 250 }[range], ts = [], q = { open: [], high: [], low: [], close: [], volume: [] }, days = []; for (let t = Math.floor(T0 / DAY) * DAY; days.length < n; t -= DAY) if (new Date(t).getUTCDay() % 6) days.unshift(t);
  const base = OWN[sym] || NEAR[sym] || sym, r = rng(base.length * 31 + base.charCodeAt(0) + base.charCodeAt(1)), own = [price(base) * (NEAR[sym] ? 1.015 : 1)]; while (own.length < n) own.unshift(own[0] / Math.exp((r() - 0.5) * 0.04));
  const c = FUT[sym] ? own.map((x, i) => i < n - 1 ? x * 1.07 : x) : own, fut = FUT[sym] && { shortName: FUT[sym][0], exchangeName: FUT[sym][1].split('.')[1], regularMarketChangePercent: (own.at(-1) / own.at(-2) - 1) * 100 };
  days.forEach((t, i) => { ts.push((t + 14.5 * HOUR) / 1000); q.close.push(c[i]); q.open.push(c[i] * 0.999); q.high.push(c[i] * 1.01); q.low.push(c[i] * 0.99); q.volume.push(1e6); });
  W.px[sym] = c; if (W.bare) for (const f of ['open', 'high', 'low', 'volume']) q[f][n - 1] = 0;
  if (W.holiday) { ts.push(ts.at(-1) + DAY / 1000); for (const f of ['open', 'high', 'low', 'close', 'volume']) q[f].push(f === 'close' ? c.at(-1) : 0); }
  if (W.empty === sym) for (const a of [ts, ...Object.values(q)]) a.length = 0;
  return { chart: { result: [{ meta: { regularMarketPrice: c.at(-1), regularMarketTime: (T0 - 15 * 60e3) / 1000, longName: sym + ' adı <&>', currency: 'USD', ...(fut && { longName: undefined, ...fut }) }, timestamp: ts, indicators: { quote: [q] }, events: {} }] } };
}
const EXPS = [utc(2026, 12, 24), utc(2026, 12, 26), utc(2026, 12, 28), utc(2027, 1, 15), utc(2027, 3, 19)].map(t => t / 1000), STEP = 5, IV = (k, S) => 0.18 + 0.9 * Math.abs(k / S - 1);
const made = {};   // the prices of a chain are worked out once (40,000 sums each); every answer is a copy of its own
function chainOf(sym, date) {
  const S = price(sym), T = (date * 1000 + 21 * HOUR - T0) / (365 * DAY), side = type => structuredClone(made[`${sym} ${date} ${type}`] ??= list(type)), list = type => { const out = []; for (let k = Math.round(S / STEP) * STEP - 150; k <= S + 150; k += STEP) {
    const iv = IV(k, S), p = Math.max(0.01, T > 0 ? value(type, S, k, T, 0.0361, iv) : 0.01), i = out.length;
    out.push({ contractSymbol: sym + type + k, strike: k, lastPrice: +p.toFixed(2), bid: [3, 5].includes(i % 7) ? 0 : +(p * 0.98).toFixed(4), ask: [3, 6].includes(i % 7) ? 0 : +(p * 1.02).toFixed(4), volume: i % 5 === 0 ? undefined : 100 * i, openInterest: i === 11 ? undefined : i === 3 ? 10 : sym === 'AAPL' ? 1 : type === 'C' && i > 5 && i < 13 ? 90 * i : 110 * i,
      impliedVolatility: i === 15 ? 0.00001 : i === 16 ? 5.5 : iv, inTheMoney: type === 'C' ? k < S : k > S }); } return out; };
  return { optionChain: { result: [{ quote: { regularMarketPrice: S, regularMarketTime: T0 / 1000 - 900, regularMarketChangePercent: -0.84, longName: sym + ' fonu' }, expirationDates: EXPS, options: [{ expirationDate: date, calls: side('C'), puts: side('P') }] }] } };
}
// OKX: options with forward, volatility and open interest; dated futures; perpetuals
const OEX = [utc(2026, 12, 25, 8), utc(2026, 12, 27, 8), utc(2027, 1, 29, 8), utc(2027, 3, 26, 8)], SPOT = { BTC: 45210.5, ETH: 1567.3, SOL: 92.1, XRP: 1.1, DOGE: 0.09 }, oiv = (k, S, ex) => 0.5 + 0.8 * Math.abs(k / S - 1) + 0.05 * (ex === OEX[2]);
function okxOptions(c) {
  const S = SPOT[c], step = c === 'BTC' ? 1000 : 50, out = [];
  for (const ex of OEX) for (let k = Math.round(S / step) * step - 16 * step; k <= S + 16 * step; k += step) for (const t of ['C', 'P']) out.push({ id: `${c}-USD-${ymd(ex)}-${k}-${t}`, ex, k, t, iv: oiv(k, S, ex), fwd: S * 1.004, oi: (k / step % 7) * 10 + (t === 'C' ? 3 : 5) });
  // not to be counted: another contract family, and a contract that expired this morning
  return [...out, { id: `${c}-USD_UM-${ymd(OEX[1])}-1-C`, ex: OEX[1], k: 1, t: 'C', iv: 9, fwd: S, oi: 1e9 + 1 }, { id: `${c}-USD-261224-45000-C`, ex: 0, k: 45000, t: 'C', iv: 9, fwd: S, oi: 1e9 + 1 }];
}
globalThis.fetch = async (url, o = {}) => {
  const u = new URL(url), p = u.pathname, q = u.searchParams; W.calls.push(u.host + p + u.search);
  const res = (b, status = 200, set = []) => ({ ok: status < 400, status, headers: { getSetCookie: () => set }, json: async () => { if (b === undefined) throw new Error('bad json'); return b; }, text: async () => String(b) });
  if ([...W.down].some(d => String(url).includes(d))) return res({}, 503);
  if (u.host === 'fc.yahoo.com') return res('', 404, ['A3=x1; path=/', 'B=y2; secure']);
  if (p === '/v1/test/getcrumb') { assert.equal(o.headers.Cookie, 'A3=x1; B=y2'); return res(W.crumb); }
  if (p.startsWith('/v7/finance/options/')) {
    assert.equal(q.get('crumb'), W.crumb); assert.equal(o.headers.Cookie, 'A3=x1; B=y2'); if (W.bad > 0) { W.bad--; return res({}, 401); }
    return res(chainOf(decodeURIComponent(p.split('/').pop()), +(q.get('date') || EXPS[0])));
  }
  if (p.startsWith('/v8/finance/chart/')) { const s = decodeURIComponent(p.split('/').pop()); return /\d\d\.(CME|CBT|CMX|NYM)$/.test(s) && !OWN[s] && !NEAR[s] ? res({ chart: { result: null, error: { code: 'Not Found' } } }, 404) : res(chart(s, q.get('range'))); }
  const ok = data => res({ code: '0', msg: '', data }), c = (q.get('uly') || q.get('instId') || '').split('-')[0];
  if (p.endsWith('/public/opt-summary')) return ok(okxOptions(c).map(x => ({ instId: x.id, markVol: String(x.iv), fwdPx: String(x.fwd), deltaBS: '0.5', gammaBS: '0.0001', thetaBS: '-20', vegaBS: '30' })));
  if (p.endsWith('/public/open-interest') && q.get('instType') === 'OPTION') return ok(okxOptions(c).filter(x => x.oi % 3).map(x => ({ instId: x.id, oiCcy: String(x.oi) })));
  if (p.endsWith('/market/tickers') && q.get('instType') === 'OPTION') return ok(okxOptions(c).filter(x => x.oi % 3).map(x => ({ instId: x.id, volCcy24h: '1.5' })));
  if (p.endsWith('/market/tickers')) return ok([...['BTC', 'ETH'].flatMap(k => OEX.map((ex, i) => ({ instId: `${k}-USD-${ymd(ex)}`, last: String(SPOT[k] * (i === 2 ? 0.95 : 1.01)), volCcy24h: '12' }))).reverse(), { instId: 'BTC-USDT-261225', last: '1', volCcy24h: '1' }]);
  // the last trade of a dated contract is old and far off, its mark price is right; it settles on the index in USD, which is not the one in USDT
  if (p.endsWith('/public/mark-price')) { assert.equal(q.get('instType'), 'FUTURES'); return ok(['BTC', 'ETH'].flatMap(k => OEX.map((ex, i) => ({ instId: `${k}-USD-${ymd(ex)}`, markPx: W.noMark === `${k}${i}` ? '' : String(SPOT[k] * (1 + 0.002 * (i + 1))) })))); }
  if (p.endsWith('/market/index-tickers')) return ok(c === 'XAU' ? [{ idxPx: '4295.1' }] : [{ idxPx: String(SPOT[c] * (q.get('instId') === `${c}-USD` ? 1 : TETHER)) }]);
  if (p.endsWith('/market/ticker')) return ok([{ last: String(SPOT[c] * TETHER * 1.0004), sodUtc0: String(SPOT[c] * TETHER * 0.98), volCcy24h: '1000' }]);
  if (p.endsWith('/public/funding-rate')) return ok([{ fundingRate: '0.0001', fundingTime: String(T0 + HOUR), ...(c === 'ETH' ? {} : { nextFundingTime: String(T0 + (c === 'SOL' ? 5 : 9) * HOUR) }) }]);
  if (p.endsWith('/public/open-interest')) return ok([{ oiUsd: '2500000' }]);
  throw new Error('bilinmeyen adres ' + url);
};
const TETHER = 1.0009;      // one dollar in USDT
const sum = (l, f) => l.reduce((a, x) => a + f(x), 0), pain = (cs, ps, k) => sum(cs, c => Math.max(0, k - c.k) * c.oi) + sum(ps, p => Math.max(0, p.k - k) * p.oi);
const save = (name, data) => { if (process.env.KAYIT) writeFileSync(join(process.env.KAYIT, `turev_${name}.json`), JSON.stringify({ now: clock.now, t: name, at: clock.now, lists: { us: D.US_UNDERLYINGS, bist: D.BIST_UNDERLYINGS }, data })); };

await run('türev verisi', {
  'Black-Scholes: fiyat ve duyarlılıklar (dağılımdan ve küçük farklardan)': () => {
    for (const [S, K, T, r, sig, q] of [[100, 100, 0.25, 0.04, 0.2, 0], [100, 130, 1, 0.36, 0.4, 0], [4.1, 3.5, 0.08, 0.36, 0.6, 0], [45000, 40000, 0.02, 0, 0.7, 0], [100, 90, 0.5, 0.04, 0.3, 0.02]]) for (const t of ['C', 'P']) {
      const g = D.bs(t, S, K, T, r, sig, q), v = (s = S, tt = T, x = sig) => value(t, s, K, tt, r, x, q), h = S * 0.002;
      near(g.price, v(), S * 2e-5, `${t} fiyat`); near(g.delta, (v(S + h) - v(S - h)) / 2 / h, 2e-3, `${t} delta`); near(g.gamma * S, (v(S + h) - 2 * v() + v(S - h)) / h / h * S, 0.02 * g.gamma * S + 2e-3, `${t} gamma`);
      near(g.vega, (v(S, T, sig + 0.005) - v(S, T, sig - 0.005)) / 0.01 / 100, S * 2e-5, `${t} vega`); near(g.theta, (v(S, T - 1e-4) - v(S, T + 1e-4)) / 2e-4 / 365, S * 2e-5, `${t} teta`);
    }
    for (const bad of [[0, 1, 1, 0, 1], [1, 0, 1, 0, 1], [1, 1, 1, 0, 0], [NaN, 1, 1, 0, 1]]) assert.equal(D.bs('C', ...bad), null);
    const last = D.bs('C', 100, 95, 0, 0.04, 0.2); near(last.price, 5, 0.01, 'vade günü'); assert.ok(Object.values(last).every(Number.isFinite));
  },
  'ABD opsiyonları: vade seçimi, zincir, beklenen hareket, max pain': async () => {
    const d = await D.usOptions('SPY'), S = PRICE.SPY; save('us', d);
    assert.equal(d.exp, EXPS[2], 'iki günden uzak ilk vade'); near(d.days, (EXPS[2] * 1000 + 21 * HOUR - T0) / DAY, 0.06, 'gün: New York kapanışına kadar');
    assert.equal(d.price, S); assert.equal(d.chg, -0.0084); near(d.rate, 0.0361, 1e-9); assert.equal(d.sym, 'SPY'); assert.equal(d.time, T0 - 900e3);
    const mid = o => o.bid > 0 && o.ask > 0 ? (o.bid + o.ask) / 2 : o.lastPrice, full = chainOf('SPY', EXPS[2]).optionChain.result[0].options[0], raw = l => l.map(x => ({ k: x.strike, oi: x.openInterest || 0, v: x.volume || 0, x })), C = raw(full.calls), P = raw(full.puts);
    assert.equal(d.callOi, sum(C, x => x.oi)); assert.equal(d.putOi, sum(P, x => x.oi)); assert.equal(d.callVol, sum(C, x => x.v)); near(d.pcrOi, d.putOi / d.callOi, 1e-4); near(d.pcrVol, d.putVol / d.callVol, 1e-4);
    const best = C.map(x => x.k).reduce((a, k) => pain(C, P, k) < pain(C, P, a) ? k : a); assert.equal(d.maxPain, best);
    assert.equal(d.atmK, 610); const c = d.calls.find(x => x.k === 610), p = d.puts.find(x => x.k === 610); near(d.straddle, c.mid + p.mid, 1e-3); near(d.move, d.straddle / S, 1e-4); near(d.atmIv, IV(610, S), 1e-4);
    assert.equal(d.calls.length, 37); assert.ok(d.calls.every(x => Math.abs(x.k - 610) <= 90), 'tabloda paraya yakın 18+18 satır');
    let bad = 0; for (const x of d.calls) { const o = full.calls.find(y => y.strike === x.k); near(x.mid, mid(o), 1e-3 + 1e-4 * x.mid, 'orta fiyat'); assert.equal(x.itm, x.k < S); if (o.strike === full.calls[15].strike || o.strike === full.calls[16].strike) { bad++; assert.equal(x.iv, null, 'anlamsız oynaklık'); assert.equal(x.delta, null); continue; } near(x.delta, (value('C', S + 1, x.k, d.days / 365, d.rate, x.iv) - value('C', S - 1, x.k, d.days / 365, d.rate, x.iv)) / 2, 0.01, 'delta'); }
    const odd = [...C.map(x => ['C', x]), ...P.map(x => ['P', x])].filter(([, x]) => x.v >= 500 && x.v > x.oi).map(([t, x]) => [t, x.k, x.v * mid(x.x) * 100]).sort((a, b) => b[2] - a[2]);
    assert.ok(odd.length > 4 && odd.length < 8); assert.deepEqual(d.unusual.map(x => [x.type, x.k]), odd.map(x => x.slice(0, 2)), 'olağandışı: hacim açık pozisyondan büyük'); d.unusual.forEach((x, i) => near(x.prem / odd[i][2], 1, 1e-3, 'prim'));
    assert.equal(bad, 2); assert.equal(d.name, 'SPY fonu');
    const width = (ex, h) => Math.max(0.06, 2.5 * IV(610, S) * Math.sqrt((ex * 1000 + h * HOUR - T0) / (365 * DAY)));
    for (const [e, h] of [[2, 21], [3, 21], [4, 20]]) {   // 16:00 in New York is 21:00 UTC in winter, 20:00 from 14 March on
      const x = await D.usOptions('SPY', EXPS[e]), g = D.bs('C', S, 610, (EXPS[e] * 1000 + h * HOUR - T0) / (365 * DAY), d.rate, IV(610, S)); near(x.calls.find(y => y.k === 610).gamma / g.gamma, 1, 1e-4, 'vade sonu saati');
      assert.deepEqual(x.smile.map(y => y.k), C.map(y => y.k).filter(k => Math.abs(k / S - 1) <= width(EXPS[e], h)), 'gülümsemenin genişliği'); assert.ok(x.smile.length > 10);
      for (const y of x.smile) { const no = [15, 16].some(i => full.calls[i].strike === y.k); assert.equal(y.c == null, no || y.k < S * 0.98, 'gülümseme: call'); assert.equal(y.p == null, no || y.k > S * 1.02, 'gülümseme: put'); for (const v of [y.c, y.p]) if (v != null) near(v, IV(y.k, S), 1e-4); }
    }
    assert.deepEqual(d.exps, EXPS);
  },
  'ABD opsiyonları: istenen vade, bilinmeyen ad, yakın vadeden başkası yoksa ilki': async () => {
    const d = await D.usOptions('AAPL', String(EXPS[3])); assert.equal(d.exp, EXPS[3]); assert.equal(d.sym, 'AAPL'); assert.equal(d.unusual.length, 8); assert.deepEqual(d.unusual.map(x => x.prem), d.unusual.map(x => x.prem).sort((a, b) => b - a)); assert.equal((await D.usOptions('AAPL', EXPS[0])).exp, EXPS[0]);
    assert.equal((await D.usOptions('XYZ')).sym, 'SPY'); assert.equal((await D.usOptions('SPY', '123')).exp, EXPS[2]);
    const far = EXPS.splice(2); assert.equal((await D.usOptions('SPY')).exp, EXPS[0]); EXPS.push(...far);
    for (const [days, e] of [[2.5, 2], [1.9, 3]]) { clock.now = EXPS[2] * 1000 - days * DAY; assert.equal((await D.usOptions('SPY')).exp, EXPS[e], `${days} gün kala`); } clock.now = T0;
  },
  'ABD faizi saatte bir okunur, okunamazsa %4': async () => {
    const asked = () => W.calls.filter(x => x.includes('%5EIRX')).length, rate = async () => { W.calls = []; return (await D.usOptions('SPY')).rate; };
    clock.now = T0 + 10 * DAY; near(await rate(), 0.0361, 1e-9); assert.equal(asked(), 1); clock.now += 59 * 60e3; near(await rate(), 0.0361, 1e-9); assert.equal(asked(), 0); clock.now += 2 * 60e3; await rate(); assert.equal(asked(), 1);
    clock.now += 61 * 60e3; W.down.add('%5EIRX'); assert.equal(await rate(), 0.04); W.down.clear(); clock.now += 61 * 60e3; near(await rate(), 0.0361, 1e-9); clock.now = T0;
  },
  'Yahoo oturumu reddederse bir kez yenilenir, sonra hata': async () => {
    await D.usOptions('SPY'); W.bad = 1; W.calls = []; await D.usOptions('SPY'); assert.equal(W.calls.filter(x => x.includes('getcrumb')).length, 1);
    W.bad = 9; await assert.rejects(() => D.usOptions('SPY'), /HTTP 401/); W.bad = 0;
    W.calls = []; clock.now += 29 * 60e3; await D.usOptions('SPY'); assert.equal(W.calls.filter(x => x.includes('getcrumb')).length, 0); clock.now += 2 * 60e3; await D.usOptions('SPY'); assert.equal(W.calls.filter(x => x.includes('getcrumb')).length, 1, 'oturum yarım saatte bir yenilenir'); clock.now = T0;
    W.crumb = '<html>'; W.bad = 1; await assert.rejects(() => D.usOptions('SPY'), /oturumu açılamadı/); W.crumb = 'abc/='; W.bad = 0;
  },
  'kripto opsiyonları: dolar fiyatı, vade yapısı, açık pozisyon': async () => {
    const d = await D.cryptoOptions('BTC'), S = SPOT.BTC, rows = okxOptions('BTC').filter(x => x.ex > T0 && !x.id.includes('_UM')), oi = x => x.oi % 3 ? x.oi : 0, ex = OEX[1]; save('kripto', d);
    assert.equal(d.exp, ymd(ex), 'iki günden uzak ilk vade'); assert.deepEqual(d.exps, OEX.map(ymd)); near(d.days, (ex - T0) / DAY, 0.06); near(d.fwd, S * 1.004, 1); assert.equal(d.price, S);
    near(d.callOi, sum(rows.filter(x => x.t === 'C'), oi), 0.1); near(d.putOi, sum(rows.filter(x => x.t === 'P'), oi), 0.1); near(d.pcrOi, d.putOi / d.callOi, 1e-3);
    const ch = rows.filter(x => x.ex === ex).map(x => ({ ...x, oi: oi(x) })), C = ch.filter(x => x.t === 'C'), P = ch.filter(x => x.t === 'P'); assert.equal(d.maxPain, C.map(x => x.k).reduce((a, k) => pain(C, P, k) < pain(C, P, a) ? k : a));
    assert.equal(d.atmK, 45000); const usd = (t, k) => value(t, S * 1.004, k, (ex - T0) / DAY / 365, 0, oiv(k, S, ex)); near(d.straddle, usd('C', 45000) + usd('P', 45000), 0.5); near(d.move, d.straddle / S, 1e-4);
    near(d.atmIv, oiv(45000, S, ex), 1e-4); assert.deepEqual(d.smile.map(x => x.k), C.map(x => x.k).filter(k => Math.abs(k / S - 1) <= 0.3)); assert.ok(d.smile.length > 20); for (const x of d.smile) for (const v of [x.c, x.p]) near(v, oiv(x.k, S, ex), 1e-4, 'gülümseme');
    for (const [l, r] of [[d.calls, C], [d.puts, P]]) assert.deepEqual(l.map(x => x.k), r.map(x => x.k).filter(k => Math.abs(k / S - 1) <= 0.2), 'tablo: ±%20'); for (const x of d.calls) { near(x.mark, usd('C', x.k), 0.002 * x.mark + 0.5, 'call'); assert.equal(x.itm, x.k < S); }
    for (const x of d.puts) { near(x.mark, usd('P', x.k), 0.002 * x.mark + 0.5, 'put'); assert.equal(x.itm, x.k > S); const o = oi(P.find(y => y.k === x.k)); assert.equal(x.oi, o ? P.find(y => y.k === x.k).oi : 0); assert.equal(x.vol, o ? 1.5 : 0, 'hiç işlem görmeyen opsiyon: 0'); assert.ok(Math.abs(x.k / S - 1) <= 0.2); }
    assert.deepEqual(d.term.map(x => x.d), OEX.map(ymd)); OEX.forEach((e, i) => { near(d.term[i].iv, oiv(45000, S, e), 1e-4); near(d.term[i].days, (e - T0) / DAY, 0.06); });
    const e = await D.cryptoOptions('ETH', ymd(OEX[2])); assert.equal(e.sym, 'ETH'); assert.equal(e.exp, ymd(OEX[2])); assert.equal((await D.cryptoOptions('DOGE')).sym, 'BTC');
    clock.now = ex - 1.5 * DAY; assert.equal((await D.cryptoOptions('BTC')).exp, ymd(OEX[2]), 'bir buçuk gün kalan vade seçilmez'); clock.now = T0;
  },
  'BIST opsiyonları (teorik): vadeler ay sonu iş günü, put-call eşitliği': async () => {
    const d = await D.bistOptions('THYAO.IS', '1'), S = d.price; save('bist', d); assert.equal(S, PRICE['THYAO.IS']); assert.ok(d.theo);
    assert.deepEqual(d.exps, [utc(2026, 12, 31, 15), utc(2027, 1, 29, 15), utc(2027, 2, 26, 15), utc(2027, 3, 31, 15)]); assert.equal(d.exp, d.exps[1]); assert.equal(d.expIdx, 1);
    const T = (d.exp - T0) / (365 * DAY), c = W.px['THYAO.IS'], hv = n => { const r = c.slice(-(n + 1)).map((x, i, a) => i ? Math.log(x / a[i - 1]) : null).slice(1), m = sum(r, x => x) / n; return Math.sqrt(sum(r, x => (x - m) ** 2) / (n - 1) * 252); };
    near(d.hv20, hv(20), 1e-4); near(d.hv60, hv(60), 1e-4); near(d.hv250, hv(249), 2e-3); near(d.sig, Math.max(hv(20), hv(60)), 1e-4); near(d.fwd, S * Math.exp(0.36 * T), 0.02); near(d.move, d.sig * Math.sqrt(T), 1e-4);
    assert.equal(d.rows.length, 17); for (const r of d.rows) { near(r.c - r.p, S - r.k * Math.exp(-0.36 * T), 0.02, 'put-call'); near(r.c, value('C', S, r.k, T, 0.36, d.sig), 0.02, 'call'); near(r.cd - r.pd, 1, 1e-3); }
    near(d.chg, c.at(-1) / c.at(-2) - 1, 1e-5); assert.equal(d.spark.length, 90);
    near(d.days, T * 365, 0.06); PRICE['TUPRS.IS'] = 640;
    for (const [s, step] of [['SASA.IS', 0.1], ['SISE.IS', 0.5], ['THYAO.IS', 2], ['TUPRS.IS', 10], ['XU030.IS', 250]]) { const x = await D.bistOptions(s, '9'); assert.equal(x.expIdx, 3); assert.ok(x.rows.every(r => r.k > 0 && r.c > 0 && r.p >= 0), s); x.rows.slice(1).forEach((r, i) => near(r.k - x.rows[i].k, step, 1e-9, `${s} adımı`)); near(x.rows[8].k, x.price, step / 2 + 1e-9, 'ortadaki satır'); }
    PRICE['ISCTR.IS'] = 0.55; assert.deepEqual((await D.bistOptions('ISCTR.IS')).rows.map(r => r.k), Array.from({ length: 14 }, (_, i) => +(0.1 * (i + 1)).toFixed(1)), 'sıfırın altında kullanım fiyatı yok');
    clock.now = utc(2026, 12, 29, 9); assert.equal((await D.bistOptions('THYAO.IS')).exps[0], utc(2027, 1, 29, 15), 'üç günden yakın vade atlanır'); clock.now = utc(2027, 7, 1); assert.equal((await D.bistOptions('THYAO.IS')).exps[0], utc(2027, 7, 30, 15), 'cumartesi biten ay: cuma'); clock.now = T0;
  },
  'varantlar (teorik): kaldıraç, başa baş, dönüşüm oranı': async () => {
    const d = await D.bistWarrants('THYAO.IS'), S = d.price; save('varant', d); assert.ok(d.theo, 'sayfa teorik diye yazar'); assert.equal(d.ratio, 0.1); assert.equal((await D.bistWarrants('XU030.IS')).ratio, 0.001); assert.equal((await D.bistWarrants('SASA.IS')).ratio, 1);
    // three expiries × (5 calls + 4 puts), without those cheaper than one kuruş
    const E = [utc(2026, 12, 31, 15), utc(2027, 2, 26, 15), utc(2027, 5, 31, 15)], all = E.flatMap(ex => [...[0.95, 1, 1.05, 1.1, 1.2].map(m => ['C', m]), ...[1.05, 1, 0.95, 0.9].map(m => ['P', m])].map(([t, m]) => ({ t, ex, k: +(S * m).toPrecision(3) })));
    const real = all.filter(x => value(x.t, S, x.k, (x.ex - T0) / (365 * DAY), 0.36, d.sig) * 0.1 >= 0.01); assert.ok(real.length < 27); assert.deepEqual(d.list.map(w => [w.type, w.ex, w.k]), real.map(x => [x.t, x.ex, x.k]));
    for (const w of d.list) {
      const T = (w.ex - T0) / (365 * DAY), at = (s, dt = 0) => value(w.type, S * s, w.k, T + dt, 0.36, d.sig), v = at(1); assert.equal(w.days, Math.round(T * 365)); near(w.price, v * 0.1, 0.002, 'fiyat'); near(w.gearing, S / v, 0.01 * S / v);
      near(w.lev, Math.abs(at(1.001) - at(0.999)) / 0.002 / v, 0.003 * w.lev, 'kaldıraç: dayanak %1 oynarsa'); near(w.be, w.type === 'C' ? w.k + v : w.k - v, 0.05); near(w.beMove, w.be / S - 1, 1e-3); near(w.thetaPct, (at(1, -1e-4) - at(1, 1e-4)) / 2e-4 / 365 / v, 0.01 * Math.abs(w.thetaPct) + 2e-4, 'günlük erime');
      assert.equal(w.moneyness, Math.abs(w.k / S - 1) < 0.01 ? 'ATM' : (w.type === 'C') === (w.k < S) ? 'ITM' : 'OTM');
    }
  },
  'vadeliler: günlük/haftalık değişim, baz, fonlama, gram altın': async () => {
    const d = await D.futures(); save('vadeli', d); const es = d.global.find(x => x.sym === 'ES=F');
    // day, week and line of the contract itself, never the jump of the continuous symbol (+7%)
    for (const [s, [, o]] of Object.entries(FUT)) { const x = d.global.find(g => g.sym === s), c = W.px[o]; near(x.d1, c.at(-1) / c.at(-2) - 1, 1e-5, s); near(x.w1, c.at(-1) / c.at(-6) - 1, 1e-5, s + ' hafta'); assert.equal(x.spark.length, 22); x.spark.forEach((v, i) => near(v / c[i], 1, 1e-5, s + ' çizgi')); assert.equal(x.price, price(s)); }
    const dx = d.global.find(x => x.sym === 'DX-Y.NYB'), dc = W.px['DX-Y.NYB']; near(dx.d1, dc.at(-1) / dc.at(-2) - 1, 1e-5); near(dx.w1, dc.at(-1) / dc.at(-6) - 1, 1e-5);
    const asked = W.calls.map(u => /chart\/([A-Z0-9]+\d\d\.(?:CME|CBT|CMX|NYM))/.exec(u)?.[1]).filter(Boolean); assert.deepEqual([...asked].sort(), [...Object.keys(OWN), 'RTYZ26.CME', 'BZG27.NYM'].sort(), 'her kontrat bir kez, adı kesik ikisinde iki aday');
    near(es.basis, 6151.25 / 6120 - 1, 1e-6); assert.equal(d.global.find(x => x.sym === 'GC=F').basis, null); assert.equal(d.global.length, 15);
    const b = d.perps.find(x => x.c === 'BTC'); near(b.fundingApr, 0.0001 * 3 * 365, 1e-9); near(d.perps.find(x => x.c === 'SOL').fundingApr, 0.0001 * 6 * 365, 1e-9, 'dört saatte bir ödeyen'); near(d.perps.find(x => x.c === 'ETH').fundingApr, 0.0001 * 3 * 365, 1e-9, 'süre bilinmiyorsa 8 saat'); near(b.prem, 0.0004, 1e-7); near(b.d1, 1.0004 / 0.98 - 1, 1e-5); near(b.vol, 1000 * SPOT.BTC * TETHER * 1.0004, 1);
    assert.deepEqual(d.cryptoDated.map(x => x.id), ['BTC', 'ETH'].flatMap(k => OEX.map(ex => `${k}-USD-${ymd(ex)}`)), 'sadece BTC-USD ve ETH-USD tarihli, vade sırasıyla'); for (const x of d.cryptoDated) { near(x.vol, 12 * x.px, 1e-6); const i = OEX.map(ymd).indexOf(x.id.split('-')[2]), days = (OEX[i] - T0) / DAY; near(x.px, SPOT[x.c] * (1 + 0.002 * (i + 1)), 1e-6, 'işaret fiyatı'); near(x.basis, 0.002 * (i + 1), 1e-6); near(x.days, days, 0.06); if (days > 1) near(x.apr, 0.002 * (i + 1) * 365 / days, 1e-3); else assert.equal(x.apr, null); }
    const v = (code, i) => d.viop.filter(x => x.code === code)[i], T = i => (d.viop.filter(x => x.code === 'XU030')[i].ex - T0) / (365 * DAY); near(v('XU030', 1).fut, 13250.5 * Math.exp(0.36 * T(1)), 1); near(v('USDTRY', 2).fut, 47.2 * Math.exp((0.36 - 0.0361) * T(2)), 0.01); near(v('EURTRY', 0).fut, 55.4 * Math.exp(0.34 * T(0)), 0.01); near(v('XAUTRYG', 0).spot, 4295.1 / 31.1034768 * 47.2, 0.05, 'gram altın: vadelisi değil bugünkü fiyat'); near(v('XAUTRYG', 1).fut, v('XAUTRYG', 1).spot * Math.exp((0.36 - 0.0361) * T(1)), 0.1);
    for (const x of d.viop) { near(x.prem, x.fut / x.spot - 1, 1e-4); assert.equal(x.days, Math.round((x.ex - T0) / DAY)); }
    assert.equal(d.viop.length, 12); assert.equal(d.rateTr, 0.36);
  },
  // After the session of 31 Dec 2026 the candle of the day had its close, but zeros for open, high and low: copper's +10.0% was shown as +10.9%, the S&P's −1.2% as −2.0%.
  // A day without trading is filled with zeros as well, and there the last real candle is the day of the price
  'günün mumu yarım gelirse ya da ardından tatil gelirse gün, hafta ve çizgi aynı kalır': async () => {
    const full = (await D.futures()).global.map(({ sym, d1, w1, spark }) => ({ sym, d1, w1, spark })); assert.ok(full.every(x => x.d1 && x.w1 && x.spark.length === 22));
    for (const how of ['bare', 'holiday']) { W[how] = true; const g = (await D.futures()).global; W[how] = false; assert.deepEqual(g.map(({ sym, d1, w1, spark }) => ({ sym, d1, w1, spark })), full, how); }
    W.empty = 'DX-Y.NYB'; const g = (await D.futures()).global; W.empty = null; assert.deepEqual(g.find(x => x.sym === 'DX-Y.NYB'), { sym: 'DX-Y.NYB', name: 'Dolar endeksi', group: 'Döviz', price: W.px['DX-Y.NYB'].at(-1), d1: null, w1: null, spark: [], basis: null, spot: null }, 'hiç mum yok: fiyat kalır');
    assert.equal(g.filter(x => x.error || x.d1 == null).length, 1);
  },
  'bir kaynak susarsa öbürleri kalır, boş alan boş görünür': async () => {
    W.down = new Set(['CL%3DF', 'XU030', 'instId=ETH-USD', 'instId=XAU-USD', 'HGH27']); const d = await D.futures(); W.down.clear(); save('vadeli_eksik', d);
    assert.ok(d.global.find(x => x.sym === 'CL=F').error); assert.equal(d.global.filter(x => !x.error).length, 14); assert.ok(!d.viop.some(x => x.code === 'XU030')); assert.equal(d.spots.XU030, undefined);
    // the contract does not answer: the day's change comes from Yahoo's own number, not from candles of two contracts; gold's index does not answer: the future
    { const x = d.global.find(g => g.sym === 'HG=F'), c = W.px['HG=F']; near(x.d1, c.at(-1) / (c.at(-2) / 1.07) - 1, 1e-5); near(x.w1, c.at(-1) / c.at(-6) - 1, 1e-5); } near(d.viop.find(x => x.code === 'XAUTRYG').spot, 4310.5 / 31.1034768 * 47.2, 0.05);
    assert.equal(d.perps.filter(x => x.error).length, 1); assert.ok(d.cryptoDated.filter(x => x.c === 'ETH').every(x => x.basis === null && x.apr === null)); assert.ok(d.cryptoDated.filter(x => x.c === 'BTC').every(x => x.basis > 0));
    // no mark price at all, or an empty one for one contract: its columns stay empty, the rest of the tab is there
    W.down = new Set(['mark-price']); const m = await D.futures(); W.down.clear(); assert.equal(m.cryptoDated.length, 8); assert.ok(m.cryptoDated.every(x => x.px === null && x.basis === null && x.apr === null)); assert.equal(m.perps.filter(x => x.error).length, 0); assert.equal(m.viop.length, 12);
    W.noMark = 'BTC2'; const e = await D.futures(); W.noMark = null; assert.deepEqual(e.cryptoDated.filter(x => x.basis === null || x.apr === null && x.days > 1).map(x => x.id), [`BTC-USD-${ymd(OEX[2])}`]); assert.ok(e.cryptoDated.every(x => (x.px === null) === (x.basis === null)));
    W.down = new Set(['public/opt-summary']); await assert.rejects(() => D.cryptoOptions('BTC'), /HTTP 503/); W.down.clear();
  },
});
