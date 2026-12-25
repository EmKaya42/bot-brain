// Learning memory: every closed trade is reviewed, the results are bucketed by setup,
// and the rules below tighten entries that have been losing. Paper trading only.
import { CONFIG as C } from './config.js';
const H = 3.6e6;
const LOSS_R = -0.8;            // a trade at or below this counts as a full stop-out
const COIN_DIR_HOURS = 6;       // after a full stop-out, that coin + direction needs a stronger setup
const BUCKET_MIN = 5;           // trades a setup bucket needs before its stats are trusted
const BUCKET_BAD_R = -0.25;     // average R at or below which a bucket is marked weak
const BUCKET_WINDOW = 20;       // only a bucket's last 20 trades count, so a setup that recovers is trusted again
const EXTREME_FEAR = 15, EXTREME_GREED = 85;

const BUCKET_TR = {
  'dir:LONG': 'LONG işlemler', 'dir:SHORT': 'SHORT işlemler', 'agree:3': '3/4 uyumlu girişler', 'agree:4': '4/4 uyumlu girişler',
  'flow:0': 'para akışı 0 olan girişler', 'flow:1+': 'para akışı destekli girişler', '4h:with': '4H aynı yöndeyken', '4h:neutral': '4H nötrken',
  'fng:contra': 'aşırı duyguya karşı girişler', 'fng:mid': 'normal duygu ortamı',
};

// p (backtest only): { min, bad, win } instead of BUCKET_MIN, BUCKET_BAD_R, BUCKET_WINDOW; weak: true = weak setups block entries (C.LEARN_WEAK)
export function freshLearn(p) {
  return { v: 1, trades: [], rules: {}, lessons: [], buckets: {}, seen: {}, riskMult: 1, ...(p ? { p } : {}) };
}

const fmtR = r => (r >= 0 ? '+' : '') + r.toFixed(2) + 'R';

// Setup features recorded when a position is opened.
export function entryContext(row, flow, fng) {
  const hi = row.charts['4H']?.vote;
  return { v: C.STRAT.v, agree: Math.max(row.longs, row.shorts), flow, fng: fng?.value ?? null, h4: hi === row.dir ? 'with' : 'neutral' };
}

function bucketsOf(dir, ctx) {
  const b = [`dir:${dir}`, `agree:${ctx.agree >= 4 ? 4 : 3}`, `flow:${ctx.flow >= 1 ? '1+' : '0'}`, `4h:${ctx.h4}`];
  if (ctx.fng != null) b.push(contraSentiment(dir, ctx.fng) ? 'fng:contra' : 'fng:mid');
  return b;
}
function contraSentiment(dir, fng) {
  return (dir === 'SHORT' && fng <= EXTREME_FEAR) || (dir === 'LONG' && fng >= EXTREME_GREED);
}

function addLesson(L, key, text, t = Date.now()) {
  if (L.seen[key]) return null;
  L.seen[key] = t;
  const l = { t, key, text };
  L.lessons.unshift(l);
  L.lessons = L.lessons.slice(0, 40);
  return l;
}

const weakOn = L => L.p?.weak ?? C.LEARN_WEAK;   // Research 39: do weak setups block entries?

function recompute(L) {
  const B = {}, { min = BUCKET_MIN, bad = BUCKET_BAD_R, win = BUCKET_WINDOW } = L.p || {};
  // setup statistics only from trades taken under the current strategy version
  // newest first, so each bucket keeps only its most recent BUCKET_WINDOW trades
  for (const tr of L.trades.filter(t => (t.ctx?.v || 1) === C.STRAT.v).reverse()) for (const k of bucketsOf(tr.dir, tr.ctx)) {
    const b = B[k] || (B[k] = { n: 0, sumR: 0, wins: 0 });
    if (b.n >= win) continue;
    b.n++; b.sumR += tr.R; if (tr.R > 0) b.wins++;
  }
  for (const k in B) { const avg = B[k].sumR / B[k].n; B[k].avgR = +avg.toFixed(2); B[k].weak = B[k].n >= min && avg <= bad; }
  L.buckets = B;
  // two full stop-outs in a row: halve risk until the next winner
  const last = L.trades.slice(-2);
  L.riskMult = last.length === 2 && last.every(t => t.R <= LOSS_R) ? 0.5 : 1;
}

