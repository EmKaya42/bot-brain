import { CONFIG as C } from './config.js';
import { readChart, atr } from './indicators.js';
import { confluence as confl, planTrade, newPosition, stepPosition } from './strategy.js';
import { okxCandles, okxPrices, moneyFlow, fearGreed, fetchNews } from './sources.js';
import { analyzeArticle, newsScores } from './news.js';
import { loadState, saveState, withLock, BACKEND } from './store.js';
import { freshLearn, entryContext, learnFromClose, learnedGate, quality, isStale, backfill, seedLessons, seedV2, seedResearch1, summary } from './learn.js';
const PERSIST_MS = 30 * 60_000; // Blob: write on trades, otherwise at most every 30 min

const sleep = ms => new Promise(r => setTimeout(r, ms));
const f = (v, d = 2) => Number(v).toFixed(d);
const fp = p => p >= 100 ? f(p, 2) : p >= 1 ? f(p, 4) : f(p, 6);
const usd = v => (v < 0 ? '-$' : '$') + Math.abs(v).toFixed(2);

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
  let s = 0;
  if (fl.taker != null) { const v = fl.taker > 1.08 ? 1 : fl.taker < 0.92 ? -1 : 0; s += v * d; parts.push(`alış/satış oranı ${f(fl.taker)}`); }
  if (fl.oiChg != null && fl.binChg != null && Math.abs(fl.oiChg) > 0.3) { const v = Math.sign(fl.oiChg) > 0 ? Math.sign(fl.binChg) : 0; s += v * d; parts.push(`açık pozisyon ${fl.oiChg > 0 ? '+' : ''}${f(fl.oiChg)}%`); }
  if (fl.funding != null) { const v = fl.funding > 0.0005 ? -1 : fl.funding < -0.0005 ? 1 : 0; s += v * d; parts.push(`fonlama ${f(fl.funding * 100, 4)}%`); }
  if (fl.binBuy != null) { const v = fl.binBuy > 0.55 ? 1 : fl.binBuy < 0.45 ? -1 : 0; s += v * d; parts.push(`Binance alış ${Math.round(fl.binBuy * 100)}%`); }
  return { score: s, text: parts.join(' · ') };
}

// Book a fill of `qty` at `price` (slippage and fees included). Returns the fill price and its P/L.
function fillPart(st, p, price, qty) {
  const d = p.dir === 'LONG' ? 1 : -1;
  const fill = price * (1 - d * C.SLIP);
  const fees = (qty * p.entry + qty * fill) * C.FEE;
  const pnl = d * (fill - p.entry) * qty - fees;
  st.balance += pnl; st.stats.feesPaid += fees;
  p.realized = (p.realized || 0) + pnl;
  p.rSum = (p.rSum || 0) + d * (fill - p.entry) * qty / ((p.qty0 || p.qty) * p.r);
  p.qty -= qty; p.notional = p.qty * p.entry;
  return { fill, pnl };
}

function partialClose(st, p, price, frac, why, t = Date.now()) {
  const { pnl } = fillPart(st, p, price, (p.qty0 || p.qty) * frac);
  st.curve.push([t, +st.balance.toFixed(2)]);
  st.log.push({ t: Math.max(t, Date.now()), type: 'EXIT', coin: p.coin, msg: `${p.dir} ${why} · ${pnl >= 0 ? '+' : ''}${usd(pnl)} · kalan %${Math.round(p.qty / (p.qty0 || p.qty) * 100)} · bakiye ${usd(st.balance)}`, pnl });
  st.agents.exec = t; st.agents.eq = t;
}

function closePos(st, p, price, why, t = Date.now()) {
  const { fill, pnl: last } = fillPart(st, p, price, p.qty);
  const pnl = p.realized, R = p.rSum;
  st.stats.trades++; pnl >= 0 ? st.stats.wins++ : st.stats.losses++;
  st.closed.unshift({ ...p, exit: fill, pnl: +pnl.toFixed(2), R: +R.toFixed(2), why, closedAt: t });
  st.closed = st.closed.slice(0, 200);
  st.positions = st.positions.filter(x => x.id !== p.id);
  st.cooldown[p.coin] = t + C.COOLDOWN_MIN * 60_000;
  st.curve.push([t, +st.balance.toFixed(2)]);
  st.log.push({ t: Math.max(t, Date.now()), type: 'EXIT', coin: p.coin, msg: `${p.dir} ${why} · ${R >= 0 ? '+' : ''}${f(R, 1)}R · ${pnl >= 0 ? '+' : ''}${usd(pnl)}${p.partial ? ' (toplam)' : ''} · bakiye ${usd(st.balance)}`, pnl: last });
  st.agents.exec = t; st.agents.eq = t;
  for (const l of learnFromClose(st.learn, st.closed[0])) st.log.push({ t: Date.now(), type: 'LESSON', coin: p.coin, msg: l.text });
  st.agents.learn = Date.now();
}

