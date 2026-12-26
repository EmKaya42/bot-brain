// Paper options books on OKX BTC / ETH options. Nothing is ever traded.
// Fills use the real order book: buying pays the ask, selling gets the bid. OKX option fees are charged
// (taker 0.03% of the underlying per leg, at most 12.5% of the option price; exercise 0.02%).
// Expired options settle at OKX's published delivery price (fallback: 30-minute index average before 08:00 UTC).
// OKX publishes every option trade since January 2023 as daily files: on these real prices the two books that sell premium lost in every year (Research 92, NOTLAR.md:
// fees and spread eat more than the premium pays). They go on as information only and are no candidate for the main bot; `past` in BOOK_TEXT says so on the panel.
//
// Books (each starts with 1,000 $):
//   ic15  iron condor: sell the ~0.15-delta call and put 4-11 days out (OKX weeklies expire Fridays), buy wings ~5% further out
//         (maximum loss known in advance). Only when implied volatility ≥ 14-day realised volatility.
//         Take profit at half the credit, stop when the loss reaches 2× the credit, else hold to expiry.
//   ic25  same with ~0.25-delta short strikes: more premium, more often tested.
//   yon   follows the main bot: when it opens BTC or ETH, buy a ~0.40-delta call (LONG) or put (SHORT)
//         ~10 days out for 2% of the book. Sell when the main bot closes, at +100%, or a day before expiry.
import { loadOpt, saveOpt } from './optstore.js';
import { auditOpt, keepAudit } from './denetim.js';
import { ek } from './yazi.js';

const OKX = 'https://www.okx.com/api/v5';
const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36', Accept: 'application/json' };
const DAY = 864e5, HOUR = 36e5;

export const OPT = {
  start: 1000,
  coins: ['BTC', 'ETH'],
  fee: 0.0003, feeCap: 0.125, exFee: 0.0002,
  saveEvery: 6 * HOUR,
  books: {
    ic15: { kind: 'condor', delta: 0.15, wing: 0.05, days: [4, 11.5], aim: 7, risk: 0.04, tp: 0.5, sl: 2, minVrp: 1, minCredit: 0.1 },
    ic25: { kind: 'condor', delta: 0.25, wing: 0.05, days: [4, 11.5], aim: 7, risk: 0.04, tp: 0.5, sl: 2, minVrp: 1, minCredit: 0.1 },
    yon: { kind: 'follow', delta: 0.4, days: [7, 16], aim: 10, risk: 0.02, tp: 1, exitH: 24 },
  },
};
export const BOOK_TEXT = {
  ic15: { name: 'Demir kelebek Δ0.15', text: '4–11 gün vadeli (en yakın cuma vadesi), fiyatın iki yanında %85 ihtimalle dışarıda kalacak CALL ve PUT satılır, %5 ötesinden koruma alınır. En büyük zarar baştan bellidir. Sadece opsiyon primi gerçekleşen oynaklıktan pahalıyken açılır. Primin yarısı kazanılınca veya zarar primin 2 katına ulaşınca kapanır.',
    past: 'Son dört yılın gerçek opsiyon fiyatlarıyla denendi: her yıl zarar etti, bu büyüklükte yılda yaklaşık −%30. Satılan prim, ücretleri ve alış–satış farkını karşılamıyor. Ana bota eklenmeyecek; burada yalnız bilgi için sürüyor.' },
  ic25: { name: 'Demir kelebek Δ0.25', text: 'Aynısı, satılan kullanım fiyatları fiyata daha yakın (%75 ihtimalle dışarıda): daha çok prim, daha sık sınanır.',
    past: 'Son dört yılın gerçek fiyatlarıyla o da her yıl zarar etti, yılda yaklaşık −%40. Yalnız bilgi için sürüyor.' },
  yon: { name: 'Ana botu takip', text: 'Ana bot BTC veya ETH işlemi açınca aynı yönde yaklaşık 10 gün vadeli CALL (yükseliş) ya da PUT (düşüş) alınır; defterin %2\'si kadar prim ödenir, en büyük zarar budur. Ana bot kapatınca, değer 2 katına çıkınca ya da vadeye 1 gün kala satılır.',
    past: 'Botun geçmişteki 37 BTC ve ETH işlemiyle denendi: masrafsız küçük bir artı, masrafla sıfır. Bir üstünlüğü görülmedi.' },
};

