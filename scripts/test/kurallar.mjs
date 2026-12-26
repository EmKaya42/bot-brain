// The bot's rules written a second time, straight from their description (CLAUDE.md, NOTLAR.md), and compared with the engine after every check of
// motor.mjs. Everything is worked out from the made-up exchange's own numbers (piyasa.mjs), so a mistake in the engine cannot hide behind its own
// figures. What is compared:
//   · guard: the signals' result, its 24-hour high, when it has to fire, what it closes, how long the half size lasts
//   · entries, both ways: whatever was opened had to be opened, and nothing that fits all rules was left out (charts, volume, 10-day move, news, plan,
//     funding, money flow, waiting time after a close, stricter rule after a stop, number of positions)
//   · size: risk at the stop, half after two full stops, half after the guard · R of every trade
//   · basket: an own cash book (fees, slippage, funding, the limit orders of the day's setting), its target, set once a day, the emergency stop
//   · lab: the exits of every book replayed on 5-minute candles, sizes and limits
// The functions that read a chart (readChart, planTrade) are the bot's own ones here; birim.mjs checks those against stored numbers.
import { MIN, HOUR, DAY } from './piyasa.mjs';

const dirOf = p => (p.dir === 'LONG' ? 1 : -1), near = (a, b, tol) => Math.abs(a - b) <= tol, iso = t => new Date(t).toISOString().slice(5, 16);
const sum = (l, f) => l.reduce((a, x) => a + f(x), 0);

