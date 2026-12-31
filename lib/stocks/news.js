import { POOR_DEAL } from '../news.js';

// Free keyword sentiment for Turkish and English stock headlines, and matching headlines to companies.
// A rough guide only: a word list cannot read sarcasm, context or numbers.
// Words match at the start of a word, as in lib/news.js. Seen live in Dec 2026: 'gains' in "against" made a court case good news and 'sued' in
// "issued" a storm warning bad news. A trailing $ means the whole word. Longer entries come first and use up their text, so "faizi artırdı"
// (they raised the interest rate) is not also counted as 'artırdı' (it went up), and "surges" counts once.
const LEX = [
  // Turkish
  ['iflas', -3], ['konkordato', -3], ['kayyum', -3], ['manipülasyon', -2.5], ['soruşturma', -2], ['gözaltı', -2], ['tutuklan', -2],
  ['işlem yasağı', -2], ['spk ceza', -2], ['para cezası', -1.5], ['dava', -1], ['zarar açıkladı', -2], ['zarara geçti', -2], ['net zarar', -1.5],
  ['sert düş', -2], ['çöktü', -2], ['çöküş', -2], ['satış baskısı', -1.5], ['taban oldu', -2], ['tabana', -1.5], ['değer kaybı', -1],
  ['geriledi', -1], ['düştü', -1], ['düşüş', -1], ['kaybetti', -1], ['endişe', -1], ['risk', -0.5], ['sat tavsiyesi', -1.5], ['not indirimi', -1.5],
  ['faiz artırımı', -1.5], ['faizi artırdı', -1.5], ['enflasyon yükseldi', -1], ['kur şoku', -2], ['resesyon', -1.5], ['grev', -1],
  ['rekor', 1.5], ['tavan oldu', 2], ['tavana', 1.5], ['yükseldi', 1], ['yükseliş', 1], ['arttı', 1], ['artırdı', 1], ['kazandı', 1],
  ['kârı arttı', 2], ['karı arttı', 2], ['kâr açıkladı', 1.5], ['temettü', 1], ['bedelsiz', 1.5], ['geri alım', 1.5],
  ['ihale', 0.5], ['sözleşme imzaladı', 1.5], ['anlaşma imzaladı', 1.5], ['sipariş aldı', 1.5], ['ihracat', 0.5],
  ['al tavsiyesi', 1.5], ['hedef fiyat', 0.3], ['not artırımı', 1.5], ['faiz indirimi', 1.5], ['faizi indirdi', 1.5], ['enflasyon geriledi', 1],
  ['toparlandı', 1], ['güçlü', 0.5],
  // English
  ['bankrupt', -3], ['chapter 11', -3], ['fraud', -2.5], ['indict', -2], ['investigation', -1.5], ['probe', -1.5], ['antitrust', -1.5],
  ['fda rejects', -1.5], ['lawsuit', -1.5], ['sued', -1.5], ['recall', -1.5], ['layoff', -1], ['job cuts', -1], ['cuts guidance', -2], ['lowers guidance', -2],
  ['cuts forecast', -2], ['misses', -1.5], ['missed estimates', -1.5], ['downgrade', -1.5], ['warns', -1.5], ['weak demand', -1.5],
  ['plunge', -2], ['sinks', -1.5], ['tumble', -1.5], ['slump', -1.5], ['sell-off', -1.5], ['selloff', -1.5], ['falls$', -1], ['drops$', -1],
  ['slides$', -1], ['declin', -1], ['fears', -1], ['recession', -1.5], ['tariff', -1], ['rate hike', -1.5], ['hot inflation', -1.5],
  ['record high', 2], ['all-time high', 2], ['soars$', 2], ['surge', 1.5], ['jumps$', 1], ['rallies$', 1.5], ['rally$', 1],
  ['gains$', 1], ['rises$', 1], ['climbs$', 1], ['beats$', 1.5], ['tops estimates', 1.5], ['raises guidance', 2], ['raises forecast', 2],
  ['upgrade', 1.5], ['buyback', 1.5], ['dividend', 0.5], ['strong demand', 1], ['wins contract', 1.5], ['approval', 1.5], ['approves', 1.5],
  ['rate cut', 1.5], ['cools$', 0.5], ['rebound', 1], ['outperform', 1],
];
// one lower case for both languages (I, İ, ı and i are the same letter here), without quotation marks: “AL” tavsiyesi
const norm = s => s.toLocaleLowerCase('tr').replace(/ı/g, 'i').replace(/[“”"«»]|(?<![\p{L}\p{N}])['‘’]|['‘’](?![\p{L}\p{N}])/gu, '');
const RX = LEX.map(([w, v]) => [w.replace('$', ''), v, new RegExp('(?<![\\p{L}\\p{N}])' + norm(w).replace('$', '(?![\\p{L}\\p{N}])'), 'gu')]).sort((a, b) => b[0].length - a[0].length);
// Up and down say something about shares only when the headline is about shares: a record of the dollar or cheaper gold is neither good nor bad for them
// (seen live on 24 Dec 2026: the dollar's record counted as +2.5 for Borsa İstanbul). News on interest rates and the like still counts.
const OTHER = /^\P{L}*(?:(?:gram|ons|çeyrek|spot|abd|us|the|avustralya|kanada|yeni zelanda|ingiliz)\s+)*(?:altin|gümüş|dolar|euro|avro|sterlin|petrol(?! ofisi)|brent|bitcoin|kripto|(?:gold|silver|dollar(?! general| tree)|oil|crude|crypto)(?!\p{L}))/u;
const SHARES = /borsa|bist|hisse|endeks|(?<!\p{L})(?:stock|share|nasdaq|dow|s&p|wall street|equit)/u;
const MOVES = new Set(['sert düş', 'çöktü', 'çöküş', 'satış baskısı', 'değer kaybı', 'geriledi', 'düştü', 'düşüş', 'kaybetti', 'rekor', 'yükseldi', 'yükseliş', 'arttı', 'artırdı', 'kazandı', 'toparlandı', 'güçlü',
  'plunge', 'sinks', 'tumble', 'slump', 'sell-off', 'selloff', 'falls', 'drops', 'slides', 'declin', 'record high', 'all-time high', 'soars', 'surge', 'jumps', 'rallies', 'rally', 'gains', 'rises', 'climbs', 'rebound']);
// An approval that is refused, delayed or only hoped for is none ("Lilly to seek FDA approval" scored +1.5 like the approval itself, read on 30 Dec 2026)
const NO_APPROVAL = /(?<!\p{L})(?:(?:reject|delay|await|seek|block|overturn|revok)\p{L}*|den(?:y|ies|ied)|no|without)\s+(?:\S+\s+){0,5}approval|approvals?\s+(?:[^\s,;:]+\s+){0,6}(?:pending|delayed|denied|rejected|blocked|overturned|revoked)(?!\p{L})/u;
export function sentiment(title, company = false) {              // company: the headline names one of ours
  let t = norm(title), s = 0; const hits = [], other = !company && OTHER.test(t) && !SHARES.test(t), none = NO_APPROVAL.test(t), poor = POOR_DEAL.test(t);
  for (const [w, v, rx] of RX) {
    if ((other && MOVES.has(w)) || (none && w === 'approval') || (poor && w.startsWith('approv'))) continue;
    const rest = t.replace(rx, '#'); if (rest !== t) { t = rest; s += v; hits.push(w); }
  }
  return { score: +Math.max(-4, Math.min(4, s)).toFixed(1), hits: hits.slice(0, 4) };
}

// Names a headline uses for each company (the ticker alone is matched as a whole word in capitals).
export const NAMES = {
  AKBNK: ['Akbank'], ALARK: ['Alarko'], ASELS: ['Aselsan'], ASTOR: ['Astor'], BIMAS: ['BİM', 'BIM Birleşik'], CCOLA: ['Coca-Cola İçecek'],
  DOAS: ['Doğuş Otomotiv'], EKGYO: ['Emlak Konut'], ENKAI: ['Enka'], EREGL: ['Ereğli', 'Erdemir'], FROTO: ['Ford Otosan'], GARAN: ['Garanti BBVA', 'Garanti Bankası'],
  GUBRF: ['Gübretaş'], HEKTS: ['Hektaş'], ISCTR: ['İş Bankası'], KCHOL: ['Koç Holding'], KONTR: ['Kontrolmatik'], TRALT: ['Koza Altın', 'TR Altın'],
  KRDMD: ['Kardemir'], MGROS: ['Migros'], OYAKC: ['Oyak Çimento'], PETKM: ['Petkim'], PGSUS: ['Pegasus'], SAHOL: ['Sabancı Holding'],
  SASA: ['Sasa Polyester'], SISE: ['Şişecam'], TAVHL: ['TAV Havalimanları'], TCELL: ['Turkcell'], THYAO: ['Türk Hava Yolları', 'THY'],
  TOASO: ['Tofaş'], TTKOM: ['Türk Telekom'], TUPRS: ['Tüpraş'], ULKER: ['Ülker'], YKBNK: ['Yapı Kredi'], AEFES: ['Anadolu Efes'], MAVI: ['Mavi Giyim'],
  ARCLK: ['Arçelik'], BRSAN: ['Borusan'], CIMSA: ['Çimsa'], ENJSA: ['Enerjisa'], HALKB: ['Halkbank'], VAKBN: ['VakıfBank', 'Vakıfbank'],
  OTKAR: ['Otokar'], SOKM: ['Şok Market'], TSKB: ['TSKB', 'Türkiye Sınai Kalkınma'], AKSEN: ['Aksa Enerji'], ODAS: ['Odaş'],
  AAPL: ['Apple'], MSFT: ['Microsoft'], NVDA: ['Nvidia'], AMZN: ['Amazon'], GOOGL: ['Alphabet', 'Google'], META: ['Meta Platforms', 'Facebook'],
  TSLA: ['Tesla'], AVGO: ['Broadcom'], 'BRK-B': ['Berkshire'], JPM: ['JPMorgan'], V: ['Visa'], MA: ['Mastercard'], UNH: ['UnitedHealth'],
  XOM: ['Exxon'], LLY: ['Eli Lilly'], JNJ: ['Johnson & Johnson'], PG: ['Procter & Gamble'], HD: ['Home Depot'], COST: ['Costco'],
  WMT: ['Walmart'], NFLX: ['Netflix'], AMD: ['AMD'], CRM: ['Salesforce'], ORCL: ['Oracle'], KO: ['Coca-Cola'], PEP: ['PepsiCo'],
  MRK: ['Merck'], ABBV: ['AbbVie'], BAC: ['Bank of America'], CVX: ['Chevron'], ADBE: ['Adobe'], CSCO: ['Cisco'], INTC: ['Intel'],
  QCOM: ['Qualcomm'], TXN: ['Texas Instruments'], DIS: ['Disney'], MCD: ["McDonald's"], NKE: ['Nike'], PLTR: ['Palantir'], UBER: ['Uber'],
};
export const base = s => s.replace(/\.IS$/, '');
const rx = new Map();
function matcher(sym) {
  const b = base(sym);
  if (!rx.has(b)) {
    const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const parts = [...(NAMES[b] || []).map(esc), ...(b.length >= 3 ? [esc(b)] : [])];
    rx.set(b, parts.length ? new RegExp(`(^|[^\\p{L}\\p{N}])(${parts.join('|')})(?=[^\\p{L}\\p{N}]|$|'|’)`, 'u') : null);
  }
  return rx.get(b);
}
// Which of the symbols a headline mentions.
export function tagStocks(title, symbols) {
  return symbols.filter(s => matcher(s)?.test(title));
}
// Search query for one company's news.
export function companyQuery(sym) {
  const b = base(sym), n = NAMES[b] || [];
  return [...n.map(x => `"${x}"`), b.length >= 3 && !n.includes(b) ? `"${b}"` : null].filter(Boolean).join(' OR ');
}
// Recency-weighted average of headline scores (a day-old headline counts about a third); with little fresh news it fades towards 0.
export function newsScore(items, now = Date.now()) {
  let s = 0, w = 0;
  for (const a of items) { const k = Math.exp(-Math.max(0, now - a.t) / 864e5); s += a.score * k; w += k; }
  return +(s / Math.max(1, w)).toFixed(2);
}
