// Is the live bot healthy? Looked at from outside. The bot checks its own books after every check (lib/denetim.js); this script looks at what it cannot
// see itself: whether it runs at all, whether the panel shows its newest check, whether it runs with this repository's settings, what happened to the
// account between two saved answers, the free limits, and whether one of the thresholds that need a decision has been reached.
// Save the answers (Vercel MCP web_fetch_vercel_url) of /api/state?tick=0&r=<n>, /api/stocks?r=<n>, /api/turev?t=defter&r=<n>, /api/pumpbot?r=<n> and of any
// page, then:
//   node scripts/saglik.mjs <file> [<file> …] [lab.html=<etag of the live page> …]
// Several saved states (and records of the pump bot) may be given: neighbours in time are compared (nothing may disappear, every change of the balance has a trade behind it).
// Exit code 1 when something is wrong. "Not there" counts as wrong too: a field that vanished must not look like a passed check.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { CONFIG as C } from '../lib/config.js';
import { LAB } from '../lib/lab.js';
import { ROTATION } from '../lib/stocks/config.js';

const MIN = 6e4, HOUR = 36e5, DAY = 864e5, PUBLIC = join(import.meta.dirname, '../public');
const sum = (l, f) => l.reduce((a, x) => a + f(x), 0), at = t => t ? new Date(t).toISOString().slice(5, 16).replace('T', ' ') : '?';
const same = (a, b) => { const f = x => JSON.stringify(x, (_, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v); return f(a) === f(b); };
const usd = v => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)} $`;
// the pump bot's settings are written in Python: 45 * 60 is 2,700
const PY = readFileSync(join(import.meta.dirname, '../pumpbot/config.py'), 'utf8');
export const py = k => { const m = PY.match(new RegExp(`^${k} = (-?[\\d.]+(?: \\* [\\d.]+)*)`, 'm')); if (!m) throw new Error('pumpbot/config.py: ' + k); return m[1].split('*').reduce((a, x) => a * x, 1); };

// Thresholds that need a decision; take a line out when it has been decided (NOTLAR.md, CLAUDE.md "Laboratuvardan ana bota terfi").
const LOOK = { dc60: 30 };                                                   // the others are decided: past data (Research 99, 101, 102), `genis`, `w20` and `short5` on 30 Dec 2026
const DATES = [[Date.UTC(2027, 0, 21, 12), 'TCMB kararı: lib/derivs.js TCMB_RATE'], [Date.UTC(2027, 1, 20), 'şimdiki kuralların ilk 55 günü doldu (26 Ara – 19 Şub): sonucu geçmişle karşılaştır (CLAUDE.md, Bekleyen işler)'],
  [Date.UTC(2027, 5, 1), 'kalabalığın tersi (Araştırma 59), üçüncü dilimler (67, 69), 71c, 30 coinlik liste ve daha küçük sinyal payı (102, eşit oynaklıkta), küçük BTC LONG (111) yeni veriyle yeniden bakılabilir']];

// The newest answer decides what time it is: { kind, name, data, now, src }
export function open(name, text) {
  let head = {}, data = text;
  const page = t => /^\s*<!doctype html/i.test(t);
  if (!page(text)) {
    data = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    if (typeof data.text === 'string') { head = data.headers || {}; if (data.status !== 200) return { kind: 'fail', name, why: `HTTP ${data.status}` }; data = page(data.text) ? data.text : JSON.parse(data.text); }
  }
  const sent = Date.parse(head.date || '') || null;
  if (typeof data === 'string') return { kind: 'page', name: /filename="([^"]+)"/.exec(head['content-disposition'] || '')?.[1] || 'index.html', data, now: sent };
  if (data.error) return { kind: 'fail', name, why: data.error };
  const kind = data.markets ? 'stocks' : data.t === 'defter' ? 'options' : data.lab && data.positions ? 'state' : data.page && 'st' in data ? 'pump' : null;
  if (!kind) throw new Error(`${name}: ne olduğu anlaşılmadı (${Object.keys(data).slice(0, 6)})`);
  return { kind, name, data, now: data.serverTime || data.at || data.now || sent, src: head['x-kayit'] };
}

// The main bot, newest state
function main(s, now, { ok, note, look }) {
  const late = Math.round((now - s.lastTick) / MIN), held = Object.entries(s.basket?.pos || {});
  ok(late <= 35, `bot ${late} dakikadır kontrol yapmadı (son ${at(s.lastTick)} UTC)`);
  ok(s.lastError === null, `son kontrolde hata: ${s.lastError}`);
  const behind = Math.floor(s.lastTick % (15 * MIN) / MIN); if (behind > 8) note(`kontroller mum kapanışından ${behind} dakika sonra geliyor (25 Ara'dan beri 4'tü): Vercel gecikmeyi değiştirmiş, Araştırma 86'ya bak`);
  ok(s.audit?.t === s.lastTick, 'bot son kontrolde kendini denetlemedi');
  for (const x of s.audit?.now || []) ok(false, 'botun kendi denetimi: ' + x);
  // it runs with the settings of this repository
  const want = { risk: C.RISK, maxOpen: C.MAX_OPEN, minAgree: C.MIN_AGREE, noLong: !!C.NO_LONG, topVol: C.TOP_VOL || null, gb: C.GIVEBACK, strat: { ...C.STRAT, ...C.MAIN_S }, basket: C.BASKET ? { share: C.BASKET.share, n: C.BASKET.n, stop: C.BASKET.stop, flow: C.BASKET.flow || null, rest: C.BASKET.rest || 0 } : null };
  for (const [k, v] of Object.entries(want)) ok(same(s.config?.[k], v), `canlı ayar ${k} repodakinden farklı: ${JSON.stringify(s.config?.[k])}`);
  // money and positions
  const worth = s.balance + sum(s.positions, p => p.upnl || 0) + sum(held, ([, x]) => x.q * (x.m - x.e));
  ok(Math.abs(worth - s.equity) <= 0.02, `sermaye ${usd(s.equity)} yazıyor, bakiye ve açık sonuçlar ${usd(worth)} ediyor`);
  ok(s.positions.length <= C.MAX_OPEN, `${s.positions.length} açık pozisyon (sınır ${C.MAX_OPEN})`);
  ok(new Set(s.positions.map(p => p.coin)).size === s.positions.length, 'aynı coinde iki pozisyon');
  for (const p of s.positions) {
    const d = p.dir === 'LONG' ? 1 : -1, room = d * (p.entry - p.sl), eq = (s.curve.findLast(x => x[0] <= p.openedAt) || s.curve[0])[1];
    ok(!(C.NO_LONG && d > 0), `${p.coin}: LONG açık`);
    ok(p.be ? room <= 0 : room > 0, `${p.coin}: stop yanlış yerde`);
    ok(p.r * p.qty0 <= C.RISK * 1.05 * eq || p.openedAt < s.gbReset, `${p.coin}: risk %${(p.r * p.qty0 / eq * 100).toFixed(4)} (sınır %${(C.RISK * 100).toFixed(4)})`);   // gbReset: the last change of the size; older positions keep theirs
    ok(p.miss || s.lastTick - p.lastCheck <= 45 * MIN, `${p.coin}: stop ${Math.round((s.lastTick - p.lastCheck) / MIN)} dakikadır bakılamıyor`);
  }
  const last = s.closed.slice(0, C.EQ_FILTER.n), cold = last.length === C.EQ_FILTER.n && sum(last, c => c.R) < 0;
  ok(!!s.cold === cold && s.maxNow === (cold ? C.EQ_FILTER.open : C.MAX_OPEN), `son ${C.EQ_FILTER.n} işlemin toplamı ${sum(last, c => c.R).toFixed(1)}R, ama en fazla ${s.maxNow} pozisyon`);
  ok(s.soft === (s.pauseUntil > s.lastTick ? C.GIVEBACK.risk : 1), `koruma ${at(s.pauseUntil)} bitiyor, ama büyüklük çarpanı ${s.soft}`);
  // the basket is set at the first check of every UTC day
  if (C.BASKET) {
    const b = s.basket, day = Math.floor(now / DAY) * DAY - DAY, L = sum(held, ([, x]) => Math.max(0, x.q * x.ref)), S = sum(held, ([, x]) => Math.max(0, -x.q * x.ref)), side = C.BASKET.share / 2 * s.equity;
    ok(b && (b.day >= day || now % DAY < 45 * MIN), `sepet bugün ayarlanmadı (son gün ${at(b?.day).slice(0, 5)})`);
    ok(Math.max(L, S) <= side * 1.15, `sepetin bir tarafı ${Math.max(L, S).toFixed(0)} $ (sınır ${side.toFixed(0)} $)`);
    if (held.length && Math.abs(L - S) > 0.2 * Math.max(L, S)) note(`sepet dengesiz: LONG ${L.toFixed(0)} $, SHORT ${S.toFixed(0)} $`);
    ok(!(b?.wait && s.lastTick - b.wait.t > 45 * MIN), 'sepetin limit emirleri 45 dakikadır sonuçlanmadı');
    const nights = (b?.hist || []).filter(x => x.length > 7).slice(-30), saved = sum(nights, x => x[7]);   // Research 103: about +0.003% of the account a night; the record also holds what the price did before the first full minute, so three nights of four are above zero and 30 nights together are below it once in 50
    if (nights.length === 30 && saved < 0) look(`sepetin limit emirleri son 30 gecede ${usd(-saved)} kaybettirdi: Araştırma 103'teki kural canlıda işe yaramıyor`);
    if (nights.length && nights.at(-1)[10] > nights.at(-1)[8] + nights.at(-1)[9]) note('sepetin limit emirlerinin yarısından çoğu okunamadı');
    if (b) { const from = b.hist.find(x => x[0] >= now - 55 * DAY), was = from && from !== b.hist[0] ? from[1] : 0, r = (b.net + b.upnl - was) / C.START; if (r < -0.14 * C.BASKET.share) look(`sepet son 55 günde %${(r * 100).toFixed(1)}: önce hata ara`); }
  }
  // the lab
  const books = new Map((s.lab?.books || []).map(b => [b.id, b])), gone = LAB.filter(v => !books.has(v.id)).map(v => v.id);
  ok(!gone.length, `laboratuvarda eksik defter: ${gone.join(', ')}`);
  ok(s.lab?.lastStep === s.lastTick, `laboratuvar son kontrolde çalışmadı (son ${at(s.lab?.lastStep)})`);
  for (const v of LAB) { const b = books.get(v.id); if (b) ok(b.equity > 0 && b.open.length <= Math.max(v.maxOpen || C.LAB_MAX_OPEN, 5), `laboratuvar ${v.id}: sermaye ${b.equity}, ${b.open.length} açık`); }
  // storage: lasting writes (free limit 2,000 a month), how often the newest copy was there
  const day = new Date(now).getUTCDate() - 1 + now % DAY / DAY, len = new Date(Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth() + 1, 0)).getUTCDate(), n = s.writes?.n;
  ok(n >= 0 && n <= 1700, `bu ay ${n} kalıcı kayıt (bütçe 1.500, ücretsiz sınır 2.000)`);
  if (n <= 1700 && day > 3 && n / day * len > 1700) note(`bu gidişle ay sonunda ${Math.round(n / day * len)} kalıcı kayıt`);
  ok(now - s.persistedAt <= 80 * MIN, `kalıcı kayıt ${Math.round((now - s.persistedAt) / MIN)} dakikadır yapılmadı`);
  const io = s.io || {}, all = sum(Object.values(io), v => v);
  ok(!io.backup, `durum ${io.backup} kez yedekten okundu`);
  if (all >= 20 && (io.blob || 0) > all * 0.3) note(`kontrollerin ${io.blob}/${all}'i ortak bellek yerine kalıcı kayıttan sürdü`);
  // processor time of the checks: 4 hours a month are free, for the whole site (pages left open: scripts/test/sayfa.mjs); used up = the bot stops for 30 days
  const h = s.use?.n >= 8 ? s.use.cpu / s.use.n * 96 * len / 3600 : 0, says = `kontroller ayda ${h.toFixed(1)} işlemci saati harcar (ücretsiz sınır bütün site için 4)`;
  ok(h <= 3, says); if (h > 2.2 && h <= 3) note(says);
  if (s.noTag) note('kayıt etiketsiz yazılıyor (lib/jsonstore.js noTag)');
  // the curve
  ok(s.curve.every((x, i) => !i || x[0] >= s.curve[i - 1][0]), 'sermaye eğrisinin noktaları sırasız');
  ok(Math.abs(s.curve.at(-1)[0] - s.lastTick) <= 20 * MIN, 'sermaye eğrisi son kontrolü göstermiyor');
  // decisions
  const b = id => books.get(id);
  for (const [id, k] of Object.entries(LOOK)) if (b(id)?.trades >= k) look(`laboratuvar ${id}: ${b(id).trades} işlem, kontrole göre ${b(id).vsCtrl}%, düşüş %${b(id).maxDD}`);
  if (b('lev30')?.maxDD > 50) look(`lev30: düşüş %${b('lev30').maxDD}, 30x yerine 20x`);
  const calm = Math.round((s.lastTick - Math.max(0, ...s.positions.map(p => p.openedAt), ...s.closed.map(c => c.openedAt))) / HOUR);
  if (calm >= 48) note(`${calm} saattir yeni sinyal işlemi yok`);
}

