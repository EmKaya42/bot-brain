import { CONFIG as C } from './config.js';
import { readChart, atr } from './indicators.js';
import { confluence as confl, planTrade, newPosition, stepPosition } from './strategy.js';
import { okxCandles, okxCandlesSince, okxTickers, okxCryptoSwaps, moneyFlow, whaleFlow, whaleText, fearGreed, fetchNews } from './sources.js';
import { analyzeArticle, newsScores } from './news.js';
import { loadState, saveState, withLock, brokenNumbers, BACKEND, SHARED } from './store.js';
import { freshLearn, entryContext, learnFromClose, learnedGate, quality, isStale, backfill, seedLessons, seedV2, seedResearch1, seedResearch2, seedResearch3, seedResearch4, seedResearch5, summary } from './learn.js';
import { freshLab, labCoins, labStep, labSummary, noPrice, LAB } from './lab.js';
import { basketStep, basketUpnl } from './basket.js';
import { auditMain, keepAudit, noteFlow } from './denetim.js';
const PERSIST_MS = 45 * 60_000; // Blob (2,000 writes a month): write on trades, otherwise at most every 45 min; the checks in between live in the cache (lib/jsonstore.js)
// The free Blob plan locks for 30 days after 2,000 writes in a month. With up to 20 positions (Research 39) trades come more often, so a check with
// a trade is written at once only while the month is on pace (1,500 a month, the options book needs some too); otherwise with the next timed write.
const WRITES_MONTH = 1500;
export function writesLeft(st, now) {
  const m = new Date(now).toISOString().slice(0, 7), pace = WRITES_MONTH * (now - Date.parse(m + '-01')) / (31 * 864e5);
  if (st.writes?.m !== m) st.writes = { m, n: st.writes ? 0 : Math.round(pace) };   // first use: count the month so far as on pace
  return st.writes.n < pace + 60;
}

// 10-day momentum from 4H candles: close now vs close momBars candles ago
// Research 7: efficiency ratio of the last n closes (|net move| / sum of |moves|): near 0 = choppy, near 1 = clean trend
const erOf = (k, n = 120) => { if (!k || k.length < n + 1) return null; const x = k.slice(-(n + 1)); let path = 0; for (let i = 1; i < x.length; i++) path += Math.abs(x[i].c - x[i - 1].c); return path ? +(Math.abs(x[x.length - 1].c - x[0].c) / path).toFixed(6) : null; };
const MAIN_S = { ...C.STRAT, ...(C.MAIN_S || {}) };   // the live bot's exit settings
const pct = x => String(+(x * 100).toFixed(3));   // 0.00175 → '0.175'
// what happens in the hours after the giveback guard fired: smaller positions (GIVEBACK.risk) or none
const softTxt = () => C.GIVEBACK.risk ? `yeni işlemler ${{ 0.5: 'yarım', 0.25: 'çeyrek' }[C.GIVEBACK.risk] || C.GIVEBACK.risk + ' kat'} büyüklükte açılır` : 'yeni işlem açılmaz';
// Research 33: Donchian breakout state of the last closed 4H candle (10 days = 60 candles) and its ATR(14), for the lab's 'dc60' book
function dcOf(k, n = 60) {
  if (!k || k.length < n + 15) return null;
  const i = k.length - 1; let hi = -Infinity, lo = Infinity, tr = 0;
  for (let j = i - n; j < i; j++) { hi = Math.max(hi, k[j].c); lo = Math.min(lo, k[j].c); }
  for (let j = i - 13; j <= i; j++) tr += Math.max(k[j].h - k[j].l, Math.abs(k[j].h - k[j - 1].c), Math.abs(k[j].l - k[j - 1].c));
  const c = k[i].c;
  return { t: k[i].t, c, s: c > hi ? 1 : c < lo ? -1 : 0, st: +((c - (hi + lo) / 2) / ((hi - lo) || 1)).toFixed(6), atr: tr / 14 };
}
const momOf = k => k && k.length > C.STRAT.momBars ? k[k.length - 1].c / k[k.length - 1 - C.STRAT.momBars].c - 1 : null;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const f = (v, d = 2) => Number(v).toFixed(d);
const fp = p => p >= 100 ? f(p, 2) : p >= 1 ? f(p, 4) : p >= 0.01 ? f(p, 6) : Number(p).toPrecision(4);
const usd = v => (v < 0 ? '-$' : '$') + Math.abs(v).toFixed(2);
// account value at the last known prices: balance + open signal positions + the basket (lib/basket.js)
const equityOf = st => st.balance + st.positions.reduce((a, p) => a + (p.upnl || 0), 0) + basketUpnl(st.basket);

export function freshState() {
  const now = Date.now();
  return {
    v: 1, mode: 'PAPER', startBalance: C.START, balance: C.START, createdAt: now,
    positions: [], closed: [], log: [{ t: now, type: 'SYS', coin: '', msg: `bot açıldı · sanal bakiye ${usd(C.START)} · ${C.COINS.length * C.TFS.length} grafik` }],
    curve: [[now, C.START]], matrix: [], news: [], fng: null, newsScore: null,
    lastTick: 0, ticks: 0, seenNews: [], cooldown: {}, lastDecision: {},
    stats: { trades: 0, wins: 0, losses: 0, filtered: 0, skipped: 0, charts: 0, feesPaid: 0, peak: C.START, maxDD: 0 },
    agents: {}, config: { coins: C.COINS, tfs: C.TFS, minAgree: C.MIN_AGREE, risk: C.RISK, maxOpen: C.MAX_OPEN, strat: C.STRAT },
    lastError: null, learn: freshLearn(),
  };
}


// Money-flow vote: +1 per sign of money entering in the trade's direction, -1 against.
function flowScore(fl, dir) {
  const d = dir === 'LONG' ? 1 : -1, parts = [];
  let s = 0, bin = 0;
  if (fl.taker != null) { const v = fl.taker > 1.08 ? 1 : fl.taker < 0.92 ? -1 : 0; s += v * d; parts.push(`alış/satış oranı ${f(fl.taker)}`); }
  if (fl.oiChg != null && fl.binChg != null && Math.abs(fl.oiChg) > 0.3) { const v = Math.sign(fl.oiChg) > 0 ? Math.sign(fl.binChg) : 0; s += v * d; parts.push(`açık pozisyon ${fl.oiChg > 0 ? '+' : ''}${f(fl.oiChg)}%`); }
  if (fl.funding != null) { const v = fl.funding > 0.0005 ? -1 : fl.funding < -0.0005 ? 1 : 0; s += v * d; parts.push(`fonlama ${f(fl.funding * 100, 4)}%`); }
  if (fl.binBuy != null) { const v = fl.binBuy > 0.55 ? 1 : fl.binBuy < 0.45 ? -1 : 0; s += v * d; bin = v * d; parts.push(`Binance alış ${Math.round(fl.binBuy * 100)}%`); }
  return { score: s, bin, text: parts.join(' · ') };
}

