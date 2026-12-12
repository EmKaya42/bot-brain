# Bot Brain · 7/24 sanal (paper) işlem botu

Gerçek emir **göndermez**. Canlı ve ücretsiz piyasa verisiyle sanal bakiyede işlem yapar.

## Ne yapar (her kontrolde)
1. **Grafikler:** 10 coin × 4 zaman dilimi (5m, 15m, 1H, 4H) = 40 grafik (OKX vadeli).
   Her grafik EMA20/50 trendi, EMA50 eğimi, MACD, RSI ve hacimle LONG / SHORT / NÖTR oy verir.
2. **Uyum:** Bir coinde 4 grafikten en az 3'ü aynı yönü gösteriyorsa, hiçbiri ters değilse ve 4H ters değilse aday olur.
3. **Para giriş-çıkışı:** alıcı/satıcı hacmi (OKX), açık pozisyon değişimi, fonlama oranı ve Binance spot alım payı.
   Para işlemin tersine akıyorsa işlem açılmaz.
4. **Haberler:** CoinDesk, Cointelegraph ve Decrypt RSS akışları anahtar kelimeyle puanlanır.
   Coine karşı puan ≤ −2 ise long açılmaz (short için ≥ +2). Puan ±3.5'i geçerse ters yöndeki açık pozisyon kapatılır.
5. **Risk:** işlem başına sermayenin %1'i riske edilir. Stop = 1.5 × ATR (15m), hedef 2R, 1R'de stop başa başa çekilir.
   En fazla 3 açık pozisyon, en fazla 3x kaldıraç. %0.05 komisyon ve %0.03 kayma hesaba katılır.
6. **Kayıt:** her karar gerekçesiyle loga yazılır.

## Ne zaman çalışır
- **Vercel Schedules:** 15 dakikada bir (ücretsiz plan sınırı). Kontroller arasında stop veya hedef vurulduysa 1 dakikalık mumlardan bulunur.
- **Panel açıkken:** her 20 saniyede veri çekilir, dakikada bir tam kontrol yapılır.

## Ayarlar
`lib/config.js`: coinler, zaman dilimleri, uyum eşiği, risk, maksimum pozisyon sayısı.
Başlangıç bakiyesi için Vercel'de `START_BALANCE` ortam değişkeni (varsayılan 1000 USDT).

## Kurulum (Vercel)
1. Projeyi Vercel'e yükle (`vercel deploy --prod`).
2. Vercel Marketplace'ten **Upstash Redis** ekle ve projeye bağla. Ücretsiz plan yeterli, `KV_REST_API_URL` ile `KV_REST_API_TOKEN` otomatik gelir.
3. Bir kez daha yükle. Zamanlanmış görev `bot-check` production'da kendiliğinden aktif olur.

## Yerelde deneme
```bash
npm install
NODE_USE_ENV_PROXY=1 npm run local      # bir kontrol çalıştırır (dosyaya kaydeder)
npm run preview                         # http://localhost:8790
```
