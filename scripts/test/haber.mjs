// Reading the news and the company figures: real headlines whose meaning a person decided (good, bad, nothing), which coin or company they are
// about, how old and repeated news count, news feeds, balance sheets. The sources are made up, the headlines are real ones seen live in Dec 2026.
// Run: [V=1] [LIB=<another lib folder>] node scripts/test/haber.mjs [part of a name]
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fakeTime, run, HOUR, DAY } from './piyasa.mjs';

const lib = resolve(process.env.LIB || join(import.meta.dirname, '../../lib')), part = f => import(pathToFileURL(join(lib, f)).href);
const T0 = Date.UTC(2026, 11, 24, 12, 0); fakeTime(T0);
const { lex, analyzeArticle, coinsIn, newsScores, sameStory, storyKey } = await part('news.js'), { sentiment, tagStocks, newsScore, companyQuery } = await part('stocks/news.js');
const { financials, googleNews, yahooHeadlines, dayChg, chart, pool } = await part('stocks/data.js');
const near = (a, b, what = '', tol = 1e-9) => assert.ok(a != null && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what} ${a}, olması gereken ${b}`);
let answer = () => { throw new Error('beklenmeyen istek'); }, asked = [];
globalThis.fetch = async url => { asked.push(url); const b = answer(new URL(url)); return typeof b === 'number' ? { ok: false, status: b } : { ok: true, status: 200, json: async () => b, text: async () => b }; };

// The names CoinGecko gives to the coins the bot can trade (30 Dec 2026, every one checked by its price): a second source for the table in lib/news.js.
const COINGECKO = `
  BTC Bitcoin; ETH Ethereum; SOL Solana; DOGE Dogecoin; XRP XRP; BCH Bitcoin Cash; DOOD Doodles; ZEC Zcash; 2Z DoubleZero; A Vaulta; AAVE Aave; ACU Acurast; ADA Cardano; AEVO Aevo; AGLD Adventure Gold; AI Gensyn; AIXBT aixbt;
  AKE Akedo; ALGO Algorand; ALLO Allora; ANIME Animecoin; APE ApeCoin; APT Aptos; AR Arweave; ARB Arbitrum; ARX Arcium; ASTER Aster; ATH Aethir; ATOM Cosmos Hub; AVAX Avalanche; AVNT Veranta; AXIS Axis Robotics;
  AXS Axie Infinity; AZTEC Aztec; BEAT Audiera; BERA Berachain; BICO Biconomy; BILL Billions Network; BIO Bio Protocol; BLUR Blur; BNB BNB; BOME BOOK OF MEME; BONK Bonk; BREV Brevis; BSB Block Street; BTW Bitway; CELO Celo;
  CFX Conflux; CHIP USD.AI; CHZ Chiliz; COAI ChainOpera AI; COMP Compound; CP Cluster Protocol; CRO Cronos; CRV Curve DAO; CVX Convex Finance; DASH Dash; DGAI DGrid AI; DNA NeoSoul; DOS DAPPOS; DOT Polkadot; DYDX dYdX;
  EDEN OpenEden; EDGE edgeX; EGLD MultiversX; EIGEN EigenCloud (prev. EigenLayer); ENA Ethena; ENJ Enjin Coin; ENS Ethereum Name Service; ETC Ethereum Classic; ETHW EthereumPoW; ETHFI Ether.fi; F SynFutures; FARTCOIN Fartcoin;
  FET Artificial Superintelligence Alliance; FIL Filecoin; FOGO Fogo; GLM Golem; GPS GoPlus Security; GRT The Graph; HBAR Hedera; HMSTR Hamster Kombat; HUMA Huma Finance; HYPE Hyperliquid; ICP Internet Computer; IMX Immutable;
  INJ Injective; IRYS Irys; JCT Janction; JTO Jito; JUP Jupiter; KGEN KGeN; KII KiiChain; KMNO Kamino; KSM Kusama; LA Lagrange; LAYER Solayer; LDO Lido DAO; LIGHT Bitlight; LINK Chainlink; LINEA Linea; LPT Livepeer;
  LQTY Liquity; LTC Litecoin; LUNA Terra; MANA Decentraland; MASK Mask Network; ME Magic Eden; MEGA MegaETH; MERL Merlin Chain; METIS Metis; MET Meteora; MINA Mina Protocol; MON Monad; MOODENG Moo Deng; MORPHO Morpho;
  NEAR NEAR Protocol; NEIRO Neiro; NMR Numeraire; NOT Notcoin; ONDO Ondo; ONE Harmony; OPG OpenGradient; PARTI Particle Network; PENGU Pudgy Penguins; PENDLE Pendle; PEOPLE ConstitutionDAO; PEPE Pepe; PI Pi Network; PLUME Plume;
  POPCAT Popcat; PROS Pharos; PUMP Pump.fun; PYTH Pyth Network; QTUM Qtum; RAVE RaveDAO; RAY Raydium; ROBO Fabric Protocol; RSR Reserve Rights; SAHARA Sahara AI; SAND The Sandbox; SEI Sei; SHELL MyShell; SHIB Shiba Inu;
  SNX Synthetix; SPACE Spacecoin; SPX SPX6900; SSV SSV Network; STRK Starknet; STX Stacks; SUI Sui; SUSHI Sushi; SYRUP Maple Finance; TAO Bittensor; THETA Theta Network; TIA Celestia; GRAM Gram (prev. Toncoin);
  TRB Tellor Tributes; TRUMP Official Trump; TRUTH Swarm Network; TRX TRON; UB Unibase; UNI Uniswap; VANA Vana; VIRTUAL Virtuals Protocol; VVV Venice Token; W Wormhole; WCT WalletConnect Token; WET HumidiFi; WIF dogwifhat;
  WLD Worldcoin; WLFI World Liberty Financial; XDP Doppler Finance; XLM Stellar; XTZ Tezos; YB Yield Basis; YGG Yield Guild Games; ZAMA Zama; ZBT ZEROBASE; ZEN Horizen; ZETA ZetaChain; ZIL Zilliqa; ZK ZKsync; ZKP zkPass;
  ZORA Zora; ZRO LayerZero; ZRX 0x Protocol`;
// good: at least +1 · bad: at most -1 · nothing: in between
const meaning = (score, { good = [], bad = [], nothing = [] }) => {
  const wrong = [];
  for (const [l, ok, w] of [[good, s => s >= 1, 'iyi'], [bad, s => s <= -1, 'kötü'], [nothing, s => Math.abs(s) < 1, 'etkisiz']]) for (const t of l) { const s = score(t); if (!ok(s)) wrong.push(`${s} (${w} olmalı) ${t}`); }
  assert.deepEqual(wrong, []);
};

// The points of every word, written a second time: a changed point is a decision, not an accident. ! = only as a whole word, otherwise also as the
// beginning of a longer one; ~ = up or down, which says nothing about shares when the headline is about gold or the dollar.
const CRYPTO = `rug pull -3, vulnerab -1, scam -2, hacked -3, hack! -3, hacks! -3, hackers stole -3, hackers drain -3, exploit -3, drained -3, stolen -3, heist -3, bankrupt -3, insolven -3, delist -3, fraud -2, lawsuit -2, sues! -2, sued! -2, indict -2,
  crackdown -2, bans! -2, ban! -2, outage -2, halts! -2, halted! -2, halting! -2, suspend -2, plunge -2, crash -2, tumble -1.5, slump -1.5, sell-off -1.5, selloff -1.5, outflow -1.5, probe -1.5, investigation -1.5, dump -1.5, liquidat -1, bearish -1, warning -1,
  warns! -1, fears! -1, drop -1, falls! -1, fell! -1, slides! -1, slide! -1, slips! -1, slipped! -1, sliding -1, dips! -1, dipped! -1, sink -1.5, sank! -1.5, charges! -1.5, declin -1, downside -1, downturn -1, bear market -1.5, could fall -1, may fall -1,
  freez -2, frozen -2, in limbo -1, falling! -1, pain! -1, sanction -1.5, attack -1.5, pauses withdrawals -2, shuts down -2, collapse -2, breach -2, flaw -1, malware -1.5, leak -1, exposed! -1, losing streak -1, weigh on -1, weighs on -1, struggl -1,
  re-test lows -1, retest lows -1, new lows -1, bad news -1, bad sign -1, overissu -0.5, over-issu -0.5, all-time high 2, record high 2, approves! 2, approved! 2, soars! 2, soar! 2, inflow 1.5, surge 1.5, surging 1.5, rally 1.5, rallies 1.5, rallied 1.5, breakout 1.5,
  rebound 1, recover 1, bounce 1, jumps! 1, jumped! 1, gains! 1, gain! 1, climbs! 1, rises! 1, partnership 1, adoption 1, upgrade 1, bullish 1, accumulat 1, buys! 1, launch 0.5`;
const SHARES = `iflas -3, konkordato -3, kayyum -3, manipülasyon -2.5, soruşturma -2, gözaltı -2, tutuklan -2, işlem yasağı -2, spk ceza -2, para cezası -1.5, dava -1, zarar açıkladı -2, zarara geçti -2, net zarar -1.5, sert düş~ -2, çöktü~ -2, çöküş~ -2,
  satış baskısı~ -1.5, taban oldu -2, tabana -1.5, değer kaybı~ -1, geriledi~ -1, düştü~ -1, düşüş~ -1, kaybetti~ -1, endişe -1, risk -0.5, sat tavsiyesi -1.5, not indirimi -1.5, faiz artırımı -1.5, faizi artırdı -1.5, enflasyon yükseldi -1, kur şoku -2,
  resesyon -1.5, grev -1, rekor~ 1.5, tavan oldu 2, tavana 1.5, yükseldi~ 1, yükseliş~ 1, arttı~ 1, artırdı~ 1, kazandı~ 1, kârı arttı 2, karı arttı 2, kâr açıkladı 1.5, temettü 1, bedelsiz 1.5, geri alım 1.5, ihale 0.5, sözleşme imzaladı 1.5,
  anlaşma imzaladı 1.5, sipariş aldı 1.5, ihracat 0.5, al tavsiyesi 1.5, hedef fiyat 0.3, not artırımı 1.5, faiz indirimi 1.5, faizi indirdi 1.5, enflasyon geriledi 1, toparlandı~ 1, güçlü~ 0.5, bankrupt -3, chapter 11 -3, fraud -2.5, indict -2,
  fda rejects -1.5, investigation -1.5, probe -1.5, antitrust -1.5, lawsuit -1.5, sued -1.5, recall -1.5, layoff -1, job cuts -1, cuts guidance -2, lowers guidance -2, cuts forecast -2, misses -1.5, missed estimates -1.5, downgrade -1.5, warns -1.5, weak demand -1.5,
  plunge~ -2, sinks~ -1.5, tumble~ -1.5, slump~ -1.5, sell-off~ -1.5, selloff~ -1.5, falls!~ -1, drops!~ -1, slides!~ -1, declin~ -1, fears -1, recession -1.5, tariff -1, rate hike -1.5, hot inflation -1.5, record high~ 2, all-time high~ 2, soars!~ 2,
  surge~ 1.5, jumps!~ 1, rallies!~ 1.5, rally!~ 1, gains!~ 1, rises!~ 1, climbs!~ 1, beats! 1.5, tops estimates 1.5, raises guidance 2, raises forecast 2, upgrade 1.5, buyback 1.5, dividend 0.5, strong demand 1, wins contract 1.5, approval 1.5,
  approves 1.5, rate cut 1.5, cools! 0.5, rebound~ 1, outperform 1`;
const words = (list, score) => { for (const x of list.split(/,\s+/)) {
  const [, w, whole, move, v] = x.match(/^(.+?)(!?)(~?) (-?[\d.]+)$/); assert.equal(score('x ' + w), +v, w); assert.equal(score(`x ${w}zz`), whole ? 0 : +v, `${w}zz: ${whole ? 'başka bir söz' : 'aynı sözün eki'}`);
  if (!/[ -]/.test(w)) assert.equal(score('x z' + w), 0, `z${w}: sözün ortası`); if (score === share) assert.equal(score('Altın ' + w), move ? 0 : +v, `altın haberi: ${w}`);
} };
const share = t => sentiment(t).score;

await run('haber', {
  'kripto: her sözün puanı': () => { words(CRYPTO, t => lex(t).s); assert.equal(CRYPTO.split(',').length, 117);                       // and four patterns:
    const s = t => lex(t).s, all = (v, ...l) => { for (const t of l) assert.equal(s(t), v, t); };
    all(-1.5, 'Investors pull $5M from funds', 'Traders pulled $1.2 billion out of it', 'Whales pulling $30 mn of tokens', 'ETH down 5%', 'ETH down 12.5% now'); all(0, 'Investors pull $5 from it', 'They pull 5M from it', 'down 5 places');
    all(1.5, 'Bank adopts bitcoin', 'Firm adopts a new crypto policy', 'City adopts the blockchain'); all(0, 'City adopts bike lanes', 'Firm adopts a very new crypto policy', 'gains tax', 'gain tax', 'less gains', 'less gain');
    all(-1, 'It gives up gains', 'It pares most of its early gains', 'Coin erased all of the weekly gains', 'It wipes out gains');
    // what became of the dollar, of shares or of bonds: the last one named in the last five words of the clause, or right behind the word
    all(-0.5, 'Dollar surges', 'The dollar index still surges', 'A surge in the dollar', 'Yields jumped', 'Rally in treasury yields', 'Surge in US bond yields', 'Surge in yields'); all(0, 'Nvidia surges', 'Stocks and oil surge', 'A surge in the S&P 500', 'Gains for US stocks', 'Rally in bond prices', 'Rally in bonds');
    // so with a fall; a hack stays a hack whoever is named before it; a crypto word joined to the other asset means both
    all(0.5, 'Dollar falls', 'Yields drop', 'A slide in the dollar'); all(0, 'Oil slides', 'Stocks plunge', 'Nvidia shares hit new lows', 'Gold down 5%', 'Bitcoin steady, oil slides', 'Bitcoin steady as gold and silver tumble'); all(-3, 'Nvidia hack', 'Stocks and oil exploit'); all(-2, 'Gold falls and bitcoin plunges', 'Stocks fraud');
    all(-1, 'Bitcoin and stocks slide', 'Crypto, US tech stocks slide', 'Ether & gold both sharply drop', 'Oil slides, bitcoin slips'); all(1.5, 'Bitcoin, stocks surge', 'XRP and gold surge'); all(0, 'Bitcoin and three more big stocks slide', 'Bitcoin, stocks then all day long slide');
    // flows into funds, flows that turn round
    all(1.5, 'Ether ETFs took in $90 million', 'Spot ETF drew $1.2 billion', 'Crypto funds attracted $5M', 'ETPs pull in $3bn', 'ETFs draw $5M in new inflows'); all(0, 'Firm took in $90 million', 'ETFs drew 90 million people', 'ETFs took in $90');
    all(0, 'ETFs snap five-day outflow streak', 'Funds end six weeks of outflows', 'Reversing outflows', "It broke last week's long run of outflows", 'ETFs snap 12-day inflow streak', 'It halts the outflows', 'It halted a run of outflows', 'It halted inflows'); all(-1.5, 'ETFs end week with outflows', 'Funds reverse to outflows', 'It ended a very long and sad week of outflows'); all(1.5, 'ETFs end week with inflows');
    // stolen money found, frozen or given back; a freeze of withdrawals is something else
    all(0, 'Tether freezes $3M in stolen USDT', 'Police seize about $5 million of stolen crypto', 'Thief returns the hacked coins', 'Firm recovers looted funds'); all(-5, 'Exchange freezes withdrawals after $30M stolen'); all(-3, 'Funds stolen again'); all(-4, 'Police freeze $5M in fraud');
    all(1.5, 'Stocks fall, bitcoin surges', 'Oil and then as before the market surges', 'A surge in bitcoin', 'Dollar: token surge', 'Nvidia waits while this surges'); all(1.5, 'Stocks one two three four five surge'); all(1, 'Dollar and ether surge'); all(0, 'Stocks one two three four surge');
    all(-0.5, 'Stronger dollar', "The dollar's sharp new rise", 'Dollar strength'); all(-0.5, 'Dollar gains');                               // counted once
    // the end of something bad; a hack stays a hack
    all(2, 'The crash is over', 'Panic may be behind us', 'The worst is over'); all(0, 'It recovers funds', 'It recovered the lost funds', 'A recovery plan'); all(1, 'It recovers from the crash', 'Coin rebounds from a sharp sell-off'); all(-3, 'It snaps losing streak after hack');
    all(1, 'Exchange resumes trading after hack', 'Bridge restores full operations after an outage'); all(-3, 'Hack even in winter'); all(0, 'Quiet even after a hack', 'Holding even through crash'); all(1, 'Even in a crash it gains'); all(1.5, 'CFTC grants no-action relief', 'It does not require a licence', 'The regulator just blessed it');
    all(2, 'ETF gets approval', 'Approval of the new ETF', 'MiCA body approving it'); all(0, 'Holders approve a plan'); assert.deepEqual(lex('Hack at bridge').hits, ['hack']); },
  'kripto: onay, onaylanan şey kadar iyidir (kelimeler ikinci kez yazıldı)': () => {
    const counts = t => lex(t).hits.some(h => h.startsWith('approve')), bad = 'tariff tariffs sanction sanctions moratorium moratoriums ban bans arrest arrests extradition extraditions complaint complaints indictment indictments lawsuit lawsuits class_action class_actions kill_switch liquidation wind-down wind_down winddown crackdown restriction restrictions curbs seizure seizures forfeiture forfeitures fine fines penalty penalties strike strikes attack attacks hike hikes reissuance layoff layoffs job_cuts'.split(' ').map(w => w.replace('_', ' '));
    for (const w of bad) { assert.equal(counts(`DAO approves ${w}`), false, w); assert.equal(counts(`DAO approved a very big new $5.5B ${w}`), false, w); assert.equal(counts(`DAO approves a very big and new long ${w}`), true, `${w}: altıncı sözden sonra`); assert.equal(counts(`DAO approves ${w}zz`), true, `${w}zz`); assert.equal(counts(`DAO approves plan for ${w}`), true, `plan for ${w}`);
      assert.equal(counts(`New ${w} approved`), false, w); assert.equal(counts(`The ${w} to the US approved`), false, w); assert.equal(counts(`The ${w} in one two three approved`), true, `${w}: dördüncü sözden sonra`); for (const c of ['as', 'while', 'but', 'after']) assert.equal(counts(`The ${w} ${c} plan approved`), true, `${w} ${c}`); }
    for (const w of ['lifting of', 'easing', 'ease of', 'eases', 'ending', 'end of', 'ends', 'removal of', 'repeal of', 'reversal of', 'scrapping', 'reduced', 'refund of', 'relief from', 'exemption from', 'pause of', 'suspension of', 'dismissal of', 'settlement of', 'dropping']) { assert.equal(counts(`Court approves ${w} sanctions`), true, w); assert.equal(counts(`Court approves the one two three four ${w} sanctions`), true, w); }
    assert.deepEqual(['Court approves sanctions relief', 'Court approves a sanctions exemption', 'Senate approves new big tariff and steel refunds', 'Senate approves new big tariff and some steel refunds'].map(counts), [true, true, true, false]);
    assert.deepEqual(['Court approves sale of $5M in coins', 'Court approves sales of $5M in coins', 'Estate approved to sell coins', 'Estate approved to liquidate coins', 'Court approving extradition as it approves it'].map(counts), [false, false, false, false, false]); assert.deepEqual(['DAO approves sale of new coins', 'Firm approved to selloff', 'Senate approves CBDC ban', 'DAO approves fine-tuning'].map(counts), [true, true, true, true]);
    for (const w of ['not', 'never', "isn't", 'hasn’t']) for (const m of ['', ' yet', ' been', ' yet been']) assert.equal(counts(`Plan ${w}${m} approved`), false, w + m); assert.equal(counts('Nothing yet: plan approved'), true);
    for (const w of ['False claim', 'It falsely said', 'Fake report', 'What if', 'Unless', 'Whether', 'Once']) for (const x of ['approves', 'approved', 'gets approval of the ETF']) { assert.equal(lex(`${w} the DAO ${x}`).s, 0, `${w} ${x}`); if (!/fals|fake/i.test(w) || !/ /.test(x)) for (const c of ',;:') assert.equal(lex(`${w} one${c} the DAO ${x}`).s, 2, `${w}${c} ${x}`); }
    assert.equal(counts('Once-tiny plan approved'), true); assert.equal(lex('SEC approves ban on an ETF').s, -2); assert.equal(lex('SEC approves an ETF').s, 4); },
  'kripto: kötü bir şeyin artması iyi haber, azalması kötü haber değildir (kelimeler ikinci kez yazıldı)': () => {
    const ill = { hacks: -3, hacking: 0, theft: 0, thefts: 0, phishing: 0, scams: -2, fraud: -2, frauds: -2, crime: 0, crimes: 0, exploits: -3, attacks: -1.5, 'rug pulls': -3, losses: 0, liquidations: -1, outflows: -1.5, inflation: 0, unemployment: 0, layoffs: 0, shorts: 0, 'short positions': 0, 'short interest': 0, 'short bets': 0, volatility: 0, difficulty: 0 };
    const up = { surge: 1.5, soar: 2, jumps: 1, jumped: 1, climbs: 1, rises: 1, 'hit all-time high': 2, 'at record high': 2 }, down = { plunge: -2, crash: -2, tumble: -1.5, slump: -1.5, drop: -1, falls: -1, fell: -1, slides: -1, slips: -1, dipped: -1, sink: -1.5, sank: -1.5, decline: -1 };
    for (const [w, v] of Object.entries(ill)) {
      for (const m of Object.keys({ ...up, ...down })) { const s = lex(`Crypto ${w} ${m}`).s; assert.ok(s === v || (s === 0 && m in down), `${w} ${m}: ${s}`); }
      for (const m of ['hit a new', 'hits its', 'reach an', 'reaches another', 'reached a fresh', 'set a new', 'sets their', 'at an', 'near a', 'nears a', 'to an', 'surge to a', 'soar to an', 'jumped by 9% to a', 'climbs more than 9.5% to', 'rises over 9% to', 'rose nearly 9% to another', 'surged about 9% to', 'climbed almost 9% to a new', 'have hit a', 'has reached an', 'had set a']) for (const h of ['all-time high', 'record high']) assert.equal(lex(`Crypto ${w} ${m} ${h}`).s, v, `${w} ${m} ${h}`);
      for (const m of ['Surge', 'Jump', 'Rise', 'Gain', 'Record high', 'Drop', 'Decline', 'Plunge', 'Slump', 'Slide']) for (const x of ['in', 'of', 'in the crypto', 'of crypto-linked']) assert.equal(lex(`${m} ${x} ${w}`).s, v, `${m} ${x} ${w}`);
      for (const m of 'fall falls fell falling drop drops dropped dropping decline declines declined declining decrease decreases decreased decreasing slow slows slowed slowing slow_down ease eases eased easing cool cools cooled cooling plunge plunges plunged slump slumps slumped slid slide slides shrink shrinks shrank down'.split(' ').map(x => x.replace('_', ' ')))
        for (const h of ['', ' have', ' has', ' had', ' are', ' were', ' is', ' was']) assert.equal(lex(`Crypto ${w}${h} ${m} 12%`).s, 0, `${w}${h} ${m}`);
      for (const l of [' and', ' from', ' through', ' in', ' due to', ',']) assert.equal(lex(`Hacks${l} crypto ${w}${l} losses fell`).s, 0, `hacks${l} ${w}`);
    }
    for (const end of ['', ',', ';', ':', '.', '?', '!', ' – report', ' — report', ' $5M', ' 12%', ...'as after following ahead in on at with for but and amid amidst to by from below above under over past more less again down nearly about almost while since despite during this last'.split(' ').map(x => ` ${x} noon`)]) { assert.equal(lex(`Crypto thefts soar${end}`).s, 0, `soar${end}`); assert.equal(lex(`Crypto hacks fell${end}`).s, 0, `fell${end}`); }
    assert.deepEqual(['Crypto thefts soar bitcoin', 'Hacks slow bitcoin', 'Attacks tumble bitcoin', 'Crypto exchange outflows surge', 'Surge in exchange outflows', 'Anti-theft surge', 'Surge in one two three losses', 'Rally in volatility', 'Bitcoin surge', 'Shorts surge as bitcoin soars', 'Shorts and longs liquidated', 'A short liquidation', 'Shacks fell'].map(x => lex(x).s), [2, -3, -3, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 2, -1, 0, -1]); },
  'hisse: her sözün puanı, altın haberinde de': () => { words(SHARES, share); assert.equal(SHARES.split(',').length, 123); },
  'kripto: toplamın yuvarlanması, özetin yarısı, en çok dört işaret': () => {
    const a = (title, desc) => analyzeArticle({ title, desc }); assert.deepEqual([a('hacked and stolen again').score, a('approved, soars, rally', '').score, a('approved', 'tumble').score, a('x', 'launch').score, a('launch', 'launch').score], [-4, 4, 2, 0.3, 0.8]);
    assert.deepEqual(a('rally, surge', 'upgrade, launch, bullish').hits, ['surge', 'rally', 'upgrade', 'bullish']); assert.equal(a('Layer 2 news').crypto, true); assert.equal(a('Layer 3 news').crypto, false); assert.equal(a('x', 'about Solana').coins[0], 'SOL'); assert.deepEqual(analyzeArticle({ title: 'x' }).coins, []);
    const who = (t, u) => analyzeArticle({ title: t }, u).coins; assert.deepEqual(who('UNI, 1INCH, W9 and OP or A9B8', ['UNI', '1INCH', 'OP', 'W9', 'A9B8']), ['UNI', '1INCH', 'A9B8']); assert.deepEqual(who('BTC1 9BTC XETH', []), []); assert.deepEqual(who('BTC/ETH', []), ['BTC', 'ETH']); },
  'kripto: aynı haber mi, sınırlarda': () => {
    const key = t => [...storyKey(t)].join(' '), set = s => new Set(s.split(' ')), same = (a, b) => sameStory(set(a), set(b));
    assert.equal(key('Hackers stole $1.5 billion from 3 exchanges this year'), 'hacke stole 1.5b 3 excha'); assert.equal(key('Fund buys $20 million of tokens'), 'fund buys 20m token'); assert.equal(key('BTC at $45,000, then $45,250 or $45.2K'), '45k then 45.250k 45.2k');
    assert.equal(key('It has gone up. Up.'), 'gone'); assert.equal(same('a b c', 'a b c d e f'), true); assert.equal(same('a b c', 'a b c d e f g'), false); assert.equal(same('a b', 'c d'), false); assert.equal(sameStory(new Set(), new Set()), false);
    const far = 'k l m n o p q r s t'; assert.equal(same(`5m a b ${far}`, '5m a b z'), true); assert.equal(same(`5m a ${far}`, '5m a z y'), false); assert.equal(same(`1.5 a b ${far}`, '1.5 a b z'), true); assert.equal(same(`2026 a b ${far}`, '2026 a b z'), false); assert.equal(same(`a b c ${far}`, 'a b c z'), false); },
  'kripto: haberlerin toplamı, sınırlarda': () => {
    const a = (score, coins, h, title, o) => ({ title, score, coins, t: T0 - h * HOUR, crypto: true, ...o }), at = (...l) => newsScores(l, ['BTC', 'ZEC'], T0), one = 'alpha bridge exploit drains vault', two = 'alpha bridge exploit drains pools';
    const e = Math.exp(-1 / 6); let r = at(a(-3, ['BTC'], 1, one), a(-2, ['ZEC'], 0, two)); assert.deepEqual([r.coins.BTC.score, r.coins.ZEC.score], [-2.5, -2.5]);                    // one story, the newest time, all coins
    r = at(a(-3, ['BTC'], 12, one), a(-2, ['BTC'], 0, two)); assert.equal(r.coins.BTC.score, +(-3 * Math.exp(-2) - 2).toFixed(2)); r = at(a(-3, ['BTC'], 11.99, one), a(-2, ['BTC'], 0, two)); assert.equal(r.coins.BTC.score, -2.5);
    r = at(a(-3, ['BTC'], 14, one), a(-3, ['BTC'], 7, two), a(-3, ['BTC'], 0, 'alpha bridge exploit drains funds')); assert.equal(r.coins.BTC.score, +(-3 * Math.exp(-7 / 6) - 3).toFixed(2));                       // 14 hours apart: not all one
    r = at(a(1, [], 0, 'one thing here')); assert.deepEqual([r.coins.BTC.score, r.market], [0.3, 1]); r = at(a(5.01, [], 0, 'x')); assert.deepEqual([r.coins.BTC.score, r.market], [1, 5.01]); r = at(a(2, [], 1, 'x')); assert.deepEqual([r.coins.BTC.score, r.market], [+(0.6 * e).toFixed(2), +(2 * e).toFixed(2)]);
    r = at(a(-2, [], 0, one, { crypto: false }), a(-2, [], 1, two)); assert.equal(r.market, -2); r = at(a(-2, [], 0, one, { crypto: false }), a(-2, [], 1, two, { crypto: false })); assert.equal(r.market, 0);          // one of them is about crypto
    r = at(a(2, ['BTC'], 0, 'first thing'), a(-2, ['BTC'], 0, 'other matter')); assert.deepEqual([r.coins.BTC.score, r.coins.BTC.top.title], [0, 'first thing']); r = at(a(2, ['XRP'], 0, 'x')); assert.deepEqual([r.coins.BTC.score, r.market], [0, 0]); },
  'kripto: başlığın anlamı': () => meaning(t => analyzeArticle({ title: t }).score, {
    good: ['Bitcoin’s forced selling is over, says analyst who called the crash from $126,000', 'Bitcoin ETFs draw $571M in first weekly inflows in seven weeks', 'SEC staff says certain DeFi lending activities don’t require registration',
      'The SEC Just Blessed DeFi Lending—Without Writing a Rule', 'Brazil’s Mercado Bitcoin Reopens Crypto Withdrawals Six Weeks After Hack', 'Live updates: Bitcoin trading near $45,000, recovering from overnight plunge',
      'Bitcoin snaps 9-week losing streak with nearly 3% gain', 'Zcash, Bitcoin Surge As Anthropic Highlights Post-Quantum Cryptography Efforts', "Bitcoin's scariest signal is here and it has a bullish history", 'SEC approves spot Solana ETF', 'Regulators near approval of a Solana ETF',
      'Bitcoin ETFs draw $282M on Christmas Eve, reversing weekly outflows', 'Bitcoin jumps above $50,000 as oil slides and tech stocks bounce', 'Bitcoin rebounds above $45K as Asian stocks slide on US chip bill'],
    bad: ["Bitcoin slips below $45,000 as the dollar 'wrecking-ball' rally continues. China adds to bad news", 'Bitcoin sinks below $43K as investors pull $780M from ETFs', 'Crypto exchange Paribu halts withdrawals after hot wallet incident',
      'TAC bridge suffers 3rd security breach of 2026 as token plunges 88%', "Live updates: Bitcoin slumps back to $43,000 as dollar's surge picks up steam", 'Live updates: Bitcoin set to re-test lows as stocks and dollar surge',
      'Bitcoin Is Now Down 64% From Its Peak: What Happens Next?', 'XRP falls 19% in a month as sellers keep the upper hand on Binance', 'Bitcoin gives back all of its gains',
      'Live updates: Bitcoin slips below $45,000 as stocks continue to struggle', 'Bitcoin slips below $46k after $900M in weekly ETF outflows', 'Bitcoin falls below $45K as tech sell-off spreads to Asia'],
    nothing: ["Nobody is leaving bitcoin futures even at bear market depths. Here's why that matters", 'Bitcoin pares gains after rallying to $49K on Anthropic quantum review', 'CoinDesk sale talk surfaces 3 years after Bullish takeover',
      'Bullish, Equiniti plan to make traditional stocks convertible into digital shares around the clock', 'Texas adopts new power grid fees for Bitcoin miners, AI data centers', 'Dutch Senate passes tax reform, keeps crypto subject to unrealized gains tax',
      'Circle issued new airdrop rules', 'Live updates: Bitcoin reclaims $45,000 as dollar eases and tech stocks rally', 'Drift’s recovery plan goes to a vote', 'Here’s what happened in crypto today',
      'Singapore police, Tether recover $3.8M in stolen crypto in 6 hours', 'Bitcoin stalls near $45,500 as Asian chip stocks slide on new China curbs', 'Kremlin-backed A7 took in $10.4 billion of Tether\'s USDT to pay for Russian imports'],
  }),
  // Real headlines (Google News and the live feeds, all read on 25 Dec 2026) with the points they should get, grouped by the rule they are about
  'kripto: gerçek başlıkların puanı': () => {
    const wrong = [], rows = `
      -- what has ended counts neither as bad nor as good
      0 | Bitcoin ETFs Break Six-Week Outflow Streak with $571 Million
      0 | Bitcoin Holds Near $64,800 as ETF Outflow Streak Ends
      0 | Bitcoin Price Snaps a Record-Tying 9-Week Losing Streak
      0 | Bitcoin ETFs' 9-day, $3 billion inflow streak comes to an end as $149 million exits the funds
      0 | SEC drops lawsuit against Winklevoss twins’ crypto firm
      0 | SEC to drop Ripple case
      0 | SEC Drops Zcash Probe: Rare Clarity for Privacy Coins, ZEC Crypto To $1,000?
      0 | SEC drops enforcement action against Paxos
      0 | SEC Drops Charges Against UChicago Trustee’s Crypto Trading Firm
      0 | SEC drops claims against two Ripple Labs executives
      0 | Pakistan Ends 7-Year Bitcoin & Crypto Ban for Banks
      0 | NIGERIA: Ban on Digital Currency Transactions Lifted
      0 | Hargreaves Lansdown lists crypto ETNs a year after ban lifts
      0 | Quidax Celebrates as Central Bank of Nigeria Reverses Crypto Transaction Ban, Introduces Free Deposits and Withdrawals
      0 | How Tornado Cash Usage Has Changed Since Sanctions Were Lifted
      0 | Binance lifts crypto withdrawal freeze as '$6.3bn theft recovery complete'
      1.5 | Key facts: Bitcoin falls, rebounds; ETF inflows end outflow streak
      1.5 | US Spot Bitcoin ETFs End 7-Session Outflow Streak With $7.9 Million Net Inflow
      1.5 | Bitcoin ETFs Pull In $570M, Ending Six-Week Outflow Streak
      1 | Crypto Markets Today: Ether leads rebound as bitcoin ETF outflow run ends
      -1 | Ethereum Falls Below $1,500 as ETF Outflows End: Levels to Watch
      -1 | Bitcoin halts three-day win streak, slips to $60k amid hit to risk sentiment
      -1 | Starknet’s STRK falls 38% in a week as Layer 1 rally reverses
      -- but "extends" is not "ends", and what comes after "with", "in" or "after" has not ended
      -1 | Bitcoin Breaks Below $60,000, Extends Losing Streak to Seven Weeks as $580 Million Flees ETFs in a Single Day
      -1.5 | Bitcoin ETFs Lose $293M on Monday, Extending Outflow Streak to Three Sessions
      -1.5 | BlackRock’s Bitcoin ETF IBIT Extends Net Outflow Streak to 9 Sessions, Exceeding $2 Billion
      -1.5 | Bitcoin ETFs end the year with $2B in outflows
      -2 | Crypto exchange closes after ban
      -3 | Token drops after new lawsuit
      -- a case that is thrown out or settled
      0 | US judge dismisses SEC fraud lawsuit against Hex crypto founder
      0 | Crypto exchange Binance wins dismissal of U.S. lawsuit over digital token sales
      0 | Binance, Zhao win dismissal of lawsuit by victims of 64 attacks
      0 | Coinbase says SEC agrees to toss lawsuit, signaling end of crypto battle
      0 | Nvidia Agrees To $290 Million Crypto Mining Revenue Lawsuit Settlement
      0 | Logan Paul cleared from cryptocurrency class action lawsuit after judge grants motion to dismiss
      -2 | Judge denies bid to dismiss lawsuit against Tether
      -2 | Appeals court revives lawsuit against Uniswap that a judge dismissed
      -- stolen money found, frozen or given back; not a new freeze, nor a bounty after a new theft
      0 | Singapore police, Tether recover $3.8M in stolen crypto in 6 hours
      0 | Binance recovers 90 percent of stolen assets from hack
      0 | Binance Recovers $27.8M of $6.3B North Korea Heist
      0 | Binance Restores 90% of Stolen Crypto, Promises Withdrawals Soon
      0 | Stolen crypto recovered in Cobb County fraud scheme
      0 | U.S. seizes $1.2 billion in cryptocurrency stolen from Binance
      0 | Bebop freezes 99% of stolen crypto, but recovery remains uncertain
      0 | Ohio BCI Returns More Than $15,000 to Victim of Crypto ATM Scam
      0 | Singapore Police Recover 96% of $4M Crypto Theft in 6 Hours
      -3 | Hylo offers 10% bounty to recover funds after $9.86M Solana exploit
      -3 | Binance rushes to recover customer money after $6.3bn heist
      -5 | Binance freezes $4.2b after suspected record $8.9b crypto hack
      -- the exchange is open again; withdrawals from a fund are something else
      1 | Crypto Exchange Paribu Restores Withdrawals After $13.6M Hack
      1 | Binance to Resume Customer Withdrawals in Phases After Hack
      1 | Brazil's Largest Crypto Exchange Resumes Withdrawals After $49 Million Hack
      -1.5 | Crypto ETFs Record $193.5 Million in Outflows as Bitcoin Funds Resume Withdrawals
      -- the opposite move behind "after" is the past
      1 | Ethereum Price Rebounds 6% Towards $1,450 After Weekend Sell-Off
      1 | Bitcoin Price Rebounds to $60K After Crash Near $55K, Leaving Billions in Liquidations
      1 | Bitcoin Price Jumps 10% After $600 Million Crypto Liquidation Wave
      -1 | Bitcoin slips below $47,000 after snapping a 9-week losing streak
      -1 | Bitcoin falls following a three-day rally
      -2.5 | Bitcoin slips below $46k after $900M in weekly ETF outflows
      -2 | Ether rises after bridge hack
      -- a rise that fails is none
      -1.5 | Ethereum Price Rebound Hits a Wall as Spot ETF Outflows Surge
      0 | Bitcoin Recovery Looks Tough Without Sustained ETF Inflows -- Market Talk
      0 | Ether's 15% Rebound Loses Steam After US Markets Open
      0 | Bitcoin ETF Inflows Stall After $1.7 Billion Burst: Will Demand Return?
      -1.5 | Crypto ETFs face uncertain 2027 recovery after billions in US outflows
      -1.5 | BTCUSD: Bitcoin Sinks Below $44,000. Crypto Recovery Falters Amid Broad Selling
      -- a question or a forecast is half a piece of news, but only in its own part of the headline
      1.5 | Bitcoin Reclaims $50,000 in Long-Awaited Santa Rally: Is $56,000 Next?
      0.75 | Bitcoin Price Analysis: Can BTC Extend Its Rally and Conquer $50K Next?
      1.5 | Bitcoin Price Prediction: BTC Could Rally to $60K as ETF Inflows Turn Positive
      1.25 | Bitcoin Price Prediction: Is the Christmas Rally the Beginning of a Recovery?
      0.75 | Bitcoin Price Prediction: Wedge Breakout Puts $60,000 in Sight
      0.5 | Ether rebound expected in January, says bank
      -1 | Why is crypto market crashing?
      -1.5 | Bitcoin Is Now Down 64% From Its Peak: What Happens Next?
      -1 | US producer prices fall less than expected as Bitcoin slides to $44K
      -- a real approval, not the hope for one
      4 | XRP News: SEC Finally Approves First XRP Spot ETF in the U.S.
      4 | Hong Kong Approves Solana ETF Ahead of United States
      2 | SEC Approves Bitwise XRP ETF, Immediately Delays Ruling
      0 | Bitcoin briefly spiked 10% after a false report said the SEC approved BlackRock's spot bitcoin ETF
      0 | SEC delays 19th XRP short ETF approval as Bitco...
      0 | SOL ETF Approvals Delayed Until October by SEC
      0 | VanEck Files for BNB ETF With SEC; Litecoin ETF Approval Odds Rise to 47%
      0 | 92 Crypto ETFs Now Await SEC Approval with Solana, XRP Leading Applications
      0 | Invesco and Galaxy Seek SEC Approval for Spot Solana ETF
      0 | Which Cryptocurrency ETFs Are Most Likely to Be Approved by the US SEC in 2026?
      0 | Solana ETF approval unlikely in US soon says Sol Strategies CEO
      -1 | Solana Price Dips to $125 as Canadian ETF Approval, Institutional Demand Offer Support
      -- an approval that a court takes back is none (these and the next group: read on 30 Dec 2026)
      -2 | CFTC Overstepped in Approving Stock Perps, Judge Rules, Halting Kalshi and Coinbase Bets
      0 | Judge blocks U.S. approval of single-stock bets on Kalshi, Coinbase and Bitnomial
      -- an approval is as good as what is approved: the first one was read live on 31 Dec 2026 (+3), the others among 338 old headlines with the word
      0 | 'NYE day massacre': Bond market melts down, hitting bitcoin, as Trump approves copper tariffs, mulls Iran strikes
      0 | New York State Senate Approves Bitcoin Mining Moratorium
      0 | European Union Approves Smart Contract Kill Switch
      0 | MakerDAO Approves Emergency Fee Hikes in Response to DAI Stability Concerns
      0 | Cronos Approves Controversial $5.6B CRO Reissuance Proposal with Crypto.com’s Influence
      0 | Do Kwon Moved LFG’s Bitcoin After Court Approved Arrest, Prosecutors Claim
      0 | Montenegro Court Finally Approves Do Kwon Extradition to United States
      0 | BREAKING: Terra Founder Do Kwon’s Extradition To The US Approved
      0 | Genesis Approved to Sell $1.6 Billion Grayscale Bitcoin Trust Shares
      -1 | FTX approved to liquidate $744M in Grayscale assets to pay creditors
      -1 | Court Approves FTX Liquidation Plan – Here’s the Full List of Cryptos to Be Sold
      -2 | U.S. DOJ Approved to Sell 69,370 Bitcoin, Sparking a Crypto Crash
      -1.5 | Compound Finance Governance Attack Approved With $24 Million Allocated to goldCOMP
      -1.5 | US federal judge approves of Justice Dept criminal complaint on using crypto to evade sanctions
      2 | Court approves Genesis settlement of $175M to FTX, expunges billions in claims
      2 | Japan Approves SHIB for Fast-Track Listings Ahead of Major Tax Reform
      2 | Arbitrum DAO Approves $222 Million for Gaming Ecosystem Expansion
      4 | SEC Approves Options Trading for BlackRock Bitcoin ETF on Nasdaq
      -- lifting something bad is good
      2 | Treasury approves lifting of sanctions on a mixer
      2 | Senate approves tariff refunds
      -- one that has not come, that is false or that is only an "if" is none
      0 | Robinhood Stablecoin Plans Are Not Yet Approved
      -3 | BREAKING: Gary Gensler Says SEC’s X Account Hacked, Bitcoin Spot ETFs Not Yet Approved
      -3 | BREAKING: Gary Gensler says BTC ETFs haven’t been approved, SEC Twitter account hacked
      0 | Fake “Bitcoin Spot ETF Approved” Source Allegedly Opened a Long Position Before the News
      0 | Hacker Commandeers Official SEC X Account, Falsely Claims Regulator Has Approved Spot Bitcoin ETF
      0 | XRP price to $10–$50 'plausible' if spot ETF approved, ChatGPT says
      0 | Solana meme coins to go Ballistic if SEC Approves SOL ETF
      0 | $150,000,000,000 Coming to Bitcoin Market Once BlackRock BTC ETF Gets Approved, Predicts Bloomberg Analyst
      0 | What happens to XRP if the ETF gets approval
      2 | Once-tiny bank's token plan approved
      -- more of something bad is no good news (old headlines, read on 31 Dec 2026)
      0 | Bitcoin, Ethereum And Other Crypto-related Thefts Soar To $1.38B In First Half Of 2024, Almost Double Compared To Last Year: Report
      0 | North Korea’s crypto hacking hit all-time high in 2023
      0 | Crypto Phishing Losses Soar to Near $500 Million in 2024, Affecting 330,000 Users
      0 | Pendle Token Theft Surges, $5.62M Lost From Recent Permit Phishing
      -3 | Crypto Hacks Surged to $92.5M in April 2025: Immunefi
      -2 | FBI reports a 45% surge in losses tied to crypto fraud in 2023
      -1.5 | Bitcoin, Ethereum ETF Outflows Surge ahead of Trump’s Tariff Liberation Day
      -- less of it is no bad news
      0 | Crypto losses from fraud and hacks declined 12% in May — Immunefi
      0 | Crypto Losses Through Hacks and Rug Pulls Decreased 20% in 2024
      0 | Crypto rug pulls have slowed, but are now more devastating: DappRadar
      1 | Losses due to crypto hacks fall 67%, Bitcoin DeFi interest rises: Finance Redefined
      0 | GBTC Outflows Slow Down, Signaling Potential Turnaround for Bitcoin Market
      0 | Bitcoin Tags $59,000 as US CPI Inflation Falls to 3%
      -- a livelier market, a harder puzzle for the miners and bets on a fall say nothing either way
      0 | Bitcoin volatility drops below Nasdaq and S&P 500 for first time since 2018
      0 | Challenges Mount For Bitcoin Miners As Difficulty Surges To Record High
      0 | Bitcoin network difficulty jumps more than 9% to new all-time high
      0 | Bitcoin mining difficulty hits fresh all-time high following record network hash rate
      0 | Bitcoin Miners Catch a Break: Network Difficulty Slides 3.34%
      0 | Dogecoin Shorts Hit All-Time High
      1.5 | Over $300M in Shorts Liquidated as Bitcoin Surges Past $91K
      0 | Bitcoin Peaks at $69,404 as Short Liquidations Surpass $27M
      -- what the bad thing does to something else is bad; coins that leave an exchange are no loss
      -3.5 | Attacks crash the Solana network
      -4.5 | Exploits sink DeFi token
      -1.5 | Attacks slow the Solana network
      -5 | $560K exploit crashes token price by more than 40%: Unibot exploit
      1.5 | Bitcoin exchange outflows surge
      -1 | Longs liquidated
      0 | Strategy pauses Bitcoin purchases, buys back $243M in STRC shares
      0 | Michael Saylor’s Strategy Raises $300 Million, Buys Zero Bitcoin
      1 | Strategy buys 2,500 BTC
      0 | Bitget Wallet denies breach after discovery of fake AI agent tools
      -3 | Exchange denies withdrawals after hack
      -2 | Court denies Binance lawsuit stay
      -1 | USDT's share of the crypto market hits a record streak and that's a bad sign for bitcoin
      -- flows: none is none, coins moving onto an exchange are no inflow of money, gold is not crypto
      0 | Citigroup Expects Crypto ETFs to See Zero Net Inflows in 2027
      0 | Citi Sees No Significant Crypto ETF Inflows in 2027, Sets Bitcoin 12-Month Target at $72,597
      0 | Crypto Today: Bitcoin, Ethereum, XRP trade under pressure amid mixed ETF inflows
      0 | Bitcoin exchange inflows reach two-year high
      0 | Bitcoin exchange outflows reach two-year high
      0 | Gold ETFs draw $3B as investors seek safety
      0 | Record gold ETF inflows
      -- the distance from a record is no record
      2 | Bitcoin hits all-time high
      2 | Tether supply at record high
      0 | Bitcoin trades 40% below its October 2025 all-time high
      -1 | XRP slides further from its record high
      -- the point inside a number ends no sentence
      0 | Gold climbs 9.5% to record high
      2 | Nvidia falls. Bitcoin at record high
      -- short words inside longer ones: rates in accelerates, oil in turmoil, ether in whether, dollar in billion-dollar
      1 | Bitcoin accelerates gains
      -1.5 | Bitcoin turmoil deepens slump
      0 | Stocks ask whether gold gains last
      1.5 | Billion-dollar bitcoin rally
      1.5 | Multibillion-dollar surge
      2 | Bitcoin's bottom is in, says analyst
      -2 | The crash is in full swing`;
    for (const r of rows.split('\n').map(x => x.trim()).filter(x => x && !x.startsWith('--'))) { const [, v, t] = r.match(/^(-?[\d.]+) \| (.+)$/), s = lex(t).s; if (Math.abs(s - v) > 1e-9) wrong.push(`${s} (olması gereken ${v}) ${t}`); }
    assert.deepEqual(wrong, []); },
  'kripto: bir haberdeki olumlu özet olumsuz başlığı kurtarmaz, toplam ±4 ile sınırlı': () => {
    const s = (title, desc) => analyzeArticle({ title, desc }).score;
    assert.equal(s('Exchange hacked', 'token rallies'), -3); assert.equal(s('Exchange hacked', 'investors sued'), -4); assert.equal(s('Token rallies', 'and it soars'), 2.5); assert.equal(s('Market update', 'token soars'), 1);
    assert.equal(s('Exchange hacked, funds stolen, bankrupt', ''), -4); assert.equal(lex('Exchange hacked, funds stolen, bankrupt').s, -9); assert.equal(lex('A strong dollar').s, -0.5);
  },
  'hangi karakter gelirse gelsin okuyucular durmaz': () => {   // U+2028 in a summary made lex() throw, and with it the whole check (found 30 Dec 2026 among 248,464 old headlines)
    const L = ['Bitcoin rally pauses as funds flow in', 'Will the surge fade after a crash?', 'Dollar gains; bitcoin slides below $40K: analyst'], marks = [0, 9, 10, 11, 12, 13, 0x85, 0xa0, 0x200b, 0x2028, 0x2029, 0xd800, 0xfeff].map(c => String.fromCharCode(c));
    for (const t of L) for (const c of marks) for (let i = 0; i <= t.length; i++) { const x = t.slice(0, i) + c + t.slice(i), r = analyzeArticle({ title: x, desc: x }, ['ZEC']); assert.ok(Number.isFinite(r.score) && Number.isFinite(sentiment(x, true).score), JSON.stringify(x)); }
    assert.equal(lex('Bitcoin rally' + marks[9] + 'pauses').s, lex('Bitcoin rally pauses').s);
  },
  'kripto: haber hangi coinle ilgili, kriptoyla ilgili mi': () => {
    const who = (title, u = []) => analyzeArticle({ title }, u).coins, U = ['ZEC', 'PEPE', 'ONE', 'NEAR', 'W', 'TAO'];
    assert.deepEqual(who('Solana and Ripple rise, Ether slips'), ['ETH', 'SOL', 'XRP']); assert.deepEqual(who('BITCOIN holds'), ['BTC']); assert.deepEqual(who('Altogether solid linkage of adaptive suites'), []);
    assert.deepEqual(who('ZEC and PEPE jump', U), ['ZEC', 'PEPE']); assert.deepEqual(who('pepe the frog, TAOS town, ONE more thing near you, W shaped', U), []); assert.deepEqual(who('NEAR and TAO rise', U), ['NEAR', 'TAO']);
    const crypto = title => analyzeArticle({ title }).crypto;
    assert.equal(crypto('Anthropic Stock Jumps as Claude Maker Secures $1.9 Billion Australian Data Center Deal'), false); assert.equal(crypto('Paribu halts token withdrawals'), true); assert.equal(crypto('Dogecoin bridge loses $5 million'), true);
  },
  'kripto: coin adıyla da tanınır (CoinGecko\'nun adları)': () => {
    const l = COINGECKO.trim().split(/;\s*/).map(x => x.match(/^(\S+) (.+)$/).slice(1)); assert.equal(l.length, 187); assert.equal(new Set(l.map(x => x[0])).size, 187);
    for (const [c, name] of l) for (const t of [`About ${name} today`, `${name}: a new start`, `The plan of ${name}`]) assert.deepEqual(coinsIn(t), [c], t);
    for (const [c, name] of l) if (!/^(Bitcoin|Ethereum|Solana|Dogecoin|Cardano|Chainlink)|\(prev/.test(name)) assert.deepEqual(coinsIn(`x${name}y`), [], name);      // not inside a longer word
  },
  'kripto: aynı söz başka bir şeyse coin sayılmaz (gerçek başlıklar)': () => {
    const U = ['ZEC', 'ATH', 'APR', 'ACH', 'GMT', 'SPX', 'SHIB', 'LIT', 'MOVE', 'TRUMP', 'NIGHT', 'OP', 'S', 'CC', 'UNI', 'INIT', 'SUI', 'ETHFI', 'SATS', 'ZKP'];
    const is = (title, ...coins) => assert.deepEqual(coinsIn(title, U).sort(), coins.sort(), title);
    // a name that is an ordinary word too
    is('Optimism Foundation Agreed to Give Kraken $42.5M', 'OP'); is("Lido DAO: Optimism's OP token", 'LDO', 'OP'); is('Optimism (OP) falls', 'OP'); is('Bridge across Arbitrum and Optimism', 'ARB', 'OP'); is("Uniswap's UNI Slides 8% Despite Upgrade Optimism", 'UNI');
    is('Litecoin Hits Five-Month High Amid ETF Optimism', 'LTC'); is('Optimism Rises as Stocks Rally'); is('Render Network Eyes Solana Migration', 'RENDER', 'SOL'); is("Grayscale's SEC Victory May Render Alameda's Redemptions Lawsuit Unnecessary");
    is('Gala Games Hacker Returns $23M', 'GALA'); is("Trump's Pro-Crypto Bluster at NFT Gala Lacked Policy Substance"); is('Midnight Network goes live', 'NIGHT'); is("Midnight's launch", 'NIGHT'); is('The deadline is Midnight on Friday');
    is('Lighter Halts Withdrawals After Leaked API Key Drains $10.4M', 'LIT'); is('Lighter Prison Sentence Sought for Founder'); is('Flow Traders, Wormhole partner to boost liquidity', 'W'); is('Flow blockchain halts', 'FLOW'); is('Bitcoin sees record Stock-to-Flow miss', 'BTC');
    is('Fantom unveils Sonic Foundation for new Sonic Chain', 'S'); is('Solana Layer-2 Sonic SVM Launching Token Tuesday', 'SOL'); is('Canton Network adds a bank', 'CC'); is('Canton, Ohio votes'); is('Movement Labs suspends co-founder following MOVE market turmoil', 'MOVE');
    is('A Movement Against Mining'); is('Plasma Foundation', 'XPL'); is('Blood Plasma Startup'); is('Grass airdrop', 'GRASS'); is('Grass Roots Lobby'); is('Walrus token', 'WAL'); is('Walrus Rescue'); is('Babylon staking', 'BABY'); is('Babylon Falls');
    // ... or counts unless something else stands beside it
    is('Curve Finance founder cuts debt', 'CRV'); is('Yield Curve Inversion Deepens'); is("Arthur Hayes' 'Left Curve' Strategy"); is('Compound Finance site potentially breached', 'COMP'); is('Miner Woes Compound as Costs Rise'); is('How to Compound Your Yield'); is('Compound Interest Explained');
    is('Monero, Zcash and Dash Follow Crypto Market Pullback', 'XMR', 'ZEC', 'DASH'); is("Winning Key on Yuga Labs Dookey Dash Gets $1.1M Bid"); is('ANT Rises in Mad Weekend Dash'); is('The Dash for Gold'); is('Blur Plunges 7%', 'BLUR'); is('Lines Blur Between Banks and Funds'); is('Blur the Line'); is('Lines Blur as Banks Enter Crypto');
    is('First Kusama parachain auction', 'KSM'); is('Shytoshi Kusama and the SHIB community', 'SHIB'); is('Sushi taps into ZetaChain', 'SUSHI', 'ZETA'); is('Super Sushi Samurai token plunges 99%'); is("Harmony's ONE token plunges 40% after exploit", 'ONE'); is('Banks in Harmony With Rules');
    is('Stacks moves up post-quantum upgrade target', 'STX'); is('DeFi Dev Corp Buys the SOL Dip, Stacks Another $18 Million', 'SOL'); is("Bitcoin's Decline: How It Stacks Up Against Past Corrections", 'BTC'); is('Strategy Stacks $18 Million'); is('Strategy Stacks 1,000 Coins'); is('Bitmine Stacks More Ether', 'ETH');
    is('Theta 1-click staking', 'THETA'); is('Theta Decay Explained'); is('Yearn proposes a buyback', 'YFI'); is('Traders Yearn for Rate Cuts'); is('Terra crash', 'LUNA'); is('Terra Nova Fund'); is('Sky Protocol votes', 'SKY'); is('MakerDAO votes', 'SKY'); is('Sky Mavis turns to user-generated content');
    is('Bitcoin Wallet Maker Trezor Says More Customer Data Has Been Exposed', 'BTC'); is("Trump's memecoin slides", 'TRUMP'); is('TRUMP Token Sinks', 'TRUMP'); is('Trump token', 'TRUMP'); is('Melania Trump coin'); is('Trump speaks'); is('Venice AI', 'VVV'); is('Venice Biennale');
    // a coin whose name begins like another one
    is('Bitcoin Cash down to $228', 'BCH'); is('Bitcoin, Bitcoin Cash climb', 'BTC', 'BCH'); is('Kraken delists Bitcoin SV', 'BSV'); is('The Long Collapse of Bitcoin Gold'); is('Ethereum Classic price goes ballistic', 'ETC'); is('Ethereum Name Service', 'ENS'); is('Ether.fi (ETHFI) Rebounds', 'ETHFI'); is('Ether rebounds', 'ETH');
    is('Sui falls', 'SUI'); is('SUI falls', 'SUI'); is('Ripple wins', 'XRP'); is('The Ripple Effect of Tariffs'); is('Avalanche falls', 'AVAX'); is('An Avalanche of Liquidations'); is('$TRUMP, #ZEC', 'TRUMP', 'ZEC');
    // capitals that stand for something else
    is('Axie Infinity Sets ATH', 'AXS'); is('Price predictions 12/29: SPX, DXY, BTC, ETH', 'BTC', 'ETH'); is('SPX6900 soars', 'SPX'); is('USDD pays 20% APR'); is('ACH payments at 9 GMT'); is('A ZKP for 100 SATS');
  },
  'kripto: haber başlıktaki coinindir; özet yalnız başlıkta coin yoksa sayılır': () => {
    const who = (title, desc) => analyzeArticle({ title, desc }, ['ZEC']).coins;
    assert.deepEqual(who('AVAX price hits another record high', 'Traders bet on protocols that rival Ethereum'), ['AVAX']); assert.deepEqual(who("Breaking: Harmony's Horizon Bridge hacked for $100M", 'The bridge between Ethereum and Bitcoin'), ['ONE']);
    assert.deepEqual(who('Privacy coin jumps 20%', 'Zcash rose with Monero'), ['XMR', 'ZEC']); assert.deepEqual(who('Privacy coin jumps 20%', 'ZEC rose'), ['ZEC']); assert.deepEqual(who('Bank opens crypto desk', ''), []); assert.deepEqual(analyzeArticle({ title: 'x' }).coins, []);
    const at = title => { const r = newsScores([{ ...analyzeArticle({ title }, ['ZEC']), t: T0 }], ['BTC', 'ZEC'], T0); return [r.coins.BTC.score, r.coins.ZEC.score, r.market]; };
    assert.deepEqual(at('Zcash hacked'), [0, -3, 0], 'ad, yalnız o coine'); assert.deepEqual(at('Monero hacked'), [0, 0, 0], 'botun işlem yapamadığı coin piyasa haberi değildir'); assert.deepEqual(at('Crypto exchange hacked'), [-0.9, -0.9, -3]);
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
  'hisse: reddedilen, geciken ya da beklenen onay onay değildir': () => meaning(t => sentiment(t, true).score, {
    good: ['Eli Lilly’s GLP-1 Pill Wins Approval for Type 2 Diabetes', 'FDA Expands Orforglipron Approval to Adults With Type 2 Diabetes', 'Eli Lilly Secures FDA Approval for Once-Daily GLP-1 Pill Foundayo', 'US FDA approves Lilly’s oral pill as Novo seeks more time', 'Merck wins approval, no delay expected', 'FDA approves Lilly pill; Novo awaits approval', 'With no rest in all these five long years of work Lilly wins approval'],
    bad: ['FDA rejects approval of Summit, Akeso\'s PD-1/VEGF bispecific in lung cancer'],
    nothing: ['Lilly to seek FDA approval for Foundayo in sleep apnea', 'Lilly to seek second sleep apnea approval after Foundayo reduces disease severity in Phase 3', 'Shareholders vote for merger, awaiting regulatory approval', 'Teck: Firm Awaits China Approval for Anglo Teck Merger',
      'FDA Decision Watch: Camurus, Hansa Biopharma Await US Approvals', 'Approval of the new plant still pending', 'Judge blocks approval of the merger', 'Deal closes without approval', 'EU delays its long expected approval', 'Approval denied', 'Regulators deny approval'],
  }),
  'hisse: onay, onaylanan şey kadar iyidir': () => {
    const s = t => sentiment(t, true).score;
    for (const [v, t] of [[-1, "'NYE day massacre': Bond market melts down, hitting bitcoin, as Trump approves copper tariffs, mulls Iran strikes"], [0, 'Union approves strike at Disney parks'], [-1, 'Board approves layoffs at Intel'], [0, 'Judge approves class action against Tesla'],
      [1.5, 'FDA approves Lilly pill'], [2, 'Disney board approves dividend'], [3, 'Board approves $10 billion buyback'], [0.5, 'Senate approves tariff refunds'], [0, 'What it means if FDA approves the pill'], [0, 'What it means if the pill wins approval']]) assert.equal(s(t), v, t);
  },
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
    assert.deepEqual(who('KO, V and MA'), []); assert.deepEqual(tagStocks('AMD and HAL, HD and PG', ['AMD', 'HAL', 'HD', 'PG']), ['AMD', 'HAL']); assert.equal(companyQuery('KO'), '"Coca-Cola"'); assert.equal(companyQuery('HAL'), '"HAL"'); assert.equal(companyQuery('TUPRS.IS'), '"Tüpraş" OR "TUPRS"'); assert.equal(companyQuery('V'), '"Visa"'); assert.equal(companyQuery('AMD'), '"AMD"');
  },
  'hisse: haberlerin ortalaması, eskiyen haber': () => {
    const n = (...l) => newsScore(l.map(([score, h = 0]) => ({ score, t: T0 - h * HOUR })), T0);
    assert.equal(n([-3]), -3); assert.equal(n([-3], [0]), -1.5); near(n([-3, 24]), -3 / Math.E, 'bir günlük', 5e-3); assert.equal(n(), 0); assert.equal(n([2, -5]), 2); assert.equal(n([-3, 30]), -0.86); assert.equal(n([1], [1], [2]), 1.33); assert.deepEqual(sentiment('iflas, dava, risk, grev, temettü').hits, ['temettü', 'iflas', 'dava', 'risk']);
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
    // three quarters are not a year: the last annual report counts; with seven, or with nine, only full years are compared; a zero a year ago is no base
    f = await S({ quarterlyTotalRevenue: [1, 2, 3], annualTotalRevenue: [80, 100] }); assert.equal(f.revenue, 100); near(f.revGrowth, 0.25); f = await S({ quarterlyTotalRevenue: [10, 11, 12, 13], annualTotalRevenue: [80, 100] }); assert.equal(f.revenue, 46); near(f.revGrowth, 0.25);
    f = await S({ quarterlyTotalRevenue: [9, 10, 10, 10, 10, 10, 15], quarterlyNetIncome: [1], quarterlyCashAndCashEquivalents: [5] }); assert.deepEqual([f.revenue, f.netIncome, f.margin, f.cash, f.netCash, f.asOf], [45, null, null, 5, null, '2026-07-30'], 'bilinmeyen kâr ve borç sıfır sayılmaz'); near(f.revGrowth, 0.5);
    f = await S({ quarterlyTotalRevenue: [10, 10, 10, 10, 10], annualTotalRevenue: [80, 100], quarterlyNetIncome: [2, 2, 2, 2, 2], annualNetIncome: [1, 3] }); assert.deepEqual([f.revGrowth, f.niGrowth], [0, 0], 'büyüme yok, bilinmiyor değil');
    f = await S({ quarterlyTotalRevenue: [99, 10, 10, 10, 10, 12, 12, 12, 14] }); near(f.revGrowth, 0.25); f = await S({ quarterlyTotalRevenue: [0, 1, 2, 3, 4] }); assert.deepEqual([f.revenue, f.revGrowth], [10, null]);
    // what is asked for: every line that is read above, over six years up to now
    { const u = new URL(asked.at(-1)), q = u.searchParams, types = q.get('type').split(','); assert.equal(u.pathname, '/ws/fundamentals-timeseries/v1/finance/timeseries/AAPL'); assert.deepEqual([+q.get('period2'), q.get('period2') - q.get('period1')], [Math.floor(Date.now() / 1000), 6 * 365 * 86400]);
      for (const n of ['TotalRevenue', 'OperatingRevenue', 'NetIncome', 'CashAndCashEquivalents', 'CashCashEquivalentsAndShortTermInvestments', 'TotalDebt', 'StockholdersEquity', 'FreeCashFlow']) for (const k of ['annual', 'quarterly']) assert.ok(types.includes(k + n), k + n); assert.ok(types.includes('trailingMarketCap')); }
    // nothing, empty places, a zero a year ago
    f = await S({}); assert.deepEqual([f.revenue, f.netIncome, f.margin, f.revGrowth, f.niGrowth, f.asOf], [null, null, null, null, null, null]); f = await S({ annualTotalRevenue: [null, 0, 30], annualNetIncome: [5] }, [{ meta: { type: ['quarterlyTotalDebt'] } }]); assert.deepEqual([f.revenue, f.revGrowth, f.niGrowth, f.debt], [30, null, null, null]);
    answer = () => 404; await assert.rejects(financials('X'), /HTTP 404/);
  },
  'grafik: son günün yalnız kapanışı eksikse o günün son fiyatı kapanıştır': async () => {
    // seen live on 29 Dec 2026 after the close: open, high, low and volume of the day were there for every share of Borsa İstanbul, the close was not. The day was dropped,
    // and six shares that had moved more than 3% since the day before counted as shares without a price
    const day = 86400, at = i => T0 / 1000 - (2 - i) * day, bars = () => ({ open: [10, 11, 366.5], high: [11, 12, 397.5], low: [9, 10, 366], close: [10, 11, null], volume: [1, 2, 3] });
    const S = async (price, time, change = {}) => { answer = () => ({ chart: { result: [{ meta: { gmtoffset: 10800, regularMarketPrice: price, regularMarketTime: time }, timestamp: [0, 1, 2].map(at), indicators: { quote: [{ ...bars(), ...change }] } }] } }); return (await chart('ASELS.IS')).k.map(x => x.c); };
    assert.deepEqual(await S(397.5, at(2) + 31198), [10, 11, 397.5]); assert.deepEqual(await S(397.7, at(2)), [10, 11, 397.7], 'yuvarlama farkı'); assert.deepEqual(await S(365.8, at(2) + day - 1), [10, 11, 365.8], 'günün son saniyesi');
    assert.deepEqual(await S(397.5, at(2) - 1), [10, 11], 'fiyat bir önceki günün'); assert.deepEqual(await S(397.5, at(2) + day), [10, 11], 'fiyat bir sonraki günün'); assert.deepEqual(await S(397.5, 0), [10, 11], 'fiyatın saati yok'); assert.deepEqual(await S(undefined, at(2)), [10, 11], 'fiyat yok');
    assert.deepEqual(await S(398, at(2) + 60), [10, 11], 'fiyat günün en yükseğinin üstünde'); assert.deepEqual(await S(365.5, at(2) + 60), [10, 11], 'fiyat günün en düşüğünün altında'); assert.deepEqual(await S(99, at(2) + 60), [10, 11], 'bölünmeden önceki ölçek');
    for (const x of ['open', 'high', 'low']) assert.deepEqual(await S(397.5, at(2) + 60, { [x]: [10, 11, null] }), [10, 11], `${x} da yok`);
    assert.deepEqual(await S(397.5, at(2) + 60, { close: [10, null, 390] }), [10, 390], 'ortadaki gün, son günün kendi kapanışı'); assert.deepEqual(await S(397.5, at(2) + 60, { close: [10, 11, 0] }), [10, 11, 397.5], 'sıfır kapanış');
  },
  'grafik: bozuk günler atılır, günlük değişim': async () => {
    const day = 86400, t = [1, 2, 3, 4].map(i => T0 / 1000 - (4 - i) * day), q = { open: [10, 0, 11, 12], high: [11, 0, 12, 13], low: [9, 0, 10, 11], close: [10, 0, null, 12.5], volume: [5, 0, 5, null] };
    answer = () => ({ chart: { result: [{ meta: { gmtoffset: 10800, regularMarketPrice: 12.5, regularMarketTime: T0 / 1000, longName: 'A.Ş.', currency: 'TRY' }, timestamp: t, indicators: { quote: [q] }, events: { dividends: { a: { date: t[2], amount: 0.5 }, b: { date: t[1], amount: 0 } }, splits: { a: { date: t[1], numerator: 3, denominator: 2 }, b: { date: t[2], numerator: 1, denominator: 0 } } } }] } });
    const c = await chart('A.IS'); assert.deepEqual(c.k.map(x => [x.c, x.v]), [[10, 5], [12.5, 0]]); assert.deepEqual(c.divs, [{ t: t[2] * 1000, amount: 0.5 }]); assert.deepEqual(c.splits, [{ t: t[1] * 1000, ratio: 1.5 }]); assert.equal(c.time, T0);
    near(dayChg(c), 0.25, 'son mum bugünün'); near(dayChg({ ...c, price: 12.25 }), 0.225, 'son mum bugünün, kapanışı fiyattan farklı'); near(dayChg({ ...c, price: 15, time: T0 + day * 1000 }), 0.2, 'son mum dünün'); near(dayChg({ ...c, time: T0 + day * 1000 }), 0, 'son mum dünün, fiyat aynı');
    assert.equal(c.off, 10800e3); { const h = 36e5, k = [[-25, 40], [-1, 50]].map(([x, v]) => ({ t: h * (24 * 700 + x), c: v })); near(dayChg({ k, price: 60, time: h * (24 * 700 + 9), off: h }), 0.5, 'borsanın kendi tarihi'); near(dayChg({ k, price: 60, time: h * (24 * 700 + 9), off: 0 }), 0.2, 'saat farkı yok'); } assert.equal(dayChg({ k: [], price: 1 }), null); assert.equal(dayChg({ k: c.k }), null);
    // one zero among the four prices is enough to leave a day out; payments in any order come out oldest first, a split into nothing is none; without a live price, a time or a full name: the last close, nothing, the short name
    { const at = i => T0 / 1000 - (4 - i) * day, bars = { open: [10, 0, 11, 12, 13], high: [11, 12, 0, 13, 14], low: [9, 10, 10, 0, 12], close: [10, 11, 11, 12, 13], volume: [1, 2, 3, 4, 5] }, events = { dividends: { a: { date: at(3), amount: 2 }, b: { date: at(1), amount: 1 } }, splits: { a: { date: at(2), numerator: 0, denominator: 3 } } };
      const S = (meta, more) => { answer = () => ({ chart: { result: [{ meta, timestamp: [0, 1, 2, 3, 4].map(at), indicators: { quote: [bars] }, ...more }] } }); return chart('BRK-B'); };
      const x = await S({ shortName: 'Kısa', currency: 'USD', chartPreviousClose: 9 }, { events }); assert.deepEqual(x.k.map(b => b.c), [10, 13]); assert.deepEqual([x.price, x.prevClose, x.time, x.off, x.name, x.cur, x.splits], [13, 9, 0, 0, 'Kısa', 'USD', []]); assert.deepEqual(x.divs, [{ t: at(1) * 1000, amount: 1 }, { t: at(3) * 1000, amount: 2 }]);
      const u = new URL(asked.at(-1)); assert.equal(u.pathname, '/v8/finance/chart/BRK-B'); assert.deepEqual(['range', 'interval', 'events'].map(n => u.searchParams.get(n)), ['2y', '1d', 'div,splits']); const y = await S({ regularMarketPrice: 0 }); assert.deepEqual([y.price, y.name, y.divs, y.splits], [0, 'BRK-B', [], []]);
      near(dayChg({ k: [{ t: T0 - 864e5, c: 40 }, { t: T0, c: 50 }], price: 60, time: T0 }), 0.5, 'saat farkı bilinmiyor'); }
    assert.deepEqual(await pool([1], 1, async x => x, Date.now()), [{ error: 'süre yetmedi' }]);
    const got = await pool([1, 2, 3], 2, async x => { if (x === 2) throw new Error('iki'); return x * 10; }); assert.deepEqual(got, [10, { error: 'iki' }, 30]);
  },
});