async function okx(path) {
  const r = await fetch(OKX + path, { headers: UA, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`OKX HTTP ${r.status}`);
  const j = await r.json();
  if (j.code !== '0') throw new Error(`OKX ${j.code} ${j.msg}`);
  return j.data;
}
const num = x => (x === '' || x == null ? null : +x), quote = x => (+x > 0 ? +x : null);   // unknown is not 0; a bid or an ask of 0 means that there is none
// BTC-USD-261225-50000-C → expiry 25 Dec 2026 08:00 UTC, strike 50000, call
export function parseId(id) {
  const [ccy, , d, k, type] = id.split('-');
  return { ccy, d, ex: Date.UTC(2000 + +d.slice(0, 2), +d.slice(2, 4) - 1, +d.slice(4, 6), 8), k: +k, type };
}
const ctCache = {};
// One coin's option chain: prices in coin per 1 coin of underlying (OKX coin-margined options), S = index price in $.
export async function chain(ccy, now = Date.now()) {
  const uly = `${ccy}-USD`;
  const [sum, tk, mk, idx, kl] = await Promise.all([
    okx(`/public/opt-summary?uly=${uly}`), okx(`/market/tickers?instType=OPTION&uly=${uly}`),
    okx(`/public/mark-price?instType=OPTION&uly=${uly}`), okx(`/market/index-tickers?instId=${uly}`),
    okx(`/market/index-candles?instId=${uly}&bar=1Dutc&limit=16`),
  ]);
  if (!ctCache[ccy]) {
    const ins = await okx(`/public/instruments?instType=OPTION&uly=${uly}`);
    const ct = +ins.find(x => /^[A-Z]+-USD-\d{6}-/.test(x.instId))?.ctMult; if (!(ct > 0)) throw new Error('OKX kontrat büyüklüğü yok');
    ctCache[ccy] = ct;
  }
  const S = +idx[0].idxPx; if (!(S > 0)) throw new Error('OKX endeks fiyatı yok');
  const tkBy = Object.fromEntries(tk.map(x => [x.instId, x])), mkBy = Object.fromEntries(mk.map(x => [x.instId, num(x.markPx)]));
  const rows = sum.filter(x => /^[A-Z]+-USD-\d{6}-[\d.]+-[CP]$/.test(x.instId)).map(x => {
    const p = parseId(x.instId), t = tkBy[x.instId] || {};
    return { id: x.instId, ...p, delta: +x.deltaBS, iv: +x.markVol, fwd: +x.fwdPx, bid: quote(t.bidPx), ask: quote(t.askPx), mark: mkBy[x.instId] ?? null };
  }).filter(r => r.ex > now);
  if (!rows.length) throw new Error('OKX opsiyon listesi boş');
  // realised volatility of the last 14 finished daily closes (annualised, 365 days)
  const c = kl.filter(x => x[5] === '1').map(x => +x[4]).reverse().slice(-15), lr = [];
  for (let i = 1; i < c.length; i++) lr.push(Math.log(c[i] / c[i - 1]));
  const m = lr.reduce((a, b) => a + b, 0) / lr.length;
  const rv = lr.length > 4 ? Math.sqrt(lr.reduce((a, b) => a + (b - m) ** 2, 0) / (lr.length - 1) * 365) : null;
  return { ccy, S, rv, ct: ctCache[ccy], rows, at: now };
}

function atmIv(xs, fwd) {
  const k = xs.reduce((b, r) => (Math.abs(r.k - fwd) < Math.abs(b - fwd) ? r.k : b), xs[0].k);
  const iv = xs.filter(r => r.k === k).map(r => r.iv);
  return iv.reduce((a, b) => a + b, 0) / iv.length;
}
function pickExpiry(rows, b, now) {
  const exps = [...new Set(rows.map(r => r.ex))].filter(ex => { const d = (ex - now) / DAY; return d >= b.days[0] && d <= b.days[1]; });
  exps.sort((a, c) => Math.abs((a - now) / DAY - b.aim) - Math.abs((c - now) / DAY - b.aim));
  return exps[0] ?? null;
}
const nearDelta = (arr, d, f) => arr.filter(r => r.delta && f(r)).reduce((best, r) => (!best || Math.abs(Math.abs(r.delta) - d) < Math.abs(Math.abs(best.delta) - d) ? r : best), null);
const legFee = (S, pxUsd) => Math.min(OPT.fee * S, OPT.feeCap * pxUsd);

// Iron condor candidate, or { skip: reason }. Leg prices are $ per 1 coin of underlying.
export function pickCondor(ch, b, now = Date.now()) {
  const ex = pickExpiry(ch.rows, b, now);
  if (!ex) return { skip: 'uygun vade yok' };
  const xs = ch.rows.filter(r => r.ex === ex), fwd = xs[0].fwd || ch.S, S = ch.S;
  const calls = xs.filter(r => r.type === 'C' && r.k > fwd), puts = xs.filter(r => r.type === 'P' && r.k < fwd);
  const sc = nearDelta(calls, b.delta, r => r.bid > 0), sp = nearDelta(puts, b.delta, r => r.bid > 0);
  if (!sc || !sp) return { skip: 'satılacak opsiyonda alıcı yok' };
  const lc = calls.filter(r => r.k >= sc.k + b.wing * S && r.ask > 0).sort((a, c) => a.k - c.k)[0];
  const lp = puts.filter(r => r.k <= sp.k - b.wing * S && r.ask > 0).sort((a, c) => c.k - a.k)[0];
  if (!lc || !lp) return { skip: 'koruma opsiyonu bulunamadı' };
  const legs = [
    { id: sc.id, k: sc.k, type: 'C', side: -1, open: sc.bid * S },
    { id: sp.id, k: sp.k, type: 'P', side: -1, open: sp.bid * S },
    { id: lc.id, k: lc.k, type: 'C', side: 1, open: lc.ask * S },
    { id: lp.id, k: lp.k, type: 'P', side: 1, open: lp.ask * S },
  ];
  const credit = -legs.reduce((a, l) => a + l.side * l.open, 0);
  const width = Math.max(lc.k - sc.k, sp.k - lp.k), iv = atmIv(xs, fwd);
  const info = { ex, credit, width, iv, rv: ch.rv, S, dC: sc.delta, dP: sp.delta };
  if (!(credit > b.minCredit * width)) return { skip: `prim az (genişliğin %${Math.round(credit / width * 100)}${ek(Math.round(credit / width * 100))})`, info };
  if (!ch.rv) return { skip: 'gerçekleşen oynaklık bilinmiyor', info };
  if (iv < ch.rv * b.minVrp) return { skip: `opsiyonlar ucuz (IV %${(iv * 100).toFixed(0)} < gerçekleşen %${(ch.rv * 100).toFixed(0)})`, info };
  return { legs, ...info, maxLoss: width - credit };
}
// Single long option for the follow book, or { skip }.
export function pickFollow(ch, b, dir, now = Date.now()) {
  const ex = pickExpiry(ch.rows, b, now);
  if (!ex) return { skip: 'uygun vade yok' };
  const type = dir === 'LONG' ? 'C' : 'P';
  const o = nearDelta(ch.rows.filter(r => r.ex === ex && r.type === type), b.delta, r => r.ask > 0);
  if (!o) return { skip: 'satıcı yok' };
  return { legs: [{ id: o.id, k: o.k, type, side: 1, open: o.ask * ch.S }], ex, cost: o.ask * ch.S, delta: o.delta, iv: o.iv, S: ch.S };
}
// Quantity in coins of underlying: whole contracts; one contract if the target is smaller but at most 2× the risk.
export function sizeQty(eq, risk, perUnit, ct) {
  if (!(perUnit > 0)) return 0;
  const target = eq * risk, q = Math.floor(target / perUnit / ct + 1e-9) * ct;
  if (q >= ct) return +q.toFixed(6);
  return ct * perUnit <= 2 * target ? ct : 0;
}

// $ per unit to close a leg now: a long leg is sold at the bid, a short leg bought back at the ask.
// Missing quotes fall back to the mark price with a 10% penalty.
function exitPx(l, row, S) {
  const px = l.side > 0 ? row?.bid ?? (row?.mark != null ? row.mark * 0.9 : null) : row?.ask ?? (row?.mark != null ? row.mark * 1.1 : null);
  return px == null ? null : px * S;     // no quote at all: unknown, not 0
}
// P&L per unit before fees if every leg were closed at the given exit prices.
const legPnl = (legs, ex) => legs.reduce((a, l, i) => a + l.side * (ex[i] - l.open), 0);

async function settlePrice(ccy, ex) {
  try {
    const d = await okx(`/public/delivery-exercise-history?instType=OPTION&instFamily=${ccy}-USD&limit=10`);
    for (const g of d) for (const x of g.details || []) if (parseId(x.insId).ex === ex && +x.px > 0) return +x.px;
  } catch {}
  try { // fallback: average index price of the 30 minutes before expiry (within 0.4 bp of the published price on 21-24 Dec 2026)
    const k = (await okx(`/market/history-index-candles?instId=${ccy}-USD&bar=1m&after=${ex}&limit=30`)).filter(x => +x[0] >= ex - 40 * 6e4 && +x[4] > 0);
    if (k.length >= 20) return k.reduce((a, x) => a + +x[4], 0) / k.length;
  } catch {}
  return null;
}

export function freshOpt(now = Date.now()) {
  const books = {};
  for (const id of Object.keys(OPT.books)) books[id] = freshBook(now);
  return { v: 1, created: now, books, log: [] };
}
const freshBook = now => ({ start: now, eq: OPT.start, peak: OPT.start, maxDD: 0, open: [], closed: [], seen: [], skip: {}, hist: [] });

function closePos(book, p, exits, S, why, now) {
  const gross = legPnl(p.legs, exits) * p.q;
  const fees = p.legs.reduce((a, l, i) => a + legFee(S, exits[i]), 0) * p.q;
  const pnl = gross - p.fees - fees;
  book.eq += pnl;
  book.open = book.open.filter(x => x !== p);
  const c = { ...p, exits: exits.map(x => +x.toFixed(2)), pnl: +pnl.toFixed(2), why, closedAt: now, fees: +(p.fees + fees).toFixed(2) };
  book.closed.unshift(c);
  book.closed = book.closed.slice(0, 100);
  return c;
}

// One book, one check. Returns the log lines it produced.
async function stepBook(id, book, chains, main, now) {
  const b = OPT.books[id], out = [];
  const say = (ccy, msg) => out.push({ t: now, book: id, ccy, msg });
  // 1) manage open positions
  for (const p of [...book.open]) {
    const ch = chains[p.ccy];
    if (now >= p.ex) {                                  // expired: settle at OKX's delivery price
      const P = await settlePrice(p.ccy, p.ex) ?? (now - p.ex > DAY && ch?.S ? ch.S : null);
      if (P == null) continue;                          // try again next check
      const exits = p.legs.map(l => Math.max(0, l.type === 'C' ? P - l.k : l.k - P));
      const exFee = exits.reduce((a, x) => a + Math.min(OPT.exFee * P, OPT.feeCap * x), 0) * p.q;     // nothing for what expires worthless
      // exercise has no taker fee: pass zero-fee exits by charging only the exercise fee
      const gross = legPnl(p.legs, exits) * p.q, pnl = gross - p.fees - exFee;
      book.eq += pnl; book.open = book.open.filter(x => x !== p);
      book.closed.unshift({ ...p, exits: exits.map(x => +x.toFixed(2)), settle: +P.toFixed(2), pnl: +pnl.toFixed(2), why: 'vade doldu', closedAt: now, fees: +(p.fees + exFee).toFixed(2) });
      book.closed = book.closed.slice(0, 100);
      say(p.ccy, `vade doldu @ ${P.toFixed(0)} · ${pnl >= 0 ? '+' : ''}${pnl.toFixed(2)} $`);
      continue;
    }
    if (!ch?.rows) continue;
    const byId = Object.fromEntries(ch.rows.filter(r => r.ex === p.ex).map(r => [r.id, r]));
    const exits = p.legs.map(l => exitPx(l, byId[l.id], ch.S));
    if (exits.some(x => x == null)) continue;
    const per = legPnl(p.legs, exits);
    let why = null;
    if (p.kind === 'condor') {
      if (per >= b.tp * p.credit) why = `kâr al (primin %${(b.tp * 100).toFixed(0)}${ek((b.tp * 100).toFixed(0))})`;
      else if (per <= -b.sl * p.credit) {
        // Closing at the bid/ask can cost more than the wing width; at expiry the loss is capped at
        // width − credit, so in that case hold to expiry instead of paying the spread.
        if (per >= -(p.width - p.credit)) why = `zarar durdur (primin ${b.sl} katı)`;
        else if (!p.hold) { p.hold = true; say(p.ccy, 'zarar sınırında: kapatmak alış-satış farkı yüzünden daha pahalı, vade bekleniyor'); }
      }
    } else {
      if (main && !main.some(m => m.id === p.link)) why = 'ana bot kapattı';
      else if (per >= b.tp * p.cost) why = `kâr al (+%${(b.tp * 100).toFixed(0)})`;
      else if (p.ex - now < b.exitH * HOUR) why = 'vade yaklaştı';
    }
    if (why) {
      const c = closePos(book, p, exits, ch.S, why, now);
      say(p.ccy, `${why} · ${c.pnl >= 0 ? '+' : ''}${c.pnl.toFixed(2)} $`);
    }
  }
  // 2) open new positions
  if (b.kind === 'condor') {
    for (const ccy of OPT.coins) {
      const ch = chains[ccy];
      if (!ch?.rows || book.open.some(p => p.ccy === ccy)) continue;
      const pick = pickCondor(ch, b, now);
      if (pick.skip) { if (book.skip[ccy] !== pick.skip) { book.skip[ccy] = pick.skip; say(ccy, `açılmadı: ${pick.skip}`); } continue; }
      const feeU = pick.legs.reduce((a, l) => a + legFee(ch.S, l.open), 0), exU = 2 * OPT.exFee * ch.S;  // worst case: two legs exercised
      const q = sizeQty(book.eq, b.risk, pick.maxLoss + feeU + exU, ch.ct);
      if (!q) { if (book.skip[ccy] !== 'boyut') { book.skip[ccy] = 'boyut'; say(ccy, 'açılmadı: bir kontrat bile risk sınırını aşıyor'); } continue; }
      delete book.skip[ccy];
      const p = { id: `${id}-${ccy}-${now}`, kind: 'condor', ccy, ex: pick.ex, legs: pick.legs.map(l => ({ ...l, open: +l.open.toFixed(2) })), q,
        credit: +pick.credit.toFixed(2), width: pick.width, maxLoss: +((pick.maxLoss + feeU + exU) * q).toFixed(2), fees: +(feeU * q).toFixed(2),
        S0: ch.S, iv: +pick.iv.toFixed(4), rv: ch.rv ? +ch.rv.toFixed(4) : null, openedAt: now };
      book.open.push(p);
      const [sc, sp, lc, lp] = p.legs;
      say(ccy, `açıldı · ${q} ${ccy} · ${sp.k}P/${sc.k}C sat, ${lp.k}P/${lc.k}C al · prim ${(p.credit * q).toFixed(2)} $ · en çok zarar ${p.maxLoss.toFixed(2)} $ · IV %${(p.iv * 100).toFixed(0)} / gerçekleşen %${p.rv ? (p.rv * 100).toFixed(0) : '?'}`);
    }
  } else if (main) {
    for (const m of main) {
      if (!OPT.coins.includes(m.coin) || m.openedAt < book.start || book.seen.includes(m.id)) continue;
      const ch = chains[m.coin];
      if (!ch?.rows && now - m.openedAt < HOUR) continue;            // no option prices: look again at the next checks, for an hour
      book.seen = [m.id, ...book.seen].slice(0, 60);
      if (!ch?.rows) { say(m.coin, 'açılmadı: opsiyon fiyatları alınamadı'); continue; }
      const pick = pickFollow(ch, b, m.dir, now);
      if (pick.skip) { say(m.coin, `açılmadı: ${pick.skip}`); continue; }
      const feeU = legFee(ch.S, pick.cost);
      const q = sizeQty(book.eq, b.risk, pick.cost + feeU, ch.ct);
      if (!q) { say(m.coin, 'açılmadı: bir kontrat bile risk sınırını aşıyor'); continue; }
      const p = { id: `${id}-${m.coin}-${now}`, kind: 'follow', ccy: m.coin, link: m.id, dir: m.dir, ex: pick.ex, legs: pick.legs.map(l => ({ ...l, open: +l.open.toFixed(2) })),
        q, cost: +pick.cost.toFixed(2), maxLoss: +((pick.cost + feeU) * q).toFixed(2), fees: +(feeU * q).toFixed(2), S0: ch.S, iv: +pick.iv.toFixed(4), delta: +pick.delta.toFixed(2), openedAt: now };
      book.open.push(p);
      say(m.coin, `açıldı · ana bot ${m.dir} · ${q} ${m.coin} ${p.legs[0].k} ${p.legs[0].type === 'C' ? 'CALL' : 'PUT'} al · ${(p.cost * q).toFixed(2)} $`);
    }
  }
  return out;
}

// Live value of a book's open positions ($, after the fees already paid), and per-position P&L. Without quotes a position keeps its last known value
// (p.last); whole: every open position has a live one, only then the book's value may count for its peak, drawdown and curve.
export function markBook(book, chains) {
  let upnl = 0, whole = true;
  const open = book.open.map(p => {
    const ch = chains[p.ccy];
    const byId = ch?.rows ? Object.fromEntries(ch.rows.filter(r => r.ex === p.ex).map(r => [r.id, r])) : {};
    const ex = p.legs.map(l => exitPx(l, byId[l.id], ch?.S));
    const ok = ex.every(x => x != null);
    let per = ok ? legPnl(p.legs, ex) : null;
    if (ok && p.kind === 'condor') per = Math.max(per, -(p.width - p.credit));   // the loss is capped at expiry
    const pnl = ok ? per * p.q - p.fees : p.last ?? null;
    if (!ok) whole = false;
    upnl += pnl ?? 0;
    return { ...p, live: pnl == null ? null : +pnl.toFixed(2), old: !ok, S: ch?.S ?? null };
  });
  return { upnl, open, whole };
}

async function allChains(now) {
  const chains = {};
  await Promise.all(OPT.coins.map(async c => { chains[c] = await chain(c, now).catch(e => ({ err: e.message })); }));
  return chains;
}

// Scheduled check. main = the main bot's open positions ([{ id, coin, dir, openedAt }]) or null if unknown.
// Every check is kept (lib/jsonstore.js); the lasting copy is written when a position opens or closes and otherwise every OPT.saveEvery.
export async function runOptions({ main = null, now = Date.now() } = {}) {
  const st = (await loadOpt({ writer: true })) || freshOpt(now), before = structuredClone(st);
  for (const id of Object.keys(OPT.books)) if (!st.books[id]) st.books[id] = freshBook(now);
  const chains = await allChains(now);
  st.dataAt = { ...st.dataAt, ...Object.fromEntries(OPT.coins.filter(c => chains[c].rows?.length).map(c => [c, now])) };
  let changed = false;
  for (const [id, book] of Object.entries(st.books)) {
    if (!OPT.books[id]) continue;
    const ids = () => [...book.open, ...book.closed].map(p => p.id + (p.closedAt || '')).join(), was = ids();
    const lines = await stepBook(id, book, chains, main, now);
    if (lines.length) st.log = [...st.log, ...lines].slice(-120);
    const moved = ids() !== was, { upnl, open, whole } = markBook(book, chains), eqLive = book.eq + upnl;
    if (moved) changed = true;
    for (const p of book.open) { const m = open.find(x => x.id === p.id); if (!m.old) p.last = m.live; }
    if (!whole) continue;
    book.peak = Math.max(book.peak, eqLive);
    book.maxDD = Math.max(book.maxDD, +((1 - eqLive / book.peak) * 100).toFixed(2));
    if (moved || now - (book.hist.at(-1)?.[0] || 0) >= OPT.saveEvery) book.hist = [...book.hist, [now, +eqLive.toFixed(2)]].slice(-400);
  }
  st.lastRun = now;
  st.errors = Object.fromEntries(Object.entries(chains).filter(([, c]) => c.err).map(([k, c]) => [k, c.err]));
  for (const x of keepAudit(st, auditOpt(before, st, now, OPT), now)) console.error(`[denetim] opsiyon: ${x}`);
  return (await saveOpt(st, { lasting: changed || now - (st.persistedAt || 0) >= OPT.saveEvery })).doc;
}

// Panel view: stored books with live marks.
export async function optView(now = Date.now()) {
  const st = (await loadOpt({ maxAge: 5 * 60_000 })) || freshOpt(now);
  const chains = await allChains(now);
  const books = Object.entries(st.books).filter(([id]) => OPT.books[id]).map(([id, book]) => {
    const { upnl, open } = markBook(book, chains), closed = book.closed;
    const wins = closed.filter(c => c.pnl > 0).length;
    return {
      id, ...BOOK_TEXT[id], rule: OPT.books[id], start: book.start, eq: +book.eq.toFixed(2), eqLive: +(book.eq + upnl).toFixed(2),
      ret: +((book.eq + upnl) / OPT.start * 100 - 100).toFixed(2), trades: closed.length, wins, winRate: closed.length ? +(wins / closed.length * 100).toFixed(0) : null,
      maxDD: book.maxDD, open, closed: closed.slice(0, 20), skip: book.skip, hist: book.hist.slice(-120),
    };
  });
  const market = Object.fromEntries(Object.entries(chains).map(([c, ch]) => {
    if (!ch.rows) return [c, { err: ch.err }];
    const ex = pickExpiry(ch.rows, OPT.books.ic15, now), xs = ch.rows.filter(r => r.ex === ex);
    return [c, { S: ch.S, rv: ch.rv, iv: xs.length ? atmIv(xs, xs[0].fwd || ch.S) : null, ex }];
  }));
  return { books, market, log: st.log.slice(-40).reverse(), lastRun: st.lastRun || null, created: st.created, errors: st.errors || {}, audit: st.audit || null };
}
