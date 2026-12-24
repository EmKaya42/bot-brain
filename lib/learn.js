// Learning memory: every closed trade is reviewed, the results are bucketed by setup,
// and the rules below tighten entries that have been losing. Paper trading only.
import { CONFIG as C } from './config.js';
const H = 3.6e6;
const LOSS_R = -0.8;            // a trade at or below this counts as a full stop-out
const COIN_DIR_HOURS = 6;       // after a full stop-out, that coin + direction needs a stronger setup
const BUCKET_MIN = 5;           // trades a setup bucket needs before its stats are trusted
const BUCKET_BAD_R = -0.25;     // average R at or below which a bucket is marked weak
const BUCKET_WINDOW = 20;       // only a bucket's last 20 trades count, so a setup that recovers is trusted again
const STALE_HOURS = 2;          // a position this old, not at breakeven, with its signal gone, can be replaced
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
    if (C.STRAT.contraFlow && ctx.fng != null && contraSentiment(trade.dir, ctx.fng) && ctx.flow < 1)
      push(addLesson(L, 'rule:contra-flow',
        `aşırı duygu ortamında (K&A ${ctx.fng}) para akışı desteği olmadan açılan ${trade.dir} kaybetti · bundan sonra K&A ≤${EXTREME_FEAR} iken SHORT, ≥${EXTREME_GREED} iken LONG için para akışı ≥1 şartı`, trade.closedAt));
  }
  for (const [k, b] of Object.entries(L.buckets)) if (b.weak && !before[k])
    push(addLesson(L, `weak:${k}:${L.trades.length}`, `${BUCKET_TR[k] || k} zayıf: ${b.n} işlemde ortalama ${fmtR(b.avgR)} · ${weakOn(L) ? 'bu tip girişler artık 4/4 uyum ve para akışı ≥1 istiyor'
      : 'sadece not: bu kadar az işlemden kural çıkarmak geçmiş testte kârı düşürdü, girişi engellemiyor'}`));
  for (const [k, b] of Object.entries(L.buckets)) if (before[k] && !b.weak)
    push(addLesson(L, `ok:${k}:${L.trades.length}`, `${BUCKET_TR[k] || k} toparlandı: son ${b.n} işlemde ortalama ${fmtR(b.avgR)}${weakOn(L) ? ' · ek şart kaldırıldı' : ''}`));
  if (L.riskMult < 1 && prevRisk === 1) push(addLesson(L, `risk:half:${L.trades.length}`, 'üst üste 2 tam stop · son iki işlem tam stop olmaktan çıkana kadar işlem başı risk yarıda'));
  if (L.riskMult === 1 && prevRisk < 1) push(addLesson(L, `risk:full:${L.trades.length}`, `${trade.R > 0 ? 'kazanç geldi' : 'son işlem küçük zararla kapandı, tam stop serisi bitti'} · işlem başı risk yeniden %${+(C.RISK * 100).toFixed(2)}`));
  return out;
}

// Extra requirements learned from past trades. Returns null if allowed, or the reason it is not.
export function learnedGate(L, row, flow, fng, now = Date.now()) {
  const agree = Math.max(row.longs, row.shorts), strong = agree >= 4 && flow >= 1;
  const rule = L.rules[row.coin + ':' + row.dir];
  if (rule && rule.until > now && !strong) return `ders: ${rule.why} sonrası 4/4 + para akışı ≥1 gerekli (${agree}/4, akış ${flow})`;
  // The 'aşırı duygu' rule (rule:contra-flow) was learned from one loss on 13 Dec 2026. Research 3 tested it on
  // 4 data sets (3 with past money flow): it lowered the return in 3 of them, so it no longer blocks entries.
  if (C.STRAT.contraFlow && L.seen['rule:contra-flow'] && fng?.value != null && contraSentiment(row.dir, fng.value) && flow < 1)
    return `ders: K&A ${fng.value} iken ${row.dir} için para akışı ≥1 gerekli`;
  const ctx = { agree, flow, fng: fng?.value ?? null, h4: row.charts['4H']?.vote === row.dir ? 'with' : 'neutral' };
  const weak = weakOn(L) ? bucketsOf(row.dir, ctx).filter(k => L.buckets[k]?.weak) : [];
  if (weak.length && !strong) return `ders: ${BUCKET_TR[weak[0]] || weak[0]} zayıf (ort ${fmtR(L.buckets[weak[0]].avgR)}) · 4/4 + akış ≥1 gerekli`;
  return null;
}

