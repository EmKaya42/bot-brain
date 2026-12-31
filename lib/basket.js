// The main bot's second side (Research 54): a market-neutral basket. Once per UTC day it buys the coins that stand near the top of their
// 20/40/60-day range and sells short those near the bottom, the same amount on both sides. It earns when strong coins keep beating weak ones,
// whatever the market as a whole does, so it moves differently from the SHORT signals (NOTLAR.md, Araştırma 54).
// Since Research 58 half of the basket is chosen by who trades with market orders instead: LONG where buyers press, SHORT where sellers do.
// Own book: st.basket, outside st.positions, the learning memory, the 40-trade filter and the giveback guard. Its results go to the same balance.
// Paper only, like everything here: a "fill" is a price from the ticker with taker fee and slippage, or what the next minutes did with a limit order (settleOrders).
import { CONFIG as C } from './config.js';
import { ek } from './yazi.js';
import { okxCandles, okxCandlesSince, okxFundingHistory, okxTakerDays } from './sources.js';

const DAY = 864e5, MIN = 6e4, DUST = 0.01;   // DUST: $, less is no position
const usd = v => (v < 0 ? '-$' : '+$') + Math.abs(v).toFixed(2);

// The B.n coins with the largest mean volume of the 30 days that end with `day`. K = { coin: closed daily candles [{ t, c, v }], oldest first },
// day = open time of that day's candle. vol = 30-day volatility of the daily log returns.
export function universe(K, day, B = C.BASKET) {
  const rows = [];
  for (const coin of Object.keys(K).sort()) {
    const k = K[coin], i = k.findIndex(x => x.t === day);
    if (i < 29 || k[i - 29].t !== day - 29 * DAY) continue;
    let v = 0; for (let j = i - 29; j <= i; j++) v += k[j].v;
    rows.push({ coin, k, i, v: v / 30 });
  }
  const uni = rows.sort((a, b) => b.v - a.v).slice(0, B.n).sort((a, b) => (a.coin < b.coin ? -1 : 1));
  for (const r of uni) {
    let s = 0, s2 = 0;
    for (let j = r.i - 29; j <= r.i; j++) { const x = j ? Math.log(r.k[j].c / r.k[j - 1].c) : 0; s += x; s2 += x * x; }
    r.vol = Math.sqrt(Math.max(s2 / 30 - (s / 30) ** 2, 1e-10));
  }
  return uni;
}
// Where the close stands in its 20/40/60-day range of closes, 0 (bottom) to 1 (top); null without 60 days in a row.
function rangeScore({ k, i }, day, B) {
  const long = Math.max(...B.days), c = k[i].c;
  if (i < long - 1 || k[i - long + 1].t !== day - (long - 1) * DAY) return null;
  return B.days.reduce((a, n) => {
    let hi = -Infinity, lo = Infinity;
    for (let j = i - n + 1; j <= i; j++) { hi = Math.max(hi, k[j].c); lo = Math.min(lo, k[j].c); }
    return a + (hi > lo ? (c - lo) / (hi - lo) : 0.5);
  }, 0) / B.days.length;
}
// Who trades with market orders: (buys − sells) / (buys + sells) over B.flow.n days, −1 … +1 (Research 58); null when a day is missing.
// The candles carry b (taker buys) and s (taker sells) in USDT.
function flowScore({ k, i }, day, B) {
  let d = 0, v = 0;
  for (let j = i - B.flow.n + 1; j <= i; j++) { const x = k[j]; if (!x || !(x.b + x.s > 0)) return null; d += x.b - x.s; v += x.b + x.s; }
  return d / (v + 1);
}
// One ranking: the top share B.q gets +0.5 in total, the bottom share −0.5, calmer coins more (1 / volatility, at least B.volFloor).
// Coins with the same score share the places that are left for them: on some days two dozen coins are at their 60-day low (score 0) together, and
// neither their names nor the size of their prices may choose among them (Research 74).
function rankSides(uni, score, B) {
  const a = uni.map(r => ({ coin: r.coin, vol: r.vol, x: score(r) })).filter(r => r.x != null).sort((p, q) => p.x - q.x), n = Math.round(a.length * B.q), w = {};
  if (a.length < 15 || n < 2) return { w, x: {}, n: a.length };
  for (const [side, cut, isIn] of [[-0.5, a[n - 1].x, x => x < a[n - 1].x], [0.5, a[a.length - n].x, x => x > a[a.length - n].x]]) {
    const sure = a.filter(r => isIn(r.x)), tied = a.filter(r => r.x === cut), part = (n - sure.length) / tied.length;
    const z = [...sure, ...tied].map((r, j) => (j < sure.length ? 1 : part) / Math.max(r.vol, B.volFloor)), sum = z.reduce((p, q) => p + q, 0);
    [...sure, ...tied].forEach((r, j) => { w[r.coin] = (w[r.coin] || 0) + side * z[j] / sum; });
  }
  return { w, x: Object.fromEntries(a.map(r => [r.coin, +r.x.toFixed(4)])), n: a.length };
}