// Two states of the same account: a before b
function between(a, b, { ok, note }) {
  const all = s => new Map([...s.closed, ...s.positions].map(p => [p.id, p])), A = all(a), B = all(b), full = b.closed.length >= 50, first = Math.min(...b.closed.map(c => c.closedAt)), span = `${at(a.lastTick)} → ${at(b.lastTick)}`;
  ok(a.createdAt === b.createdAt, `hesap baştan başlamış (${at(b.createdAt)})`);
  if (a.createdAt !== b.createdAt) return;
  const booked = x => x ? x.closedAt ? x.realized ?? x.pnl : x.realized || 0 : 0;
  for (const [id, x] of A) {
    const y = B.get(id);
    // the list keeps the last 50: only a trade closed before all of them may be missing
    if (!y) { ok(full && (x.closedAt ? x.closedAt <= first : b.stats.trades - a.stats.trades >= 50), `${id} kayboldu (${span})`); continue; }
    ok(Math.abs(y.entry / x.entry - 1) < 1e-9 && y.dir === x.dir && y.openedAt === x.openedAt, `${id} girişi değişti (${span})`);
    if (x.closedAt) ok(x.pnl === y.pnl && x.closedAt === y.closedAt, `kapanmış ${id} değişti: ${usd(x.pnl)} → ${usd(y.pnl)} (${span})`);
  }
  const moved = sum([...B.values()], y => booked(y) - booked(A.get(y.id))), net = (b.basket?.net || 0) - (a.basket?.net || 0), gap = b.balance - a.balance - moved - net;
  const more = b.stats.trades - a.stats.trades, fresh = b.closed.filter(c => !a.closed.some(x => x.id === c.id)).length;
  if (more >= 50) note(`${span}: arada ${more} işlem, son 50 işlemlik liste karşılaştırmaya yetmiyor`);
  else { ok(more === fresh, `işlem sayacı ${more} arttı, listede ${fresh} yeni işlem var (${span})`); ok(Math.abs(gap) <= 0.02, `bakiyede işlemi olmayan ${usd(gap)} (${span})`); }
  const miss = (b.lastTick - a.lastTick) / (15 * MIN) - (b.ticks - a.ticks);
  ok(miss < 2.5, `${Math.round(miss)} kontrol eksik (${span})`);
}

