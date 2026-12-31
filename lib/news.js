// Free keyword sentiment for crypto headlines. Positive words push up, negative words push down.
// Words match at the start of a word ('drop' does not match 'airdrop', 'sued' does not match 'issued');
// a trailing $ means the whole word ('ban$' does not match 'bankruptcy').
const GIVE = '(par(es?|ed|ing)|trim(s|med|ming)?|eras(es?|ed|ing)|los(es?|t|ing)|giv(es?|ing) (up|back)|gave (up|back)|wip(es?|ed|ing) out)( (all|over|half|most|some|of|its|the|their|early|earlier|recent|last|yesterday\'s|weekly|daily|day\'s|week\'s)){0,4}';
const LEX = [
  ['rug pull', -3], ['vulnerab', -1], ['scam', -2], ['hacked', -3], ['hack$', -3], ['hacks$', -3], ['hackers stole', -3], ['hackers drain', -3],
  ['exploit', -3], ['drained', -3], ['stolen', -3], ['heist', -3], ['bankrupt', -3], ['insolven', -3], ['delist', -3], ['fraud', -2],
  ['lawsuit', -2], ['sues$', -2], ['sued$', -2], ['indict', -2], ['crackdown', -2], ['bans$', -2], ['ban$', -2], ['outage', -2],
  ['halts$', -2], ['halted$', -2], ['halting$', -2], ['suspend', -2], ['plunge', -2], ['crash', -2], ['tumble', -1.5], ['slump', -1.5], ['sell-off', -1.5],
  ['selloff', -1.5], ['(?<!exchange )outflow', -1.5, 'outflow'], ['probe', -1.5], ['investigation', -1.5], ['dump', -1.5], ['(?<!\\bshorts? )liquidat', -1, 'liquidat'], ['bearish', -1],
  ['warning', -1], ['warns$', -1], ['fears$', -1], ['drop', -1], ['falls$', -1], ['fell$', -1], ['slides$', -1], ['slide$', -1],
  ['slips$', -1], ['slipped$', -1], ['sliding', -1], ['pull(s|ed|ing)? \\$[\\d.]+ ?[mb]\\w* (out )?(of|from)', -1.5, 'pulls $ from'], ['dips$', -1], ['dipped$', -1], ['sink', -1.5], ['sank$', -1.5], ['charges$', -1.5], ['declin', -1],
  ['downside', -1], ['downturn', -1], ['bear market', -1.5], ['could fall', -1], ['may fall', -1], ['freez', -2], ['frozen', -2],
  ['in limbo', -1], ['falling$', -1], ['pain$', -1], ['sanction', -1.5], ['attack', -1.5], ['pauses withdrawals', -2], ['shuts down', -2], ['collapse', -2], ['breach', -2], ['flaw', -1], ['malware', -1.5],
  ['leak', -1], ['exposed$', -1], ['losing streak', -1], ['weigh on', -1], ['weighs on', -1], ['struggl', -1], ['re-test lows', -1],
  ['retest lows', -1], ['new lows', -1], ['bad news', -1], ['bad sign', -1], ['down \\d+(\\.\\d+)?%', -1.5, 'down %'], ['overissu', -0.5], ['over-issu', -0.5],
  ['(?<!(from|below|since|off|under) ([a-z0-9$.,\'-]+ ){0,3})all-time high', 2, 'all-time high'], ['(?<!(from|below|since|off|under) ([a-z0-9$.,\'-]+ ){0,3})record high', 2, 'record high'], ['approves$', 2], ['(?<!be )approved$', 2, 'approved'], ['soars$', 2], ['soar$', 2],
  ['((?<!(exchange|zero|no|negative|mixed|without) ([a-z-]+ ){0,3})inflow|(etfs?|etps?|funds) ([a-z]+ )?(draw|drew|attract(ed)?|(take|took|pull(ed)?) in) \\$[\\d.]+ ?[mb])', 1.5, 'inflow'], ['surge', 1.5], ['surging', 1.5], ['rally', 1.5], ['rallies', 1.5], ['rallied', 1.5], ['breakout', 1.5], ['adopts(?= ([\\w-]+ ){0,2}(bitcoin|btc|crypto|stablecoins?|ethereum|blockchain|digital assets?))', 1.5, 'adopts'],
  // "Bitcoin pares gains after rallying to $49K" (23 Dec 2026) scored +2.5
  [GIVE + ' gains?$', -1, 'gives back gains'],
  ['rebound', 1], ['recover', 1], ['bounce', 1], ['jumps$', 1], ['jumped$', 1], [`(?<!less |${GIVE} )gains(?! tax)$`, 1, 'gains'], [`(?<!less |${GIVE} )gain(?! tax)$`, 1, 'gain'], ['climbs$', 1], ['rises$', 1],
  ['partnership', 1], ['adoption', 1], ['upgrade', 1], ['bullish', 1], ['accumulat', 1], ['buys(?! (back|zero|no)\\b)$', 1, 'buys'], ['launch', 0.5],
].map(([w, v, label]) => [label || w.replace(/\$$/, ''), v, new RegExp('(?<![a-z0-9])' + w.replace(/\$$/, '(?![a-z])'), 'g')]);

