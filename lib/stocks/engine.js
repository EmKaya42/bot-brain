// Stock panel engine: Borsa İstanbul (20,000 TL) and US stocks ($300), paper trading only, long only.
// Each check: daily charts of the whole list, money flow, company financials, news, market regime,
// then (while the market is open) the rotation chosen by backtest: hold the strongest uptrend stocks
// with money flowing in, equal weight, re-chosen every month (US) or every 3 months (BIST).
import { MARKETS, ROTATION } from './config.js';
import { analyze, regime } from './analysis.js';
import { chart, dayChg, pool, financials, googleNews, yahooHeadlines } from './data.js';
import { mend, follow, refsOf } from './shares.js';
import { sentiment, tagStocks, companyQuery, newsScore, base } from './news.js';
import { loadStocks, saveStocks } from './store.js';
import { auditMarket, keepAudit } from '../denetim.js';

const DAY = 864e5;
export const RULE_V = 2;       // bump when the selection rule changes (logged once, panel refreshed once)
const FIN_TTL = 7 * DAY, CNEWS_TTL = 6 * 3.6e6;
const NEWS_VETO = -2;          // skip a pick whose company news scores this low
const REBAL_WAIT = 3 * DAY;    // a due selection waits this long for missing data, then it is made with what there is
const CHECK_MS = 180_000;      // from then on a check asks nothing new (runStocks)
const GONE = { days: 7, checks: 12 };   // a held stock that alone has no price for this long has left the exchange: closed at its last price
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
const clocks = {};
function local(tz, now) {
  const F = (clocks[tz] ||= new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }));
  const p = Object.fromEntries(F.formatToParts(new Date(now)).map(x => [x.type, x.value]));
  return { wd: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday), min: +p.hour * 60 + +p.minute, date: `${p.year}-${p.month}-${p.day}` };
}
export function marketOpen(M, now, idxChart) {
  const l = local(M.tz, now);
  const inHours = l.wd >= 1 && l.wd <= 5 && l.min >= M.open[0] * 60 + M.open[1] + 5 && l.min < M.close[0] * 60 + M.close[1] - 5;
  // holidays: the index has not printed a price in the last hour
  return inHours && now - idxChart.time < 3.6e6;
}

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