// The stock panel: checks at 07:40, 09:40 … 21:40 UTC on weekdays, up to 15 minutes late
export function dueStocks(t) {
  for (let d = Math.floor(t / DAY) * DAY; ; d -= DAY) if (![0, 6].includes(new Date(d).getUTCDay())) for (let h = 21; h >= 7; h -= 2) if (d + h * HOUR + 40 * MIN <= t) return d + h * HOUR + 40 * MIN;
}
function stocks(S, now, { ok, note }) {
  const due = dueStocks(now - 25 * MIN);
  for (const id of Object.keys(ROTATION)) {
    const m = S.markets[id], R = ROTATION[id]; ok(m, `borsa ${id}: kayıt yok`); if (!m) continue;
    const say = x => `borsa ${m.short}: ${x}`;
    ok(m.lastRun >= due, say(`${at(due)} kontrolü yapılmadı (son ${at(m.lastRun)})`));
    ok(!m.lastError, say(`son kontrolde hata: ${m.lastError}`));
    ok(m.audit?.t === m.lastRun, say('son kontrolde kendini denetlemedi'));
    for (const x of m.audit?.now || []) ok(false, say('kendi denetimi: ' + x));
    const worth = m.cash + sum(m.positions, p => p.qty * p.mark);
    ok(Math.abs(worth - m.equity) <= 0.02, say(`sermaye ${m.equity}, nakit ve hisseler ${worth.toFixed(2)}`));
    ok(m.cash > -0.01, say(`nakit ${m.cash.toFixed(2)}`));
    ok(m.positions.length <= R.top, say(`${m.positions.length} hisse (sınır ${R.top})`));
    if (m.lastRebal && m.positions.length < R.top) note(say(`${m.positions.length}/${R.top} hisse`));
    ok(!m.nextRebal || now - m.nextRebal <= 4 * DAY, say(`hisse seçimi ${at(m.nextRebal)} gününde yapılmalıydı`));
    for (const p of m.positions) ok(now - (p.seen || p.t) <= 5 * DAY, say(`${p.b} fiyatı ${at(p.seen || p.t)} gününden beri gelmiyor`));
    if (m.errors?.length) note(say(`veri hataları: ${m.errors.slice(0, 3).join(' · ')}${m.errors.length > 3 ? ` ve ${m.errors.length - 3} tane daha` : ''}`));
  }
}

