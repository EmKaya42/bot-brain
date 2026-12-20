# bot-brain: proje hafızası

Claude Code bu dosyayı her oturumun başında kendiliğinden okur. Ayrıntılı geçmiş, araştırmalar ve kararlar `NOTLAR.md`'de; yeni bir karar veya ders olunca oraya tarihli bölüm ekle, bu dosyada sadece özeti güncel tut.

## Ne bu
- Sanal parayla (paper) çalışan kripto vadeli işlem botu. **Gerçek emir yok, hiçbir zaman.** Başlangıç bakiyesi 1.000 $.
- Arayüz Türkçe: https://bot-brain-ruby.vercel.app · `/` ana panel · `/lab.html` deneme laboratuvarı · `/borsa.html` hisse paneli · `/turev.html` opsiyon/vadeli paneli.
- Kullanıcı Samsung S25 Ultra'dan bakıyor: sayfalar telefonda düzgün görünmeli.

## Kullanıcının kuralları
- Sadece sanal işlem. Canlı emir gönderen eklenti (Trade It, NinjaTrader, MetaTrader, Alpaca live, Binance/OKX emir) kurma; API anahtarı, şifre veya hesap bilgisi isteme; ücretli hosted sürümleri ekleme.
- Sürekli rapor verme; kullanıcı sorunca ayrıntılı rapor ver. Takip ve geliştirmeyi sessizce yap.
- Değişiklik için izin verdi ("sormana gerek yok"); yine de önce laboratuvarda dene, ana bota sadece kanıtlanınca ekle.
- Yanıtlar Türkçe, sade dille.

## Yapı
- `lib/engine.js` her kontrolde: veri okur, açık pozisyonları yönetir, yeni girişlere karar verir, laboratuvarı çalıştırır.
- `lib/strategy.js` pozisyon açma/yönetme (stop, +1R yarı kapama, iz süren stop) · `lib/config.js` ayarlar (RISK 0.01, MAX_LEV 3, MAX_OPEN 5, MIN_AGREE 3).
- `lib/lab.js` deneme defterleri (ctrl, x2, x3, lev, lev30, max3/max5, balina, akış…). Her biri ayrı 1.000 $ ile aynı sinyalleri işler.
- `api/` Vercel fonksiyonları; durum Vercel Blob'da, en fazla 45 dakikada bir (veya işlemde) kaydedilir.
- Zamanlama: Vercel `bot-check` her 15 dk (Hobby planında ~10 dk gecikmeli).

## Yayın
- Vercel projesi GitHub'a bağlı: `main`'e push = production yayını. `create_deployment` kullanma.
- Push'tan sonra Vercel MCP `list_deployments` (sha filtresi) ile READY olduğunu doğrula.
- Commit: `git -c user.name=Claude -c user.email=noreply@anthropic.com`.

## Durumu okuma
- `https://bot-brain-ruby.vercel.app/api/state?tick=0` (Vercel MCP `web_fetch_vercel_url` ile). JSON'da durum `text` alanının içinde.

## Laboratuvardan ana bota terfi
- En az 30 kapanmış işlem. max3, ctrl'yi ≥3 puan geçerse 3 pozisyona dönülür · x2, ctrl'yi geçerse ana risk %2 olur · lev, ctrl ve x2'yi geçmeli.
- lev maxDD > %25 → kademeleri küçült · lev30 zirveden %50 düşerse 30x→20x.

## Bekleyen işler
- "çok emin" pozisyonlar birlikte düşmeye devam ederse: aynı yönde en fazla 2 "çok emin" kuralını laboratuvarda dene.
- Ücretleri azaltma araştırması (küçük hedefli işlemleri filtreleme), önce laboratuvarda.
- 21 Ocak 2027 TCMB kararından sonra `lib/derivs.js` içindeki TCMB_RATE'i güncelle.
- Kullanıcının başka sohbette yaptığı "coinbot" bilgileri gelirse incele, işe yarayanları laboratuvarda dene.
