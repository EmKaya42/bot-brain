// The main bot's second side (Research 54): a market-neutral basket. Once per UTC day it buys the coins that stand near the top of their
// 20/40/60-day range and sells short those near the bottom, the same amount on both sides. It earns when strong coins keep beating weak ones,
// whatever the market as a whole does, so it moves differently from the SHORT signals (NOTLAR.md, Araştırma 54).
// Own book: st.basket, outside st.positions, the learning memory, the 40-trade filter and the giveback guard. Its results go to the same balance.
// Paper only, like everything here: a "fill" is a price from the ticker with taker fee and slippage.
import { CONFIG as C } from './config.js';
import { okxCandles, okxFundingHistory } from './sources.js';

const DAY = 864e5;
const usd = v => (v < 0 ? '-$' : '+$') + Math.abs(v).toFixed(2);

// Weights of one day: K = { coin: closed daily candles [{ t, c, v }], oldest first }, day = open time of that day's candle.
// The B.n coins with the largest mean volume of 30 days, ranked by where the close stands in their 20/40/60-day range of closes;
// the top share B.q gets +0.5 in total, the bottom share −0.5, calmer coins more (1 / 30-day volatility, at least B.volFloor).
export function dayWeights(K, day, B = C.BASKET) {
  const long = Math.max(...B.days), rows = [];
  for (const coin of Object.keys(K).sort()) {
    const k = K[coin], i = k.findIndex(x => x.t === day);
    if (i < 29 || k[i - 29].t !== day - 29 * DAY) continue;
    let v = 0; for (let j = i - 29; j <= i; j++) v += k[j].v;
    rows.push({ coin, k, i, v: v / 30 });
  }
  const uni = rows.sort((a, b) => b.v - a.v).slice(0, B.n)
    .filter(r => r.i >= long - 1 && r.k[r.i - long + 1].t === day - (long - 1) * DAY)
    .sort((a, b) => (a.coin < b.coin ? -1 : 1));
  for (const r of uni) {
    const c = r.k[r.i].c;
    r.score = B.days.reduce((a, n) => {
      let hi = -Infinity, lo = Infinity;
      for (let j = r.i - n + 1; j <= r.i; j++) { hi = Math.max(hi, r.k[j].c); lo = Math.min(lo, r.k[j].c); }
      return a + (c - lo) / (hi - lo + 1e-12);
    }, 0) / B.days.length;
    let s = 0, s2 = 0;
    for (let j = r.i - 29; j <= r.i; j++) { const x = Math.log(r.k[j].c / r.k[j - 1].c); s += x; s2 += x * x; }
    r.vol = Math.sqrt(Math.max(s2 / 30 - (s / 30) ** 2, 1e-10));
  }
  const n = Math.round(uni.length * B.q), w = {};
  if (uni.length < 15 || n < 2) return { w, n: uni.length };
  uni.sort((a, b) => a.score - b.score);
  for (const [side, rs] of [[-0.5, uni.slice(0, n)], [0.5, uni.slice(-n)]]) {
    const z = rs.map(r => 1 / Math.max(r.vol, B.volFloor)), sum = z.reduce((a, b) => a + b, 0);
    rs.forEach((r, j) => { w[r.coin] = side * z[j] / sum; });
  }
  return { w, n: uni.length, score: Object.fromEntries(uni.map(r => [r.coin, +r.score.toFixed(3)])) };
}

// Target of the day: the mean of the last B.tranches daily portfolios (the list changes slowly, which keeps costs low). Gross at most 1.
export function basketTarget(K, day, B = C.BASKET) {
  const w = {}; let last = null, used = 0;
  for (let i = 0; i < B.tranches; i++) {
    const d = dayWeights(K, day - i * DAY, B);
    if (i === 0) last = d;
    if (Object.keys(d.w).length) used++;
    for (const [c, x] of Object.entries(d.w)) w[c] = (w[c] || 0) + x / B.tranches;
  }
  return { w, n: last.n, score: last.score || {}, used };
}

export const freshBasket = now => ({ v: 1, since: now, day: 0, pos: {}, net: 0, fees: 0, fund: 0, fundT: now, turn: 0, trades: 0, upnl: 0, hist: [] });
// Unrealised P/L at the given prices (last known mark for a coin without a price).
export const basketUpnl = (b, prices = {}) => b ? Object.entries(b.pos).reduce((a, [c, x]) => a + x.q * ((prices[c] || x.m) - x.e), 0) : 0;

// One fill of dq coins (signed) at `price`; fee and slippage as for the bot's other market orders.
function fill(st, b, coin, dq, price, now) {
  const x = b.pos[coin] || { q: 0, e: 0, o: now, ref: price, m: price }, s = Math.sign(dq), px = price * (1 + s * C.SLIP), fee = Math.abs(dq) * px * C.FEE;
  let pnl = -fee;
  if (x.q && Math.sign(x.q) !== s) {
    const cut = Math.min(Math.abs(dq), Math.abs(x.q));
    pnl += Math.sign(x.q) * (px - x.e) * cut;
    const left = Math.abs(dq) - cut;
    if (left > 0) { x.q = s * left; x.e = px; x.o = now; } else x.q += dq;
  } else {
    x.e = (Math.abs(x.q) * x.e + Math.abs(dq) * px) / (Math.abs(x.q) + Math.abs(dq));
    x.q += dq;
  }
  x.m = price;
  st.balance += pnl; st.stats.feesPaid += fee;
  b.net += pnl; b.fees += fee; b.trades++; b.turn += Math.abs(dq) * price;
  if (Math.abs(x.q * price) < 0.01) delete b.pos[coin]; else b.pos[coin] = x;
}
const sides = b => { const L = [], S = []; for (const [c, x] of Object.entries(b.pos)) (x.q > 0 ? L : S).push(c); return { L, S }; };

