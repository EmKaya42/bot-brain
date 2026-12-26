// The bot checks itself: after every check the books before and after it are compared, looking for anything that must never happen
// (24 Dec 2026, the user: "hatalar yapabiliyorsun hala, kusursuz çalışmanı istiyorum"). The rules say what must be true from the outside; they do
// not reuse the code that does the work, so a mistake there shows up here.
//   · a broken number (balance, a position's price or size): the whole check is thrown away and the state before it is kept (engine.js, store.js)
//   · everything below is only reported: on the panel, in the bot's log and in the server log. A false alarm can never stop the bot.
import { CONFIG as C } from './config.js';
import { ek } from './yazi.js';
import { LAB } from './lab.js';

const DAY = 864e5, MIN = 6e4;
const byId = list => new Map((list || []).map(p => [p.id, p]));
const sum = (list, f) => list.reduce((a, x) => a + f(x), 0);
const usd = v => `${v < 0 ? '-' : ''}$${Math.abs(v).toFixed(2)}`;
const twice = list => list.length - new Set(list.map(p => p.coin)).size;

// a = the state before the check, b = after it. info: { prices, news } of this check. Returns the problems found, in words.
export function auditMain(a, b, now, { prices = null, news = null } = {}) {
  const out = [], bad = msg => out.push(msg), A = byId(a.positions), Z = byId(b.positions), done = byId(b.closed), old = byId(a.closed);
  const fresh = b.closed.filter(c => !old.has(c.id)), whole = !b.lastError;   // whole: the check ran to its end
  // 1. money: the balance only changes by what was closed and by the basket
  const booked = sum([...b.positions, ...fresh], p => (p.realized || 0) - (A.get(p.id)?.realized || 0)), net = (b.basket?.net || 0) - (a.basket?.net || 0);
  const gap = b.balance - a.balance - booked - net;
  if (Math.abs(gap) > 0.001) bad(`bakiyede açıklanamayan ${usd(gap)}`);
  const held = Object.values(b.basket?.pos || {}), worth = b.balance + sum(b.positions, p => p.upnl || 0) + sum(held, x => x.q * (x.m - x.e));
  if (whole && Math.abs(worth - b.equity) > 0.02) bad(`sermaye toplamı tutmuyor (${usd(b.equity)}, olması gereken ${usd(worth)})`);
  if (whole && a.equity && Math.abs(b.equity / a.equity - 1) > 0.06) bad(`sermaye tek kontrolde %${((b.equity / a.equity - 1) * 100).toFixed(1)} değişti`);
  // 2. nothing disappears and nothing old changes
  for (const p of a.positions) if (!Z.has(p.id) && !done.has(p.id)) bad(`${p.coin} pozisyonu kayıtsız kayboldu`);
  for (const c of a.closed.slice(0, 50)) { const x = done.get(c.id); if (!x || x.pnl !== c.pnl || x.R !== c.R) bad(`eski işlem değişti: ${c.id}`); }
  if (b.closed.length !== done.size) bad('aynı işlem iki kez kayıtlı');
  // 3. open positions
  if (b.positions.length > C.MAX_OPEN) bad(`${b.positions.length} açık pozisyon (sınır ${C.MAX_OPEN})`);
  if (twice(b.positions)) bad('aynı coinde iki pozisyon');
  for (const p of b.positions) {
    const d = p.dir === 'LONG' ? 1 : -1, was = A.get(p.id), room = d * (p.entry - p.sl);   // room: how far the stop lies behind the entry
    if (!was) {
      const risk = p.r * p.qty0 / b.equity;
      if (C.NO_LONG && d > 0) bad(`${p.coin}: LONG açıldı`);
      if (C.TOP_VOL && !(p.vrank < C.TOP_VOL)) bad(`${p.coin}: en çok işlem gören ${C.TOP_VOL} coin arasında değil (${p.vrank})`);
      if (risk > C.RISK * 1.03) bad(`${p.coin}: risk %${(risk * 100).toFixed(4)} (sınır %${(C.RISK * 100).toFixed(4)})`);
      if (p.notional > b.equity * C.MAX_LEV * 1.03) bad(`${p.coin}: pozisyon çok büyük (${usd(p.notional)})`);
    } else if (d * (p.sl - was.sl) < -1e-9 * p.entry) bad(`${p.coin}: stop geriye çekildi`);
    if (p.be ? room > 0 : !(room > 0 && room <= p.r * 1.001)) bad(`${p.coin}: stop yanlış yerde (${p.sl})`);
    if (!(p.qty > 0) || p.qty > p.qty0 * 1.000001) bad(`${p.coin}: miktar yanlış (${p.qty})`);
    if (!(p.tp > 0 && d * (p.tp - p.entry) > 0)) bad(`${p.coin}: hedef yanlış yerde (${p.tp})`);
    if (!(p.atrS > 0)) bad(`${p.coin}: iz süren stopun mesafesi yok (${p.atrS})`);
    if (p.miss) continue;                                                        // no price at the moment (lib/lab.js: noPrice)
    if (whole && now - p.lastCheck > 45 * MIN) bad(`${p.coin}: stop ${Math.round((now - p.lastCheck) / MIN)} dakikadır kontrol edilemiyor`);
    else if (whole && d * (p.mark - p.sl) < -p.r) bad(`${p.coin}: fiyat stopu çoktan geçmiş`);
  }
  for (const c of fresh) {
    if (c.R < -1.5) bad(`${c.coin}: zarar stoptan büyük (${c.R}R)`);
    if (c.closedAt < c.openedAt || c.closedAt > now + 10 * MIN) bad(`${c.coin}: kapanış zamanı yanlış`);
  }
  // a bot running wild loses its money in fees, one correct trade after the other: more than any of the 43 past periods had (at most 9 entries a day
  // in one coin, 215 in all, and 2.6 times the account open at once)
  const today = [...b.positions, ...b.closed].filter(p => now - p.openedAt < DAY), per = {}; for (const p of today) per[p.coin] = (per[p.coin] || 0) + 1;
  for (const [c, n] of Object.entries(per)) if (n > 12) bad(`${c}: 24 saatte ${n} giriş`);
  if (today.length >= 200) bad(`24 saatte ${today.length} giriş`);
  const open = sum(b.positions, p => p.qty * p.mark) / b.equity;
  if (open > C.MAX_LEV * 1.03) bad(`açık pozisyonların toplamı sermayenin %${Math.round(open * 100)}${ek(Math.round(open * 100))} (sınır %${C.MAX_LEV * 100})`);
  // 4. the basket: both sides equal and within their share when set (without a coin that has no price at the moment), and set every day
  if (C.BASKET && b.basket) {
    const set = held.filter(x => !x.miss), L = sum(set, x => Math.max(0, x.q * x.ref)), S = sum(set, x => Math.max(0, -x.q * x.ref)), side = C.BASKET.share / 2 * b.equity;
    if (b.basket.day !== a.basket?.day) {
      if (Math.max(L, S) > side * 1.08) bad(`sepet çok büyük (LONG ${usd(L)}, SHORT ${usd(S)}, sınır ${usd(side)})`);
      if (Math.abs(L - S) > side * 0.12) bad(`sepet dengesiz (LONG ${usd(L)}, SHORT ${usd(S)})`);
      // four of the five daily lists are the same as the day before: in 1,012 past days at most 36% of the basket's size changed hands. More than half means
      // that the old lists came out differently: wrong candles or a mistake in the ranking. A basket that grew or shrank (settings, account) trades that too
      const grew = Math.abs(b.basket.half?.usd - a.basket?.half?.usd) || 0, turn = (b.basket.turn - a.basket?.turn) / b.equity, next = a.basket?.day && b.basket.day - a.basket.day === DAY && b.basket.rule === a.basket.rule && b.basket.half?.f === a.basket.half?.f;
      if (next && turn > C.BASKET.share / 2 + grew / b.equity) bad(`sepet bir günde çok değişti (sermayenin %${Math.round(turn * 100)}${ek(Math.round(turn * 100))} alınıp satıldı)`);
    } else {   // between two settings a coin can only leave (emergency stop, no price)
      for (const [c, x] of Object.entries(b.basket.pos)) if (x.q !== a.basket.pos[c]?.q) bad(`sepet gün ortasında değişti (${c})`);
      if (now % DAY > 8 * 36e5 && b.basket.day < Math.floor(now / DAY) * DAY - DAY) bad('sepet bugün hâlâ ayarlanamadı');
      // what the limit orders of the day's setting changed afterwards (Research 103: in 1,005 nights never more than 0.07% of the account)
      const saved = a.basket.wait && !b.basket.wait ? b.basket.hist.at(-1)[7] : 0; if (Math.abs(saved) > 0.005 * b.equity) bad(`sepetin limit emirleri hesabı çok değiştirdi (${usd(saved)})`);
    }
  }
  // 5. the lab's books
  for (const v of LAB) {
    const x = a.lab?.books?.[v.id], y = b.lab?.books?.[v.id]; if (!x || !y) continue;
    const n = y.n - x.n, key = p => p.coin + p.openedAt, had = new Map(x.positions.map(p => [key(p), p.realized || 0]));
    if (n <= y.closed.length) {        // the closed trades are kept with their result in cents
      const diff = y.balance - x.balance - sum(y.closed.slice(0, n), c => c.pnl - (had.get(key(c)) || 0)) - sum(y.positions, p => (p.realized || 0) - (had.get(key(p)) || 0));
      if (Math.abs(diff) > 0.006 * n + 0.001) bad(`laboratuvar ${v.id}: bakiyede açıklanamayan ${usd(diff)}`);
    }
    if (y.positions.length > Math.max(v.maxOpen || C.LAB_MAX_OPEN, x.positions.length)) bad(`laboratuvar ${v.id}: ${y.positions.length} açık pozisyon`);
    if (twice(y.positions)) bad(`laboratuvar ${v.id}: aynı coinde iki pozisyon`);
  }
  // 6. the data and the clock
  const wait = Math.round((now - a.lastTick) / MIN), list = b.universe?.coins || [];
  if (a.lastTick && wait > 50) bad(`önceki kontrol ${wait} dakika önceydi`);
  if (wait < 0) bad('saat geri gitti');
  if (prices && list.length && list.filter(c => !(prices[c] > 0)).length > list.length * 0.1) bad('coinlerin onda birinden fazlasının fiyatı yok');
  const read = Math.min(b.scan?.fresh1, b.scan?.fresh4) / b.scan?.coins;       // the 1H and the 4H charts
  if (whole && read < 0.8) bad(`grafiklerin sadece %${Math.round(read * 100)}${ek(Math.round(read * 100))} güncel`);
  if (whole && b.scan?.lost > Math.max(2, b.scan.deep * 0.1)) bad(`${b.scan.lost} coinin 5 ya da 15 dakikalık grafiği okunamadı`);
  if (news && !news.length) bad('hiç haber okunamadı');
  for (const [k, name] of [['taker', 'alıcı/satıcı'], ['funding', 'fonlama']]) { const n = b.flowGap?.[k]?.length; if (n >= 3) bad(`para akışı: ${name} verisi art arda ${n} coin için gelmedi`); }
  if (b.writes?.n > 1700) bad(`bu ay ${b.writes.n} kayıt yazıldı (ücretsiz sınır 2.000)`);
  return out;
}

