// Derivatives panel data (read-only, nothing is ever traded): options, warrants and futures.
// Sources, all free and key-free:
//   Yahoo Finance  US option chains (needs a session cookie + crumb), futures and index prices, US T-bill rate
//   OKX            BTC / ETH options (mark IV and greeks), dated futures, perpetual funding and open interest
// Borsa İstanbul VİOP options/futures and BIST warrants have no free live feed reachable from here, so those
// rows are THEORETICAL prices (Black-Scholes / cost of carry) from the underlying's price, its historical
// volatility and the TCMB policy rate. The panel labels them as such.
import { chart, dayAt, dayChg, pool } from './stocks/data.js';

export const TCMB_RATE = 0.36;          // TCMB one-week repo rate, held at 36% on 10 Dec 2026 (next decision 21 Jan 2027)
export const TCMB_NOTE = 'TCMB politika faizi %36 (10 Ara 2026 kararı)';
const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36', Accept: '*/*' };
const OKX = 'https://www.okx.com/api/v5';
const Y = 'https://query2.finance.yahoo.com';
const YEAR = 365 * 864e5;

async function get(url, opt = {}) {
  const r = await fetch(url, { headers: { ...UA, ...(opt.headers || {}) }, signal: AbortSignal.timeout(opt.ms || 12000) });
  if (!r.ok) throw new Error(`${new URL(url).host} HTTP ${r.status}`);
  return r.json();
}
const okx = async path => { const j = await get(OKX + path); if (j.code !== '0') throw new Error(`OKX ${j.code} ${j.msg}`); return j.data; };

// ---------- Black-Scholes (with dividend / foreign-rate yield q) ----------
const nd = x => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
function ncdf(x) { // Abramowitz-Stegun 7.1.26, error < 1e-7
  const k = 1 / (1 + 0.2316419 * Math.abs(x));
  const p = k * (0.319381530 + k * (-0.356563782 + k * (1.781477937 + k * (-1.821255978 + k * 1.330274429))));
  const c = 1 - nd(x) * p;
  return x >= 0 ? c : 1 - c;
}
export function bs(type, S, K, T, r, sig, q = 0) {
  if (!(S > 0 && K > 0 && sig > 0)) return null;
  T = Math.max(T, 1 / 365 / 24);
  const st = sig * Math.sqrt(T), d1 = (Math.log(S / K) + (r - q + sig * sig / 2) * T) / st, d2 = d1 - st;
  const dq = Math.exp(-q * T), dr = Math.exp(-r * T), call = type === 'C';
  const price = call ? S * dq * ncdf(d1) - K * dr * ncdf(d2) : K * dr * ncdf(-d2) - S * dq * ncdf(-d1);
  const delta = call ? dq * ncdf(d1) : dq * (ncdf(d1) - 1);
  const gamma = dq * nd(d1) / (S * st);
  const vega = S * dq * nd(d1) * Math.sqrt(T) / 100;                         // per 1 vol point
  const theta = (-S * dq * nd(d1) * sig / (2 * Math.sqrt(T))
    + (call ? q * S * dq * ncdf(d1) - r * K * dr * ncdf(d2) : -q * S * dq * ncdf(-d1) + r * K * dr * ncdf(-d2))) / 365; // per day
  return { price, delta, gamma, vega, theta };
}
const r4 = x => x == null || !isFinite(x) ? null : +x.toPrecision(5);

// Annualised volatility of daily log returns over the last n days.
function histVol(k, n) {
  const c = k.slice(-(n + 1)).map(x => x.c), r = [];
  for (let i = 1; i < c.length; i++) r.push(Math.log(c[i] / c[i - 1]));
  if (r.length < 5) return null;
  const m = r.reduce((a, b) => a + b, 0) / r.length;
  return Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / (r.length - 1) * 252);
}

// ---------- Yahoo session (US option chains need a cookie + crumb) ----------
let ysess = null;
async function yahooSession(force) {
  if (ysess && !force && Date.now() - ysess.t < 30 * 60e3) return ysess;
  const r = await fetch('https://fc.yahoo.com', { headers: UA, redirect: 'manual', signal: AbortSignal.timeout(10000) }).catch(() => null);
  const set = r?.headers.getSetCookie?.() || [];
  const cookie = set.map(c => c.split(';')[0]).join('; ');
  const cr = await fetch('https://query1.finance.yahoo.com/v1/test/getcrumb', { headers: { ...UA, Cookie: cookie }, signal: AbortSignal.timeout(10000) });
  const crumb = (await cr.text()).trim();
  if (!cr.ok || !crumb || crumb.includes('<')) throw new Error('Yahoo oturumu açılamadı');
  return (ysess = { cookie, crumb, t: Date.now() });
}
async function yOptions(sym, date) {
  for (let i = 0; i < 2; i++) {
    const s = await yahooSession(i > 0);
    try {
      const j = await get(`${Y}/v7/finance/options/${encodeURIComponent(sym)}?crumb=${encodeURIComponent(s.crumb)}${date ? `&date=${date}` : ''}`, { headers: { Cookie: s.cookie } });
      const res = j.optionChain?.result?.[0];
      if (!res) throw new Error('opsiyon verisi yok');
      return res;
    } catch (e) { if (i) throw e; }
  }
}

// US risk-free rate: 13-week T-bill (^IRX, in percent).
let irx = null;
async function usRate() {
  if (irx && Date.now() - irx.t < 3600e3) return irx.v;
  try { const c = await chart('^IRX', '5d'); irx = { v: c.price / 100, t: Date.now() }; } catch { irx = { v: 0.04, t: Date.now() }; }
  return irx.v;
}

// ---------- US options ----------
export const US_UNDERLYINGS = ['SPY', 'QQQ', 'IWM', 'AAPL', 'NVDA', 'TSLA', 'MSFT', 'AMZN', 'META', 'GOOGL', 'AMD', 'PLTR', 'GLD', 'TLT'];

function maxPain(calls, puts) {
  const ks = [...new Set([...calls, ...puts].map(o => o.strike))].sort((a, b) => a - b);
  let best = null;
  for (const k of ks) {
    const pain = calls.reduce((a, o) => a + Math.max(0, k - o.strike) * (o.openInterest || 0), 0)
      + puts.reduce((a, o) => a + Math.max(0, o.strike - k) * (o.openInterest || 0), 0);
    if (!best || pain < best.pain) best = { k, pain };
  }
  return best?.k ?? null;
}

export async function usOptions(sym = 'SPY', exp) {
  sym = US_UNDERLYINGS.includes(sym) ? sym : 'SPY';
  const first = await yOptions(sym);
  const exps = first.expirationDates || [];
  const date = exps.includes(+exp) ? +exp : exps.find(d => d * 1000 - Date.now() > 2 * 864e5) ?? exps[0];
  const res = date === exps[0] && first.options?.[0]?.expirationDate === date ? first : await yOptions(sym, date);
  const q = res.quote || {}, S = q.regularMarketPrice;
  const o = res.options?.[0] || { calls: [], puts: [] };
  const r = await usRate();
  // Yahoo's expiry is midnight UTC of the day; the options trade until 16:00 New York
  const noon = date * 1000 + 18 * 36e5, close = noon + (16 - +new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', hourCycle: 'h23' }).format(noon)) * 36e5;
  const T = Math.max((close - Date.now()) / YEAR, 1 / 24 / 365);
  const row = (x, type) => {
    const mid = x.bid > 0 && x.ask > 0 ? (x.bid + x.ask) / 2 : x.lastPrice;
    const iv = x.impliedVolatility > 0.01 && x.impliedVolatility < 5 ? x.impliedVolatility : null;
    const g = iv ? bs(type, S, x.strike, T, r, iv) : null;
    return { k: x.strike, last: x.lastPrice, bid: x.bid, ask: x.ask, mid: r4(mid), vol: x.volume || 0, oi: x.openInterest || 0, iv: r4(iv),
      itm: !!x.inTheMoney, delta: r4(g?.delta), gamma: r4(g?.gamma), theta: r4(g?.theta), vega: r4(g?.vega), sym: x.contractSymbol };
  };
  const calls = o.calls.map(x => row(x, 'C')), puts = o.puts.map(x => row(x, 'P'));
  const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  // ATM: strike nearest the price; expected move = ATM straddle
  const ks = [...new Set([...calls, ...puts].map(x => x.k))].sort((a, b) => a - b);
  const atmK = ks.reduce((b, k) => Math.abs(k - S) < Math.abs(b - S) ? k : b, ks[0]);
  const ac = calls.find(x => x.k === atmK), ap = puts.find(x => x.k === atmK);
  const straddle = ac?.mid != null && ap?.mid != null ? ac.mid + ap.mid : null;
  const atmIv = [ac?.iv, ap?.iv].filter(Boolean);
  // unusual activity: volume above open interest with real size
  const unusual = [...calls.map(x => ({ ...x, type: 'C' })), ...puts.map(x => ({ ...x, type: 'P' }))]
    .filter(x => x.vol >= 500 && x.vol > x.oi).sort((a, b) => b.vol * (b.mid || 0) - a.vol * (a.mid || 0)).slice(0, 8)
    .map(x => ({ type: x.type, k: x.k, vol: x.vol, oi: x.oi, iv: x.iv, prem: Math.round(x.vol * (x.mid || 0) * 100) }));
  // keep the strikes near the money for the table, all of them for the smile (with a sane IV)
  const ai = ks.indexOf(atmK), lo = ks[Math.max(0, ai - 18)], hi = ks[Math.min(ks.length - 1, ai + 18)];
  const near = x => x.k >= lo && x.k <= hi;
  const smile = ks.filter(k => Math.abs(k / S - 1) <= Math.max(0.06, 2.5 * (atmIv[0] || 0.2) * Math.sqrt(T))).map(k => {
    const c = calls.find(x => x.k === k), p = puts.find(x => x.k === k);
    return { k, c: k >= S * 0.98 ? c?.iv ?? null : null, p: k <= S * 1.02 ? p?.iv ?? null : null };
  });
  const cOi = sum(calls, x => x.oi), pOi = sum(puts, x => x.oi), cV = sum(calls, x => x.vol), pV = sum(puts, x => x.vol);
  return {
    sym, name: q.longName || q.shortName || sym, price: S, time: (q.regularMarketTime || 0) * 1000,
    chg: q.regularMarketChangePercent != null ? q.regularMarketChangePercent / 100 : null, rate: r, exps, exp: date, days: +(T * 365).toFixed(1), atmK, atmIv: atmIv.length ? r4(atmIv.reduce((a, b) => a + b) / atmIv.length) : null,
    straddle: r4(straddle), move: straddle && S ? r4(straddle / S) : null,
    pcrOi: cOi ? r4(pOi / cOi) : null, pcrVol: cV ? r4(pV / cV) : null, callOi: cOi, putOi: pOi, callVol: cV, putVol: pV,
    maxPain: maxPain(o.calls, o.puts), unusual, smile,
    calls: calls.filter(near), puts: puts.filter(near),
  };
}

// ---------- Crypto options (OKX) ----------
export async function cryptoOptions(ccy = 'BTC', exp) {
  ccy = ccy === 'ETH' ? 'ETH' : 'BTC';
  const uly = `${ccy}-USD`;
  const [sum, oi, tk, idx] = await Promise.all([
    okx(`/public/opt-summary?uly=${uly}`), okx(`/public/open-interest?instType=OPTION&uly=${uly}`),
    okx(`/market/tickers?instType=OPTION&uly=${uly}`), okx(`/market/index-tickers?instId=${uly}`),
  ]);
  const S = +idx[0].idxPx;
  const oiBy = Object.fromEntries(oi.map(x => [x.instId, +x.oiCcy])), vBy = Object.fromEntries(tk.map(x => [x.instId, +x.volCcy24h]));
  // classic coin-margined contracts only: BTC-USD-261225-50000-C
  const rows = sum.filter(x => /^[A-Z]+-USD-\d{6}-[\d.]+-[CP]$/.test(x.instId)).map(x => {
    const [, , d, k, t] = x.instId.split('-');
    const ex = Date.UTC(2000 + +d.slice(0, 2), +d.slice(2, 4) - 1, +d.slice(4, 6), 8);
    return { id: x.instId, d, ex, k: +k, type: t, iv: +x.markVol, fwd: +x.fwdPx, delta: +x.deltaBS, gamma: +x.gammaBS, theta: +x.thetaBS, vega: +x.vegaBS, oi: oiBy[x.instId] || 0, vol: vBy[x.instId] || 0 };
  }).filter(x => x.ex > Date.now());
  const exps = [...new Set(rows.map(x => x.d))].sort();
  const d = exps.includes(exp) ? exp : exps.find(e => rows.find(x => x.d === e).ex - Date.now() > 2 * 864e5) ?? exps[0];
  const ch = rows.filter(x => x.d === d), fwd = ch[0]?.fwd || S, T = Math.max((ch[0]?.ex - Date.now()) / YEAR, 1 / 365);
  const usd = x => { const p = bs(x.type, fwd, x.k, T, 0, x.iv); return p ? r4(p.price) : null; };
  const side = t => ch.filter(x => x.type === t && Math.abs(x.k / S - 1) <= 0.2).sort((a, b) => a.k - b.k)
    .map(x => ({ k: x.k, iv: r4(x.iv), mark: usd(x), delta: r4(x.delta), gamma: r4(x.gamma), theta: r4(x.theta), vega: r4(x.vega), oi: r4(x.oi), vol: r4(x.vol), itm: x.type === 'C' ? x.k < S : x.k > S }));
  const ks = [...new Set(ch.map(x => x.k))].sort((a, b) => a - b);
  const atmK = ks.reduce((b, k) => Math.abs(k - S) < Math.abs(b - S) ? k : b, ks[0]);
  const ac = ch.find(x => x.k === atmK && x.type === 'C'), ap = ch.find(x => x.k === atmK && x.type === 'P');
  const straddle = ac && ap ? usd(ac) + usd(ap) : null;
  const cOi = rows.filter(x => x.type === 'C').reduce((a, x) => a + x.oi, 0), pOi = rows.filter(x => x.type === 'P').reduce((a, x) => a + x.oi, 0);
  // ATM IV per expiry = term structure
  const term = exps.map(e => {
    const xs = rows.filter(x => x.d === e); if (!xs.length) return null;
    const k = xs.reduce((b, x) => Math.abs(x.k - S) < Math.abs(b.k - S) ? x : b, xs[0]).k;
    const iv = xs.filter(x => x.k === k).map(x => x.iv);
    return { d: e, days: +((xs[0].ex - Date.now()) / 864e5).toFixed(1), iv: r4(iv.reduce((a, b) => a + b, 0) / iv.length) };
  }).filter(Boolean);
  const smile = ks.filter(k => Math.abs(k / S - 1) <= 0.3).map(k => ({ k, c: r4(ch.find(x => x.k === k && x.type === 'C')?.iv), p: r4(ch.find(x => x.k === k && x.type === 'P')?.iv) }));
  return {
    sym: ccy, name: `${ccy} opsiyonları (OKX)`, price: S, fwd: r4(fwd), exps, exp: d, days: +(T * 365).toFixed(1), atmK, atmIv: r4(ac && ap ? (ac.iv + ap.iv) / 2 : ac?.iv),
    straddle: r4(straddle), move: straddle ? r4(straddle / S) : null, pcrOi: cOi ? r4(pOi / cOi) : null, callOi: r4(cOi), putOi: r4(pOi),
    maxPain: maxPain(ch.filter(x => x.type === 'C').map(x => ({ strike: x.k, openInterest: x.oi })), ch.filter(x => x.type === 'P').map(x => ({ strike: x.k, openInterest: x.oi }))),
    term, smile, calls: side('C'), puts: side('P'), unit: ccy,
  };
}

// ---------- BIST: theoretical options and warrants ----------
export const BIST_UNDERLYINGS = ['XU030.IS', 'XU100.IS', 'THYAO.IS', 'AKBNK.IS', 'GARAN.IS', 'ASELS.IS', 'EREGL.IS', 'KCHOL.IS', 'TUPRS.IS', 'SISE.IS', 'BIMAS.IS', 'YKBNK.IS', 'ISCTR.IS', 'SAHOL.IS', 'FROTO.IS', 'PGSUS.IS', 'TCELL.IS', 'SASA.IS'];
const isIndex = s => s.startsWith('XU');

// Last business day (Mon-Fri) of the month m months from now, 18:00 Istanbul (15:00 UTC); public holidays ignored.
function monthEnd(m) {
  const n = new Date(); const d = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + m + 1, 0, 15));
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() - 1);
  return d.getTime();
}
function bistExpiries() {
  const out = [];
  for (let m = 0; out.length < 4; m++) { const t = monthEnd(m); if (t - Date.now() > 3 * 864e5) out.push(t); }
  return out;
}

async function bistBase(sym) {
  sym = BIST_UNDERLYINGS.includes(sym) ? sym : 'XU030.IS';
  const c = await chart(sym, '1y');
  const hv20 = histVol(c.k, 20), hv60 = histVol(c.k, 60), hv250 = histVol(c.k, 250);
  // volatility used for the theoretical prices: the larger of the 20- and 60-day values (warrant issuers price above realised vol)
  const sig = Math.max(hv20 || 0, hv60 || 0) || hv250 || 0.35;
  return { sym, name: c.name, price: c.price, chg: r4(dayChg(c)), time: c.time, hv20: r4(hv20), hv60: r4(hv60), hv250: r4(hv250), sig: r4(sig),
    spark: c.k.slice(-90).map(x => +x.c.toFixed(2)) };
}

export async function bistOptions(sym, expIdx = 0) {
  const b = await bistBase(sym), exps = bistExpiries(), ex = exps[Math.min(+expIdx || 0, exps.length - 1)];
  const T = (ex - Date.now()) / YEAR, S = b.price, r = TCMB_RATE;
  // strike grid: VİOP-style steps around the price
  const step = S > 5000 ? 250 : S > 500 ? 10 : S > 100 ? 2 : S > 20 ? 0.5 : 0.1;
  const atm = Math.round(S / step) * step, ks = [];
  for (let i = -8; i <= 8; i++) ks.push(+(atm + i * step).toFixed(2));
  const row = k => {
    const c = bs('C', S, k, T, r, b.sig), p = bs('P', S, k, T, r, b.sig);
    return { k, c: r4(c.price), cd: r4(c.delta), p: r4(p.price), pd: r4(p.delta), gamma: r4(c.gamma), theta: r4(c.theta), ptheta: r4(p.theta), vega: r4(c.vega) };
  };
  const fwd = S * Math.exp(r * T);
  return { ...b, theo: true, rate: r, rateNote: TCMB_NOTE, exps, exp: ex, expIdx: exps.indexOf(ex), days: +(T * 365).toFixed(1), fwd: r4(fwd), atmK: atm,
    rows: ks.filter(k => k > 0).map(row), move: r4(b.sig * Math.sqrt(T)) };
}

// Warrants: covered calls/puts as BIST issuers list them (conversion ratio, 1-6 months), priced theoretically.
export async function bistWarrants(sym) {
  const b = await bistBase(sym), S = b.price, r = TCMB_RATE;
  const ratio = isIndex(b.sym) ? 0.001 : S >= 100 ? 0.1 : 1;         // index warrants: 1 warrant = 0.001 index; share warrants 0.1 or 1 share
  const exps = bistExpiries().concat([monthEnd(5)]).filter((t, i, a) => a.indexOf(t) === i);
  const list = [];
  for (const ex of [exps[0], exps[2] ?? exps.at(-1), exps.at(-1)]) {
    const T = (ex - Date.now()) / YEAR;
    for (const type of ['C', 'P']) for (const m of type === 'C' ? [0.95, 1, 1.05, 1.1, 1.2] : [1.05, 1, 0.95, 0.9]) {
      const k = +(S * m).toPrecision(3), g = bs(type, S, k, T, r, b.sig);
      const px = g.price * ratio;
      if (!(px >= 0.01)) continue;                                    // below one kuruş, the smallest price on the exchange: nothing to buy, only model noise
      list.push({
        type, k, ex, days: Math.round(T * 365), ratio, price: r4(px), delta: r4(g.delta),
        gearing: r4(S * ratio / px),                                  // underlying exposure per 1 TL of warrant
        lev: r4(Math.abs(g.delta) * S / g.price),                     // effective leverage: % move of warrant per 1% move of underlying
        be: r4(type === 'C' ? k + g.price : k - g.price),            // break-even underlying price at expiry
        beMove: r4((type === 'C' ? k + g.price : k - g.price) / S - 1),
        thetaPct: r4(g.theta / g.price),                              // value lost per day if nothing moves
        moneyness: m === 1 ? 'ATM' : (type === 'C' ? m < 1 : m > 1) ? 'ITM' : 'OTM',
      });
    }
  }
  return { ...b, theo: true, rate: r, rateNote: TCMB_NOTE, ratio, list };
}

// ---------- Futures ----------
const GLOBAL_FUT = [
  { s: 'ES=F', n: 'S&P 500 E-mini', spot: '^GSPC', g: 'Endeks' }, { s: 'NQ=F', n: 'Nasdaq 100 E-mini', spot: '^NDX', g: 'Endeks' },
  { s: 'YM=F', n: 'Dow Jones mini', spot: '^DJI', g: 'Endeks' }, { s: 'RTY=F', n: 'Russell 2000 mini', spot: '^RUT', g: 'Endeks', q: 1 },
  { s: 'GC=F', n: 'Altın', g: 'Emtia' }, { s: 'SI=F', n: 'Gümüş', g: 'Emtia' }, { s: 'HG=F', n: 'Bakır', g: 'Emtia' },
  { s: 'CL=F', n: 'Ham petrol WTI', g: 'Emtia' }, { s: 'BZ=F', n: 'Brent petrol', g: 'Emtia' }, { s: 'NG=F', n: 'Doğalgaz', g: 'Emtia' },
  { s: 'ZW=F', n: 'Buğday', g: 'Emtia' }, { s: 'ZN=F', n: 'ABD 10 yıllık tahvil', g: 'Faiz' },
  { s: '6E=F', n: 'Euro / Dolar', g: 'Döviz' }, { s: 'DX-Y.NYB', n: 'Dolar endeksi', g: 'Döviz' }, { s: 'BTC=F', n: 'Bitcoin (CME)', g: 'Kripto' },
];

async function closes(sym) {
  const c = await chart(sym, '1mo'), k = c.k.map(x => x.c);
  // after the session Yahoo gives the day's candle without open, high and low for some hours, and the reader drops it: the price is that day's close (31 Dec 2026)
  if (k.length && dayAt(c, c.time) > dayAt(c, c.k.at(-1).t)) k.push(c.price);
  // previous session close: the one before the last (chart meta's previous close is the close before the whole range)
  return { price: c.price, prev: k.at(-2), w: k.at(-6), spark: k.map(x => +x.toPrecision(6)), time: c.time, name: c.name, exch: c.exch, chg: c.chg };
}
// Yahoo's continuous symbol jumps to the next contract when one ends, and its daily candles keep the jump: on 30 Dec 2026 natural gas (NG=F) stood at −11.7% on a day on
// which its contract lost 1.7%, silver and the euro had the wrong sign. The contract behind it has candles of its own: "Natural Gas Feb 27" is NGG27.NYM,
// "…Wheat Futures,Mar-2" ZWH27.CBT. Where Yahoo cuts the name before the month (Russell, Brent) the next listed months are tried and the price tells which one it is.
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], CODE = 'FGHJKMNQUVXZ';
function contracts(f, y) {
  const d = new Date(), m0 = d.getUTCMonth(), named = MON.indexOf(/[ ,]([A-Z][a-z]{2})[ -]\d*$/.exec(y.name || '')?.[1]), next = Array.from({ length: 12 }, (_, i) => m0 + i);
  const list = named >= 0 ? next.filter(m => m % 12 === named) : f.q ? next.filter(m => m % 3 === 2).slice(0, 2) : [m0 + 2, m0 + 3];
  return list.map(m => `${f.s.slice(0, -2)}${CODE[m % 12]}${String(d.getUTCFullYear() + Math.floor(m / 12)).slice(2)}.${y.exch}`);
}

export async function futures() {
  const ySyms = [...new Set([...GLOBAL_FUT.flatMap(f => [f.s, f.spot]).filter(Boolean), 'XU030.IS', 'USDTRY=X', 'EURTRY=X', 'GC=F'])];
  const soft = path => okx(path).catch(() => []);      // a list that does not answer leaves its columns empty, not the whole tab
  const [ys, rUs, swaps, dated, marks, ...index] = await Promise.all([
    pool(ySyms, 8, closes).then(a => Object.fromEntries(ySyms.map((s, i) => [s, a[i]]))),
    usRate(),
    pool(['BTC', 'ETH', 'SOL', 'XRP', 'DOGE'], 5, async c => {
      const id = `${c}-USDT-SWAP`;
      const [t, f, o] = await Promise.all([okx(`/market/ticker?instId=${id}`), okx(`/public/funding-rate?instId=${id}`), okx(`/public/open-interest?instType=SWAP&instId=${id}`)]);
      const idx = await okx(`/market/index-tickers?instId=${c}-USDT`);
      return { c, last: +t[0].last, open: +t[0].sodUtc0, idx: +idx[0].idxPx, funding: +f[0].fundingRate, nextFunding: +f[0].fundingTime, every: (f[0].nextFundingTime - f[0].fundingTime) / 36e5 || 8,   // hours between two payments; the exchange shortens them now and then
        oiUsd: +o[0].oiUsd, vol: +t[0].volCcy24h * +t[0].last };
    }),
    okx('/market/tickers?instType=FUTURES'), soft('/public/mark-price?instType=FUTURES'), soft('/market/index-tickers?instId=BTC-USD'), soft('/market/index-tickers?instId=ETH-USD'), soft('/market/index-tickers?instId=XAU-USD'),
  ]);
  const own = await pool(GLOBAL_FUT, 8, async f => {
    const y = ys[f.s]; if (y.error || !y.exch || !f.s.endsWith('=F')) return null;
    for (const s of contracts(f, y)) { const o = await closes(s).catch(() => null); if (o?.w && Math.abs(o.price / y.price - 1) < 0.002) return o; }
    return null;
  });
  const chg = (a, b) => a && b ? a / b - 1 : null;
  const global = GLOBAL_FUT.map((f, i) => {
    const y = ys[f.s]; if (!y || y.error) return { sym: f.s, name: f.n, group: f.g, error: y?.error || 'veri yok' };
    const sp = f.spot && ys[f.spot] && !ys[f.spot].error ? ys[f.spot].price : null;
    const o = own[i]?.spark ? own[i] : y, d1 = o === y && Number.isFinite(y.chg) ? y.chg : chg(o.price, o.prev);      // without candles of its own: the day as Yahoo gives it, which knows the contract
    return { sym: f.s, name: f.n, group: f.g, price: y.price, d1: r4(d1), w1: r4(chg(o.price, o.w)), spark: o.spark,
      basis: sp ? r4(y.price / sp - 1) : null, spot: sp };
  });
  // crypto dated futures: annualised basis of the exchange's mark price over the index they settle on (BTC-USD, not BTC-USDT). The last trade of a quiet contract
  // can be hours old and outside the present quotes: on 30 Dec 2026 it made +4.7% a year look like −2.9%. No mark price or no index: unknown, not zero
  const known = v => +v > 0 ? +v : null, mark = Object.fromEntries(marks.map(x => [x.instId, known(x.markPx)])), settle = Object.fromEntries(['BTC', 'ETH'].map((c, i) => [c, known(index[i][0]?.idxPx)]));
  const cryptoDated = dated.filter(x => /^(BTC|ETH)-USD-\d{6}$/.test(x.instId)).map(x => {
    const [c, , d] = x.instId.split('-'), ex = Date.UTC(2000 + +d.slice(0, 2), +d.slice(2, 4) - 1, +d.slice(4, 6), 8);
    const days = (ex - Date.now()) / 864e5, px = mark[x.instId] ?? null, b = px && settle[c] ? px / settle[c] - 1 : null;
    return { id: x.instId, c, days: +days.toFixed(1), px, basis: r4(b), apr: b != null && days > 1 ? r4(b * 365 / days) : null, vol: +x.volCcy24h * (px ?? +x.last) };
  }).filter(x => x.days > 0).sort((a, b) => a.c.localeCompare(b.c) || a.days - b.days);
  // VİOP (theoretical, cost of carry): index future = S·e^{rT}; FX future = S·e^{(r_TRY - r_USD/EUR)T}
  const exps = bistExpiries().slice(0, 3), r = TCMB_RATE, rEur = 0.02;
  const viop = [];
  const add = (code, name, S, carry, unit) => S && exps.forEach(ex => {
    const T = (ex - Date.now()) / YEAR, F = S * Math.exp(carry * T);
    viop.push({ code, name, ex, days: Math.round(T * 365), spot: S, fut: r4(F), prem: r4(F / S - 1), unit });
  });
  add('XU030', 'BIST 30 endeks vadeli', ys['XU030.IS']?.price, r, 'puan');
  add('USDTRY', 'Dolar/TL vadeli', ys['USDTRY=X']?.price, r - rUs, '₺');
  add('EURTRY', 'Euro/TL vadeli', ys['EURTRY=X']?.price, r - rEur, '₺');
  const ons = known(index[2][0]?.idxPx) ?? ys['GC=F']?.price, usd = ys['USDTRY=X']?.price;      // gold today; the future is up to 1% dearer
  if (ons && usd) add('XAUTRYG', 'Gram altın vadeli', ons * usd / 31.1035, r - rUs, '₺');
  return {
    global, rateUs: r4(rUs), rateTr: r, rateNote: TCMB_NOTE,
    perps: swaps.map(x => x.error ? x : { ...x, fundingApr: r4(x.funding * 24 / x.every * 365), prem: r4(x.last / x.idx - 1), d1: r4(chg(x.last, x.open)) }),
    cryptoDated, viop, spots: { XU030: ys['XU030.IS']?.price, USDTRY: usd, EURTRY: ys['EURTRY=X']?.price },
  };
}
