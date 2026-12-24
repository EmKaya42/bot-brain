# pumpbot: pump.fun sanal işlem botu

**Sadece sanal.** Cüzdan, özel anahtar veya API anahtarı yok; hiçbir işlem imzalanmaz veya gönderilmez.

## Boru hattı (`pipeline.tick`)
1. **Exit** (`exit.py`): önce açık pozisyonlar yönetilir. İki kontrol arasındaki 1 dk K-line mum mum yürünür.
   - Zarar durdur −%18.
   - İlk 2 dk'da alıcılar çekiliyorsa erken stop −%10.
   - +%35'te yarısı satılır ve stop başa başa çekilir; kalan kısım zirveden −%20 iz süren stopla kapanır.
   - Fiyat hiçbir kaynaktan gelmiyorsa karar verilmez, panel "fiyat verisi yok" yazar. Hem 10 dakika hem 15 kontrol boyunca hiç gelmezse son görülen fiyattan, yüksek masrafla kapatılır.
   - 5 dk'da +%10'un altındaysa süre dolar; en uzun tutma 45 dk.
   - Neden bu kadar erken: MadeOnSol'un 65 sinyallik ölçümünde (28 Ağu 2026) zirve medyan 1,45× ve ~4 dk sonra; 1 saat sonra medyan 0,33×.
   - Geliştirici satarsa pozisyon hemen kapanır.
2. **Scout** (`scout.py`): yeni pump.fun coinleri. Seçilenler: 45 sn–60 dk yaşında, piyasa değeri 34–330 SOL arasında (eğrinin ~%85'ine kadar), eğriden mezun olmamış. Geçmeyen coin 4 dk sonra yeniden bakılır.
3. **Check** (`check.py`) geliştirici cüzdanına ve arza bakar:
   - Önceki coinleri ve mezun olanları; 10'dan fazla önceki coin varsa red.
   - İlk 3 sn'deki keskin nişancıları.
   - İlk 20 alıcının yarısı satmışsa red (onların çıkışı; ölçümde 1 saat sonra yukarıda olma %6'ya karşı %39).
   - Açılışta aynı saniyede ≥3 cüzdan alım yaptıysa "paketli açılış" (risk +20).
   - Geliştiricinin elindeki payı ve satıp satmadığını.
   - İlk 10 cüzdanın payını (Solana RPC; erişilemezse işlemlerden tahmin).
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
7. **Route** (`route.py`): alım-satım fiyatı pump.fun bağlanma eğrisinden kesin hesapla bulunur. Mezun coinde Jupiter teklifi, o da yoksa son fiyat + kayma kullanılır. Hesaba katılan masraflar:
   - Ücret %1 + %1.
   - İşlem başı 0,01 $ ağ ücreti.
   - %1,5 gecikme payı.

## Veri (`sources.py`)
| Veri | Kaynak |
|---|---|
| Yeni coin, işlem, mum, geliştirici geçmişi | pump.fun frontend API |
| Yedek | GeckoTerminal |
| Cüzdan dağılımı | Solana RPC `getTokenLargestAccounts` |
| Mezun coin fiyatı | Jupiter quote |
| SOL fiyatı | Jupiter, yedekte Binance ve CoinGecko |

Bir kaynak çökerse tur devam eder; hata panelde görünür.

## Çalıştırma
- Panel: `/pump.html`. Sayfa açıkken 20 sn'de bir `POST /api/pump {state}` gönderir; durum tarayıcıda (localStorage) saklanır.
- Kaynak kontrolü: `GET /api/pump?probe=1`.
- Testler: `python3 -m pytest -q pumpbot/tests` (sahte piyasa, ağ gerekmez).

## Veri kaynakları (Aralık 2026 denemesi)
Vercel sunucusundan denendi: pump.fun'un herkese açık API'si artık yalnızca `coins/currently-live` (canlı yayın yapan, çoğu eski coinler) veriyor; yeni coin listesi, işlemler, mumlar ve geliştirici geçmişi 404 dönüyor. Genel Solana RPC'leri bulut adreslerini reddediyor. Bu yüzden:
- Scout: GeckoTerminal `new_pools` (ilk 3 sayfa) + günün en çok işlem gören pump.fun havuzları. Piyasa değeri sınırları SOL cinsinden (34–220 SOL), SOL fiyatı ne olursa olsun geçerli. Eğri rezervleri fiyattan hesaplanır (`curve.state_from_price`, k sabit).
- Tape ve K-line: GeckoTerminal havuz işlemleri; 1 dakikalık mumlar işlemlerden üretilir.
- Coin ayrıntısı ve sosyal hesaplar: DexScreener.
- Check: geliştirici cüzdanı, açılış anındaki ilk alımdan tahmin edilir; sahip dağılımı işlemlerden hesaplanır (cüzdanlar arası transferler görünmez). Geliştiricinin önceki coinleri okunamıyor.
- Route: eğri matematiği, gerekirse Jupiter teklifi.
- pump.fun adresleri yine ilk sırada denenir; "yok" yanıtı veren adres 15 dakika beklemeye alınır. GeckoTerminal dakikada ~30 istek sınırı için yanıtlar kısa süre önbellekte tutulur.

## Kaynaklar ve uyarılar (21 Ara 2026 araştırması)
- pump.fun ücreti işlem başı %1,25 (%0,95 platform + %0,30 coin sahibi).
- Ağustos 2026: 1,03 milyon coin, %1,8'i mezun oldu (MadeOnSol).
- arXiv 2610.39458: erken alıcı gruplarını takip eden biri 32 ayarın hepsinde kaybetti, rastgele girişten iyi değildi; geç alıcıların nakit akışı eksi. Aynı verinin hatalı değerlendirmeyle kâr gibi görünebildiğini de gösteriyor. Sanal sonuçlara bu gözle bakılmalı.