async function runMarket(id, S, now, until) {
  const M = MARKETS[id], R = ROTATION[id], st = S.markets[id];
  const log = (type, s, msg) => st.log.push({ t: Date.now(), type, s, msg });
  const errors = [];

  // 1. daily charts of the list, the index and the exchange rate
  const syms = [...M.universe, M.index, ...(M.fx ? [M.fx] : [])];
  const res = await pool(syms, 6, s => chart(s, '2y'), until);
  // an answer cut short says as little as none: all of these have been traded for years (of the exchange rate only the price is read)
  const C = Object.fromEntries(syms.map((s, i) => [s, res[i]])), missing = () => syms.filter(s => !C[s] || C[s].error || !(C[s].k?.length > (s === M.fx ? 0 : 210)));
  if (missing().length) {                        // one more try for the ones that failed
    const again = missing(); await new Promise(r => setTimeout(r, 1500));
    (await pool(again, 4, s => chart(s, '2y'), until)).forEach((c, i) => { C[again[i]] = c; });
  }
  const bad = missing(); for (const s of bad) C[s] = null;
  for (const s of M.universe) if (C[s]?.k?.length) C[s].k = mend(C[s].k, C[s].splits, M.jump);
  if (bad.length) errors.push(`${bad.length} grafik alınamadı (${bad.slice(0, 4).map(base).join(', ')})`);
  const idxC = C[M.index]?.k?.length ? C[M.index] : null;
  if (!idxC) throw new Error(`${M.index} endeks verisi alınamadı`);
  const open = marketOpen(M, now, idxC);
  // decisions use finished days only: until the market has closed, today's candle is still forming (also in the minutes in which nothing is traded here)
  const l = local(M.tz, now), forming = l.min < M.close[0] * 60 + M.close[1];
  const closed = k => (forming && k.length && local(M.tz, k.at(-1).t).date === l.date ? k.slice(0, -1) : k);
  const idxK = closed(idxC.k);
  const reg = regime(idxK);
  st.regime = { on: reg.on, px: idxC.price, s200: reg.s200, s50: reg.s50, chg: dayChg(idxC), r20: idxK.length > 21 ? idxK.at(-1).c / idxK.at(-21).c - 1 : null };
  if (st.idx0 == null) st.idx0 = idxC.price;
  if (M.fx && C[M.fx]?.price) { st.fx = C[M.fx].price; if (st.fx0 == null) st.fx0 = st.fx; }

  // 2. chart + money-flow analysis of each stock
  const rows = [];
  for (const s of M.universe) {
    const c = C[s]; if (!c || c.error || !c.k?.length) continue;
    const a = analyze(closed(c.k), idxK); if (!a) continue;
    // a daily change this big that is not a listed split: the chart is not to be trusted for a purchase
    a.broken = c.k.slice(-130).some((x, i, v) => i > 0 && Math.abs(Math.log(x.c / v[i - 1].c)) > 0.45);
    rows.push({ s, b: base(s), name: c.name, px: c.price, chg: dayChg(c), a });
  }
  // the selection rule, tested in scripts/stock-backtest.mjs: the most gained against the index in six months, for some markets only with money flowing in
  const pick = r => R.pick === 'any' || r.a.flow.cmf > 0 || r.a.flow.obv > 0, gain = r => r.a.rs ?? -9;
  rows.sort((x, y) => gain(y) - gain(x));
  st.rule = R;
  // the live price and the last candle's close are the same number when all is well; if not, one of them is wrong or on the scale before a split,
  // and nothing is bought, sold or revalued on it
  const priceOf = s => { const c = C[s], l = c?.k?.at(-1); return l && Math.abs(Math.log(c.price / l.c)) < 0.03 && Math.abs(Math.log(l.c / l.o)) < (M.jump || 0.5) ? c.price : null; };
  // and nothing is bought or sold at a price that is not from today's trading: a halted stock, or an old copy of its chart
  const dealt = s => (!open || local(M.tz, C[s]?.time || 0).date === l.date ? priceOf(s) : null);
  // many charts missing at once: Yahoo does not answer, that says nothing about a single stock
  const alone = bad.length <= M.universe.length * 0.05;
  for (const p of st.positions) {
    if (priceOf(p.s)) { p.seen = now; p.miss = 0; p.lost = null; } else { p.miss = (p.miss || 0) + 1; if (alone) { p.lost ||= [now, 0]; p.lost[1]++; } }
    const c = C[p.s]; if (!c?.k?.length) continue;
    const { split, cash, divs } = follow(p, c, closed(c.k), now, M.divTax);
    if (split !== 1) log('SPLIT', p.b, `bölünme / bedelsiz: 1 hisse → ${+split.toFixed(4)} hisse · artık ${+p.qty.toFixed(4)} adet, alış fiyatı ${f(p.entry)} · toplam değer değişmedi`);
    if (cash) { st.cash += cash; log('DIV', p.b, `temettü: hisse başına ${M.sym}${+divs.reduce((a, d) => a + d.amount, 0).toFixed(4)} · vergi düşülünce +${M.sym}${f(cash)} nakde eklendi`); }
  }

  // 3. company financials (cash, debt, revenue, profit), refreshed weekly, a few per check
  const held = new Set(st.positions.map(p => p.s));
  const finDue = [...new Set([...held, ...rows.map(r => r.s)])].filter(s => !st.fin[s] || now - st.fin[s].t > FIN_TTL).slice(0, 14);
  const fr = await pool(finDue, 4, s => financials(s), until);
  finDue.forEach((s, i) => { if (!fr[i]?.error) st.fin[s] = { ...fr[i], t: now }; });

  // 4. news: market headlines + company headlines for holdings and the leading candidates
  const allSyms = M.universe;
  const mk = [];
  const nres = await pool(M.news, 3, q => googleNews(q, M.lang), until);
  nres.forEach(r => Array.isArray(r) && mk.push(...r));
  if (id === 'us' && Date.now() < until) { try { mk.push(...await yahooHeadlines(M.universe.slice(0, 20))); } catch {} }
  const leaders = rows.filter(pick).slice(0, R.top + 4).map(r => r.s);
  const cDue = [...new Set([...held, ...leaders])].filter(s => !st.cnews[s] || now - st.cnews[s].t > CNEWS_TTL).slice(0, 12);
  const cr = await pool(cDue, 3, s => googleNews(companyQuery(s), M.lang), until);
  cDue.forEach((s, i) => {
    if (!Array.isArray(cr[i])) return;
    const items = cr[i].filter(a => now - a.t < 3 * DAY && tagStocks(a.title, [s]).length).slice(0, 8).map(a => ({ ...a, ...sentiment(a.title, true) }));
    st.cnews[s] = { t: now, score: newsScore(items, now), items: items.slice(0, 4) };
  });
  for (const s of Object.keys(st.cnews)) if (now - st.cnews[s].t > 3 * DAY) delete st.cnews[s];       // not among the leaders any more: its news is old
  const seen = new Set(), news = [];
  for (const a of mk.sort((x, y) => y.t - x.t)) {
    const k = a.title.slice(0, 80).toLowerCase(); if (seen.has(k) || now - a.t > 3 * DAY) continue; seen.add(k);
    const stocks = tagStocks(a.title, allSyms).map(base); news.push({ ...a, ...sentiment(a.title, stocks.length > 0), stocks });
  }
  for (const s of Object.keys(st.cnews)) for (const a of st.cnews[s].items) {
    const k = a.title.slice(0, 80).toLowerCase(); if (seen.has(k) || now - a.t > 3 * DAY) continue; seen.add(k);
    news.push({ ...a, stocks: [base(s)] });
  }
  news.sort((x, y) => y.t - x.t);
  const prevNews = new Set(st.news.map(a => a.title));
  for (const a of news.slice(0, 40)) if (!prevNews.has(a.title) && Math.abs(a.score) >= 2 && st.lastRun) log('NEWS', a.stocks.join(',') || M.short, `${a.score > 0 ? '+' : ''}${a.score} · ${a.title.slice(0, 120)}`);
  st.news = news.slice(0, 40);
  st.newsMood = newsScore(news.filter(a => !a.stocks.length).slice(0, 30), now);

  // 5. this period's picks: the first ones on the list, leaving out impossible charts and bad company news
  const good = [];
  for (const r of rows.filter(pick)) {
    const cn = st.cnews[r.s], no = r.a.broken ? 'grafiğinde açıklanamayan sıçrama var' : cn && cn.score <= NEWS_VETO ? `şirket haberleri olumsuz (${cn.score})` : null;
    if (!no) good.push(r.s); else if (good.length < R.top) r.veto = no;
  }
  const plan = good.slice(0, R.top), before = st.plan;
  st.plan = plan.map(base);
  if (st.ruleV !== RULE_V) {
    st.ruleV = RULE_V;
    log('SYS', '', `kural güncellendi: ${R.text} · endeks filtresi kapalı, zayıf piyasada da hisse tutulur${st.lastRebal ? '' : ` · piyasa açılınca alınacak: ${st.plan.join(', ')}`}`);
  }

  const sell = (p, px, why) => {
    const got = p.qty * px * (1 - M.fee), pnl = got + (p.div || 0) - p.cost; st.cash += got;
    st.closed.unshift({ s: p.s, b: p.b, qty: p.qty, entry: p.entry, exit: px, pnl: +pnl.toFixed(2), ret: +(pnl / p.cost).toFixed(4), ...(p.div ? { div: p.div } : {}), t0: p.t, t1: now, why });
    st.positions.splice(st.positions.indexOf(p), 1);
    log('SELL', p.b, `${f(p.qty, M.wholeShares ? 0 : 4)} adet @ ${f(px)} · ${pnl >= 0 ? '+' : ''}${M.sym}${f(pnl)} (${pct(pnl / p.cost)}) · ${why}`);
  };
  for (const p of [...st.positions]) if (p.lost && p.lost[1] >= GONE.checks && now - p.lost[0] > GONE.days * DAY) sell(p, p.mark || p.entry, `${GONE.days} gündür fiyatı yok, borsadan çıkmış olabilir · son fiyatından kapatıldı`);

  // 6. rebalance when due and the market is open (fills at the live price, fees included)
  const due = !st.lastRebal || now - st.lastRebal >= R.days * DAY;
  st.nextRebal = st.lastRebal ? st.lastRebal + R.days * DAY : null;
  // A selection made while a price is missing would sell a stock only because Yahoo did not answer, or leave its place empty for months: wait for the
  // next check, three days at the most. One chart in twenty may be missing, but not that of a held or a chosen stock (chosen now or at the last check).
  const gaps = [...new Set([...M.universe.filter(s => bad.includes(s)), ...[...st.positions.map(p => p.s), ...plan].filter(s => !dealt(s))])];
  const ready = gaps.length <= M.universe.length * 0.05 && !gaps.some(s => held.has(s) || plan.includes(s) || before.includes(base(s)));
  if (open && due && !ready) st.waitFrom = st.waitFrom || now;
  if (open && due && !ready && now - st.waitFrom < REBAL_WAIT) {
    log('SYS', '', `seçim zamanı geldi ama ${gaps.length} hissenin verisi eksik (${gaps.slice(0, 4).map(base).join(', ')}) · sonraki kontrolde yeniden denenecek`);
  } else if (open && due) {
    st.waitFrom = null;
    // still no price: a held stock cannot be sold now and keeps its place, one that is not held gives its place to the next on the list
    const stuck = st.positions.map(p => p.s).filter(s => !dealt(s)), keep = good.filter(s => dealt(s)).slice(0, R.top - stuck.length);
    for (const p of [...st.positions]) if (!keep.includes(p.s) && !stuck.includes(p.s)) sell(p, priceOf(p.s), 'yeni seçimde listeden çıktı');
    const eq = st.cash + st.positions.reduce((a, p) => a + p.qty * (priceOf(p.s) || p.mark || p.entry), 0);
    for (const s of keep) {
      if (st.positions.some(p => p.s === s)) continue;
      const px = priceOf(s), r = rows.find(x => x.s === s);
      let qty = Math.min(eq / R.top / px, st.cash / px / (1 + M.fee));
      qty = M.wholeShares ? Math.floor(qty) : Math.floor(qty * 1e4) / 1e4;
      if (qty <= 0) { log('SKIP', base(s), `fiyat (${f(px)}) payına düşen tutardan yüksek · alınamadı`); continue; }
      const cost = qty * px * (1 + M.fee); st.cash -= cost;
      const fin = finNote(st.fin[s]);
      const why = `6 ayda endekse göre ${pct(r.a.rs)} (sıra ${good.indexOf(s) + 1}/${R.top}) · ${r.a.why} · para akışı CMF ${f(r.a.flow.cmf)}${fin?.text ? ' · ' + fin.text : ''}`;
      st.positions.push({ s, b: base(s), name: r.name, qty, entry: px, cost, t: now, why, mark: px, ref: refsOf(closed(C[s].k)) });
      log('BUY', base(s), `${f(qty, M.wholeShares ? 0 : 4)} adet @ ${f(px)} · ${M.sym}${f(cost)} · ${why}`);
    }
    st.lastRebal = now; st.nextRebal = now + R.days * DAY;
    log('REBAL', '', `${R.days < 60 ? 'aylık' : '3 aylık'} seçim yapıldı · ${keep.map(base).join(', ') || 'uygun hisse yok'} · sonraki seçim ${new Date(st.nextRebal).toLocaleDateString('tr-TR')}`);
  } else if (!st.lastRebal && !st.waitLogged) {
    st.waitLogged = true;
    log('SYS', '', `ilk alımlar piyasa açılınca yapılacak (${M.open[0]}:${String(M.open[1]).padStart(2, '0')} ${M.tz === 'Europe/Istanbul' ? 'TSİ' : 'New York'}) · şimdiki seçim: ${st.plan.join(', ') || '—'}`);
  }

  // 7. mark to market, equity curve vs the index
  for (const p of st.positions) {
    const px = priceOf(p.s) || p.mark; p.mark = px;
    const pnl = p.qty * px * (1 - M.fee) + (p.div || 0) - p.cost;
    p.value = +(p.qty * px).toFixed(2); p.pnl = +pnl.toFixed(2); p.pnlPct = +(pnl / p.cost).toFixed(4);
    p.days = Math.floor((now - p.t) / DAY);
    p.cnews = st.cnews[p.s]?.score ?? null;
  }
  st.equity = +(st.cash + st.positions.reduce((a, p) => a + p.qty * p.mark, 0)).toFixed(2);
  st.idxRet = st.idx0 ? idxC.price / st.idx0 - 1 : 0;
  const last = st.curve.at(-1);
  if (!last || now - last[0] > 50 * 60_000) st.curve.push([now, st.equity, +(st.start * (1 + st.idxRet)).toFixed(2)]);
  st.curve = st.curve.slice(-1500);

  // 8. what the panel shows for every stock
  const inPlan = new Set(plan), own = new Set(st.positions.map(p => p.s));
  st.watch = rows.map(r => {
    const a = r.a, fin = st.fin[r.s], cn = st.cnews[r.s];
    return {
      s: r.b, name: r.name, px: r.px, chg: r.chg, score: a.score, tech: a.tech, mom: a.mom, mf: a.mf,
      setup: a.setup, why: a.why, outlook: outlook(a), trigger: a.trigger, dist: a.trigger ? a.trigger / a.px - 1 : null,
      s50: a.s50, s200: a.s200, rsi: a.rsi, rs: a.rs, r20: a.r20, r63: a.r63, r250: a.r250, fromHigh: a.fromHigh,
      flow: { cmf: +a.flow.cmf.toFixed(3), obv: +a.flow.obv.toFixed(3), net20: Math.round(a.flow.net20), net60: Math.round(a.flow.net60), vol: +a.flow.volRatio.toFixed(2) },
      fin: fin ? { cash: fin.cash, debt: fin.debt, netCash: fin.netCash, revenue: fin.revenue, revGrowth: fin.revGrowth, netIncome: fin.netIncome, niGrowth: fin.niGrowth, margin: fin.margin, fcf: fin.fcf, asOf: fin.asOf, ...finNote(fin) } : null,
      news: cn ? cn.score : null, pick: pick(r), rank: rows.indexOf(r) + 1, plan: inPlan.has(r.s), veto: r.veto || null, held: own.has(r.s),
    };
  });
  const inflow = rows.filter(r => r.a.flow.net20 > 0).length;
  st.flow = { inflow, total: rows.length, net20: Math.round(rows.reduce((a, r) => a + r.a.flow.net20, 0)), cmfPos: rows.filter(r => r.a.flow.cmf > 0).length, uptrend: rows.filter(pick).length };
  st.open = open;
  st.lastRun = now;
  st.errors = errors; st.gaps = gaps.map(base);
  st.closed = st.closed.slice(0, 100);
  st.log = st.log.slice(-200);
}

let running = false;
export async function runStocks({ only = null, source = 'schedule' } = {}) {
  if (running) return null;
  running = true;
  try {
    const now = Date.now();
    const S = (await loadStocks({ writer: true })) || freshStocks(now);
    const ids = only ? [only] : Object.keys(MARKETS);
    // The server cuts a check off after 300 seconds, and then nothing of it is kept. When Yahoo takes requests and does not answer (12 seconds each),
    // one market would use up all of that: so each has its share of CHECK_MS, and what the first one leaves over goes to the second.
    for (const [i, id] of ids.entries()) {
      const st = S.markets[id], before = structuredClone(st);
      try { await runMarket(id, S, now, now + CHECK_MS * (i + 1) / ids.length); st.lastError = null; }
      catch (e) { st.lastError = e.message; st.log.push({ t: Date.now(), type: 'ERR', s: '', msg: e.message }); }
      for (const x of keepAudit(st, auditMarket(before, st, now, { top: ROTATION[id].top }), now)) { console.error(`[denetim] ${id}: ${x}`); st.log.push({ t: Date.now(), type: 'ERR', s: '', msg: `kendi kendini denetleme: ${x}` }); }
    }
    S.lastRun = now; S.source = source;
    return (await saveStocks(S)).doc;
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
