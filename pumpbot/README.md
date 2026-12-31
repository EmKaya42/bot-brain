# pumpbot: pump.fun sanal işlem botu

**Sadece sanal.** Cüzdan, özel anahtar veya API anahtarı yok; hiçbir işlem imzalanmaz veya gönderilmez.

## Boru hattı (`pipeline.tick`)
1. **Exit** (`exit.py`): önce açık pozisyonlar yönetilir. İki bakış arasındaki 1 dk K-line mum mum yürünür. Son bakış 90 saniyeden eskiyse o dakikalar geriye oynatılır (`replay`): her biten dakika sırayla okunur, stop, kâr al ve süre durağı o dakikanın fiyatıyla ve saatiyle işler, sanki bot o an bakıyormuş gibi. Mumun içinde önce stop sayılır (temkinli okuma).
   - Zarar durdur −%18.
   - İlk 2 dk'da alıcılar çekiliyorsa erken stop −%10.
   - +%35'te yarısı satılır ve stop başa başa çekilir; kalan kısım zirveden −%20 iz süren stopla kapanır.
   - Fiyat hiçbir kaynaktan gelmiyorsa karar verilmez, panel "fiyat verisi yok" yazar. 15 bakış ve 10 dakika (sayfa açıkken) ya da 3 bakış ve 40 dakika (kapalıyken) boyunca hiç gelmezse son görülen fiyattan, yüksek masrafla kapatılır.
   - Geçen dakikalar hiçbir kaynakta yoksa pozisyon bekler; 3 bakış ve 25 dakika sonra o anki fiyatla değerlendirilir.
   - 5 dk'da +%10'un altındaysa süre dolar; en uzun tutma 45 dk.
   - Neden bu kadar erken: MadeOnSol'un 65 sinyallik ölçümünde (28 Ağu 2026) zirve medyan 1,45× ve ~4 dk sonra; 1 saat sonra medyan 0,33×.
   - Geliştirici satarsa pozisyon hemen kapanır.