// Target of the day: the mean of the last B.tranches daily portfolios (the list changes slowly, which keeps costs low). Gross at most 1.
// e = ranked by the price range, h = ranked by the buyers (B.flow; share B.flow.w of the basket). hGiven: use these buyer weights
// instead of computing them (an earlier day's), null = the price ranking alone.
export function basketTarget(K, day, B = C.BASKET, hGiven = undefined) {
  const calc = !!B.flow && hGiven === undefined, f = B.flow && hGiven !== null ? B.flow.w : 0, e = {}, h = { ...hGiven }, w = {}; let E0 = null, H0 = null, used = 0;
  for (let i = 0; i < B.tranches; i++) {
    const d = day - i * DAY, uni = universe(K, d, B), E = rankSides(uni, r => rangeScore(r, d, B), B), H = calc ? rankSides(uni, r => flowScore(r, d, B), B) : null;
    if (i === 0) { E0 = E; H0 = H; }
    if (Object.keys(E.w).length && (!H || Object.keys(H.w).length)) used++;
    for (const [c, x] of Object.entries(E.w)) e[c] = (e[c] || 0) + x / B.tranches;
    if (H) for (const [c, x] of Object.entries(H.w)) h[c] = (h[c] || 0) + x / B.tranches;
  }
  for (const c of new Set([...Object.keys(e), ...Object.keys(h)])) w[c] = (1 - f) * (e[c] || 0) + f * (h[c] || 0);
  return { w, e, h, n: E0.n, score: E0.x, flow: H0 ? H0.x : {}, used };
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
  if (Math.abs(x.q * price) < DUST) delete b.pos[coin]; else b.pos[coin] = x;
}
const sides = b => { const L = [], S = []; for (const [c, x] of Object.entries(b.pos)) (x.q > 0 ? L : S).push(c); return { L, S }; };

// The trades of the daily setting are limit orders first (Research 103). Each waits at the price with which the next full minute opens. When the price goes THROUGH it within B.rest
// full minutes, the order was filled there (maker fee, no slippage); if not, the trade is done at the market at their end. The setting itself books market orders at once, so that no
// position hangs between two checks; the next check sees what those minutes really were and books the difference. Without all of these minutes, or with a price that cannot be true
// (30% away from the one at the setting; in 1,005 nights it was never 10%), the market order stands. The order has to start with the minutes that are looked at: with a price read
// one minute before them the same rule loses money. The day's row in b.hist gets four more numbers: saved $, orders filled, done at the market later, not readable.
async function settleOrders(st, b, { now, log, runJobs, minutes }) {
  const w = b.wait, { t, n, o } = w, from = Math.ceil(t / MIN) * MIN, to = from + n * MIN, all = Object.keys(o), K = {};
  if (now < to + MIN) return;
  delete b.wait;   // whatever happens below: never twice
  const read = async c => { try { K[c] = (await minutes(c, t)).k.filter(x => x.done && x.t >= from && x.t < to); } catch (e) { /* stays a market order */ } };
  if ((await runJobs(all, read)) === false) { b.wait = w; return; }   // no time for all of them: at the next check
  let saved = 0, fees = 0, hit = 0, late = 0;
  for (const c of all) {
    const [dq, p] = o[c], s = Math.sign(dq), k = K[c];
    if (k?.length !== n || [k[0].o, k[n - 1].c].some(x => Math.abs(x / p - 1) > 0.3)) continue;
    const at = k[0].o, full = k.some(x => (s > 0 ? x.l < at : x.h > at)), was = p * (1 + s * C.SLIP), px = full ? at : k[n - 1].c * (1 + s * C.SLIP);
    const fee = Math.abs(dq) * (px * (full ? C.MAKER_FEE : C.FEE) - was * C.FEE);
    saved += dq * (was - px) - fee; fees += fee; if (full) hit++; else late++;
  }
  const lost = all.length - hit - late;
  st.balance += saved; st.stats.feesPaid += fees; b.net += saved; b.fees += fees;
  b.hist[b.hist.length - 1].push(+saved.toFixed(4), hit, late, lost);
  log('BASKET', '', `sepet emirleri: ${all.length} emrin ${hit}${ek(hit)} beklediği fiyattan doldu · beklemek $${Math.abs(saved).toFixed(2)} ${saved < 0 ? 'kaybettirdi' : 'kazandırdı'}${lost ? ` · ${lost} emrin fiyatı okunamadı` : ''}`);
}