// The options books (lib/optbook.js). rules = its OPT.
export function auditOpt(a, b, now, rules) {
  const out = [], bad = msg => out.push(msg), hours = t => Math.round((now - t) / 36e5);
  for (const [id, y] of Object.entries(b.books)) {
    const x = a.books?.[id], R = rules.books[id]; if (!x || !R) continue;
    const had = new Set(x.closed.map(p => p.id)), fresh = y.closed.filter(p => !had.has(p.id)), left = new Set([...y.open, ...y.closed].map(p => p.id));
    const gap = y.eq - x.eq - sum(fresh, p => p.pnl);
    if (Math.abs(gap) > 0.006 * fresh.length + 0.001) bad(`${id}: defterde açıklanamayan ${usd(gap)}`);
    for (const p of x.open) if (!left.has(p.id)) bad(`${id}: ${p.ccy} pozisyonu kayıtsız kayboldu`);
    if (R.kind === 'condor' && new Set(y.open.map(p => p.ccy)).size < y.open.length) bad(`${id}: aynı coinde iki pozisyon`);
    for (const p of y.open) {
      if (!x.open.some(q => q.id === p.id) && !(p.maxLoss > 0 && p.maxLoss <= 2.1 * R.risk * y.eq)) bad(`${id}: ${p.ccy} en çok zarar ${usd(p.maxLoss)}, sınırın dışında`);
      if (now - p.ex > 3 * 36e5) bad(`${id}: ${p.ccy} vadesi ${hours(p.ex)} saat önce doldu, uzlaşma fiyatı bulunamadı`);
    }
    for (const p of fresh) if (-p.pnl > p.maxLoss + p.fees + 0.02) bad(`${id}: ${p.ccy} zarar ${usd(p.pnl)}, en çok ${usd(p.maxLoss)} olabilirdi`);
  }
  for (const c of rules.coins) { const t = b.dataAt?.[c] || a.audit?.since; if (t && now - t > 2 * 36e5) bad(`${c} opsiyon fiyatları ${hours(t)} saattir alınamıyor`); }
  return out;
}