// Walk 1-minute candles since the last check so stops / targets hit between checks are honoured.
async function manageOpen(st, prices, matrix, ns) {
  for (const p of [...st.positions]) {
    try {
      const k = await okxCandles(p.coin, '1m', 300);
      const d = p.dir === 'LONG' ? 1 : -1;
      const S = p.strat === 2 ? C.STRAT : V1;
      let trailed = false;
      for (const c of k.filter(c => c.t >= p.lastCheck && c.done)) {
        let done = false;
        for (const a of stepPosition(p, c, p.atrS || p.r / C.SL_ATR, S)) {
          if (a.type === 'close') { closePos(st, p, a.price, a.why, c.t + 60_000); done = true; }
          else if (a.type === 'partial') partialClose(st, p, a.price, a.frac, a.why, c.t + 60_000);
          else if (a.type === 'move') st.log.push({ t: Date.now(), type: 'MOVE', coin: p.coin, msg: `+1R'ye ulaştı · ${a.why} ${fp(a.price)}` });
          else if (a.type === 'trail') trailed = true;
        }
        if (done) break;
        p.lastCheck = c.t + 60_000;
      }
      if (trailed && st.positions.includes(p)) st.log.push({ t: Date.now(), type: 'MOVE', coin: p.coin, msg: `iz süren stop ${fp(p.sl)} seviyesine taşındı · en iyi fiyat ${fp(p.best)}` });
      await sleep(120);
    } catch (e) { st.log.push({ t: Date.now(), type: 'ERR', coin: p.coin, msg: `1dk mumlar: ${e.message}` }); }
  }
  for (const p of [...st.positions]) {
    const row = matrix.find(r => r.coin === p.coin), price = prices[p.coin];
    if (!row || !price) continue;
    const opp = p.dir === 'LONG' ? row.shorts : row.longs;
    const nsc = ns.coins[p.coin]?.score || 0;
    if (opp >= C.MIN_AGREE) closePos(st, p, price, `sinyal döndü · ${opp}/${C.TFS.length} grafik ${p.dir === 'LONG' ? 'SHORT' : 'LONG'}`);
    else if ((p.dir === 'LONG' && nsc <= -C.NEWS_EXIT) || (p.dir === 'SHORT' && nsc >= C.NEWS_EXIT)) closePos(st, p, price, `haber çıkışı · "${(ns.coins[p.coin].top?.title || '').slice(0, 70)}"`);
  }
}

// exits of positions opened before strategy v2
const V1 = { tpR: C.TP_R, partialFrac: 0, lockR: 0, trailAtr: 0 };

const TREND_TR = { up: 'yükselen', down: 'düşen', range: 'yatay' };
const FNG_TR = { 'Extreme Fear': 'Aşırı Korku', 'Fear': 'Korku', 'Neutral': 'Nötr', 'Greed': 'Açgözlülük', 'Extreme Greed': 'Aşırı Açgözlülük' };