function options(o, now, { ok, note, look }) {
  const d = o.data;
  ok(now - d.lastRun <= 65 * MIN, `opsiyon defterlerine ${Math.round((now - d.lastRun) / MIN)} dakikadır bakılmadı`);
  ok(d.audit && now - d.audit.t <= 65 * MIN, 'opsiyon defterleri kendini denetlemedi');
  for (const x of d.audit?.now || []) ok(false, 'opsiyon denetimi: ' + x);
  ok(d.books?.length === 3, `${d.books?.length} opsiyon defteri var (3 olmalı)`);
  for (const b of d.books || []) { ok(b.eq > 0 && Number.isFinite(b.eqLive), `opsiyon ${b.id}: sermaye ${b.eq} / ${b.eqLive}`); if (b.id === 'yon' && b.trades >= 30) look(`opsiyon yon: ${b.trades} işlem kapandı, ana botun BTC/ETH işlemleriyle karşılaştır`); }   // ic15, ic25: decided on past prices (Research 92), nothing to wait for
  for (const [k, v] of Object.entries(d.errors || {})) note(`opsiyon verisi ${k}: ${v}`);
}

// The pump.fun paper bot (lib/pumpbot.js): a look after every check of the main bot, and every half minute while its page is open. Its own times are in seconds.
const pumpSays = x => 'pump botu: ' + x;
function pump(d, now, { ok, note }) {
  const { st, view: v } = d, s = v?.stats, say = pumpSays, ago = t => Math.round((now / 1000 - t) / 60), why = d.fail?.why || v?.errors?.[0] || 'nedeni yazılmamış';
  ok(st && s, say(`kayıt yok (${why})`)); if (!st || !s) return;
  ok(ago(v.t) <= 40, say(`${ago(v.t)} dakikadır tam bakış yok (${why})`));
  ok(!(d.fail?.n >= 3), say(`son ${d.fail?.n} bakış yapılamadı (${why})`)); if (d.fail?.n < 3) note(say(`son bakış yapılamadı (${why})`));
  ok(!v.broke, say(`yeni coinler değerlendirilemedi: ${v.broke}`));
  // the money, counted once more
  const worth = st.cash + sum(st.positions, p => p.tokens * p.last_px * (1 - py('PUMP_FEE'))), gap = st.cash - st.start + st.acc.before + sum(st.positions, p => p.cost - p.got) - st.tot.pnl, listed = sum(st.closed, c => c.pnl), all = worth - st.start + st.acc.before;
  ok(Math.abs(worth - s.equity) <= 0.01, say(`hesap ${usd(s.equity)} yazıyor, nakit ve pozisyonlar ${usd(worth)} ediyor`));
  ok(Math.abs(all - s.total) <= 0.01, say(`ilk günden beri ${usd(s.total)} yazıyor, kayıt ${usd(all)} diyor`));
  ok(Math.abs(gap) <= 0.01 + 1e-4 * st.tot.n, say(`işlemi olmayan ${usd(gap)}`));
  ok(st.closed.length < py('KEEP_CLOSED') ? st.tot.n === st.closed.length && Math.abs(listed - st.tot.pnl) <= 0.01 : st.tot.n >= st.closed.length, say(`listede ${st.closed.length} kapanan işlem (${usd(listed)}), sayaçta ${st.tot.n} (${usd(st.tot.pnl)})`));
  // the positions: after a look nothing is left open that a rule should have closed, unless no source knows its price or its minutes
  ok(st.positions.length <= py('MAX_OPEN'), say(`${st.positions.length} açık pozisyon (sınır ${py('MAX_OPEN')})`));
  ok(new Set(st.positions.map(p => p.mint)).size === st.positions.length, say('aynı coinde iki pozisyon'));
  for (const p of st.positions) {
    const x = m => say(`${p.symbol}: ${m}`), known = !p.wait && !p.blind, held = v.t - p.opened;
    ok(!known || held <= py('MAX_HOLD_S'), x(`${Math.round(held / 60)} dakikadır açık`));
    ok(!known || p.last_px > p.entry * (1 + py('HARD_SL')), x('fiyatı stopun altında, hâlâ açık'));
    ok(!(p.blind && ago(p.blind.t) > 90), x(`fiyatı ${ago(p.blind?.t)} dakikadır bilinmiyor, hâlâ açık`));
    ok(!(p.wait && ago(p.wait.t) > 60), x(`dakikalık fiyatları ${ago(p.wait?.t)} dakikadır bekliyor`));
  }
  ok(st.curve.every((x, i) => !i || x[0] >= st.curve[i - 1][0]), say('eğrinin noktaları sırasız'));
  // the watch book (pumpbot/watch.py): coins are written down as long as some pass the Scout, nobody is followed for more than an hour and a bit, the table can be right
  const w = v.watch, o = st.obs, first = w?.rows?.find(r => r[0] === 'bütün coinler');
  ok(w && !w.error, say(`gözlem defteri yazılamadı (${w?.error || 'yok'})`));
  if (w && !w.error) {
    ok(!(v.scout?.passed > 0 && ago(w.t || st.started) > 65), say(`gözlem defterine ${ago(w.t || st.started)} dakikadır coin yazılmadı`));
    ok(w.open <= py('WATCH_OPEN') && w.n >= 0 && !!first === w.n > 0, say(`gözlem defteri: ${w.open} coin izleniyor, ${w.n} coin bitti`));
    ok(w.rows.every(r => r.length === 1 + w.after.length && r.slice(1).every(([k, avg, win], i) => k >= 0 && k <= Math.min(w.n, first?.[i + 1][0]) && (k ? Number.isFinite(avg) && avg >= 0 && avg <= w.cap && Number.isFinite(win) && win >= 0 && win <= 100 : avg === null))), say('gözlem defterinin tablosunda olamayacak bir sayı'));
    const known = first?.at(-1)[0]; ok(!(w.n >= 100 && known < w.n / 2), say(`gözlem defteri: biten ${w.n} coinin yalnız ${known} tanesinin son fiyatı okunabildi`));
    // what a trade cost next to the price on the coin's page at the same look: on 31 Dec 2026 a coin was "bought" at a third of its price, and "won"
    if (o) for (const x of [...st.positions, ...st.closed]) {
      const r = [...o.open, ...o.done].find(r => r[0] === Math.round(x.opened) && x.mint.startsWith(r[1])), k = r ? x.mcap / (r[2] * 1e9) : 1, most = 1.01 + py('PRICE_GAP');
      ok(k > 1 / most && k < most, say(`${x.symbol}: alış ${usd(x.mcap)} piyasa değerinden yazıldı, coinin sayfası o anda ${usd(r?.[2] * 1e9)} diyordu`));
    }
    if (o) { const old = o.open.filter(r => v.t - r[0] > 95 * 60); ok(!old.length, say(`gözlem defteri: ${old.length} coin bir buçuk saattir izleniyor`)); ok(o.open.length === w.open && o.n === w.n && o.done.length === Math.min(o.n, py('KEEP_WATCHED')), say('gözlem defterinin satırları tabloyla aynı değil'));
      const cols = o.w ?? 21, full = cols + w.after.length;                                             // a book from before 31 Dec 2026, 16:00 UTC does not say how many
      ok(o.open.every(r => r.length >= cols && r.length < full) && o.done.every(r => r.length === full), say('gözlem defterinde sütunu eksik ya da fazla satır')); }
  }
  // its share of the free plan: a lasting copy every 8 hours, looks for the open page
  ok(d.writes?.n <= 200, say(`bu ay ${d.writes?.n} kalıcı kayıt (beklenen ~95)`));
  ok(now - d.persistedAt <= 9 * HOUR, say(`kalıcı kayıt ${Math.round((now - d.persistedAt) / HOUR)} saattir yapılmadı`));
  if (d.page.n > 0.8 * d.page.most) note(say(`açık sayfa bu ayki ${d.page.most} bakışın ${d.page.n} tanesini kullandı`));
}
function pumpBetween(a, b, { ok }) {
  const A = a.st, B = b.st, span = `${at(a.t)} → ${at(b.t)}`, say = x => pumpSays(`${x} (${span})`); if (!A || !B) return;
  ok(A.started === B.started, say('kayıt baştan başlamış')); if (A.started !== B.started) return;
  const was = new Set((A.undone || []).map(x => x.id)), undone = new Set((B.undone || []).map(x => x.id).filter(x => !was.has(x)));                  // taken out of the record on purpose (pipeline._undo)
  const due = (b.t - a.t) / (15 * MIN), miss = due - (B.ticks - A.ticks), more = B.tot.n - A.tot.n + undone.size, keep = py('KEEP_CLOSED');
  ok(B.ticks >= A.ticks && more >= 0, say('kayıt geriye gitmiş')); if (B.ticks < A.ticks || more < 0) return;
  ok(miss < 2.5 + 0.1 * due, say(`${Math.round(miss)} bakış eksik`));
  const wa = a.view?.watch, wb = b.view?.watch; ok(!(wa?.n > wb?.n), say(`gözlem defterinin sayacı geriye gitmiş: ${wa?.n} → ${wb?.n}`));
  const now = new Map([...B.closed, ...B.positions].map(p => [p.id, p]));                               // the list keeps the newest 100
  if (more < keep) for (const x of [...A.positions, ...A.closed.slice(0, keep - more)]) { const y = now.get(x.id); ok(undone.has(x.id) ? !y : y && y.opened === x.opened && (x.pnl === undefined || x.pnl === y.pnl), say(`${x.symbol} ${y ? 'değişti' : 'kayboldu'}`)); }
}

