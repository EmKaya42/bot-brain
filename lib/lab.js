// Test lab: alternative rule sets traded side by side on paper, each with its own $1,000 book.
// They see the same charts, money flow and news as the live bot but never change what the live bot does.
// A rule moves to the live bot only after it beats the control book over enough trades (see NOTLAR.md, Research 4).
// Paper trading only: no orders are ever sent to an exchange.
import { CONFIG as C } from './config.js';
import { newPosition, stepPosition } from './strategy.js';

const H = 3.6e6;
export const LAB = [
  { id: 'ctrl', name: 'Kontrol', desc: 'ana botun 23 Aralık\'a kadarki kuralları (LONG ve SHORT, en fazla 5 pozisyon, işlem başı %1 risk, günlük %2 kayıp limiti) · diğer denemeler buna göre ölçülür' },
  // Research 101 and 102 (26 Dec 2026): h0, tp25, brx, brup, rej, flow1 and a list of 30 coins on the main bot's present rules, 39 past periods, 2,160 days, every day once: none passed.
  // These books go on as information only; no number of live trades here can turn that round (30 trades = ±5.5R of luck).
  { id: 'h0', name: 'Gece yarısı arası', desc: '00:00–01:00 UTC arası yeni giriş yok · ana botun bugünkü kurallarıyla geçmişte işe yaramadı (55 günde %0.1 daha az), ana bota eklenmedi', h0: true },
  { id: 'contra', name: 'Eski korku dersi', desc: 'K&A ≤15 iken SHORT için para akışı ≥1 (Araştırma 3 kaldırdı, canlıda doğrulanıyor)', contra: true },
  { id: 'sticky', name: 'Kalıcı günlük limit', desc: '%2 günlük kayıp görülünce gün sonuna kadar giriş yok (geçmişte kararsız)', sticky: true },
  { id: 'nodl', name: 'Günlük limit yok', desc: 'günlük %2 kayıp limiti kapalı', noDayLoss: true },
  { id: 'nonews', name: 'Haber filtresi yok', desc: 'haberler giriş engellemez ve pozisyon kapatmaz', noNews: true },
  { id: 'max5', name: '5 pozisyon (filtresiz)', desc: 'her zaman en fazla 5 pozisyon · kontrol hesabında son 10 işlem ekside iken en fazla 3 pozisyon var, bu defterde o filtre yok', maxOpen: 5, noEq: true },
  { id: 'max3', name: '3 pozisyon', desc: 'eski kural: aynı anda en fazla 3 pozisyon · ana bot 23 Aralık\'tan beri 20 küçük pozisyon açıyor, bu defter yalnız bilgi için', maxOpen: 3 },
  { id: 't15', name: 'Yakın iz süren stop', desc: 'iz süren stop 2 yerine 1.5 ATR (geçmişte bir dönemde iyi, birinde kötü)', S: { trailAtr: 1.5 } },
  { id: 'x2', name: 'Risk ×2', desc: 'işlem başına %2 risk (günlük limit %4) · geçmişte kâr ×2, en büyük düşüş ×2 (~%30)', riskX: 2 },
  { id: 'x3', name: 'Risk ×3', desc: 'işlem başına %3 risk (günlük limit %6) · geçmişte kâr ×3, en büyük düşüş ~%45', riskX: 3 },
  { id: 'whaleV', name: 'Balina vetosu', desc: 'son 30 dk $10k+ işlemlerde balinalar ters yönde net ≥%40 ise giriş yok (geçmişte karışık sonuç)', whaleVeto: 0.4 },
  { id: 'whaleN', name: 'Balina şartı', desc: 'balinalar aynı yönde net ≥%20 olmalı (geçmişte bir dönemde iyi, birinde kötü)', whaleNeed: 0.2 },
  { id: 'flow1', name: 'Para akışı şart', desc: 'her girişte para akışı ≥1 · ana botun bugünkü kurallarıyla geçmişte işe yaramadı (55 günde %0.1 daha az), ana bota eklenmedi', flowMin: 1 },
  // 20 Dec 2026 (Research 6), the user's idea: when the signal proves right, make the position bigger instead of taking half off.
  // At +1R buy 50% more (market order); the stop goes to +0.2R of the first entry as in the live rules. Backtest: better than the
  // live rules from August to December (3 data sets), clearly worse in June–August (−34% vs −25%): it enlarges losing periods too.
  { id: 'pyr', name: 'Kazanana ekle', desc: '+1R\'de yarısını kapatmak yerine pozisyona %50 eklenir · stop +0.2R, iz süren stop 2 ATR, hedef 3R (canlı kurallar gibi) · geçmiş test: Ağustos–Aralık\'ta canlı kurallardan iyi, Haziran–Ağustos\'ta daha kötü (kötü dönemde kaybı da büyütüyor)',
    S: { pyr: 0.5 } },
  // Research 7 (20 Dec 2026): BTC's 20-day efficiency ratio (120 4H candles) under 0.2 = choppy market: half risk. Backtest, 5 data
  // sets: the drawdown fell in 4 of 5 (e.g. Jun–Aug −28% → −11%, maxDD 34 → 17), Aug–Oct a little worse (+5.7% → +1.1%).
  { id: 'rej', name: 'Yatay piyasada yarım risk', desc: 'BTC\'nin son 20 günü yataysa (verimlilik oranı 0.2\'nin altında) işlem başı risk yarıya iner · ana botun bugünkü kurallarıyla geçmişte 55 günde %0.2 daha az kazandı, en büyük düşüş %15 yerine %12.5 oldu: kazandığı tek şey işlemlerin küçülmesi, ana bota eklenmedi',
    regime: { er: 0.2, risk: 0.5 } },
  // Research 20 (22 Dec 2026): target 2.5R instead of 3R. Ahead of the live rules on 3 of the 5 old data sets and on a
  // new set (2 Nov–22 Dec: +67% vs +46%), and on the 7 days after 15 Dec that no earlier research had seen (−3.7% vs −6.1%).
  { id: 'tp25', name: 'Hedef 2.5R', desc: 'kâr al hedefi 3R yerine 2.5R · ana botun bugünkü kurallarıyla geçmişte 55 günde %0.3 daha az kazandı, ana bota eklenmedi',
    S: { tpR: 2.5 } },
  // Research 21 (22 Dec 2026): the live bot scans ~150 liquid OKX coins. On a 150-coin backtest (live rules) trading only the 30 most traded
  // coins made +26% vs +2% (20 Nov–22 Dec, max drawdown 11% vs 24%) and +4.2% vs −0.4% in the last 7 days alone.
  { id: 'top30', name: 'En hacimli 30', desc: 'sadece 24 saatlik hacmi en yüksek 30 coin · ana bot 26 Aralık\'tan beri ilk 60\'ta açıyor; geçmişte 30 ile 60 arasında kesin bir fark çıkmadı',
    topVol: 30 },
  // Research 25 (22 Dec 2026): market breadth = share of liquid coins whose charts agree in the trade's direction. Lone signals (<5%) and
  // market-wide moves (20%+) did well, the middle band did not. Skipping 5–20%: 150-coin backtest 5/5 windows better (+48 points on
  // average, max drawdown 9% vs 24%); 60-coin sets mixed (2/5 windows, 2 of 5 old sets clearly worse) → lab only.
  { id: 'brx', name: 'Piyasa genişliği', desc: 'aynı yönde sinyal veren coin payı %5–20 iken girmez (ya tek başına ya da piyasa geneli hareket) · ana botun bugünkü kurallarıyla geçmişte hiç fark etmedi, ana bota eklenmedi',
    brSkip: [0.05, 0.2] },
  // Research 26 (22 Dec 2026): brx + lone signals first + target 2.5R. Beat the live rules in 10 of 10 shifted windows (150 coins +56 points,
  // 60 coins +19 on average; max drawdown 9% vs 24% and 8% vs 12%); on the 5 old sets 3 better (+17, +24, +1), 2 a little worse (−4, −2).
  { id: 'brx25', name: 'Genişlik + 2.5R', desc: 'piyasa genişliği %5–20 iken girmez, önce tek başına sinyaller, kâr al 2.5R · parçaları ana botun bugünkü kurallarıyla geçmişte işe yaramadı, ana bota eklenmedi',
    brSkip: [0.05, 0.2], brLone: 0.05, S: { tpR: 2.5 } },
  // Research 28 (22 Dec 2026): brx25 + market-wide signals (20%+ of coins agree) only while that share is not falling vs ~4 hours ago
  // (a fading move). Beat brx25 in 9 of 10 shifted windows (150 coins +9 points, 60 coins +4 on average).
  { id: 'brup', name: 'Genişlik + yön', desc: 'brx25 gibi; ayrıca piyasa geneli sinyallerde (coinlerin %20+\'si aynı yönde) bu pay 4 saat öncesine göre azalıyorsa girmez · ana botun bugünkü kurallarıyla geçmişte hiç fark etmedi, ana bota eklenmedi',
    brSkip: [0.05, 0.2], brLone: 0.05, brUp: true, S: { tpR: 2.5 } },
  // Research 39 (23 Dec 2026): the main bot now trades SHORT only, 20 positions of 0.25%. These two books keep one half of that change each, with the
  // main bot's guard and without the daily limit, so live trades can show whether both halves were right. Past periods (43): see NOTLAR.md.
  { id: 'w20', name: '20 küçük pozisyon (LONG dahil)', desc: `ana bot gibi en fazla 20 küçük pozisyon, ama LONG sinyallerini de alır ve işlemleri ${(0.25 * C.LAB_RISK / C.RISK).toFixed(1)} kat büyüktür (işlem başı %0.25 risk) · bu kat hesaba katılınca "Ana bot, bütün coinlerde" defteriyle farkı LONG'ların işe yarayıp yaramadığını gösterir`,
    maxOpen: 20, riskX: 0.25, eq: { n: 40, open: 12 }, noDayLoss: true, gb: C.LAB_GB, S: { trailAtr: 1.5 } },
  { id: 'short5', name: 'Sadece SHORT, 5 pozisyon', desc: 'ana bot gibi sadece SHORT açar, ama eskisi gibi en fazla 5 pozisyon ve işlem başı %1 risk · "Ana bot, bütün coinlerde" defteriyle farkı küçük pozisyonların işe yarayıp yaramadığını gösterir',
    noLong: true, noDayLoss: true, gb: C.LAB_GB, S: { trailAtr: 1.5 } },
  // Research 99 (26 Dec 2026): the main bot trades its signals only in the 60 most traded coins (TOP_VOL). This book has the same rules, the same size and the same guard without that limit.
  { id: 'genis', name: 'Ana bot, bütün coinlerde', desc: 'ana botun sinyal kurallarının aynısı, tek farkı: yalnız en çok işlem gören 60 coinde değil, hacmi yeten bütün coinlerde (~150) işlem açar · ana botla farkı kısa listenin işe yarayıp yaramadığını gösterir',
    noLong: true, maxOpen: C.MAX_OPEN, riskX: C.RISK / C.LAB_RISK, eq: C.EQ_FILTER, noDayLoss: true, gb: C.GIVEBACK, S: C.MAIN_S },
  // 19 Dec 2026, user's request: more size (leverage) on the signals it is surest of, take a good profit and get out.
  { id: 'lev', name: 'Kaldıraç (emin olana)', desc: 'çok emin (4/4 grafik + para akışı ≥3, balina ters değil): risk ×2, kaldıraç en fazla 4x · emin (4/4 + akış ≥2): ×1.5, 3.5x · diğer: ×1, 3x · (defter zirvesinden %25 düşünce fazlalık yarıya indi, 30 Ara; önceden ×3 ve ×2) · +1R\'de yarısı kapanır, stop +0.5R, iz süren stop 1.5 ATR, +2R\'de tamamı kapanır · defterin toplamı en fazla 8x · defter zirvesinden %15 düşerse %8\'in altına inene kadar hepsi ×1',
    conviction: true, S: { tpR: 2, lockR: 0.5, trailAtr: 1.5 } },
  // 20 Dec 2026, user's request: real high leverage (up to 30x) on the surest signals, a little less on the rest.
  // Isolated margin as on an exchange: each position puts up a slice of the book as margin; if price reaches the
  // liquidation price the whole margin is lost. The stop is the strategy stop or, if that is further away, the liquidation price.
  { id: 'lev30', name: 'Yüksek kaldıraç (30x)', desc: 'ayrı teminatlı (izole) gerçek kaldıraç · çok emin: 30x, teminat bakiyenin %10\'u (pozisyon 3 katı) · emin: 20x, %7 · diğer: 10x, %4 · fiyat likidasyon fiyatına gelirse teminatın tamamı gider (30x\'te ~%2.8, 20x\'te ~%4.5, 10x\'te ~%9.5 ters hareket) · stop, strateji stopu ile likidasyon fiyatından yakın olanı · +1R\'de yarısı kapanır, stop +0.5R, iz süren stop 1.5 ATR, +2R\'de tamamı kapanır · toplam teminat en fazla bakiyenin %40\'ı · günlük kayıp limiti %10 · defter zirvesinden %25 düşerse %12\'nin altına inene kadar hepsi 10x, %4',
    iso: true, dayX: 5, S: { tpR: 2, lockR: 0.5, trailAtr: 1.5 } },
  // Research 33 (22 Dec 2026, user's request to try what similar projects worldwide use): not the bot's own signals but a classic,
  // published trend rule (Donchian / "turtle" breakout; cf. Zarattini, Pagani & Barbon 2025, Bui & Nguyen 2026). scripts/trend-backtest.mjs
  // dc60t30s15 (stop wider than 15% of price skipped): per 24-day window +16.2% w1, +9.4% d6, +10.6% d3, +10.3% dall, +4.8% d4, -12.3% d5 (chop), +10.1% d90.
  { id: 'dc60', name: 'Dünyadan: 10 günlük kırılım', desc: 'botun kendi sinyalleri yerine dünyada yaygın bir trend kuralı (Donchian kırılımı, "kaplumbağa" yöntemi): 4 saatlik kapanış son 10 günün en yükseğini geçerse LONG, en düşüğünün altına inerse SHORT · en hacimli 30 coin · stop 2.5 ATR (4s) ve iz sürer, stopu fiyatın %15\'inden uzak olan coin atlanır · ters kırılımda çıkar · en fazla 5 pozisyon, risk %1 · geçmiş testte 7 veri setinin 6\'sında kârda, yatay dönemde zararda',
    kind: 'dc', a: 2.5, maxOpen: 5, maxStop: 0.15 },
];
// Isolated-margin tiers for the 'lev30' book: lev is the exchange leverage, margin the share of equity put up.
const MM = 0.005; // maintenance margin: liquidation comes this much before the margin is fully gone
function isoTier(r, wd) {
  if (r.agree >= 4 && r.flow >= 3 && !(wd != null && wd <= -0.2)) return { tier: 'çok emin', lev: 30, margin: 0.10 };
  if (r.agree >= 4 && r.flow >= 2) return { tier: 'emin', lev: 20, margin: 0.07 };
  return { tier: 'normal', lev: 10, margin: 0.04 };
}
// Conviction tiers for the 'lev' book. Risk is the share of equity lost at the stop; maxLev caps size as a multiple of equity.
// Until 30 Dec 2026 x3/5x and x2/4x. The book fell 25.1% from its peak, so what they have above the normal size was halved (the rule of 19 Dec).
function convictionTier(r, wd) {
  if (r.agree >= 4 && r.flow >= 3 && !(wd != null && wd <= -0.2)) return { tier: 'çok emin', riskX: 2, maxLev: 4 };
  if (r.agree >= 4 && r.flow >= 2) return { tier: 'emin', riskX: 1.5, maxLev: 3.5 };
  return { tier: 'normal', riskX: 1, maxLev: C.MAX_LEV };
}
const byId = Object.fromEntries(LAB.map(v => [v.id, v]));

