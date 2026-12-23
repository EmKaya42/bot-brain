# bot-brain: proje hafızası

Claude Code bu dosyayı her oturumun başında kendiliğinden okur. Ayrıntılı geçmiş, araştırmalar ve kararlar `NOTLAR.md`'de; yeni bir karar veya ders olunca oraya tarihli bölüm ekle, bu dosyada sadece özeti güncel tut.

## Ne bu
- Sanal parayla (paper) çalışan kripto vadeli işlem botu. **Gerçek emir yok, hiçbir zaman.** Başlangıç bakiyesi 1.000 $.
- Arayüz Türkçe: https://bot-brain-ruby.vercel.app · `/` ana panel · `/lab.html` deneme laboratuvarı · `/borsa.html` hisse paneli · `/turev.html` opsiyon/vadeli paneli (Defter sekmesi: OKX BTC/ETH opsiyonlarıyla sanal defterler ic15, ic25, yon; `lib/optbook.js`, api/cron.js'den 15 dk'da bir) · `/pump.html` pump.fun meme coin botu (sanal 15 $, Python `pumpbot/` + `api/pump.py`, durum tarayıcıda, sadece panel açıkken çalışır; ayrıntı `pumpbot/README.md`).
- Kullanıcı Samsung S25 Ultra'dan bakıyor: sayfalar telefonda düzgün görünmeli.

## Kullanıcının kuralları
- Sadece sanal işlem. Canlı emir gönderen eklenti (Trade It, NinjaTrader, MetaTrader, Alpaca live, Binance/OKX emir) kurma; API anahtarı, şifre veya hesap bilgisi isteme; ücretli hosted sürümleri ekleme.
- Sürekli rapor verme; kullanıcı sorunca ayrıntılı rapor ver. Takip ve geliştirmeyi sessizce yap.
- Değişiklik için izin verdi ("sormana gerek yok"); yine de önce laboratuvarda dene, ana bota sadece kanıtlanınca ekle.
- Yanıtlar Türkçe, sade dille.

## Yapı
- `lib/engine.js` her kontrolde: veri okur, açık pozisyonları yönetir, yeni girişlere karar verir, laboratuvarı çalıştırır.
- `lib/strategy.js` pozisyon açma/yönetme (stop, +1R yarı kapama, iz süren stop) · `lib/config.js` ayarlar (ana bot RISK 0.01 + günlük limit DAY_LOSS 0.02 + koruma GIVEBACK: hesap 24 saatlik zirvesinden %3 düşerse hepsini kapatır, 24 saat yeni işlem yok (22 Ara, Araştırma 32; 20–22 Ara arası %2/%4 idi) · laboratuvar tabanı LAB_RISK 0.01 · MAX_LEV 3, MAX_OPEN 5, MIN_AGREE 3).
- Ana bot iz süren stop 1.5 ATR (`MAIN_S`, 20 Ara, t15 terfisi); laboratuvar tabanı 2 ATR.
- Son 10 kapanan işlemin toplamı eksiyken en fazla 3 pozisyon (`EQ_FILTER`, Araştırma 6). Kâr al ve +1R yarı kapatma limit emir ücretiyle (`MAKER_FEE` %0.02).
- `lib/lab.js` deneme defterleri (ctrl, x2, x3, lev, lev30, pyr, max3/max5, balina, akış…, `dc60`: botun sinyalleri yerine dünyada yaygın 10 günlük kırılım kuralı, Araştırma 33). Her biri ayrı 1.000 $ ile aynı sinyalleri işler.
- `scripts/backtest.mjs` geçmiş veri testi; `scripts/trend-backtest.mjs` yayınlanmış trend kuralları (momentum, Donchian kırılımı) aynı verilerde; `scripts/windows.mjs` aynı varyantları kaydırılmış pencerelerde karşılaştırır (karar için tek dönem yerine bunu kullan; `SEEDS=5` ile eşit sinyallerin sırasını da değiştirerek). Veri setleri scratchpad'de (`bt/d3, dall, d4, d5, d90`, yeni veri `bt/d6`: 2 Kas–22 Ara); kaybolduysa `bt/fetch*.mjs` ile yeniden indirilir.
- `api/` Vercel fonksiyonları; durum Vercel Blob'da, en fazla 45 dakikada bir (veya işlemde) kaydedilir.
- Zamanlama: Vercel `bot-check` her 15 dk (Hobby planında ~10 dk gecikmeli).

## Yayın
- Vercel projesi GitHub'a bağlı: `main`'e push = production yayını. `create_deployment` kullanma.
- Push'tan sonra Vercel MCP `list_deployments` (sha filtresi) ile READY olduğunu doğrula.
- Commit: `git -c user.name=Claude -c user.email=noreply@anthropic.com`.

## Durumu okuma
- `https://bot-brain-ruby.vercel.app/api/state?tick=0` (Vercel MCP `web_fetch_vercel_url` ile). JSON'da durum `text` alanının içinde.