// Signal quality, used to rank candidates and to decide on replacing a stale position.
export const quality = (agree, flow) => agree + flow;

// An open position whose signal has faded and that is not making money.
export function isStale(p, row, now = Date.now()) {
  if (p.be || now - p.openedAt < STALE_HOURS * H || (p.upnl ?? 0) > 0) return false;
  const own = p.dir === 'LONG' ? row.longs : row.shorts;
  return own <= 1;
}

// One-time review of trades that closed before the learning memory existed.
export function backfill(L, st) {
  if (L.trades.length || !st.closed.length) return [];
  const out = [];
  for (const c of st.closed.slice().reverse()) {
    let flow = 0;
    const ent = st.log.find(l => l.type === 'ENTER' && l.coin === c.coin && Math.abs(l.t - c.openedAt) < 120_000);
    if (ent && ent.msg.includes('para akışı ')) flow = parseInt(ent.msg.split('para akışı ')[1], 10) || 0;
    const agree = (c.votes.match(c.dir === 'LONG' ? /:L/g : /:S/g) || []).length;
    const h4 = c.votes.includes('4H:' + c.dir[0]) ? 'with' : 'neutral';
    c.ctx = c.ctx || { agree, flow, fng: st.fng?.value ?? null, h4 };
    out.push(...learnFromClose(L, c));
  }
  return out;
}

// Lessons from mistakes seen in the first hours of live running.
export function seedLessons(L, t = Date.now()) {
  const out = [];
  const push = l => l && out.push(l);
  push(addLesson(L, 'fix:news-neg', 'haber hatası: "BTC düşük 30 binlere inebilir" başlığı olumlu sayıldı · olumsuz başlıkta açıklamadaki olumlu kelimeler artık yok sayılıyor, "drop/decline/downside" eklendi', t));
  push(addLesson(L, 'fix:rank', 'pozisyonlar dolu iken daha güçlü sinyaller (AVAX 4H uyumlu, BNB) kaçtı · adaylar artık uyum + para akışı puanına göre sıralanıyor', t));
  push(addLesson(L, 'fix:rotate', `${STALE_HOURS} saattir kârda olmayan, başa başa çekilmemiş ve sinyali kaybolmuş pozisyon, daha güçlü bir aday varsa kapatılıp yerine o açılıyor`, t));
  return out;
}

// Strategy v2 (13 Dec 2026): what the first 16 live trades and an 88-day backtest taught.
export function seedV2(L, t = Date.now()) {
  if (L.seen['fix:v2']) return [];
  const out = [];
  const push = l => l && out.push(l);
  recompute(L);
  push(addLesson(L, 'fix:v2-fees', 'test: eski kurallar 88 günde -%99 · stoplar %0.4 kadar dar olduğu için her işlemin ~0.4R\'si ücrete gidiyordu · stop artık en az %1 ve 1s grafiğin son dip/tepesinin ötesinde', t));
  push(addLesson(L, 'fix:v2-be', '7 işlem +1R\'ye gidip başa başta zararla kapandı · artık +1R\'de yarısı kârla kapanıyor, stop +0.2R\'ye çekiliyor, kalan kısım iz süren stopla takip ediliyor', t));
  push(addLesson(L, 'fix:v2-lines', 'grafik çizgileri eklendi: destek/direnç, trend çizgisi, tepe-dip yapısı · önünde 2R boşluk yoksa ve 1s yapı ters ise işlem açılmıyor', t));
  push(addLesson(L, 'fix:v2-htf', 'küçük grafikler (5dk/15dk) gürültü · artık 1s ve 4s grafik aynı yönü göstermeden giriş yok', t));
  push(addLesson(L, 'fix:v2-news', 'haber hataları düzeltildi: "çekimleri dondurdu" olumsuz, "toparlanıyor" olumlu sayılıyor · tek bir protokolün hack haberi tüm coinleri en fazla -1 etkiliyor', t));
  L.seen['fix:v2'] = t;
  return out;
}