function freshBook(now) {
  return { balance: C.START, positions: [], closed: [], n: 0, wins: 0, sumR: 0, fees: 0, peak: C.START, maxDD: 0, cooldown: {}, stopRule: {}, day: null, lastR: [], r10: [], since: now };
}
export function freshLab(now = Date.now()) {
  return { v: 1, started: now, books: Object.fromEntries(LAB.map(v => [v.id, freshBook(now)])), log: [] };
}
// Coins the lab holds, so the engine reads their 5m charts.
export const labCoins = lab => lab ? [...new Set(Object.values(lab.books).flatMap(b => b.positions.map(p => p.coin)))] : [];

// maker = a resting limit order (take-profit, the +1R half close): maker fee and no slippage, as in the live bot.
function fill(b, p, price, qty, maker) {
  const d = p.dir === 'LONG' ? 1 : -1, f = maker ? price : price * (1 - d * C.SLIP);
  const fees = qty * p.entry * C.FEE + qty * f * (maker ? C.MAKER_FEE : C.FEE), pnl = d * (f - p.entry) * qty - fees;
  p.realized += pnl; p.rSum += d * (f - p.entry) * qty / (p.qty0 * p.r); p.qty -= qty;
  b.balance += pnl; b.fees += fees;
}
function close(lab, id, b, p, price, why, t) {
  fill(b, p, price, p.qty, why.startsWith('kâr al'));
  b.positions = b.positions.filter(x => x !== p);
  b.n++; if (p.realized > 0) b.wins++; b.sumR += p.rSum;
  b.lastR = [...b.lastR, p.rSum].slice(-2);
  b.r10 = [...b.r10, p.rSum].slice(-(byId[id]?.eq || C.LAB_EQ).n);
  b.closed.unshift({ coin: p.coin, dir: p.dir, R: +p.rSum.toFixed(2), pnl: +p.realized.toFixed(2), why, openedAt: p.openedAt, closedAt: t });
  b.closed = b.closed.slice(0, 15);
  b.cooldown[p.coin] = t + C.COOLDOWN_MIN * 60_000;
  if (p.rSum <= -0.8) b.stopRule[p.coin + ':' + p.dir] = t + 6 * H;
  lab.log.push({ t, id, coin: p.coin, msg: `${p.dir} kapandı · ${why} · ${p.rSum >= 0 ? '+' : ''}${p.rSum.toFixed(2)}R` });
}