// One check. ctx: { now, prices, coins (tradable crypto coins), log, runJobs, src } · src = { daily(coin), funding(coin, since) } for tests.
// Returns true when something was traded (the state is then written at the end of the check).
export async function basketStep(st, { now, prices, coins, log, runJobs, src = {} }) {
  const B = C.BASKET;
  if (!B && !Object.keys(st.basket?.pos || {}).length) return false;
  const b = (st.basket = st.basket || freshBasket(now));
  const px = c => prices[c] || null, daily = src.daily || (c => okxCandles(c, '1Dutc', 100)), funding = src.funding || okxFundingHistory;
  let traded = false;
  if (!B) {   // switched off in the settings: close everything once
    for (const [c, x] of Object.entries(b.pos)) fill(st, b, c, -x.q, px(c) || x.m, now);
    b.upnl = 0; log('BASKET', '', `sepet kapatıldı · toplam sonuç ${usd(b.net)}`);
    return true;
  }
  // between two rebalances: a coin that ran B.stop against its price at the last rebalance is closed (insurance; it may return the next day),
  // and so is one without a price for 24 hours (delisted)
  for (const [c, x] of Object.entries(b.pos)) {
    const p = px(c);
    if (p) {
      x.m = p; delete x.miss;
      if (Math.sign(x.q) * (p / x.ref - 1) <= -B.stop) {
        const was = x.q > 0 ? 'LONG' : 'SHORT', r = x.q * (p - x.e);
        fill(st, b, c, -x.q, p, now); traded = true;
        log('BASKET', c, `sepetteki ${was} acil stop · fiyat bir günde %${Math.round(Math.abs(p / x.ref - 1) * 100)} ters gitti · ${usd(r)}`);
      }
    } else if (!x.miss) x.miss = now;
    else if (now - x.miss > DAY) { fill(st, b, c, -x.q, x.m, now); traded = true; log('BASKET', c, 'fiyatı 24 saattir yok (listeden kalkmış olabilir) · son fiyattan kapatıldı'); }
  }
  const day = Math.floor(now / DAY) * DAY - DAY;   // open time of the last closed daily candle
  if (b.day !== day && now - (b.tryAt || 0) > 10 * 6e4) {
    b.tryAt = now;
    const held = Object.keys(b.pos), list = [...new Set([...coins, ...held])].filter(c => !B.skip.includes(c)), K = {};
    const read = async c => { try { K[c] = (await daily(c)).filter(x => x.done !== false); } catch (e) { /* tried again below */ } };
    await runJobs(list, read);
    await runJobs(list.filter(c => !K[c]), read);
    const lost = list.filter(c => !K[c]), T = basketTarget(K, day, B);
    // a held coin that could not be read would be sold for no reason: wait for the next check instead (a delisted one has no price either)
    if (lost.length > list.length * 0.05 || lost.some(c => b.pos[c] && px(c)) || T.used < B.tranches) {
      b.upnl = +basketUpnl(b, prices).toFixed(2);
      throw new Error(`günlük mumlar eksik (${lost.length}/${list.length} coin okunamadı, ${T.n} coin sıralandı), sonraki kontrolde yeniden denenecek`);
    }
    // funding paid or received since the last rebalance (positions did not change in between): LONG pays a positive rate, SHORT receives it
    let fund = 0;
    await runJobs(held, async c => {
      const x = b.pos[c]; if (!x) return;
      try { for (const f of await funding(c, Math.max(b.fundT, x.o))) if (f.t <= now) fund -= x.q * (x.ref + (px(c) || x.m)) / 2 * f.r; } catch (e) { /* a missing rate is a cent or two */ }
    });
    st.balance += fund; b.net += fund; b.fund += fund; b.fundT = now;
    const before = b.net + basketUpnl(b, prices), equity = st.balance + st.positions.reduce((a, p) => a + (p.upnl || 0), 0) + basketUpnl(b, prices);
    const turn0 = b.turn, first = !held.length;
    for (const c of [...new Set([...held, ...Object.keys(T.w)])].sort()) {
      const p = px(c), q = b.pos[c]?.q || 0; if (!p) continue;
      const want = (T.w[c] || 0) * B.share * equity / p, d = want - q;
      if (d && !(want && Math.abs(d * p) < B.minTrade * equity)) fill(st, b, c, d, p, now);
      if (b.pos[c]) { b.pos[c].ref = p; b.pos[c].s = T.score[c] ?? null; }
    }
    b.day = day; b.n = T.n; traded = true;
    const { L, S } = sides(b), total = b.net + basketUpnl(b, prices), prev = b.hist.length ? b.hist[b.hist.length - 1][1] : 0;
    const top = (cs, k = 4) => cs.sort((a, z) => Math.abs(b.pos[z].q * b.pos[z].m) - Math.abs(b.pos[a].q * b.pos[a].m)).slice(0, k).join(', ');
    b.hist = [...b.hist, [now, +before.toFixed(2), L.length, S.length, +((b.turn - turn0) / equity).toFixed(3)]].slice(-400);
    log('BASKET', '', first
      ? `güçlü–zayıf sepeti açıldı · en güçlü ${L.length} coin LONG (${top(L)}…) · en zayıf ${S.length} coin SHORT (${top(S)}…) · her taraf sermayenin %${Math.round(B.share * 50)}'i`
      : `sepet günlük ayarlandı · ${L.length} LONG (${top(L)}…) · ${S.length} SHORT (${top(S)}…) · son gün ${usd(before - prev)} · başından beri ${usd(total)}`);
  }
  b.upnl = +basketUpnl(b, prices).toFixed(2);
  return traded;
}