export async function runTick({ source = 'manual', force = false } = {}) {
  return withLock(async () => {
    const st = (await loadState()) || freshState();
    const now = Date.now();
    if (!force && now - st.lastTick < C.MIN_TICK_MS) return st;
    const log = (type, coin, msg, extra) => st.log.push({ t: Date.now(), type, coin, msg, ...extra });
    let learnInit = false;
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
    st.config = { ...st.config, strat: C.STRAT };
    st.lastError = null;
    const logStart = st.log.length;
    try {
      // 1. prices, news, sentiment
      const [prices, news, fng] = await Promise.all([
        okxPrices(), fetchNews().catch(e => ({ items: [], failed: 3, err: e.message })), fearGreed().catch(() => null),
      ]);
      if (fng) st.fng = fng;
      const recent = news.items.filter(a => now - a.t < 12 * 3.6e6).slice(0, 60).map(analyzeArticle);
      const ns = newsScores(recent, C.COINS, now);
      st.newsScore = ns;
      const seen = new Set(st.seenNews);
      for (const a of recent.slice().reverse()) {
        if (seen.has(a.title)) continue;
        seen.add(a.title);
        if (st.ticks > 0 && Math.abs(a.score) >= 1.5) log('NEWS', a.coins.join(',') || 'MKT', `${a.score > 0 ? '+' : ''}${a.score} · ${a.title.slice(0, 110)}`);
      }
      st.seenNews = [...seen].slice(-300);
      st.news = recent.slice(0, 25).map(({ desc, ...a }) => a);
      st.agents.news = now;

      // 2. read every chart
      const jobs = C.COINS.flatMap(coin => C.TFS.map(tf => ({ coin, tf })));
      const candles = {};
      for (let i = 0; i < jobs.length; i += 8) {
        await Promise.all(jobs.slice(i, i + 8).map(async j => {
          try { candles[j.coin + j.tf] = (await okxCandles(j.coin, j.tf, 150)).filter(c => c.done); }
          catch (e) { candles[j.coin + j.tf] = null; }
        }));
        await sleep(350);
      }
      const matrix = C.COINS.map(coin => {
        const row = { coin, price: prices[coin], charts: {} };
        for (const tf of C.TFS) row.charts[tf] = candles[coin + tf] ? readChart(candles[coin + tf]) : { vote: 'NEUTRAL', score: 0, rsi: null, notes: ['veri yok'] };
        const k15 = candles[coin + '15m'];
        row.atr15 = k15 ? atr(k15.slice(-60)) : null;
        Object.assign(row, confl(row.charts));
        row.news = ns.coins[coin].score;
        return row;
      });
      const read = Object.values(candles).filter(Boolean).length;
      st.stats.charts = read;
      st.agents.charts = now;

      // 3. manage open positions (stops / targets / flips / news exits)
      await manageOpen(st, prices, matrix, ns);

      // 4. decide on new entries
      const cands = matrix.filter(r => r.dir).sort((a, b) => Math.max(b.longs, b.shorts) - Math.max(a.longs, a.shorts));
      log('SCAN', '', `${read}/${jobs.length} grafik okundu · ${cands.length} coinde ${C.MIN_AGREE}+/${C.TFS.length} uyum${fng ? ` · Korku-Açgözlülük ${fng.value} ${FNG_TR[fng.label] || fng.label}` : ''}`);
      const eligible = [];
      for (const row of matrix) {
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
        if ((st.cooldown[row.coin] || 0) > now) { say('SKIP', 'SKIP', `${tag} · son işlemden sonra bekleme süresi`); st.stats.skipped++; continue; }
        if ((row.dir === 'LONG' && row.news <= -C.NEWS_BLOCK) || (row.dir === 'SHORT' && row.news >= C.NEWS_BLOCK)) {
          say('FILTERED', 'FILTERED', `${tag} · haber ters yönde (${row.news > 0 ? '+' : ''}${row.news}) · "${(ns.coins[row.coin].top?.title || 'piyasa haberleri').slice(0, 70)}"`);
          st.stats.filtered++; continue;
        }
        if (!row.atr15 || !row.price) { say('SKIP', 'SKIP', `${tag} · fiyat verisi eksik`); continue; }
        const fl = await moneyFlow(row.coin);
        st.agents.flow = Date.now();
        const fs = flowScore(fl, row.dir);
        row.flow = fs.score; row.flowText = fs.text; row.fs = fs;
        if (fs.score < 0) { say('SKIP', 'SKIP', `${tag} · para akışı ters yönde (${fs.score}) · ${fs.text}`); st.stats.skipped++; continue; }
        const lesson = learnedGate(st.learn, row, fs.score, st.fng, now);
        if (lesson) { say('FILTERED', 'FILTERED', `${tag} · ${lesson}`); st.stats.filtered++; st.agents.learn = Date.now(); continue; }
        const plan = candles[row.coin + '15m'] && candles[row.coin + '1H'] ? planTrade(row.dir, row.price, candles[row.coin + '15m'], candles[row.coin + '1H'], C.STRAT, { now, funding: fl.funding }) : { ok: false, reason: 'grafik verisi eksik' };
        row.lines = plan.info;
        if (!plan.ok) { say('SKIP', 'SKIP', `${tag} · ${plan.reason}`); st.stats.skipped++; continue; }
        row.plan = plan;
        row.q = quality(Math.max(row.longs, row.shorts), fs.score);
        eligible.push(row);
      }

      // best signals first (charts that agree + money flow behind them)
      eligible.sort((a, b) => b.q - a.q);
      for (const row of eligible) {
        if (st.positions.length >= C.MAX_OPEN) {
          // replace a position whose signal has faded and that is not making money
          const stale = st.positions
            .map(p => ({ p, r: matrix.find(m => m.coin === p.coin) }))
            .filter(x => x.r && isStale(x.p, x.r, now))
            .sort((a, b) => (a.p.upnl ?? 0) - (b.p.upnl ?? 0))[0];
          if (stale && row.q >= 4 && prices[stale.p.coin]) {
            closePos(st, stale.p, prices[stale.p.coin], `zayıf pozisyon değiştirildi · sinyal kayboldu · yerine ${row.coin} (puan ${row.q})`);
            stale.r.decision = 'WATCH'; stale.r.reason = `yerine ${row.coin} açıldı`;
            st.agents.learn = Date.now();
          } else { row.say('SKIP', 'SKIP', `${row.tag} · en fazla açık pozisyon ${C.MAX_OPEN}/${C.MAX_OPEN}`); st.stats.skipped++; continue; }
        }
        const fs = row.fs;
        const tag = row.tag;

        // 5. size from equity and open the paper position
        const equity = st.balance + st.positions.reduce((a, p) => a + (p.upnl || 0), 0);
        const risk = C.RISK * (st.learn.riskMult || 1);
        const { plan } = row, li = plan.info;
        const p = newPosition({ coin: row.coin, dir: row.dir, price: row.price, stopDist: plan.stopDist, equity, risk, now });
        const lines = [li.support != null && `destek ${fp(li.support)}`, li.resistance != null && `direnç ${fp(li.resistance)}`, `1s yapı ${TREND_TR[li.trend]}`, li.roomR != null && `${f(li.roomR, 1)}R yer`].filter(Boolean).join(' · ');
        Object.assign(p, {
          strat: 2, atrS: plan.atrS, lev: +(p.notional / equity).toFixed(2), sizePct: +(p.notional / equity * 100).toFixed(1),
          votes: C.TFS.map(tf => `${tf}:${row.charts[tf].vote[0]}`).join(' '),
          reason: `${tag} · ${lines} · stop ${plan.stopWhy === 'dip/tepe' ? 'son dip/tepenin ötesinde' : 'ATR ile'} · ${fs.text} · haber ${row.news > 0 ? '+' : ''}${row.news}`,
          ctx: entryContext(row, fs.score, st.fng),
        });
        st.positions.push(p);
        row.decision = 'ENTER'; row.reason = p.reason;
        st.lastDecision[row.coin] = 'ENTER';
        log('ENTER', row.coin, `${row.dir} @ ${fp(p.entry)} · sermayenin %${p.sizePct}'i (${p.lev}x) · SL ${fp(p.sl)} · TP ${fp(p.tp)} · ${tag} · para akışı ${fs.score >= 0 ? '+' : ''}${fs.score}${risk < C.RISK ? ` · risk %${f(risk * 100, 1)}` : ''}`);
        st.agents.exec = Date.now(); st.agents.size = Date.now();
      }

      // 6. mark to market + equity curve
      for (const p of st.positions) {
        const px = prices[p.coin] || p.mark, d = p.dir === 'LONG' ? 1 : -1;
        p.mark = px; p.upnl = +(d * (px - p.entry) * p.qty).toFixed(2); p.upnlPct = +(d * (px - p.entry) / p.entry * 100).toFixed(2);
      }
      const equity = st.balance + st.positions.reduce((a, p) => a + p.upnl, 0);
      st.equity = +equity.toFixed(2);
      st.stats.peak = Math.max(st.stats.peak, equity);
      st.stats.maxDD = Math.max(st.stats.maxDD, (st.stats.peak - equity) / st.stats.peak * 100);
      const lastPt = st.curve[st.curve.length - 1];
      if (!lastPt || now - lastPt[0] > 15 * 60_000) st.curve.push([now, st.equity]);
      st.curve = st.curve.slice(-700);
      st.matrix = matrix.map(({ charts, say, fs, tag, plan, ...r }) => ({ ...r, charts: Object.fromEntries(Object.entries(charts).map(([k, v]) => [k, { vote: v.vote, score: v.score, rsi: v.rsi, notes: v.notes }])) }));
    } catch (e) {
      st.lastError = e.message;
      log('ERR', '', e.message);
    }
    st.ticks++;
    st.lastTick = now;
    st.lastSource = source;
    st.agents.log = Date.now();
    const events = learnInit || st.log.slice(logStart).some(l => ['ENTER', 'EXIT', 'MOVE', 'LESSON'].includes(l.type));
    const persist = BACKEND !== 'blob' || events || !st.persistedAt || now - st.persistedAt > PERSIST_MS;
    if (persist) st.persistedAt = now;
    st.log = st.log.slice(-300);
    st.storage = BACKEND;
    await saveState(st, { persist });
    return st;
  });
}

// What the dashboard receives.
export function publicState(st) {
  if (!st) return null;
  const { seenNews, lastDecision, learn, ...rest } = st;
  return { ...rest, learn: learn ? summary(learn) : null, closed: st.closed.slice(0, 50).map(({ ctx, ...c }) => c), log: st.log.slice(-160), serverTime: Date.now(), nextCronMin: 15 };
}