## Laboratuvardan ana bota terfi
- En az 30 kapanmış işlem. max3, ctrl'yi ≥3 puan geçerse 3 pozisyona dönülür · ana risk 22 Ara'da %2'den %1'e indi + koruma (Araştırma 32; kullanıcı: "böyle kayıp olmaz"); %2'ye dönüş ancak daha iyi kurallar (brx25/brup) 30 canlı işlemde kanıtlanır ve geçmiş testte kötü gün −%5'ten iyi kalırsa · karar ölçütüne kötü gün de bakılır (Araştırma 32) · lev, ctrl ve x2'yi geçmeli.
- lev maxDD > %25 → kademeleri küçült · lev30 zirveden %50 düşerse 30x→20x.

## Bilinenler (kısa)
- Eski 60 coinlik testler iyimser: canlı ~150 coinde işlem yapıyor ve az işlem gören coinler zarar ettiriyor (Araştırma 21). Yeni araştırmaları geniş evrende (`bt/w/w1`) yap.
- Strateji trendli ve oynak piyasada kazanıyor, yatay ve sakin piyasada kaybediyor (Haz–Ağu 2026 testinde −%25).
- "Çok emin" (4/4 + akış ≥3) işlemler Ekim–Aralık testinde en kötü grup çıktı; büyütmek kazandırmadı.
- Kazanana ekleme iyi dönemde kârı, kötü dönemde zararı büyütüyor.
- Girişten sonra geri çekilen işlemler kaybediyor, hemen koşanlar kazanıyor: limitle giriş de erken kesme de zararlı (Araştırma 9). Süreye bağlı kesme (zaman stopu) da tutarsız (Araştırma 13).
- Yatay piyasada ters yönlü (ortalamaya dönüş) kısa işlemler de kazandırmıyor (Araştırma 18).
- Kısa vadeli (1–3 gün) yatay ölçüsü işe yaramıyor; BTC 20 günlük verimlilik oranı <0.2 iken işlemlerin kazanç payı ~0 (Araştırma 7).