// Review a closed trade. Returns the lessons it produced (for the log).
export function learnFromClose(L, trade) {
  const ctx = trade.ctx || { agree: 3, flow: 0, fng: null, h4: 'neutral' };
  L.trades.push({ coin: trade.coin, dir: trade.dir, R: trade.R, pnl: trade.pnl, why: trade.why, ctx, t: trade.closedAt });
  L.trades = L.trades.slice(-300);
  const before = Object.fromEntries(Object.entries(L.buckets || {}).map(([k, b]) => [k, b.weak]));
  const prevRisk = L.riskMult;
  recompute(L);
  const out = [];
  const push = l => l && out.push(l);
  if (trade.R <= LOSS_R) {
    const key = trade.coin + ':' + trade.dir;
    L.rules[key] = { until: trade.closedAt + COIN_DIR_HOURS * H, why: `${trade.coin} ${trade.dir} ${fmtR(trade.R)}` };
    push(addLesson(L, `stop:${trade.coin}:${trade.dir}:${trade.closedAt}`,
      `${trade.coin} ${trade.dir} stop oldu (${fmtR(trade.R)}) · ${COIN_DIR_HOURS} saat boyunca ${trade.coin} ${trade.dir} için 4/4 uyum ve para akışı ≥1 şartı`, trade.closedAt));
  }
  for (const [k, b] of Object.entries(L.buckets)) if (b.weak && !before[k])
    push(addLesson(L, `weak:${k}:${L.trades.length}`, `${BUCKET_TR[k] || k} zayıf: ${b.n} işlemde ortalama ${fmtR(b.avgR)} · ${weakOn(L) ? 'bu tip girişler artık 4/4 uyum ve para akışı ≥1 istiyor'
      : 'sadece not: bu kadar az işlemden kural çıkarmak geçmiş testte kârı düşürdü, girişi engellemiyor'}`));
  for (const [k, b] of Object.entries(L.buckets)) if (before[k] && !b.weak)
    push(addLesson(L, `ok:${k}:${L.trades.length}`, `${BUCKET_TR[k] || k} toparlandı: son ${b.n} işlemde ortalama ${fmtR(b.avgR)}${weakOn(L) ? ' · ek şart kaldırıldı' : ''}`));
  if (L.riskMult < 1 && prevRisk === 1) push(addLesson(L, `risk:half:${L.trades.length}`, 'üst üste 2 tam stop · son iki işlem tam stop olmaktan çıkana kadar işlem başı risk yarıda'));
  if (L.riskMult === 1 && prevRisk < 1) push(addLesson(L, `risk:full:${L.trades.length}`, `${trade.R > 0 ? 'kazanç geldi' : 'son işlem küçük zararla kapandı, tam stop serisi bitti'} · işlem başı risk yeniden %${+(C.RISK * 100).toFixed(3)}`));
  return out;
}

// Extra requirements learned from past trades. Returns null if allowed, or the reason it is not.
export function learnedGate(L, row, flow, fng, now = Date.now()) {
  const agree = Math.max(row.longs, row.shorts), strong = agree >= 4 && flow >= 1;
  const rule = L.rules[row.coin + ':' + row.dir];
  if (rule && rule.until > now && !strong) return `ders: ${rule.why} sonrası 4/4 + para akışı ≥1 gerekli (${agree}/4, akış ${flow})`;
  const ctx = { agree, flow, fng: fng?.value ?? null, h4: row.charts['4H']?.vote === row.dir ? 'with' : 'neutral' };
  const weak = weakOn(L) ? bucketsOf(row.dir, ctx).filter(k => L.buckets[k]?.weak) : [];
  if (weak.length && !strong) return `ders: ${BUCKET_TR[weak[0]] || weak[0]} zayıf (ort ${fmtR(L.buckets[weak[0]].avgR)}) · 4/4 + akış ≥1 gerekli`;
  return null;
}

// Signal quality, used to rank candidates.
export const quality = (agree, flow) => agree + flow;

