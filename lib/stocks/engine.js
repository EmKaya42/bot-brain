// Stock panel engine: Borsa İstanbul (20,000 TL) and US stocks ($300), paper trading only, long only.
// Each check: daily charts of the whole list, money flow, company financials, news, market regime,
// then (while the market is open) the rotation chosen by backtest: hold the strongest uptrend stocks
// with money flowing in, equal weight, re-chosen every month (US) or every 3 months (BIST).
import { MARKETS, ROTATION } from './config.js';
import { analyze, regime } from './analysis.js';
import { chart, pool, financials, googleNews, yahooHeadlines } from './data.js';
import { sentiment, tagStocks, companyQuery, newsScore, base } from './news.js';
import { loadStocks, saveStocks } from './store.js';

const DAY = 864e5;
export const RULE_V = 2;       // bump when the selection rule changes (logged once, panel refreshed once)
const FIN_TTL = 7 * DAY, CNEWS_TTL = 6 * 3.6e6;
const NEWS_VETO = -2;          // skip a pick whose company news scores this low
const f = (v, d = 2) => Number(v).toFixed(d);
const pct = v => (v == null ? '—' : (v >= 0 ? '+' : '') + f(v * 100, 1) + '%');

export function freshStocks(now = Date.now()) {
  const m = {};
  for (const [id, M] of Object.entries(MARKETS)) m[id] = {
    id, name: M.name, short: M.short, cur: M.cur, sym: M.sym, start: M.start, cash: M.start, equity: M.start,
    positions: [], closed: [], curve: [], log: [{ t: now, type: 'SYS', s: '', msg: `panel açıldı · sanal sermaye ${M.sym}${M.start.toLocaleString('tr-TR')} · ${M.universe.length} hisse izleniyor` }],
    watch: [], plan: [], news: [], fin: {}, cnews: {}, regime: null, flow: null, idx0: null, fx0: null, lastRebal: 0, lastRun: 0, open: false,
    rule: ROTATION[id],
  };
  return { v: 1, createdAt: now, markets: m };
}

// Local wall-clock of a market: { wd: 0-6 (Sun=0), min: minutes after midnight, date: 'YYYY-MM-DD' }
function local(tz, now) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(now)).map(x => [x.type, x.value]));
  return { wd: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday), min: +p.hour * 60 + +p.minute, date: `${p.year}-${p.month}-${p.day}` };
}
function marketOpen(M, now, idxChart) {
  const l = local(M.tz, now);
  const inHours = l.wd >= 1 && l.wd <= 5 && l.min >= M.open[0] * 60 + M.open[1] + 5 && l.min < M.close[0] * 60 + M.close[1] - 5;
  // holidays: the index has not printed a price in the last hour
  return inHours && idxChart && now - idxChart.time < 3.6e6;
}

// change vs the previous session's close (chartPreviousClose is the close before the whole range, not yesterday)
// (if the last candle already holds the live price, it is today's session: compare with the one before)
const dayChg = c => { const k = c.k; if (!k || k.length < 2 || !c.price) return null; const prev = Math.abs(k.at(-1).c / c.price - 1) < 2e-4 ? k.at(-2).c : k.at(-1).c; return c.price / prev - 1; };
function outlook(a) {
  const d = a.trigger ? a.trigger / a.px - 1 : null, tr = a.trigger ? `${f(a.trigger)} (${pct(d)} uzakta)` : '';
  switch (a.setup) {
    case 'breakout': return 'yükseliş başladı: 55 günlük zirve kırıldı';
    case 'uptrend': return `trend yukarı · ${tr} üstünde kapanış = yeni zirve, yükselişin devamı`;
    case 'pullback': return `yükseliş trendinde geri çekilme · ${tr} üstüne çıkış = yükselişe dönüş sinyali`;
    case 'downtrend': return `düşüş trendi · ${tr} üstüne çıkmadan dönüş sinyali yok`;
    case 'accumulation': return `fiyat yatay ama para giriyor · ${tr} kırılırsa yükseliş başlayabilir`;
    default: return `yatay / kararsız · ${tr} kırılımı beklenmeli`;
  }
}
function finNote(x) {
  if (!x || x.error) return null;
  const parts = [];
  if (x.netCash != null) parts.push(x.netCash >= 0 ? 'net nakit' : 'net borç');
  if (x.netIncome != null) parts.push(x.netIncome > 0 ? 'kârda' : 'zararda');
  if (x.revGrowth != null) parts.push(`ciro ${pct(x.revGrowth)}`);
  const grade = x.netIncome == null ? null : x.netIncome < 0 ? 'zayıf' : (x.revGrowth ?? 0) > 0 && (x.niGrowth ?? 0) > 0 ? 'güçlü' : 'orta';
  return { grade, text: parts.join(' · ') };
}

