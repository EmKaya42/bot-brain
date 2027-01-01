// What the bot reads (lib/sources.js, lib/news.js): every request answered by hand, so each filter and each "not known" can be tried on its own.
// Run: [V=1] [LIB=<another lib folder>] node scripts/test/veri.mjs [part of a name]
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { clock, fakeTime, run, MIN, HOUR, DAY } from './piyasa.mjs';

const lib = resolve(process.env.LIB || join(import.meta.dirname, '../../lib')), part = f => import(pathToFileURL(join(lib, f)).href);
const T0 = Date.UTC(2026, 11, 20, 10, 7, 30); fakeTime(T0);
const X = await part('sources.js'), { lex, analyzeArticle, newsScores, sameStory, storyKey } = await part('news.js');

// answers: { 'part of the address': (URL, how often asked) => data | Error | { status } }; whatever is not listed is an error of the test
let answers = {}, asked = [];
globalThis.fetch = async (input) => {
  const u = new URL(String(input)), k = Object.keys(answers).find(k => String(u).includes(k)); assert.ok(k, 'beklenmeyen istek ' + u);
  asked.push({ k, u, t: clock.now });
  const a = answers[k](u, asked.filter(x => x.k === k).length);
  if (a instanceof Error) throw a;
  if (a?.status) return new Response('', { status: a.status });
  return new Response(typeof a === 'string' ? a : JSON.stringify(u.host === 'www.okx.com' && !a.code ? { code: '0', data: a } : a), { status: 200 });
};
const on = a => { answers = a; asked = []; clock.now = T0; };
const LEN = { '1m': MIN, '5m': 5 * MIN, '15m': 15 * MIN, '1H': HOUR, '4H': 4 * HOUR };
// OKX's own way: newest first, the running candle marked '0', `after` = only older ones, at most 1,440 candles back
const okxBars = (price = t => 100 + t % 7) => u => {
  const len = LEN[u.searchParams.get('bar')], n = +u.searchParams.get('limit'), after = +(u.searchParams.get('after') || 0), last = Math.floor(T0 / len) * len, out = [];
  assert.ok(n <= 300, 'OKX en çok 300 mum verir');
  for (let t = after ? Math.min(last, Math.ceil(after / len) * len - len) : last; out.length < n && t > last - 1440 * len; t -= len) { const p = price(t); out.push([String(t), String(p), String(p + 1), String(p - 1), String(p + 0.5), '7', '70', '7000', t + len <= T0 ? '1' : '0']); }
  return out;
};
const tick = (id, last, o = {}) => ({ instId: id, last: String(last), bidPx: String(last), askPx: String(last), volCcy24h: '1000', ...o });
const swap = o => ({ instId: 'AAA-USDT-SWAP', settleCcy: 'USDT', state: 'live', instCategory: '1', expTime: '', ...o });
// OKX's statistics: newest first, each row with the time its five minutes began, the last finished ones on top (25 Dec 2026). f(i) → the row's numbers
const rows5 = (n, f, ago = i => (i + 1) * 5 * MIN) => Array.from({ length: n }, (_, i) => [Math.floor(T0 / (5 * MIN)) * 5 * MIN - ago(i), ...f(i)].map(String));
// The contract's closed 15-minute candles, and Binance's of the same coin: oldest first, the running one last. price: (own close, candles ago) → the close there;
// late: ms by which all are older; the four last closed ones rise by chg %
const M15 = 15 * MIN, Q = Math.floor(T0 / M15) * M15, P = ago => 100 * (1 + 0.01 * Math.sin(ago * 1.7) + 0.004 * Math.cos(ago * 0.9)), OWN = Array.from({ length: 149 }, (_, i) => ({ t: Q - (149 - i) * M15, c: P(149 - i) }));
const spot = ({ n = 97, late = 0, price = p => p, buy = 6, vol = 10, chg = 2 } = {}) => Array.from({ length: n }, (_, i) => {
  const ago = n - 1 - i, t = Q - ago * M15 - late, c = x => price(P(x), x); return [t, String(ago === 4 ? c(1) / (1 + chg / 100) : 7), 0, 0, String(ago ? c(ago) : 500), String(ago ? vol : 1e9), t + M15 - 1, 0, 0, String(ago ? buy : 0)];
});
const FLOW = {
  'rubik/stat/taker-volume?': () => rows5(7, i => (i < 6 ? [10, 20] : [1e9, 0])),
  'open-interest-volume': () => rows5(14, i => [i === 0 ? 1050 : i === 12 ? 1000 : 5, 1]),
  'public/funding-rate?': () => [{ fundingRate: '0.0007', settFundingRate: '-0.0003', settState: 'settled' }],
  'binance.vision/api/v3/klines': () => spot(),
};
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-9, `${x}, olması gereken ${y}`);
const item = (title, o = {}) => `<item><title><![CDATA[${title}]]></title><link>https://x</link><pubDate>${new Date(o.t ?? T0).toUTCString()}</pubDate><description>${o.desc || ''}</description></item>`;
const feeds = (a, b, c) => ({ 'www.coindesk.com': () => a, 'cointelegraph.com': () => b, 'decrypt.co': () => c });

