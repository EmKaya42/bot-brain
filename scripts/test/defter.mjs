// The options books (lib/optbook.js) for weeks on a made-up OKX. Their rules are written a second time here, numbers included, and this second version
// keeps books of its own: after every check both must be the same to the cent (legs, size, fees, result, peak, drawdown, curve, texts, panel).
// The exchange behaves like the real one: rows in no particular order, options without a buyer or a seller, a second family of contracts that is not ours
// (_UM), outages, empty lists, blank fields, late or missing settlement prices, holes in the minute candles. By seed: dear coins (a single contract is too
// much), small contracts (many per trade), expiries in the middle of the week. One book is taken out of the rules on the way and a new one comes in.
// The lasting copy is written for a trade and otherwise every 6 hours (the free plan counts writes).
// Run: node scripts/test/defter.mjs [days] [seed] · BAS=<yyyy-mm-dd> starts on another day · LIB=<another lib folder> · V=1 prints the log
import assert from 'node:assert/strict';
import { Storage, instance } from './depolama.mjs';
import { okunus } from './okunus.mjs';
import { clock, fakeTime, rng, MIN, HOUR, DAY } from './piyasa.mjs';

const days = +(process.argv[2] || 45), seed = +(process.argv[3] || 1), V = process.env.V === '1', began = performance.now();
const T0 = Date.parse((process.env.BAS || '2026-11-03') + 'T09:10Z'), R = rng(seed), gauss = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
const cdf = x => { const t = 1 / (1 + 0.2316419 * Math.abs(x)), y = 1 - Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return x < 0 ? 1 - y : y; };
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return rng(h >>> 0)(); };   // 0-1, the same for the same text
const ymd = ex => new Date(ex).toISOString().slice(2, 10).replace(/-/g, '');