// What the first live mistakes and the research of 13-23 Dec 2026 taught, in that order. Written once into a new record: [key, headline, [[key, lesson], ...]].
const TAUGHT = [
  ['fix:v2', 'strateji v2 açıldı · grafik çizgileri, geniş stop, kısmi kâr alma, iz süren stop · 5 ders', [
    ['fix:v2-fees', 'test: eski kurallar 88 günde -%99 · stoplar %0.4 kadar dar olduğu için her işlemin ~0.4R\'si ücrete gidiyordu · stop artık en az %1 ve 1s grafiğin son dip/tepesinin ötesinde'],
    ['fix:v2-be', '7 işlem +1R\'ye gidip başa başta zararla kapandı · artık +1R\'de yarısı kârla kapanıyor, stop +0.2R\'ye çekiliyor, kalan kısım iz süren stopla takip ediliyor'],
    ['fix:v2-lines', 'grafik çizgileri eklendi: destek/direnç, trend çizgisi, tepe-dip yapısı · önünde 2R boşluk yoksa ve 1s yapı ters ise işlem açılmıyor'],
    ['fix:v2-htf', 'küçük grafikler (5dk/15dk) gürültü · artık 1s ve 4s grafik aynı yönü göstermeden giriş yok'],
    ['fix:v2-news', 'haber hataları düzeltildi: "çekimleri dondurdu" olumsuz, "toparlanıyor" olumlu sayılıyor · tek bir protokolün hack haberi tüm coinleri en fazla -1 etkiliyor'],
  ]],
  ['fix:r1', 'araştırma turu · 6 fikir test edildi · 1 kural eklendi (fonlama filtresi)', [
    ['fix:r1-funding', 'araştırma: fonlama +%0.01 üstündeyken LONG, −%0.01 altındayken SHORT açmamak (kalabalık tarafa girmemek) 88 günlük testte getiriyi +%8.8 → +%12.2 yaptı · eklendi'],
    ['fix:r1-rejected', 'araştırma: saat filtresi, kırılım+geri test, durgun piyasa filtresi ve zaman stopu test edildi · iki dönemde de iyileştirmedikleri için eklenmedi'],
  ]],
  ['fix:r2', 'araştırma turu 2 · 9 fikir test edildi · zayıf pozisyon değiştirme kapatıldı · günlük %2 kayıp limiti ve 10 günlük gidiş filtresi eklendi', [
    ['fix:r2-swap', 'araştırma 2: sinyali kaybolan pozisyonu yenisiyle değiştirmek 60 coinlik testte 78 kez oldu ve toplam −31.7R kaybettirdi · kapatıldı'],
    ['fix:r2-dll-mom', 'araştırma 2: günlük %2 kayıp limiti + son 10 günün gidişine ters işlem açmamak 60 coin / 56 günde getiriyi +%11.7 → +%23.7 yaptı (10 coin / 88 günde +%6.8 → +%6.0, yaklaşık aynı) · eklendi, izleniyor'],
    ['fix:r2-rejected', 'araştırma 2: Zaman Makinesi (geçmiş fiyat hareketiyle hedef/stop olasılığı) 10 coinde iyi, 60 coinde −%10 · BTC yön filtresi ve pozisyon boyutu sınırı da iyileştirmedi · eklenmedi'],
  ]],
  ['fix:r3', 'araştırma turu 3 · geçmiş para akışı verisiyle 40+ test · aşırı korku dersi kaldırıldı · haber puanlama düzeltildi · daha yakın iz süren stop bağımsız dönemde zarar ettirdi, eklenmedi', [
    ['fix:r3-contra', 'araştırma 3: "K&A aşırı korkudayken SHORT için para akışı ≥1" dersi tek bir kayıptan çıkmıştı · 4 veri setinin 3\'ünde getiriyi düşürdü (geçmiş para akışıyla 60 coin / 58 gün: +%28.9 → +%22.3) · kaldırıldı'],
    ['fix:r3-stop', 'araştırma 3: stop olan coin+yön için 6 saat 4/4 + para akışı ≥1 şartı geçmiş para akışıyla doğrulandı (+%15.1 → +%28.9) · kalıyor'],
    ['fix:r3-trail', 'araştırma 3: iz süren stopu 2 yerine 1.5 ATR yapmak ekim–aralık verisinde +%23.7 → +%32.8 gösterdi ama ağustos–ekim döneminde +%1.7 → −%9.3 · tek döneme uyum, eklenmedi'],
    ['fix:r3-window', 'araştırma 3: kurulum istatistikleri artık her kurulumun son 20 işlemine bakıyor · eskiden bir kurulum bir kez zayıf sayılınca düzelse de öyle kalabiliyordu'],
    ['fix:r3-news', 'haber hataları: "zorunlu satış bitti" olumsuz (−2), "Washington hackerlara karşı yapay zekâ" olumsuz (−3) sayılmıştı · "X bitti/geride kaldı" artık olumlu, "hackers" tek başına hack sayılmıyor'],
  ]],
  ['fix:r4', 'araştırma turu 4 · haber puanlama yeniden yazıldı (121 gerçek başlıkla) · kalıcı günlük limit geçmişte kararsız çıktı, eklenmedi · deneme laboratuvarı açıldı: kural setleri ayrı sanal hesaplarda yan yana', [
    ['fix:r4-dollar', 'haber hatası: "Bitcoin 45 binin altına indi, dolar rallisi sürüyor" +2.3 sayıldı ve 16 Aralık 13:10\'da 4/4 BTC SHORT\'u engelledi · dolar/getiri yükselişi artık kripto için olumsuz, hisse yükselişi nötr sayılıyor'],
    ['fix:r4-words', 'haber hatası: "issued" içindeki "sued", "airdrop" içindeki "drop", "generally" içindeki "rally" eşleşiyordu · kelimeler artık kelime başından aranıyor · "slips, dips, sink, slide, weigh on, down %64" eklendi'],
    ['fix:r4-offtopic', 'haber hatası: Anthropic hisse haberi +2.3, Nvidia çip haberi −2 piyasa puanını oynatıyordu · kriptoyla ilgisi olmayan haber artık sayılmıyor · aynı haber iki kaynaktan gelince bir kez sayılıyor'],
    ['fix:r4-sticky', 'araştırma 4: günlük limit gün boyu kalıcı olsun mu? ekim–aralık +%28.9 → +%31.4, ağustos–ekim +%0.3 → −%15.5 · kararsız, eklenmedi · limit kayıp %2\'nin altına inince kalkıyor (kayıt mesajı buna göre düzeltildi)'],
    ['fix:r4-lab', 'deneme laboratuvarı açıldı: gece yarısı arası, eski korku dersi, kalıcı limit, limitsiz, habersiz, 5 pozisyon, yakın iz süren stop ve para akışı şartı ayrı sanal hesaplarda kontrol grubuyla yan yana deneniyor · kontrolü yeterli işlemde geçen kural canlıya alınacak'],
  ]],
  ['fix:r5', 'araştırma 39 · kaybeden işlemler 2021\'den bugüne 43 dönemde incelendi (27\'sine daha önce hiç bakılmamıştı) · ana bot artık sadece SHORT açıyor, riski 20 küçük pozisyona bölüyor', [
    ['fix:r5-weak', 'araştırma 39: az işlemden çıkarılan "zayıf kurulum" dersi 43 geçmiş dönemin 28\'inde sonucu iyileştirmedi · artık girişi engellemiyor, sadece not olarak tutuluyor'],
    ['fix:r5-small', 'araştırma 39: sadece SHORT ve riski 5 büyük yerine 20 küçük pozisyona bölmek (işlem başı %1 → %0.25, toplam aynı) geçmişte en büyük düşüşü ortalama %20\'den %10\'a indirdi · ana bota eklendi'],
    ['fix:r5-long', 'araştırma 39: ana botun LONG işlemleri 43 geçmiş dönemin 31\'inde zarar etti, SHORT\'lar 26\'sında kazandı · ana bot artık sadece SHORT açıyor, LONG sinyalleri laboratuvarda izleniyor'],
  ]],
];
export const seed = (L, t = Date.now()) => TAUGHT.filter(([key]) => !L.seen[key])
  .map(([key, msg, list]) => { L.seen[key] = t; return { msg, lessons: list.map(([k, text]) => addLesson(L, k, text, t)).filter(Boolean) }; });

export function summary(L, now = Date.now()) {
  const rules = Object.entries(L.rules).filter(([, r]) => r.until > now).map(([k, r]) => ({ key: k, until: r.until, why: r.why }));
  // weak: only what blocks entries now (the dashboard counts it as a rule); noted = weak setups that are only watched
  const low = Object.entries(L.buckets).filter(([, b]) => b.weak).map(([k, b]) => ({ key: k, label: BUCKET_TR[k] || k, n: b.n, avgR: b.avgR }));
  return { lessons: L.lessons.slice(0, 15), rules, weak: weakOn(L) ? low : [], noted: weakOn(L) ? [] : low, riskMult: L.riskMult, reviewed: L.trades.length };
}