2. **Scout** (`scout.py`): yeni pump.fun coinleri. Seçilenler: 45 sn–60 dk yaşında, piyasa değeri 34–330 SOL arasında (eğrinin ~%85'ine kadar), eğriden mezun olmamış. Geçmeyen coine 4 dk sonra yeniden bakılır; elde tutulan coin ikinci kez alınmaz.
   - **Coin sayfaları** (`page.py`): bir istekle bütün adayların geliştiricisi, sahipleri ve son 5 dakikası okunur. Check ve Tape sınırlarını o sayılarla bile geçemeyen coin orada elenir; az bulunan işlem listeleri geçebilecek olanlara kalır. Sayfası okunamayan coin elenmez, eskisi gibi incelenir.
3. **Check** (`check.py`) geliştirici cüzdanına ve arza bakar:
   - Önceki coinleri ve mezun olanları (Jupiter'ın coin sayfası); 10'dan fazla önceki coin varsa red.
   - İlk 3 sn'deki keskin nişancıları.
   - İlk 20 alıcının yarısı satmışsa red (onların çıkışı; ölçümde 1 saat sonra yukarıda olma %6'ya karşı %39).
   - Açılışta aynı saniyede ≥3 cüzdan alım yaptıysa "paketli açılış" (risk +20).
   - Geliştiricinin elindeki payı ve satıp satmadığını.
   - İlk 10 cüzdanın payını (Solana RPC, cevap vermezse Jupiter; o da yoksa işlemlerden tahmin).
   - Sonuç 0–100 arası rug riski puanı.
4. **Tape** (`tape.py`): son 5 dk'nın akışı.
   - Alış/satış sayısı, alışın SOL payı, farklı alıcı sayısı, net SOL.
   - Büyük (≥1 SOL) alışlar.
   - 3 dk K-line momentumu ve hacim artışı.
5. **Beyin** (`brain.py`): puan = 0,6 × tape + 0,4 × (100 − risk). Kapılar: rug riski, geliştirici satışı, zayıf alım, düşen fiyat. Her karar Türkçe gerekçeyle kaydedilir. Dış sinyal, Telegram veya model çağrısı yok.
6. **Risk** (`risk.py`):
   - İşlem başı özsermayenin %12'si (güven yüksekse %18), en az 1 $.
   - En fazla 3 açık pozisyon.
   - Günde −%35 olunca yeni giriş yok.
7. **Route** (`route.py`): fiyat emir anında sorulur: Jupiter'ın tam bu tutar için verdiği teklif (eğrideki coinler dahil, pump.fun ücreti içinde). Alıştan önce geri satışı da sorulur: kimsenin almadığı ya da %10'dan çok kaybettiren coin alınmaz (`BACK_MIN`; pump.fun'ın Mayhem modundaki coinler).
   - Teklif yoksa coinin sayfasındaki fiyattan, eğri hesabıyla. O da yoksa alınmaz ("taze fiyat yok"); satış son işlemlerin ya da son görülen fiyatla, daha yüksek masrafla yapılır.
   - Teklif ile sayfa arasında %25'ten çok fark varsa alınmaz (ölçülen fark %0,3, en çok %2,4). Satışta sayfadan çok yüksek bir teklife inanılmaz, çok düşüğüne inanılır.
   - Scout'un piyasa değeri sınırları emrin fiyatıyla bir kez daha sorulur.
   - Listelerin ve DexScreener'ın fiyatı hiçbir zaman alış ya da satış fiyatı değildir: 31 Aralık 2026'da DexScreener 16 coinin 5'inde %10'dan fazla geride kalmıştı ve bot bir coini üçte bir fiyattan almış yazdı.

   Hesaba katılan masraflar:
   - Ücret %1,25 + %1,25.
   - İşlem başı 0,01 $ ağ ücreti.
   - %1,5 gecikme payı.

## Gözlem defteri (`watch.py`)
Bot, gerçekten alınıp satılan her coini (5 dakikada en az 8 alış, 6 işlem yapan cüzdan, 10 sahip) bir kez yazar: geliştiricinin coin sayısı, sahiplerin payı, alış payı, yaş, botun kararı. 15, 30 ve 60 dakika sonra fiyatına yeniden bakar. Alsa da almasa da; böylece hangi işaretin işe yaradığı günde birkaç işlemden değil, yüzlerce coinden öğrenilir. Hiçbir kural deftere bakmaz: sonuç önceden yazılmış ölçüyle elle değerlendirilir (`NOTLAR.md`; hesaplayan: `python3 -I scripts/gozlem.py <kaydedilen cevaplar>`). Tek tek satırlar: `GET /api/pumpbot?tam=1`. "Coinleri tutmuş geliştirici": en az 5 önceki coini olan ve bunların en az beşte biri mezun olmuş cüzdan. "Az / çok işlemle yükselmiş": açılıştan beri eğride duran para, işlem başına en az 0,2 SOL / 0,05 SOL'den az (yayımlanmış bir çalışmada eğriyi kimin dolduracağını en iyi söyleyen işaret, Araştırma 117).

## Veri (`sources.py`)
| Veri | Kaynak |
|---|---|
| Yeni coin, işlem, mum, geliştirici geçmişi | pump.fun frontend API (sunucuya kapalı, her 15 dakikada bir denenir) |
| Yeni coin, işlem, 1 dakikalık geçmiş | GeckoTerminal |
| Geliştiricinin coin sayısı, ilk 10 cüzdanın payı, sahip sayısı, son 5 dakikanın toplamı | Jupiter `tokens/v2/search` (bir istekte 100 coin) |
| Cüzdan dağılımı | Solana RPC `getTokenLargestAccounts` (sunucuya kapalı) |
| Alış ve satış fiyatı | Jupiter `swap/v1/quote` (emir anında, bu tutar için) |
| Adayların ve açık pozisyonların o anki fiyatı, eğriden çıkıp çıkmadıkları | Jupiter `tokens/v2/search` (birkaç saniyelik) |
| Ad, sosyal hesaplar | DexScreener (fiyatı kullanılmaz) |
| SOL fiyatı | Jupiter, yedekte Binance ve CoinGecko |

Bir kaynak çökerse tur devam eder; hata panelde görünür.

## Çalıştırma
Bot 30 Aralık 2026'dan beri 7/24 çalışıyor; sayfa, telefon ya da bilgisayar açık olmasa da.
- `POST /api/pump {state}` bir bakış yapar ve yeni durumu geri verir; kendisi hiçbir şey saklamaz (`GET ?dry=1`, `?probe=1`, `?probe=facts`, `?urls=1`: kaynak denemesi; `?probe=prices`: hangi kaynağın fiyatı ne kadar taze; `?probe=raw`: ham cevaplar, `&mint=…&from=…&to=…` ile bir coinin dakikaları).
- Kaydı `lib/pumpbot.js` tutar ve bakışları başlatır: ana botun her kontrolünden sonra (15 dakikada bir, `api/cron.js`), sayfa açıkken yarım dakikada bir (`GET /api/pumpbot?tur=1`). `GET /api/pumpbot` yalnız okur (`?tam=1`: gözlem defterinin satırlarıyla). Dışarıdan kayıt gönderilemez, sıfırlanamaz.
- Her bakış ortak belleğe, 8 saatte bir kalıcı depoya yazılır. Bozuk sayı taşıyan ya da kaydın devamı olmayan cevap reddedilir, kayıt olduğu gibi kalır.
- Hesap 1 $'lık alımın altına düşüp açık pozisyonu da kalmayınca yeni bir 15 $ ile sürer; biten hesaplar sayfada tek tek, toplam sonuç "ilk günden beri" diye yazılır.
- Kayıttaki para her bakışta yeniden sayılır (`gap`): nakit ve pozisyonların maliyeti = başlangıç + kapanan işlemler.
- Gerçekte olmadığı kanıtlanan bir işlem kayıttan bir kez ve açıkça çıkarılır (`pipeline.WRONG`): günlüğe DÜZELTME satırı, kayda `undone` yazılır.
- Testler: `python3 -B -m pumpbot.tests` (sahte piyasa, ağ gerekmez), kayıt ve sayfa `npm test -- pump`. Çıkış kuralları `test_replay.py`'de ikinci kez yazılı: kural değişince ikisi de değişir.

## Veri kaynakları (Aralık 2026 denemesi)
Vercel sunucusundan denendi: pump.fun'un herkese açık API'si artık yalnızca `coins/currently-live` (canlı yayın yapan, çoğu eski coinler) veriyor; yeni coin listesi, işlemler, mumlar ve geliştirici geçmişi 404 dönüyor. Genel Solana RPC'leri bulut adreslerini reddediyor. Bu yüzden:
- Scout: GeckoTerminal `new_pools` (ilk 2 sayfa) + günün en çok işlem gören pump.fun havuzları. Piyasa değeri sınırları SOL cinsinden (34–330 SOL), SOL fiyatı ne olursa olsun geçerli. Eğri rezervleri fiyattan hesaplanır (`curve.state_from_price`, k sabit).
- Tape ve K-line: GeckoTerminal havuz işlemleri; 1 dakikalık mumlar işlemlerden üretilir. İki bakış arası uzunsa GeckoTerminal'in 1 dakikalık geçmişi.
- Ad ve sosyal hesaplar: DexScreener. Fiyatı kullanılmaz, dakikalarca eski olabiliyor.
- Bir coinin eğrideki havuzu GeckoTerminal'de eğrinin adresiyle anılır; adres coinin kendi adresinden hesaplanır (`curve.address`). Eğriden çıkan coinin listesinde eski havuz artık yazmaz, yenisini coinin sayfası söyler: o coinin dakikaları iki havuzdan birleştirilir.
- Coinlerin yaklaşık onda biri SOL ile değil başka bir varlıkla alınıp satılıyor (31 Aralık 2026): miktarlar GeckoTerminal'in o işlem için yazdığı kurla SOL'a çevrilir.
- Check: geliştirici cüzdanı, açılış anındaki ilk alımdan tahmin edilir; sahip dağılımı işlemlerden hesaplanır (cüzdanlar arası transferler görünmez). Geliştiricinin önceki coinleri, sahiplerin payı ve sahip sayısı 31 Aralık'tan beri Jupiter'ın coin sayfasından okunuyor.
- Jupiter'ın anahtarsız adresi `lite-api.jup.ag` bir gün kapanacak (developers.jup.ag). O gün aynı sorular `api.jup.ag` adresine gider: her bakışın ilk sorusu SOL fiyatıdır, cevabı kim verirse sonrakiler ona sorulur. Yeni adres anahtarsız 2 saniyede bir istek alıyor.
- Route: Jupiter teklifi, yoksa coin sayfasının fiyatından eğri matematiği.
- pump.fun adresleri yine ilk sırada denenir; "yok" yanıtı veren adres 15 dakika beklemeye alınır. GeckoTerminal'in listeleri neredeyse her zaman gelir; işlem listesi ve geçmiş dakikalardan bir bakışta 0–5 cevap alınabiliyor (sınır adres başına, Vercel'in adresleri ortak). Yanıtlar kısa süre önbellekte tutulur.

## Kaynaklar ve uyarılar (21 Ara 2026 araştırması)
- pump.fun ücreti işlem başı %1,25 (%0,95 platform + %0,30 coin sahibi).
- Ağustos 2026: 1,03 milyon coin, %1,8'i mezun oldu (MadeOnSol).
- arXiv 2610.39458: erken alıcı gruplarını takip eden biri 32 ayarın hepsinde kaybetti, rastgele girişten iyi değildi; geç alıcıların nakit akışı eksi. Aynı verinin hatalı değerlendirmeyle kâr gibi görünebildiğini de gösteriyor. Sanal sonuçlara bu gözle bakılmalı.
- Bir gidiş dönüşün masrafı ~%5,5 (ücret, gecikme payı, kayma). Bir coin bu kadar kazandırmadan işlem kârda sayılmaz; hesabın zamanla erimesi beklenen sonuçtur.