async function runMarket(id, S, now, budgetEnd) {
  const M = MARKETS[id], R = ROTATION[id], st = S.markets[id];
  const log = (type, s, msg) => st.log.push({ t: Date.now(), type, s, msg });
  const errors = [];

  // 1. daily charts of the list, the index and the exchange rate
  const syms = [...M.universe, M.index, ...(M.fx ? [M.fx] : [])];
  const res = await pool(syms, 6, s => chart(s, '2y'));
  const C = Object.fromEntries(syms.map((s, i) => [s, res[i]]));
  const bad = syms.filter(s => !C[s] || C[s].error || !C[s].k?.length);
  if (bad.length) errors.push(`${bad.length} grafik alınamadı (${bad.slice(0, 4).map(base).join(', ')})`);
  const idxC = C[M.index]?.k?.length ? C[M.index] : null;
  if (!idxC) throw new Error(`${M.index} endeks verisi alınamadı`);
  const TEST = process.env.LOCAL_STORE === '1' && process.env.STOCKS_TEST === '1'; // local test only: pretend open + risk-on
  const open = TEST || marketOpen(M, now, idxC);
  const today = local(M.tz, now).date;
  // while the market is open the last candle is still forming: decisions use closed days only
  const closed = k => (open && k.length && local(M.tz, k.at(-1).t).date === today ? k.slice(0, -1) : k);
  const idxK = closed(idxC.k);
  const reg = regime(idxK);
  if (TEST) reg.on = true;
  st.regime = { on: reg.on, why: reg.why, px: idxC.price, s200: reg.s200, s50: reg.s50, chg: dayChg(idxC), r20: idxK.length > 21 ? idxK.at(-1).c / idxK.at(-21).c - 1 : null };
  if (st.idx0 == null) st.idx0 = idxC.price;
  if (M.fx && C[M.fx]?.price) { st.fx = C[M.fx].price; if (st.fx0 == null) st.fx0 = st.fx; }

  // 2. chart + money-flow analysis of each stock
  const rows = [];
  for (const s of M.universe) {
    const c = C[s]; if (!c || c.error || !c.k?.length) continue;
    const a = analyze(closed(c.k), idxK); if (!a) continue;
    rows.push({ s, b: base(s), name: c.name, px: c.price, chg: dayChg(c), a });
  }
  // selection rule tested in scripts/stock-backtest.mjs (rotate.pick / rotate.rank)
  const pick = r => R.pick === 'any' ? true : R.pick === 'flow' ? r.a.flow.cmf > 0 || r.a.flow.obv > 0
    : r.a.px > r.a.s200 && r.a.s50 > r.a.s200 && r.a.flow.cmf > 0;
  const rankOf = r => (R.rank === 'rs' ? r.a.rs ?? -9 : r.a.score);
  rows.sort((x, y) => rankOf(y) - rankOf(x));
  st.rule = R;
  const priceOf = s => C[s]?.price;

  // 3. company financials (cash, debt, revenue, profit), refreshed weekly, a few per check
  const held = new Set(st.positions.map(p => p.s));
  const finDue = [...new Set([...held, ...rows.map(r => r.s)])].filter(s => !st.fin[s] || now - st.fin[s].t > FIN_TTL).slice(0, 14);
  if (Date.now() < budgetEnd) {
    const fr = await pool(finDue, 4, s => financials(s));
    finDue.forEach((s, i) => { if (!fr[i]?.error) st.fin[s] = { ...fr[i], t: now }; });
  }

  // 4. news: market headlines + company headlines for holdings and the leading candidates
  const allSyms = M.universe;
  const mk = [];
  const nres = await pool(M.news, 3, q => googleNews(q, M.lang));
  nres.forEach(r => Array.isArray(r) && mk.push(...r));
  if (id === 'us') { try { mk.push(...await yahooHeadlines(M.universe.slice(0, 20))); } catch {} }
  const leaders = rows.filter(pick).slice(0, R.top + 4).map(r => r.s);
  const cDue = [...new Set([...held, ...leaders])].filter(s => !st.cnews[s] || now - st.cnews[s].t > CNEWS_TTL).slice(0, 12);
  if (Date.now() < budgetEnd) {
    const cr = await pool(cDue, 3, s => googleNews(companyQuery(s), M.lang));
    cDue.forEach((s, i) => {
      if (!Array.isArray(cr[i])) return;
      const items = cr[i].filter(a => now - a.t < 3 * DAY && tagStocks(a.title, [s]).length).slice(0, 8).map(a => ({ ...a, ...sentiment(a.title) }));
      st.cnews[s] = { t: now, score: newsScore(items, now), items: items.slice(0, 4) };
    });
  }
  const seen = new Set(), news = [];
  for (const a of mk.sort((x, y) => y.t - x.t)) {
    const k = a.title.slice(0, 80).toLowerCase(); if (seen.has(k) || now - a.t > 3 * DAY) continue; seen.add(k);
    news.push({ ...a, ...sentiment(a.title), stocks: tagStocks(a.title, allSyms).map(base) });
  }
  for (const s of Object.keys(st.cnews)) for (const a of st.cnews[s].items) {
    const k = a.title.slice(0, 80).toLowerCase(); if (seen.has(k)) continue; seen.add(k);
    news.push({ ...a, stocks: [base(s)] });
  }
  news.sort((x, y) => y.t - x.t);
  const prevNews = new Set(st.news.map(a => a.title));
  for (const a of news.slice(0, 40)) if (!prevNews.has(a.title) && Math.abs(a.score) >= 2 && st.lastRun) log('NEWS', a.stocks.join(',') || M.short, `${a.score > 0 ? '+' : ''}${a.score} · ${a.title.slice(0, 120)}`);
  st.news = news.slice(0, 40);
  st.newsMood = newsScore(news.filter(a => !a.stocks.length).slice(0, 30), now);

  // 5. this period's picks (strongest uptrends with money flowing in, skipping bad company news)
  const plan = [];
  for (const r of rows.filter(pick)) {
    if (plan.length >= R.top) break;
    const cn = st.cnews[r.s];
    if (cn && cn.score <= NEWS_VETO) { r.veto = `şirket haberleri olumsuz (${cn.score})`; continue; }
    plan.push(r.s);
  }
  const riskOn = R.regime === false || reg.on;
  st.plan = riskOn ? plan.map(base) : [];
  if (st.ruleV !== RULE_V) {
    st.ruleV = RULE_V;
    log('SYS', '', `kural güncellendi: ${R.text} · endeks filtresi kapalı, zayıf piyasada da hisse tutulur${st.lastRebal ? '' : ` · piyasa açılınca alınacak: ${st.plan.join(', ')}`}`);
  }

  // 6. rebalance when due and the market is open (fills at the live price, fees included)
  const due = !st.lastRebal || now - st.lastRebal >= R.days * DAY
    || (R.reentry && st.positions.length === 0 && riskOn && plan.length > 0);
  st.nextRebal = st.lastRebal ? st.lastRebal + R.days * DAY : null;
  if (open && due) {
    const keep = new Set(riskOn ? plan : []);
    for (const p of [...st.positions]) {
      if (keep.has(p.s)) continue;
      const px = priceOf(p.s); if (!px) continue;
      const got = p.qty * px * (1 - M.fee); st.cash += got;
      const pnl = got - p.cost;
      st.closed.unshift({ s: p.s, b: p.b, qty: p.qty, entry: p.entry, exit: px, pnl: +pnl.toFixed(2), ret: +(got / p.cost - 1).toFixed(4), t0: p.t, t1: now, why: riskOn ? 'yeni seçimde listeden çıktı' : 'endeks 200 günlük ortalamanın altında · nakde geçildi' });
      st.positions.splice(st.positions.indexOf(p), 1);
      log('SELL', p.b, `${f(p.qty, M.wholeShares ? 0 : 4)} adet @ ${f(px)} · ${pnl >= 0 ? '+' : ''}${M.sym}${f(pnl)} (${pct(got / p.cost - 1)}) · ${st.closed[0].why}`);
    }
    const eq = st.cash + st.positions.reduce((a, p) => a + p.qty * (priceOf(p.s) || p.mark || p.entry), 0);
    for (const s of plan) {
      if (!keep.has(s) || st.positions.some(p => p.s === s)) continue;
      const px = priceOf(s); if (!px) continue;
      const r = rows.find(x => x.s === s);
      let qty = Math.min(eq / R.top / px, st.cash / px / (1 + M.fee));
      qty = M.wholeShares ? Math.floor(qty) : Math.floor(qty * 1e4) / 1e4;
      if (qty <= 0) { log('SKIP', base(s), `fiyat (${f(px)}) payına düşen tutardan yüksek · alınamadı`); continue; }
      const cost = qty * px * (1 + M.fee); st.cash -= cost;
      const fin = finNote(st.fin[s]);
      const why = `6 ayda endekse göre ${pct(r.a.rs)} (sıra ${plan.indexOf(s) + 1}/${R.top}) · ${r.a.why} · para akışı CMF ${f(r.a.flow.cmf)}${fin?.text ? ' · ' + fin.text : ''}`;
      st.positions.push({ s, b: base(s), name: r.name, qty, entry: px, cost: +cost.toFixed(2), t: now, why, mark: px });
      log('BUY', base(s), `${f(qty, M.wholeShares ? 0 : 4)} adet @ ${f(px)} · ${M.sym}${f(cost)} · ${why}`);
    }
    st.lastRebal = now; st.nextRebal = now + R.days * DAY;
    log('REBAL', '', riskOn
      ? `${R.every === 21 ? 'aylık' : '3 aylık'} seçim yapıldı · ${plan.map(base).join(', ') || 'uygun hisse yok'} · sonraki seçim ${new Date(st.nextRebal).toLocaleDateString('tr-TR')}`
      : `endeks 200 günlük ortalamanın altında · hisse alınmadı, nakitte bekleniyor · sonraki kontrol ${new Date(st.nextRebal).toLocaleDateString('tr-TR')}`);
  } else if (!st.lastRebal && !st.waitLogged) {
    st.waitLogged = true;
    log('SYS', '', `ilk alımlar piyasa açılınca yapılacak (${M.open[0]}:${String(M.open[1]).padStart(2, '0')} ${M.tz === 'Europe/Istanbul' ? 'TSİ' : 'New York'}) · şimdiki seçim: ${st.plan.join(', ') || '—'}`);
  }

  // 7. mark to market, equity curve vs the index
  for (const p of st.positions) {
    const px = priceOf(p.s) || p.mark; p.mark = px;
    p.value = +(p.qty * px).toFixed(2); p.pnl = +(p.qty * px * (1 - M.fee) - p.cost).toFixed(2); p.pnlPct = +((p.qty * px * (1 - M.fee)) / p.cost - 1).toFixed(4);
    p.days = Math.floor((now - p.t) / DAY);
    p.cnews = st.cnews[p.s]?.score ?? null;
  }
  st.equity = +(st.cash + st.positions.reduce((a, p) => a + p.qty * p.mark, 0)).toFixed(2);
  st.idxRet = st.idx0 ? idxC.price / st.idx0 - 1 : 0;
  const last = st.curve.at(-1);
  if (!last || now - last[0] > 50 * 60_000) st.curve.push([now, st.equity, +(st.start * (1 + st.idxRet)).toFixed(2)]);
  st.curve = st.curve.slice(-1500);

  // 8. what the panel shows for every stock
  const inPlan = new Set(plan);
  st.watch = rows.map(r => {
    const a = r.a, fin = st.fin[r.s], cn = st.cnews[r.s];
    return {
      s: r.b, name: r.name, px: r.px, chg: r.chg, score: a.score, tech: a.tech, mom: a.mom, mf: a.mf,
      setup: a.setup, why: a.why, outlook: outlook(a), trigger: a.trigger, dist: a.trigger ? a.trigger / a.px - 1 : null,
      s50: a.s50, s200: a.s200, rsi: a.rsi, rs: a.rs, r20: a.r20, r63: a.r63, r250: a.r250, fromHigh: a.fromHigh,
      flow: { cmf: +a.flow.cmf.toFixed(3), obv: +a.flow.obv.toFixed(3), net20: Math.round(a.flow.net20), net60: Math.round(a.flow.net60), vol: +a.flow.volRatio.toFixed(2) },
      fin: fin ? { cash: fin.cash, debt: fin.debt, netCash: fin.netCash, revenue: fin.revenue, revGrowth: fin.revGrowth, netIncome: fin.netIncome, niGrowth: fin.niGrowth, margin: fin.margin, fcf: fin.fcf, asOf: fin.asOf, ...finNote(fin) } : null,
      news: cn ? cn.score : null, pick: pick(r), rank: rows.indexOf(r) + 1, plan: inPlan.has(r.s), veto: r.veto || null, held: held.has(r.s),
    };
  });
  const inflow = rows.filter(r => r.a.flow.net20 > 0).length;
  st.flow = { inflow, total: rows.length, net20: Math.round(rows.reduce((a, r) => a + r.a.flow.net20, 0)), cmfPos: rows.filter(r => r.a.flow.cmf > 0).length, uptrend: rows.filter(pick).length };
  st.open = open;
  st.lastRun = now;
  st.errors = errors;
  st.closed = st.closed.slice(0, 100);
  st.log = st.log.slice(-200);
}

let running = false;
export async function runStocks({ only = null, source = 'schedule' } = {}) {
  if (running) return null;
  running = true;
  try {
    const now = Date.now();
    const S = (await loadStocks({ fresh: true })) || freshStocks(now);
    const ids = only ? [only] : Object.keys(MARKETS);
    const budgetEnd = now + 200_000;
    for (const id of ids) {
      const st = S.markets[id];
      try { await runMarket(id, S, now, budgetEnd); st.lastError = null; }
      catch (e) { st.lastError = e.message; st.log.push({ t: Date.now(), type: 'ERR', s: '', msg: e.message }); }
    }
    S.lastRun = now; S.source = source;
    await saveStocks(S);
    return S;
  } finally { running = false; }
}

// What the panel receives (company news items are kept, the raw caches are not).
export function publicStocks(S) {
  if (!S) return null;
  const markets = {};
  for (const [id, st] of Object.entries(S.markets)) {
    const { fin, cnews, waitLogged, ...rest } = st;
    markets[id] = { ...rest, log: st.log.slice(-120), companyNews: Object.fromEntries(Object.entries(cnews).map(([s, v]) => [base(s), v.items])) };
  }
  return { ...S, markets, serverTime: Date.now() };
}