// A coin without a price: null while it has one or may come back, the reason to close the position once it has been gone for 24 hours (delisted).
export function noPrice(p, prices, now) {
  if (prices[p.coin]) { delete p.miss; return null; }
  p.miss ||= now;
  return now - p.miss > 864e5 ? 'fiyatı 24 saattir yok (listeden kalkmış olabilir) · son fiyattan kapatıldı' : null;
}

// One lab step, called once per check after the live bot has decided.
// rows: candidates the engine has fully read (dir, agree, q, news, mom, flow, plan, price).
export function labStep(lab, { now, prices, matrix, k5, rows, fng, newsOf, btcEr = null, breadth = null, dcTop = [], dcOf = () => null }) {
  lab.btcEr = btcEr; lab.breadth = breadth;
  // Research 28: keep ~6 hours of breadth readings; brD = change vs the reading closest to 4 hours ago (within 45 minutes), else null
  if (breadth) { (lab.brHist ||= []).push({ t: now, LONG: breadth.LONG, SHORT: breadth.SHORT }); lab.brHist = lab.brHist.filter(h => now - h.t <= 6 * 3600e3); }
  const ago = now - 4 * 3600e3, br4 = (lab.brHist || []).filter(h => Math.abs(h.t - ago) <= 45 * 60e3).sort((a, b) => Math.abs(a.t - ago) - Math.abs(b.t - ago))[0];
  lab.brD = breadth && br4 ? { LONG: +(breadth.LONG - br4.LONG).toFixed(6), SHORT: +(breadth.SHORT - br4.SHORT).toFixed(6) } : null;
  const hour = new Date(now).getUTCHours(), today = new Date(now).toISOString().slice(0, 10);
  for (const id in lab.books) if (!LAB.some(v => v.id === id)) delete lab.books[id];   // a book that was closed: its coins need no charts any more
  for (const v of LAB) {
    const b = lab.books[v.id] || (lab.books[v.id] = freshBook(now));
    if (v.kind === 'dc') { dcStep(lab, v, b, { now, prices, k5, dcTop, dcOf }); continue; }
    const S = { ...C.STRAT, ...(v.S || {}) };
    // 1. stops / targets from 5m candles since the last check
    for (const p of [...b.positions]) {
      const lost = noPrice(p, prices, now); if (lost) { close(lab, v.id, b, p, p.mark, lost, now); continue; }
      const k = k5(p.coin);
      if (!k) continue;
      for (const c of k.filter(c => c.t >= p.lastCheck)) {
        let done = false;
        for (const a of stepPosition(p, c, p.atrS, S)) {
          if (a.type === 'partial') fill(b, p, a.price, p.qty0 * a.frac, true);
          if (a.type === 'add') {
            // add to the winner (market order); the entry becomes the average price, so on close the entry-side fee covers both parts
            const d = p.dir === 'LONG' ? 1 : -1, px = a.price * (1 + d * C.SLIP), q = p.qty0 * a.frac;
            p.entry = (p.entry * p.qty + px * q) / (p.qty + q); p.qty += q;
            lab.log.push({ t: c.t + 3e5, id: v.id, coin: p.coin, msg: `${p.dir} +1R · pozisyona %${Math.round(a.frac * 100)} eklendi, stop başa baş noktasında` });
          }
          if (a.type === 'close') {
            // a liquidation loses the whole margin: the fill is at the bankruptcy price, not at the liquidation price
            const liq = p.liqStop && !p.be;
            close(lab, v.id, b, p, liq ? p.bankPx : a.price, liq ? `likidasyon · teminatın tamamı gitti (${p.mlev}x)` : a.why, c.t + 3e5); done = true;
          }
        }
        if (done) break;
        p.lastCheck = c.t + 3e5;
      }
    }
    // 2. signal flip and news exits, as in the live bot
    for (const p of [...b.positions]) {
      const row = matrix.find(r => r.coin === p.coin), px = prices[p.coin];
      if (!row || !px) continue;
      const opp = p.dir === 'LONG' ? row.shorts : row.longs, ns = newsOf(p.coin);
      if (opp >= C.MIN_AGREE) close(lab, v.id, b, p, px, 'sinyal döndü', now);
      else if (!v.noNews && ((p.dir === 'LONG' && ns <= -C.NEWS_EXIT) || (p.dir === 'SHORT' && ns >= C.NEWS_EXIT))) close(lab, v.id, b, p, px, 'haber çıkışı', now);
    }
    // 3. equity and the daily loss limit
    const upnl = p => { const px = prices[p.coin] || p.mark; return (p.dir === 'LONG' ? 1 : -1) * (px - p.entry) * p.qty; };
    let equity = b.balance + b.positions.reduce((a, p) => a + upnl(p), 0);
    if (b.day?.d !== today) b.day = { d: today, eq: +equity.toFixed(4), hit: false };
    let dayStop = !v.noDayLoss && S.dayLoss && (equity - b.day.eq) / b.day.eq <= -S.dayLoss * (v.dayX || v.riskX || (v.conviction ? 2 : 1));
    if (dayStop) b.day.hit = true;
    if (v.sticky && b.day.hit) dayStop = true;
    // Research 39: the main bot's 24-hour guard, for books that are compared with it
    let soft = 1;   // Research 52: smaller positions after the guard fired (gb.risk)
    if (v.gb) {
      b.eqH = (b.eqH || []).filter(x => now - x[0] <= 864e5);
      const hi = Math.max(equity, ...b.eqH.map(x => x[1]));
      if (b.positions.length && equity < hi * (1 - v.gb.pct)) {
        for (const p of [...b.positions]) close(lab, v.id, b, p, prices[p.coin] || p.mark, `koruma: 24 saatlik zirveden %${v.gb.pct * 100} düşüş`, now);
        b.pause = now + v.gb.h * H; b.eqH = []; equity = b.balance;
      }
      b.eqH.push([now, +equity.toFixed(4)]);
      if (b.pause > now) soft = v.gb.risk;
    }
    // 4. entries, best signals first
    // the live rule since 20 Dec 2026: while the book's last 10 closed trades sum below 0R, at most 3 positions
    const eq = v.eq || C.LAB_EQ, cold = !v.noEq && b.r10.length >= eq.n && b.r10.reduce((a, x) => a + x, 0) < 0;
    const maxOpen = cold ? Math.min(v.maxOpen || C.LAB_MAX_OPEN, eq.open) : (v.maxOpen || C.LAB_MAX_OPEN);
    b.cold = cold;
    // Research 26: lone signals (few coins agree in that direction) first; the sort is stable, so the quality order stays within each group
    const list = v.brLone && breadth ? [...rows].sort((a, b) => (breadth[a.dir] < v.brLone ? 0 : 1) - (breadth[b.dir] < v.brLone ? 0 : 1)) : rows;
    for (const r of list) {
      if (dayStop || (v.h0 && hour === 0) || b.positions.length >= maxOpen) break;
      if (v.noLong && r.dir === 'LONG') continue;
      if (b.positions.some(p => p.coin === r.coin) || (b.cooldown[r.coin] || 0) > now) continue;
      if (!v.noNews && ((r.dir === 'LONG' && r.news <= -C.NEWS_BLOCK) || (r.dir === 'SHORT' && r.news >= C.NEWS_BLOCK))) continue;
      if (r.flow < (v.flowMin ?? 0)) continue;
      if (v.topVol && (r.vrank ?? 999) >= v.topVol) continue;   // Research 21: only the most traded coins (rank by OKX 24h $ volume)
      // Research 25: skip the middle band of market breadth (neither a lone signal nor a market-wide move)
      if (v.brSkip && breadth && breadth[r.dir] >= v.brSkip[0] && breadth[r.dir] < v.brSkip[1]) continue;
      // Research 28: a market-wide signal whose breadth is falling vs ~4h ago is a fading move
      if (v.brUp && breadth && lab.brD && breadth[r.dir] >= 0.2 && lab.brD[r.dir] < 0) continue;
      const wd = r.whale == null ? null : r.whale * (r.dir === 'LONG' ? 1 : -1);
      if (v.whaleVeto && wd != null && wd <= -v.whaleVeto) continue;
      if (v.whaleNeed && !(wd != null && wd >= v.whaleNeed)) continue;
      const strong = r.agree >= 4 && r.flow >= 1;
      if ((b.stopRule[r.coin + ':' + r.dir] || 0) > now && !strong) continue;
      if (v.contra && fng != null && ((r.dir === 'SHORT' && fng <= 15) || (r.dir === 'LONG' && fng >= 85)) && r.flow < 1) continue;
      if (!r.plan?.ok) continue;
      if (v.iso) {
        let it = isoTier(r, wd);
        const dd = (b.peak - equity) / b.peak;
        if (dd >= 0.25) b.guard = true; else if (dd < 0.12) b.guard = false;
        if (b.guard && it.lev > 10) it = { tier: it.tier + ' (düşüş koruması: 10x)', lev: 10, margin: 0.04 };
        const used = b.positions.reduce((a, q) => a + (q.margin || 0), 0);
        const margin = Math.min(equity * it.margin, equity * 0.4 - used);
        if (margin < equity * 0.02) continue;
        const d = r.dir === 'LONG' ? 1 : -1, entry = r.price * (1 + d * C.SLIP);
        const liqDist = entry * (1 / it.lev - MM), rEff = Math.min(r.plan.stopDist, liqDist);
        const p = newPosition({ coin: r.coin, dir: r.dir, price: r.price, stopDist: rEff, equity, risk: 1, now, S, maxLev: margin * it.lev / equity });
        Object.assign(p, { atrS: r.plan.atrS, rSum: 0, realized: 0, lev: +(p.notional / equity).toFixed(2), tier: it.tier, mlev: it.lev,
          margin: +margin.toFixed(2), liqPx: entry - d * liqDist, bankPx: entry - d * entry / it.lev, liqStop: rEff >= liqDist });
        b.positions.push(p);
        lab.log.push({ t: now, id: v.id, coin: r.coin, msg: `${r.dir} açıldı @ ${r.price} · ${r.agree}/4 · akış ${r.flow} · ${it.tier} · ${it.lev}x · teminat $${p.margin} · pozisyon $${p.notional.toFixed(0)} · likidasyon ${p.liqPx.toPrecision(5)}${p.liqStop ? ' (stop = likidasyon)' : ''}` });
        continue;
      }
      let ct = null;
      if (v.conviction) {
        ct = convictionTier(r, wd);
        // drawdown guard: after a 15% fall from the book's peak, everything at x1 until the fall is back under 8%
        const dd = (b.peak - equity) / b.peak;
        if (dd >= 0.15) b.guard = true; else if (dd < 0.08) b.guard = false;
        if (b.guard && ct.riskX > 1) ct = { tier: ct.tier + ' (düşüş koruması: ×1)', riskX: 1, maxLev: C.MAX_LEV };
        // whole book at most 8x equity: a new position only gets the room that is left
        const room = (equity * 8 - b.positions.reduce((a, q) => a + q.qty * (prices[q.coin] || q.mark), 0)) / equity;
        if (room < 0.1) continue;
        ct.maxLev = Math.min(ct.maxLev, room);
      }
      const riskX = ct ? ct.riskX : (v.riskX || 1);
      const chop = v.regime && btcEr != null && btcEr < v.regime.er;
      const risk = C.LAB_RISK * riskX * (b.lastR.length === 2 && b.lastR.every(x => x <= -0.8) ? 0.5 : 1) * (chop ? v.regime.risk : 1) * soft;
      const p = newPosition({ coin: r.coin, dir: r.dir, price: r.price, stopDist: r.plan.stopDist, equity, risk, now, S, maxLev: ct ? ct.maxLev : C.MAX_LEV });
      Object.assign(p, { atrS: r.plan.atrS, rSum: 0, realized: 0, lev: +(p.notional / equity).toFixed(2) });
      if (ct) p.tier = ct.tier;
      b.positions.push(p);
      lab.log.push({ t: now, id: v.id, coin: r.coin, msg: `${r.dir} açıldı @ ${r.price} · ${r.agree}/4 · akış ${r.flow}${chop ? ` · yatay piyasa (BTC ${btcEr.toFixed(3)}): risk %${(risk * 100).toFixed(1)}` : ''}${ct ? ` · ${ct.tier} · risk %${(risk * 100).toFixed(1)} · ${p.lev}x` : ''}` });
    }
    // 5. mark to market
    for (const p of b.positions) { const px = prices[p.coin] || p.mark; p.mark = px; p.upnl = +upnl(p).toFixed(4); }
    equity = b.balance + b.positions.reduce((a, p) => a + p.upnl, 0);
    b.equity = +equity.toFixed(2);
    b.peak = Math.max(b.peak, equity); b.maxDD = Math.max(b.maxDD, (b.peak - equity) / b.peak * 100);
    for (const k in b.cooldown) if (b.cooldown[k] < now) delete b.cooldown[k];
    for (const k in b.stopRule) if (b.stopRule[k] < now) delete b.stopRule[k];
  }
  lab.log = lab.log.slice(-80);
  lab.lastStep = now;
}