// ---- the made-up exchange ----
const START = Math.floor(T0 / DAY) * DAY - 44 * DAY, STEPS = Math.ceil((T0 - START) / (15 * MIN)) + (days + 3) * 96;
const dear = [1, 1, 4.6][seed % 3];                    // every third market is so dear that a single contract is too much for the books
const small = seed % 3 === 0, midweek = seed % 2 === 0;       // small contracts: many per trade; expiries on tuesdays as well
const COINS = { BTC: { S0: 45000 * dear, grid: 1000 * dear, ct: small ? '0.0005' : '0.01', um: '0.001' }, ETH: { S0: 1500 * dear, grid: 50 * dear, ct: small ? '0.005' : '0.1', um: '0.01' } };
for (const c of Object.values(COINS)) {
  c.p = [c.S0]; c.iv = []; let sd = 0.6, iv = 0.6;
  for (let i = 0; i < STEPS; i++) {
    if (i % 480 === 0) sd = 0.2 + 0.9 * R() ** 1.5;                                   // calm and wild weeks
    iv += (0.8 + 0.3 * sd - iv) * 0.004 + 0.012 * gauss(); iv = Math.min(1.8, Math.max(0.2, iv)); c.iv.push(iv);
    const jump = R() < 1 / 400 ? (R() < 0.5 ? -1 : 1) * (0.04 + 0.08 * R()) : 0;
    c.p.push(c.p[i] * Math.exp(sd * Math.sqrt(1 / 35040) * gauss() + jump));
  }
  c.at = t => { const x = (t - START) / (15 * MIN), i = Math.floor(x); return c.p[i] + (c.p[i + 1] - c.p[i]) * (x - i); };
}
const minute = (c, t) => +(COINS[c].at(t + 30e3) * (1 + 0.0006 * (hash(c + t) - 0.5))).toFixed(2);          // close of the 1-minute index candle that opened at t
const noClose = (c, t) => hash('kapanis' + seed + c + t) < 0.03;                                                      // a candle without a close
const nextEight = t => { let d = Math.floor(t / DAY) * DAY + 8 * HOUR; return d > t ? d : d + DAY; };
function expiries(t) {       // like OKX: the next three days and the next fridays
  const d = nextEight(t), l = new Set([d, d + DAY, d + 2 * DAY]); for (let x = d, n = 0; n < 4; x += DAY) { const w = new Date(x).getUTCDay(); if (w === 5) { l.add(x); n++; } else if (w === 2 && midweek) l.add(x); }
  return [...l].sort((a, b) => a - b);
}
const settled = (c, ex) => { const h = hash('teslim' + seed + c + ex); return h < 0.3 ? 2 * MIN : h < 0.45 ? 50 * MIN : h < 0.7 ? 'bos' : Infinity; };   // when its price is published; bos: only an empty one
const noIndex = (c, ex) => hash('endeks' + seed + c + ex) < 0.4;                                                        // no 1-minute candles around this expiry
const minutes = (c, ex) => { const hole = [0, 0, 12, 20, 21, 28][Math.floor(hash('delik' + seed + c + ex) * 6)]; return Array.from({ length: 30 }, (_, i) => ex - (i < 5 ? i + 1 : i + 1 + hole) * MIN); };   // the 30 candles before an expiry, some with a hole
const official = (c, ex) => (30 * COINS[c].at(ex - 15 * MIN) + 0.5) / 30;
let now = T0, chains = {}, broken = { BTC: { begins: 0, what: 'boyutsuz', until: T0 + 50 * MIN } }, faults = { BTC: Math.floor(R() * 20), ETH: Math.floor(R() * 20) };
const FAULTS = ['hepsi', 'hepsi', 'opt-summary', 'tickers', 'mark-price', 'index-tickers', 'index-candles', 'bos ozet', 'bos endeks', 'bos mum', 'az mum', 'alicisiz', 'alicisiz C', 'alicisiz P', 'saticisiz', 'saticisiz C', 'saticisiz P', 'deltasiz', 'vadelisiz', 'kisa'];
const SHOWN = FAULTS.slice(FAULTS.indexOf('bos mum'));          // with these there is a list, only not the usual one
function rowsOf(c) {
  const m = COINS[c], S = +m.at(now).toFixed(2), iv0 = m.iv[Math.floor((now - START) / (15 * MIN))], out = [], tick = c === 'BTC' ? 0.0001 : 0.0005, wide = hash('genis' + seed + c + Math.floor(now / DAY)) < 0.25 ? 6 : 1, lo = Math.ceil(S * 0.68 / m.grid) * m.grid;
  for (const ex of expiries(now)) for (let k = lo; k < S * 1.34; k += m.grid) for (const type of ['C', 'P']) {
    const T = (ex - now) / DAY / 365, fwd = S * (1 + (0.6 * hash('vadeli' + c + ex) - 0.2) * T), iv = +(iv0 * (1 + 0.8 * Math.log(k / fwd) ** 2) + (type === 'C' ? 0.003 : -0.003)).toFixed(4), sd = iv * Math.sqrt(T);
    const d1 = Math.log(fwd / k) / sd + sd / 2, d2 = d1 - sd, v = type === 'C' ? fwd * cdf(d1) - k * cdf(d2) : k * cdf(-d2) - fwd * cdf(-d1), mark = Math.max(0, v / S), id = `${c}-USD-${ymd(ex)}-${k}-${type}`;
    const h = hash(id + Math.floor(now / HOUR)), spread = (0.01 + 0.05 * hash(id)) * wide, bid = Math.floor(mark * (1 - spread) / tick) * tick, ask = Math.ceil(mark * (1 + spread) / tick) * tick + (mark ? 0 : tick);
    out.push({ at: hash(id + 'sira' + now), id, ex, k, type, delta: String((type === 'C' ? cdf(d1) : cdf(d1) - 1).toFixed(9)), iv: String(iv), fwd: fwd.toFixed(4), bid: bid > 0 && h > 0.06 ? bid.toFixed(4) : h > 0.03 ? '' : '0', ask: h < 0.94 ? ask.toFixed(4) : h < 0.97 ? '' : '0', mark: h > 0.03 && h < 0.96 ? mark.toFixed(9) : '' });
  }
  return out.sort((a, b) => a.at - b.at);
}
const daily = c => Array.from({ length: 16 }, (_, i) => { const d = Math.floor(now / DAY) * DAY - i * DAY; return [String(d), '0', '0', '0', String(+COINS[c].at(i ? d + DAY : now).toFixed(2)), i ? '1' : '0']; });
function newCheck() {        // what the exchange shows at this moment, and what it fails to show
  chains = {};
  for (const c in COINS) {
    const b = broken[c]; if (b && now >= b.until) delete broken[c];
    if (!broken[c] && now > T0 + DAY && R() < 0.05) broken[c] = { begins: now, what: FAULTS[(faults[c]++ * 7) % FAULTS.length], until: now + [0.2, 0.5, 1.2, 3, 9][Math.floor(R() * 5)] * HOUR };
    const what = broken[c]?.what, [w, side] = (what || '').split(' '), rows = rowsOf(c).filter(r => what !== 'kisa' || r.ex < now + 4 * DAY);
    for (const r of rows) { if (side && r.type !== side) continue; if (w === 'alicisiz') r.bid = ''; if (w === 'saticisiz') r.ask = ''; if (w === 'deltasiz') r.delta = ''; if (w === 'vadelisiz') r.fwd = ''; }
    chains[c] = { S: +COINS[c].at(now).toFixed(2), rows, daily: what === 'bos mum' ? [] : daily(c).slice(0, what === 'az mum' ? (c === 'BTC' ? 6 : 7) : 16), what };
  }
}
const store = new Storage(); fakeTime(T0); let noise = []; console.warn = console.error = m => noise.push(String(m));
globalThis.fetch = async (url, init) => {
  if (store.owns(String(url))) return store.fetch(url, init);
  const u = new URL(url), p = u.pathname.replace('/api/v5', ''), q = u.searchParams, c = (q.get('uly') || q.get('instId') || q.get('instFamily')).split('-')[0], ch = chains[c], name = p.split('/').at(-1);
  const ok = data => ({ ok: true, json: async () => ({ code: '0', msg: '', data }) }), um = f => ch.rows.slice(0, 40).map(r => f({ ...r, id: r.id.replace('-USD-', '-USD_UM-'), bid: '0.4', ask: '0.41', mark: '0.4', iv: '9', delta: r.type === 'C' ? '0.15' : '-0.15' }));
  if (name === ch.what || (ch.what === 'hepsi' && name !== 'delivery-exercise-history' && name !== 'history-index-candles')) return hash(name + now) < 0.5 ? { ok: false, status: 503 } : { ok: true, json: async () => ({ code: '50013', msg: 'busy', data: [] }) };
  if (p === '/public/opt-summary') { const f = r => ({ instId: r.id, deltaBS: r.delta, markVol: r.iv, fwdPx: r.fwd }); return ok(ch.what === 'bos ozet' ? [] : [...um(f), ...ch.rows.map(f)]); }
  if (p === '/market/tickers') { const f = r => ({ instId: r.id, bidPx: r.bid, askPx: r.ask }); return ok([...um(f), ...ch.rows.map(f)]); }
  if (p === '/public/mark-price') { const f = r => ({ instId: r.id, markPx: r.mark }); return ok([...um(f), ...ch.rows.map(f)]); }
  if (p === '/market/index-tickers') return ok([{ idxPx: ch.what === 'bos endeks' ? '' : String(ch.S) }]);
  if (p === '/market/index-candles') { assert.equal(q.get('bar'), '1Dutc'); return ok(ch.daily.slice(0, +q.get('limit'))); }
  if (p === '/public/instruments') { const f = (r, m) => ({ instId: r.id, ctMult: m }); return ok([...um(r => f(r, COINS[c].um)), ...ch.rows.map(r => f(r, ch.what === 'boyutsuz' ? '' : COINS[c].ct))]); }           // asked once; at the very first check without the size of our contracts
  if (p === '/public/delivery-exercise-history') {
    const l = []; for (let ex = nextEight(now) - DAY; ex > now - 9 * DAY; ex -= DAY) { const w = settled(c, ex); if (w === 'bos' ? now >= ex + 2 * MIN : now >= ex + w) l.push({ ts: String(ex), details: ['C', 'P'].map(t => ({ insId: `${c}-USD-${ymd(ex)}-${COINS[c].S0}-${t}`, px: w === 'bos' ? '' : String(official(c, ex)), type: 'exercised' })) }); }
    return ok(l.slice(0, +q.get('limit')));
  }
  if (p === '/market/history-index-candles') { const ex = +q.get('after'); assert.equal(q.get('limit'), '30'); return ok(noIndex(c, ex) ? [] : minutes(c, ex).map(t => [String(t), '0', '0', '0', noClose(c, t) ? '' : String(minute(c, t)), '1'])); }
  throw new Error('unexpected ' + url);
};