// Research round 13 Dec 2026: what was tested on 88 days of past candles and what was kept.
export function seedResearch1(L, t = Date.now()) {
  if (L.seen['fix:r1']) return [];
  const out = [];
  const push = l => l && out.push(l);
  push(addLesson(L, 'fix:r1-funding', 'araştırma: fonlama +%0.01 üstündeyken LONG, −%0.01 altındayken SHORT açmamak (kalabalık tarafa girmemek) 88 günlük testte getiriyi +%8.8 → +%12.2 yaptı · eklendi', t));
  push(addLesson(L, 'fix:r1-rejected', 'araştırma: saat filtresi, kırılım+geri test, durgun piyasa filtresi ve zaman stopu test edildi · iki dönemde de iyileştirmedikleri için eklenmedi', t));
  L.seen['fix:r1'] = t;
  return out;
}

export function seedResearch2(L, t = Date.now()) {
  if (L.seen['fix:r2']) return [];
  const out = [];
  const push = l => l && out.push(l);
  push(addLesson(L, 'fix:r2-swap', 'araştırma 2: sinyali kaybolan pozisyonu yenisiyle değiştirmek 60 coinlik testte 78 kez oldu ve toplam −31.7R kaybettirdi · kapatıldı', t));
  push(addLesson(L, 'fix:r2-dll-mom', 'araştırma 2: günlük %2 kayıp limiti + son 10 günün gidişine ters işlem açmamak 60 coin / 56 günde getiriyi +%11.7 → +%23.7 yaptı (10 coin / 88 günde +%6.8 → +%6.0, yaklaşık aynı) · eklendi, izleniyor', t));
  push(addLesson(L, 'fix:r2-rejected', 'araştırma 2: Zaman Makinesi (geçmiş fiyat hareketiyle hedef/stop olasılığı) 10 coinde iyi, 60 coinde −%10 · BTC yön filtresi ve pozisyon boyutu sınırı da iyileştirmedi · eklenmedi', t));
  L.seen['fix:r2'] = t;
  return out;
}

// Research 3 (14 Dec 2026): first test of the learned rules with past money flow (OKX 1H taker volume and open interest).
export function seedResearch3(L, t = Date.now()) {
  if (L.seen['fix:r3']) return [];
  const out = [];
  const push = l => l && out.push(l);
  push(addLesson(L, 'fix:r3-contra', 'araştırma 3: "K&A aşırı korkudayken SHORT için para akışı ≥1" dersi tek bir kayıptan çıkmıştı · 4 veri setinin 3\'ünde getiriyi düşürdü (geçmiş para akışıyla 60 coin / 58 gün: +%28.9 → +%22.3) · kaldırıldı', t));
  push(addLesson(L, 'fix:r3-stop', 'araştırma 3: stop olan coin+yön için 6 saat 4/4 + para akışı ≥1 şartı geçmiş para akışıyla doğrulandı (+%15.1 → +%28.9) · kalıyor', t));
  push(addLesson(L, 'fix:r3-trail', 'araştırma 3: iz süren stopu 2 yerine 1.5 ATR yapmak ekim–aralık verisinde +%23.7 → +%32.8 gösterdi ama ağustos–ekim döneminde +%1.7 → −%9.3 · tek döneme uyum, eklenmedi', t));
  push(addLesson(L, 'fix:r3-window', 'araştırma 3: kurulum istatistikleri artık her kurulumun son 20 işlemine bakıyor · eskiden bir kurulum bir kez zayıf sayılınca düzelse de öyle kalabiliyordu', t));
  push(addLesson(L, 'fix:r3-news', 'haber hataları: "zorunlu satış bitti" olumsuz (−2), "Washington hackerlara karşı yapay zekâ" olumsuz (−3) sayılmıştı · "X bitti/geride kaldı" artık olumlu, "hackers" tek başına hack sayılmıyor', t));
  L.seen['fix:r3'] = t;
  return out;
}

