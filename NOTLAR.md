# Bot Brain — notlar ve öğrenilenler

Bu dosya botun hafızası gibi: ne denendi, ne işe yaradı, ne yaramadı. Her değişiklikten önce buraya bakılır, sonra buraya yazılır.
Sanal para: gerçek emir yok.

## Kurallar (strateji v2, 13 Ara 2026)

- **Giriş:** 4 grafikten (5dk, 15dk, 1s, 4s) en az 3'ü aynı yönde olmalı. Karşı yönde grafik olmamalı. 1s ve 4s grafik mutlaka aynı yönde olmalı.
- **Yapı:** 1 saatlik grafikte tepe ve dipler alçalıyorsa LONG açılmaz. Yükseliyorsa SHORT açılmaz.
- **Boşluk:** Fiyatın önünde 2R boşluk olmalı. LONG için en yakın direnç ya da düşen trend çizgisi, SHORT için en yakın destek ya da yükselen trend çizgisi 2R'den yakınsa işlem açılmaz.
- **Stop:** 1 saatlik grafiğin son dip/tepesinin ötesine, 0.2 ATR pay bırakılarak konur.
  - 1.2 ile 3 ATR arasında tutulur.
  - Fiyattan en az %1 uzakta olur.
- **Çıkış:**
  - +1R'de pozisyonun yarısı kapanır ve stop +0.2R'ye çekilir.
  - Kalan yarı, en iyi fiyatın 2 ATR (1s) gerisinden iz süren stopla takip edilir.
  - Son hedef 3R.
- **Diğer filtreler (canlıda):**
  - Para akışı ters yöndeyse işlem yok.
  - Haber skoru ±2'yi geçerse o yönde işlem yok.
  - Öğrenme kuralları geçerli (coin/yön cezası, zayıf kurulum, aşırı duygu).
- **Risk:** İşlem başına %1. Üst üste 2 tam stoptan sonra, bir kazanç gelene kadar %0.5.

## Geçmiş veriyle test (scripts/backtest.mjs)

Test şartları: Binance mumları, 10 coin, 15 dakikada bir kontrol. Ücret %0.05 ve kayma %0.03 dahil. Para akışı ve haber geçmişe dönük olmadığı için teste dahil değil.

| dönem | eski kurallar | yeni kurallar (v2) |
|---|---|---|
| son 28 gün | −%77 (705 işlem) | −%0.4 (55 işlem, maks. düşüş %8) |
| önceki 60 gün (ayarlamada kullanılmadı) | −%95 (1501 işlem) | +%9.7 (120 işlem, maks. düşüş %14) |
| toplam 88 gün | −%99 | **+%8.8** (174 işlem, maks. düşüş %13.8, PF 1.10) |

Testten çıkan dersler:

1. **Asıl katil ücretlerdi.** %0.4'lük stopta bir işlemin gidiş-dönüş maliyeti (%0.16) yaklaşık 0.4R ediyor. Stopu %1'in altına koymamak gerekiyor.
2. **Küçük grafikler gürültü üretiyor.** 5dk ve 15dk sinyalleriyle yapılan işlemler günde 25'e çıkıyor ve hepsi ücrete gidiyor.
3. **Önde 2R boşluk şartı** desteğin ya da direncin dibinde açılan işlemleri eliyor. Tek başına en çok işe yarayan çizgi kuralı bu oldu.
4. **4s grafiği zorunlu tutmak** sonucu belirgin şekilde iyileştirdi: 88 günde −%2'den +%9'a.
5. **Kısmi kâr ve iz süren stop** tek başına yetmiyor; eski girişlerle yine −%98. Ama iyi girişlerle birlikte kayıpları küçültüyor.
6. **Uyarı:** Kazanç küçük (PF 1.1). Bu bir garanti değil, sadece "zarar etmeyen" bir başlangıç noktası.

## Canlıda görülen hatalar (12 Ara 2026)

- 16 işlem: 2 kazanç, 14 kayıp, −%6.7.
- 9 işlem +1R'ye ulaştı, ama stop girişe çekildiği için 7'si ücret kadar zararla kapandı.
- Aşırı korkuda (K&A 7) açılan SHORT'lar dipten açıldı ve fiyat sekti.
- Haber hataları:
  - "Bitcoin rebounds" haberi olumsuz sayıldı, çünkü açıklamada "outflow" geçiyordu.
  - Bamboo'nun çekimleri dondurması 0 puan aldı.
  - Tek bir hack haberi bütün coinleri −1.4 etkiledi.

## Genel trading bilgisi (yaygın öğretilen kurallar, bota uygulananlar ✔)

- ✔ Trendle işlem yap. Büyük zaman dilimi yönü belirler, küçük zaman dilimi girişi.
- ✔ Destek ve direncin dibinde işlem açma. Önde yer olmalı (risk/ödül en az 1:2).
- ✔ Stopu rastgele değil, yapının (son dip/tepe) ötesine koy.
- ✔ Kârı kısmen al, kalanı iz süren stopla taşı.
- ✔ İşlem başına sabit küçük risk (%1). Kayıp serisinde riski azalt.
- ✔ Az ama kaliteli işlem. Ücretler sık işlemi öldürür.
- ☐ Kırılım + geri test (breakout-retest) girişi: henüz yok, test edilecek.
- ☐ Hacim teyidi ile kırılım: kısmen var (hacim notu), ayrı kural değil.
- ☐ Gün içi saat filtresi (düşük hacimli saatlerde işlem yapmama): test edilecek.
- ☐ Fonlama oranı aşırı uçtayken ters yön: test edilecek.

## Yapılacaklar

- Breakout-retest, saat filtresi ve fonlama uç değeri kurallarını geçmiş veriyle dene. Sadece iki dönemde de iyileştiriyorsa ekle.
- Canlıda en az 30 işlem birikmeden kuralları yeniden ayarlama (az veriyle ayar yapmak tesadüfe uydurmak olur).