// One check. ctx: { now, prices, coins (tradable crypto coins), log, runJobs (false: it had no time for all of them), src }
// src = { daily(coin), taker(coin), funding(coin, since), minutes(coin, since) } for tests.
// Returns true when something was traded (the state is then written at the end of the check).
export async function basketStep(st, { now, prices, coins, log, runJobs, src = {} }) {
  const B = C.BASKET;
  if (!B && !Object.keys(st.basket?.pos || {}).length) return false;
  const b = (st.basket = st.basket || freshBasket(now));
  const px = c => prices[c] || null, daily = src.daily || (c => okxCandles(c, '1Dutc', 100)), taker = src.taker || okxTakerDays, funding = src.funding || okxFundingHistory, minutes = src.minutes || ((c, since) => okxCandlesSince(c, since, ['1m']));
  if (b.wait) await settleOrders(st, b, { now, log, runJobs, minutes });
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
        log('BASKET', c, `sepetteki ${was} acil stop · fiyat bir günde %${Math.round(Math.abs(p / x.ref - 1) * 100)} ters gitti · açıldığından beri ${usd(r)}`);
      }
    } else if (!x.miss) x.miss = now;
    else if (now - x.miss > DAY) { fill(st, b, c, -x.q, x.m, now); traded = true; log('BASKET', c, 'fiyatı 24 saattir yok (listeden kalkmış olabilir) · son fiyattan kapatıldı'); }
  }
  const day = Math.floor(now / DAY) * DAY - DAY;   // open time of the last closed daily candle
  if (b.day !== day && now - (b.tryAt || 0) > 10 * 6e4) {
    b.tryAt = now;
    const held = Object.keys(b.pos), list = [...new Set([...coins, ...held])].filter(c => !B.skip.includes(c)), K = {};
    const read = async c => { try { K[c] = (await daily(c)).filter(x => x.done !== false); } catch (e) { /* tried again below */ } };
    const later = why => { b.upnl = +basketUpnl(b, prices).toFixed(2); throw new Error(`${why}, sonraki kontrolde yeniden denenecek`); };
    const all = async (cs, fn) => { if ((await runJobs(cs, fn)) === false) later('kontrolün süresi yetmedi'); };   // nothing is bought, sold or booked with half of the answers
    await all(list, read);
    await all(list.filter(c => !K[c]), read);
    // a held coin that could not be read, or whose answer still ends the day before, would be sold for no reason: wait for the next check instead (a delisted
    // one has no price either); after six hours the others are set and that coin stays as it is
    const old = c => !K[c].some(x => x.t === day) && K[c].some(x => x.t === day - DAY), late = now - day - DAY >= 6 * 36e5;
    const lost = list.filter(c => !K[c] || old(c)), blind = new Set(lost.filter(c => b.pos[c] && px(c)));
    if (lost.length > list.length * 0.05 || (blind.size && !late)) later(`günlük mumlar eksik (${lost.length}/${list.length} coin okunamadı)`);
    // buyers and sellers of the last days for every coin that can be ranked (B.flow)
    let hGiven, note = '';
    const lastList = () => {   // six hours without usable data: the last buyer list for up to three days, then the price ranking alone
      const keep = b.half?.f > 0 && day - b.half.day <= 3 * DAY;
      note = keep ? ' · alıcı verisi okunamadı, o yarı önceki listeyle kaldı' : ' · alıcı verisi okunamadı, sepet sadece fiyat gücüne göre';
      return keep ? Object.fromEntries(Object.entries(b.half.w).filter(([, x]) => x[1]).map(([c, x]) => [c, x[1]])) : null;
    };
    if (B.flow) {
      const need = [...new Set(Array.from({ length: B.tranches }, (_, i) => universe(K, day - i * DAY, B).map(r => r.coin)).flat())], F = {};
      const readF = async c => { try { F[c] = new Map((await taker(c)).map(x => [x.t, x])); } catch (e) { /* tried again below */ } };
      await all(need, readF);
      await all(need.filter(c => !F[c]), readF);
      // the closed day is complete when its row holds nearly the whole volume of its candle; at most a tenth of the coins may lack that
      const row = c => F[c]?.get(day), thin = need.filter(c => !row(c) || row(c).b + row(c).s < 0.9 * K[c].find(x => x.t === day)?.v);
      const few = need.length > 0 && thin.length <= need.length * 0.1, gone = need.some(c => !row(c) && b.half?.w[c]?.[1]);
      if (few && (!gone || late)) {
        for (const c of need) for (const x of K[c]) { const y = F[c]?.get(x.t); if (y) { x.b = y.b; x.s = y.s; } }
      } else if (!late) later(`alıcı/satıcı hacmi eksik (${thin.length}/${need.length} coin)`);
      else hGiven = lastList();
    }
    let T = basketTarget(K, day, B, hGiven);
    // an earlier day of the window is missing for nearly every coin: without this the basket would stand still until that day is two weeks old
    if (T.used < B.tranches && B.flow && hGiven === undefined && late) T = basketTarget(K, day, B, hGiven = lastList());
    if (T.used < B.tranches) later(`sepet sıralaması eksik (${T.n} coin)`);
    // funding paid or received since the last rebalance (positions did not change in between): LONG pays a positive rate, SHORT receives it.
    // Every contract is charged at midnight as well, a minute before the first check of the day. A charge that is not listed yet would be passed over for good
    // (the next booking starts from now), so the basket waits for it; six hours later, or for a tenth of the coins, it is a cent or two
    let fund = 0, open = 0;
    await all(held, async c => {
      const x = b.pos[c], from = Math.max(b.fundT, x.o); let paid = [];
      try { paid = await funding(c, from); } catch (e) { /* not listed either */ }
      if (from < day + DAY && !paid.some(f => f.t >= day + DAY)) open++;
      for (const f of paid) if (f.t <= now) fund -= x.q * (x.ref + (px(c) || x.m)) / 2 * f.r;
    });
    if (open > held.length * 0.1 && !late) later(`gece yarısının fonlama ödemesi daha listede yok (${open}/${held.length} coin)`);
    st.balance += fund; b.net += fund; b.fund += fund; b.fundT = now;
    const before = b.net + basketUpnl(b, prices), equity = st.balance + st.positions.reduce((a, p) => a + (p.upnl || 0), 0) + basketUpnl(b, prices);
    // what each half has earned with prices alone since the last setting (no costs, no funding): shows later which one works
    b.parts = b.parts || { e: 0, h: 0, since: now };
    if (b.half) for (const [c, [we, wh, ref]] of Object.entries(b.half.w)) { const p = px(c); if (p) { const r = (p / ref - 1) * b.half.usd; b.parts.e += (1 - b.half.f) * we * r; b.parts.h += b.half.f * wh * r; } }
    b.rule = B.flow ? `flow${B.flow.n}` : 'range';
    const turn0 = b.turn, first = !held.length, wait = {};
    for (const c of [...new Set([...held, ...Object.keys(T.w)])].sort()) {
      const p = px(c), q = b.pos[c]?.q || 0; if (!p) continue;
      if (blind.has(c)) { b.pos[c].ref = p; continue; }
      const w = (T.w[c] || 0) * B.share * equity, want = Math.abs(w) < DUST ? 0 : w / p, d = want - q;   // nothing is left behind that fill() would drop unsold
      if (d && !(want && Math.abs(d * p) < B.minTrade * equity)) { fill(st, b, c, d, p, now); wait[c] = [d, p]; }
      if (b.pos[c]) { b.pos[c].ref = p; b.pos[c].s = T.score[c] ?? null; b.pos[c].f = T.flow[c] ?? null; }
    }
    b.day = day; b.n = T.n; traded = true;
    if (B.rest && Object.keys(wait).length) b.wait = { t: now, n: B.rest, o: wait };
    const f = B.flow && hGiven !== null ? B.flow.w : 0, r5 = x => +(x || 0).toFixed(5);
    b.half = { day: hGiven ? b.half.day : day, usd: +(B.share * equity).toFixed(2), f, w: Object.fromEntries([...new Set([...Object.keys(T.e), ...Object.keys(T.h)])].filter(px).map(c => [c, [r5(T.e[c]), r5(T.h[c]), px(c)]])) };
    const { L, S } = sides(b), total = b.net + basketUpnl(b, prices), prev = b.hist.length ? b.hist[b.hist.length - 1][1] : 0;
    const top = (cs, k = 4) => cs.sort((a, z) => Math.abs(b.pos[z].q * b.pos[z].m) - Math.abs(b.pos[a].q * b.pos[a].m)).slice(0, k).join(', ');
    b.hist = [...b.hist, [now, +before.toFixed(2), L.length, S.length, +((b.turn - turn0) / equity).toFixed(3), +b.parts.e.toFixed(2), +b.parts.h.toFixed(2)]].slice(-400);
    log('BASKET', '', first
      ? `güçlü–zayıf sepeti açıldı · en güçlü ${L.length} coin LONG (${top(L)}…) · en zayıf ${S.length} coin SHORT (${top(S)}…) · her taraf sermayenin %${+(B.share * 50).toFixed(1)}${ek((B.share * 50).toFixed(1))}`
      : `sepet günlük ayarlandı · ${L.length} LONG (${top(L)}…) · ${S.length} SHORT (${top(S)}…) · son gün ${usd(before - prev)} · başından beri ${usd(total)}${note}`);
  }
  b.upnl = +basketUpnl(b, prices).toFixed(2);
  return traded;
}