const tests = {
  'fiyatlar: son işlem alış-satış aralığının %1\'den fazla dışındaysa yakın uç': async () => {
    on({ 'market/tickers': () => [tick('IN-USDT-SWAP', 98.99, { bidPx: '99.98', askPx: '100' }), tick('LOW-USDT-SWAP', 98.97, { bidPx: '99.98', askPx: '100' }), tick('HI-USDT-SWAP', 101.01, { bidPx: '99.98', askPx: '100' }), tick('HIN-USDT-SWAP', 100.99, { bidPx: '99.98', askPx: '100' }), tick('NOB-USDT-SWAP', 50, { bidPx: '', askPx: '' }), tick('ODD-USDT-SWAP', 50, { bidPx: '60', askPx: '40' })] });
    assert.deepEqual((await X.okxTickers()).prices, { IN: 98.99, LOW: 99.98, HI: 100, HIN: 100.99, NOB: 50, ODD: 50 }); },
  'fiyatlar: boş, sıfır ya da bozuk fiyat fiyat değildir; başka kontratlar sayılmaz; hacim dolar': async () => {
    on({ 'market/tickers': () => [tick('A-USDT-SWAP', ''), tick('B-USDT-SWAP', 0), tick('C-USDT-SWAP', 'x'), tick('D-USD-SWAP', 5), tick('E-USDC-SWAP', 5), tick('F-USDT-SWAP', 2, { volCcy24h: '1500.4' }), tick('G-USDT-SWAP', 2, { volCcy24h: '' })] });
    assert.deepEqual(await X.okxTickers(), { prices: { F: 2, G: 2 }, vols: { F: 3001, G: 0 } }); assert.deepEqual(await X.okxPrices(), { F: 2, G: 2 }); },
  'önemli istek bir kez daha denenir, 1.2 saniye sonra; cevabı değişmeyecek olan denenmez': async () => {
    const ok = [tick('A-USDT-SWAP', 5)];
    for (const bad of [{ status: 500 }, { status: 429 }, new TypeError('fetch failed'), { code: '50011', msg: 'too many', data: [] }]) { on({ 'market/tickers': (u, n) => (n === 1 ? bad : ok) }); assert.deepEqual((await X.okxTickers()).prices, { A: 5 }); assert.equal(asked.length, 2); assert.equal(asked[1].t - asked[0].t, 1200); }
    for (const bad of [{ status: 404 }, { status: 400 }, { code: '51001', msg: 'no such coin', data: [] }]) { on({ 'market/tickers': (u, n) => (n === 1 ? bad : ok) }); await assert.rejects(X.okxTickers()); assert.equal(asked.length, 1); }
    on({ 'market/tickers': () => ({ status: 503 }) }); await assert.rejects(X.okxTickers(), /503/); assert.equal(asked.length, 2); },
  'fiyatlar: bir saatten eski fiyat fiyat değildir': async () => {
    on({ 'market/tickers': () => [tick('OLD-USDT-SWAP', 5, { ts: String(T0 - HOUR - 1) }), tick('OK-USDT-SWAP', 5, { ts: String(T0 - HOUR) }), tick('NEW-USDT-SWAP', 5, { ts: String(T0 + 900) })] }); assert.deepEqual((await X.okxTickers()).prices, { OK: 5, NEW: 5 }); },
  'coin listesi: sadece işlem gören USDT kripto, kaldırılacağı duyurulan ve henüz ön satışta olan coin yok': async () => {
    on({ 'public/instruments': () => [swap({}), swap({ instId: 'BBB-USDT-SWAP', expTime: '0' }), swap({ instId: 'EXP-USDT-SWAP', expTime: String(T0 + DAY) }), swap({ instId: 'TSLA-USDT-SWAP', instCategory: '3' }), swap({ instId: 'SUS-USDT-SWAP', state: 'suspend' }), swap({ instId: 'INV-USD-SWAP' }), swap({ instId: 'UC-USDT-SWAP', settleCcy: 'USDC' }),
      swap({ instId: 'PRE-USDT-SWAP', ruleType: 'pre_market' }), swap({ instId: 'REB-USDT-SWAP', ruleType: 'rebase_contract' }), swap({ instId: 'NOR-USDT-SWAP', ruleType: 'normal' }), swap({ instId: 'YENI-USDT-SWAP', ruleType: 'something new' })] });
    assert.deepEqual(await X.okxCryptoSwaps(), ['AAA', 'BBB', 'NOR', 'YENI']); },
  'mumlar: eskiden yeniye, süren mum bitmemiş sayılır, hacim dolar': async () => {
    on({ 'market/candles': okxBars() }); const k = await X.okxCandles('AAA', '15m', 4), last = Math.floor(T0 / (15 * MIN)) * 15 * MIN, p = 100 + last % 7;
    assert.deepEqual(k.map(c => c.t), [3, 2, 1, 0].map(i => last - i * 15 * MIN)); assert.deepEqual(k.map(c => c.done), [true, true, true, false]); assert.deepEqual(k[3], { t: last, o: p, h: p + 1, l: p - 1, c: p + 0.5, v: 7000, done: false }); assert.equal(asked[0].u.searchParams.get('instId'), 'AAA-USDT-SWAP'); },
  'mumlar: OKX 2 saniyede 40 istek kabul eder, bot en çok 36 gönderir': async () => {
    const go = async (n, at) => { on({ 'market/candles': okxBars() }); clock.now = at; await Promise.all(Array.from({ length: n }, (_, i) => X.okxCandles('C' + i, '1H', 1))); return asked.map(x => x.t - at); }, D = T0 + DAY;
    let t = await go(80, D); assert.deepEqual([0, 35, 36, 71, 72, 79].map(i => t[i]), [0, 0, 2000, 2000, 4000, 4000]);
    t = await go(40, D + 4000); assert.deepEqual([0, 27, 28, 39].map(i => t[i]), [0, 0, 2000, 2000], 'ikinci liste ilkinin hemen ardından');   // 8 of the first list went out just now
    const busy = go(80, D + MIN / 2); setTimeout(() => { clock.now += 1500; }, 1999); t = await busy; assert.deepEqual([36, 71, 72, 79].map(i => t[i]), [3499, 3499, 5499, 5499], 'geç kalan gruptan sonraki, gerçekten gönderildiği andan sayar');   // a busy moment: the second group goes out 1.5 seconds late
    assert.ok((await go(36, D + MIN)).every(x => x === 0), 'bir dakika sonra bekleme yok'); assert.ok((await go(5, D - HOUR)).every(x => x === 0), 'saat geri alınınca bekleme yok'); await go(36, D); assert.ok((await go(5, D - 1)).every(x => x === 0), 'az geri alınınca da'); },
  'boş ya da imkânsız fiyatlı mum kabul edilmez': async () => {
    const good = [String(T0), '10', '11', '9', '10', '1', '1', '1', '1'];
    for (const [i, x] of [[1, ''], [2, ''], [3, ''], [4, ''], [3, '0'], [2, '8'], [4, 'x'], [0, '']]) { const b = [...good]; b[i] = x; on({ 'market/candles': () => [good, b, good] }); await assert.rejects(X.okxCandles('AAA', '1m'), /bozuk mum/, `${i} ${x}`); }
    on({ 'market/candles': () => [good] }); assert.equal((await X.okxCandles('AAA', '1m')).length, 1); },
  'kesinti sonrası mumlar: eksiksiz, gerekirse daha uzun mumla': async () => {
    for (const [ago, bar, pages] of [[16 * MIN, '1m', 1], [3 * HOUR, '1m', 1], [23 * HOUR, '1m', 5], [23.4 * HOUR, '5m', 1], [3 * DAY, '5m', 3], [4.8 * DAY, '5m', 5], [5 * DAY, '15m', 2], [14 * DAY, '15m', 5], [15 * DAY, '1H', 2], [70 * DAY, '1H', 5]]) {
      on({ 'market/candles': okxBars() }); const since = T0 - ago, { k, len } = await X.okxCandlesSince('AAA', since); assert.equal(len, LEN[bar], `${ago / HOUR} saat: ${len / MIN} dk`); assert.ok(asked.length <= pages, `${ago / HOUR} saat: ${asked.length} sayfa`);
      for (let i = 1; i < k.length; i++) assert.equal(k[i].t - k[i - 1].t, len, 'boşluk ya da tekrar'); assert.equal(k[k.length - 1].t, Math.floor(T0 / len) * len); if (ago <= 58 * DAY) assert.ok(k[0].t <= since, `${ago / HOUR} saat: ilk mum geç`); }
    on({ 'market/candles': okxBars() }); assert.equal((await X.okxCandlesSince('AAA', T0 - HOUR, ['5m'])).len, 5 * MIN);
    on({ 'market/candles': (u, n) => (n === 2 ? { status: 500 } : okxBars()(u)) }); assert.ok((await X.okxCandlesSince('AAA', T0 - 10 * HOUR)).k.length >= 600); },
  'kuruşun altındaki fiyat da fiyattır; hiç işlem görmeyen dakika bozuk mum değildir': async () => {
    const p = '0.0000123', flat = [String(T0), p, p, p, p, '0', '0', '0', '1']; on({ 'market/candles': () => [flat] }); assert.deepEqual(await X.okxCandles('PEPE', '1m'), [{ t: T0, o: 0.0000123, h: 0.0000123, l: 0.0000123, c: 0.0000123, v: 0, done: true }]);
    on({ 'market/tickers': () => [tick('PEPE-USDT-SWAP', p), tick('LOW-USDT-SWAP', 0.0000119, { bidPx: p, askPx: '0.0000124' }), tick('ONE-USDT-SWAP', 0.0000127, { bidPx: p, askPx: p })] });
    assert.deepEqual((await X.okxTickers()).prices, { PEPE: 0.0000123, LOW: 0.0000123, ONE: 0.0000123 }); },
  'kısa ara için az mum istenir': async () => {
    on({ 'market/candles': okxBars() }); await X.okxCandlesSince('AAA', T0 - 16 * MIN); const n = +asked[0].u.searchParams.get('limit'); assert.ok(asked.length === 1 && n >= 17 && n <= 20, `16 dakika için ${n} mum`); },
  'ödenen fonlama: gerçekleşen oran, sadece sonra olanlar': async () => {
    on({ 'funding-rate-history': () => [{ fundingTime: '300', realizedRate: '0.001', fundingRate: '0.009' }, { fundingTime: '200', realizedRate: '', fundingRate: '-0.002' }, { fundingTime: '150', realizedRate: 'x', fundingRate: '1' }, { fundingTime: '100', realizedRate: '0.5', fundingRate: '0.5' }] });
    assert.deepEqual(await X.okxFundingHistory('AAA', 100), [{ t: 300, r: 0.001 }, { t: 200, r: -0.002 }]); },
  'günlük alış ve satış: eskiden yeniye, ikinci sütun satış': async () => { on({ 'taker-volume-contract': () => [['20', '7', '9'], ['10', '1', '2']] }); assert.deepEqual(await X.okxTakerDays('AAA'), [{ t: 10, s: 1, b: 2 }, { t: 20, s: 7, b: 9 }]); assert.equal(asked[0].u.searchParams.get('period'), '1Dutc'); assert.equal(asked[0].u.searchParams.get('unit'), '2'); },

  'para akışı: son 6 satır, 1 saatlik açık pozisyon farkı, kapanmış 4 Binance mumu': async () => { on(FLOW); const { binChg, binBuy, ...x } = await X.moneyFlow('AAA', OWN); assert.deepEqual(x, { coin: 'AAA', taker: 2, oiChg: 5, funding: -0.0003 }); near(binBuy, 0.6); near(binChg, 2); },
  'para akışı: satıcı çoksa 1\'in altı; altıncı satır sayılır, yedinci sayılmaz; kısa listede en eski satır; istekler aralıklı': async () => {
    on({ ...FLOW, 'rubik/stat/taker-volume?': () => rows5(7, i => [10, [2, 2, 2, 2, 2, 50, 900][i]]), 'binance.vision/api/v3/klines': () => spot({ vol: 0.1, buy: 0.06 }) });
    const x = await X.moneyFlow('AAA', OWN); assert.equal(x.taker, 1); assert.ok(Math.abs(x.binBuy - 0.6) < 1e-9, 'küçük miktar da işlemdir');
    const q = asked.filter(a => a.u.host === 'www.okx.com'); assert.equal(q.length, 3); for (let i = 1; i < q.length; i++) assert.ok(q[i].t - q[i - 1].t >= 400, 'OKX: 2 saniyede en çok 5 istek');
    const b = asked.find(a => a.u.host === 'data-api.binance.vision').u.searchParams; assert.equal(b.get('limit'), '97'); assert.equal(b.get('interval'), '15m'); assert.equal(b.get('symbol'), 'AAAUSDT');
    on({ ...FLOW, 'rubik/stat/taker-volume?': () => rows5(1, () => [40, 10]) }); assert.equal((await X.moneyFlow('AAA', OWN)).taker, 0.25); },
  'para akışı: OKX satırları 45 dakikadan eskiyse bilinmiyordur; açık pozisyon bir saat önceki satırla kıyaslanır': async () => {   // times in minutes before now
    const at = (key, rows) => async () => { on({ ...FLOW, [key]: () => rows.map(([ago, ...x]) => [T0 - ago * MIN, ...x].map(String)) }); const x = await X.moneyFlow('AAA', OWN); return key.includes('taker') ? x.taker : x.oiChg; }, T = 'rubik/stat/taker-volume?', O = 'open-interest-volume';
    assert.deepEqual([await at(T, [[44.9, 10, 30]])(), await at(T, [[45, 10, 30]])(), await at(T, [[2, 10, 10], [30, 10, 30], [46, 10, 900]])()], [3, null, 2]);
    assert.deepEqual([await at(O, [[2, 110, 1], [61, 9, 1], [62, 100, 1], [63, 7, 1]])(), await at(O, [[44.9, 110, 1], [110, 100, 1]])(), await at(O, [[45, 110, 1], [110, 100, 1]])(), await at(O, [[2, 110, 1], [40, 100, 1]])()].map(x => x && Math.round(x)), [10, 10, null, null]); },
  'para akışı: Binance\'te işlemi durmuş çift bugünü anlatmaz': async () => {   // LIT, DATA and PROS, 25 Dec 2026: the last candles were 315 to 683 days old
    const go = async o => { on({ ...FLOW, 'binance.vision/api/v3/klines': () => (Array.isArray(o) ? o : spot(o)) }); const x = await X.moneyFlow('AAA', OWN); assert.deepEqual([x.taker, x.oiChg], [2, 5]); return [x.binBuy, x.binChg].map(v => v && +v.toFixed(6)); };
    assert.deepEqual(await go({}), [0.6, 2]); assert.deepEqual(await go({ late: 315 * DAY }), [null, null]); assert.deepEqual(await go({ late: M15 }), [null, null], 'son kapanan mum eksik');
    assert.deepEqual(await go(spot().filter((_, i) => i !== 94)), [null, null], 'son dört mumun arasında boşluk'); assert.deepEqual(await go(spot().slice(0, -1)), [0.6, 2], 'süren mum gelmese de'); assert.deepEqual(await go([]), [null, null]);
    // the limit is right at every moment of a quarter hour: just before its end the four candles began 75 minutes ago, just after its start a missing one is noticed
    const when = async (t, o) => { on({ ...FLOW, 'binance.vision/api/v3/klines': () => spot(o) }); clock.now = t - 1350; return (await X.moneyFlow('AAA', OWN)).binBuy; }; near(await when(Q + M15 - 1), 0.6); assert.equal(await when(Q, { late: M15 }), null); },
  'para akışı: aynı kısaltmayla başka bir coin ya da kontratından kopmuş fiyat sayılmaz': async () => {   // AI and INIT, 25 Dec 2026
    // the contract moves in steps of 2, 2, −2, −2 thousandths; `mix` of these steps and of others that go with them exactly half of the time: a pair with that correlation
    const walk = f => { const x = []; let s = 0; for (let i = 0; i <= 96; i++) { x.push(100 * Math.exp(s)); s += 0.002 * f(i); } return ago => x[97 - ago]; }, a = i => [1, 1, -1, -1][i % 4], b = i => [1, -1, -1, 1][i % 4];
    const own = (() => { const p = walk(a); return Array.from({ length: 96 }, (_, i) => ({ t: Q - (96 - i) * M15, c: p(96 - i) })); })();
    const go = async (price, mine = own) => { on({ ...FLOW, 'binance.vision/api/v3/klines': () => spot({ price: (_, ago) => price(ago) }) }); const x = await X.moneyFlow('AAA', mine); assert.equal(x.taker, 2); return x.binBuy != null && x.binChg != null; }, mix = r => walk(i => r * a(i) + Math.sqrt(1 - r * r) * b(i)), far = k => { const p = walk(a); return ago => p(ago) * k; };
    assert.deepEqual([await go(walk(a)), await go(mix(0.55)), await go(mix(0.45)), await go(mix(0)), await go(mix(-1))], [true, true, false, false, false], 'birlikte hareket');
    const trend = f => walk(i => 1.5 + f(i)); assert.deepEqual([await go(trend(a), Array.from({ length: 96 }, (_, i) => ({ t: Q - (96 - i) * M15, c: trend(a)(96 - i) }))), await go(trend(b), Array.from({ length: 96 }, (_, i) => ({ t: Q - (96 - i) * M15, c: trend(a)(96 - i) })))], [true, false], 'ikisi de yükselen iki ayrı coin');
    assert.deepEqual([await go(far(1.029)), await go(far(1.032)), await go(far(0.972)), await go(far(0.969)), await go(far(0.86))], [true, false, true, false, false], 'fiyat farkı');
    assert.deepEqual([await go(walk(a), own.slice(-49)), await go(walk(a), own.slice(-48)), await go(walk(a), null), await go(() => 100, own.map(c => ({ ...c, c: 100 })))], [true, false, false, false], 'yarım günden az ortak mum, grafiksiz, hiç oynamayan fiyat'); },
  'para akışı: gelmeyen, boş ya da işlemsiz veri "bilinmiyor"dur, 0 değil': async () => {
    const none = { taker: null, oiChg: null, funding: null, binBuy: null, binChg: null }, get = async o => { on({ ...FLOW, ...o }); const { coin, ...x } = await X.moneyFlow('AAA', OWN); return x; }, all = f => Object.fromEntries(Object.keys(FLOW).map(k => [k, f]));
    assert.deepEqual(await get(all(() => ({ status: 500 }))), none); assert.deepEqual(await get(all(() => [])), none); assert.deepEqual(await get(all(() => new TypeError('fetch failed'))), none);
    const zero = await get({ 'rubik/stat/taker-volume?': () => rows5(6, () => [0, 0]), 'open-interest-volume': () => rows5(14, () => [0, 0]), 'public/funding-rate?': () => [{}], 'binance.vision/api/v3/klines': () => spot({ vol: 0, buy: 0 }) }); assert.deepEqual([zero.taker, zero.oiChg, zero.funding, zero.binBuy], [null, null, null, null]); near(zero.binChg, 2);
    assert.equal((await get({ 'public/funding-rate?': () => [{ fundingRate: '0.0001', settFundingRate: '', settState: 'settled' }] })).funding, null, 'ilk ödemesi olmamış kontrat'); assert.equal((await get({ 'public/funding-rate?': () => [{ fundingRate: '0.0001', settFundingRate: '0' }] })).funding, 0);
    assert.equal((await get({ 'rubik/stat/taker-volume?': () => rows5(1, () => [0, 50]) })).taker, 50); assert.equal((await get({ 'rubik/stat/taker-volume?': () => ({ status: 500 }) })).funding, -0.0003); },
  'para akışı: sayılar yuvarlanmaz, sınırın azıcık üstü sınırın üstüdür': async () => {   // 0.303% more open interest was cut to 0.30 and lost its vote (limit 0.3); the past-data test counted it
    on({ ...FLOW, 'rubik/stat/taker-volume?': () => rows5(1, () => [10000, 10804]), 'open-interest-volume': () => rows5(14, i => [i === 0 ? 100303 : 100000, 1]), 'binance.vision/api/v3/klines': () => spot({ vol: 10000, buy: 5503, chg: 0.004 }) });
    const x = await X.moneyFlow('AAA', OWN); assert.ok(x.taker > 1.08 && x.oiChg > 0.3 && x.binBuy > 0.55 && x.binChg > 0, JSON.stringify(x)); },
  'balina: 10.000 $ ve üstü işlemler, m = satan taraf': async () => {
    const t = (p, q, m, T = 1) => ({ p: String(p), q: String(q), m, T }); on({ aggTrades: () => [t(100, 100, false), t(100, 99.99, false), t(100, 300, true)] }); assert.deepEqual(await X.whaleFlow('AAA', T0), { buy: 10000, sell: 30000, n: 2, share: 0.8, net: -0.5 }); on({ aggTrades: () => [t(100, 400, false), t(100, 599, true)] }); assert.equal((await X.whaleFlow('AAA', T0)).net, -0.1992, 'net yuvarlandı: −0,2 sınırını geçmiş görünür'); on({ aggTrades: () => [t(100, 100, false), t(100, 99.99, false), t(100, 300, true)] }); await X.whaleFlow('AAA', T0); assert.equal(+asked[0].u.searchParams.get('startTime'), T0 - 30 * MIN);
    on({ aggTrades: (u, n) => (n === 1 ? Array(1000).fill(t(1, 1, false, 77)) : [t(100, 200, false)]) }); assert.equal((await X.whaleFlow('AAA', T0)).net, 1); assert.equal(+asked[1].u.searchParams.get('startTime'), 78); on({ aggTrades: () => [] }); assert.equal((await X.whaleFlow('AAA', T0)).net, null); },
  'balina: sayfa sayfa, en çok 3 sayfa, her sayfa sonuncudan sonra başlar': async () => {
    const page = k => Array.from({ length: 1000 }, (_, i) => ({ p: '100', q: '1', m: false, T: k * 1000 + i })); on({ aggTrades: (u, n) => page(n) }); const w = await X.whaleFlow('AAA', T0);
    assert.equal(asked.length, 3); assert.equal(asked[0].u.searchParams.get('limit'), '1000'); assert.deepEqual(asked.slice(1).map(a => +a.u.searchParams.get('startTime')), [2000, 3000]); assert.deepEqual([w.n, w.share, w.net], [0, 0, null]);
    assert.equal(X.whaleText({ net: 0.504, buy: 12400, sell: 4100 }), 'balina +0.5 ($12k alış / $4k satış)'); assert.equal(X.whaleText({ net: -0.25, buy: 0, sell: 1e6 }), 'balina -0.25 ($0k alış / $1000k satış)');
    assert.equal(X.whaleText({ net: null }), 'balina işlemi yok'); assert.equal(X.whaleText(null), null); },
  'korku ve açgözlülük': async () => { on({ 'alternative.me': () => ({ data: [{ value: '23', value_classification: 'Extreme Fear' }] }) }); assert.deepEqual(await X.fearGreed(), { value: 23, label: 'Extreme Fear' }); },

  'haberler: aynı başlık bir kez, yeniden eskiye, gelmeyen kaynak ötekileri bozmaz': async () => {
    on(feeds(item('Bitcoin &amp; friends', { t: T0 - HOUR }) + item('Same title'), item('SAME TITLE') + item('Newest', { t: T0 + MIN, desc: '<p>Hello&#39;s <b>x</b></p>' }) + item(''), { status: 500 })); const r = await X.fetchNews();
    assert.deepEqual(r.items.map(a => a.title), ['Newest', 'Same title', 'Bitcoin & friends']); assert.equal(r.items[0].desc, "Hello's x"); assert.equal(r.items[2].t, T0 - HOUR - 30 * 1000 + 30 * 1000); assert.equal(r.items[1].src, 'CoinDesk'); },
  'haberler: okunamayan ya da boş gelen kaynak sunucu günlüğüne yazılır, okunan yazılmaz': async () => {
    const warn = console.warn, said = []; console.warn = x => said.push(x);
    try {
      on(feeds(item('Good'), '<!DOCTYPE html><html><title>Checkpoint</title></html>', { status: 429 })); assert.equal((await X.fetchNews()).items.length, 1);
      assert.deepEqual(said.splice(0), ['[news] Cointelegraph: no headlines · answered without any', '[news] Decrypt: no headlines · decrypt.co HTTP 429']);
      on(feeds(item('A'), item('B'), item('C', { t: T0 - 3 * DAY }))); assert.equal((await X.fetchNews()).items.length, 3); assert.deepEqual(said, []);
    } finally { console.warn = warn; } },
  'haberler: her tür boşluk tek boşluk olur, görünmez işaret gider, emoji bozulmaz': async () => {
    const odd = [0x2028, 0x2029, 0x200a, 0x202f, 0x3000, 10].map(c => String.fromCharCode(c)), hidden = [0x200b, 0x2060, 0x2066, 0x2069, 0xfeff].map(c => String.fromCharCode(c));
    on(feeds(item(['Bitcoin', 'rallies', 'as', 'funds', 'flow', 'in', 'again'].map((w, i) => w + (odd[i] || '')).join(''), { t: T0, desc: 'Prices &#8232;rally &#x1F680; and &#X1f680; or &#0;&#x110000;&#xyz; ' + hidden.map(h => h + 'a').join('') }), '', '')); const [a] = (await X.fetchNews()).items;
    assert.equal(a.title, 'Bitcoin rallies as funds flow in again'); assert.equal(a.desc, 'Prices rally \u{1F680} and \u{1F680} or aaaaa'); },
  'haberler: tarihi okunamayan ya da gelecekten gelen başlık haber sayılmaz': async () => {   // it would stay "fresh" for as long as it stands in the feed
    const bare = (title, date) => `<item><title>${title}</title><link>https://x</link>${date}<description></description></item>`;
    on(feeds(bare('No date', '') + bare('Bad date', '<pubDate>dün akşam</pubDate>') + item('Good', { t: T0 - HOUR }), item('In 59 minutes', { t: T0 + 59 * MIN }) + item('In 61 minutes', { t: T0 + 61 * MIN }) + item('Next year', { t: T0 + 365 * DAY }), ''));
    assert.deepEqual((await X.fetchNews()).items.map(a => a.title), ['In 59 minutes', 'Good']); },
  'haberler: özel işaretler, satır sonları, etiketli başlık': async () => {   // Decrypt writes every apostrophe as &#39;
    const raw = (title, desc = '') => `<item id="1"><title type="html">${title}</title><link>https://x</link><pubDate>${new Date(T0).toUTCString()}</pubDate><description>${desc}</description></item>`;
    on(feeds(raw('Don&#39;t &#34;panic&#34;: BTC &lt; $90K &amp;&nbsp;ETH &gt; $3K'), raw('Bitcoin&#8217;s\r\n\t \u00a0 next &#x2019;move&#x27; &unknown; x', 'a'.repeat(400)), '')); const r = await X.fetchNews();
    assert.deepEqual(r.items.map(a => a.title).sort(), ['Bitcoin\u2019s next \u2019move\' &unknown; x', 'Don\'t "panic": BTC < $90K & ETH > $3K']); assert.equal(r.items.find(a => a.desc).desc.length, 280); },
  'haber puanı: canlıda yanlış puanlanmış başlıklar': () => {
    const good = ["Bitcoin's forced selling is over, says analyst who called the crash", 'SEC staff says certain DeFi lending activities don\'t require registration', 'Mercado Bitcoin Reopens Crypto Withdrawals Six Weeks After Hack', 'SEC approves spot Solana ETF', 'Bitcoin recovering from overnight plunge as buyers return'];
    const bad = ["Bitcoin slips below $45,000 as the dollar 'wrecking-ball' rally continues", 'Exchange hacked, $40M stolen', 'Ethereum plunges as ETF outflows continue', 'Hackers drain DeFi protocol in new exploit', 'Bitcoin falls 5% as liquidations pass $1B'], zero = ['Nobody is leaving bitcoin futures even at bear market depths', 'Protocol publishes plan to recover stolen funds: airdrop follows', 'Nvidia stock surges to record'];
    for (const t of good) assert.ok(lex(t).s > 0, `${t}: ${lex(t).s}`); for (const t of bad) assert.ok(lex(t).s <= -1, `${t}: ${lex(t).s}`); for (const t of zero) assert.ok(lex(t).s <= 0, `${t}: ${lex(t).s}`); assert.equal(lex(zero[0]).s, 0); assert.equal(lex(zero[2]).s, 0);
    assert.equal(lex('Airdrop issued by the foundation').s, 0); assert.equal(lex('Bankruptcy ban').s, -5); },
  'haber hangi coin için': () => {
    const c = (title, U = ['BTC', 'PEPE', 'ONE', 'HYPE', 'AB']) => analyzeArticle({ title, desc: '' }, U).coins; assert.deepEqual(c('Bitcoin and Ether rise'), ['BTC', 'ETH']); assert.deepEqual(c('PEPE jumps, ONE thing to know about AB'), ['PEPE']); assert.deepEqual(c('The hype is real'), []); assert.deepEqual(c('HYPE is real'), ['HYPE']); assert.deepEqual(c('A sui generis case'), []);
    const a = analyzeArticle({ title: 'Anthropic Stock Jumps as Claude Maker Secures Deal', desc: '' }); assert.equal(a.crypto, false); assert.equal(analyzeArticle({ title: 'Crypto exchange hacked', desc: 'Rally continues, record high' }).score, -3); assert.equal(analyzeArticle({ title: 'hacked exploit stolen fraud BTC', desc: '' }).score, -4); },
  'haber puanı: 6 saatte e kat azalır, aynı haber bir kez, genel haber en çok ±1': () => {
    const a = (title, score, o = {}) => ({ title, score, t: T0, coins: ['BTC'], ...o }), s = l => newsScores(l, ['BTC', 'ETH'], T0).coins;
    assert.equal(s([a('Bitcoin hacked somewhere', -3)]).BTC.score, -3); assert.equal(s([a('Bitcoin hacked somewhere', -3, { t: T0 - 6 * HOUR })]).BTC.score, -1.1); assert.equal(s([a('Bitcoin hacked somewhere', -3, { t: T0 + HOUR })]).BTC.score, -3); assert.equal(s([a('x', -3)]).ETH.score, 0);
    assert.equal(s([a('CertiK reports $9.6B lost in crypto hacks', -3.8), a('Crypto hacks: $9.6 billion lost, CertiK says', -3)]).BTC.score, -3.4); assert.equal(s([a('Bitcoin exchange hacked in Asia', -3), a('Ethereum bridge exploit drains wallets', -3)]).BTC.score, -6);
    const m = n => Array.from({ length: n }, (_, i) => a(`Story number${i} alpha${i} beta${i} gamma${i}`, -3, { coins: [] })); assert.equal(s(m(1)).ETH.score, -0.9); assert.equal(s(m(4)).ETH.score, -1); assert.equal(s([a('AI stock story', -4, { coins: [], crypto: false })]).BTC.score, 0);
    assert.ok(!sameStory(storyKey('Bitcoin rises to new high'), storyKey('Ethereum falls to yearly low'))); },
};
await run('veri', tests);