export function kurallar({ M, C, lib, bad, replay, sell }) {
  const { readChart, planTrade, LAB } = lib;
  const own = new Map();      // what this file knows after check number n (a check that was not kept by the storage is forgotten here, too)
  const seen = { koruma: 0, giris: 0, yarimRisk: 0, korumaYarim: 0, dersKapisi: 0, bekleme: 0, sinir: 0, sepetGun: 0, emirDoldu: 0, emirPiyasa: 0, acilStop: 0, laboratuvar: 0, kacan: 0, akis: {}, elenen: {} };
  const count = (o, k) => { o[k] = (o[k] || 0) + 1; };

  // closed candles of one chart as they were at a moment, as many as the bot reads
  const closed = (coin, m, at, n = 149) => {
    const a = M.tf(coin, m), len = m * MIN, j = Math.floor((at - M.start) / len), out = [];
    for (let i = Math.max(0, j - n); i < j; i++) out.push({ t: M.start + i * len, o: a.o[i], h: a.h[i], l: a.l[i], c: a.c[i], v: a.v[i] });
    return out;
  };
  const daily = (coin, now) => { const j = Math.floor((now - M.start) / DAY), a = M.tf(coin, 1440); return [...M.p[coin].od.map(x => ({ t: x.t, c: x.c, v: x.v })), ...Array.from({ length: j }, (_, i) => ({ t: M.start + i * DAY, c: a.c[i], v: a.v[i] }))]; };

  // R of a closed trade from its fills (the bot saw a coin that left the exchange for the last time at lastCheck)
  const known = c => (/listeden kalkmış/.test(c.why) || (!/zarar durdur|stopu çalıştı|iz süren|kâr al/.test(c.why) && c.closedAt - c.lastCheck > 3 * MIN) ? c.lastCheck : c.closedAt);   // closed by the guard, a signal or news while its candles did not come: the bot knows the way only up to the last candle it read
  const rOf = c => { const d = dirOf(c), r = replay(c, known(c)), half = sum(r.sales, x => x[1]); return sum(r.sales, ([px, f]) => d * (px - c.entry) * f / c.r) + d * (c.exit - c.entry) * (1 - half) / c.r; };
  // what an open position is worth at a price: the half that was sold plus the rest
  const worth = (p, px) => { const s = replay(p, p.lastCheck).sales; return sum(s, ([x, f]) => sell(p, x, p.qty0 * f, true)) + dirOf(p) * (px - p.entry) * p.qty0 * (1 - sum(s, x => x[1])); };

  // money flow: +1 for every sign that money goes the trade's way, −1 against (NOTLAR: taker volumes, open interest with the price, funding, Binance spot)
  function flow(coin, d) {
    const g = M.served[coin] || {}; let s = 0;
    if (g.taker) { const six = g.taker.slice(0, 6), x = sum(six, r => +r[2]) / sum(six, r => +r[1]); s += d * (x > 1.08 ? 1 : x < 0.92 ? -1 : 0); }
    if (g.oi && g.spot) {
      const up = (+g.oi[0][1] / +g.oi[12][1] - 1) * 100, k = g.spot.slice(-5, -1), move = +k[3][4] / +k[0][1] - 1;
      if (up > 0.3) s += d * Math.sign(move);
    }
    if (g.fund != null) s += d * (g.fund > 0.0005 ? -1 : g.fund < -0.0005 ? 1 : 0);
    if (g.spot) { const k = g.spot.slice(-5, -1), x = sum(k, r => +r[9]) / sum(k, r => +r[5]); s += d * (x > 0.55 ? 1 : x < 0.45 ? -1 : 0); }
    return s;
  }

  // the basket's target weights: mean of the last five daily lists, half by price range, half by who trades with market orders. Coins with the same
  // score (several at their 60-day low or high) take equal parts of the places that are left for them, so neither names nor prices choose
  function target(coins, now) {
    const B = C.BASKET, last = Math.floor(now / DAY) * DAY - DAY, w = {}, K = Object.fromEntries(coins.map(c => [c, daily(c, now)]));
    for (let back = 0; back < 5; back++) {
      const day = last - back * DAY, rows = [];
      for (const c of coins) {
        const i = K[c].findIndex(x => x.t === day), k = K[c].slice(0, i + 1); if (k.length < 60) continue;
        const ret = k.slice(-31).map((x, j, a) => (j ? Math.log(x.c / a[j - 1].c) : 0)).slice(1), m = sum(ret, x => x) / 30;
        const place = n => { const cl = k.slice(-n).map(x => x.c); return (cl[n - 1] - Math.min(...cl)) / (Math.max(...cl) - Math.min(...cl)); };
        const tk = k.slice(-10).map(x => M.taker(c, [String(x.t), '', '', '', '', '', '', String(x.v)]));
        rows.push({ c, vol: sum(k.slice(-30), x => x.v), sd: Math.sqrt(sum(ret, x => (x - m) ** 2) / 30), e: (place(20) + place(40) + place(60)) / 3, h: sum(tk, r => r[2] - r[1]) / sum(tk, r => +r[2] + +r[1]) });
      }
      const uni = rows.sort((a, b) => b.vol - a.vol).slice(0, B.n), q = Math.round(uni.length * 0.2);
      for (const key of B.flow ? ['e', 'h'] : ['e']) {
        const part = B.flow ? 0.5 : 1;
        for (const [side, before] of [[-0.5, (x, y) => x[key] < y[key]], [0.5, (x, y) => x[key] > y[key]]]) {
          // the share of a place that a coin gets: places left after the better ones, divided by all with its score
          const l = uni.map(x => { const better = uni.filter(y => before(y, x)).length, equal = uni.filter(y => y[key] === x[key]).length; return [x, Math.min(1, Math.max(0, (q - better) / equal)) / Math.max(x.sd, 0.03)]; }), z = sum(l, x => x[1]);
          for (const [x, m] of l) if (m) w[x.c] = (w[x.c] || 0) + side * part / 5 * m / z;
        }
      }
    }
    return w;
  }

  // the exits of a lab position on 5-minute candles; money and R from its fills
  function labReplay(p, v, until) {
    const S = { ...C.STRAT, ...(v.S || {}) }, d = dirOf(p), a = M.tf(p.coin, 5), len = 5 * MIN, tp = p.entry0 + d * p.r * S.tpR; let sl = p.entry0 - d * p.r, best = p.entry0, be = false, q = p.qty0, e = p.entry0, money = 0, R = 0;
    const out = (px, n, maker) => { const f = maker ? px : px * (1 - d * C.SLIP); money += d * (f - e) * n - n * e * C.FEE - n * f * (maker ? C.MAKER_FEE : C.FEE); R += d * (f - e) * n / (p.qty0 * p.r); q -= n; };
    const end = (t, px, maker, kind) => { out(px, q, maker); return { t, money, R, kind }; };
    const half = () => {   // at +1R
      be = true; const px = p.entry0 + d * p.r;
      if (S.pyr) { const f = px * (1 + d * C.SLIP), n = p.qty0 * S.pyr; e = (e * q + f * n) / (q + n); q += n; } else out(px, p.qty0 * S.partialFrac, true);
      sl = p.entry0 + d * p.r * S.lockR;
    };
    for (let i = Math.ceil((p.openedAt - M.start) / len); M.start + (i + 1) * len <= until; i++) {
      const t = M.start + (i + 1) * len, up = d > 0 ? a.h[i] : a.l[i], dn = d > 0 ? a.l[i] : a.h[i];
      if (d * (dn - sl) <= 0) return end(t, p.liqStop && !be ? p.bankPx : sl, false, 'stop');
      if (d * (up - tp) >= 0) { if (!be) half(); return end(t, tp, true, 'hedef'); }   // +1R lies on the way to the target
      if (d * (up - best) > 0) best = up;
      if (!be && d * (up - (p.entry0 + d * p.r)) >= 0) half();
      if (be) { const x = best - d * p.atrS * S.trailAtr; if (d * (x - sl) > 0 && Math.abs(x - sl) > 0.1 * p.r) sl = x; }
    }
    return { t: null, sl, close: px => { const n = q; out(px, q, false); return { money, R, n }; } };
  }

  // trades: every closed trade so far (id → trade), total: the sum of their results
  function check(st, { trades, total, first }) {
    const T = st.lastTick, was = own.get(st.ticks - 1) || { hist: [], fire: 0, pos: [], bpos: {}, cash: 0, fundT: T, bday: 0, lab: {}, day: null }, now = { ...was };
    own.set(st.ticks, now); own.delete(st.ticks - 8);
    const sure = !M.failShare && !st.lastError, P = c => (M.live(c, T) ? M.price(c, T) : null), rows = new Map(st.matrix.map(r => [r.coin, r]));
    const old = st.positions.filter(p => p.openedAt < T), fresh = st.positions.filter(p => p.openedAt === T), news = c => st.newsScore?.coins?.[c]?.score || 0, eq = st.equity;

    // 1. the guard
    const byGuard = st.closed.filter(c => c.closedAt >= T && /^koruma/.test(c.why)), fired = st.pauseUntil === T + C.GIVEBACK.h * HOUR;
    const v = p => worth(p, P(p.coin) ?? p.mark), sig = C.START + total - sum(byGuard, c => c.pnl) + sum(old, v) + sum(byGuard, c => worth(c, P(c.coin)));
    const from = Math.max(T - DAY, was.fire), high = Math.max(sig, ...was.hist.filter(h => h[0] >= from).map(h => h[1])), drop = (high - sig) / (eq * C.GIVEBACK.pct);
    if (sure) {
      if (old.length + byGuard.length && drop > 1.05 && !fired) bad('koruma çalışmadı', `${(high - sig).toFixed(2)} $ geri verildi, sınır ${(eq * C.GIVEBACK.pct).toFixed(2)}`);
      if (fired && drop < 0.95) bad('koruma boşuna çalıştı', `${(high - sig).toFixed(2)} $ geri verildi, sınır ${(eq * C.GIVEBACK.pct).toFixed(2)}`);
      if (!fired && byGuard.length) bad('koruma kapattı ama çalışmamış görünüyor', byGuard[0].id);
      if (fired && old.some(p => P(p.coin))) bad('korumadan sonra eski pozisyon açık kaldı', old[0].id);
      for (const c of byGuard) if (!near(c.exit / (1 - dirOf(c) * C.SLIP) / P(c.coin), 1, 2e-4)) bad('koruma yanlış fiyattan kapattı', c.id);
    }
    if (fired) { seen.koruma++; now.fire = T; }
    now.hist = [...(fired ? [] : was.hist.filter(h => h[0] >= T - DAY)), [T, sig - sum(byGuard, c => worth(c, P(c.coin)) - c.pnl)]];
    const soft = now.fire && now.fire + C.GIVEBACK.h * HOUR > T ? C.GIVEBACK.risk : 1;
    if (sure && st.soft !== soft) bad('yarım büyüklük süresi yanlış', `${st.soft} / ${soft}, koruma ${iso(now.fire)}`);

    // 2. R of the trades closed in this check, and the numbers that follow from the last trades
    for (const c of st.closed) { if (c.closedAt < T - DAY * 2) break; if (!was.pos.some(p => p.id === c.id)) continue; if (!near(rOf(c), c.R, 0.0011)) bad('R yanlış', `${c.id} bot ${c.R}, olması gereken ${rOf(c).toFixed(3)}`); }
    const lastR = st.closed.slice(0, 2).map(rOf), mult = lastR.length === 2 && lastR.every(r => +r.toFixed(4) <= -0.8) ? 0.5 : 1;
    const lastN = st.closed.slice(0, C.EQ_FILTER.n), cold = lastN.length === C.EQ_FILTER.n && sum(lastN, c => c.R) < 0, room = cold ? Math.min(C.MAX_OPEN, C.EQ_FILTER.open) : C.MAX_OPEN;
    if (st.stats.trades !== st.stats.wins + st.stats.losses || (first && st.stats.trades !== trades.size)) bad('işlem sayısı tutmuyor', `${st.stats.trades} = ${st.stats.wins} + ${st.stats.losses}, gerçek ${trades.size}`);
    if (sure && st.maxNow !== room) bad('pozisyon sınırı yanlış', `${st.maxNow} / ${room}`);
    if (sure && fresh.length && st.positions.length > room) bad('sınırdan fazla pozisyon açıldı', `${st.positions.length} / ${room}`);

    // 3. which SHORT signals fit all rules now
    const lastClose = c => Math.max(0, ...[...trades.values()].filter(t => t.coin === c).map(t => t.closedAt));
    const stopped = c => [...trades.values()].some(t => t.coin === c && t.dir === 'SHORT' && t.closedAt + 6 * HOUR > T && +rOf(t).toFixed(4) <= -0.8);
    const judge = coin => {            // null = fits, else the first rule that is against it
      const row = rows.get(coin), at = tf => M.asked[coin + tf]; if (!row || !P(coin)) return 'veri yok';
      const k = { '5m': closed(coin, 5, at('5m')), '15m': closed(coin, 15, at('15m')), '1H': closed(coin, 60, at('1H')), '4H': closed(coin, 240, at('4H')) };
      const vote = Object.fromEntries(C.TFS.map(tf => [tf, readChart(k[tf]).vote])); for (const tf of C.TFS) if (vote[tf] !== row.charts[tf].vote) bad('grafik oyu farklı', `${coin} ${tf} bot ${row.charts[tf].vote}, mumlardan ${vote[tf]}`);
      const shorts = C.TFS.filter(tf => vote[tf] === 'SHORT').length, longs = C.TFS.filter(tf => vote[tf] === 'LONG').length;
      if (!(shorts >= 3 && !longs && vote['1H'] === 'SHORT' && vote['4H'] === 'SHORT')) return 'grafikler uymuyor';
      if (T - lastClose(coin) < C.COOLDOWN_MIN * MIN) { seen.bekleme++; return 'bekleme süresi'; }
      if (news(coin) >= 2) return 'haber';
      if (M.vol24(coin, T) < 1e6) return 'hacim';
      const vol = c => Math.round(M.vol24(c, T)), larger = [...new Set([...C.COINS, ...st.universe.coins])].filter(c => P(c) && vol(c) > vol(coin)).length; if (C.TOP_VOL && larger >= C.TOP_VOL) return 'çok işlem görenlerden değil';
      const h4 = k['4H'], mom = h4[h4.length - 1].c / h4[h4.length - 61].c - 1; if (!(mom < 0)) return '10 günlük gidiş';
      const plan = planTrade('SHORT', row.price, k['15m'], k['1H'], C.STRAT, { now: T, funding: M.served[coin]?.fund }); if (!plan.ok) return plan.reason.split(' · ')[0].replace(/ \(.*/, '');
      if (!M.served[coin]?.taker) return 'para akışına bakılmadı';
      const f = flow(coin, -1); if (f < 0) return 'para akışı';
      if (stopped(coin) && !(shorts === 4 && f >= 1)) { seen.dersKapisi++; return 'stoptan sonra daha sıkı şart'; }
      return { plan, f, shorts };
    };
    if (sure) {
      for (const p of fresh) {
        const j = judge(p.coin); seen.giris++;
        if (typeof j === 'string') { bad('kurala uymayan giriş', `${p.id}: ${j}`); continue; }
        if (p.dir !== 'SHORT' || was.pos.some(x => x.coin === p.coin && P(p.coin) && old.includes(x))) bad('yanlış giriş', p.id);
        if (!near(p.r, j.plan.stopDist, p.r * 1e-9) || !near(p.atrS, j.plan.atrS, p.atrS * 1e-9)) bad('stop mesafesi yanlış', `${p.id} ${p.r} / ${j.plan.stopDist}`);
        if (p.r < p.mark * 0.0099 || p.r > p.mark * 0.0401) bad('stop çok yakın ya da uzak', `${p.id} %${(p.r / p.mark * 100).toFixed(2)}`);
        if (p.ctx.flow !== j.f || p.ctx.agree !== j.shorts) bad('para akışı puanı yanlış', `${p.id} bot ${p.ctx.flow}, olması gereken ${j.f}`);
        if (p.ctx.v !== 2 || p.ctx.h4 !== 'with' || p.ctx.fng !== (st.fng?.value ?? null)) bad('girişte yazılanlar yanlış', `${p.id} ${JSON.stringify(p.ctx)} duygu ${st.fng?.value}`);
        if (!near(p.entry, P(p.coin) * (1 - C.SLIP), p.entry * 1.5e-4) || !near(p.sl, p.entry + p.r, p.r * 1e-6) || !near(p.tp, p.entry - 3 * p.r, p.r * 1e-6)) bad('giriş, stop ya da hedef yanlış yerde', p.id);
        const risk = p.r * p.qty0 / eq / (C.RISK * mult * soft); if (!near(risk, 1, 0.002)) bad('işlem büyüklüğü yanlış', `${p.id} olması gerekenin ${risk.toFixed(4)} katı (seri ${mult}, koruma ${soft})`);   // from the account's value now: what this check still costs afterwards is under a thousandth
        if (mult < 1) seen.yarimRisk++; if (soft < 1) seen.korumaYarim++; count(seen.akis, j.f);
      }
      // nothing that fits may be left out: the bot looks up the money flow of at most 12 signals a check, and stops at the number of positions
      const looked = Object.keys(M.served).filter(c => M.served[c].taker).length;
      for (const r of st.matrix) {
        if (st.positions.some(p => p.coin === r.coin) || byGuard.some(c => c.coin === r.coin) || r.charts['1H'].vote !== 'SHORT' || r.charts['4H'].vote !== 'SHORT') continue;
        const j = judge(r.coin); if (typeof j === 'string') { count(seen.elenen, j); if (!(j === 'para akışına bakılmadı' && looked < 12)) continue; }
        if (st.positions.length >= room) { seen.sinir++; continue; }
        bad('kurala uyan sinyal açılmadı', `${r.coin}: ${typeof j === 'string' ? j : r.reason}`); seen.kacan++;
      }
      // open positions the charts or the news have turned against
      for (const p of st.positions) { const r = rows.get(p.coin); if (!r || !P(p.coin)) continue; const opp = C.TFS.filter(tf => r.charts[tf].vote === (p.dir === 'SHORT' ? 'LONG' : 'SHORT')).length; if (opp >= 3) bad('ters dönen sinyal kapatılmadı', p.id); if (-dirOf(p) * news(p.coin) >= 3.5) bad('ters haberde kapatılmadı', p.id); }
      for (const c of st.closed) {
        if (c.closedAt < T || !was.pos.some(p => p.id === c.id)) continue; const r = rows.get(c.coin);
        if (/^sinyal döndü/.test(c.why) && !(C.TFS.filter(tf => r.charts[tf].vote === (c.dir === 'SHORT' ? 'LONG' : 'SHORT')).length >= 3)) bad('sinyal dönmeden kapatıldı', c.id);
        if (/^haber/.test(c.why) && !(-dirOf(c) * news(c.coin) >= 3.5)) bad('haber yokken kapatıldı', c.id);
      }
    }
    now.pos = structuredClone(st.positions);

    // 4. the day's starting equity (shown on the panel)
    const day = new Date(T).toISOString().slice(0, 10);
    if (sure && was.day && was.day.d === day ? st.day?.eq !== was.day.eq : sure && !(st.day?.d === day && near(st.day.eq, eq, eq * 0.004))) bad('günün başlangıç sermayesi yanlış', `${st.day?.eq} / ${eq}`);
    now.day = st.day;

    // 5. the basket: an own cash book. Every change of a position is a purchase or a sale at this moment's price with slippage and fee
    const b = st.basket;
    if (b && C.BASKET) {
      const set = b.day !== was.bday, last = Math.floor(T / DAY) * DAY - DAY, held = { ...was.bpos }, against = (c, x) => (P(c) ? -Math.sign(x.q) * (P(c) / x.ref - 1) : 0);
      let cash = was.cash; const trade = (dq, px) => { const f = px * (1 + Math.sign(dq) * C.SLIP); cash -= dq * f + Math.abs(dq) * f * C.FEE; };
      // the emergency stop comes first (on the day's setting the coin may be bought again in the same check)
      for (const [c, x] of Object.entries(was.bpos)) if (against(c, x) >= C.BASKET.stop && b.pos[c]?.q !== x.q) { trade(-x.q, P(c)); delete held[c]; seen.acilStop++; }
      if (set) for (const [c, x] of Object.entries(held)) if (P(c)) for (let t = Math.ceil((was.fundT + 1) / (8 * HOUR)) * 8 * HOUR; t <= T; t += 8 * HOUR) if (t > x.o && M.live(c, t)) cash -= x.q * M.price(c, t) * M.funding(c, t);
      let orders = 0, cost = 0;
      for (const c of new Set([...Object.keys(held), ...Object.keys(b.pos)])) {
        const x = held[c], dq = (b.pos[c]?.q || 0) - (x?.q || 0); if (!dq) continue;
        const px = P(c) ?? x.m, left = cash; trade(dq, px); cost += left - cash - dq * px;
        // each of the day's trades is a limit order first; written down are its size and this moment's price (a stray last trade: the nearer of bid and ask)
        if (set && P(c)) { const o = b.wait?.o[c], y = M.quote(c, T), px = y.last > y.ask * 1.01 ? y.ask : y.last < y.bid * 0.99 ? y.bid : y.last; orders++; if (sure && !(o && near(o[0] / dq, 1, 1e-6) && near(o[1] / px, 1, 1e-5))) bad('sepetin limit emri yanlış', `${c} ${JSON.stringify(o)}, olması gereken ${dq} ${px}`); }
        if (!set && !(x && !b.pos[c] && !P(c))) bad('sepet sebepsiz değişti', `${c} ${x?.q} → ${b.pos[c]?.q}`);
      }
      if (sure) for (const [c, x] of Object.entries(b.pos)) if (against(c, x) > C.BASKET.stop * 1.001) bad('sepette acil stop çalışmadı', c);
      if (set && sure && !(Object.keys(b.wait?.o || {}).length === orders && (!orders || b.wait.t === T))) bad('sepetin limit emirleri eksik ya da fazla', `${Object.keys(b.wait?.o || {}).length} / ${orders}`);
      // and at the next check: the order waits at the price of the next full minute; when one of the three minutes from then on went through it, that was the price, with the lower fee
      // and no slippage; else it was a market order at their end
      const w = was.wait; now.wait = structuredClone(b.wait || null);
      if (w && b.wait?.t === w.t) { if (T >= w.t + 5 * MIN) bad('sepetin limit emirleri bekliyor', iso(w.t)); }
      else if (w) {
        const i = Math.ceil((w.t - M.start) / MIN), row = b.hist.find(r => r[0] === w.t) || [], n = [0, 0, 0]; let diff = 0;
        for (const [c, [dq, p]] of Object.entries(w.o)) {
          if (!M.live(c, T)) { n[2]++; continue; }
          const q = M.p[c], at = q.o[i], low = Math.min(q.l[i], q.l[i + 1], q.l[i + 2]), high = Math.max(q.h[i], q.h[i + 1], q.h[i + 2]), hit = dq > 0 ? low < at : high > at;
          const left = (px, slip, fee) => { const f = px * (1 + Math.sign(dq) * slip); return dq * f + Math.abs(dq) * f * fee; };   // money that leaves the account
          diff += left(p, C.SLIP, C.FEE) - (hit ? left(at, 0, C.MAKER_FEE) : left(q.c[i + 2], C.SLIP, C.FEE)); n[hit ? 0 : 1]++;
        }
        if (sure && !(near(row[7], diff, 0.0002) && row.slice(8).join() === n.join())) bad('sepetin limit emirleri yanlış hesaplandı', `bot ${row.slice(7).join(' ')}, olması gereken ${diff.toFixed(4)} ${n.join(' ')}`);
        cash += sure ? diff : row[7] || 0; seen.emirDoldu += n[0]; seen.emirPiyasa += n[1];
      }
      const mine = cash + sum(Object.entries(b.pos), ([c, x]) => x.q * (P(c) ?? x.m)), bots = b.net + sum(Object.values(b.pos), x => x.q * (x.m - x.e));
      if (!st.lastError && !near(mine, bots, (0.02 + eq * 3e-5) * (sure ? 1 : 4))) { bad('sepetin hesabı tutmuyor', `bot ${bots.toFixed(3)}, olması gereken ${mine.toFixed(3)}`); cash += bots - mine; }
      if (sure && b.day !== last) bad('sepet bugün ayarlanmadı', iso(b.day));
      if (set && sure && !near(b.half.usd, C.BASKET.share * (eq + cost), 0.02)) bad('sepetin büyüklüğü yanlış', `${b.half.usd} $, olması gereken ${(C.BASKET.share * (eq + cost)).toFixed(2)} $`);   // its share of the account's value now, before its own costs
      if (set) {
        seen.sepetGun++; now.fundT = T;
        if (sure) {
          const w = target(M.coins.filter(c => P(c)), T), side = C.BASKET.share * eq;
          for (const c of new Set([...Object.keys(w), ...Object.keys(b.pos)])) { const has = (b.pos[c]?.q || 0) * (P(c) || 0) / side, want = w[c] || 0; if (P(c) && !near(has, want, 0.001 / C.BASKET.share * 1.02 + Math.abs(want) * 0.01)) bad('sepet hedefinden farklı', `${c} ${has.toFixed(4)}, olması gereken ${want.toFixed(4)}`); }
        }
      }
      Object.assign(now, { cash, bday: b.day, bpos: structuredClone(b.pos) });
    }

    // 6. the lab's books
    now.lab = {};
    for (const rule of LAB) {
      const k = st.lab.books[rule.id], before = was.lab[rule.id] || []; if (!k) continue;
      now.lab[rule.id] = k.positions.map(p => { const o = before.find(x => x.coin === p.coin && x.openedAt === p.openedAt); return { ...structuredClone(p), entry0: o?.entry0 ?? p.entry }; });
      if (rule.kind === 'dc' || !sure) continue;
      for (const c of k.closed) {
        const p = before.find(x => x.coin === c.coin && x.openedAt === c.openedAt); if (!p || k.positions.some(x => x.coin === p.coin && x.openedAt === p.openedAt)) continue;
        seen.laboratuvar++;
        const byRule = /zarar durdur|stopu çalıştı|iz süren|kâr al|likidasyon/.test(c.why), r = labReplay(p, rule, byRule ? c.closedAt : /listeden kalkmış/.test(c.why) ? p.lastCheck : M.asked[c.coin + '5m']), px = P(c.coin) ?? p.mark, x = r.t ? r : r.close(px);
        if (byRule !== !!r.t || (r.t && r.t !== c.closedAt)) bad('laboratuvar: stop/hedef kaçtı', `${rule.id} ${c.coin} ${c.why} ${iso(c.closedAt)}, gerçekte ${r.kind || 'yok'} ${r.t ? iso(r.t) : ''}`);
        else if (!near(x.money, c.pnl, 0.0051 + (x.n || 0) * px * 1.2e-4) || !near(x.R, c.R, 0.0052 + (x.n || 0) / p.qty0 * px * 1.2e-4 / p.r)) bad('laboratuvar: sonuç yanlış', `${rule.id} ${c.coin} ${c.why.slice(0, 24)} bot ${c.pnl} $ ${c.R}R, olması gereken ${x.money.toFixed(3)} $ ${x.R.toFixed(3)}R`);
      }
      for (const p of k.positions) {
        const o = now.lab[rule.id].find(x => x.coin === p.coin); if (!P(p.coin)) continue;
        const r = labReplay(o, rule, p.lastCheck); if (r.t) bad('laboratuvar: stop/hedef görülmedi', `${rule.id} ${p.id} ${r.kind} ${iso(r.t)}`); else if (!near(r.sl, p.sl, p.r * 1e-6)) bad('laboratuvar: stop yanlış yerde', `${rule.id} ${p.id} ${p.sl} / ${r.sl}`);
        if (p.openedAt !== T) continue;
        if (rule.noLong && p.dir === 'LONG') bad('laboratuvar: LONG açıldı', rule.id);
        if (rule.id === 'genis' && C.TOP_VOL && !st.positions.some(x => x.coin === p.coin)) seen.genis = (seen.genis || 0) + 1;
        if (k.positions.length > (rule.maxOpen || 5)) bad('laboratuvar: çok pozisyon', `${rule.id} ${k.positions.length}`);
        if (!rule.conviction && !rule.iso) { const x = p.r * p.qty0 / k.equity / C.LAB_RISK / (rule.riskX || 1); if (![1, 0.5, 0.25].some(m => near(x, m, 0.03 * m))) bad('laboratuvar: büyüklük yanlış', `${rule.id} ${p.id} ${x.toFixed(3)}`); }
      }
    }
  }
  return { check, seen, known };
}