// One market of the stock panel (lib/stocks/engine.js): x = its state before the check, y = after it.
export function auditMarket(x, y, now, { top }) {
  const out = [], bad = msg => out.push(msg), key = p => p.s + (p.t0 || p.t), money = v => `${v < 0 ? '-' : ''}${y.sym || ''}${Math.abs(v).toFixed(2)}`;
  const had = new Map(x.positions.map(p => [key(p), p])), old = new Set(x.closed.map(c => c.s + c.t1)), sold = y.closed.filter(c => !old.has(c.s + c.t1)), left = new Set([...y.positions, ...sold].map(key));
  const bought = y.positions.filter(p => !had.has(key(p))), paid = sum([...y.positions, ...sold], p => (p.div || 0) - (had.get(key(p))?.div || 0));
  const gap = y.cash - x.cash - paid - sum(sold, c => c.pnl - (c.div || 0) + (had.get(key(c))?.cost || 0)) + sum(bought, p => p.cost);
  if (Math.abs(gap) > 0.011 * (sold.length + bought.length) + 0.002) bad(`nakitte açıklanamayan ${money(gap)}`);
  if (y.cash < -0.01) bad(`nakit eksiye düştü (${money(y.cash)})`);
  for (const p of x.positions) if (!left.has(key(p))) bad(`${p.b} kayıtsız kayboldu`);
  if (new Set(y.positions.map(p => p.s)).size < y.positions.length) bad('aynı hisse iki kez alındı');
  if (y.positions.length > Math.max(top, x.positions.length)) bad(`${y.positions.length} hisse var (sınır ${top})`);
  const worth = y.cash + sum(y.positions, p => p.qty * p.mark);
  if (!y.lastError && Math.abs(worth - y.equity) > 0.02) bad(`sermaye toplamı tutmuyor (${money(y.equity)}, olması gereken ${money(worth)})`);
  for (const p of y.positions) {
    const q = had.get(key(p)); if (!q?.mark || !p.mark) continue;
    const r = p.qty * p.mark / (q.qty * q.mark);
    if (r > 1.45 || r < 0.69) bad(`${p.b}: değeri iki kontrol arasında %${((r - 1) * 100).toFixed(0)} değişti (kaydedilmemiş bölünme olabilir)`);
    if (p.qty !== q.qty && Math.abs(p.qty * p.entry / (q.qty * q.entry) - 1) > 0.001) bad(`${p.b}: adet ve alış fiyatı birbirini tutmuyor`);
  }
  for (const p of y.positions) if (p.miss > 5 && now - (p.seen || p.t) > 2 * DAY) bad(`${p.b}: ${Math.round((now - (p.seen || p.t)) / DAY)} gündür fiyatı alınamıyor`);
  if (y.nextRebal && now - y.nextRebal > 10 * DAY) bad(`hisse seçimi ${Math.round((now - y.nextRebal) / DAY)} gün gecikti`);
  if (!y.lastError && y.gaps?.length > 2) bad(`${y.gaps.length} hissenin fiyatı alınamadı`);      // with an error the list is the one of an earlier check
  return out;
}

// Money flow that is not known counts as "no sign" in the entry rule. OKX's statistics do not know a few coins (24 Dec 2026: 6 of 558), so one missing
// answer is normal; when it is missing for several different coins in a row the source is down, and somebody has to hear about it.
export function noteFlow(st, fl) {
  const g = (st.flowGap = st.flowGap || { taker: [], funding: [] });
  for (const k of Object.keys(g)) if (fl[k] != null) g[k] = []; else if (!g[k].includes(fl.coin)) g[k] = [...g[k], fl.coin].slice(-20);
}

// Keeps the result in st.audit: { since, n: checks looked at, t: time of the last one, now: problems of the last check, list: [[time, problem]] the last 30 }.
// Returns the problems that were not there at the check before (for the log).
export function keepAudit(st, found, now) {
  const u = (st.audit = st.audit || { since: now, n: 0, list: [] }), key = x => x.replace(/[-\d.,]+/g, '#'), was = new Set((u.now || []).map(key));
  const fresh = found.filter(x => !was.has(key(x)));
  u.n++; u.t = now; u.now = found.slice(0, 20);
  u.list = [...u.list, ...fresh.map(x => [now, x])].slice(-30);
  return fresh;
}