// docs: answers from open(). etags: { 'lab.html': '…' }. Returns { bad, notes, looks, n: rules looked at }.
export function examine(docs, etags = {}, time = Date.now()) {
  const bad = [], notes = [], looks = []; let n = 0;
  const say = { ok: (fine, msg) => { n++; if (!fine) bad.push(msg); }, note: m => notes.push(m), look: m => looks.push(m) };
  const states = docs.filter(d => d.kind === 'state').sort((a, b) => a.data.lastTick - b.data.lastTick), newest = states.at(-1);
  for (const d of docs) if (d.kind === 'fail') say.ok(false, `${d.name}: ${d.why}`);
  if (newest) main(newest.data, newest.now, say);
  states.slice(1).forEach((d, i) => between(states[i].data, d.data, say));
  const pumps = docs.filter(d => d.kind === 'pump').sort((a, b) => a.data.t - b.data.t); if (pumps.length) pump(pumps.at(-1).data, pumps.at(-1).now, say);
  pumps.slice(1).forEach((d, i) => pumpBetween(pumps[i].data, d.data, say));
  for (const d of docs) {
    if (d.kind === 'stocks') stocks(d.data, d.now, say);
    if (d.kind === 'options') options(d.data, d.now, say);
    if (d.kind === 'page') say.ok(d.data === readFileSync(join(PUBLIC, d.name), 'utf8'), `canlı sayfa ${d.name} repodakinden farklı`);
  }
  for (const [name, tag] of Object.entries(etags)) say.ok(tag.replace(/^W\/|"/g, '') === createHash('md5').update(readFileSync(join(PUBLIC, name))).digest('hex'), `canlı sayfa ${name} repodakinden farklı (etag)`);
  for (const [t, m] of DATES) if (time >= t) looks.push(m);
  return { bad, notes, looks, n, newest };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), etags = Object.fromEntries(args.filter(a => /^\w+\.html=/.test(a)).map(a => [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)]));
  const docs = args.filter(a => !/^\w+\.html=/.test(a)).map(f => open(f.split('/').at(-1), readFileSync(f, 'utf8')));
  if (!docs.length) { console.error('kullanım: node scripts/saglik.mjs <kaydedilen cevap> …'); process.exit(2); }
  const { bad, notes, looks, n, newest } = examine(docs, etags), s = newest?.data;
  console.log(`SAĞLIK: ${bad.length ? bad.length + ' SORUN' : 'sorun yok'} · ${n} kural, ${docs.length} belge${s ? ` · bot kontrolü ${at(s.lastTick)} UTC, cevap ${at(newest.now)} (${Math.round((Date.now() - newest.now) / MIN)} dk önce), kaynak ${newest.src || '?'} · sermaye ${usd(s.equity)}, ${s.positions.length} sinyal işlemi açık, bu ay ${s.writes?.n} kayıt` : ''}`);
  for (const x of bad) console.log('  ✗ ' + x);
  for (const x of notes) console.log('  · ' + x);
  for (const x of looks) console.log('  KARAR: ' + x);
  process.exitCode = bad.length ? 1 : 0;
}