// ---- the rules, second version ----
const REAL = {
  ic15: { delta: 0.15, days: [4, 11.5], aim: 7, risk: 0.04, wing: 0.05, credit: 0.10, profit: 0.5, loss: 2 },
  ic25: { delta: 0.25, days: [4, 11.5], aim: 7, risk: 0.04, wing: 0.05, credit: 0.10, profit: 0.5, loss: 2 },
  yon: { delta: 0.40, days: [7, 16], aim: 10, risk: 0.02, profit: 1, before: 24 * HOUR },
};
const FEE = 0.0003, CAP = 0.125, EXERCISE = 0.0002, r2 = x => +x.toFixed(2), r4 = x => +x.toFixed(4), sum = l => l.reduce((a, b) => a + b, 0), plus = x => (x >= 0 ? '+' : '') + x.toFixed(2), pc = x => `${Math.round(x * 100)}`, n = x => (x === '' ? null : +x), q0 = x => +x || null;
const seenHow = {}, count = k => { seenHow[k] = (seenHow[k] || 0) + 1; };
function view(c) {           // what can be known about a coin at this check, or null
  const ch = chains[c]; if (ch.what && !SHOWN.includes(ch.what)) return null;
  const x = ch.daily.slice(1).map(k => +k[4]), ret = x.slice(0, -1).map((v, i) => Math.log(v / x[i + 1])), N = ret.length, m = sum(ret) / N;      // 14 days; at least five
  return { S: ch.S, rv: N < 5 ? null : Math.sqrt(sum(ret.map(r => (r - m) ** 2)) / (N - 1) * 365), rows: ch.rows.map(r => ({ ...r, delta: +r.delta, iv: +r.iv, fwd: +r.fwd || ch.S, bid: q0(r.bid), ask: q0(r.ask), mark: n(r.mark) })) };
}
const nearest = (l, f) => l.reduce((a, b) => (a === null || f(b) < f(a) ? b : a), null);
const expiry = (v, r) => nearest([...new Set(v.rows.map(x => x.ex))].filter(ex => ex - now >= r.days[0] * DAY && ex - now <= r.days[1] * DAY), ex => Math.abs(ex - now - r.aim * DAY));
const atm = xs => { const k = nearest(xs, x => Math.abs(x.k - x.fwd)).k; return sum(xs.filter(x => x.k === k).map(x => x.iv)) / 2; };
function condor(v, r) {      // four legs, or why not
  const ex = expiry(v, r); if (!ex) return 'uygun vade yok';
  const xs = v.rows.filter(x => x.ex === ex), out = type => xs.filter(x => x.type === type && (type === 'C' ? x.k > x.fwd : x.k < x.fwd)), sell = type => nearest(out(type).filter(x => x.bid && x.delta), x => Math.abs(Math.abs(x.delta) - r.delta));
  const C = sell('C'), P = sell('P'); if (!C || !P) return 'satılacak opsiyonda alıcı yok';
  const CC = nearest(out('C').filter(x => x.ask && x.k - C.k >= r.wing * v.S), x => x.k), PP = nearest(out('P').filter(x => x.ask && P.k - x.k >= r.wing * v.S), x => -x.k); if (!CC || !PP) return 'koruma opsiyonu bulunamadı';
  const credit = (C.bid + P.bid - CC.ask - PP.ask) * v.S, width = Math.max(CC.k - C.k, P.k - PP.k), iv = atm(xs);
  if (credit <= r.credit * width) return `prim az (genişliğin %${pc(credit / width)}${okunus(pc(credit / width))})`;
  if (v.rv === null) return 'gerçekleşen oynaklık bilinmiyor';
  if (iv < v.rv) return `opsiyonlar ucuz (IV %${pc(iv)} < gerçekleşen %${pc(v.rv)})`;
  return { ex, credit, width, iv, legs: [[C, -1, C.bid], [P, -1, P.bid], [CC, 1, CC.ask], [PP, 1, PP.ask]].map(([x, side, px]) => ({ id: x.id, k: x.k, type: x.type, side, open: px * v.S })) };
}
const fee = (S, px) => Math.min(FEE * S, CAP * px);
function contracts(eq, risk, per, ct) { let k = 0; while ((k + 1) * ct * per <= eq * risk) k++; return k ? +(k * ct).toFixed(6) : ct * per <= 2 * eq * risk ? ct : 0; }   // whole contracts; a single one may cost twice the risk
function settlement(c, ex) {
  const w = settled(c, ex); if (w !== 'bos' && now >= ex + w) return official(c, ex);
  const l = noIndex(c, ex) ? [] : minutes(c, ex).filter(t => t >= ex - 40 * MIN && !noClose(c, t)); return l.length < 20 ? null : sum(l.map(t => minute(c, t))) / l.length;      // the last candles before the expiry
}
const prices = (p, v) => { const l = p.legs.map(g => { const x = v?.rows.find(y => y.id === g.id); if (!x) return null; const q = g.side > 0 ? x.bid ?? (x.mark === null ? null : 0.9 * x.mark) : x.ask ?? (x.mark === null ? null : 1.1 * x.mark); return q === null ? null : q * v.S; }); return l.includes(null) ? null : l; };
const gain = (p, px) => sum(p.legs.map((g, i) => g.side * (px[i] - g.open)));
const fresh = () => ({ start: now, eq: 1000, peak: 1000, maxDD: 0, open: [], closed: [], seen: [], skip: {}, hist: [] }), books = {}, log = [], VIEW = {};
function step(id, main) {
  books[id] ??= fresh(); const b = books[id], r = RULES[id], say = (ccy, msg) => log.push({ t: now, book: id, ccy, msg }), before = b.open.length + b.closed.length; let moved = false;
  const close = (p, px, fees, why, more = {}) => {
    const pnl = gain(p, px) * p.q - p.fees - fees; b.eq += pnl; b.open = b.open.filter(x => x !== p); moved = true; count(`${id === 'yon' ? 'yon' : 'ic'} ${why.replace(/ \(.*/, '')}`);
    b.closed = [{ ...p, exits: px.map(r2), ...more, pnl: r2(pnl), why, closedAt: now, fees: r2(p.fees + fees) }, ...b.closed].slice(0, 100); return pnl;
  };
  for (const p of [...b.open]) {
    const v = VIEW[p.ccy];
    if (now >= p.ex) {
      const found = settlement(p.ccy, p.ex), P = found ?? (now - p.ex > DAY && v ? v.S : null); if (P === null) { count('uzlaşma bekleniyor'); continue; }
      if (found === null) count('uzlaşma: bir gün sonra endeks');
      const px = p.legs.map(g => (g.type === 'C' ? Math.max(0, P - g.k) : Math.max(0, g.k - P)));
      const pnl = close(p, px, sum(px.map(x => (x > 0 ? Math.min(EXERCISE * P, CAP * x) : 0))) * p.q, 'vade doldu', { settle: r2(P) }); say(p.ccy, `vade doldu @ ${P.toFixed(0)} · ${plus(pnl)} $`); continue;
    }
    const px = prices(p, v); if (!px) { count('fiyatsız bacak'); continue; }
    const g = gain(p, px); let why = '';
    if (id !== 'yon') {
      if (g >= r.profit * p.credit) why = `kâr al (primin %${pc(r.profit)}${okunus(pc(r.profit))})`;
      else if (g <= -r.loss * p.credit) { if (g >= p.credit - p.width) why = `zarar durdur (primin ${r.loss} katı)`; else if (!p.hold) { p.hold = true; count('vade bekleniyor'); say(p.ccy, 'zarar sınırında: kapatmak alış-satış farkı yüzünden daha pahalı, vade bekleniyor'); } }
    } else if (main && !main.some(m => m.id === p.link)) why = 'ana bot kapattı';
    else if (g >= p.cost) why = 'kâr al (+%100)';
    else if (p.ex - now < r.before) why = 'vade yaklaştı';
    if (why) { close(p, px, sum(px.map(x => fee(v.S, x))) * p.q, why); say(p.ccy, `${why} · ${plus(b.closed[0].pnl)} $`); }
  }
  if (id !== 'yon') for (const c of ['BTC', 'ETH']) {
    const v = VIEW[c]; if (!v || b.open.some(p => p.ccy === c)) continue;
    const x = condor(v, r), no = why => { if (b.skip[c] !== why) { b.skip[c] = why; say(c, `açılmadı: ${why === 'boyut' ? 'bir kontrat bile risk sınırını aşıyor' : why}`); } count('açılmadı: ' + why.replace(/ \(.*/, '')); };
    if (typeof x === 'string') { no(x); continue; }
    const f = sum(x.legs.map(g => fee(v.S, g.open))), worst = x.width - x.credit + f + 2 * EXERCISE * v.S, q = contracts(b.eq, r.risk, worst, +COINS[c].ct);
    if (!q) { no('boyut'); continue; }
    delete b.skip[c]; moved = true; count('ic açıldı');
    const p = { id: `${id}-${c}-${now}`, kind: 'condor', ccy: c, ex: x.ex, legs: x.legs.map(g => ({ ...g, open: r2(g.open) })), q, credit: r2(x.credit), width: x.width, maxLoss: r2(worst * q), fees: r2(f * q), S0: v.S, iv: r4(x.iv), rv: r4(v.rv), openedAt: now };
    b.open.push(p); const [C, P, CC, PP] = p.legs;
    say(c, `açıldı · ${q} ${c} · ${P.k}P/${C.k}C sat, ${PP.k}P/${CC.k}C al · prim ${(p.credit * q).toFixed(2)} $ · en çok zarar ${p.maxLoss.toFixed(2)} $ · IV %${pc(p.iv)} / gerçekleşen %${pc(p.rv)}`);
  }
  if (id === 'yon' && main) for (const m of main) {
    if (!(m.coin in COINS) || m.openedAt < T0 || b.seen.includes(m.id)) continue;
    const v = VIEW[m.coin]; if (!v && now - m.openedAt < HOUR) { count('yon bekliyor'); continue; }
    b.seen = [m.id, ...b.seen].slice(0, 60);
    if (!v) { count('yon fiyat gelmedi'); say(m.coin, 'açılmadı: opsiyon fiyatları alınamadı'); continue; }
    const ex = expiry(v, r), type = m.dir === 'LONG' ? 'C' : 'P', o = ex && nearest(v.rows.filter(x => x.ex === ex && x.type === type && x.ask && x.delta), x => Math.abs(Math.abs(x.delta) - r.delta));
    if (!o) { count(ex ? 'yon satıcı yok' : 'yon vade yok'); say(m.coin, `açılmadı: ${ex ? 'satıcı yok' : 'uygun vade yok'}`); continue; }
    const cost = o.ask * v.S, f = fee(v.S, cost), q = contracts(b.eq, r.risk, cost + f, +COINS[m.coin].ct);
    if (!q) { count('yon boyut'); say(m.coin, 'açılmadı: bir kontrat bile risk sınırını aşıyor'); continue; }
    moved = true; count('yon açıldı ' + type);
    b.open.push({ id: `yon-${m.coin}-${now}`, kind: 'follow', ccy: m.coin, link: m.id, dir: m.dir, ex, legs: [{ id: o.id, k: o.k, type, side: 1, open: r2(cost) }], q, cost: r2(cost), maxLoss: r2((cost + f) * q), fees: r2(f * q), S0: v.S, iv: r4(o.iv), delta: r2(o.delta), openedAt: now });
    say(m.coin, `açıldı · ana bot ${m.dir} · ${q} ${m.coin} ${o.k} ${type === 'C' ? 'CALL' : 'PUT'} al · ${(r2(cost) * q).toFixed(2)} $`);
  }
  // what the open positions are worth now: an iron condor cannot lose more than its width less the premium; without quotes the last known value stays, and
  // then the book's value counts neither for peak and drawdown nor for the curve
  const live = b.open.map(p => { const px = prices(p, VIEW[p.ccy]); return px ? (p.kind === 'condor' ? Math.max(gain(p, px), p.credit - p.width) : gain(p, px)) * p.q - p.fees : null; });
  b.open.forEach((p, i) => { if (live[i] !== null) p.last = r2(live[i]); });
  if (!live.includes(null)) {
    const eq = b.eq + sum(live); b.peak = Math.max(b.peak, eq); b.maxDD = Math.max(b.maxDD, r2((b.peak - eq) / b.peak * 100));
    if (moved || !b.hist.length || now - b.hist.at(-1)[0] >= 6 * HOUR) b.hist = [...b.hist, [now, r2(eq)]].slice(-400);
  }
  return moved;
}

// ---- both side by side ----
let ties = 0;   // an amount of exactly half a cent (556.185 $) goes either way, depending on the order of the sum: then the second record takes the bot's cent; more than three in one run are no accident
function same(a, b, path) {
  if (typeof b === 'number' && typeof a === 'number') {
    if (Math.abs(a - b) <= 1e-7 * Math.max(1, Math.abs(b))) return false;
    if (Math.abs(Math.abs(a - b) - 0.01) < 1e-9 && r2(a) === a && r2(b) === b && ++ties <= 3) return true;
    assert.fail(`${path}: ${a}, olması gereken ${b}`);
  }
  if (b && typeof b === 'object') { assert.ok(a && typeof a === 'object', `${path}: ${JSON.stringify(a)}`); assert.deepEqual(Object.keys(a).filter(k => a[k] !== undefined).sort(), Object.keys(b).filter(k => b[k] !== undefined).sort(), `${path}: alanlar`); for (const k in b) if (b[k] !== undefined && same(a[k], b[k], `${path}.${k}`)) b[k] = a[k]; return false; }
  assert.equal(a, b, path); return false;
}
const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 0.005 + 1e-9, `${what}: ${a}, olması gereken ${b}`);      // rounded to two decimals; exactly half a cent may go either way
const { runOptions, optView, OPT, BOOK_TEXT } = await instance('optbook.js');
// the settings themselves, and the numbers in the texts that the panel shows
const setting = r => (r.profit === 1 ? { kind: 'follow', delta: r.delta, days: r.days, aim: r.aim, risk: r.risk, tp: r.profit, exitH: r.before / HOUR } : { kind: 'condor', delta: r.delta, wing: r.wing, days: r.days, aim: r.aim, risk: r.risk, tp: r.profit, sl: r.loss, minVrp: 1, minCredit: r.credit });
assert.deepEqual(structuredClone(OPT), { start: 1000, coins: ['BTC', 'ETH'], fee: FEE, feeCap: CAP, exFee: EXERCISE, saveEvery: 6 * HOUR, books: Object.fromEntries(Object.entries(REAL).map(([id, r]) => [id, setting(r)])) });
const numbers = id => BOOK_TEXT[id].text.match(/\d+/g).map(Number), { ic15, ic25, yon } = REAL;
assert.deepEqual([numbers('ic15'), numbers('ic25'), numbers('yon')], [[ic15.days[0], Math.floor(ic15.days[1]), 100 - ic15.delta * 100, ic15.wing * 100, ic15.loss], [100 - ic25.delta * 100], [yon.aim, yon.risk * 100, 1 + yon.profit, yon.before / DAY]]);
for (const id in REAL) assert.match(BOOK_TEXT[id].past, /denendi|zarar etti/, `${id}: geçmişteki sonuç yazılı değil`);
// one book is taken out of the rules on the way (its record stays as it is and nothing breaks), another one is new and starts with 1,000 $
const RULES = { ...REAL, eski: { ...ic25, delta: 0.3, credit: 0.05, profit: 3, loss: 2.6 } }; OPT.books.eski = setting(RULES.eski);
const goes = T0 + days * 0.4 * DAY, comes = T0 + days * 0.6 * DAY;
let main = [{ id: 'P0', coin: 'BTC', dir: 'SHORT', openedAt: T0 - HOUR }], wrote = 0, checks = 0, made = 0, dataAt = {}, stay = {};   // the first position is older than the books: not followed
const end = T0 + days * DAY;
while (now < end) {
  clock.now = now; newCheck(); for (const c in COINS) { VIEW[c] = view(c); if (VIEW[c]) dataAt[c] = now; }
  // the main bot: one position per coin; when something goes wrong in a coin, a new one comes at that very moment. Now and then one stays for two weeks: in BTC on
  // the side that will win (the option is sold with a profit), in ETH on the side that will lose (it is sold a day before its expiry)
  main = main.filter(m => (stay[m.coin] === m.id ? now - m.openedAt < 14 * DAY : R() > 0.04 && broken[m.coin]?.begins !== now));
  for (const coin of ['BTC', 'ETH', 'SOL']) if (!main.some(x => x.coin === coin) && (broken[coin]?.begins === now || R() < 0.05)) {
    const m = { id: `P${++made}`, coin, dir: R() < 0.5 ? 'LONG' : 'SHORT', openedAt: now - Math.floor(R() * 9 * MIN) }, d = (now - T0) / DAY % 22;
    if (coin !== 'SOL' && !broken[coin] && d > 1 && d < 4) { stay[coin] = m.id; m.dir = (COINS[coin].at(Math.min(now + 6 * DAY, end)) > COINS[coin].at(now)) === (coin === 'BTC') ? 'LONG' : 'SHORT'; }
    main.push(m);
  }
  const known = R() < 0.03 ? null : structuredClone(main), when = new Date(now).toISOString().slice(0, 16);
  if (now >= goes && RULES.eski) { delete RULES.eski; delete OPT.books.eski; } if (now >= comes && !RULES.yeni) { RULES.yeni = { ...ic15, delta: 0.2, risk: 0.08, profit: 0.9, loss: 1.5 }; OPT.books.yeni = setting(RULES.yeni); }
  noise = []; const st = await runOptions({ main: known, now }); checks++;
  let moved = false; for (const id in RULES) if (step(id, known)) moved = true;
  same(st.books, books, when); same(st.log, log.slice(-120), `${when} log`); same(st.dataAt || {}, dataAt, `${when} dataAt`); same(Object.keys(st.errors).sort(), Object.keys(COINS).filter(c => !VIEW[c]), `${when} errors`); assert.equal(st.lastRun, now);
  for (const x of st.audit?.now || []) assert.match(x, /opsiyon fiyatları \d+ saattir alınamıyor|vadesi \d+ saat önce doldu, uzlaşma fiyatı bulunamadı/, when);
  const kept = store.doc('botbrain/opt-v1.json')?.lastRun === now, age = now - wrote;
  if (moved || age > 6 * HOUR + MIN) assert.ok(kept, `${when}: kalıcı kayıt yapılmadı`); else if (age < 6 * HOUR) assert.ok(!kept, `${when}: gereksiz kalıcı kayıt`); if (kept) wrote = now;
  if (checks % 7 === 0) {                                      // the panel
    const x = await optView(now), got = x.books;
    same(got.map(b => ({ id: b.id, start: b.start, eq: b.eq, trades: b.trades, wins: b.wins, winRate: b.winRate, maxDD: b.maxDD, skip: b.skip, hist: b.hist, closed: b.closed })), Object.entries(books).filter(([id]) => RULES[id]).map(([id, b]) => { const w = b.closed.filter(c => c.pnl > 0).length; return { id, start: b.start, eq: r2(b.eq), trades: b.closed.length, wins: w, winRate: b.closed.length ? Math.round(w / b.closed.length * 100) : null, maxDD: b.maxDD, skip: b.skip, hist: b.hist.slice(-120), closed: b.closed.slice(0, 20) }; }), `${when} panel`);
    for (const g of got) {
      const b = books[g.id]; let up = 0;
      g.open.forEach((o, i) => { const p = b.open[i], v = VIEW[p.ccy], px = prices(p, v), live = px ? (p.kind === 'condor' ? Math.max(gain(p, px), p.credit - p.width) : gain(p, px)) * p.q - p.fees : p.last ?? null; up += live ?? 0; same({ id: o.id, live: o.live, old: o.old, S: o.S }, { id: p.id, live: live === null ? null : r2(live), old: !px, S: v?.S ?? null }, `${when} panel ${p.id}`); });
      assert.equal(g.open.length, b.open.length); near(g.eqLive, b.eq + up, `${when} ${g.id} eqLive`); near(g.ret, (b.eq + up) / 10 - 100, `${when} ${g.id} ret`); assert.ok(g.id === 'eski' || g.id === 'yeni' || (g.name && g.text)); assert.deepEqual(g.rule, setting(RULES[g.id]));
    }
    for (const c in COINS) { const v = VIEW[c], m = x.market[c]; if (!v) { assert.ok(m.err, when); continue; } const ex = expiry(v, RULES.ic15), xs = v.rows.filter(r => r.ex === ex); same(m, { S: v.S, rv: v.rv, iv: xs.length ? atm(xs) : null, ex }, `${when} panel ${c}`); }
    same(x.log, log.slice(-40).reverse(), `${when} panel log`); same([x.errors, x.audit], [st.errors, st.audit], `${when} panel`); assert.equal(x.lastRun, now); assert.equal(x.created, T0);
  }
  now += R() < 0.45 ? 15 * MIN : [30, 60, 120, 180, 240][Math.floor(R() * 5)] * MIN; if (R() < 0.004) now += 30 * HOUR;       // now and then more than a day without a check
}
// what must have happened on the way, or the comparison says little: the three markets of `npm test` were chosen so that every case comes up in each
const CASES = ['ic açıldı', 'ic kâr al', 'ic zarar durdur', 'ic vade doldu', 'vade bekleniyor', 'yon açıldı C', 'yon açıldı P', 'yon ana bot kapattı', 'yon kâr al', 'yon vade yaklaştı', 'yon bekliyor', 'yon fiyat gelmedi', 'yon satıcı yok', 'yon vade yok',
  'fiyatsız bacak', 'uzlaşma bekleniyor', 'uzlaşma: bir gün sonra endeks', ...['uygun vade yok', 'satılacak opsiyonda alıcı yok', 'koruma opsiyonu bulunamadı', 'prim az', 'gerçekleşen oynaklık bilinmiyor', 'opsiyonlar ucuz', ...(dear > 1 ? ['boyut'] : [])].map(x => 'açılmadı: ' + x), ...(dear > 1 ? ['yon boyut'] : [])];
const never = CASES.filter(x => !seenHow[x]); if (days >= 45 && [9, 28, 35].includes(seed)) assert.deepEqual(never, [], 'bu piyasada hiç yaşanmayan durum var');
if (V) console.log(log.map(l => `${new Date(l.t).toISOString().slice(5, 16)} ${l.book} ${l.ccy} ${l.msg}`).join('\n'));
console.log(`defter: tamam · ${days} gün, ${checks} kontrol · ${Object.entries(books).map(([k, b]) => `${k} ${b.eq.toFixed(2)}`).join(' · ')} · ${Object.entries(seenHow).map(([k, v]) => `${k} ${v}`).join(' · ')} ${never.length ? ` · hiç olmayan: ${never.join(', ')}` : ''} · ${((performance.now() - began) / 1000).toFixed(1)} sn`);
process.exit(0);