// Research 33: the breakout book. Signals come from the last closed 4H candle (engine: dcOf), stops are checked on 5m candles.
function dcStep(lab, v, b, { now, prices, k5, dcTop, dcOf }) {
  const H4 = 4 * H, bar = Math.floor(now / H4) * H4 - H4;   // start of the last closed 4H candle
  // 1. the trailing stop inside the 5m candles since the last check (a gap fills at the candle's open)
  for (const p of [...b.positions]) {
    const lost = noPrice(p, prices, now); if (lost) { close(lab, v.id, b, p, p.mark, lost, now); continue; }
    const k = k5(p.coin); if (!k) continue;
    for (const c of k.filter(c => c.t >= p.lastCheck)) {
      if (p.dir === 'LONG' ? c.l <= p.sl : c.h >= p.sl) { close(lab, v.id, b, p, p.dir === 'LONG' ? Math.min(p.sl, c.o) : Math.max(p.sl, c.o), 'iz süren stop', c.t + 3e5); break; }
      p.lastCheck = c.t + 3e5;
    }
  }
  // 2. on each new 4H candle: move the stop (2.5 ATR behind the close, never back) and leave on a breakout the other way
  for (const p of [...b.positions]) {
    const x = dcOf(p.coin); if (!x || x.t <= (p.trailT || 0)) continue;
    p.trailT = x.t;
    p.sl = p.dir === 'LONG' ? Math.max(p.sl, x.c - v.a * x.atr) : Math.min(p.sl, x.c + v.a * x.atr);
    if (x.s === (p.dir === 'LONG' ? -1 : 1) && prices[p.coin]) close(lab, v.id, b, p, prices[p.coin], 'ters yönde kırılım', now);
  }
  // 3. new breakouts on the last closed 4H candle, strongest first
  const upnl = p => { const px = prices[p.coin] || p.mark; return (p.dir === 'LONG' ? 1 : -1) * (px - p.entry) * p.qty; };
  let equity = b.balance + b.positions.reduce((a, p) => a + upnl(p), 0);
  b.dcSeen ||= {};
  const cand = dcTop.map(c => ({ c, x: dcOf(c) })).filter(({ c, x }) => x && x.t === bar && x.s && prices[c] && !b.positions.some(p => p.coin === c) && (b.dcSeen[c] || 0) < bar)
    .sort((a, b2) => Math.abs(b2.x.st) - Math.abs(a.x.st));
  for (const { c, x } of cand) {
    if (b.positions.length >= v.maxOpen) break;
    b.dcSeen[c] = bar;
    const d = x.s, stopDist = v.a * x.atr, entry = prices[c] * (1 + d * C.SLIP);
    if (stopDist / prices[c] > v.maxStop) continue;   // very wide stops (wild new listings) are skipped
    let qty = equity * C.LAB_RISK / stopDist; qty = Math.min(qty, equity * C.MAX_LEV / entry);
    if (!(qty > 0)) continue;
    b.positions.push({ id: `${c}-${now}`, coin: c, dir: d > 0 ? 'LONG' : 'SHORT', entry, qty, qty0: qty, notional: qty * entry, r: stopDist, sl: entry - d * stopDist, tp: null,
      be: false, partial: false, openedAt: now, lastCheck: now, trailT: x.t, rSum: 0, realized: 0, lev: +(qty * entry / equity).toFixed(2) });
    lab.log.push({ t: now, id: v.id, coin: c, msg: `${d > 0 ? 'LONG' : 'SHORT'} açıldı @ ${prices[c]} · 10 günlük ${d > 0 ? 'en yüksek' : 'en düşük'} kapanış kırıldı · stop ${(entry - d * stopDist).toPrecision(5)} (2.5 ATR)` });
  }
  for (const k in b.dcSeen) if (b.dcSeen[k] < bar - 7 * 864e5) delete b.dcSeen[k];
  // 4. mark to market
  for (const p of b.positions) { const px = prices[p.coin] || p.mark; p.mark = px; p.upnl = +upnl(p).toFixed(4); }
  equity = b.balance + b.positions.reduce((a, p) => a + p.upnl, 0);
  b.equity = +equity.toFixed(2);
  b.peak = Math.max(b.peak, equity); b.maxDD = Math.max(b.maxDD, (b.peak - equity) / b.peak * 100);
  for (const k in b.cooldown) if (b.cooldown[k] < now) delete b.cooldown[k];
}

