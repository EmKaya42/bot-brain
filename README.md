# Bot Brain · 7/24 sanal (paper) işlem botu

Gerçek emir **göndermez**, API anahtarı istemez. Canlı ve ücretsiz piyasa verisiyle sanal bakiyede işlem yapar. Yatırım tavsiyesi değildir.

## Paneller
| sayfa | içerik |
|---|---|
| `/` | ana bot: hesap, açık işlemler, güçlü–zayıf sepeti, kararların gerekçesi |
| `/lab.html` | deneme laboratuvarı: aynı sinyalleri farklı kurallarla işleyen ayrı 1.000 $'lık hesaplar |
| `/borsa.html` | BIST ve ABD hisseleri, uzun vadeli sanal hesaplar |
| `/turev.html` | opsiyon, varant, vadeli hesapları ve sanal opsiyon defterleri |
| `/pump.html` | pump.fun meme coin botu (sanal 15 $, 7/24; `pumpbot/README.md`) |

## Ana bot her kontrolde ne yapar
1. **Veri:** OKX'teki bütün USDT vadeli kripto coinleri (~290), hacmi yeterli olanlarda 5 dk, 15 dk, 1 saat ve 4 saatlik grafikler; para akışı, fonlama, haberler, korku–açgözlülük endeksi.
2. **Açık işlemler:** stop ve hedef, son kontrolden beri kapanan 1 dakikalık mumlardan bulunur. +1R'de yarısı kapanır, stop iz sürer. İşlemlerin toplam sonucu 24 saatlik zirvesinden belirli bir oran geri düşerse hepsi kapanır, 24 saat yarım büyüklükte devam eder.
3. **Yeni işlemler:** coin son 24 saatte en çok işlem gören 60 coinden biriyse; 4 grafiğin en az 3'ü SHORT gösteriyorsa; önünde yeterli yer varsa; para akışı ve haberler ters değilse; 10 günlük gidiş aşağıysa. Çok sayıda küçük pozisyon, işlem başına sermayenin ~%0,11'i risk.
4. **Güçlü–zayıf sepeti:** günde bir kez en hacimli 60 coinden güçlüleri LONG, zayıfları SHORT; iki taraf eşit, birlikte sermayenin %65'i.
5. **Laboratuvar, öz denetim, kayıt:** kontrolden önceki ve sonraki kayıt karşılaştırılır; tutmayan bir şey varsa panelde ve günlükte görünür, bozuk sayı varsa kontrol geri alınır.

Güncel ayarlar `lib/config.js`'te, gerekçeleri ve geçmiş testler `NOTLAR.md`'de, proje hafızası `CLAUDE.md`'de.

## Ne zaman çalışır
Vercel Schedules: ana bot 15 dakikada bir, hisseler hafta içi 2 saatte bir. Pump botu ana botun her kontrolünden sonra bir kez, sayfası açıkken yarım dakikada bir bakar. Öteki paneller sadece okur; ana panel açıkken fiyatlar tarayıcıda canlı akar.

## Testler
```bash
npm install
npm test              # hepsi, ~1,5 dakika · npm test -- <adın bir parçası> · V=1 npm test
```
Testler ağa çıkmaz: kendi uydurma borsasını, depo sunucusunu, tarayıcısını ve saatini getirir. Vercel'deki derleme de bunları çalıştırır; biri kalırsa yeni sürüm yayınlanmaz.

## Kurulum (Vercel)
1. Depoyu Vercel projesine bağla; `main`'e her push yayınlanır.
2. Projeye **özel (private) bir Blob deposu** bağla. Durum orada saklanır, her kontrolün sonucu ayrıca ortak bellekte (Runtime Cache) durur. Ücretsiz plan yeterli (`lib/jsonstore.js` aylık yazma sınırını gözetir).
3. Zamanlanmış görevler (`vercel.json`) yayınla birlikte kendiliğinden başlar. Başlangıç bakiyesi `START_BALANCE` ortam değişkeni (varsayılan 1000).

## Yerelde deneme
```bash
npm run local         # gerçek veriyle bir kontrol, kaydı yerel dosyaya
npm run preview       # paneller http://localhost:8790
```