// Book a fill of `qty` at `price` (slippage and fees included). Returns the fill price and its P/L.
// maker = a resting limit order (take-profit, the +1R half close): maker fee and no slippage.
function fillPart(st, p, price, qty, maker = false) {
  const d = p.dir === 'LONG' ? 1 : -1;
  const fill = maker ? price : price * (1 - d * C.SLIP);
  const fees = qty * p.entry * C.FEE + qty * fill * (maker ? C.MAKER_FEE : C.FEE);
  const pnl = d * (fill - p.entry) * qty - fees;
  st.balance += pnl; st.stats.feesPaid += fees;
  p.realized = (p.realized || 0) + pnl;
  p.rSum = (p.rSum || 0) + d * (fill - p.entry) * qty / ((p.qty0 || p.qty) * p.r);
  p.qty -= qty; p.notional = p.qty * p.entry; p.upnl = +(d * (price - p.entry) * p.qty).toFixed(4);
  return { fill, pnl };
}

function partialClose(st, p, price, frac, why, t = Date.now()) {
  const { pnl } = fillPart(st, p, price, (p.qty0 || p.qty) * frac, true);
  st.curve.push([t, +equityOf(st).toFixed(2)]);
  st.log.push({ t: Math.max(t, Date.now()), type: 'EXIT', coin: p.coin, msg: `${p.dir} ${why} · ${pnl >= 0 ? '+' : ''}${usd(pnl)} · kalan %${Math.round(p.qty / (p.qty0 || p.qty) * 100)} · bakiye ${usd(st.balance)}`, pnl });
  st.agents.exec = t; st.agents.eq = t;
}

// t: the time of the candle that hit the stop or target, or the start of the check that closes. Not the moment of writing: with a few seconds more the
// 30 minutes until the next entry in this coin would end just after the check they were meant for, and last 45.
function closePos(st, p, price, why, t) {
  const { fill, pnl: last } = fillPart(st, p, price, p.qty, why.startsWith('kâr al'));
  const pnl = p.realized, R = p.rSum;
  st.stats.trades++; pnl >= 0 ? st.stats.wins++ : st.stats.losses++;
  st.closed.unshift({ ...p, exit: fill, pnl: +pnl.toFixed(2), R: +R.toFixed(4), why, closedAt: t });   // R is compared with limits (−0.8, sum of 40 < 0): two digits would move them
  st.closed = st.closed.slice(0, 200);
  st.positions = st.positions.filter(x => x.id !== p.id);
  st.cooldown[p.coin] = t + C.COOLDOWN_MIN * 60_000;
  st.curve.push([t, +equityOf(st).toFixed(2)]);
  st.log.push({ t: Math.max(t, Date.now()), type: 'EXIT', coin: p.coin, msg: `${p.dir} ${why} · ${R >= 0 ? '+' : ''}${f(R, 1)}R · ${pnl >= 0 ? '+' : ''}${usd(pnl)}${p.partial ? ' (toplam)' : ''} · bakiye ${usd(st.balance)}`, pnl: last });
  st.agents.exec = t; st.agents.eq = t;
  for (const l of learnFromClose(st.learn, st.closed[0])) st.log.push({ t: Date.now(), type: 'LESSON', coin: p.coin, msg: l.text });
  st.agents.learn = Date.now();
}

// Walk the 1-minute candles since the last check (longer ones after more than 23 hours) so stops / targets hit between checks are honoured,
// however long the checks were interrupted.
async function manageOpen(st, prices, matrix, ns, now) {
  // a coin without a price has no candles either; after 24 hours it has left the exchange and the position is closed at its last price
  for (const p of [...st.positions]) { const why = noPrice(p, prices, now); if (why) closePos(st, p, p.mark || p.entry, why, now); }
  const mins = {};   // read together: up to 20 positions
  await runJobs(st.positions.filter(p => !p.miss), async p => { mins[p.id] = await okxCandlesSince(p.coin, p.lastCheck).catch(e => e); });
  for (const p of st.positions.filter(p => !p.miss)) {
    try {
      const { k, len } = mins[p.id];
      if (!Array.isArray(k)) throw mins[p.id];
      const d = p.dir === 'LONG' ? 1 : -1;
      const S = p.strat === 2 ? MAIN_S : V1;
      let trailed = false;
      for (const c of k.filter(c => c.t >= p.lastCheck && c.done)) {
        let done = false;
        for (const a of stepPosition(p, c, p.atrS || p.r / C.SL_ATR, S)) {
          if (a.type === 'close') { closePos(st, p, a.price, a.why, c.t + len); done = true; }
          else if (a.type === 'partial') partialClose(st, p, a.price, a.frac, a.why, c.t + len);
          else if (a.type === 'move') st.log.push({ t: Date.now(), type: 'MOVE', coin: p.coin, msg: `+1R'ye ulaştı · ${a.why} ${fp(a.price)}` });
          else if (a.type === 'trail') trailed = true;
        }
        if (done) break;
        p.lastCheck = c.t + len;
      }
      if (trailed && st.positions.includes(p)) st.log.push({ t: Date.now(), type: 'MOVE', coin: p.coin, msg: `iz süren stop ${fp(p.sl)} seviyesine taşındı · en iyi fiyat ${fp(p.best)}` });
    } catch (e) { st.log.push({ t: Date.now(), type: 'ERR', coin: p.coin, msg: `1dk mumlar: ${e.message}` }); }
  }
  for (const p of [...st.positions]) {
    const row = matrix.find(r => r.coin === p.coin), price = prices[p.coin];
    if (!row || !price) continue;
    const opp = p.dir === 'LONG' ? row.shorts : row.longs;
    const nsc = ns.coins[p.coin]?.score || 0;
    if (opp >= C.MIN_AGREE) closePos(st, p, price, `sinyal döndü · ${opp}/${C.TFS.length} grafik ${p.dir === 'LONG' ? 'SHORT' : 'LONG'}`, now);
    else if ((p.dir === 'LONG' && nsc <= -C.NEWS_EXIT) || (p.dir === 'SHORT' && nsc >= C.NEWS_EXIT)) closePos(st, p, price, `haber çıkışı · "${(ns.coins[p.coin].top?.title || '').slice(0, 70)}"`, now);
  }
}

