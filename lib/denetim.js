// The bot checks itself: after every check the books before and after it are compared, looking for anything that must never happen
// (24 Dec 2026, the user: "hatalar yapabiliyorsun hala, kusursuz çalışmanı istiyorum"). The rules say what must be true from the outside; they do
// not reuse the code that does the work, so a mistake there shows up here.
//   · a broken number (balance, a position's price or size): the whole check is thrown away and the state before it is kept (engine.js, store.js)
//   · everything below is only reported: on the panel, in the bot's log and in the server log. A false alarm can never stop the bot.
import { CONFIG as C } from './config.js';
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
      if (risk > C.RISK * 1.03) bad(`${p.coin}: risk %${(risk * 100).toFixed(3)} (sınır %${(C.RISK * 100).toFixed(3)})`);
      if (p.notional > b.equity * C.MAX_LEV * 1.03) bad(`${p.coin}: pozisyon çok büyük (${usd(p.notional)})`);
      if (a.positions.some(q => q.coin === p.coin) && !fresh.some(c => c.coin === p.coin)) bad(`${p.coin}: açıkken yeniden açıldı`);
    } else if (d * (p.sl - was.sl) < -1e-9 * p.entry) bad(`${p.coin}: stop geriye çekildi`);
    if (p.be ? room > 0 : !(room > 0 && room <= p.r * 1.001)) bad(`${p.coin}: stop yanlış yerde (${p.sl})`);
    if (!(p.qty > 0) || p.qty > p.qty0 * 1.000001) bad(`${p.coin}: miktar yanlış (${p.qty})`);
    if (p.miss) continue;                                                        // no price at the moment (lib/lab.js: noPrice)
    if (whole && now - p.lastCheck > 45 * MIN) bad(`${p.coin}: stop ${Math.round((now - p.lastCheck) / MIN)} dakikadır kontrol edilemiyor`);
    else if (whole && d * (p.mark - p.sl) < -p.r) bad(`${p.coin}: fiyat stopu çoktan geçmiş`);
  }
  for (const c of fresh) {
    if (c.R < -1.5) bad(`${c.coin}: zarar stoptan büyük (${c.R}R)`);
    if (c.closedAt < c.openedAt || c.closedAt > now + 10 * MIN) bad(`${c.coin}: kapanış zamanı yanlış`);
  }
  // 4. the basket: both sides equal and within their share when set, and set every day
  if (C.BASKET && b.basket) {
    const L = sum(held, x => Math.max(0, x.q * x.ref)), S = sum(held, x => Math.max(0, -x.q * x.ref)), side = C.BASKET.share / 2 * b.equity;
    if (b.basket.day !== a.basket?.day) {
      if (Math.max(L, S) > side * 1.08) bad(`sepet çok büyük (LONG ${usd(L)}, SHORT ${usd(S)}, sınır ${usd(side)})`);
      if (Math.abs(L - S) > side * 0.12) bad(`sepet dengesiz (LONG ${usd(L)}, SHORT ${usd(S)})`);
    } else if (now % DAY > 8 * 36e5 && b.basket.day < Math.floor(now / DAY) * DAY - DAY) bad('sepet bugün hâlâ ayarlanamadı');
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
  if (whole && b.scan?.coins && b.scan.fresh1 < b.scan.coins * 0.8) bad(`grafiklerin sadece %${Math.round(b.scan.fresh1 / b.scan.coins * 100)}'i güncel`);
  if (news && !news.length) bad('hiç haber okunamadı');
  if (b.writes?.n > 1700) bad(`bu ay ${b.writes.n} kayıt yazıldı (ücretsiz sınır 2.000)`);
  return out;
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