## Bekleyen işler
- Araştırma 7 bitti (20 Ara): laboratuvarda `rej` defteri (BTC 20 günlük verimlilik <0.2 → risk yarıya). 30 işlemde ctrl ile karşılaştır.
- Araştırma 8 (20 Ara): "çok emin" geç giriş değil; kötü olan Binance spot alış parçası (kalabalık alış). Laboratuvarda `binInv` defteri onu ters sayıyor.
- "çok emin" pozisyonlar birlikte düşmeye devam ederse: aynı yönde en fazla 2 "çok emin" kuralını laboratuvarda dene (Araştırma 12: aynı yönde pozisyon sayısına göre genel kural kârlı çıkmadı).
- Ücret: kâr al ve yarı kapatma limit emir ücretiyle (20 Ara). Limitle giriş denendi (Araştırma 9, 21 Ara): kötü, geri çekilen işlemler kaybedenler; yapılmayacak. Araştırma 10 (saat/gün), 11 (stop türleri), 12 (aynı yönde toplu risk) ve 13 (zaman stopu) de kural çıkarmadı. 10 günlük gidiş kuralı 21 Ara'da bugünkü kurallarla yeniden doğrulandı (kapatınca 5/5 sette kötü). Araştırma 14 (21 Ara): canlı giriş filtrelerinin (yer 2R, fonlama, günlük limit, 1s yapı) hiçbirini kapatmak iyileştirmedi; hepsi kalıyor. Araştırma 15 (çıkışlar: hedef, +1R payı, kilit) ve 16 (geniş stopu atla) de kural çıkarmadı; hedef 2.5R izlenecek fikir. Araştırma 17 (hacme göre coin seçimi) de kural çıkarmadı. Aynı 5 sette tek parametre ayarlarında kolay kazanç kalmadı. Araştırma 18 (21 Ara): yatay piyasa için ortalamaya dönüş (`scripts/mr-backtest.mjs`) 5 setin 5'inde zararda, eklenmedi. Araştırma 19 (21 Ara): laboratuvarda önde giden h0 geçmiş veride 5/5 sette kötü, terfi yok. Araştırma 20 (22 Ara): yeni veri seti d6'da (2 Kas–22 Ara) hedef 2.5R yine önde (6 dönemin 4'ü) → laboratuvara `tp25` defteri eklendi, 30 işlemde ctrl ile karşılaştır. Backtest canlıyı mekanik olarak doğru taklit ediyor; en büyük fark coin evreni (canlı ~300 coin, backtest 60). Araştırma 21 (22 Ara): geniş evrende (150 OKX coini, `bt/w/w1`) aynı kurallar 60 coinden çok daha az kazandırıyor (32 günde +%2 / +%36); az işlem gören coinler zararlı. En tutarlı filtre en hacimli 30 coin (+%26, son 7 günde de önde) → laboratuvarda `top30` defteri, 30 işlemde ctrl ile karşılaştır. Araştırma 22 (22 Ara): eski kurallar geniş evrende: en hacimli 30 içinde filtrelerin hepsi hâlâ faydalı; fonlama filtresi ve 7 pozisyon evrene göre ters sonuç veriyor → değişiklik yok. Tek dönemlik sonuçlar çok gürültülü (5 pozisyon sınırı yüzünden yol bağımlı). Araştırma 23 (22 Ara): `scripts/windows.mjs` ile kaydırılmış 10 pencerede tek tutarlı iyileşme hedef 2.5R (9/10) → `tp25` en güçlü terfi adayı. "En hacimli 30" 150 coinde iyi, 60 coinde çok kötü (evrene bağlı). Araştırma 24 (22 Ara): backtest canlının sinyallerini neredeyse birebir üretiyor (fark 5 pozisyonluk yerin hangi sinyale gittiğinde); aynı anda çok coinde gelen sinyaller en iyisi; 10 pozisyon trendde çok kazandırıyor ama zayıf dönemde düşüşü ikiye katlıyor → değişiklik yok. Araştırma 25 (22 Ara): piyasa genişliği (aynı yönde uyumlu coin payı) U şeklinde: tek başına ve piyasa geneli sinyaller iyi, %5–20 arası kötü. Orta bandı atlamak 150 coinde 5/5 pencerede çok iyi, 60 coinde karışık → laboratuvarda `brx` defteri, ana bota terfi yok. Araştırma 26 (22 Ara): orta bandı atla + önce tek başına sinyaller + hedef 2.5R birlikte 10 pencerenin 10'unda iyi, düşüş yarı yarıya; eski setlerde 3/5 iyi → laboratuvarda `brx25`, en güçlü terfi adayı (30 işlem + w2 kontrolü). Göreli güce göre sıralamak kötü (0/10). Araştırma 27 (22 Ara): brx25'in komşu eşikleri 150 coinde hep iyi, 60 coinde %4–5 / %20–25 dışında zayıf → brx25 aynen kalıyor. Araştırma 28 (22 Ara): gruba göre ayrı hedef evrene göre ters sonuç verdi; piyasa geneli sinyalde genişlik 3–4 saat öncesine göre azalıyorsa girmemek brx25'i 10 pencerenin 9'unda geçti (eski setlerde 2/5) → laboratuvarda `brup`. Araştırma 29–30 (22 Ara): karşı yöndeki genişlik, BTC yönü filtresi ve farklı bekleme süreleri brup'u iyileştirmedi; küçük bir ayar değişikliği bile sonucu 25–35 puan oynatabiliyor → karar için komşu ayarlar da iyi olmalı. Araştırma 31 (22 Ara): eşit sinyallerin sırası tek pencereyi ±8–12 puan oynatıyor; artık `SEEDS=5 node scripts/windows.mjs …` ile karar ver (pencere×tohum çiftlerinin ≥%70'i, ortalama fark 150 coinde ≥10, 60 coinde ≥5 puan). brx25 ve brup canlı kuralları her tohumda geçiyor (150 coinde ~+36/+41 puan); brup'un brx25'e üstünlüğü küçük. Araştırma 32 (22 Ara): BTC sıkışmasında 5 SHORT ~75 dakikada stop oldu (1.098 → 991 $). Risk %1 + günlük limit %2 + koruma (24 saatlik zirveden %3 düşüşte hepsini kapat, 24 saat bekle) iki sette de en kötü günü −%9…−15'ten −%3…−4.5'e, maxDD'yi %22–36'dan %7–12'ye indirdi → ana bota eklendi. BTC şoku/BTC çıkışı tutarsız, risk tavanı zayıf. Araştırma 33 (22 Ara): dünyadaki benzer projeler (Freqtrade, Jesse, Hummingbot, Passivbot) ve makaleler (arXiv 2602.11708 momentum, Zarattini 2025 Donchian). Momentum kuralı bizim verimizde her ayarda zararda; en hacimli 30 coinde 10 günlük kırılım 7 setin 6'sında kârda → laboratuvarda `dc60`, 30 işlemde ctrl ile karşılaştır. Kullanıcı hedefi (22 Ara): günde 50 $ (1.000 $'da günde %5); gerçekçi olmadığı ve büyük risk gerektirdiği açıkça söylendi. Araştırma 34 (23 Ara): canlıdaki sinyal sırası (kalite = uyum + para akışı) rastgele sıradan zararlı değil (150 coinde +13, 60 coinde −5). İki taraf da canlı sırayla karşılaştırılınca brx25'in üstünlüğü 150 coinde kayboluyor (±0), 60 coinde +11; brup +4 / +25 → terfi karşılaştırmalarını canlı sırayla yap (`backtest.mjs` qSort: Pq, PBq, PUq). tp25 ve top30 korumalı tabanla ölçütü geçmiyor → zayıf.
- Opsiyon defterleri (21 Ara başladı): 30 kapanan işlemde ic15 ile ic25'i birbiriyle ve hiç işlem yapmamakla karşılaştır, yon'u ana botun BTC/ETH işlemleriyle karşılaştır (NOTLAR.md).
- 21 Ocak 2027 TCMB kararından sonra `lib/derivs.js` içindeki TCMB_RATE'i güncelle.
- Kullanıcının başka sohbette yaptığı "coinbot" bilgileri gelirse incele, işe yarayanları laboratuvarda dene.
