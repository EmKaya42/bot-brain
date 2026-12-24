// Reading the news and the company figures: real headlines whose meaning a person decided (good, bad, nothing), which coin or company they are
// about, how old and repeated news count, news feeds, balance sheets. The sources are made up, the headlines are real ones seen live in Dec 2026.
// Run: [V=1] [LIB=<another lib folder>] node scripts/test/haber.mjs [part of a name]
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fakeTime, run, HOUR, DAY } from './piyasa.mjs';

const lib = resolve(process.env.LIB || join(import.meta.dirname, '../../lib')), part = f => import(pathToFileURL(join(lib, f)).href);
const T0 = Date.UTC(2026, 11, 24, 12, 0); fakeTime(T0);
const { lex, analyzeArticle, newsScores, sameStory, storyKey } = await part('news.js'), { sentiment, tagStocks, newsScore, companyQuery } = await part('stocks/news.js');
const { financials, googleNews, yahooHeadlines, dayChg, chart, pool } = await part('stocks/data.js');
const near = (a, b, what = '', tol = 1e-9) => assert.ok(a != null && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what} ${a}, olması gereken ${b}`);
let answer = () => { throw new Error('beklenmeyen istek'); }, asked = [];
globalThis.fetch = async url => { asked.push(url); const b = answer(new URL(url)); return typeof b === 'number' ? { ok: false, status: b } : { ok: true, status: 200, json: async () => b, text: async () => b }; };

// good: at least +1 · bad: at most -1 · nothing: in between
const meaning = (score, { good = [], bad = [], nothing = [] }) => {
  const wrong = [];
  for (const [l, ok, w] of [[good, s => s >= 1, 'iyi'], [bad, s => s <= -1, 'kötü'], [nothing, s => Math.abs(s) < 1, 'etkisiz']]) for (const t of l) { const s = score(t); if (!ok(s)) wrong.push(`${s} (${w} olmalı) ${t}`); }
  assert.deepEqual(wrong, []);
};

await run('haber', {
  'kripto: başlığın anlamı': () => meaning(t => analyzeArticle({ title: t }).score, {
    good: ['Bitcoin’s forced selling is over, says analyst who called the crash from $126,000', 'Bitcoin ETFs draw $571M in first weekly inflows in seven weeks', 'SEC staff says certain DeFi lending activities don’t require registration',
      'The SEC Just Blessed DeFi Lending—Without Writing a Rule', 'Brazil’s Mercado Bitcoin Reopens Crypto Withdrawals Six Weeks After Hack', 'Live updates: Bitcoin trading near $45,000, recovering from overnight plunge',
      'Bitcoin snaps 9-week losing streak with nearly 3% gain', 'Zcash, Bitcoin Surge As Anthropic Highlights Post-Quantum Cryptography Efforts', "Bitcoin's scariest signal is here and it has a bullish history", 'SEC approves spot Solana ETF', 'Regulators near approval of a Solana ETF'],
    bad: ["Bitcoin slips below $45,000 as the dollar 'wrecking-ball' rally continues. China adds to bad news", 'Bitcoin sinks below $43K as investors pull $780M from ETFs', 'Crypto exchange Paribu halts withdrawals after hot wallet incident',
      'TAC bridge suffers 3rd security breach of 2026 as token plunges 88%', "Live updates: Bitcoin slumps back to $43,000 as dollar's surge picks up steam", 'Live updates: Bitcoin set to re-test lows as stocks and dollar surge',
      'Bitcoin Is Now Down 64% From Its Peak: What Happens Next?', 'XRP falls 19% in a month as sellers keep the upper hand on Binance', 'Bitcoin gives back all of its gains'],
    nothing: ["Nobody is leaving bitcoin futures even at bear market depths. Here's why that matters", 'Bitcoin pares gains after rallying to $49K on Anthropic quantum review', 'CoinDesk sale talk surfaces 3 years after Bullish takeover',
      'Bullish, Equiniti plan to make traditional stocks convertible into digital shares around the clock', 'Texas adopts new power grid fees for Bitcoin miners, AI data centers', 'Dutch Senate passes tax reform, keeps crypto subject to unrealized gains tax',
      'Circle issued new airdrop rules', 'Live updates: Bitcoin reclaims $45,000 as dollar eases and tech stocks rally', 'Drift’s recovery plan goes to a vote', 'Here’s what happened in crypto today'],
  }),
  'kripto: bir haberdeki olumlu özet olumsuz başlığı kurtarmaz, toplam ±4 ile sınırlı': () => {
    const s = (title, desc) => analyzeArticle({ title, desc }).score;
    assert.equal(s('Exchange hacked', 'token rallies'), -3); assert.equal(s('Exchange hacked', 'investors sued'), -4); assert.equal(s('Token rallies', 'and it soars'), 2.5); assert.equal(s('Market update', 'token soars'), 1);
    assert.equal(s('Exchange hacked, funds stolen, bankrupt', ''), -4); assert.equal(lex('Exchange hacked, funds stolen, bankrupt').s, -9); assert.equal(lex('A strong dollar').s, -0.5);
  },
  'kripto: haber hangi coinle ilgili, kriptoyla ilgili mi': () => {
    const who = (title, u = []) => analyzeArticle({ title }, u).coins, U = ['ZEC', 'PEPE', 'ONE', 'NEAR', 'W', 'TAO'];
    assert.deepEqual(who('Solana and Ripple rise, Ether slips'), ['ETH', 'SOL', 'XRP']); assert.deepEqual(who('BITCOIN holds'), ['BTC']); assert.deepEqual(who('Altogether solid linkage of adaptive suites'), []);
    assert.deepEqual(who('ZEC and PEPE jump', U), ['ZEC', 'PEPE']); assert.deepEqual(who('pepe the frog, TAOS town, ONE more thing NEAR you, W shaped', U), []);
    const crypto = title => analyzeArticle({ title }).crypto;
    assert.equal(crypto('Anthropic Stock Jumps as Claude Maker Secures $1.9 Billion Australian Data Center Deal'), false); assert.equal(crypto('Paribu halts token withdrawals'), true); assert.equal(crypto('Dogecoin bridge loses $5 million'), true);
  },
  'kripto: yaş, piyasa haberi, sınır': () => {
    const a = (score, coins, h = 0, o = {}) => ({ title: `haber ${score} ${coins} ${h} ${o.k || ''}`, score, coins, t: T0 - h * HOUR, crypto: true, ...o }), at = (...l) => newsScores(l, ['BTC', 'ZEC'], T0);
    let r = at(a(3, ['BTC'])); assert.deepEqual([r.coins.BTC.score, r.coins.ZEC.score, r.market], [3, 0, 0]); assert.match(r.coins.BTC.top.title, /haber 3/); assert.equal(r.coins.ZEC.top, null);
    near(at(a(3, ['BTC'], 6)).coins.BTC.score, 3 / Math.E, '6 saat', 5e-3); near(at(a(3, ['BTC'], -2)).coins.BTC.score, 3, 'gelecek saatli haber', 1e-9);
    r = at(a(-2, [])); assert.deepEqual([r.coins.BTC.score, r.coins.ZEC.score, r.market], [-0.6, -0.6, -2]);                        // market news: 0.3 for every coin
    r = at(a(-4, [], 0, { title: 'alpha bridge exploit' }), a(-4, [], 0, { title: 'gamma wallet stolen' })); assert.deepEqual([r.coins.ZEC.score, r.market], [-1, -8]);   // at most 1
    assert.equal(at(a(-4, [], 0, { crypto: false })).coins.ZEC.score, 0);                                                          // not about crypto
    r = at(a(1, ['ZEC'], 0, { title: 'zcash upgrade one' }), a(-3, ['ZEC'], 0, { title: 'privacy coin ban' })); assert.equal(r.coins.ZEC.score, -2); assert.equal(r.coins.ZEC.top.title, 'privacy coin ban');
  },
  'kripto: aynı haber iki kaynaktan gelince bir kez sayılır': () => {
    const same = (a, b) => sameStory(storyKey(a), storyKey(b));
    assert.equal(same('Crypto hackers shatter theft records with $9.6B haul in 2026: CertiK', 'Crypto Hack Losses Hit Record $9.6B in 2026 as Binance Heist Dominates: CertiK'), true);
    assert.equal(same('Bitcoin slips below $45,000 as the dollar rally continues', 'Bitcoin slips below $45K as dollar rally continues'), true); assert.equal(same('Bitcoin holds above $45K as tech stocks rally', 'Ether slumps on staking exit queue'), false);
    const l = [['Crypto hackers shatter theft records with $9.6B haul in 2026: CertiK', -4, 0], ['Crypto Hack Losses Hit Record $9.6B in 2026 as Binance Heist Dominates: CertiK', -3, 1]].map(([title, score, h]) => ({ title, score, t: T0 - h * HOUR, coins: ['BTC'], crypto: true }));
    near(newsScores(l, ['BTC'], T0).coins.BTC.score, -3.5, 'ortalama, en yeni saatle'); l[1].t = T0 - 13 * HOUR; near(newsScores(l, ['BTC'], T0).coins.BTC.score, -4 - 3 * Math.exp(-13 / 6), 'yarım günden uzaksa ayrı haber', 5e-3);
    l[1].t = T0 - HOUR; l[1].score = 3; near(newsScores(l, ['BTC'], T0).coins.BTC.score, -4 + 3 * Math.exp(-1 / 6), 'ters yöndeki haber ayrı', 5e-3);
  },
  'hisse: başlığın anlamı, iki dilde': () => meaning(t => sentiment(t).score, {
    good: ['Wolfspeed Stock Soars 37% After Micron Pays a 20% Premium for a Stake', 'Merck (MRK) Nears EU Approval For First Oral PCSK9 Inhibitor', 'Borsa İstanbul haftaya yükselişle başladı: BIST 100 yüzde 0,97 arttı', 'Ahlatcı Yatırım’dan Enerjisa Enerji’ye “AL” tavsiyesi',
      'Astor dipten döndü, %4 yükseldi', 'ASTOR TAVAN OLDU', 'Enflasyon geriledi', 'MICROSOFT RAISES GUIDANCE'],
    bad: ['Federal Investigation Into Tesla Widens', 'INTEL CEO INDICTED', 'Meta Platforms (META) Draws UK Antitrust Probe As Muse Rolls Across Services', 'SK Hynix Sinks Nearly 60% From Peak',
      'Merkez Bankası faizi artırdı', 'Enflasyon yükseldi', 'İflas eden şirkette son durum', 'KAYYUM atandı', 'Kontrolmatik zarar açıkladı', 'Bristol Myers Squibb stock falls on a stroke trial miss'],
    nothing: ['Trump threatens presidential veto to thwart congressional restrictions on war against Iran', 'Tornado Watch Issued for Orlando and Walt Disney World Area This Morning', 'Simply Good Foods (SMPL) Stock Looks Rich Against Its Current Sales Base',
      'Generally, enterprises like surprises', 'Nike unveils jumpsuits, a rallycross shoe and a dropship store', 'Tüpraş (TUPRS) Hisselerinde Ak Yatırım’dan Yüklü Satış Etkisi', 'Görev değişikliği açıklandı', 'Aselsan (ASELS) için 6 hedef fiyat: 625 TL’ye çıkacak mı?'],
  }),
  'hisse: altının, doların ya da petrolün iniş çıkışı hisse haberi değildir': () => {
    meaning(t => sentiment(t).score, {
      nothing: ['ABD Doları 21 ayın rekor seviyesine yükselişinin ardından tükeniş belirtileri gösteriyor', 'Altının Kilogramı 6 Milyon 140 Bin Liraya Düştü', 'ALTIN FİYATLARI 14 KASIM: Gram altın yeni güne düşüşle başladı! Altın fiyatları neden yükselmiyor?', 'Altın ve gümüşte sert düşüş! Fed mesajı piyasaları hareketlendirdi',
        'Dolar 51 TL’yi Aştı! Bir Yılda Yüzde 20,3 Değer Kazandı', '"Gram altın" rekor kırdı', 'Gold rebounds as US dollar rally stalls but faces worst year since 2013 after falling over 15%', 'Gold falls as Fed rate-hike expectations weigh on prices', 'Oil Slumps to a 3-Year Low', 'Bitcoin surges past $50,000', 'The Dollar Gains', 'Petrol fiyatları geriledi'],
      bad: ['Goldman Sachs tumbles', 'Dollar General plunges', 'Petrol Ofisi çöktü', 'Dollar gains, stocks plunge', 'Gold price extends decline as US data bolsters rate hike bets', 'Avroda resesyon', 'Fed’den sonra altın güçlü, endeks sert düştü', 'Citigold sinks'],
      good: ['Oil stocks rally', 'Dolar sakin, BIST 100 rekor kırdı', 'Altın hisseleri tavana gitti', 'Dolar için faiz indirimi beklentisi', 'BIST 100 günü yükselişle kapattı: Dolar 51,42 TL, gram altın 6 bin TL seviyesinde'],
    });
    // one of our companies in it: then it is about the company
    assert.equal(sentiment('Oil giant Exxon jumps', true).score, 1); assert.equal(sentiment('Oil giant Exxon jumps').score, 0); assert.equal(sentiment('Altın üreticisi Koza Altın yükseldi', true).score, 1);
  },
  'hisse: her söz bir kez sayılır, uzun olan önce': () => {
    const s = t => [sentiment(t).score, sentiment(t).hits]; assert.deepEqual(s('Palantir Surges 44%'), [1.5, ['surge']]); assert.deepEqual(s('Şirket kârı arttı'), [2, ['kârı arttı']]); assert.deepEqual(s('Merkez Bankası faizi artırdı'), [-1.5, ['faizi artırdı']]);
    assert.deepEqual(s('Pay geri alım programı'), [1.5, ['geri alım']]); assert.equal(s('bankrupt fraud chapter 11')[0], -4); assert.equal(s('Soars: record high, raises guidance')[0], 4); assert.deepEqual(s(''), [0, []]);
  },
  'hisse: haber hangi şirketle ilgili': () => {
    const L = ['ASTOR.IS', 'TUPRS.IS', 'THYAO.IS', 'CCOLA.IS', 'KO', 'MA', 'V', 'DIS', 'META', 'BRK-B'], who = t => tagStocks(t, L);
    assert.deepEqual(who('Tüpraş ve THY yükseldi'), ['TUPRS.IS', 'THYAO.IS']); assert.deepEqual(who('THYAO’da temettü'), ['THYAO.IS']); assert.deepEqual(who('Coca-Cola İçecek büyüdü'), ['CCOLA.IS', 'KO']); assert.deepEqual(who('Coca-Cola raises prices'), ['KO']);
    assert.deepEqual(who('MA in history, V-shaped recovery, THYroid, metadata, disaster, KASTOR, ALUMETA, ADIS'), []); assert.deepEqual(who('Mastercard and Visa sued, Berkshire buys'), ['MA', 'V', 'BRK-B']); assert.deepEqual(who("Disney's park, Meta Platforms (META)"), ['DIS', 'META']);
    assert.equal(companyQuery('TUPRS.IS'), '"Tüpraş" OR "TUPRS"'); assert.equal(companyQuery('V'), '"Visa"'); assert.equal(companyQuery('AMD'), '"AMD"');
  },
  'hisse: haberlerin ortalaması, eskiyen haber': () => {
    const n = (...l) => newsScore(l.map(([score, h = 0]) => ({ score, t: T0 - h * HOUR })), T0);
    assert.equal(n([-3]), -3); assert.equal(n([-3], [0]), -1.5); near(n([-3, 24]), -3 / Math.E, 'bir günlük', 5e-3); assert.equal(n(), 0); assert.equal(n([2, -5]), 2);
  },
  'haber akışı: başlık, kaynak, tarih, işaretler': async () => {
    answer = u => (u.host === 'news.google.com' ? '<rss><channel><title>x</title><item><title><![CDATA[Meta &amp; Disney: &quot;a &lt;big&gt; deal&quot; - The Paper]]></title><link>https://a.b/c?d=1&amp;e=2</link><pubDate>Thu, 24 Dec 2026 09:30:00 GMT</pubDate><source url="https://p.q">The Paper</source></item>'
      + '<item><title>Short - Src</title><link>https://a.b/s</link><pubDate>bozuk</pubDate></item><item><link>https://a.b/untitled</link></item><item><title>A longer headline without a source tag - Gazete</title><link>l</link><pubDate>Wed, 23 Dec 2026 09:30:00 GMT</pubDate></item></channel></rss>'
      : '<rss><item><title>Nvidia &#39;rises&#39;</title><link>https://y/1</link><pubDate>Thu, 24 Dec 2026 08:00:00 +0000</pubDate></item></rss>');
    asked = []; const g = await googleNews('Disney', { hl: 'en-US', gl: 'US', ceid: 'US:en' });
    assert.deepEqual(g, [{ title: 'Meta & Disney: "a <big> deal"', link: 'https://a.b/c?d=1&e=2', t: Date.UTC(2026, 11, 24, 9, 30), src: 'The Paper' }, { title: 'Short - Src', link: 'https://a.b/s', t: 0, src: null }, { title: 'A longer headline without a source tag', link: 'l', t: Date.UTC(2026, 11, 23, 9, 30), src: 'Gazete' }]);
    assert.match(decodeURIComponent(asked[0]), /q=Disney when:2d&hl=en-US&gl=US&ceid=US:en/); assert.deepEqual(await yahooHeadlines(['NVDA', 'BRK-B']), [{ title: "Nvidia 'rises'", link: 'https://y/1', t: Date.UTC(2026, 11, 24, 8), src: 'Yahoo Finance' }]); assert.match(decodeURIComponent(asked[1]), /s=NVDA,BRK-B&/);
    answer = () => 503; await assert.rejects(googleNews('x', {}), /news\.google\.com HTTP 503/);
  },
  'bilanço: son 12 ay, büyüme, nakit, borç': async () => {
    const S = (o, extra = []) => { answer = () => ({ timeseries: { result: [...Object.entries(o).map(([k, v]) => ({ meta: { type: [k] }, [k]: v.map((x, i) => (x == null ? null : { asOfDate: `2026-0${i + 1}-30`, reportedValue: { raw: x } })) })), ...extra] } }); return financials('AAPL'); };
    // eight quarters: the last four against the four before
    let f = await S({ quarterlyTotalRevenue: [10, 10, 10, 10, 12, 12, 12, 14], quarterlyNetIncome: [1, 1, 1, 1, -1, -1, -1, -2], quarterlyCashAndCashEquivalents: [5, 7], quarterlyCashCashEquivalentsAndShortTermInvestments: [6, 9], quarterlyTotalDebt: [4, 3], quarterlyFreeCashFlow: [1, 2, 3, 4], quarterlyStockholdersEquity: [50], trailingMarketCap: [1000, 1100] });
    assert.deepEqual([f.revenue, f.netIncome, f.cash, f.debt, f.netCash, f.equity, f.fcf, f.mcap, f.asOf], [50, -5, 9, 3, 6, 50, 10, 1100, '2026-08-30']); near(f.revGrowth, 0.25); near(f.niGrowth, -2.25); near(f.margin, -0.1);
    // five quarters: the last one against the same one a year before; a loss that becomes a profit is growth
    f = await S({ quarterlyTotalRevenue: [10, 11, 12, 13, 15], quarterlyNetIncome: [-2, 1, 1, 1, 1] }); assert.equal(f.revenue, 51); near(f.revGrowth, 0.5); assert.equal(f.netIncome, 4); near(f.niGrowth, 1.5); assert.deepEqual([f.cash, f.debt, f.netCash, f.fcf, f.mcap], [null, null, null, null, null]);
    f = await S({ quarterlyNetIncome: [-2, -2, -2, -2, 1, 1, 1, 1] }); near(f.niGrowth, 1.5); assert.equal(f.asOf, '2026-08-30');
    // only years; a bank reports operating revenue instead
    f = await S({ annualOperatingRevenue: [80, 100], annualNetIncome: [20, 10], annualCashAndCashEquivalents: [3], annualTotalDebt: [5] }); assert.deepEqual([f.revenue, f.netIncome, f.cash, f.netCash, f.asOf], [100, 10, 3, -2, '2026-02-30']); near(f.revGrowth, 0.25); near(f.niGrowth, -0.5); near(f.margin, 0.1);
    // nothing, empty places, a zero a year ago
    f = await S({}); assert.deepEqual([f.revenue, f.netIncome, f.margin, f.revGrowth, f.niGrowth, f.asOf], [null, null, null, null, null, null]); f = await S({ annualTotalRevenue: [null, 0, 30], annualNetIncome: [5] }, [{ meta: { type: ['quarterlyTotalDebt'] } }]); assert.deepEqual([f.revenue, f.revGrowth, f.niGrowth, f.debt], [30, null, null, null]);
    answer = () => 404; await assert.rejects(financials('X'), /HTTP 404/);
  },
  'grafik: bozuk günler atılır, günlük değişim': async () => {
    const day = 86400, t = [1, 2, 3, 4].map(i => T0 / 1000 - (4 - i) * day), q = { open: [10, 0, 11, 12], high: [11, 0, 12, 13], low: [9, 0, 10, 11], close: [10, 0, null, 12.5], volume: [5, 0, 5, null] };
    answer = () => ({ chart: { result: [{ meta: { regularMarketPrice: 12.5, regularMarketTime: T0 / 1000, longName: 'A.Ş.', currency: 'TRY' }, timestamp: t, indicators: { quote: [q] }, events: { dividends: { a: { date: t[2], amount: 0.5 }, b: { date: t[1], amount: 0 } }, splits: { a: { date: t[1], numerator: 3, denominator: 2 }, b: { date: t[2], numerator: 1, denominator: 0 } } } }] } });
    const c = await chart('A.IS'); assert.deepEqual(c.k.map(x => [x.c, x.v]), [[10, 5], [12.5, 0]]); assert.deepEqual(c.divs, [{ t: t[2] * 1000, amount: 0.5 }]); assert.deepEqual(c.splits, [{ t: t[1] * 1000, ratio: 1.5 }]); assert.equal(c.time, T0);
    near(dayChg(c), 0.25, 'son mum bugünün'); near(dayChg({ ...c, price: 15 }), 0.2, 'son mum dünün'); assert.equal(dayChg({ k: [], price: 1 }), null); assert.equal(dayChg({ k: c.k }), null);
    const got = await pool([1, 2, 3], 2, async x => { if (x === 2) throw new Error('iki'); return x * 10; }); assert.deepEqual(got, [10, { error: 'iki' }, 30]);
  },
});