// Research 4 (16 Dec 2026): news scoring rewritten on 121 real headlines, daily limit checked, test lab opened.
export function seedResearch4(L, t = Date.now()) {
  if (L.seen['fix:r4']) return [];
  const out = [];
  const push = l => l && out.push(l);
  push(addLesson(L, 'fix:r4-dollar', 'haber hatası: "Bitcoin 45 binin altına indi, dolar rallisi sürüyor" +2.3 sayıldı ve 16 Aralık 13:10\'da 4/4 BTC SHORT\'u engelledi · dolar/getiri yükselişi artık kripto için olumsuz, hisse yükselişi nötr sayılıyor', t));
  push(addLesson(L, 'fix:r4-words', 'haber hatası: "issued" içindeki "sued", "airdrop" içindeki "drop", "generally" içindeki "rally" eşleşiyordu · kelimeler artık kelime başından aranıyor · "slips, dips, sink, slide, weigh on, down %64" eklendi', t));
  push(addLesson(L, 'fix:r4-offtopic', 'haber hatası: Anthropic hisse haberi +2.3, Nvidia çip haberi −2 piyasa puanını oynatıyordu · kriptoyla ilgisi olmayan haber artık sayılmıyor · aynı haber iki kaynaktan gelince bir kez sayılıyor', t));
  push(addLesson(L, 'fix:r4-sticky', 'araştırma 4: günlük limit gün boyu kalıcı olsun mu? ekim–aralık +%28.9 → +%31.4, ağustos–ekim +%0.3 → −%15.5 · kararsız, eklenmedi · limit kayıp %2\'nin altına inince kalkıyor (kayıt mesajı buna göre düzeltildi)', t));
  push(addLesson(L, 'fix:r4-lab', 'deneme laboratuvarı açıldı: gece yarısı arası, eski korku dersi, kalıcı limit, limitsiz, habersiz, 5 pozisyon, yakın iz süren stop ve para akışı şartı ayrı sanal hesaplarda kontrol grubuyla yan yana deneniyor · kontrolü yeterli işlemde geçen kural canlıya alınacak', t));
  L.seen['fix:r4'] = t;
  return out;
}

// Research 39 (23 Dec 2026, the user: "learn from the losses"): what the losing trades of 43 past periods had in common, see NOTLAR.md
export function seedResearch5(L, t = Date.now()) {
  if (L.seen['fix:r5']) return [];
  const out = [], push = l => l && out.push(l);
  push(addLesson(L, 'fix:r5-weak', 'araştırma 39: az işlemden çıkarılan "zayıf kurulum" dersi 43 geçmiş dönemin 28\'inde sonucu iyileştirmedi · artık girişi engellemiyor, sadece not olarak tutuluyor', t));
  push(addLesson(L, 'fix:r5-small', 'araştırma 39: sadece SHORT ve riski 5 büyük yerine 20 küçük pozisyona bölmek (işlem başı %1 → %0.25, toplam aynı) geçmişte en büyük düşüşü ortalama %20\'den %10\'a indirdi · ana bota eklendi', t));
  push(addLesson(L, 'fix:r5-long', 'araştırma 39: ana botun LONG işlemleri 43 geçmiş dönemin 31\'inde zarar etti, SHORT\'lar 26\'sında kazandı · ana bot artık sadece SHORT açıyor, LONG sinyalleri laboratuvarda izleniyor', t));
  L.seen['fix:r5'] = t;
  return out;
}

export function summary(L, now = Date.now()) {
  const rules = Object.entries(L.rules).filter(([, r]) => r.until > now).map(([k, r]) => ({ key: k, until: r.until, why: r.why }));
  // weak and contraFlow: only what blocks entries now (the dashboard counts them as rules); noted = weak setups that are only watched
  const low = Object.entries(L.buckets).filter(([, b]) => b.weak).map(([k, b]) => ({ key: k, label: BUCKET_TR[k] || k, n: b.n, avgR: b.avgR }));
  return { lessons: L.lessons.slice(0, 15), rules, weak: weakOn(L) ? low : [], noted: weakOn(L) ? [] : low, riskMult: L.riskMult, reviewed: L.trades.length,
    contraFlow: !!C.STRAT.contraFlow && !!L.seen['rule:contra-flow'] };
}