export const LABELS = LEX.map(([w]) => w);   // for the page test: every one of them has a Turkish word in public/index.html

// Whole-word match without regex escapes: name or ticker surrounded by non-alphanumerics.
const W = (t, f = '') => new RegExp('(^|[^A-Za-z0-9])' + t + '([^A-Za-z0-9]|$)', f);
const COIN_RX = {
  BTC: [/bitcoin(?! (cash|sv|gold)\b)/i, W('BTC')], ETH: [/ethereum(?! (classic|name service)\b|pow\b)/i, W('ether(?!\\.fi)', 'i'), W('ETH')], SOL: [/solana/i, W('SOL')],
  XRP: [W('XRP', 'i'), W('Ripple(?! [Ee]ffect)')], BNB: [W('BNB'), /binance coin/i], DOGE: [/dogecoin/i, W('DOGE')],
  ADA: [/cardano/i, W('ADA')], AVAX: [W('Avalanche(?! [Oo]f )'), W('AVAX')], LINK: [/chainlink/i, W('LINK')], SUI: [W('Sui'), W('SUI')],
};
// Every other coin by the name of its project ("Zcash", not only "ZEC"): whole words, written as the project writes them. Without it "Zcash jumps 20%" moved every coin
// a little and ZEC not more than the others. A name that is an ordinary word too ("Midnight", "Canton") counts only with 's or one of the words after "~" behind it.
// Read one by one in 248,464 old headlines that carry the tags of their coins (30 Dec 2026): "Dookey Dash" is a game, "Shytoshi Kusama" a person, "yield curve" no coin.
// Not here because they mostly mean something else: Arkham (quoted as a source), Brett, Maker, Core, Spark, Bounce, Momentum, Opinion, Based, Cap, Gas, Sign, Space, Home.
const NAMES = String.raw`
AAVE Aave; ACH Alchemy Pay; ACU Acurast; AERO Aerodrome; AEVO Aevo; AGLD Adventure Gold; AI Gensyn; AIXBT [Aa]ixbt; AKE Akedo; ALGO Algorand; ALLO Allora; ANIME Animecoin; APE Ape[Cc]oin;
APT Aptos; AR Arweave; ARB Arbitrum; ARX Arcium; ASTER Aster; ATH Aethir; ATOM Cosmos; AVNT Avantis|Veranta; AXIS Axis Robotics; AXS Axie Infinity; AZTEC Aztec; A Vaulta|EOS; BABY Babylon~labs|chain|genesis|staking|protocol|foundation|token;
BAND Band Protocol; BARD Lombard Finance; BAT Basic Attention Token; BCH Bitcoin Cash; BEAT Audiera; BERA Berachain; BICO Biconomy; BILL Billions Network; BIO Bio Protocol; BLUR (?<![Ll]ines? |to |may |can |could )Blur(?! (?:[Tt]he|[Ll]ines?|[Bb]etween)); BOME Book [Oo]f Meme|BOOK OF MEME;
BONK Bonk; BREV Brevis; BSB Block Street; BSV Bitcoin SV; BTW Bitway; CAKE Pancake[Ss]wap; CC Canton~network|coin|foundation|blockchain|token; CELO Celo; CFX Conflux; CHIP USD\.AI; CHZ Chiliz; COAI ChainOpera; COMP (?<!to |can |[Ww]oes |[Ll]osses )Compound(?! (?:[Yy]our|[Tt]he|[Ii]nterest|[Rr]eturns|[Ll]osses|[Ww]oes));
CP Cluster Protocol; CRO Cronos; CRV (?<![Yy]ield |[Ll]eft |[Ll]earning |[Bb]onding |[Bb]ell )Curve; CVX Convex Finance; DASH (?<!Dookey |Mad |Weekend )Dash(?! (?:[Ff]or|[Tt]o) ); DGAI DGrid; DNA NeoSoul; DOOD Doodles; DOS [Dd]app[Oo][Ss]|DAPPOS; DOT Polkadot; DYDX dYdX; EDEN OpenEden; EDGE edgeX; EGLD MultiversX|Elrond; EIGEN Eigen(?:Layer|Cloud|DA| Labs| Foundation);
ENA Ethena; ENJ Enjin; ENS Ethereum Name Service; ESP Espresso (?:Systems|Network); ETC Ethereum Classic; ETHFI [Ee]ther\.[Ff]i|Ether[Ff]i; ETHW EthereumPoW; F SynFutures; FARTCOIN Fartcoin; FET Fetch\.(?:ai|AI)|Artificial Superintelligence Alliance|ASI Alliance; FIL Filecoin; FLOKI Floki;
FOGO Fogo; FLOW Flow~blockchain|network|foundation|token|NFT; GALA Gala~games|token|film|music|chain|price; GLM Golem; GMT STEPN|Stepn; GPS GoPlus; GRAM Toncoin|TON|The Open Network; GRASS Grass~network|foundation|token|airdrop; GRT The Graph; H Humanity Protocol; HBAR Hedera; HMSTR Hamster Kombat;
HUMA Huma Finance; HYPE Hyperliquid; ICP Internet Computer|D(?:FINITY|finity); IMX Immutable; INIT Initia; INJ Injective; IOTA Iota; IRYS Irys; JCT Janction; JTO Jito; JUP Jupiter; KAITO Kaito; KAS Kaspa; KGEN KGeN; KII KiiChain; KITE Kite AI; KMNO Kamino; KSM (?<!Shytoshi |Yayoi )Kusama; LA Lagrange; LAYER Solayer; LDO Lido; LIGHT Bitlight; LINEA Linea;
LIT Lighter~exchange|DEX|token|halts|pauses|suspends|resumes|launches|raises|founder|airdrop|protocol|LIT; LPT Livepeer; LQTY Liquity; LTC Litecoin; LUNA Terra(?! [Nn]ova)|Terraform Labs|TerraUSD; MAGIC Treasure ?DAO; MANA Decentraland; MASK Mask Network; ME Magic Eden; MEGA MegaETH; MERL Merlin Chain; MET Meteora;
METIS Metis; MINA Mina (?:Protocol|Foundation); MON Monad; MOODENG Moo Deng; MORPHO Morpho; MOVE Movement~labs|network|foundation|token|MOVE; NEAR N(?:ear|EAR) (?:Protocol|Foundation); NEIRO Neiro; NIGHT Midnight~network|foundation|token|blockchain|mainnet|airdrop|sidechain|NIGHT;
NMR Numerai|Numeraire; NOT Notcoin; ONDO Ondo; ONE (?<!in )Harmony; OPG OpenGradient; OP Optimism~OP|foundation|network|superchain|collective|mainnet|testnet|token|tokens|airdrop|blockchain|rollup|transactions|bridge; OP (?:Arbitrum|Polygon|Base)(?:,| and|, and| &) Optimism;
ORDER Orderly Network; PARTI Particle Network; PENDLE Pendle; PENGU Pudgy Penguins?; PEOPLE ConstitutionDAO; PEPE Pepe; PI Pi (?:Network|[Cc]oin); PIPPIN Pippin; PLUME Plume; POL Polygon; POPCAT Popcat; PROS Pharos; PROVE Succinct Labs; PUMP Pump\.?[Ff]un; PYTH Pyth;
QTUM Qtum; RAVE RaveDAO; RAY Raydium; RENDER Render~network|token|foundation|price|RNDR|RENDER; ROBO Fabric Protocol; RSR Reserve Rights; RUNE T[Hh][Oo][Rr][Cc]hain; S Sonic~labs|foundation|blockchain|chain|token|upgrade|S; S Fantom; SAHARA Sahara AI; SAND The Sandbox; SEI Sei; SHELL MyShell; SHIB Shiba Inu;
SKY MakerDAO|Sky (?:Protocol|[Cc]o-founder|[Gg]overnance|[Ee]cosystem|[Tt]oken); SNX Synthetix; SPACE Spacecoin; SPK Spark (?:Protocol|Finance)|SparkLend; SPX SPX6900; SSV SSV Network; STRK Stark[Nn]et; STX Stacks(?! (?:Up (?:[Aa]gainst|[Tt]o|[Ww]ith)|Another|More|The|the|Its|Sats|Cash|of|\$?\d));
SUSHI (?<!Super )Sushi|Sushi[Ss]wap; SYRUP Maple Finance; TAO Bittensor; THETA Theta(?! [Dd]ecay); TIA Celestia; TRB Tellor; TRUMP (?<!Melania )(?:Official Trump|Trump(?:['’]s)? (?:[Mm]eme ?[Cc]oin|[Cc]oin|[Tt]oken)); TRUTH Swarm Network; TRX Tron|TRON; UB Unibase; UNI Uniswap; VANA Vana; VET Ve[Cc]hain; VIRTUAL Virtuals;
VVV Venice (?:AI|[Tt]oken); W Wormhole; WAL Walrus~protocol|foundation|token|network|WAL; WCT WalletConnect; WET HumidiFi; WIF [Dd]og[Ww]if[Hh]at; WLD Worldcoin|World Network; WLFI World Liberty; WOO WOO (?:Network|X); XDP Doppler Finance; XLM Stellar; XMR Monero; XPL Plasma~network|foundation|token|mainnet|chain|blockchain|XPL;
XTZ Tezos; YB Yield Basis; YFI Yearn(?! for); YGG Yield Guild; ZAMA Zama; ZBT ZEROBASE|ZeroBase; ZEC Z[Cc]ash; ZEN Horizen; ZETA ZetaChain; ZIL Zilliqa; ZK [Zz][Kk][Ss]ync; ZKP zkPass; ZORA Zora; ZRO LayerZero; ZRX 0x (?:Protocol|Labs); 1INCH 1inch; 2Z DoubleZero`
  .trim().split(/;\s*/).map(l => {
    const [, coin, name, , behind] = l.match(/^(\S+) ([^~]+)(~(.+))?$/), both = behind?.replace(/[a-z]+/g, w => `[${w[0]}${w[0].toUpperCase()}]${w.slice(1)}`);
    return [coin, new RegExp(`(?<![A-Za-z0-9])(?:${name})${both ? `(?:['’]s|[ -]\\(?\\$?(?:${both}))` : ''}(?![A-Za-z0-9])`)];
  });
// A headline is a sentence, not a bag of words. Every rule below is here because real headlines were read wrongly without it: on 25 Dec 2026 all 362 titles
// from the live feeds and 1,196 more from Google News were read together with their scores (examples in scripts/test/haber.mjs).
const rxs = (...l) => l.map(s => new RegExp(s, 'g'));
// "the selling is over", "the worst is behind us", "the bottom is in": good news
const ENDED = /\b((sell(ing|-off|off)?|crash|capitulation|bear market|downturn|correction|liquidations?|panic|the worst)( [a-z']+){0,2} (is|are|has|have|may be|might be|looks)( been)? (over|ended|done|finished|behind)|bottom(ing)?( [a-z']+){0,2} (is|may be|might be|looks) in)\b/;
// "recovering from overnight plunge": the bad word is what is being left behind
const LEFT_BEHIND = /\b(recover(s|ed|ing)?|rebound(s|ed|ing)?|bounc(es|ed|ing)) from (an |the |its )?([a-z-]+ ){0,2}(plunge|crash|drop|sell-?off|dip|slump|lows?)/;
// What has ended counts neither as bad nor as good: "reversing weekly outflows", "outflow streak ends", "SEC drops lawsuit", "ban lifted". Whole words: "extends its losing streak" is not "ends its losing streak".
const TURN = 'revers(e|es|ed|ing)|snap(s|ped|ping)?|end(s|ed|ing)?|break(s|ing)?|broke|halt(s|ed|ing)?|stop(s|ped|ping)?|eras(e|es|ed|ing)', LIFT = 'drop(s|ped|ping)?|lift(s|ed|ing)?|clos(e|es|ed|ing)|withdraw(s|n|ing)?|withdrew|overturn(s|ed|ing)?|win(s|ning)?|won';
const FLOW = '((in|out)flows?|streak|slump|slide|sell-?off|decline|downturn|bear market|rally|rebound|recovery|bounce)', CASE = '(lawsuits?|suit|cases?|charges?|claims?|appeals?|probes?|investigations?|bans?|sanctions?|indictments?|crackdown|freeze|suspension|restrictions?|enforcement action)';
const NEXT = "((?!(with|in|on|at|to|by|for|amid|after|as|over|following|from|because|when|while|but|since|due|than|into|under|against|during|despite|below|above) )\\$?[a-z0-9&'-]+([.,]\\d+)?[mbk%]? ){0,5}";
// More of something bad is no good news ("Crypto-related Thefts Soar To $1.38B" scored +2), less of it no bad news ("Crypto losses from fraud and hacks declined 12%" -4). Bets on a fall, a livelier
// market and a harder puzzle for the miners say nothing either way. Only where the move ends there: "attacks crash the network" is bad. Read for this: 170 old headlines of the kind with a score on the wrong side (31 Dec 2026).
const ILL = "(hacks|hacking|thefts?|phishing|scams|frauds?|crimes?|exploits|attacks|rug pulls|losses|liquidations|(?<!exchange )outflows|inflation|unemployment|layoffs|shorts|short (positions|interest|bets)|volatility|difficulty)";
const STAYS = "(?= *$| *[,;:.|?!\u2013\u2014]| \\$?\\d| (as|after|following|ahead|in|on|at|with|for|but|and|amid|amidst|to|by|from|below|above|under|over|past|more|less|again|down|nearly|about|almost|while|since|despite|during|this|last) )";
const ILL_MOVES = new RegExp(`(?<![a-z0-9-])${ILL}( (have|has|had))?( ((surge|soar|jump|climb|rise)(s|d|ed)?|rose)( (by|more than|over|nearly|about|almost))?( [\\d.]+%)? to| (to|hits?|reach(es|ed)?|sets?|at|near|nears))?( (an?|its|their|new|fresh|another)){0,3} $`), ILL_BEHIND = new RegExp(`^ (in|of) ([a-z0-9$'&-]+ ){0,2}${ILL}(?![a-z-])`);
const UP_DOWN = /^(surg|soar|jump|climb|rise|gain|record high|all-time high|plunge|crash|tumble|slump|drop|slid|slip|dip|sink|sank|declin)/, MOVE_ENDS = new RegExp('^' + STAYS);
const OVER = rxs(`(?<![\\w-])${ILL}(( and| from| through| in| due to|,)( crypto)? ${ILL}){0,3}( (have|has|had|are|were|is|was))? (falls?|fell|falling|drop(s|ped|ping)?|declin(es?|ed|ing)|decreas(es?|ed|ing)|slow(s|ed|ing)?|eas(es?|ed|ing)|cool(s|ed|ing)?|plunged?|plunges|slump(s|ed)?|slid|slides?|shr(ink|inks|ank)|down)( down)?${STAYS}`,
  `(?<![\\w-])(${TURN}) ${NEXT}${FLOW}(?![a-z])`, `(?<![\\w-])(${LIFT}|${TURN}) ${NEXT}${CASE}(?![a-z])`,
  `(?<![\\w-])${FLOW}( [a-z0-9'-]+){0,3} (ends?|ended|reverses|reversed|comes? to an end)(?= *$| *[,;:.|?!]| (as|after|in|on|at|with|for|but|and|amid) )`,
  `(?<![\\w-])${CASE}( (?!(as|while|but|after) )[a-z0-9'-]+){0,6} (lifts?|lifted|dropped|closed|withdrawn|ends|ended|overturned|eased)(?![a-z])`,
  `(?<![\\w-])(den(y|ies|ied|ying)|refut(es?|ed|ing)) ${NEXT}(hacks?|breach(es)?|exploits?|leaks?|attacks?)(?![a-z])`);   // "Bitget Wallet denies breach": none, as far as anybody knows
// A case that a judge throws out or that is settled: whatever it was about, the threat is gone
const COURT = /\b(dismiss(es|ed|ing|al|als)?|toss(es|ed)?|thrown out|settle(s|d|ment)?|cleared)\b/, COURT_STAYS = /\b(den(y|ies|ied)|reject(s|ed)?|refus(es|ed)|fail(s|ed)?|won't|will not)\b.*\b(dismiss|toss|settle)|\breviv(es|ed)\b/;
const LEGAL = /^(lawsuit|sues|sued|fraud|scam|charges|indict|probe|investigation|attack|crackdown)$/;
// Stolen money found, frozen or given back: the theft is old ("Singapore police, Tether recover $3.8M in stolen crypto"). A freeze "after" a hack, or a bounty "to recover funds after" it, is about a new one.
const FUNDS_BACK = [/\b(recover(s|ed|ing|y)?|return(s|ed|ing)?|restor(es?|ed|ing)|replenish\w*|refund(s|ed|ing)?|reimburs\w*)\b.*\b(stolen|stole|theft|heist|(looted|hacked) (coins|funds|assets|crypto|tokens|money)|scam|scams|scammers)\b|\b(stolen|stole|theft|heist|(looted|hacked) (coins|funds|assets|crypto|tokens|money)|scam|scams|scammers)\b.*\b(recover(s|ed|ing|y)?|return(s|ed|ing)?|restor(es?|ed|ing)|replenish\w*|refund(s|ed|ing)?|reimburs\w*)\b/,
  /\b(recover(s|ed|ing)?|refund(s|ed|ing)?|reimburs\w*) ([a-z0-9'-]+ ){0,3}(\$[\d.]+|[\d.]+(%| percent)|funds|assets|money)(?=.*\b(hack|hacked|exploit)\b)/, /\b(seiz|freez|froz)\w* ((?!(after|following|as|amid|over) )[$a-z0-9.,%&'-]+ ){0,7}(stolen|hacked|looted)\b/], STILL_GONE = /\bto (recover|refund|reimburse|return)\b.* (after|following) /;
const THEFT = /^(stolen|hackers stole|hackers drain|heist|hack|hacks|hacked|exploit|drained|scam|fraud|freez|frozen|recover)$/;
// 'recover' about lost money or keys is not a price recovery
const RECOVER_FUNDS = /recover(y|s|ed|ing)? (of )?(the |its )?(stolen |lost |hacked |customer |user )?(funds|money|keys?|assets|seed|wallets?|crypto|coins|tokens|private)|recovery (plan|service)|flaw|vulnerab|exploit|stolen|theft|breach|bug\b|leak/;
// "even at bear market depths", "even during the crash": the bad word is a concession, the headline says something held up
const CONCESSION = /\beven (at|in|during|through|amid|as|after) /;
// "reopens withdrawals after hack": the exchange is back, the hack is behind it. Withdrawals from a fund are something else.
const RESUMED = /(?<!\b(funds?|etfs?|investors) )\b(reopen|resum|restor|re-enabl)\w* (crypto |customer |user |all |full )?(withdrawals|deposits|trading|services|operations)/;
// A regulator allows something: "gets approval", "near approval", no-action relief, no registration needed. Hopes, odds and delays of an approval are not one.
const REGULATOR = /\b(etfs?|sec|regulat\w*|licen[cs]\w*|cftc|fca|mica)\b/, APPROVAL = /\b(?<!\bbe )(approves|approved|approving)\b|\b(gets?|got|wins?|won|receives?|received|secures?|secured|gains?|gained|grants?|granted|nears?) ([a-z0-9&'-]+ ){0,4}approval\b|^\W*approval (of|for)\b/;
const NO_APPROVAL = /\b(delay|postpon|reject|den(y|ies|ied)\b|unlikely|await|pending|odds|speculation|false|fake|overstep|overturn|vacat|unlawful|illegal|(block|strik|halt)(e?s|ed|ing)?\b|struck down)/;
// An approval is as good as what is approved: "Bond market melts down, hitting bitcoin, as Trump approves copper tariffs" scored +3 (seen live on 31 Dec 2026).
// One that has not come, that is false or only an "if" is none. Read for this: 338 old headlines with the word. For shares too (lib/stocks/news.js).
const POOR = "(tariffs?|sanctions?|moratoriums?|(?<!cbdc )bans?|arrests?|extraditions?|complaints?|indictments?|lawsuits?|class actions?|kill switch|liquidation|wind[- ]?down|crackdown|restrictions?|curbs|seizures?|forfeitures?|fines?|penalt(y|ies)|strikes?|attacks?|hikes?|reissuance|layoffs?|job cuts|sales? of \\$)";
const LIFTING = "(lift|eas(e|es|ing)\\b|end(s|ing)?\\b|remov|repeal|revers|scrap|reduc|refund|relief|exempt|paus|suspen|dismiss|settle|drop)";
export const POOR_DEAL = new RegExp(`(?<![\\w-])approv(es|ed|ing) (to (sell|liquidate)|(?!([^\\s,;:]+ ){0,5}${LIFTING})${NEXT}${POOR})(?![a-z-])|(?<![\\w-])${POOR}( (?!(as|while|but|after) )[a-z0-9'-]+){0,3} approved(?![a-z])`
  + "|(\\b(not|never)|n't)( yet| been){0,2} approved|\\b(false|falsely|fake|if|unless|whether|once(?!-))\\b[^,;:]* (approves|approved|approval)\\b");
const REG_CLEAR = /no-action (relief|letter)|(do not|does not|don't|doesn't|won't|will not) (need|require) (a )?(registration|licen)|\b(sec|cftc|regulat\w*|fca)\b[^.]{0,20} bless(es|ed)?\b/;
// The ups and downs of a price, as opposed to a hack or a ban
const FALL = /^(plunge|crash|tumble|slump|sell-?off|outflow|dump|bearish|liquidat|drop|falls|fell|falling|slides?|sliding|slips|slipped|dips|dipped|sink|sank|declin|downturn|bear market|pain|losing streak|struggl|re-?test lows|new lows|down %)$/;
const RISE = /^(inflow|surge|surging|rally|rallies|rallied|breakout|rebound|recover|bounce|jumps|jumped|gains|gain|climbs|rises|soars|soar|all-time high|record high)$/;
// "Can the rally last?", "could rally to $60K", "price prediction": half a piece of news, in that part of the headline. "Recovery stalls", "a failed bounce": no rise at all
const GUESS = /price (prediction|forecast)|(annual|weekly) forecast/, MAYBE = /\?|\b(predicts?|could|might|hopes?|hinges?|expects?|(?<!(than|as) )expected)\b/, PART = /[:;|–—?]|\. /, FADED = /\b(stall(s|ed|ing)?|fad(e|es|ed|ing)|falters?|los(es?|ing|t) steam|fail(s|ed)|fragile|elusive|uncertain|hits? a wall|surrenders?|unlikely|tough|dead-cat)\b/;
// Moves of other assets: a rally in the dollar or in bond yields is bad for crypto, a move of stocks or oil says nothing about it.
// Seen live 15-16 Dec 2026: "Bitcoin slips below $45,000 as the dollar 'wrecking-ball' rally continues" scored +2.3.
const DOLLAR = /(?<!illion-)\b(dollar|dxy|greenback|yields?)$/;
const OTHER = /\b(stocks?|equities|shares|nasdaq|s&p( 500)?|dow|nikkei|gold|silver|oil|nvidia|anthropic|openai|tesla|apple|chip-?backed debt|debt|bonds?|rates?)$/;
const CRYPTO_SUBJ = /\b(btc|ether|eth|etfs?|solana|xrp)$|(bitcoin|ethereum|crypto|tokens?|coins?)$/;
const STRONG_DOLLAR = /strong(er)? dollar|(?<![\w-])dollar strength|(?<!illion[ -]|[\w-])dollar('s)? (\w+ ){0,2}(gain|rally|surge|rise)/;
// "bitcoin and stocks slide": both. ("Bitcoin rises, oil slides" is not one of these: the crypto word has to stand right before the comma)
const JOINED = /\b(bitcoin|btc|ether|ethereum|eth|crypto|altcoins?|solana|xrp)(,| and| &) ([a-z&-]+ ){0,2}(stocks?|equities|shares|nasdaq|gold|silver|oil|bonds?) ([a-z-]+ ){0,2}$/;
// Who a word at position i is about: the last asset named in its clause, or 'in the dollar' just after it.
function subjectOf(t, i, len) {
  const clause = t.slice(0, i).split(/;|:|\.(?!\d)|—| as | while | but | after | amid | despite /).pop(), before = clause.split(',').pop();
  const behind = t.slice(i + len).replace(/^[a-z]+/, '');
  if (UP_DOWN.test(t.slice(i)) && (ILL_MOVES.test(before) && MOVE_ENDS.test(behind) || ILL_BEHIND.test(behind))) return 'other';
  const m = t.slice(i + len).match(/^\w* (in|for) (the )?(us )?((treasury |bond )?yields?|[a-z&]+( 500)?)/);      // "surge in bond yields" is about yields, not about bonds
  if (m && DOLLAR.test(m[4])) return 'dollar';
  if (m && OTHER.test(m[4])) return 'other';
  if (JOINED.test(clause)) return 'crypto';
  const words = before.replace(/['‘’"]/g, ' ').split(/[^a-z0-9&-]+/).filter(Boolean).slice(-5);
  while (words.length) {
    const w = words.pop();
    if (/^etfs?$/.test(w) && OTHER.test(words.at(-1))) return 'other';                     // gold ETFs
    if (CRYPTO_SUBJ.test(w)) return 'crypto';
    if (DOLLAR.test(w)) return 'dollar';
    if (OTHER.test(w)) return 'other';
  }
  return null;
}

const partAt = (t, i) => t.slice(0, i).split(PART).pop() + t.slice(i).match(/^[^]*?([:;|–—?]|\. |$)/)[0];

// Bullish is also the name of an exchange: "Bullish, Equiniti get SEC no-action relief", "3 years after Bullish takeover"
const COMPANY = /\bBullish(?=,|['’]s| (takeover|exchange|IPO|stock|shares)\b)|(?<=\b(for|by|after|with) )Bullish\b/g;
export function lex(text) {
  const t = ' ' + text.replace(COMPANY, 'the exchange').toLowerCase().replace(/[‘’]/g, "'") + ' ', has = rx => rx.test(t);
  const over = OVER.flatMap(rx => [...t.matchAll(rx)].map(m => [m.index, m.index + m[0].length]));
  const ended = has(ENDED), left = has(LEFT_BEHIND), resumed = has(RESUMED), poor = has(POOR_DEAL), back = FUNDS_BACK.some(has) && !has(STILL_GONE), court = has(COURT) && !has(COURT_STAYS);
  const even = t.search(CONCESSION), after = t.search(/ (after|following) /), words = [];
  for (const [w, v, rx] of LEX) {
    const m = [...t.matchAll(rx)].find(m => !over.some(([a, b]) => m.index >= a && m.index < b));
    if (!m) continue;
    const move = (v > 0 ? RISE : FALL).test(w), at = m.index;
    if (v < 0 && (ended || left) && !/hack|exploit|stolen|scam|fraud|breach/.test(w)) continue;
    if (v < 0 && (resumed || (even >= 0 && at > even))) continue;
    if (poor && w.startsWith('approve')) continue;
    if ((court && LEGAL.test(w)) || (back && THEFT.test(w)) || (w === 'recover' && has(RECOVER_FUNDS)) || (v > 0 && move && has(FADED))) continue;
    const who = v > 0 || move ? subjectOf(t, at, m[0].length) : null;
    if (who === 'other') continue;
    words.push(who === 'dollar' ? { w: w + ' (dolar)', v: -0.5 * Math.sign(v), at } : { w, v: move && (has(GUESS) || MAYBE.test(partAt(t, at))) ? v / 2 : v, at, move });
  }
  // "rebounds after a crash", "slips after a rally": what stands behind "after" is the past when the opposite move stands before it
  const now = words.filter(x => !(x.move && after >= 0 && x.at > after && words.some(y => y.move && y.at < after && y.v * x.v < 0)));
  let s = now.reduce((a, x) => a + x.v, 0); const hits = now.map(x => x.w);
  const add = (v, what) => { s += v; hits.push(what); };
  if (has(APPROVAL) && has(REGULATOR) && !has(NO_APPROVAL) && !poor) add(2, 'onay');
  if (has(REG_CLEAR)) add(1.5, 'düzenleyici izin');
  if (resumed) add(1, 'yeniden açıldı');
  if (has(STRONG_DOLLAR) && !hits.some(h => h.includes('(dolar)'))) add(-0.5, 'güçlü dolar');
  if (ended) add(2, 'dip sinyali');
  return { s, hits };
}

// Is a headline about crypto at all? Untagged news about AI stocks or chip exports should not move the crypto market score.
// Seen live 16 Dec 2026: "Anthropic Stock Jumps as Claude Maker Secures $1.9 Billion Data Center Deal" counted +2.3.
const CRYPTO_RX = /crypto|bitcoin|\bbtc\b|ethereum|\beth(er)?\b|blockchain|token|stablecoin|defi\b|web3|\bnfts?\b|altcoin|coinbase|binance|tether|usdt|usdc|onchain|on-chain|wallet|\bdex\b|satoshi|ledger|kraken|\bokx\b|bybit|bitmart|solana|\bxrp\b|memecoin|\bcoins?\b|miners?\b|mining|halving|exchange|perps?\b|cbdc|\bdao\b|staking|zcash|zksync|aave|uniswap|layer[- ]?2|rollup|airdrop|etherscan|trezor|saylor|microstrategy|\bstrc\b|ava labs|world liberty|circle\b|ripple/i;

// ... and by its ticker in capitals ("PEPE", "HYPE"), three letters or more. Left out: words that get capitals for emphasis or in an all-capitals title, and abbreviations of
// something else: all-time high, yearly rate, bank transfer, time zone, the S&P 500 ("Price predictions: SPX, DXY, BTC"), a proof, a satoshi, an attack, a satellite system.
const SKIP_TICKERS = new Set(['ONE', 'CAT', 'TRUST', 'USELESS', 'QUANT', 'CAP', 'RIVER', 'GAS', 'MEME', 'ORDER', 'PROMPT', 'FUN', 'TOP', 'NOT', 'SIGN', 'MAJOR', 'HOME', 'SPACE', 'SOON', 'DATA', 'ATH', 'APR', 'ACH', 'GMT', 'SPX', 'ZKP', 'SATS', 'DOS', 'DNA', 'GPS',
  'API', 'ETF', 'SEC', 'CEO', 'USD', 'USDT', 'USDC', 'ANT', 'NVDA', 'AI']);
const extraRx = new Map();
function tickerRx(c) { if (!extraRx.has(c)) extraRx.set(c, W(c)); return extraRx.get(c); }
// A coin the bot cannot trade counts too: news about Monero alone is no news for the whole market.
export function coinsIn(text, universe = []) {
  const found = new Set(Object.keys(COIN_RX).filter(c => COIN_RX[c].some(rx => rx.test(text))));
  for (const [c, rx] of NAMES) if (rx.test(text)) found.add(c);
  for (const c of universe) if (!COIN_RX[c] && c.length >= 3 && !SKIP_TICKERS.has(c) && /^[A-Z0-9]+$/.test(c) && tickerRx(c).test(text)) found.add(c);
  return [...found];
}
export function analyzeArticle(a, universe = []) {
  const ti = lex(a.title), de = lex(a.desc || '');
  // a negative headline is not rescued by positive words in the summary (and vice versa)
  const desc = ti.s && de.s && Math.sign(ti.s) !== Math.sign(de.s) ? 0 : de.s * 0.5;
  const score = Math.max(-4, Math.min(4, ti.s + desc));
  const text = a.title + ' ' + (a.desc || '');
  // The title says what the news is about, its summary compares: "Avalanche hits a record high || ... rival Ethereum" is no news about ETH. In 24 of 34 real cases
  // read on 30 Dec 2026 a coin that stood only in the summary got points that were not its own. A title without a coin: the summary's coins.
  const inTitle = coinsIn(a.title, universe), coins = inTitle.length ? inTitle : coinsIn(a.desc || '', universe);
  return { ...a, score: +score.toFixed(1), coins, crypto: coins.length > 0 || CRYPTO_RX.test(text), hits: [...new Set([...ti.hits, ...de.hits])].slice(0, 4) };
}

// Same story from two sources (or a live blog updated twice) is counted once.
// Seen live 16 Dec 2026: the CertiK $9.6B hack report came from Cointelegraph (-3.8) and Decrypt (-3) and counted twice.
const STOP = new Set(['with', 'from', 'that', 'this', 'into', 'after', 'over', 'says', 'said', 'will', 'could', 'live', 'updates', 'news', 'what', 'here', 'their', 'have', 'more', 'than', 'about', 'amid', 'below', 'above', 'under', 'back', 'just', 'year', 'week', 'today']);
export function storyKey(title) {
  const t = title.toLowerCase().replace(/\$(\d+(?:\.\d+)?)\s*(billion|b)\b/g, '$1b').replace(/\$(\d+(?:\.\d+)?)\s*(million|m)\b/g, '$1m')
    .replace(/\$(\d+),(\d{3})\b/g, (_, a, b) => (b === '000' ? a + 'k' : a + '.' + b + 'k')).replace(/\$(\d+(?:\.\d+)?)k\b/g, '$1k');
  return new Set(t.split(/[^a-z0-9.]+/).map(w => w.replace(/\.$/, '')).filter(w => (w.length >= 4 && !STOP.has(w)) || /\d/.test(w)).map(w => (/\d/.test(w) ? w : w.slice(0, 5))));
}
export function sameStory(a, b) {
  let n = 0, num = false;
  for (const w of a) if (b.has(w)) { n++; if (/\d/.test(w) && /[kmb]$|^\d+\.\d+$/.test(w)) num = true; }
  const j = n / (a.size + b.size - n || 1);
  return j >= 0.5 || (num && n >= 3);
}
function dedupe(articles) {
  const groups = [];
  for (const a of articles) {
    const k = storyKey(a.title);
    const g = groups.find(g => sameStory(g.key, k) && g.items.every(x => Math.abs(x.t - a.t) < 12 * 3.6e6 && Math.sign(x.score) === Math.sign(a.score)));
    if (g) g.items.push(a); else groups.push({ key: k, items: [a] });
  }
  // one entry per story: newest time, average score, all coins named
  return groups.map(({ items }) => items.length === 1 ? items[0] : {
    ...items[0], t: Math.max(...items.map(x => x.t)), score: items.reduce((s, x) => s + x.score, 0) / items.length,
    coins: [...new Set(items.flatMap(x => x.coins))], crypto: items.some(x => x.crypto !== false), dup: items.length,
  });
}

// Recency-weighted score per coin. Untagged market news (often about one small protocol or app)
// counts 0.3 for every coin and at most ±1 in total, so a single hack headline cannot block every trade.
// Untagged news that is not about crypto (AI stocks, chips, sports betting) does not count at all.
export function newsScores(articles, coins, now = Date.now()) {
  const out = Object.fromEntries(coins.map(c => [c, { score: 0, top: null }]));
  let market = 0;
  for (const a of dedupe(articles)) {
    const w = Math.exp(-Math.max(0, now - a.t) / 3.6e6 / 6);
    const v = a.score * w;
    if (!a.coins.length) { if (a.crypto !== false) market += v; continue; }
    for (const c of a.coins) if (out[c]) {
      out[c].score += v;
      if (!out[c].top || Math.abs(v) > Math.abs(out[c].top.v)) out[c].top = { v, title: a.title };
    }
  }
  const spill = Math.max(-1, Math.min(1, market * 0.3));
  for (const c of coins) out[c].score = +(out[c].score + spill).toFixed(2);
  return { coins: out, market: +market.toFixed(2) };
}