// Run requests in small parallel batches, about 16 per second (OKX allows 40 candle requests per 2 seconds).
async function runJobs(jobs, fn, more = () => true) {
  for (let i = 0; i < jobs.length && more(); i += 12) {
    const t = Date.now();
    await Promise.all(jobs.slice(i, i + 12).map(fn));
    const wait = 750 - (Date.now() - t);
    if (wait > 0 && i + 12 < jobs.length) await sleep(wait);
  }
}

// exits of positions opened before strategy v2
const V1 = { tpR: C.TP_R, partialFrac: 0, lockR: 0, trailAtr: 0 };

const TREND_TR = { up: 'yükselen', down: 'düşen', range: 'yatay' };
const FNG_TR = { 'Extreme Fear': 'Aşırı Korku', 'Fear': 'Korku', 'Neutral': 'Nötr', 'Greed': 'Açgözlülük', 'Extreme Greed': 'Aşırı Açgözlülük' };

export async function runTick({ source = 'manual', force = false } = {}) {
  return withLock(async () => {
    let st = (await loadState({ writer: true })) || freshState();
    const now = Date.now();
    if (!force && now - st.lastTick < C.MIN_TICK_MS) return st;
    const before = structuredClone(st), seenNow = {};   // for the self-check at the end; seenNow: the prices and news of this check
    const log = (type, coin, msg, extra) => st.log.push({ t: Date.now(), type, coin, msg, ...extra });
    let learnInit = false, basketTraded = false;
    if (!st.learn) {
      st.learn = freshLearn(); learnInit = true;
      const ls = [...backfill(st.learn, st), ...seedLessons(st.learn, now)];
      log('SYS', '', `öğrenme açıldı · ${st.learn.trades.length} geçmiş işlem incelendi · ${ls.length} ders çıkarıldı`);
      for (const l of ls) log('LESSON', '', l.text);
      st.agents.learn = now;
    }
    const v2 = seedV2(st.learn, now);
    if (v2.length) {
      learnInit = true;
      log('SYS', '', `strateji v2 açıldı · grafik çizgileri, geniş stop, kısmi kâr alma, iz süren stop · ${v2.length} ders`);
      for (const l of v2) log('LESSON', '', l.text);
      st.config = { ...st.config, strat: C.STRAT };
      st.agents.learn = now;
    }
    const r1 = seedResearch1(st.learn, now);
    if (r1.length) {
      learnInit = true;
      log('SYS', '', `araştırma turu · 6 fikir test edildi · 1 kural eklendi (fonlama filtresi)`);
      for (const l of r1) log('LESSON', '', l.text);
      st.config = { ...st.config, strat: C.STRAT };
      st.agents.learn = now;
    }
    const r2 = seedResearch2(st.learn, now);
    if (r2.length) {
      learnInit = true;
      log('SYS', '', `araştırma turu 2 · 9 fikir test edildi · zayıf pozisyon değiştirme kapatıldı · günlük %2 kayıp limiti ve 10 günlük gidiş filtresi eklendi`);
      for (const l of r2) log('LESSON', '', l.text);
      st.agents.learn = now;
    }
    const r3 = seedResearch3(st.learn, now);
    if (r3.length) {
      learnInit = true;
      log('SYS', '', `araştırma turu 3 · geçmiş para akışı verisiyle 40+ test · aşırı korku dersi kaldırıldı · haber puanlama düzeltildi · daha yakın iz süren stop bağımsız dönemde zarar ettirdi, eklenmedi`);
      for (const l of r3) log('LESSON', '', l.text);
      st.agents.learn = now;
    }
    const r4 = seedResearch4(st.learn, now);
    if (r4.length) {
      learnInit = true;
      log('SYS', '', `araştırma turu 4 · haber puanlama yeniden yazıldı (121 gerçek başlıkla) · kalıcı günlük limit geçmişte kararsız çıktı, eklenmedi · deneme laboratuvarı açıldı: ${LAB.length} kural seti ayrı sanal hesaplarda yan yana`);
      for (const l of r4) log('LESSON', '', l.text);
      st.agents.learn = now;
    }
    const r5 = seedResearch5(st.learn, now);
    if (r5.length) {
      learnInit = true;
      log('SYS', '', 'araştırma 39 · kaybeden işlemler 2021\'den bugüne 43 dönemde incelendi (27\'sine daha önce hiç bakılmamıştı) · ana bot artık sadece SHORT açıyor, riski 20 küçük pozisyona bölüyor');
      for (const l of r5) log('LESSON', '', l.text);
      st.agents.learn = now;
    }
    if (!st.lab) st.lab = freshLab(now);
    if (st.config.maxOpen !== C.MAX_OPEN) log('SYS', '', `aynı anda en fazla açık pozisyon ${st.config.maxOpen ?? '?'} → ${C.MAX_OPEN} · işlem başı risk %${pct(C.RISK)}`);
    if (!!st.config.noLong !== !!C.NO_LONG) log('SYS', '', C.NO_LONG ? 'ana bot artık sadece SHORT açıyor · LONG sinyalleri laboratuvarda denenmeye devam ediyor' : 'ana bot yeniden LONG da açıyor');
    // Research 32: announce a change of the protection settings once; the giveback guard counts equity from that moment on
    const prot = JSON.stringify({ r: C.RISK, d: C.DAY_LOSS, h: C.HEAT, b: C.BTC_SHOCK, g: C.GIVEBACK });
    if (st.config.prot !== prot) {
      learnInit = true;   // learnInit: save the state at the end of this check
      // the guard's 24-hour high starts over only when the guard or the risk itself changed (not when e.g. the day limit is switched off)
      const was = JSON.parse(st.config.prot || '{}');
      if (JSON.stringify([was.r, was.g]) !== JSON.stringify([C.RISK, C.GIVEBACK])) st.gbReset = now;
      log('SYS', '', `koruma ayarları: işlem başı risk %${pct(C.RISK)} · günlük kayıp limiti ${C.DAY_LOSS ? '%' + f(C.DAY_LOSS * 100, 1) : 'yok'}`
        + (C.GIVEBACK ? ` · sinyal işlemlerinin sonucu 24 saatlik zirvesinden hesabın %${f(C.GIVEBACK.pct * 100, 1)}'i kadar geri düşerse ${C.GIVEBACK.keep ? '' : 'bu işlemlerin hepsi kapanır, '}${C.GIVEBACK.h} saat ${softTxt()}` : '')
        + (C.HEAT ? ` · açık pozisyonların toplam riski en fazla %${f(C.HEAT * 100, 1)}` : '')
        + (C.BTC_SHOCK ? ` · BTC ${C.BTC_SHOCK.h} saatte %${f(C.BTC_SHOCK.pct * 100, 1)}'den fazla oynarsa ters yönde yeni işlem yok` : ''));
    }
    st.config = { ...st.config, strat: MAIN_S, maxOpen: C.MAX_OPEN, noLong: !!C.NO_LONG, risk: C.RISK, dayLoss: C.DAY_LOSS, gb: C.GIVEBACK, heat: C.HEAT || 0, prot, basket: C.BASKET ? { share: C.BASKET.share, n: C.BASKET.n, stop: C.BASKET.stop, flow: C.BASKET.flow || null } : null };
    st.lastError = null;
    const logStart = st.log.length;
    try {
      // 1. prices, news, sentiment, coin list
      const [tk, news, fng] = await Promise.all([
        okxTickers(), fetchNews().catch(e => ({ items: [], failed: 3, err: e.message })), fearGreed().catch(() => null),
      ]);
      const { prices, vols } = tk;
      Object.assign(seenNow, { prices, news: news.items });
      // a price list with less than half of the known coins is not a price list: no check on it (the next one reads it again)
      const nPrices = Object.keys(prices).length, nKnown = st.universe?.coins?.length || 0;
      if (nPrices < nKnown / 2) throw new Error(`fiyat listesi eksik (${nPrices} coin, ${nKnown} bekleniyordu)`);
      if (fng) st.fng = fng;
      if (C.ALL_COINS && (!st.universe || now - st.universe.t > 6 * 3.6e6)) {
        try { st.universe = { t: now, coins: await okxCryptoSwaps() }; }
        catch (e) { log('ERR', '', `coin listesi alınamadı: ${e.message}`); }
      }
      const U = C.ALL_COINS && st.universe?.coins?.length
        ? [...new Set([...C.COINS, ...st.universe.coins])].filter(c => prices[c] != null)
        : C.COINS;
      const liquid = c => (vols[c] || 0) >= C.MIN_VOL_USD;
      const volRank = new Map(U.slice().sort((a, b) => (vols[b] || 0) - (vols[a] || 0)).map((c, i) => [c, i]));   // Research 21 lab book top30
      const recent = news.items.filter(a => now - a.t < 12 * 3.6e6).slice(0, 60).map(a => analyzeArticle(a, U));
      const ns = newsScores(recent, U, now);
      st.newsScore = { ...ns, coins: Object.fromEntries(Object.entries(ns.coins).filter(([c, v]) => C.COINS.includes(c) || v.top)) };
      const seen = new Set(st.seenNews);
      for (const a of recent.slice().reverse()) {
        if (seen.has(a.title)) continue;
        seen.add(a.title);
        if (st.ticks > 0 && Math.abs(a.score) >= 1.5) log('NEWS', a.coins.join(',') || 'MKT', `${a.score > 0 ? '+' : ''}${a.score} · ${a.title.slice(0, 110)}`);
      }
      st.seenNews = [...seen].slice(-300);
      st.news = recent.slice(0, 25).map(({ desc, ...a }) => a);
      st.agents.news = now;

      // 2a. the 1H and 4H charts of every coin, read again only when a new candle has closed
      //     (charts are read from closed candles, so a 4H vote can only change every 4 hours)
      st.cache = st.cache || {};
      for (const c of Object.keys(st.cache)) if (!U.includes(c)) delete st.cache[c];
      const H = 3.6e6, due = { '1H': Math.floor(now / H) * H - H, '4H': Math.floor(now / (4 * H)) * 4 * H - 4 * H };
      const kmem = {};
      const fetchK = async (coin, tf) => {
        try { return (kmem[coin + tf] = (await okxCandles(coin, tf, 150)).filter(c => c.done)); }
        catch (e) { return (kmem[coin + tf] = null); }
      };
      const openCoins = new Set(st.positions.map(p => p.coin));
      const scanJobs = [];
      for (const c of U) for (const tf of ['1H', '4H']) {
        const e = st.cache[c]?.[tf];
        if (!e || (e.t < due[tf] && now - (e.chk || 0) > 120_000)) scanJobs.push([c, tf]);
      }
      const prio = c => (openCoins.has(c) ? 3 : C.COINS.includes(c) ? 2 : liquid(c) ? 1 : 0);
      scanJobs.sort((a, b) => prio(b[0]) - prio(a[0]) || (vols[b[0]] || 0) - (vols[a[0]] || 0));
      const t0 = Date.now();
      let scanned = 0;
      await runJobs(scanJobs, async ([c, tf]) => {
        const k = await fetchK(c, tf), ent = (st.cache[c] = st.cache[c] || {});
        if (k && k.length >= 60) {
          const r = readChart(k);
          ent[tf] = { t: k[k.length - 1].t, chk: now, vote: r.vote, score: r.score, rsi: r.rsi, notes: r.notes };
          if (tf === '4H') { ent[tf].mom = momOf(k); ent[tf].er = erOf(k); ent[tf].dc = dcOf(k); }   // dc: Research 33 lab book
          scanned++;
        } else ent[tf] = { ...(ent[tf] || { t: 0, vote: 'NEUTRAL', score: 0, rsi: null, notes: ['veri yok'] }), chk: now };
      }, () => Date.now() - t0 < C.SCAN_BUDGET_MS);
      const fresh = tf => U.filter(c => (st.cache[c]?.[tf]?.t || 0) >= due[tf]).length;
      const aligned = U.filter(c => { const e = st.cache[c]; return e?.['1H'] && e?.['4H'] && e['1H'].vote !== 'NEUTRAL' && e['1H'].vote === e['4H'].vote; });

      // 2b. all four charts for the core coins, open positions and every liquid coin whose 1H and 4H agree
      const deep = [...new Set([...openCoins, ...labCoins(st.lab), ...C.COINS, ...aligned.filter(liquid)])].filter(c => prices[c] != null);
      const deepJobs = deep.flatMap(c => ['5m', '15m', ...(kmem[c + '1H'] ? [] : ['1H'])].map(tf => [c, tf]));
      await runJobs(deepJobs, async ([c, tf]) => { await fetchK(c, tf); });
      // the lab checks its stops on 5-minute candles; after more than 12 hours without a check the usual 150 do not reach back far enough
      const lab5 = {}, labFrom = st.lab.lastStep || now;
      if (now - labFrom > 12 * H) await runJobs(labCoins(st.lab).filter(c => prices[c] != null), async c => { try { lab5[c] = (await okxCandlesSince(c, labFrom, ['5m'])).k.filter(x => x.done); } catch (e) { /* the 150 candles are used */ } });
      const candles = kmem;
      const cached = (c, tf) => { const e = st.cache[c]?.[tf]; return e ? { vote: e.vote, score: e.score, rsi: e.rsi, notes: e.notes } : null; };
      const matrix = deep.map(coin => {
        const row = { coin, price: prices[coin], vol: vols[coin] || 0, charts: {} };
        for (const tf of C.TFS) {
          const k = candles[coin + tf];
          row.charts[tf] = k && k.length >= 60 ? readChart(k) : cached(coin, tf) || { vote: 'NEUTRAL', score: 0, rsi: null, notes: ['veri yok'] };
        }
        const k15 = candles[coin + '15m'];
        row.atr15 = k15 ? atr(k15.slice(-60)) : null;
        Object.assign(row, confl(row.charts));
        row.news = ns.coins[coin]?.score ?? 0;
        return row;
      });
      // Research 25: market breadth = share of liquid coins whose charts agree (3+/4, 1H and 4H included) in each direction
      const liqN = U.filter(liquid).length || 1, breadth = { LONG: 0, SHORT: 0 };
      for (const r of matrix) if (r.dir && liquid(r.coin)) breadth[r.dir]++;
      breadth.LONG = +(breadth.LONG / liqN).toFixed(6); breadth.SHORT = +(breadth.SHORT / liqN).toFixed(6);
      const deepRead = deepJobs.filter(([c, tf]) => candles[c + tf]).length + deep.length;
      const f1 = fresh('1H'), f4 = fresh('4H');
      st.stats.charts = f1 + f4 + deep.length * 2;
      st.scan = { coins: U.length, liquid: U.filter(liquid).length, fresh1: f1, fresh4: f4, aligned: aligned.length,
        alignedLiquid: aligned.filter(liquid).length, deep: deep.length, breadth, scanned, ms: Date.now() - t0, minVol: C.MIN_VOL_USD,
        alignedList: aligned.filter(liquid).slice(0, 60).map(c => ({ coin: c, dir: st.cache[c]['1H'].vote, vol: vols[c] || 0 })) };
      const read = st.stats.charts, jobsTotal = U.length * 2 + deep.length * 2;
      st.agents.charts = now;

      // 3. manage open positions (stops / targets / flips / news exits)
      await manageOpen(st, prices, matrix, ns, now);

      // 4. decide on new entries
      // daily loss limit: the day's starting equity is taken at the first check of each UTC day
      // sigNow: the account without the basket's results (Research 54), eqNow: everything
      const sigEq = () => st.balance - (st.basket?.net || 0) + st.positions.reduce((a, p) => {
        const px = prices[p.coin] || p.mark; return a + (p.dir === 'LONG' ? 1 : -1) * (px - p.entry) * p.qty;
      }, 0);
      const sigNow = sigEq(), eqNow = sigNow + (st.basket?.net || 0) + basketUpnl(st.basket, prices);
      const today = new Date(now).toISOString().slice(0, 10);
      if (st.day?.d !== today) st.day = { d: today, eq: +eqNow.toFixed(4) };
      const dayPct = (eqNow - st.day.eq) / st.day.eq;
      const dayStop = C.DAY_LOSS && dayPct <= -C.DAY_LOSS;
      // Research 4: keeping the limit on for the rest of the day once hit was tested (16 Dec 2026) and was not better, so entries
      // resume when the day's loss is back under the limit; the message says so.
      if (dayStop && !st.day.stopped) { st.day.stopped = true; log('SYS', '', `günlük kayıp limiti: bugün %${f(dayPct * 100, 1)} · kayıp %${f(C.DAY_LOSS * 100, 0)}'nin altına inene ya da yeni gün (UTC) başlayana kadar yeni işlem açılmayacak, açık pozisyonlar yönetilmeye devam ediyor`); }
      // Research 32: giveback guard: the signals' own result (st.sig: one point per check, the basket left out) GIVEBACK.pct of the account below
      // its 24-hour high → close all signal positions; then GIVEBACK.h hours at GIVEBACK.risk of the normal size (without it: no entries)
      const from = Math.max(now - 864e5, st.gbReset || 0);
      st.sig = (st.sig || []).filter(([t]) => t >= from);
      if (C.GIVEBACK && st.positions.length) {
        const drop = st.sig.reduce((a, [, e]) => Math.max(a, e), sigNow) - sigNow;
        if (drop > eqNow * C.GIVEBACK.pct) {
          log('SYS', '', `koruma: sinyal işlemleri 24 saatlik zirvesinden ${usd(drop)} geri verdi (hesabın %${f(drop / eqNow * 100, 1)} kadarı) · ${C.GIVEBACK.keep ? '' : 'bu işlemlerin hepsi kapatılıyor, '}${C.GIVEBACK.h} saat ${softTxt()}`);
          if (!C.GIVEBACK.keep) for (const p of [...st.positions]) if (prices[p.coin]) closePos(st, p, prices[p.coin], 'koruma: zirveden geri düştü', now);
          st.pauseUntil = now + C.GIVEBACK.h * 3.6e6; st.gbReset = now; st.sig = [];
        }
      }
      st.sig.push([now, +sigEq().toFixed(4)]);   // not in cents: a high rounded up once made the guard fire below its limit (parity test, 24 Dec)
      // Research 52 (user, 23 Dec: "İşlem yapsın"): with GIVEBACK.risk the bot goes on trading for those h hours, at that share of the normal size
      const guarded = (st.pauseUntil || 0) > now, soft = guarded && C.GIVEBACK?.risk ? C.GIVEBACK.risk : 1, paused = guarded && soft === 1;
      st.soft = soft;
      // Research 32: BTC shock: no new entries against a BTC move of more than BTC_SHOCK.pct within BTC_SHOCK.h hours (closed 5m candles)
      let btcRet = null;
      if (C.BTC_SHOCK) {
        const k = kmem['BTC5m'] || await fetchK('BTC', '5m'), n = C.BTC_SHOCK.h * 12;
        if (k && k.length > n) btcRet = k[k.length - 1].c / k[k.length - 1 - n].c - 1;
      }
      st.btcRet = btcRet == null ? null : +btcRet.toFixed(4);
      const cands = matrix.filter(r => r.dir).sort((a, b) => Math.max(b.longs, b.shorts) - Math.max(a.longs, a.shorts));
      log('SCAN', '', `${U.length} coin tarandı · ${read}/${jobsTotal} grafik güncel · ${aligned.length} coinde 1s+4s aynı yön (${st.scan.alignedLiquid} yeterli hacimli) · ${cands.length} coinde ${C.MIN_AGREE}+/${C.TFS.length} uyum${fng ? ` · Korku-Açgözlülük ${fng.value} ${FNG_TR[fng.label] || fng.label}` : ''}`);
      const eligible = [];
      let flowChecks = 0;
      const chartPlan = (row, funding) => candles[row.coin + '15m'] && candles[row.coin + '1H']
        ? planTrade(row.dir, row.price, candles[row.coin + '15m'], candles[row.coin + '1H'], C.STRAT, { now, funding }) : { ok: false, reason: 'grafik verisi eksik' };
      const order = [...matrix].sort((a, b) => (b.dir ? 1 : 0) - (a.dir ? 1 : 0) || Math.max(b.longs, b.shorts) - Math.max(a.longs, a.shorts)
        || Math.abs(b.charts['1H'].score + b.charts['4H'].score) - Math.abs(a.charts['1H'].score + a.charts['4H'].score));
      for (const row of order) {
        const prev = st.lastDecision[row.coin];
        const say = (decision, type, msg, extra) => {
          row.decision = decision; row.reason = msg;
          if (prev !== decision + msg.split(' · ')[0]) { log(type, row.coin, msg, extra); st.lastDecision[row.coin] = decision + msg.split(' · ')[0]; }
        };
        row.say = say;
        const open = st.positions.find(p => p.coin === row.coin);
        if (open) { row.decision = 'OPEN'; row.reason = `${open.dir} açık`; continue; }
        if (!row.dir) { row.decision = 'WATCH'; row.reason = `${row.longs}▲ ${row.shorts}▼ · ${row.why || `${C.MIN_AGREE}/${C.TFS.length} bekleniyor`}`; st.lastDecision[row.coin] = 'WATCH'; continue; }
        const tag = `${Math.max(row.longs, row.shorts)}/${C.TFS.length} grafik ${row.dir}`;
        row.tag = tag;
        // Research 39: LONG signals of these rules lost money in most past periods; the lab keeps trading them, the main bot does not
        if (C.NO_LONG && row.dir === 'LONG') { row.decision = 'WATCH'; row.reason = `${tag} · ana bot LONG açmıyor (geçmişte bu LONG sinyalleri zarar ettirdi, laboratuvarda izleniyor)`; st.lastDecision[row.coin] = 'WATCH'; continue; }
        if ((st.cooldown[row.coin] || 0) > now) { say('SKIP', 'SKIP', `${tag} · son işlemden sonra bekleme süresi`); st.stats.skipped++; continue; }
        if ((row.dir === 'LONG' && row.news <= -C.NEWS_BLOCK) || (row.dir === 'SHORT' && row.news >= C.NEWS_BLOCK)) {
          say('FILTERED', 'FILTERED', `${tag} · haber ters yönde (${row.news > 0 ? '+' : ''}${row.news}) · "${(ns.coins[row.coin].top?.title || 'piyasa haberleri').slice(0, 70)}"`);
          st.stats.filtered++; continue;
        }
        if (!row.atr15 || !row.price) { say('SKIP', 'SKIP', `${tag} · fiyat verisi eksik`); continue; }
        if (!liquid(row.coin)) { say('SKIP', 'SKIP', `${tag} · günlük hacim düşük ($${f((vols[row.coin] || 0) / 1e6, 2)}M < $${C.MIN_VOL_USD / 1e6}M)`); st.stats.skipped++; continue; }
        if (dayStop) { row.decision = 'WATCH'; row.reason = `${tag} · günlük kayıp limiti (%${f(dayPct * 100, 1)})`; continue; }
        if (paused) { row.decision = 'WATCH'; row.reason = `${tag} · koruma: ${new Date(st.pauseUntil).toISOString().slice(11, 16)} UTC'ye kadar yeni işlem yok`; continue; }
        if (btcRet != null && (row.dir === 'SHORT' ? btcRet >= C.BTC_SHOCK.pct : btcRet <= -C.BTC_SHOCK.pct)) {
          say('SKIP', 'SKIP', `${tag} · koruma: BTC son ${C.BTC_SHOCK.h} saatte %${f(Math.abs(btcRet) * 100, 1)} ${btcRet > 0 ? 'yükseldi' : 'düştü'}, ters yönde yeni işlem yok`); st.stats.skipped++; continue;
        }
        if (C.STRAT.momBars) {
          let mom = st.cache[row.coin]?.['4H']?.mom;
          if (mom === undefined) mom = momOf(kmem[row.coin + '4H'] || await fetchK(row.coin, '4H'));
          row.mom = mom;
          if (mom == null || (row.dir === 'LONG' ? 1 : -1) * mom <= C.STRAT.momMin) {
            say('SKIP', 'SKIP', `${tag} · 10 günlük gidiş ters yönde (${mom == null ? 'veri yok' : (mom > 0 ? '+' : '') + f(mom * 100, 1) + '%'})`); st.stats.skipped++; continue;
          }
        }
        // the chart part of the plan (1H structure, room, stop) needs no request: check it first, so the money-flow checks go to signals that can pass
        const pre = chartPlan(row);
        row.lines = pre.info;
        if (!pre.ok) { say('SKIP', 'SKIP', `${tag} · ${pre.reason}`); st.stats.skipped++; continue; }
        if (flowChecks >= C.MAX_FLOW_CHECKS) { row.decision = 'WATCH'; row.reason = `${tag} · sırada (para akışı bir sonraki kontrolde)`; continue; }
        flowChecks++;
        const fl = await moneyFlow(row.coin); noteFlow(st, fl);
        st.agents.flow = Date.now();
        const fs = flowScore(fl, row.dir);
        row.flow = fs.score; row.flowText = fs.text; row.fs = fs; row.fl = fl;
        if (fs.score < 0) { say('SKIP', 'SKIP', `${tag} · para akışı ters yönde (${fs.score}) · ${fs.text}`); st.stats.skipped++; continue; }
        const lesson = learnedGate(st.learn, row, fs.score, st.fng, now);
        if (lesson) { say('FILTERED', 'FILTERED', `${tag} · ${lesson}`); st.stats.filtered++; st.agents.learn = Date.now(); continue; }
        const plan = chartPlan(row, fl.funding);
        row.lines = plan.info;
        if (!plan.ok) { say('SKIP', 'SKIP', `${tag} · ${plan.reason}`); st.stats.skipped++; continue; }
        row.plan = plan;
        row.q = quality(Math.max(row.longs, row.shorts), fs.score);
        try { row.whale = await whaleFlow(row.coin, now); } catch (e) { row.whale = null; }   // shown only, not a rule (Research 5)
        eligible.push(row);
      }

      // best signals first (charts that agree + money flow behind them), equal ones by 24h volume: the order the past-data test uses (scripts/test/eslik.mjs)
      const best = (a, b) => b.q - a.q || (vols[b.coin] || 0) - (vols[a.coin] || 0);
      eligible.sort(best);
      // Research 6: while the last 10 closed trades sum below 0R, at most 3 positions
      const lastN = st.closed.slice(0, C.EQ_FILTER.n), sumN = lastN.reduce((a, c) => a + (c.R || 0), 0);
      const cold = lastN.length >= C.EQ_FILTER.n && sumN < 0, maxNow = cold ? Math.min(C.MAX_OPEN, C.EQ_FILTER.open) : C.MAX_OPEN;
      if (cold !== !!st.cold) {
        log('SYS', '', cold ? `son ${C.EQ_FILTER.n} işlemin toplamı ${f(sumN, 1)}R · toparlanana kadar en fazla ${maxNow} açık pozisyon (açık olanlar yönetilmeye devam eder)`
          : `son ${C.EQ_FILTER.n} işlem yeniden artıda (${f(sumN, 1)}R) · en fazla ${C.MAX_OPEN} açık pozisyon`);
        st.cold = cold;
      }
      st.maxNow = maxNow;
      for (const row of eligible) {
        if (st.positions.length >= maxNow) {
          // replace a position whose signal has faded and that is not making money
          const stale = st.positions
            .map(p => ({ p, r: matrix.find(m => m.coin === p.coin) }))
            .filter(x => x.r && isStale(x.p, x.r, now))
            .sort((a, b) => (a.p.upnl ?? 0) - (b.p.upnl ?? 0))[0];
          if (C.STRAT.swap && stale && row.q >= 4 && prices[stale.p.coin]) {
            closePos(st, stale.p, prices[stale.p.coin], `zayıf pozisyon değiştirildi · sinyal kayboldu · yerine ${row.coin} (puan ${row.q})`, now);
            stale.r.decision = 'WATCH'; stale.r.reason = `yerine ${row.coin} açıldı`;
            st.agents.learn = Date.now();
          } else { row.say('SKIP', 'SKIP', `${row.tag} · en fazla açık pozisyon ${maxNow}/${maxNow}${cold ? ` (son ${C.EQ_FILTER.n} işlem ekside)` : ''}`); st.stats.skipped++; continue; }
        }
        const fs = row.fs;
        const tag = row.tag;

        // 5. size from equity and open the paper position
        const equity = equityOf(st);
        const risk = C.RISK * (st.learn.riskMult || 1) * soft;
        const { plan } = row, li = plan.info;
        const p = newPosition({ coin: row.coin, dir: row.dir, price: row.price, stopDist: plan.stopDist, equity, risk, now });
        // Research 32: total open risk cap (a position whose stop is at or past its entry carries no risk)
        if (C.HEAT) {
          const heat = st.positions.reduce((a, q) => a + Math.max(0, (q.dir === 'LONG' ? q.entry - q.sl : q.sl - q.entry) * q.qty), 0);
          if ((heat + p.r * p.qty) / equity > C.HEAT + 1e-9) {
            row.say('SKIP', 'SKIP', `${tag} · koruma: açık pozisyonların riski %${f(heat / equity * 100, 1)}, bununla %${f((heat + p.r * p.qty) / equity * 100, 1)} olurdu (sınır %${f(C.HEAT * 100, 0)})`); st.stats.skipped++; continue;
          }
        }
        const lines = [li.support != null && `destek ${fp(li.support)}`, li.resistance != null && `direnç ${fp(li.resistance)}`, `1s yapı ${TREND_TR[li.trend]}`, li.roomR != null && `${f(li.roomR, 1)}R yer`].filter(Boolean).join(' · ');
        Object.assign(p, {
          strat: 2, atrS: plan.atrS, lev: +(p.notional / equity).toFixed(2), sizePct: +(p.notional / equity * 100).toFixed(1),
          votes: C.TFS.map(tf => `${tf}:${row.charts[tf].vote[0]}`).join(' '),
          reason: `${tag} · ${lines} · stop ${plan.stopWhy === 'dip/tepe' ? 'son dip/tepenin ötesinde' : 'ATR ile'} · ${fs.text}${row.whale ? ' · ' + whaleText(row.whale) : ''} · haber ${row.news > 0 ? '+' : ''}${row.news}`,
          whale: row.whale || null,
          ctx: entryContext(row, fs.score, st.fng),
        });
        st.positions.push(p);
        row.decision = 'ENTER'; row.reason = p.reason;
        st.lastDecision[row.coin] = 'ENTER';
        log('ENTER', row.coin, `${row.dir} @ ${fp(p.entry)} · sermayenin %${p.sizePct}'i (${p.lev}x) · SL ${fp(p.sl)} · TP ${fp(p.tp)} · ${tag} · para akışı ${fs.score >= 0 ? '+' : ''}${fs.score}${row.whale ? ' · ' + whaleText(row.whale) : ''}${risk < C.RISK ? ` · risk %${pct(risk)}` : ''}`);
        st.agents.exec = Date.now(); st.agents.size = Date.now();
      }

      // 5b. test lab: the same candidates for every rule set in the lab (lib/lab.js), each on its own paper book
      try {
        const labRows = [];
        let labFlow = 0, labWhale = 0;
        for (const row of order) {
          if (!row.dir || !row.price || !row.atr15 || !liquid(row.coin)) continue;
          const d = row.dir === 'LONG' ? 1 : -1;
          if (row.mom === undefined) { const m = st.cache[row.coin]?.['4H']?.mom; row.mom = m !== undefined ? m : momOf(kmem[row.coin + '4H']); }
          if (row.mom == null || d * row.mom <= C.STRAT.momMin) continue;
          if (!row.plan && !chartPlan(row).ok) continue;   // no lab book takes a signal without a plan: keep the money-flow checks for the others
          if (!row.fs) {
            if (labFlow >= C.LAB_FLOW_CHECKS + C.MAX_FLOW_CHECKS - flowChecks) continue;   // what the main bot did not use goes to the lab (its LONG candidates)
            labFlow++;
            row.fl = await moneyFlow(row.coin); noteFlow(st, row.fl);
            row.fs = flowScore(row.fl, row.dir);
          }
          if (row.fs.score < 0) continue;
          if (!row.plan) row.labPlan = chartPlan(row, row.fl?.funding);
          if (row.whale === undefined && (row.plan || row.labPlan)?.ok && labWhale < C.LAB_WHALE_CHECKS) {
            labWhale++;
            try { row.whale = await whaleFlow(row.coin, now); } catch (e) { row.whale = null; }
          }
          const agree = Math.max(row.longs, row.shorts);
          labRows.push({ coin: row.coin, dir: row.dir, agree, flow: row.fs.score, binPart: row.fs.bin || 0, q: quality(agree, row.fs.score), news: row.news, price: row.price, vol: row.vol, vrank: volRank.get(row.coin) ?? 999, plan: row.plan || row.labPlan, whale: row.whale?.net ?? null });
        }
        labRows.sort(best);
        // Research 33: the breakout book trades the 30 most traded liquid coins on its own 4H signal (st.cache[c]['4H'].dc)
        const dcTop = U.filter(liquid).sort((a, b) => (vols[b] || 0) - (vols[a] || 0)).slice(0, 30);
        labStep(st.lab, { now, prices, matrix, rows: labRows, breadth, dcTop, dcOf: c => st.cache[c]?.['4H']?.dc || null, btcEr: st.cache.BTC?.['4H']?.er ?? null, fng: st.fng?.value ?? null, k5: c => lab5[c] || kmem[c + '5m'] || null, newsOf: c => ns.coins[c]?.score || 0 });
        st.agents.lab = now;
      } catch (e) { log('ERR', '', `deneme laboratuvarı: ${e.message}`); }

      // 5c. Research 54: the market-neutral basket (lib/basket.js), set once a day; between two settings only its marks and the emergency stop
      // all coins, not just today's liquid ones: the basket ranks by 30-day volume as in the research, and a quiet day must not drop a coin
      try { basketTraded = await basketStep(st, { now, prices, coins: U, log, runJobs }); }
      catch (e) { log('ERR', '', `sepet: ${e.message}`); }

      // 6. mark to market + equity curve
      for (const p of st.positions) {
        const px = prices[p.coin] || p.mark, d = p.dir === 'LONG' ? 1 : -1;
        p.mark = px; p.upnl = +(d * (px - p.entry) * p.qty).toFixed(4); p.upnlPct = +(d * (px - p.entry) / p.entry * 100).toFixed(2);
      }
      const equity = equityOf(st);
      st.equity = +equity.toFixed(2);
      st.stats.peak = Math.max(st.stats.peak, equity);
      st.stats.maxDD = Math.max(st.stats.maxDD, (st.stats.peak - equity) / st.stats.peak * 100);
      const lastPt = st.curve[st.curve.length - 1];
      if (!lastPt || now - lastPt[0] > 15 * 60_000) st.curve.push([now, st.equity]);
      st.curve = st.curve.sort((a, b) => a[0] - b[0]).slice(-700);   // a stop found later than another one can have happened before it
      const rank = r => (r.decision === 'OPEN' || r.decision === 'ENTER' ? 4 : r.dir ? 3 : r.decision === 'SKIP' || r.decision === 'FILTERED' ? 2 : C.COINS.includes(r.coin) ? 1 : 0);
      matrix.sort((a, b) => rank(b) - rank(a) || Math.max(b.longs, b.shorts) - Math.max(a.longs, a.shorts) || b.vol - a.vol);
      st.matrix = matrix.map(({ charts, say, fs, fl, tag, plan, labPlan, whale, ...r }) => ({ ...r, charts: Object.fromEntries(Object.entries(charts).map(([k, v]) => [k, { vote: v.vote, score: v.score, rsi: v.rsi, notes: v.notes }])) }));
    } catch (e) {
      st.lastError = e.message;
      log('ERR', '', e.message);
    }
    // the bot checks itself (lib/denetim.js); a check that broke a number the account stands on is undone as a whole
    const broken = brokenNumbers(st);
    if (broken.length) {
      console.error(`[denetim] kontrol geri alındı, bozuk sayılar: ${broken.join(', ')}`);
      const { log: told } = st;
      st = before; st.log = told; st.lastError = `kontrol geri alındı · bozuk sayı: ${broken.slice(0, 3).join(', ')}`;
      log('ERR', '', st.lastError);
      keepAudit(st, [`bozuk sayı: ${broken.slice(0, 3).join(', ')}`], now);
    } else {
      let found; try { found = auditMain(before, st, now, seenNow); } catch (e) { found = [`denetim çalışmadı: ${e.message}`]; }
      for (const x of keepAudit(st, found, now)) { console.error(`[denetim] ${x}`); log('ERR', '', `kendi kendini denetleme: ${x}`); }
    }
    st.ticks++;
    st.lastTick = now;
    st.lastSource = source;
    st.agents.log = Date.now();
    // a moved stop alone is not worth a write: after a restart the next check walks the same candles again and moves it again
    const events = learnInit || basketTraded || st.log.slice(logStart).some(l => ['ENTER', 'EXIT', 'LESSON'].includes(l.type)), onPace = writesLeft(st, now);
    const lasting = SHARED || (events && onPace) || !st.persistedAt || now - st.persistedAt > PERSIST_MS;
    st.log = st.log.slice(-300);
    st.storage = BACKEND;
    return (await saveState(st, { lasting })).doc;   // doc is another check's state when one finished in the meantime (this one is then dropped)
  });
}

// What the dashboard receives.
export function publicState(st) {
  if (!st) return null;
  const { seenNews, lastDecision, learn, cache, universe, lab, sig, ...rest } = st;
  return { ...rest, learn: learn ? summary(learn) : null, lab: labSummary(lab), closed: st.closed.slice(0, 50).map(({ ctx, ...c }) => c), log: st.log.slice(-160), serverTime: Date.now() };
}