// What the dashboard and the reports see.
export function labSummary(lab) {
  if (!lab) return null;
  const ctrl = lab.books.ctrl;
  const books = LAB.filter(v => lab.books[v.id]).map(v => {
    const b = lab.books[v.id];
    const eq = b.equity ?? b.balance;
    return {
      id: v.id, name: v.name, desc: v.desc, equity: +eq.toFixed(2), pnlPct: +((eq - C.START) / C.START * 100).toFixed(2),
      vsCtrl: ctrl ? +((eq - (ctrl.equity ?? ctrl.balance)) / C.START * 100).toFixed(2) : 0,
      trades: b.n, win: b.n ? Math.round(b.wins / b.n * 100) : null, avgR: b.n ? +(b.sumR / b.n).toFixed(2) : null, sumR: +b.sumR.toFixed(2),
      maxDD: +b.maxDD.toFixed(1), fees: +b.fees.toFixed(2), cold: !!b.cold,
      open: b.positions.map(p => ({ coin: p.coin, dir: p.dir, entry: p.entry, sl: p.sl, tp: p.tp, upnl: p.upnl, partial: p.partial, openedAt: p.openedAt, lev: p.lev, tier: p.tier, mlev: p.mlev, margin: p.margin, liqPx: p.liqPx })),
      lev: +(b.positions.reduce((a, p) => a + p.qty * p.mark, 0) / Math.max(1, eq)).toFixed(2), guard: !!b.guard, margin: +b.positions.reduce((a, p) => a + (p.margin || 0), 0).toFixed(2),
      closed: b.closed.slice(0, 8),
    };
  });
  return { started: lab.started, lastStep: lab.lastStep, btcEr: lab.btcEr ?? null, breadth: lab.breadth ?? null, brD: lab.brD ?? null, books, log: lab.log.slice(-40) };
}
export { byId as LAB_BY_ID };
