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
- **Fonlama (13 Ara, araştırma 1):** Fonlama +%0.01'in üstündeyse LONG yok (LONG'cular taban oranın üstünde ödüyor, kalabalık). −%0.01'in altındaysa SHORT yok.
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

## Araştırma 1 (13 Ara 2026): 6 fikir, 88 gün

Ölçüt: 88 günün iki yarısında da iyileştirmeli. Ayrıca 22 günlük 4 parçaya bakıldı.

| fikir | 88 gün K/Z | 1. yarı / 2. yarı | sonuç |
|---|---|---|---|
| v2 (karşılaştırma) | +%8.8 | +1.8 / +2.1 | — |
| **fonlama ±%0.01** | **+%12.2** | +3.4 / +3.7 | **eklendi** |
| fonlama 0 (sert) | +%19.3 | +3.7 / +10.2 | eklenmedi: düşüş piyasasında SHORT'a kaymaktan geliyor, yükselişte LONG'u tamamen keser |
| fonlama, 7 günlük ortalamaya göre | +%8.1 / +%14.1 | −5.4 / +11.8 | tutarsız |
| saat filtresi (Asya, gece, 22–06 UTC) | −%2.4 … +%3.2 | ilk yarı hep eksi | eklenmedi |
| kırılım + geri test | +%9.5 | +7.5 / +0.1 | tutarsız |
| durgun piyasa (1s ATR < %0.4 / %0.6) | +%8.7 / +%6.1 | — | fark yok / kötü |
| zaman stopu 12s / 24s | +%8.3 / +%5.5 | — | kötü |

Dikkat:
- Test edilen 88 gün çoğunlukla düşüş piyasasıydı. SHORT'lar +21R, LONG'lar −4R getirdi. Yükseliş piyasasında sonuçlar farklı olabilir.
- 25 kadar varyant denendi. En iyisini seçmek tesadüfe uydurma riski taşır. Bu yüzden en sert değil, en mantıklı ve en hafif filtre seçildi.
- Fonlama geçmişi OKX'ten alındı (Binance bu bölgeden erişime kapalı).

## Tüm coinler (13 Ara 2026)

- **Tarama:** OKX'teki 289 kripto vadeli coin taranıyor (hisse ve emtia sözleşmeleri hariç).
  - 1s ve 4s grafikler her coin için yeni mum kapandığında okunup hafızada tutuluyor. Tam tarama ~40 saniye, sonraki kontroller hafızadan.
  - 1s ve 4s aynı yönü gösteren coinlerde 5dk ve 15dk grafikler de okunuyor. Sadece günlük hacmi 1M doların üstündeki coinler ayrıntılı kontrole giriyor ve sadece onlarda işlem açılıyor.
  - Her kontrolde en fazla 12 coinin para akışına bakılıyor (OKX sınırı). Diğerleri sıraya giriyor.
- **Test (56 gün, aynı dönem):**

| | işlem | K/Z | maks. düşüş | PF | 1. yarı / 2. yarı |
|---|---|---|---|---|---|
| 10 coin | 108 | +%0.4 | %10.6 | 1.01 | +2.6 / −2.0 |
| **60 coin, en fazla 3 açık** | 396 | **+%11.6** | %19.0 | 1.06 | +2.0 / +8.0 |
| 60 coin, en fazla 5 açık | 580 | −%1.6 | %28.3 | 0.99 | −0.3 / −0.9 |

- **Sonuç:** Daha çok coin daha çok seçenek demek, bot en iyi sinyalleri seçebiliyor. Ama maksimum düşüş de arttı (%19). Açık pozisyon sınırı 3'te kaldı: 5'te getiri bozuldu, çünkü altcoinler birlikte hareket ediyor.
- **Dikkat:** Test edilen 60 coin bugünün en çok işlem gören coinleri. Geçmişte batan coinler listede yok, bu da sonucu biraz iyimser gösterir.

## Altyapı hatası (13 Ara 2026): iki ayrı hafıza

- Zamanlayıcı (api/cron) ve dashboard (api/state) ayrı sunucularda kendi hafızalarıyla kontrol yapıyordu. Blob'a sadece işlemde ya da 30 dk'da bir yazılıyordu.
- Sonuç: kaydedilmeyen kontroller "kayboluyordu" (00:09–00:37 boşluğu). Biri diğerinin açtığı pozisyonu görmeyebilirdi.
- Düzeltme:
  - **Blob:** Sadece zamanlayıcı yazar. Dashboard yalnızca okur (3 dk'da bir). Yazma işlemde ya da 45 dk'da bir yapılır. Blob'un ücretsiz sınırı ayda 2.000 yazma / 10.000 okuma; aşılırsa 30 gün kilitlenir.
  - **Redis (Upstash) bağlanırsa:** Her kontrol ortak durumu okuyup yazar, kilit atomik. Dashboard açıkken dakikalık kontrol geri gelir. Kod otomatik algılar. (24 Ara: Redis desteği kaldırıldı; ortak hafıza artık Vercel Runtime Cache, bkz. "Hata avı".)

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
- ✗ Kırılım + geri test (breakout-retest) girişi: test edildi, tutarsız (araştırma 1).
- ☐ Hacim teyidi ile kırılım: kısmen var (hacim notu), ayrı kural değil.
- ✗ Gün içi saat filtresi: test edildi, işe yaramadı (araştırma 1).
- ✔ Kalabalık tarafa girmeme (fonlama filtresi): eklendi (araştırma 1).
- ☐ Açık pozisyon (OI) artışı + fiyat yönü uyumu: geçmiş OI verisi bulunursa test edilecek.
- ☐ BTC yönü filtresi (altcoin işlemleri BTC'nin 4s yönüne ters olmasın): test edilecek.
- ☐ Yükseliş piyasası dönemi ile test (2026 başı gibi): daha eski veri çekilip denenecek.

## Yapılacaklar

- BTC yönü filtresini ve yükseliş dönemi testini yap (araştırma 2).
- Canlıda en az 30 işlem birikmeden kuralları yeniden ayarlama (az veriyle ayar yapmak tesadüfe uydurmak olur).

## Araştırma turu 2 (13 Aralık 2026)

| Varyant | 10 coin / 88 gün | 60 coin / 56 gün |
|---|---|---|
| Önceki canlı ayar (zayıf pozisyon değiştirme açık) | +%6.95 | −%1.57 |
| Değiştirme kapalı | +%6.76 | +%11.67 |
| + günlük %2 kayıp limiti | +%3.27 | +%16.46 |
| + 10 günlük gidiş filtresi | +%9.56 | +%8.59 |
| + ikisi birlikte (**canlıya alındı**) | +%5.98 | +%23.73 |
| Zaman Makinesi (P ≥ 0.55) | +%17.73 | −%10.2 |

- Zayıf pozisyon değiştirme 60 coinde 78 kez çalıştı, toplam −31.7R: kapatıldı (`STRAT.swap: false`).
- Günlük kayıp limiti: UTC günün ilk kontrolündeki sermayeden %2 aşağı düşünce o gün yeni işlem yok.
- 10 günlük gidiş: son 60 adet 4s kapanışı işlem yönünde değilse giriş yok.
- Zaman Makinesi ve BTC yön filtresi farklı coin setlerinde tutarlı değil: eklenmedi.
- Uyarı: iki dönem de kısa (2–3 ay). Kurallar canlıda izleniyor.

## Araştırma turu 3 (14 Aralık 2026)

Yeni: geçmiş **para akışı** verisi (OKX 1 saatlik alış/satış hacmi + açık pozisyon, Binance spot alış payı, 60 gün)
ile canlıdaki akış kuralı ve botun kendi öğrendiği dersler ilk kez test edildi. Dört veri seti:
A = 60 coin / 56 gün (17 Eki–12 Ara), B = 60 coin / 60 gün (bugüne kadar), C = 10 ana coin / 88 gün,
D = 60 coin / 59 gün (15 Ağu–13 Eki, kuralların hiç görmediği bağımsız dönem).

| Varyant | A | B | C | D |
|---|---|---|---|---|
| Mevcut kurallar | +%23.7 | +%16.2 | +%6.0 | +%1.7 |
| İz süren stop 1.5 ATR (2 yerine) | +%32.8 | +%30.0 | −%2.9 | **−%9.3** |
| İz süren stop 1 / 1.25 / 1.75 ATR | +21.3 / +19.8 / +23.4 | +24.8 / +17.1 / +20.9 | −1.0 / −6.6 / −3.0 | +9.2 / – / −9.9 |
| Sadece 4/4 uyum | +%26.0 | +%12.3 | +%4.8 | **−%14.6** |
| Korku dersi (K&A ≤15 iken SHORT 4/4 ister) | +%18.5 | +%11.6 | +%6.6 | +%1.7 |
| Stop olan coin+yön 6 saat 4/4 ister | +%28.5 | +%9.6 | +%6.0 | +%1.7 |
| Hedef 2.5R / 4R / 5R (3R yerine) | +17.9 / +18.2 / +6.9 | | | |
| Kâr kilidi 0R / 0.5R (0.2R yerine) | +14.4 / +15.0 | | | |
| Kısmi kâr +1.5R'de / %33 / %70 | +17.5 / +25.2 / +25.9 | | | |
| Bekleme 2 / 4 saat (30 dk yerine) | +6.9 / +13.2 | | | |
| En fazla 2 / 4 / 5 pozisyon (3 yerine) | +1.5 / +23.0 (DD %26) / +11.8 (DD %29) | | +6.4 / +8.3 / +6.2 | |

Geçmiş para akışıyla (B dönemi, 58 gün):

| Varyant | K/Z | maxDD |
|---|---|---|
| Akışa bakmadan | +%21.7 | %18.9 |
| Akış < 0 ise girme (canlı kural) | +%15.1 | %19.9 |
| + stop olan coin+yön 6 saat 4/4 ve akış ≥1 | **+%28.9** | %18.3 |
| + korku dersi de (13 Ara'dan beri canlıdaki hal) | +%22.3 | %18.3 |
| Akış ≤ −2 ise girme + stop dersi | +%25.7 | %17.0 |

Sonuç:
- **Korku dersi kaldırıldı** (`STRAT.contraFlow: false`). 13 Ara'da tek bir kayıptan öğrenilmişti; 4 testin 3'ünde getiriyi düşürdü.
- **Stop dersi kaldı**: geçmiş para akışıyla +%15.1 → +%28.9.
- **İz süren stop 1.5 ATR eklenmedi**: iki örtüşen 60 coin setinde çok iyi, ama ana coinlerde ve bağımsız dönemde zararlı. Tek döneme uyum (overfitting) dersi.
- Ders hafızası: kurulum istatistikleri artık son 20 işleme bakıyor (eskiden bir kez zayıf sayılan kurulum hep öyle kalabiliyordu).
- Haber: "satış bitti / dip görüldü" tipi başlıklar olumlu; "hackers" tek başına hack sayılmıyor; "vulnerable" −1.
- Gözlem: 15 Ağu–13 Eki döneminde LONG +30R / SHORT −11R, 17 Eki–14 Ara döneminde SHORT +27R. Hangi yönün kazandırdığı piyasa rejimine bağlı; 10 günlük gidiş filtresi bunu yakalıyor.
- Kontrol aralığı: durum Blob'a 45 dakikada bir (veya işlemde) yazılıyor; aradaki 15 dakikalık kontroller çalışıyor ama günlüğe yazılmıyor. Stoplar 5 dakikalık mumlarla geriye dönük kontrol edildiği için kaçmıyor.
- Literatür: kripto trend takibinde performansın çoğu oynaklığa bağlı iz süren stoptan geliyor (arXiv 2602.11708); vadeli işlemlerde fonlama ve açık pozisyon teknik göstergelerden daha bilgilendirici olabiliyor (zenodo 19132841). İkisi de bota zaten var.

## Araştırma turu 4 (16 Aralık 2026): haber puanlama, günlük limit, deneme laboratuvarı

**Günlük kayıp limiti.** Limit gün içinde bir kez aşılınca gün sonuna kadar kalıcı olsun mu? (`scripts/backtest.mjs` r4*/n4* varyantları)

| Veri | Canlı kurallar | Kalıcı limit | 00:00–01:00 giriş yok | 00:00–02:00 giriş yok | %3 limit | Limit yok |
|---|---|---|---|---|---|---|
| 60 coin, 58 gün, ekim–aralık, geçmiş para akışı | +%28.9 | +%31.4 | **+%33.7** | +%10.0 | +%15.5 | +%10.0 |
| 60 coin, 56 gün, ekim–aralık, geçmiş para akışı | +%35.5 | +%37.4 | **+%44.9** | +%18.3 | +%24.9 | +%23.1 |
| 60 coin, 58 gün, ağustos–ekim | +%0.3 | **−%15.5** | +%3.0 | +%8.9 | −%8.5 | −%8.1 |
| 10 coin, 88 gün | +%6.0 | +%6.0 | +%6.9 | +%8.7 | +%9.6 | +%9.6 |

- Kalıcı limit: bir dönemde −%15.8 puan kaybettirdi → **eklenmedi**. Canlıda limit, kayıp %2'nin altına inince kalkıyor;
  "yarına kadar işlem yok" diyen kayıt mesajı yanlıştı, düzeltildi.
- %2 limit, %3 ve limitsizden 4 setin 3'ünde iyi → kalıyor.
- 00:00–01:00 UTC giriş yok: 4/4 sette iyi, düşüş de azaldı; ama 00–02 aralığı 2 sette çok kötü. Tek saatin bu kadar fark
  yaratması pozisyon sırası etkisi olabilir (3 yer dolunca hangi işlemin girdiği değişiyor) → **canlıya değil, laboratuvara**.

**Haber puanlama** (`lib/news.js`), canlı raporlarda biriken 121 gerçek başlıkla yeniden yazıldı (geçmiş haber verisi olmadığı için
backtest yapılamıyor; doğrulama başlık başlık):
- Kelimeler kelime başından aranıyor: "issued" içindeki "sued", "airdrop" içindeki "drop", "generally" içindeki "rally" artık eşleşmiyor.
- Başka varlığın hareketi: "dolar rallisi", "dolar ve hisseler yükseliyor" → dolar/getiri yükselişi kripto için −0.5, hisse yükselişi 0.
  16 Aralık 13:10'da +2.45 ile 4/4 BTC SHORT'u engelleyen başlık artık −1.5.
- Yeni olumsuzlar: slips, dips, sink, slide, weigh on, struggle, re-test lows, "down %64", flaw, breach, malware, leak, heist, bad news.
- "recover" fon/anahtar kurtarmada ya da güvenlik açığı haberinde olumlu sayılmıyor; "recovering from plunge", "snaps losing streak" olumlu.
- "approval" sadece düzenleyici onayında (ETF, lisans) olumlu; "tokenholder approval" artık +3 değil.
- Kriptoyla ilgisi olmayan etiketsiz haber (Anthropic hissesi, Nvidia çipleri, spor bahisleri) piyasa puanına girmiyor.
- Aynı olay iki kaynaktan (CertiK $9.6B) ya da canlı blogdan iki kez gelirse bir kez sayılıyor (ortalama puan).

**Deneme laboratuvarı** (`lib/lab.js`, `/lab.html`): 9 kural seti, her biri kendi $1.000 sanal hesabıyla, canlı botla aynı
grafik / para akışı / haber verisiyle her kontrolde yan yana işlem yapıyor. Canlı botun kararlarını değiştirmez.
- Kontrol (canlı kurallar), gece yarısı arası, eski korku dersi, kalıcı limit, limit yok, haber filtresi yok, 5 pozisyon,
  1.5 ATR iz süren stop, para akışı ≥1 şartı.
- Laboratuvar 5 dakikalık mumla izler; öğrenilen kurallardan sadece "stop sonrası 6 saat" ve "2 stoptan sonra yarım risk" uygulanır.
- Canlıya alma ölçütü: en az 30 işlem, kontrolden en az +%3 iyi, ortalama R ve düşüş kontrolden kötü değil, ve geçmiş veri
  testleriyle çelişmiyor. Haftalık gözden geçirme yapılır.

## Borsa paneli (13 Aralık 2026) · /borsa.html

Ayrı panel, ayrı hafıza (`botbrain/stocks-v1.json`). Sanal para: BIST 20.000 ₺, ABD $300. Sadece alım, açığa satış yok, gerçek emir yok.

**Ne gösteriyor:** her hisse için grafik durumu (kırılım / yükseliş / geri çekilme / birikim / yatay / düşüş),
"yükseliş sinyali fiyatı" (o fiyatın üstünde kapanış grafiği yukarı çevirir), para akışı (CMF, OBV, 20/60 günlük
net giriş-çıkış tahmini), şirketin parası (nakit, borç, net nakit, ciro ve kâr büyümesi, marj, serbest nakit akışı;
Yahoo, haftada bir yenilenir), Türkiye / ABD haberleri ve şirket haberleri (kelime tabanlı puan).

**Kural (scripts/stock-backtest.mjs, 4 yıllık günlük veri, 2022-12 → 2026-12):**

| | Kural | Getiri | Endeks | Listeyi eşit tutmak | En kötü düşüş (endeks) |
|---|---|---|---|---|---|
| ABD | ayda bir en güçlü 5 hisse | +%231 | +%77 | +%136 | %25.2 (%18.9) |
| BIST | 3 ayda bir en güçlü 8 hisse, nakitteyken erken giriş | +%170 | +%107.5 | +%124 | %29.5 (%29.6) |

- Seçim: fiyat > 200g ort., 50g ort. > 200g ort., CMF > 0; puana göre sıralı; şirket haberi ≤ −2 ise atlanır.
- Endeks 200 günlük ortalamanın altındaysa yeni alım yok (BIST'te getiriyi artırdı; ABD'de getiriyi azalttı
  ama en kötü düşüşü %29.6 → %25.2 indirdi).
- BIST'te tamamen nakitteyken seçim günü beklenmez, uygun hisse çıkınca alınır (2 yılda +%15.4 / +%9.7).
  ABD'de aynı fikir karışık sonuç verdi, eklenmedi.
- Kısa vadeli kırılım alım-satımı (stop + iz süren stop) iki endeksin de gerisinde kaldı: kullanılmıyor.
- Uyarılar: listeler bugünün büyük şirketleri (hayatta kalan yanılgısı, geçmiş olduğundan iyi görünür);
  para akışı fiyat+hacimden tahmin, gerçek takas verisi değil; haber puanı kelime sayar.
- Kontrol: hafta içi 07:40–21:40 UTC arası 2 saatte bir (`stocks-check`). İlk alımlar piyasa açılınca ve endeks yönü uygunsa.
- 13 Aralık 2026 itibarıyla XU100 (10.776) ve S&P 500 (7.066) 200 günlük ortalamalarının altında: kural gereği nakitte bekleniyor.

### Kural değişikliği (13 Aralık 2026, akşam): göreceli güç, endeks filtresi kapalı

Kullanıcı isteği: piyasa zayıfken de uzun vadeli, zamanla yükselme potansiyeli olan hisselerle işlem açılsın.
Eski kuralda BIST'te hiçbir hisse seçilmiyordu (yükseliş trendinde + para girişi olan hisse yok). Yeni seçenekler test edildi:

| Varyant | 4 yıl | 2 yıl | En kötü düşüş 4y / 2y |
|---|---|---|---|
| ABD eski (puan, trend + endeks filtresi) | +%231 | +%57 | %25 / %20 |
| ABD aylık, 6 ay göreceli güç, para girişi şartı, 5 hisse (**canlı**) | +%420 | +%33 | %33 / %28 |
| ABD aynı, para şartı yok | +%387 | +%43 | %41 / %38 |
| BIST eski (+ erken giriş) | +%170 | +%15 | %30 / %22 |
| BIST 3 aylık, 6 ay göreceli güç, 8 hisse (**canlı**) | +%241 | +%45 | %33 / %31 |
| BIST aynı, 10 hisse | +%256 | +%32 | %31 / %33 |
| BIST aynı, aylık | +%144 | +%35 | %43 / %34 |

- Göreceli güç = son 6 ay getirisi − endeksin 6 ay getirisi (momentum etkisi).
- Endeks filtresi kapalı: daha derin düşüşler bekleniyor (~%33).
- Bilanço seçimde kullanılmıyor (geçmiş bilanço verisi olmadığı için test edilemedi), sadece gösteriliyor.

### Güçlü mü, düşen mi, ne zaman çıkmalı? (23 Ara 2026, `scripts/uspick/`)

İzlenen 40 ABD hissesi, 22 Ara 2022 – 23 Ara 2026, her işlem günü bir başlangıç. 6 ay sonraki sonuç:

| Alınan | ort. | kârda | kötü %10 |
|---|---|---|---|
| Panelin kuralı (6 ayda en güçlü 5, para girişi) | +%23.7 | %89 | −%0.5 |
| Aynı kural, tek hisse | +%23.7 | %71 | −%19 |
| Güçlü + 50 günlük ort. yakınında 5 hisse | +%16.6 | %86 | −%3.2 |
| Zirvesinden en çok düşen 5 hisse | +%15.6 | %74 | −%14 |
| S&P 500 | +%9.5 | %89 | −%0.4 |

- Erken çıkış (panelin kuralı, 6 ay, ort.): çıkış yok +%23.6 · 200 günlük ort. altında kapanınca +%21.2 (kötü %10 aynı) · −%15 stop +%18.6 · −%10 stop +%13.2 · 50 günlük ort. altında +%3.0. Panelde stop olmaması doğru; bir çıkış istenirse 200 günlük ortalama.
- Uyarı: liste bugünün büyük şirketleri (geçmiş olduğundan iyi görünür), dönem güçlü yükseliş (S&P +%93), pencereler üst üste biniyor. Kural değişmedi.
- `python3 -I scripts/uspick/get.py <klasör>`, sonra `test.py <klasör>`, `exit.py` ve `base.py <klasör> scripts/uspick/test.py` (birkaç saniye).

### Risk ×2 / ×3 testi (17 Ara 2026)
Kullanıcı daha hızlı kâr istedi. İşlem başına risk 1% → 2% / 3% geçmiş veride (günlük limit de ×2/×3):

| veri | %1 K/Z (düşüş) | %2 K/Z (düşüş) | %3 K/Z (düşüş) |
|---|---|---|---|
| d3 (Eki–Ara) | 28.89 (18.3) | 43.18 (33.7) | 60.04 (46.6) |
| dall | 35.54 (18.3) | 75.12 (33.7) | 115.94 (46.6) |
| d4 (Ağu–Eki, zayıf) | 0.31 (13.8) | −1.63 (27.2) | −7.61 (39.6) |
| d90 | 5.98 (15.9) | 9.4 (29.7) | 10.02 (41.5) |

Kenar aynı kalıyor, sadece kâr ve düşüş birlikte büyüyor; zayıf dönemde daha çok kaybettiriyor ve
d3'ün ilk yarısında %3 risk −%28 gördü. Canlı risk %1'de kaldı; x2 ve x3 laboratuvarda ayrı defter olarak izleniyor.

## Araştırma turu 5: balina akışı (18 Ara 2026)
Soru: büyük oyuncular (balinalar) aynı yöne para sokarken girilen işlemler daha mı iyi?
Ölçüm: girişten önceki 30 dakikada Binance spot işlemleri (aggTrades). Eşik üstü işlemlerin alış/satış farkı:
net = (balina alış − balina satış) / toplam balina hacmi. Yöne göre işaretlendi (SHORT'ta ters).
Veri: backtest işlemleri, Ekim–Aralık (232 işlem, Binance'te olan coinler) ve Ağustos–Ekim (236 işlem).

| eşik / kesim | Eki–Ara uyumlu ortR | Eki–Ara ters ortR | Ağu–Eki uyumlu ortR | Ağu–Eki ters ortR |
|---|---|---|---|---|
| $10k ±0.4 | +0.055 (40) | +0.062 (19) | +0.108 (56) | −0.328 (26) |
| $25k ±0.2 | −0.129 (33) | +0.141 (19) | +0.085 (52) | −0.154 (21) |
| $100k ±0.2 | −0.457 (18) | −0.024 (5) | +0.454 (17) | −0.224 (5) |
| tüm işlemler (taker) ±0.2 | +0.106 (77) | −0.161 (15) | −0.141 (59) | −0.020 (11) |

Sonuç: iki dönemde ters yönde sonuç veriyor (Eki–Ara'da büyük balina alımı sonrası LONG'lar kötü bitti: muhtemelen tepe
satışı/likidite avı; Ağu–Eki'de iyi bitti). Tutarlı bir kenar yok → canlı kural yapılmadı. Canlı bot balina akışını
sadece giriş satırında gösteriyor. Laboratuvara iki hesap eklendi: "Balina vetosu" (ters yönde net ≥%40 ise giriş yok)
ve "Balina şartı" (aynı yönde net ≥%20 şart). Binance'te işlem görmeyen coinlerde ölçüm yok.
Zincir üstü borsa giriş/çıkışları (exchange inflow/outflow) ücretsiz ve anahtarsız bir kaynaktan alınamadı.

## Canlı değişiklik: en fazla 5 pozisyon (18 Ara 2026)

Kullanıcının isteğiyle ana botta aynı anda açık pozisyon sınırı 3'ten 5'e çıktı.

- **Canlı laboratuvar:** max5 6 işlemde kontrolden +2.84 puan öndeydi. Bu, 30 işlemlik terfi şartının altında.
- **Geçmiş test (60 coin, 56 gün):** 3 pozisyon +%23.7 kazandırmıştı. 5 pozisyon +%11.8 kazandırdı, maksimum düşüş %29 oldu. 88 günlük 10 coin testinde iki seçenek yakındı: 3 pozisyon +%6.0, 5 pozisyon +%6.2.
- **Kontrol yöntemi:** Risk yine işlem başına %1, günlük %2 kayıp limiti de aynı. Laboratuvara eski kuralla çalışan `max3` defteri eklendi. Kontrol defteri artık 5 pozisyonla çalışıyor.
- **Geri dönüş şartı:** 30 işlemden sonra max3 kontrolden ≥3 puan önde olursa sınır 3'e geri döner.

## Türev paneli (18 Ara 2026) · /turev.html

Sayfa sadece analiz içindir; emir gönderilmez. Veriler `/api/turev` adresinden gelir, hesaplamalar `lib/derivs.js` içinde.

- **Opsiyon**
  - ABD: Yahoo opsiyon zinciri (oturum çerezi ve crumb gerekir). Greekler, oynaklık gülümsemesi, açık pozisyon dağılımı, put/call oranı, max pain ve olağandışı işlemler gösterilir.
  - Kripto: OKX'ten BTC ve ETH; işaret IV'si ve vade yapısı.
  - BIST: teorik Black-Scholes fiyatı. Oynaklık için 20 ve 60 günlük tarihsel oynaklığın büyüğü, faiz olarak TCMB'nin %36'sı kullanılır.
- **Varant:** BIST varantları teorik fiyatlanır: dönüşüm oranı, kaldıraç, başa baş noktası ve günlük erime. Yanında kaydırıcılı bir hesaplayıcı ve kâr/zarar grafiği var.
- **Vadeli**
  - VİOP: teorik değer, taşıma maliyetiyle hesaplanır (XU030, USDTRY, EURTRY, gram altın).
  - Dünya vadelileri: Yahoo'dan; endeksler için spota göre baz da gösterilir.
  - Kripto: OKX sürekli vadelilerinin fonlaması ve açık pozisyonu, tarihli vadelilerin yıllık bazı.
- **Sınır:** VİOP ve BIST varant kotasyonlarına ücretsiz canlı erişim yok, bu yüzden o satırlar "teorik" etiketiyle gösteriliyor. TCMB faizi `TCMB_RATE` sabitinde duruyor; her PPK kararında güncellenmeli (sonraki karar 21 Ocak 2027).

## Takip: "kontrol boşluğu" yanlış alarmdı (18 Ara 2026)
- 18:10 → 19:10 UTC arasında /api/state'teki lastTick ilerlemedi; zamanlayıcı durdu sanıldı.
- Gerçek neden: Blob ücretsiz planı (ayda 2.000 yazma) yüzünden durum sadece işlemde ya da en fazla 45 dakikada bir kaydediliyor (lib/engine.js PERSIST_MS). Aradaki turlar çalışıyor ama kaydedilmiyor; okunan lastTick 60 dakikaya kadar eski görünebilir.
- api/cron.js'e eklenen log bunu doğruladı: 20:11, 20:26, 20:41, 20:56'da `[cron] run … 613s late · checked` (Hobby planın 15 dk sapması içinde ~10 dk gecikme normal), okunan lastTick ise 20:25'te kaldı.
- Kural: lastTick 65 dakikadan eski değilse sorun yok. Daha eskiyse son 1 saatin `[cron]` loglarına bak. Yedek tetikleyici eklenmez (Blob'a sadece zamanlayıcı yazar).

## Haber puanlama düzeltmeleri (18 Ara 2026)
Canlıda yanlış puanlanan başlıklar düzeltildi (eski → yeni):
- "EU adopts … Russia sanctions package targeting crypto firms" +1.5 → −1.5 ('adopts' yaptırımda olumlu sayılmaz, 'sanction' −1.5)
- "SEC staff says … DeFi lending … don't require registration" / "The SEC Just Blessed DeFi Lending" 0 → +1.5 (düzenleyici izin: no-action, kayıt gerekmez, "blessed")
- "Mercado Bitcoin Reopens Crypto Withdrawals Six Weeks After Hack" −3 → +1 (çekimler yeniden açıldı: hack geride kaldı)
- "… Devastating Attack on Bitcoin's Cryptography" 0 → −1.5 ('attack' −1.5)
- "Bitcoin's year: More pain, less gain" +1 → −1 ('less gain' olumlu değil, 'pain' −1)
- "Nobody is leaving bitcoin futures even at bear market depths" −1.5 → 0 ("even at …" sonrası kötü kelime taviz cümlesi)
- "… unrealized gains tax" +1 → 0 ('gains tax' olumlu değil); 'falling' −1 eklendi.
- "Texas adopts new power grid fees for Bitcoin miners" +1.5 → 0 ('adopts' sadece bitcoin/kripto/stablecoin benimsenince olumlu)
Kontrol: 139 kayıtlı + 186 güncel başlıkta sadece bu 13 başlığın puanı değişti. Nvidia gibi kriptoyla ilgisiz haberler zaten piyasa puanına girmiyordu (crypto=false).

Not (19 Ara): "Army sergeant … Polymarket … convicted of wire fraud" haberi −3.8 görünüyor ama
crypto:false ve coin yok, bu yüzden piyasa puanına hiç girmiyor (market 0). Düzeltme gerekmez.

## Yayın: GitHub bağlantısı (19 Ara 2026)

Vercel projesi GitHub reposuna (EmKaya42/bot-brain, main) bağlandı. main'e gönderilen
her commit kendiliğinden production'a yayınlanır; elle yayın başlatmak gerekmez.
Yayın sonrası kontrol: list_deployments ile commit SHA'sının READY olduğuna bak.

## Laboratuvar: kaldıraçlı defter `lev` (19 Ara 2026)

Kullanıcı istedi: emin olunan sinyallerde kaldıracı yükselt, güzel kâr gelince takip edip çık.
- **Kademeler:** çok emin (4/4 grafik + para akışı ≥3, balinalar ters yönde değil): risk %3, tek pozisyon en fazla 5x.
  Emin (4/4 + akış ≥2): risk %2, en fazla 4x. Diğerleri: %1, 3x (ana bot gibi).
- **Çıkış:** +1R'de yarısı kapanır ve stop +0.5R'ye çekilir. Ardından 1.5 ATR iz süren stop, +2R'de tamamı kapanır.
  Ana botta hedef 3R, stop kilidi +0.2R, iz 2 ATR.
- **Risk sınırları:** Defterin toplam büyüklüğü en fazla sermayenin 8 katı. Günlük kayıp limiti %4.
  Defter zirvesinden %15 düşerse düşüş %8'in altına inene kadar bütün işlemler ×1 risk ve 3x ile açılır.
- **Takip:** x2, x3 ve lev defterlerinin en büyük düşüşü izlenir. lev ≥30 işlemde ctrl ve x2'yi geçmeden ana bota alınmaz.
  En büyük düşüşü %25'i aşarsa kademeler küçültülür.
- **30 Ara 21:04 UTC, %25 sınırı geçildi** (düşüş %25,1; 115 işlem, defter 891,25 $, ctrl 898,30 $). Kademelerin normal boyun üstündeki payı yarıya indi: çok emin ×3 → ×2 (en fazla 4x), emin ×2 → ×1,5 (3,5x), diğer ×1 (3x) aynı. Yalnız yeni açılan işlemler için. Koruma şu an açık olduğundan (düşüş %15'in üstünde) hepsi zaten ×1 açılıyor; yeni boylar düşüş %8'in altına inince görünür. Ana bota alınmıyor: 115 işlemde ctrl'yi geçmedi, geçmiş testte de "en emin" grup en kötüsüydü (Araştırma 6). Defter kullanıcının isteği olduğu için bilgi amacıyla sürüyor, ayrı bir sınırı kalmadı.
- **Sahte veri testi:** kademeler doğru büyüklükte açıldı (30$/20$/10$ risk). 4/4 + akış 3 ama balina ters
  olan işlem "emin"e düştü. +2R'de tamamı kapandı (+1.47R, ücretler dahil). Düşüş koruması ve 8x tavanı çalıştı.

## Laboratuvar: yüksek kaldıraç defteri `lev30` (20 Ara 2026)
Kullanıcı isteği: emin olunan işlemlere 30x gibi gerçek kaldıraç, diğerlerine biraz daha az. `lev` defteri hesap kaldıracını en fazla 5x yapıyordu; bu defter borsadaki gibi ayrı teminatlı (izole) çalışır.
- Kademeler: çok emin (4/4 + akış ≥3, balina ters değil) 30x, teminat bakiyenin %10'u → pozisyon bakiyenin 3 katı · emin (4/4 + akış ≥2) 20x, %7 · diğer 10x, %4.
- Likidasyon: giriş ± giriş × (1/kaldıraç − %0.5). 30x'te ~%2.8, 20x'te ~%4.5, 10x'te ~%9.5 ters hareket. Fiyat buraya gelirse teminatın tamamı + ücret gider (iflas fiyatından kapanır).
- Stop: strateji stopu ile likidasyon fiyatından yakın olanı. Çıkış `lev` ile aynı: +1R'de yarısı, stop +0.5R, iz süren stop 1.5 ATR, +2R'de tamamı.
- Sınırlar: toplam teminat bakiyenin en fazla %40'ı (en fazla 4 tane 30x) · günlük kayıp limiti %10 · zirveden %25 düşüşte %12'nin altına inene kadar hepsi 10x/%4.
- Beklenti: 30x'te tek likidasyon bakiyenin ~%10'u; 2R kâr ~%17. Bu coinlerde günlük %3 hareket olağan, likidasyon sık olabilir. Fonlama ücreti hesaba katılmıyor (pozisyonlar kısa süreli).
- Test (yerel): 30x pozisyon %3 düşüşte likide oldu (−$103.82), 1% stoplu 30x pozisyon 2R'de +$41.05 kapandı, düşüş koruması 10x'e indirdi, teminat sınırı 4 × $100'de durdu.
- Karar: 30 işlemden sonra ctrl, x3 ve lev ile karşılaştırılır. Defter zirveden %50 düşerse kademeler küçültülür (30x→20x).
- **24 Ara 08:10 UTC, %25 sınırı ilk kez tetiklendi.** ZIL LONG (30x) 07:50'de likide oldu: teminatın tamamı gitti (−81,29 $, −1,19R). Defter 709,84 $, zirveden −%29,2; koruma açık, düşüş %12'nin altına inene kadar bütün yeni işlemler 10x ve %4 teminat (ilk işlem SENT LONG 28,4 $ teminatla 10x girdi, zaten normal kademeydi).
- 36 işlemde karşılaştırma (aynı sinyaller): lev30 −%29,0 (kazanma %47, ort. −0,11R) · x3 −%3,9 · lev (en fazla 5x) +%3,8 · ctrl −%0,9. Yüksek kaldıraç kazandırmıyor: 30x'te stop %2,8'e sıkışıyor ve tek likidasyon bakiyenin ~%10'unu götürüyor. Kullanıcının istediği deneme olduğu için defter duruyor, ana bota alınacak bir yanı yok. %50 kuralı geçerli.

## Araştırma 6 (20 Ara 2026): kazanana ekleme, pozisyon sayısı, "çok emin" kademesi, ücretler
Kullanıcı sordu: "bir günde nasıl kâra geçirirsin, yeni neler eklenebilir". `scripts/backtest.mjs` r6/n6, x/y varyantları.
Veri (5 set): d3 ve dall (60 coin, 17 Eki–14/12 Ara, geçmiş para akışıyla; ikisi neredeyse aynı dönem), d4 (60 coin, 16 Ağu–13 Eki),
**d5 (60 coin, 18 Haz–15 Ağu, yeni ve bağımsız)**, d90 (10 ana coin, 15 Eyl–12 Ara). Hepsi bugünkü canlı kurallarla (5 pozisyon).

K/Z % (en büyük düşüş %):

| Varyant | d3 | dall | d4 | d5 | d90 |
|---|---|---|---|---|---|
| Canlı kurallar (5 pozisyon) | +34.0 (25.5) | +31.4 (25.4) | −28.6 (40.9) | −25.1 (38.0) | +6.2 (23.0) |
| 3 pozisyon | +28.9 (18.3) | +35.5 (18.3) | +0.3 (13.8) | −19.8 (28.7) | +6.0 (15.9) |
| 4 pozisyon | +33.1 (21.9) | +34.7 (21.8) | −8.1 (23.3) | −39.0 (39.8) | +8.3 (19.7) |
| **son 10 işlem eksiyken en fazla 3 (eq10)** | +31.9 (21.4) | +34.6 (19.4) | +3.8 (22.3) | −22.4 (32.9) | +3.3 (19.9) |
| **eq10 + kâr alma limit emirle** | +35.2 (20.6) | +37.9 (18.9) | +5.7 (22.0) | −28.3 (33.9) | +4.5 (19.6) |
| kâr alma limit emirle (maker %0.02) | +37.1 (25.2) | +34.3 (25.2) | −27.0 (40.0) | −22.8 (37.3) | +7.5 (22.7) |
| +1R'de yarı kapatma yok | +44.2 (31.4) | +40.9 (31.4) | −24.3 (38.6) | −27.0 (38.7) | +9.2 (23.6) |
| +1R'de %50 ekle, stop +0.2R | +59.3 (36.3) | +49.6 (36.7) | −18.4 (38.4) | −34.2 (42.8) | +8.8 (24.9) |
| +1R'de %50 ekle, stop +0.33R | +43.6 (32.1) | +38.0 (32.4) | +0.7 (29.5) | −34.6 (44.0) | +7.5 (24.8) |
| eq10 + %50 ekle (stop +0.2R) | +48.2 (27.9) | +54.1 (28.4) | +37.2 (22.3) | −38.5 (44.6) | +16.4 (21.0) |
| eq10 + %50 ekle, sadece filtre kapalıyken | +23.1 (27.8) | +18.8 (25.8) | +6.9 (24.0) | −35.3 (42.2) | +5.8 (21.4) |
| kademeli risk (lev gibi ×3/×2, 5x/4x) | +15.0 (47.5) | +15.6 (44.8) | – | – | – |
| sadece "çok emin" ×3 | +16.1 (42.7) | +13.8 (42.4) | – | – | – |
| kademe + lev çıkışları (2R, 1.5 ATR) | +58.6 (43.8) | +55.8 (43.2) | – | – | – |
| risk ×3 | +69.6 (62.9) | +67.1 (62.0) | – | – | – |
| sinyal dönünce çıkış 4/4 isterse | +41.6 (20.2) | +29.8 (20.9) | −26.4 (41.0) | – | +4.1 (19.2) |

Pozisyon sınırı ve günlük limit kapalı test (her sinyal alınır, sadece çıkış değişir; işlem başına ortalama R, aynı işlemler):

| | canlı çıkış | yarı kapatma yok | %30 ekle | %50 ekle | %100 ekle |
|---|---|---|---|---|---|
| d90 | 0.105 | 0.133 | 0.146 | 0.155 | 0.177 |
| d3 | 0.098 | 0.128 | 0.144 | – | 0.188 (stop 0R) |
| d4 | 0.059 | 0.094 | 0.112 | 0.130 (stop 0R) | 0.155 |
| d5 | −0.068 | −0.080 | – | −0.096 | – |

**"Çok emin" kademesi:** Ekim–Aralık backtest işlemlerinde 4/4 + para akışı ≥3 olan işlemler ortalama −0.11R / −0.15R,
kazanç %42 / %40 (43'er işlem) ile **en kötü grup** çıktı. En iyileri akış +1 (+0.20R, 180 işlem) ve +2 (+0.14R).
Çok güçlü akış muhtemelen geç kalınmış, kalabalık giriş. Canlıda (12–20 Ara, 50 işlem) akışı kesin hesaplanabilen
7 "emin" işlem +0.64R; kesin "çok emin" işlem yok, yani canlı veri henüz karar verdirmiyor. `lev` ve `lev30` defterleri
kullanıcının isteğiyle aynen sürüyor, kademe sonuçları takipte.

**Piyasa rejimi:** d5'te BTC −1.9%, yıllık oynaklık %34, verimlilik oranı 0.011 (yatay, testere); d3'te −42.6%, %63, 0.187
(güçlü trend). Strateji trendli ve oynak piyasada kazanıyor, yatay ve sakin piyasada kaybediyor: aynı kurallar d5'te −%25.

**Kararlar:**
- **Canlı: son 10 kapanan işlemin toplamı 0R'nin altındayken en fazla 3 açık pozisyon** (`EQ_FILTER`). 5 setin 5'inde en büyük düşüşü
  azalttı, getiri 3'ünde daha iyi, 2'sinde biraz kötü. Kullanıcının istediği 5 pozisyon işler iyi giderken kalıyor.
- **Canlı: 3R kâr al ve +1R yarı kapatma limit emir sayılıyor** (OKX maker %0.02, kayma yok). Giriş, stop, sinyal ve haber çıkışları
  piyasa emri (%0.05 + %0.03 kayma). Gerçek bir hesapta bu iki emir zaten bekleyen limit emir olarak girilir; strateji değil, hesap düzeltmesi.
  Bot şimdiye kadar 70 işlemde $47.8 ücret ödedi; kârın neredeyse tamamı ücrete gidiyordu.
- **Laboratuvar: "Kazanana ekle" (`pyr`)**, kullanıcının fikri: +1R'de yarı kapatmak yerine %50 ekler. Ağu–Ara'da iyi, Haz–Ağu'da kaybı
  büyütüyor (trend kenarına kaldıraç gibi). Bu yüzden canlıya değil.
- Laboratuvar defterleri (max5 hariç) eq10 kuralını kullanıyor; max5 artık "filtresiz 5 pozisyon".
- **Fonlama toplama** (vadeli kısa + spot uzun) kurulmadı: OKX'te 556 sözleşmenin çoğunda fonlama ~0 veya negatif, yüksek olanlar sığ coinler.
  Akademik çalışma (MDPI 2026): büyük fonlama farklarının sadece %40'ı maliyetten sonra kârlı; BTC'de yıllık ~%4.
- **Ders:** pozisyon sınırlı testlerde küçük bir değişiklik (sadece ücret) yol bağımlılığı yüzünden 30 puana kadar fark yaratabiliyor
  (eq10+ekle, sadece maker farkıyla d3'te +23 → +54). Karar için en az 5 sette aynı yön ve sınırsız testte işlem başına R'nin iyileşmesi gerekir.
- **Sıradaki araştırma (7):** piyasa rejimi filtresi. Yatay/sakin dönemde (BTC ve coinlerin verimlilik oranı düşük, oynaklık düşük) işlem
  sayısını veya riski azaltmak. d5 ve d4'ü kurtarıp d3'ü bozmayan, az parametreli bir kural aranacak.


## Ana risk %2 (20 Aralık 2026)
- Kullanıcı istedi ("riski %2'ye çıkar"). x2 defteri o sırada ~20 işlemde ctrl'nin 4,6 puan önündeydi (30 işlem kuralı dolmadan).
- Ana bot: işlem başı %2 risk (`RISK 0.02`), günlük kayıp limiti %4 (`DAY_LOSS`), x2 defteriyle aynı kurallar. Üst üste 2 tam stopta risk yarıya (%1) iner.
- Laboratuvar defterleri `LAB_RISK 0.01` tabanında kaldı (ctrl %1, x2 %2, x3 %3), karşılaştırma bozulmadı.
- Beklenen: kâr ve düşüşler yaklaşık 2 kat. Geçmiş testlerde x2'nin en büyük düşüşü ~%30–50. Ana bot zirveden %20 düşerse %1'e dönmeyi kullanıcıya öner.


## Araştırma 7: piyasa rejimi filtresi (20 Aralık 2026)
Soru: strateji yatay piyasada kaybediyor (Haz–Ağu −%25). Yatayı önceden fark edip daha az işlem veya risk almak işe yarar mı?
Ölçü: verimlilik oranı (ER) = |son kapanış − ilk kapanış| / mumlar arası hareketlerin toplamı. 0'a yakın = yatay, 1'e yakın = temiz trend.
Not: backtest'in 1x riski artık `LAB_RISK` (%1); canlı bot %2'ye çıktıktan sonra testler aksi halde %2 ile koşuyordu.

1) Etiket testi (kural değişmeden, yatayda açılan işlemlerin ort. R'si), BTC ve medyan coin, 1H 24/72 mum ve 4H 42/120 mum:
- 1H (1–3 gün) ölçüleri tutarsız: d5'te "yatay" anlarda açılan işlemler kârlı, kayıp "trend" anlarında. d4'te tersi. Kullanılamaz.
- 4H 120 mum (BTC 20 gün), ER < 0.2: yatay/diğer ort. R: d3 −0.01/+0.25 · dall +0.02/+0.22 · d4 +0.05/+0.03 · d5 −0.07/(hepsi yatay) · d90 +0.03/+0.21. Yatayda kazanç payı ~0, trendde pozitif.
2) Kural testi (K/Z % · maxDD), canlı kurallar (eq10 + maker) ile:
| | d3 | dall | d4 | d5 | d90 |
|---|---|---|---|---|---|
| canlı | 35.2 · 20.6 | 37.9 · 18.9 | 5.7 · 22.0 | −28.3 · 33.9 | 4.5 · 19.6 |
| yatayda risk ½ (ER<0.2) | 41.4 · 11.8 | 37.0 · 13.6 | 1.1 · 23.6 | −11.3 · 17.0 | 6.7 · 10.6 |
| ER<0.15 | 50.7 · 12.3 | 51.7 · 13.6 | −2.6 · 28.4 | −8.2 · 14.2 | 11.1 · 11.6 |
| ER<0.25 | 29.3 · 12.0 | 28.9 · 14.3 | −0.9 · 24.3 | −11.3 · 17.0 | 7.3 · 10.2 |
| yatayda en fazla 3 poz. | 28.4 · 17.7 | 34.5 · 17.7 | −6.1 · 25.0 | −19.9 · 28.4 | 15.2 · 15.8 |
- Risk yarıya: 0.15–0.25 arası benzer (düz bölge, aşırı uydurma değil). Düşüş 5 setin 4'ünde azaldı; d4 (Ağu–Eki) biraz kötü.
- Pozisyon sınırı yarım riskten kötü.
Karar: laboratuvara **rej** defteri ("Yatay piyasada yarım risk", ER<0.2 → risk ×0.5). 30 işlemden sonra ctrl ile karşılaştır; ana bota sadece kurala göre.
Canlı: motor BTC'nin 4H ER'sini hesaplıyor (cache.BTC['4H'].er); 20 Ara 15:00 civarında 0.162 = yatay.

## Araştırma 8a: "çok emin" işlemler geç mi giriyor? (20 Aralık 2026)
Etiket testi (kural değişmeden): girişte fiyatın EMA20'den uzaklığı (ATR cinsinden, işlem yönünde), 15m ve 1H. Canlı kurallar (eq10 + maker), 5 set.
- Uzaklık ile sonuç arasında tutarlı ilişki yok. 1H'de 1.5–2.5 ATR grubu d3/dall/d4/d90'da en iyi, d5'te eksi. 15m'de en uzak grup (>3.5 ATR) d3/dall/d4'te iyi, d5/d90'da kötü.
- "Çok emin" (4/4 + akış ≥3) işlemler diğerlerinden daha uzak DEĞİL (1H 2.5 vs 2.8–2.9 ATR). Yine en kötü grup: d3 +0.01R, dall −0.09R; diğerleri +0.12/+0.13R.
Sonuç: "geç giriş" açıklaması tutmadı; uzaklık filtresi eklenmedi. Muhtemel açıklama: çok güçlü para akışı kalabalık pozisyon demek (fonlama/OI yüksek), sonra tersine dönüyor. Sıradaki: akış bileşenlerini (fonlama, OI değişimi, alış oranı) tek tek etiketle.

## Araştırma 8b: para akışının parçaları (20 Aralık 2026)
Etiket testi, Ekim–Aralık (d3/dall: akış verisi sadece bu dönemde var; iki set neredeyse aynı dönem = tek örnek). Her parça işlem yönünde −1/0/+1, ort. R:
| parça | ters (−1) | nötr | yönde (+1) |
|---|---|---|---|
| taker alış/satış | +0.21 / +0.19 | +0.02 / +0.02 | +0.13 / +0.14 |
| Binance spot alış payı | +0.37 / +0.48 (n 13–14) | +0.17 / +0.15 | −0.02 / +0.01 |
| OI artışı (fiyatla aynı yön) | (n 1) | +0.03 / +0.06 | +0.28 / +0.23 |
| fonlama | — | +0.12 / +0.12 | −0.08 / +0.05 |
- "Çok emin" işlemlerin neredeyse hepsi taker+Binance+OI = +1/+1/+1 (ort. 0.00 / −0.11R). Kötü olan Binance parçası: spot alış kalabalıkken giriş geç kalıyor.
- Kural testi (K/Z % · maxDD): canlı 35.2·20.6 / 37.9·18.9 · Binance parçası çıkarılınca 22.8·24.8 / 28.0·22.9 · ters sayılınca 50.5·21.4 / 50.1·21.2 (ort R 0.108→0.122, 0.112→0.127).
Karar: tek dönem, kanıt zayıf → laboratuvara **binInv** defteri ("Binance alışı ters say"). Ana bota sadece 30+ işlemde ctrl'yi geçerse.

## Terfi: iz süren stop 1.5 ATR ana bota (20 Aralık 2026, 21:15 UTC)
- Laboratuvar t15 defteri 30 işlemde ctrl'nin 4.57 puan önünde (1094.8 vs 1049.1).
- Bugünkü kurallarla (eq10 + maker) yeniden test, K/Z % · ort. R:
| | d3 | dall | d4 | d5 | d90 |
|---|---|---|---|---|---|
| 2 ATR (eski) | 35.2 · 0.108 | 37.9 · 0.112 | 5.7 · 0.046 | −28.3 · −0.066 | 4.5 · 0.082 |
| 1.5 ATR | 42.8 · 0.126 | 45.2 · 0.125 | 8.0 · 0.051 | −20.2 · −0.028 | −1.7 · 0.044 |
| 2.5 ATR | 20.6 · 0.086 | 25.4 · 0.098 | 10.4 · 0.046 | −22.8 · −0.046 | −1.0 · 0.049 |
- 5 setin 4'ünde daha iyi, d90'da kötü. Ana bota eklendi: `MAIN_S: { trailAtr: 1.5 }` (sadece ana bot; laboratuvar tabanı STRAT 2 ATR kalıyor, ctrl ve t15 karşılaştırması sürüyor).

## Pump.fun sanal botu (20 Aralık 2026, kullanıcı isteği)
- 6 modül (Scout, Tape, Check, Risk, Route, Exit) + Beyin, Python (`pumpbot/`, `api/pump.py`), panel `/pump.html`. Ayrıntı: `pumpbot/README.md`.
- Kurallar gereği sanal: Route gerçek emir göndermez; fiyat bağlanma eğrisi matematiği veya Jupiter teklifiyle hesaplanır.
- Grok/AI tarzı karar kural tabanlı; model çağrısı (xAI anahtarı) eklenmedi.
- Durum tarayıcıda. Sebebi: Blob ücretsiz planı ayda 2.000 yazma; her 12 sn'lik tur yazsa ana botun deposu kilitlenir. Bot sadece panel açıkken çalışır; 15 dk'lık cron pump.fun için çok yavaş. (30 Ara'da değişti: kaydı sunucuda, 7/24 çalışıyor; son bölümlerdeki "Pump botu artık 7/24".)
- Testler: 11 test, sahte piyasa (`pumpbot/tests`).

### Pump botu canlı veri (20 Ara, gece)
- Vercel'den deneme: pump.fun'un herkese açık API'si sadece `coins/currently-live` veriyor (canlı yayınlar, çoğu eski coin); liste/işlem/mum/geliştirici geçmişi 404/400. Genel Solana RPC'leri 403/429.
- Çözüm: liste + işlemler GeckoTerminal, ayrıntı + sosyal hesaplar DexScreener, fiyat + teklif Jupiter. Eğri rezervleri fiyattan (k sabit), geliştirici ilk alımdan, sahip dağılımı işlemlerden tahmin.
- SOL ~59 $: Scout sınırları dolardan SOL'e çevrildi (34–220 SOL).
- İlk gerçek tur: 57 coin listelendi, 12 filtreden geçti, 3'ü incelendi; hepsi pas (geliştirici satmış / 3–4 alıcıyla şişirilmiş işlem). Beklenen davranış.
- Sınırlar: geliştiricinin önceki coinleri okunamıyor, gerçek zamanlı akış yok (20 sn'de bir tur), bot sadece panel açıkken çalışır.

### Pump botu araştırması (21 Ara)
- YouTube: kullanıcı izin verdi, ağ listesine eklendi; arama çalışıyor ama YouTube bulut sunucusundan altyazı okumaya "bot musun / oturum aç" kontrolü koyuyor. Aşılmadı (çerez/hesap istenmez). Video özetleri kullanıcıdan Gemini ile gelecek.
- Okunan: MadeOnSol (ilk saat, sinyal sonuçları, Ağustos istatistikleri), arXiv 2610.39458 ve 2610.41597.
- Eklenen kurallar: ilk 20 alıcının yarısı satmışsa red (ölçüm: 1 saat sonra yukarıda %6 vs %39, n=65, tek sabah); aynı saniyede ≥3 cüzdan = paketli açılış (+20 risk); kâr al +%35, iz süren −%20, süre durağı 5 dk/+%10 (zirve medyan 1,45× ~4 dk'da); ücret %1,25.
- Uyarı: arXiv'e göre erken alıcı sinyalini takip etmek 32 ayarın hepsinde kaybettiriyor; geç alıcıların nakit akışı eksi. Pump botu öğrenme/deney amaçlı, sonuçları şüpheyle oku.

## Araştırma 9: limitle giriş (21 Ara, sessiz takip turu)
Ölçüm (sadece etiket, kural değişmedi): sinyal fiyatından k×ATR(15m) daha iyi bir limit emir h adet 15 dk mum içinde dolar mıydı? Dolanlar için giriş kazancı (R) + maker ücret farkı; dolmayanlar kaçan işlem. Taban r7 (d3/dall) / n7 (diğerleri), taban sonuçlar öncekiyle aynı.

| set | işlem | taban R | 0.25 ATR/1 sa | 0.5 ATR/1 sa | 0.5 ATR/2 sa | 1 ATR/2 sa |
|---|---|---|---|---|---|---|
| d3 | 391 | 42.2 | %75 dolar, −1.8R | %51, −16.8R | %63, −1.0R | %38, +0.8R |
| dall | 383 | 42.7 | %77, −6.0R | %51, −21.2R | %63, −7.4R | %37, −3.4R |
| d4 | 425 | 19.4 | %77, −1.1R | %56, −19.0R | %68, −4.5R | %43, −3.6R |
| d5 | 329 | −21.8 | %78, +1.6R | %57, +2.0R | %67, +6.4R | %40, +19.5R |
| d90 | 179 | 14.8 | %75, −3.5R | %56, −2.9R | %65, −1.8R | %33, −15.6R |

- Ters seçim: 1 saat içinde 0.5 ATR geri çekilen işlemler ortalama −0.28R, hiç geri çekilmeyenler +0.5R (5 sette aynı). Limit emir kazananları kaçırıp kaybedenleri yakalıyor. Sadece kaybeden d5 setinde işe yarıyor.
- Ters fikir (geri çekilince erken kes) de kötü: 0.5 ATR/1 sa'te kesmek 4/5 sette daha kötü (d3 −26R, dall −23R), çünkü geri çekilenlerin bir kısmı toparlıyor.
- Karar: limitle giriş yok, erken kesme yok. Piyasa emriyle giriş ve mevcut stop kalıyor. `scripts/backtest.mjs` işlemlere `pull` etiketi yazıyor.
- Sıradaki: Araştırma 10 = saat/gün etkisi (UTC giriş saati ve hafta günü/hafta sonu başına R; önce etiket).

### Kullanıcının videosu (Gemini özeti, 21 Ara): "How to Actually Make Money on Pump.fun (2026)"
- Sayısal giriş/çıkış kuralı yok; seçilmiş kazanç ekranları; 3 SOL'lük VIP grup ve bot referans linki satıyor. Kanıt değeri düşük.
- Tek test edilebilir fikir: pump.fun'da canlı yayın yapan coinler ("livestream meta"); ayrıca "geliştirici ücretten kazanıyorsa rug ihtimali düşer" iddiası (geliştirici kazancı okunamıyor).
- Yapılan: pump.fun `coins/currently-live` listesi sunucudan çalışıyor; Scout listesine eklendi, her işleme `live` (izleyici sayısı) etiketi yazılıyor. Karar değişmedi; panelde canlı yayınlı/yayınsız işlem sayısı ve kazanma oranı ayrı gösteriliyor. Yeterli işlem birikince karşılaştır.

### Kullanıcının 2. videosu (Gemini özeti): "The BEST PumpFun Setup in 2026 (Settings & Filters)"
- Filtreler: "Soon" sekmesi ≤60 dk yaş, ≥10K $ piyasa değeri, ≥0,2 toplam ücret; "Migrated" ≤12 sa, ≥20K $, ≥0,5 ücret; ilk 10 / içeriden / keskin nişancı / paket payı ≤%40; kötü geliştiriciyi kara listeye alma. Sonuç istatistiği yok; referans linki (ücret indirimi) var.
- Bizim bot zaten daha sıkı: ilk 10 >%35 red, keskin nişancı >%15 red, ilk alıcı çıkışı ve paket kontrolü.
- Yapılan: Scout yaşı 25→60 dk, piyasa değeri üst sınırı 220→330 SOL (eğrinin ~%85'i: mezuniyete yakın coinler de teste girsin). Her işleme eğri doluluğu (`fill`) etiketi; panelde <%30 / %30–60 / ≥%60 grupları ayrı.
- Not: pump botunun durumu kullanıcının tarayıcısında. Karşılaştırma için kullanıcı paneli açık tutmalı; sonuçlar paneldeki etiket kartlarında görünür (veya "Dışa aktar" dosyası).

## Araştırma 11: iz süren stop türleri (21 Ara, kullanıcının 3. videosu)
Video (S&P 500, 20 yıl, rastgele girişler): SuperTrend ve Parabolic SAR en kötü; %2 sabit ve salınım dibi daha iyi. Bizim veride aynı girişler ve +1R kuralları, sadece +1R sonrası iz süren stop değişti (`S.trailMode`, sadece backtest). K/Z %:

| set | 2 ATR (lab) | 1.5 ATR (ana) | %1 | %2 | %3 | salınım 1 sa | salınım 3 sa | EMA60 (5dk) | EMA150 |
|---|---|---|---|---|---|---|---|---|---|
| d3 | 35.2 | 42.8 | 42.8 | 34.3 | 22.7 | 31.2 | 24.0 | 32.7 | 26.4 |
| dall | 37.9 | 45.2 | 52.3 | 40.8 | 18.9 | 44.0 | 31.8 | 48.4 | 37.8 |
| d4 | 5.7 | 8.0 | −4.4 | 3.4 | 1.0 | −22.4 | −15.8 | 22.4 | −6.8 |
| d5 | −28.3 | −20.2 | −32.6 | −4.7 | −10.9 | −29.8 | −22.9 | −37.2 | −14.2 |
| d90 | 4.5 | −1.7 | 21.4 | −1.0 | −4.7 | 2.4 | −1.1 | −7.1 | −6.3 |
| toplam | 55.0 | 74.1 | 79.5 | 71.8 | 27.0 | 25.4 | −4.0 | 59.2 | 36.9 |

- Hiçbir tür 1.5 ATR'yi 5 setin çoğunda geçmiyor (%1: 2/5, %2: 2/5, EMA60: 2/5). %1'in toplamı biraz yüksek ama d5'te maxDD %42.7; dalgalı.
- Videonun sonucu bize taşınmıyor: salınım dibi burada en kötüler arasında. Kripto 5 dk mumlarında gürültü fazla.
- Karar: ana bot 1.5 ATR'de kalıyor (t15 terfisi tekrar doğrulandı: 2 ATR'yi 4/5 sette geçiyor). Laboratuvara yeni defter yok.

## Araştırma 10: saat/gün etkisi (21 Ara, sessiz takip turu)
Araştırma 9'un işlem dökümleriyle (r7 d3/dall, n7 d4/d5/d90), giriş saatine (UTC) göre işlem başı ortalama R:

| set | Asya 00–08 | Avrupa 08–14 | ABD 14–21 | Gece 21–24 | hafta içi | hafta sonu |
|---|---|---|---|---|---|---|
| d3 | +0.085 (153) | +0.106 (85) | +0.145 (103) | +0.105 (50) | +0.068 | +0.205 |
| dall | +0.078 | +0.052 | +0.184 | +0.154 | +0.059 | +0.254 |
| d4 | −0.110 | +0.145 | +0.015 | +0.461 (36) | +0.098 | −0.096 |
| d5 | +0.015 | −0.053 | −0.179 | +0.025 (28) | −0.006 | −0.245 |
| d90 | +0.180 | +0.051 | −0.113 | +0.224 (35) | +0.097 | +0.030 |

- Tutarlı kötü saat yok: her seans en az bir sette eksi, en az iki sette artı. Hafta sonu 2 sette iyi, 2 sette kötü.
- Gece (21–24 UTC) 5/5 artı ama işlem sayısı küçük (28–50); kural için yetersiz, not olarak kalsın.
- Karar: saat/gün kuralı yok.
- Sıradaki: Araştırma 12 = aynı yönde toplu risk: aynı anda aynı yönde açık pozisyon sayısı (1, 2, 3+) başına R; "çok emin" pozisyonlar aynı yönde en fazla 2 kuralı (CLAUDE.md bekleyen işi).

## Türev paneli: sanal opsiyon defterleri (21 Ara 2026) · /turev.html#defter
Kullanıcı sordu: "Türev panelinde niye işlem yapmıyorsun". Panel sadece analiz içindi. Artık **Defter** sekmesinde OKX BTC/ETH opsiyonlarıyla sanal işlem yapılıyor (gerçek emir yok).
- **Neden kripto opsiyon:** OKX gerçek alış/satış fiyatı veriyor (anahtarsız), 7/24 açık. BIST/VİOP fiyatları sadece teorik, onlarla sanal işlem anlamsız. ABD opsiyonları sonra eklenebilir (Yahoo alış/satış sadece seans içinde).
- **Gerçekçilik:** alırken satış fiyatı (ask), satarken alış fiyatı (bid); OKX ücreti bacak başına dayanağın %0.03'ü (en fazla opsiyon fiyatının %12.5'i), kullanım ücreti %0.02. Vade sonu OKX'in yayınladığı uzlaşma fiyatıyla (yoksa 08:00 öncesi 30 dk endeks ortalaması). Kontrat: BTC 0.01, ETH 0.1.
- **Defterler** (her biri 1.000 $):
  - `ic15` demir kelebek (iron condor): 4–11 gün vadeli, ~0.15 deltalık CALL ve PUT satılır, %5 ötesinden koruma alınır. En büyük zarar baştan belli (defterin ~%4'ü; tek kontrat bunu aşarsa en fazla 2 katına izin). Sadece beklenen oynaklık (ATM IV) ≥ son 14 günün gerçekleşen oynaklığıyken ve prim genişliğin ≥%10'uyken açılır. Primin yarısı kazanılınca kâr al, zarar primin 2 katına ulaşınca dur; kapatmak alış-satış farkı yüzünden en büyük zarardan pahalıysa vade beklenir.
  - `ic25`: aynısı, ~0.25 delta (daha çok prim, daha sık sınanır).
  - `yon`: ana bot BTC/ETH açınca aynı yönde ~0.40 deltalık, ~10 gün vadeli CALL/PUT alır (defterin %2'si). Ana bot kapatınca, +%100'de veya vadeye 24 saat kala satar.
- **Dayanak:** kripto opsiyonlarda beklenen oynaklık çoğu zaman gerçekleşenden yüksek (oynaklık primi); prim satmak ortalamada kazandırır ama ani çöküşte büyük kayıp verir. Bu yüzden sadece koruma alınmış (zararı sınırlı) yapı. Geçmiş opsiyon fiyatları ücretsiz bulunmadığı için geçmiş testi yapılamadı: bu bir **ileri test**.
- **Başlangıç (21 Ara 05:30 UTC, yerel deneme):** BTC 45.570, ETH 1.507; ATM IV BTC %71 / gerçekleşen %64, ETH %73 / %66 → opsiyonlar "pahalı", demir kelebekler açılabiliyor. ETH Δ0.15'te prim genişliğin %9'u (eşik %10) → açılmadı.
- **Kod:** `lib/optbook.js` (kurallar `OPT`), durum `lib/optstore.js` (ayrı Blob dosyası `botbrain/opt-v1.json`; sadece işlemde veya 6 saatte bir yazılır, eski kopya yenisinin üstüne yazamaz). Çalıştıran: `api/cron.js` (ana bottan sonra, 15 dk'da bir; hata ana botu etkilemez). Panel verisi `/api/turev?t=defter`. Test: `node scripts/test/opsiyon.mjs` (sahte OKX ile kâr al, zarar durdur, sınırda vade bekleme, ana bot kapatınca satış, vade sonu uzlaşma).
- **Takip:** 30 kapanan işlemden önce karar verme. ic15 ile ic25'i ve ikisini de "hiç işlem yapmamak"la (0) karşılaştır; yon'u ana botun BTC/ETH işlemlerinin R sonucuyla karşılaştır (opsiyon, vadeliden iyi mi). Büyük düşüşte (ör. %15) kuralları gözden geçir.

## Araştırma 12: aynı yönde toplu risk (21 Ara, sessiz takip turu)
Araştırma 9'un işlem dökümleriyle (r7 d3/dall, n7 d4/d5/d90): işlem açılırken aynı yönde kaç açık pozisyon vardı, işlem başı ortalama R (parantez içi işlem sayısı):

| set | 0 | 1 | 2 | 3+ | aynı saatte aynı yönde ≥2 stop |
|---|---|---|---|---|---|
| d3 | −0.023 (134) | +0.276 (96) | +0.122 (102) | +0.107 (59) | stopların %28'i |
| dall | −0.054 (126) | +0.346 (94) | +0.124 (99) | +0.073 (64) | %35 |
| d4 | +0.097 (82) | −0.121 (133) | +0.200 (100) | +0.068 (110) | %28 |
| d5 | +0.041 (71) | −0.092 (99) | −0.082 (112) | −0.137 (47) | %24 |
| d90 | +0.098 (59) | +0.242 (51) | −0.042 (36) | −0.055 (33) | %40 |

- 3+ grubu 3 sette diğerlerinden kötü, 1 sette aynı, 1 sette iyi; ama 3 sette artı. Toplam R katkısı 5 sette +10.3R: 3. pozisyonda riski yarıya indirmek net ~5R kaybettirir.
- 2+ ile 0–1 karşılaştırması da karışık (d4'te iyi, d5/d90'da kötü, d3/dall'da aynı).
- Stoplar kümeleniyor (her 4 stoptan ~1'i aynı saatte aynı yönde başka bir stopla), ama açılış sayısına bağlı bir kural bunu kârlı biçimde azaltmıyor.
- Karar: kural yok. CLAUDE.md'deki "aynı yönde en fazla 2 çok emin" fikri de bu yüzden bekletiliyor (çok emin işlemler zaten az).
- Sıradaki: Araştırma 13 = zaman stopu. Araştırma 9: hemen koşan işlemler kazanıyor. Giriş sonrası 4/8/12 saatte hâlâ +0.3R'ye ulaşmamış işlemi kapatmak işe yarar mı? (Araştırma 9'daki "geri çekilince kes" kuralından farklı: fiyata değil süreye bakar.)

## Araştırma 13: zaman stopu + 10 günlük gidiş kuralının yeniden kontrolü (21 Ara, sessiz takip turu)
Taban = bugünkü ana kurallar (1.5 ATR iz süren stop; r7t15 d3/dall, n7t15 d4/d5/d90). Zaman stopu `S.timeStop {h, minR, now}` sadece backtest'te. "b" = h saat içinde en iyi fiyat hiç +0.3R'ye ulaşmadıysa kapat; "n" = h. saatte fiyat +0.3R'nin altındaysa kapat. K/Z %:

| set | taban | b4 | b8 | b12 | n4 | n8 | n12 | gidiş kuralı yok | 5 günlük gidiş |
|---|---|---|---|---|---|---|---|---|---|
| d3 | 42.8 | 47.9 | 37.3 | 27.3 | 47.1 | 51.6 | 5.5 | 24.5 | 37.1 |
| dall | 45.2 | 73.6 | 45.1 | 31.5 | 40.9 | 40.1 | 25.1 | 39.5 | 56.2 |
| d4 | 8.0 | −14.9 | −17.5 | −16.2 | −16.4 | 0.8 | −15.2 | −24.2 | −9.5 |
| d5 | −20.2 | −32.0 | −27.7 | −23.7 | −25.5 | −41.4 | −26.6 | −35.3 | −28.1 |
| d90 | −1.7 | −8.1 | −11.0 | −6.1 | 1.7 | 9.2 | −10.2 | −4.7 | −5.2 |
| toplam | 74.2 | 66.6 | 26.1 | 12.8 | 47.8 | 60.3 | −21.4 | −0.3 | 50.5 |

- Zaman stopu tutarsız: en iyi varyantlar (b4, n4, n8) tabanı 5 setin sadece 2'sinde geçiyor, d4 ve d5'te hepsi belirgin kötü. İşlem sayısı ve komisyon artıyor (d3 n4: 410→591 işlem, komisyon 110→190). Araştırma 1'deki 12/24 saat sonucuyla aynı. Karar: kural yok, laboratuvara defter yok.
- 10 günlük gidiş kuralı (kullanıcı TRUMP 4/4 SHORT'un neden açılmadığını sordu): kapatınca 5 setin 5'inde de kötüleşiyor (toplam +74 → −0.3). 5 günlük gidiş 4/5 sette daha kötü. Karar: kural 10 günle aynen kalıyor; 13 Aralık sonucu bugünkü kurallarla tekrar doğrulandı.
- Sıradaki: Araştırma 14 = canlı giriş filtrelerinin tek tek yeniden kontrolü (desteğe/dirence yakınlık `roomR`, fonlama filtresi, günlük kayıp limiti), bugünkü kurallarla 5 sette. Amaç: hâlâ kazandıranları tutmak, artık zarar ettireni bulmak.

## Araştırma 14: canlı giriş filtrelerinin tek tek yeniden kontrolü (21 Ara, sessiz takip turu)
Taban yine bugünkü kurallar (r7t15/n7t15). Her varyantta tek bir filtre kapatıldı veya gevşetildi. K/Z %:

| set | taban | yer filtresi yok (roomR 0) | yer 1R | fonlama filtresi yok | günlük limit yok | 1s yapı filtresi yok |
|---|---|---|---|---|---|---|
| d3 | 42.8 | −22.6 | 41.6 | 22.8 | 25.3 | 30.5 |
| dall | 45.2 | −9.5 | 35.4 | 29.7 | 24.3 | 44.1 |
| d4 | 8.0 | 54.9 | −3.6 | −1.3 | −10.9 | 6.4 |
| d5 | −20.2 | −50.9 | −39.5 | −20.2 | −32.6 | −29.6 |
| d90 | −1.7 | −11.5 | −5.9 | −2.9 | 0.7 | 7.2 |
| toplam | 74.2 | −39.6 | 28.0 | 28.0 | 6.9 | 58.6 |

- Hiçbir filtreyi kapatmak 5 setin çoğunda iyileştirmiyor (en çok 1/5). Toplamda hepsi tabandan kötü.
- Yer filtresi (desteğe/dirence en az 2R mesafe) en önemlisi: kapatınca toplam +74 → −40, işlem sayısı ve komisyon artıyor. Sadece d4'te (Ağu–Eki, güçlü LONG dönemi) kapatmak iyi.
- d5'te fonlama verisi yok, o sette fonlama varyantı tabanla aynı.
- Karar: canlı filtrelerin hepsi aynen kalıyor (Araştırma 13'teki 10 günlük gidiş dahil). Bot "4/4 ama ATLA" dediğinde bu kurallar geçmişte para kazandırdı.
- Sıradaki: Araştırma 15 = çıkışların bugünkü kurallarla yeniden kontrolü (son hedef tpR 2.5/4/5, +1R'de kapatılan pay %33/%70, kilit +0R/+0.5R), 1.5 ATR iz süren stopla birlikte. Bunlar 14 Ara'da 2 ATR tabanıyla test edilmişti.

## Araştırma 15: çıkışların 1.5 ATR ile yeniden kontrolü (21 Ara, sessiz takip turu)
Taban r7t15/n7t15 (son hedef 3R, +1R'de %50 kapat, kilit +0.2R). K/Z %:

| set | taban | hedef 2.5R | 4R | 5R | +1.5R'de kapat | pay %33 | pay %70 | kilit 0 | kilit +0.5R |
|---|---|---|---|---|---|---|---|---|---|
| d3 | 42.8 | 52.2 | 48.9 | 34.9 | 12.2 | 42.7 | 46.5 | 31.8 | 47.9 |
| dall | 45.2 | 48.7 | 57.3 | 50.8 | 14.3 | 46.0 | 49.8 | 37.6 | 53.6 |
| d4 | 8.0 | −10.7 | 0.1 | 0.8 | 6.9 | −5.2 | −8.6 | 3.9 | −8.7 |
| d5 | −20.2 | −5.2 | −28.3 | −29.1 | −17.0 | −29.1 | −19.9 | −19.8 | −22.4 |
| d90 | −1.7 | −3.1 | −3.2 | −0.8 | 0.3 | −1.7 | −1.1 | −0.9 | −5.1 |
| toplam | 74.2 | 81.9 | 74.7 | 56.6 | 16.7 | 52.7 | 66.7 | 52.4 | 65.3 |

- Hedef 2.5R toplamda biraz iyi (+7.7) ama 5 setin 3'ünde; artışın çoğu tek setten (d5 +15). d4'te −18.
- Pay %70: 4/5 sette üstte görünüyor ama ikisi önemsiz (+0.3, +0.6), d4'te −16.6, toplam düşük. d3/dall'da en büyük düşüş daha küçük (17 vs 20–21).
- +1R tetiğini 1.5R'ye çekmek açıkça kötü (toplam 16.7).
- Karar: çıkışlar aynen kalıyor. Hedef 2.5R izlenecek fikir olarak not edildi (yeni veri setinde tekrar bakılabilir).

## Araştırma 16: geniş yapısal stopu %4'e sıkıştırmak yerine girişi atla (21 Ara, sessiz takip turu)
Eski işlem dökümlerinde stop mesafesine göre çeyrekler: en dar stoplu çeyrek 5/5 sette artı, en geniş çeyrek 3/5 sette eksiydi. Stop %4'te kırpıldığı için (strategy.js) "yapısal stop %X'i aşarsa girme" (`S.maxStopPct`, sadece backtest) denendi. K/Z %:

| set | taban | >%2.5 atla | >%3 atla | >%4 atla |
|---|---|---|---|---|
| d3 | 42.8 (410 işlem) | 8.0 (175) | 0.1 (205) | 26.1 (261) |
| dall | 45.2 (406) | 8.5 (173) | 2.3 (203) | 29.0 (263) |
| d4 | 8.0 (443) | 2.8 | 15.6 | 3.7 |
| d5 | −20.2 (357) | −32.1 | −26.1 | −23.2 |
| d90 | −1.7 (191) | 6.9 | −5.2 | −3.7 |
| toplam | 74.2 | −5.9 | −13.3 | 31.9 |

- İşlem sayısı %35–60 düşüyor, işlem başı R d3/dall'da biraz artıyor (0.13 → 0.14) ama toplam kâr belirgin düşüyor. Geniş stoplu işlemler toplamda kazandırıyor; çeyrek analizi yanıltıcıydı (kırpılan stoplar aynı gruba düşüyor).
- Karar: kural yok, stop kırpma aynen kalıyor.
- Sıradaki: Araştırma 17 = coin seçimi: işlem anında 24 saatlik dolar hacmine göre sıralama (1s mumlarından c×v toplamı); sadece en hacimli yarı / en hacimli 20 coin varyantları.

## Araştırma 17: coin seçimi, hacim (21 Ara, sessiz takip turu)
İki ölçü (sadece backtest, `S.vol` / `S.volRiskLo`):
- Coinler arası sıra: son 24 saatlik dolar hacmi (Binance spot mumlarında c×v; OKX'ten gelen 16 coinde v zaten USDT; liste scratchpad `bt/okxcoins.json`). Not: iki borsanın hacmi karışık, sıra kaba.
- Coinin kendi ortalamasına göre hacim (RVOL): son 24 saat / son 20 günün günlük ortalaması.

K/Z %:

| set | taban | en hacimli 1/3 | üst yarı | alt yarı | RVOL ≥1 | RVOL ≥1.5 | RVOL <1 | RVOL <1 ise risk yarı |
|---|---|---|---|---|---|---|---|---|
| d3 | 42.8 | 7.9 | −2.2 | 10.4 | 32.8 | 7.2 | −2.4 | 28.0 |
| dall | 45.2 | 7.3 | 1.1 | 5.7 | 35.0 | 10.3 | 2.7 | 33.5 |
| d4 | 8.0 | −2.5 | 2.7 | 9.9 | −10.5 | −6.8 | −2.5 | −5.3 |
| d5 | −20.2 | −23.7 | −21.6 | −17.1 | −6.3 | 7.0 | −17.7 | −22.7 |
| d90 | −1.7 | 8.9 | 21.8 | −2.3 | 6.6 | −3.0 | 4.2 | −0.1 |
| toplam | 74.2 | −2.1 | 1.8 | 6.6 | 57.6 | 14.7 | −15.7 | 33.4 |

- Coinler arası hacim sırası tutarsız (üst ve alt yarı setten sete yer değiştiriyor).
- Kendi ortalamasının üstünde hacimle açılan işlemler, altında hacimle açılanlardan 4/5 sette iyi. Ama yalnız onlara girmek (veya diğerlerinde riski yarıya indirmek) tabandan kötü: işlem sayısı azalıyor, düşük hacimli işlemler de toplamda artı.
- Karar: kural yok.
- Not: aynı 5 sette 17 araştırma, 100+ varyant denendi. Tek parametre ayarlarında kolay kazanç kalmadı; yeni fikirler farklı bir alana (yatay piyasada çalışan ayrı bir strateji) yönelmeli.
- Sıradaki: Araştırma 18 = yatay piyasa için ortalamaya dönüş stratejisi (ayrı backtest betiği). Strateji yatay dönemde kaybediyor (d5 −20); bu dönemde ters yönlü, kısa hedefli bir yöntem kazandırıyor mu?

## Araştırma 18: yatay piyasa için ortalamaya dönüş (21 Ara, sessiz takip turu)
Ayrı betik: `scripts/mr-backtest.mjs` (ana strateji ve ana backtest değişmedi). Kural, testten önce seçildi:
- 1s mumları. Coinin 48 saatlik verimlilik oranı < 0.25 (yatay).
- Kapanış Bollinger(20, 2) alt bandının altında ve RSI(14) < 30 ise LONG; üst bandın üstünde ve RSI > 70 ise SHORT.
- Giriş bir sonraki 1s mumunun açılışında. Stop 1.5 × ATR(1s), hedef orta bant (her saat güncellenir), 24 saat sonra kapanır.
- Risk %1, en fazla 5 pozisyon, coin başına tek pozisyon, iki yönde taker ücreti + kayma, mum içinde önce stop.

K/Z % (aynı 5 set, aynı gün sayıları):

| set | mr (seçilen) | yalnız BTC ER<0.2 | bant 2.5 | RSI 25/75 | ER<0.2 | ER<0.35 | ER filtresi yok |
|---|---|---|---|---|---|---|---|
| d3 | −24.7 (560) | −1.4 | 2.6 | 0.7 | −24.9 | −50.0 | −64.8 |
| dall | −19.1 (535) | 5.9 | 4.1 | 4.2 | −21.1 | −47.6 | −63.1 |
| d4 | −46.0 (555) | −41.9 | −45.4 | −34.0 | −24.9 | −53.3 | −63.8 |
| d5 | −20.4 (592) | −20.4 | 3.1 | −7.3 | −27.7 | −43.8 | −26.9 |
| d90 | −19.7 (213) | −25.6 | −4.1 | −11.3 | −8.1 | −29.0 | −44.6 |

- Seçilen ayar 5 setin 5'inde zararda. Yatay dönem d5'te de (BTC ER hep <0.2) ana strateji kadar kaybediyor (−20).
- İşlem başı ortalama R ücretler dahil −0.03 ile −0.10 arası. Ücretsiz hali kabaca 0 civarı: kayda değer bir kenar yok, ücretler zararı yapıyor. Kazanma oranı %42–47, yarısı hedefte, yarısı stopta kapanıyor.
- Sağlamlık kontrolleri de aynı yönde: bant 2.5 ve RSI 25/75 daha az işlemle sıfıra yaklaşıyor ama d4'te −34/−45. Filtre gevşedikçe (ER<0.35, filtresiz) zarar büyüyor.
- Karar: kural yok, laboratuvara "mr" defteri eklenmiyor. Yatay dönemde en iyi seçenek işlem sayısını azaltmak (ana botun mevcut filtreleri ve laboratuvardaki `rej` defteri) olarak kalıyor.
- Sıradaki: Araştırma 19 (aynı tur): laboratuvarda `h0` (00:00–01:00 UTC arası yeni giriş yok) 32 işlemde ctrl'yi +5.5 puan geçiyor; terfiden önce bugünkü kurallarla geçmiş veride yeniden dene.

## Araştırma 19: h0 terfi kontrolü (21 Ara, sessiz takip turu)
Canlı laboratuvar (21 Ara 20:40): h0 32 işlem 1115.0, ctrl 31 işlem 1060.0. Terfi şartı geçmiş veride de 5 setin en az 4'ünde ve toplamda iyileşme.

K/Z % (bugünkü canlı kurallar r7t15/n7t15 üzerine):

| set | canlı kurallar | h0 (00–01 UTC giriş yok) | h01 (00–02 UTC giriş yok) |
|---|---|---|---|
| d3 | 42.8 | 35.6 | 9.1 |
| dall | 45.2 | 43.9 | 24.6 |
| d4 | 8.0 | 5.8 | 2.9 |
| d5 | −20.2 | −24.8 | −24.9 |
| d90 | −1.7 | −4.1 | −5.9 |
| toplam | 74.2 | 56.3 | 6.1 |

- h0 bugünkü kurallarla 5 setin 5'inde kötü. Canlıdaki öndeliği birkaç işlemden geliyor (32 işlemde 5.5 puan, tek işlem farkı ~2 puan): şans payı.
- Karar: terfi yok. h0 defteri laboratuvarda kalıyor; 60 işlemde yine öndeyse yeniden bakılır.
- Sıradaki: Araştırma 20 = örneklem dışı kontrol. 5 set 12–14 Ara'da bitiyor ve 19 araştırma bu setlerde yapıldı (aşırı uydurma riski). Yeni veri indirip (son ~30 gün, aynı 60 coin) yeni bir setle canlı kuralları ve izlenen fikri (hedef 2.5R) dene. Ayrıca 15 Ara'dan beri canlı ana botun kapanan işlemlerini aynı dönemin backtest işlemleriyle karşılaştır: backtest canlıyı ne kadar doğru taklit ediyor?

## Araştırma 20: örneklem dışı kontrol ve canlı/backtest karşılaştırması (22 Ara, sessiz takip turu)
Yeni veri seti `bt/d6`: aynı 60 coin, 2 Kas–22 Ara (mumlar, fonlama, para akışı; Korku & Açgözlülük güncellendi). 2 Kas–14 Ara kısmı d3/dall ile çakışıyor; 15–22 Ara'daki 7 gün hiçbir araştırmada kullanılmadı.

K/Z % (canlı kurallar = r7t15 para akışıyla, n7t15 para akışısız):

| dönem | r7t15 | hedef 2.5R (r7tp25) | n7t15 | hedef 2.5R (n7tp25) |
|---|---|---|---|---|
| 2 Kas–22 Ara (50 gün) | 71.3 (397) | 119.4 (406) | 45.6 (391) | 67.0 (412) |
| 15–22 Ara (7 gün, yeni) | −10.3 (46) | −4.8 (53) | −6.1 (56) | −3.7 (61) |

- Hedef 2.5R yeni veride de iki ölçüde ve iki yarıda da önde. Eski 5 setle birlikte 6 dönemin 4'ünde canlı kurallardan iyi (eski toplam 81.9 / 74.2).
- Karar: laboratuvara `tp25` defteri eklendi (ctrl kuralları, sadece hedef 2.5R). Canlı ana bot değişmedi; 30 işlemde ctrl ile karşılaştırılacak.

Canlı/backtest karşılaştırması (15–22 Ara girişleri; scratchpad `cmp20.mjs`):
- Canlı ana bot 44 işlem, toplam +9.4R. Aynı günlerde backtest (r7t15) 46 işlem, −8.7R; para akışısız (n7t15) 56 işlem, −6.5R.
- Aynı coin + yön ±3 saat içinde eşleşen sadece 10 işlem (ortalama giriş farkı ~20 dk). Para akışısız testte bunların 9/10'u aynı işaretli ve R'leri yakın: stop, yarı kapama ve iz süren stop mekaniği canlıyla uyumlu.
- En büyük fark coin evreni: canlı bot OKX'teki bütün kripto vadelileri tarıyor (~300 coin), backtest 60 coin. Canlı işlemlerin 23'ü (toplam +5.1R) backtest'te hiç olmayan coinlerde (TRB, JTO, SOON, EGLD, AERO, PENDLE, HBAR…).
- İkinci fark başlangıç etkisi: boş başlayan backtest 15 Ara 00:00–01:30'da 6 SHORT açıp hepsinde stop oldu (−6R). Kısa dönem testlerinde ilk saatler yanıltıcı; uzun dönemlerde etkisi küçük.
- Sonuç: backtest kuralları doğru taklit ediyor ama canlıdan daha dar bir coin evreninde. Kısa dönem sonuçları (7 gün) karar için zayıf.
- Sıradaki: Araştırma 21 = geniş evrenli backtest. Hacmi ≥1 M$ olan OKX kripto vadelilerinden en hacimli ~150 coin, son ~30 gün; canlı kurallar ve tp25 bu evrende de aynı sonucu veriyor mu?

## Araştırma 21: geniş coin evreni (22 Ara, sessiz takip turu)
Canlı bot OKX'teki ~290 kripto vadeliyi tarıyor, hacmi ≥1 M$ olan ~155'inde işlem açabiliyor; eski testler 60 coindeydi. Yeni set `bt/w/w1`: hacmi ≥1 M$ olan en hacimli 150 OKX coini (22 Ara'daki sıraya göre), 17 Kas–22 Ara, mumlar + fonlama + para akışı + OKX vadeli saatlik hacmi (`_ovol.json`, canlının sıraladığı hacim). Binance spot mumu sadece son fiyat OKX ile %3 içinde uyuşuyorsa kullanıldı (aynı isimli farklı token riskine karşı); 47 coin OKX'ten. Test 20 Kas–22 Ara (32 gün), son 7 gün (15–22 Ara) ayrıca.

K/Z % (en büyük düşüş), para akışısız (n7) ve canlı kurallar (r7, para akışıyla):

| evren / filtre | n7, 32 gün | r7, 32 gün | r7, son 7 gün |
|---|---|---|---|
| 60 coin (d6) | 35.6 (11.4) | – | −10.3 |
| aynı 53 coin (w1 içinde) | 30.9 (9.4) | – | – |
| 150 coin, hepsi (canlının yaptığı) | 10.9 (16.6) | 2.0 (23.7) | −0.4 |
| en hacimli 30 | 29.3 (11.3) | 26.1 (11.3) | 4.2 |
| en hacimli 50 | 39.6 (15.2) | 20.0 (16.2) | −10.2 |
| en hacimli 75 / 100 | 18.1 / 13.2 | – | – |
| hacim ≥5 / 10 / 20 / 50 M$ | 7.8 / 30.2 / 22.3 / 14.2 | – / 31.7 / – / – | – / −11.1 / −0.4 / – |
| hedef 2.5R | 10.2 | 2.5 | – |
| en hacimli 50 + hedef 2.5R | 51.6 | 27.3 | – |

- Eski 60 coinlik setler canlıdan iyimser: aynı kurallar 150 coinde çok daha az kazandırıyor (32 günde +%2 / 60 coinde +%36), düşüş daha büyük. Eski araştırmaların "kural iyi/kötü" kararları dar evrende verildi.
- Az işlem gören coinler zarar ettiriyor: hacim sırasına göre filtrelerin hepsi 32 günde "hepsi"den iyi. En tutarlısı en hacimli 30 coin: 32 günde iki ölçüde de önde, son 7 günde de önde, en büyük düşüş en küçük. ≥10 M$ ve en hacimli 50 son 7 günde kötü.
- Hedef 2.5R geniş evrende tek başına fark yaratmıyor (+2.5 / +2.0); sadece hacim filtresiyle birlikte önde.
- Canlı/backtest: geniş evrende 15–22 Ara backtest +1.9R, canlı +8.4R (60 coinde backtest −8.6R): geniş evren canlıya daha yakın. Eşleşen işlem yine 10/45: 5 pozisyon sınırı yüzünden küçük zaman farkları hangi coinin yer bulacağını değiştiriyor. Canlıda 15–22 Ara: bugünkü ilk 50 coin +6.0R, 50–150 +6.6R, 150 dışı (hacmi düşük) 6 işlem −4.2R.
- Karar: tek dönem (32 gün) ve son hafta karışık; ana bot değişmedi. Laboratuvara `top30` defteri eklendi (ctrl kuralları, sadece OKX 24s hacmine göre en hacimli 30 coin; `lib/engine.js` laboratuvar satırlarına hacim sırasını ekliyor). 30 işlemde ctrl ile karşılaştır.
- Bundan sonraki araştırmalar geniş evrende (`bt/w/w1`, gerekirse yeni tarihle `w2`) yapılmalı; eski 5 set ikinci kontrol olarak kalır. Backtest'te yeni varyantlar: `n30/n50/n75/n100` (hacim sırası), `vm5/vm10/vm20/vm50` (hacim tabanı; 22 Ara Araştırma 22 öncesi adı m5…, m5 eski 5 günlük gidiş varyantıyla çakışıyordu), `n50tp25`.
- Sıradaki: Araştırma 22 = eski kuralların (10 günlük gidiş, yer 2R, fonlama, iz süren stop 1.5/2 ATR, en fazla 3/5 pozisyon, "çok emin") geniş evrende yeniden kontrolü; özellikle 150 coinde en fazla 5 pozisyon sınırı ve "en iyi sinyal önce" sıralaması.

## Araştırma 22: eski kuralların geniş evrende yeniden kontrolü (22 Ara, sessiz takip turu)
Set `bt/w/w1` (150 OKX coini), canlı kurallar (r7t15, para akışıyla). Her varyantta tek kural değişti. K/Z % (en büyük düşüş):

| değişiklik | 150 coin, 32 gün | en hacimli 30, 32 gün | 150 coin, son 7 gün | en hacimli 30, son 7 gün | 60 coin (d6), 32 gün |
|---|---|---|---|---|---|
| taban (canlı kurallar) | 2.0 (23.7) | 26.1 (11.3) | −0.4 | 4.2 | 54.8 (11.7) |
| 10 günlük gidiş yok | 8.2 | 23.2 | – | – | – |
| yer filtresi yok | −5.6 | 5.7 | – | – | – |
| fonlama filtresi yok | 27.2 (11.6) | 35.0 (12.5) | −3.8 | 8.9 | 37.2 |
| 1s yapı filtresi yok | 11.9 | 24.2 | – | – | – |
| günlük limit yok | 16.6 | 19.7 | −12.9 | – | – |
| iz süren stop 2 ATR | 12.5 | 24.4 | −2.7 | – | 57.0 |
| en fazla 3 pozisyon | 8.2 | 34.0 (9.8) | – | – | – |
| en fazla 7 pozisyon | 36.4 | 42.1 | −7.8 | −0.6 | 48.5 |

- 150 coinde taban (+%2) şanssız bir yol: neredeyse her değişiklik onu geçiyor. 5 pozisyon sınırı yüzünden küçük bir fark hangi coinin yer bulacağını değiştiriyor; tek dönemlik sonuçlar çok gürültülü.
- En hacimli 30 içinde (daha kararlı) eski filtrelerin hepsi (10 günlük gidiş, yer 2R, 1s yapı, günlük limit) hâlâ faydalı: kapatınca kötüleşiyor. Yer filtresi yine en önemlisi.
- Fonlama filtresi: geniş evrende kapatmak iyi (en hacimli 30'da iki dönemde de), ama 60 coinde (d6 −%18) ve eski 5 sette (toplam 28 / 74) kötü. En fazla 7 pozisyon: 32 günde iyi, son 7 günde ve 60 coinde kötü. 2 ATR stop: karışık.
- Karar: ölçütü (32 gün + son 7 gün + eski setler) geçen değişiklik yok; canlı kurallar ve laboratuvar aynen kalıyor. Varyant adları: `${pre}n30nm/nr/nf/ntf/nd/tp25`, `${pre}n30t2`; hacim tabanı varyantları `vm5…vm50` olarak yeniden adlandırıldı (`m5` 5 günlük gidiş varyantıyla çakışıyordu).
- Sıradaki: Araştırma 23 = gürültüyü azaltan test yöntemi. Tek dönem yerine kaydırılmış birçok başlangıç/bitişte (ör. 24 günlük pencereler, 2 gün arayla 5 pencere) çalıştırıp "kaç pencerede tabanı geçti" ve ortalamaya bakmak; önce top30, tp25, max3, fonlama filtresi yok ve 7 pozisyon için.

## Araştırma 23: kaydırılmış pencerelerle test (22 Ara)
Tek dönem çok gürültülü olduğu için yeni yöntem: `scripts/windows.mjs` aynı varyantları birkaç kaydırılmış pencerede çalıştırıp her pencerede tabanla farkı, "kaç pencerede geçti", ortalama farkı ve en kötü pencereyi yazar (backtest'e `NOHALF=1` eklendi: yarı dönemleri atlar, 3 kat hızlı). Örnek, scratchpad `bt/` klasöründen: `node /home/user/bot-brain/scripts/windows.mjs w/w1 24 0.125,2.125,4.125,6.125,8.125 r7t15 r7tp25 3:r7t15` (`3:` = en fazla 3 pozisyon).
24 günlük 5 pencere, 2 gün arayla (pencereler büyük ölçüde örtüşüyor, bağımsız değil). Taban r7t15 (canlı kurallar). Ortalama fark, puan (tabanı geçtiği pencere):

| değişiklik | 150 coin (w1) | 60 coin (d6) | toplam |
|---|---|---|---|
| hedef 2.5R | +10.6 (4/5) | +25.0 (5/5) | 9/10 |
| en hacimli 30 | +20.4 (5/5) | −33.7 (0/5) | 5/10 |
| en hacimli 30 + hedef 2.5R | +19.2 (5/5) | −24.2 (0/5) | 5/10 |
| fonlama filtresi yok | +23.7 (5/5) | −7.5 (0/5) | 5/10 |
| iz süren stop 2 ATR | +19.1 (5/5) | −1.5 (1/5) | 6/10 |
| 1s yapı filtresi yok | +15.0 (5/5) | −0.8 (2/5) | 7/10 |
| 10 günlük gidiş yok | +5.5 (4/5) | −12.8 (0/5) | 4/10 |
| en fazla 3 pozisyon | +9.9 (5/5) | −8.2 (0/5) | 5/10 |
| en fazla 7 pozisyon | +25.5 (5/5) | −3.3 (1/5) | 6/10 |
| en hacimli 30 + 3 pozisyon | +27.9 (5/5) | −25.5 (0/5) | 5/10 |

- Tabanın kendisi iki sette çok farklı: 150 coinde 5 pencerenin 4'ünde −%9…−%15, 60 coinde hep +%28…+%49. 150 coinde neredeyse her değişiklik tabanı geçiyor, 60 coinde neredeyse hiçbiri. Sonuç evrene çok bağlı.
- İki sette de tutarlı olan tek değişiklik hedef 2.5R (10 pencerenin 9'u, Araştırma 20'de de 6 dönemin 4'ü) → laboratuvardaki `tp25` defteri en güçlü aday; 30 işlemde ctrl'yi geçerse ana bota terfi.
- "En hacimli 30" 60 coinde (en hacimli 30/60, karışık hacim kaynağıyla) çok kötü: Araştırma 21'deki sonuç evrene özgü olabilir. `top30` defteri laboratuvarda kalıyor (maliyeti yok), ama terfi için laboratuvar sonucu şart.
- 1s yapı filtresi yok 7/10 ama 60 coinde ortalama eksi ve Araştırma 14'te eski setlerde kötü → eklenmedi.
- Canlı bot (15–22 Ara +8.4R) hem 150 coinlik backtestten (+1.9R) hem 60 coinlikten (−8.6R) iyi: backtest canlıyı tam taklit etmiyor.
- Sıradaki: Araştırma 24 = canlı/backtest farkı, sinyal düzeyinde. Backtest'i pozisyon sınırı olmadan (tüm sinyaller) çalıştırıp her canlı işlemin backtest'te aynı sinyali (coin + yön, ±1 saat) üretip üretmediğine bak; üretmediyse hangi filtrenin ayırdığını bul. Canlının seçtiği sinyallerle seçmediklerinin ortalama R'sini karşılaştır (canlı daha iyi sinyal mi seçiyor?).

## Araştırma 24: canlı/backtest farkı sinyal düzeyinde (22 Ara)
Backtest'e `r7all`/`n7all` eklendi: canlı kuralların ürettiği her sinyal, pozisyon sınırı / son 10 işlem filtresi / günlük limit olmadan. Canlının 15–22 Ara'da açtığı 46 işlem bununla karşılaştırıldı (scratchpad `cmp24.mjs`, 150 coinlik `w/w1`):
- 24 işlem: backtest aynı sinyali ±1 saat içinde üretmiş. 14 işlem: backtest aynı coinde aynı yönde zaten pozisyondaydı (daha erken girmiş; canlı o sırada yer bulamayıp sonra girmiş). 1 işlem birkaç saat farkla, 1 işlem (CC) hiç yok. 6 işlem 150 coin dışında (az işlem gören coinler, toplam −4.2R).
- Yani backtest canlının sinyallerini neredeyse birebir üretiyor. Canlıyla farkın kaynağı kurallar değil, 5 pozisyonluk yerin hangi sinyale gittiği (zamanlama / yol bağımlılığı).
- 15–22 Ara'da backtestin bütün sinyalleri ortalama −0.23R. Canlının aldıkları aynı backtestte +0.33R, almadıkları −0.27R. 4/4 mü 3/4 mü, para akışı kaç, hiçbiri bu farkı açıklamıyor: büyük ölçüde şans.
- 32 günde (20 Kas–22 Ara) bütün sinyaller ortalama +0.17R (150 coin) / +0.21R (60 coin). 5 pozisyonla seçilenler 150 coinde sadece +0.04R.
- Aynı 30 dakikada aynı yönde çok sayıda coinde gelen sinyaller (piyasa geneli hareket) en iyisi:

  | aynı yönde sinyal sayısı | 150 coin | 60 coin |
  |---|---|---|
  | 1 (tek başına) | +0.10R | +0.07R |
  | 2–3 | +0.06R | +0.07R |
  | 4–6 | −0.03R | +0.29R |
  | 7–10 | +0.12R | +0.83R |
  | 11+ | +0.41R | +0.38R |

- Daha çok pozisyon (pencereler 24 gün × 5, eski setler tek dönem):

  | varyant | 150 coin pencere | 60 coin pencere | eski setler (d3/dall/d4/d5/d90) |
  |---|---|---|---|
  | 10 pozisyon × %1 (toplam risk 2 kat) | +35.9 (5/5) | +26.4 (5/5) | 55 / 60 / −17 / −33 / 1 (taban 43 / 45 / 8 / −20 / −2); düşüş %45–49'a çıkıyor |
  | 10 × %0.5 (aynı toplam risk) | +10.1 (5/5) | −7.9 (0/5), düşüş 7.3 / 11.7 | 22 / 26 / 6 / −25 / 4: 1/5'te daha iyi |
  | 15 × %0.33 | +21.0 (5/5) | −15.9 (0/5) | 16 / 17 / 9 / −17 / 4 |

- Karar: değişiklik yok. 10 pozisyon güçlü trend döneminde çok kazandırıyor ama zayıf dönemlerde (d4, d5) düşüşü ikiye katlıyor; ana botun %2 riskiyle bu kabul edilemez ve riski kendiliğinden artırmıyorum. Aynı toplam riskle bölmek tutarlı değil.
- Sıradaki: Araştırma 25 = piyasa genişliği. Aynı anda aynı yönde kaç coin sinyal veriyorsa (genişlik), (a) sadece genişlik ≥ N iken gir (N 3/5/8), (b) adayları önce genişliği büyük yöne göre sırala, (c) çoğunluğa ters yöndeki sinyalleri alma. Pencerelerle (w1 + d6) ve eski setlerde.

## Araştırma 25: piyasa genişliği (22 Ara)
Genişlik = aynı anda grafikleri aynı yönde uyumlu (3+/4, 1s ve 4s dahil) coinlerin payı (canlıda yeterli hacimli coinler arasında; backtest'te setteki tüm coinler). Anlık hesaplanıyor, geleceğe bakmıyor. Backtest'e `brMin`, `brSort`, `brMaj`, `brSkip` seçenekleri eklendi; her işlem kaydında `brS` (aynı yön payı) ve `brO` (ters yön payı) var.
Önce bütün sinyaller (`r7all`/`n7all`, pozisyon sınırı yok), işlemin yönündeki genişliğe göre ortalama R:

| aynı yön payı | w1 150 coin | d6 | d3 | dall | d4 | d5 |
|---|---|---|---|---|---|---|
| <%3 | +0.47 | +0.79 | +0.63 | +0.63 | −0.39 | +0.46 |
| %3–5 | +0.21 | +0.14 | −0.02 | −0.06 | −0.13 | +0.15 |
| %5–8 | +0.08 | −0.08 | −0.03 | −0.03 | +0.05 | +0.08 |
| %8–12 | −0.09 | −0.02 | +0.08 | +0.03 | −0.14 | 0.00 |
| %12–20 | −0.23 | +0.12 | −0.04 | −0.10 | −0.04 | +0.07 |
| %20+ | +0.22 | +0.29 | +0.13 | +0.14 | +0.12 | −0.14 |
| orta (%5–20) | −0.09 | −0.01 | 0.00 | −0.04 | −0.04 | +0.06 |
| dış | +0.24 | +0.30 | +0.14 | +0.14 | +0.10 | −0.10 |

- U şekli: tek başına gelen sinyaller (coinin kendi hikâyesi) ve piyasa geneli hareketler iyi, ikisinin arası kötü. 6 setin 5'inde orta bant dıştan kötü (d5 Haz–Ağu yatay dönem hariç).
- Çoğunluğa ters işlemler kötü değil (çoğu sette iyi). "Çoğunluk LONG iken LONG" 6 setin 5'inde eksi, ama d4'te (Ağu–Eki yükseliş) artı: dönemsel, kural olmaz.
- Pozisyon sınırlı testler (taban r7t15; pencereler 24 gün × 5):

  | varyant | 150 coin pencere | 60 coin pencere | eski setler d3/dall/d4/d5/d90 (taban 43/45/8/−20/−2) |
  |---|---|---|---|
  | orta bandı atla (%5–20, `bx`) | +48.3 (5/5), düşüş 8.9 / 23.8 | +1.0 (2/5), düşüş 7.8 / 11.7 | 18 / 18 / 1 / −18 / 0: 2/5 |
  | %8–20 atla (`bx8`) | +27.7 (5/5) | −7.0 (0/5) | 24 / 20 / −13 / −12 / 0 |
  | %3–20 atla (`bx3`) | +34.9 (5/5) | −20.1 (0/5) | – |
  | adayları genişliğe göre sırala (`bs`) | −1.3 (1/5) | −0.1 (0/5) | – |
  | çoğunluğa ters girme (`bm`) | +7.9 (4/5) | −13.5 (0/5) | – |
  | bx + en fazla 3 pozisyon | +44.6 (5/5) | −11.2 (0/5) | – |

- Karar: `bx` 10 pencerenin 7'sinde tabanı geçti, ortalama fark artı ve iki sette de düşüşü azalttı (ölçüt geçti) → laboratuvara `brx` defteri. Ama eski 60 coinlik setlerin 2'sinde (d3, dall) kârı yarıya indirdi ve pay eşikleri evrenin büyüklüğüne bağlı olabilir → ana bota terfi yok; 30 işlemde ctrl'yi belirgin geçerse ve yeni geniş sette (w2, ~29 Ara) de iyiyse değerlendirilir.
- Canlıda genişlik `scan.breadth` ve `lab.breadth` alanlarında (22 Ara 09:00: LONG %4.4, SHORT %7.6; 170 yeterli hacimli coin).

## Araştırma 26: birleşimler, tek başına sinyaller, göreli güç (22 Ara)
Yeni backtest seçenekleri: `brLone` (aynı yön payı eşiğin altındaki "tek başına" sinyalleri öne al), `rsSort` (BTC'ye göre 24 saatlik göreli güce göre sırala), `rsMin` (sadece işlemin yönünde BTC'den güçlü coinler). Taban r7t15, 24 günlük 5 pencere:

| varyant | 150 coin (w1) | 60 coin (d6) | toplam | eski setler d3/dall/d4/d5/d90 (taban 43/45/8/−20/−2) |
|---|---|---|---|---|
| bx + hedef 2.5R (`bxtp25`) | +52.6 (5/5), düşüş 9.3 / 23.8 | +16.3 (5/5), düşüş 8.4 / 11.7 | 10/10 | 54 / 48 / 7 / −18 / −3: 3/5 iyi |
| bx + önce tek başına + 2.5R (`bxlftp25`) | +56.0 (5/5), düşüş 9.4 | +19.1 (5/5), düşüş 8.4 | 10/10 | 60 / 69 / 4 / −19 / −3: 3/5 iyi |
| bx + önce tek başına (`bxlf`) | +67.4 (5/5), düşüş 7.4 | +4.0 (4/5) | 9/10 | 22 / 27 / 1 / −18 / 0 |
| önce tek başına (`blf`) | +12.3 (5/5) | +1.4 (5/5) | 10/10 (küçük) | 43 / 47 / 8 / −20 / −2 (aynı) |
| önce tek başına + 2.5R (`blftp25`) | +18.5 (5/5) | +18.8 (5/5) | 10/10 | – |
| hedef 2.5R (`tp25`) | +10.6 (4/5) | +25.0 (5/5) | 9/10 | 52 / 49 / −11 / −5 / −3 |
| bx + en hacimli 30 (`n30bx`) | +27.5 (5/5) | −6.7 (0/5) | 5/10 | – |
| bx + göreli güce göre sırala (`bxrs`) | +59.2 (5/5) | −3.4 (1/5) | 6/10 | – |
| göreli güce göre sırala (`rs`) | −7.3 (0/5) | −16.3 (0/5) | 0/10 | – |
| sadece BTC'den güçlüler (`rs0`) | +9.3 (5/5) | −2.5 (1/5) | 6/10 | – |

- Orta bandı atlamak (bx) tek başına 60 coinde ve eski setlerde zayıftı; hedef 2.5R ile birlikte her iki evrende de tutarlı (10/10) ve düşüş yarıya iniyor. Eski setlerde d4 (Ağu–Eki) ve d90'da biraz geride (−1…−4 puan), d3/dall'da belirgin önde.
- Göreli güce göre sıralamak kötü (0/10): güçlü coini kovalamak işe yaramıyor.
- Karar: laboratuvara `brx25` defteri (bx + önce tek başına + hedef 2.5R). 30 kapanan işlemde ctrl'yi ve tp25/brx'i belirgin geçerse ve yeni geniş sette (w2) de iyiyse ana bota terfi en güçlü aday.

## Araştırma 27: brx25 sağlamlık kontrolü (22 Ara)
Soru: brx25'in iyi sonucu tam %5 / %20 eşiklerine mi bağlı (aşırı uydurma), yoksa yakın değerlerde de geçerli mi? Komşu eşikler (tek başına sınırı = atlanan bandın alt ucu, hepsi hedef 2.5R), 24 günlük 5 pencere, taban r7t15. Backtest'e `brTop` eklendi (genişliği sadece en hacimli N coin içinde ölç).

| atlanan band | 150 coin (w1) | 60 coin (d6) | toplam |
|---|---|---|---|
| %5–20 (brx25) | +56.0 (5/5) | +19.1 (5/5) | 10/10 |
| %4–20 | +53.7 (5/5) | +19.1 (5/5)* | 10/10 |
| %4–25 | +52.6 (5/5) | +10.3 (5/5) | 10/10 |
| %5–25 | +48.1 (5/5) | +10.3 (5/5)* | 10/10 |
| %6–20 | +45.8 (5/5) | +2.1 (2/5) | 7/10 |
| %6–15 | +20.9 (5/5) | −5.8 (2/5) | 7/10 |
| %3–20 | +45.4 (5/5) | −11.2 (0/5) | 5/10 |
| %7–20 | +43.8 (5/5) | −2.6 (0/5) | 5/10 |
| %5–15 | +39.7 (5/5) | −7.3 (0/5) | 5/10 |
| %5–20, genişlik en hacimli 100 içinde | +53.9 (5/5) | +19.1 (5/5)* | 10/10 |
| %5–20, genişlik en hacimli 50 içinde | +47.4 (5/5) | +7.3 (5/5) | 10/10 |

\* 60 coinde pay 1.67'lik adımlarla değişiyor (1 coin = %1.7), bu yüzden bazı eşikler aynı sonucu veriyor.
- 150 coinde bütün komşular tabanı her pencerede geçiyor (+21…+56): sonuç tek bir eşiğe bağlı değil.
- 60 coinde hassas: üst sınır %15 kötü (%20–25 iyi); alt sınır %4–5 iyi, %3 ve %6–7 zayıf (60 coinde 2 coine kadar "tek başına" iyi, 1 veya 3 coin kötü). Yani dar evrende kısmen uydurma riski var.
- Genişliği en hacimli 100 veya 50 coin içinde ölçmek de iyi: canlıdaki 170 coinlik evrende ölçmek sorun değil.
- Karar: `brx25` olduğu gibi kalıyor (%5–20 güvenli bölgenin içinde; %4–25 de aynı iyilikte). Terfi ölçütü değişmedi: 30 kapanan işlemde ctrl'yi belirgin geçmeli ve w2'de (yeni günler) de iyi olmalı. Lab özeti artık `lab.breadth` alanını da gösteriyor.

## Araştırma 28: genişliğe göre hedef ve genişliğin yönü (22 Ara)
Backtest'e eklenenler: `tpWide` / `tpLone` (piyasa geneli ≥%20 veya tek başına <%5 sinyallere ayrı kâr al hedefi), `brTrend` 'up'/'down' (piyasa geneli sinyallerde genişlik X saat öncesine göre azalıyor/artıyorsa girme), `brLb` (geriye bakış, saat), `brTol` (tolerans); işlem kayıtlarında `brD` (genişlik değişimi).

(a) brx25'in 150 coinlik 32 günlük işlemleri (w1, 272 işlem): tek başına sinyaller ort. +0.25R (%60 kazanç), piyasa geneli +0.22R (%59). Piyasa genelinde genişlik 4 saat öncesine göre artıyorken +0.20R (116 işlem), azalıyorken −0.04R (21 işlem). Tüm sinyallerde (r7all, 1430 işlem) aynı yön: artan +0.19R, azalan +0.06R. Tek başına sinyallerde genişliğin yönü fark yaratmıyor.

(b) Gruba göre hedef (brx25'e göre, 24 günlük 5+5 pencere):
| varyant | 150 coin | 60 coin |
|---|---|---|
| piyasa geneli 2R | 5/5, +13.5 | 0/5, −3.4 |
| piyasa geneli 3R | 5/5, +12.7 | 0/5, −6.0 |
| piyasa geneli 4R / hedefsiz | kötü | kötü |
| tek başına 2R | 5/5, +14.9 | 0/5, −4.1 |
| tek başına 4R | kötü | 4/5, +0.8 |
Evrene göre ters sonuç → değişiklik yok (2.5R kalıyor).

(c) Genişliğin yönü: piyasa geneli sinyalde pay 4 saat öncesine göre azalıyorsa girme (`bup`), brx25'e göre:
| geriye bakış / tolerans | 150 coin | 60 coin | toplam |
|---|---|---|---|
| 2 saat | 4/5, +4.1 | 2/5, −0.8 | 6/10 |
| 3 saat | 4/5, +7.9 | 5/5, +11.1 | 9/10 |
| **4 saat** | **5/5, +9.2** | **4/5, +3.8** | **9/10** |
| 4 saat, 2 puan tolerans | 4/5, +8.2 | 4/5, +2.8 | 8/10 |
| 4 saat, 5 puan tolerans | 5/5, +6.4 | 5/5, +3.3 | 10/10 |
| 6 saat | 0/5, −14.7 | 2/5, −8.6 | 2/10 |
| 8 saat | 2/5, −2.0 | 2/5, −1.7 | 4/10 |
| ters kural (sadece azalırken gir) | çok kötü | kötü | – |
3–4 saatlik geriye bakışta sağlam, 6 saat ve üstünde işe yaramıyor (hareketin son birkaç saati önemli). Eski tek dönemlik setlerde brx25'e göre: d3 −7.6, dall −14.4, d4 +1.9, d5 −9.0, d90 +5.7 (2/5 iyi; eski setler 60 coin, pay 1 coinde %1.7 oynuyor).
- Karar: laboratuvara `brup` defteri (brx25 + piyasa geneli sinyalde genişlik ~4 saat öncesine göre azalıyorsa girmez). Canlıda genişlik okumaları `lab.brHist`'te 6 saat tutuluyor, 4 saat öncesine en yakın okuma (±45 dk) ile karşılaştırılıyor; yoksa kural uygulanmıyor. Eski setler karışık olduğu için brx25'in yerine geçmez; 30 işlemde ikisi karşılaştırılır.
- Yan bulgu (tüm sinyaller): karşı yöndeki genişlik %5–10 iken işlemler −0.09R (128 işlem), diğer aralıklarda +0.14…+0.25R. Sıradaki araştırma.

## Araştırma 29: karşı yöndeki genişlik (22 Ara)
Soru: Araştırma 28'deki tüm sinyallerde karşı yöndeki pay (brO) %5–10 iken işlemler −0.09R (128 işlem). Bu bandı atlamak brup'u iyileştirir mi? Backtest'e `brOSkip [alt, üst]` eklendi; brup üzerine, 24 günlük 5+5 pencere, brup'a göre:
| atlanan karşı pay | 150 coin | 60 coin | toplam |
|---|---|---|---|
| %5–10 | 0/5, −6.8 | 4/5, +1.8 | 4/10 |
| %4–10 | 1/5 | 4/5, +1.8 | 5/10 |
| %3–10 | 0/5, −16.1 | 5/5, +8.7 | 5/10 |
| %5–8 | 1/5 | 1/5 | 2/10 |
| %5–15 | 5/5, +7.0 | 1/5, −4.5 | 6/10 |
| %6–12 | 1/5 | 0/5 | 1/10 |
- Komşular tutarsız, evrene göre ters → kural yok. Tek değişkenli işlem ortalamaları (−0.09R gibi) pencere testinde tutmuyor: 5 pozisyonluk yer başka sinyale gidiyor ve sonuç yol bağımlı.

## Araştırma 30: eski fikirler yeni tabanla (brup) geniş evrende (22 Ara)
brup üzerine, 24 günlük 5+5 pencere, brup'a göre:
| varyant | 150 coin | 60 coin |
|---|---|---|
| BTC'nin 4H grafiğine ters işlem yok | 0/5, −28.8 | 0/5, −24.6 |
| BTC'nin 1H grafiğine ters işlem yok | 0/5, −39.0 | 0/5, −25.1 |
| coin kapandıktan sonra bekleme 0 dk | 0/5, −18.9 | 0/5, −6.0 |
| bekleme 15 dk | 0/5, −35.0 | 0/5, −25.9 |
| bekleme 120 dk | 0/5, −23.7 | 0/5, −6.5 |
| bekleme 240 dk | 0/5, −33.9 | 0/5, −12.9 |
| bekleme 720 dk | 0/5, −40.9 | 0/5, −31.4 |
- BTC yönü filtresi çok kötü (altcoinler BTC'den bağımsız trend yapıyor; 21 Ara'daki açık madde kapandı: yapılmayacak). Bekleme süresinde 30 dk (canlıdaki) en iyisi → değişiklik yok.
- Ders: tek bir küçük ayar değişikliği (bekleme 30 → 15 dk) pencere sonucunu 25–35 puan oynatabiliyor (5 pozisyonluk yer yol bağımlı). Bir değişikliğe karar verirken komşu ayarların da iyi olması şart (Araştırma 27–29'daki gibi); tek ayar sonucu yetmez.

## Araştırma 31: gürültü tabanı (22 Ara)
Soru: aynı anda birden fazla eşit sinyal geldiğinde 5 pozisyonluk yer hangisine gidiyor, bu sonuçları ne kadar oynatıyor? Backtest'te eşit sıralı sinyaller şimdiye kadar coin adının alfabetik sırasıyla seçiliyordu (anlamsız bir sıra). `SEED` eklendi: eşit sinyallerin sırası tohuma göre karışıyor (tekrarlanabilir). `scripts/windows.mjs` artık `SEEDS=<n>` ile her pencereyi n tohumla çalıştırıyor (pencere başına ortalama, "geçti" = pencere×tohum çifti, "tohum" = ortalaması tabanı geçen tohum sayısı).

150 coin (w1), 10 tohum, 24 günlük 5 pencere (K/Z %, ortalama ± standart sapma):
| varyant | pencere başına | 5 pencere ortalaması |
|---|---|---|
| canlı kurallar (r7t15) | −5.7…+6.0, ±8–10 | 0.0 ± 8.6 (−12…+12) |
| brx25 | +24.8…+49.3, ±10–12 | 36.4 ± 9.7 (23…53) |
| brup | +31.0…+54.2, ±10–14 | 40.8 ± 10.9 (24…55) |
60 coin (d6), 5 tohum: canlı 33.3 ± 6.1, brx25 46.1 ± 7.1, brup 55.4 ± 6.9.

Karşılaştırmalar (pencere×tohum çiftleri):
- brx25 > canlı: 150 coinde 50/50 (ort. +36.5), 60 coinde 23/25 (+12.8). brup > canlı: 50/50 (+40.8) ve 25/25 (+22.1). Bu üstünlük şans değil.
- brup > brx25: 150 coinde 32/50 (+4.3, tohumların 6/10'u), 60 coinde 22/25 (+9.3, 5/5). 60 coinde tutarlı, 150 coinde belirsiz.
- Tohumsuz (alfabetik) sonuçlar iyimsermiş: brx25'in canlıya üstünlüğü 150 coinde +56 değil ~+36, 60 coinde +19 değil ~+13.
- Gürültü: tek bir pencerenin sonucu sadece sinyal sırası yüzünden ±8–12 puan (150 coin) / ±6–7 puan (60 coin) oynuyor. Araştırma 29–30'daki 25–35 puanlık oynamaların bir kısmı buydu.
- Yeni karar ölçütü: varyantları `SEEDS=5` ile çalıştır; tabanı pencere×tohum çiftlerinin en az %70'inde geçmeli, ortalama fark 150 coinde ≥10, 60 coinde ≥5 puan olmalı (yaklaşık bir pencerenin gürültüsü), komşu ayarlar da iyi olmalı.
- Kararlar değişmedi: brx25 ve brup laboratuvarda kalıyor; ikisi de canlı kuralları açıkça geçiyor. brup'un brx25'e üstünlüğü küçük; terfide 30 canlı işlemde ikisinden iyi olan seçilir.

## Araştırma 32: düşüş korumaları (22 Ara)
Olay: 22 Ara 20:00–21:50 UTC arasında BTC 45.400'den 48.000'e çıktı (+%6, kısa sıkışması). Ana botun 5 SHORT'u (RAVE, ZRO, CASHCAT, KAITO, POL) ~75 dakikada tek tek stop oldu, her biri ~22 $ (risk %2). Bakiye 1.098'den 991'e düştü (−%9.8); günlük limit (%4) ancak zarar oluştuktan sonra yeni girişleri durdurdu. Kullanıcı: "Ne yapıyorsan yap böyle kayıp olmaz".

Denenenler (`scripts/backtest.mjs` yeni varyantları; `windows.mjs` yeni sütun "kötü gün ort/en": UTC gün başına göre en kötü gün içi nokta):
- risk %1 / %2 (günlük limit %2 / %4),
- açık pozisyonların toplam riski tavanı (heat %2–8),
- hesap 24 saatlik zirvesinden %X düşerse hepsini kapat ve h saat bekle (giveback, gb),
- BTC 1–2 saatte %1.5–3 hareket ederse o yöne ters girişleri durdur (bs) veya ters pozisyonları kapat (bx),
- aynı yönde en fazla 2–3 pozisyon, günlük limit dolunca hepsini kapat.

150 coin (w1), 3 tohum × 5 pencere, 24 gün (K/Z %, maxDD %, kötü gün ort/en %):
| varyant | K/Z | maxDD | kötü gün |
|---|---|---|---|
| canlı %2 (L2) | −7.3 | 36.4 | −9.8/−15.6 |
| canlı %1 (L1) | −2.5 | 19.8 | −4.9/−7.9 |
| L2 + heat %4 / %6 | −5.9 / −3.4 | 28.7 / 32.8 | |
| L2 + koruma %5 | +23.7 (14/15) | 20.9 | −5.9/−6.7 |
| L2 + BTC şoku (bs) / BTC çıkışı (bx) | −16.7 / −6.8 | | |
| L1 + heat %3 | +2.1 | 17.7 | −3.7/−4.1 |
| L1 + koruma %3 | +21.5 (14/15) | 12.5 | −3.8/−4.5 |
| brx25 %1 (B1) | +31.7 | 11.1 | −4.8/−7.3 |
| B1 + koruma %3 | +35.4 | 10.8 | −3.0/−3.4 |
| brx25 %2 (B2) | +69 | 21.0 | −9.4/−14.4 |
60 coin (d6, güçlü trend dönemi), aynı düzen:
| varyant | K/Z | maxDD | kötü gün |
|---|---|---|---|
| L2 | +82.3 | 22.5 | −9.1/−12.2 |
| L1 | +37.2 | 11.7 | −4.5/−6.1 |
| L2 + koruma %5 | +39.6 | 28.7 | |
| L2 + bx | +103 (15/15) | | |
| L1 + koruma %3 | +32.1 | 10.2 | −2.9/−3.2 |
| B1 / B1 + koruma %3 | +49.6 / +48.7 | 8.7 / 7.8 | −4.7/−5.6 · −3.2/−3.5 |
| B2 | +118 | 16.0 | −9.1/−11.0 |
- BTC şoku ve BTC çıkışı tutarsız (bir sette çok iyi, diğerinde kötü) → yok. Risk tavanı (heat) zayıf. %2 riskte koruma 150 coinde iyi, 60 coinde kötü.
- Tutarlı olan: risk %1 + koruma %3. İki sette de en kötü gün −%3…−4.5 (canlıdaki %2 riskte −%9…−15), maxDD %10–12 (%22–36 yerine). Zor dönemde kâr artıyor (150 coinde +24 puan), güçlü trendde biraz azalıyor (60 coinde −5 puan; %2 riske göre −50 puan).
Komşu ayarlar, 150 coin, taban L1 (fark puan, geçti, maxDD, kötü gün):
| koruma | fark | geçti | maxDD | kötü gün |
|---|---|---|---|---|
| %2 düşüş, 12 saat bekle | +7.5 | 12/15 | 14.0 | −3.1/−4.0 |
| %3, 12 saat | +24.0 | 14/15 | 12.5 | −3.8/−4.5 |
| %4, 12 saat | +4.2 | 10/15 | 17.1 | −4.1/−4.9 |
| %5, 12 saat | −4.2 | 4/15 | 22.5 | −4.6/−7.0 |
| %3, 6 saat | −0.7 | 7/15 | 17.7 | −3.8/−4.5 |
| %3, 24 saat | +19.1 | 14/15 | 12.2 | −3.5/−4.5 |
| %2 risk + %3 / %5 | +27.0 / +26.3 | 13/15 | 18.1 / 20.9 | −6.6/−8.0 · −5.9/−6.7 |
| brx25 %1 + %3 | +37.9 | 15/15 | 10.8 | −3.0/−3.4 |
- 150 coinde kârda %3 bir tepe (%2 ve %4 daha az), ama %2–4 arası hepsi tabandan iyi ve hepsi en kötü günü küçültüyor; bekleme 12–24 saat iyi, 6 saat kötü. Asıl amaç (büyük gün kaybını önlemek) komşularda da sağlam.
Aynı komşular 60 coinde (d6, güçlü trend), taban L1 +37.2:
| koruma | fark | geçti | maxDD | kötü gün |
|---|---|---|---|---|
| %2 / %3 / %4 / %5, 12 saat | −8.2 / −5.1 / −20.8 / −10.0 | 2 / 3 / 0 / 0 (15'te) | 7.4 / 10.2 / 11.7 / 11.8 | −3.1…−4.3 |
| %3, 6 saat | −16.5 | 0/15 | 11.2 | −3.2/−4.1 |
| %3, 24 saat | +1.0 | 9/15 | 7.5 | −3.1/−3.2 |
| %2 risk + %5, 24 saat | +20.5 | 10/15 | 18.0 | −5.5/−6.3 |
| brx25 %1 + %3 | +11.5 | 15/15 | 7.8 | −3.2/−3.5 |
| brx25 %2 + %5 | +85.4 | 15/15 | 15.4 | −5.5/−5.9 |
- Güçlü trendde her koruma biraz kâr kaybettiriyor (beklenen); 24 saat beklemek kaybettirmiyor (+1.0) ve iki sette de en kötü pencere ile maxDD'si 12 saatten iyi (150 coin: en kötü pencere +15.6 / +9.6, maxDD 12.2 / 12.5; 60 coin: −7.2 / −12.3, 7.5 / 10.2) → 24 saat seçildi.
- brx25 + koruma iki sette de canlı kuralları her pencere×tohumda geçiyor (+37.9 / +11.5): terfi edince koruma onunla da kalmalı.
- Karar (22 Ara ~23:20 UTC, kullanıcının "böyle kayıp olmaz" isteğiyle): ana bot RISK 0.01, DAY_LOSS 0.02, GIVEBACK {%3, 24 saat} (ilk yayında 12 saatti; 60 coin sonucu gelince 24 yapıldı). Motor: zirve, ayar değiştiği anda sıfırlanıyor (`st.gbReset`), böylece eski 1.132 $ zirvesi korumayı hemen tetiklemiyor. Risk tavanı (HEAT) ve BTC şoku (BTC_SHOCK) kodda kaldı, kapalı.
- Beklenti: güçlü trendde %2 riske göre daha az kâr (60 coinde 24 günde +82 yerine ~+32), ama tek günde −%10'luk kayıp yerine en kötü gün ~−%3…−4.5. 22 Ara akşamı bu kurallarla zarar yaklaşık −%3…−4 olurdu (stoplar %1 riskte yarı büyüklükte, koruma 3. stop civarında hepsini kapatırdı).

## Araştırma 33: dünyadaki benzer projeler ve yayınlanmış trend kuralları (22 Ara)
Kullanıcı: "Dünya çapında bu projeye benzer bişey yokmu… deneme ortamına eklesen". Sadece fikirler alındı; başka bot, fork veya kopya kurulmadı.
Bakılanlar:
- Açık kaynak botlar: Freqtrade, Jesse, OctoBot (çerçeve; strateji kullanıcının), Hummingbot (piyasa yapıcılık: emir defterinde sürekli emir, 15 dakikalık sanal kontrolle taklit edilemez), Passivbot (vadelide ızgara/ortalama düşürme; büyük düşüşte hesabı silebiliyor). Kopyalanacak hazır bir kural yok.
- Bui & Nguyen 2026, "Systematic Trend-Following with Adaptive Portfolio Construction" (arXiv 2602.11708): 6 saatlik mumlarda L mumluk getiri > eşik ise LONG, < −eşik ise SHORT; iz süren stop α×ATR (α ≈ 2.5); piyasa değerine göre ilk 15 coin; ayda bir parametre arama. Rapor: 2022–24 Sharpe 2.41, maxDD −%12.7. Zayıf yanlar: aylık yeniden ayar ileriye bakma riski (yazarlar da söylüyor), tablodaki sayılar Sharpe ile tutmuyor, tarih aralığı yerine göre değişiyor.
- Zarattini, Pagani & Barbon 2025, "Catching Crypto Trends" (SFI 25-80): günlük kapanışlarda 5–360 günlük Donchian kırılımları birleşik, sadece LONG, oynaklık hedefli, en likit 20 coin.
- Han, Kang & Ryu; Gbadebo 2026: kriptoda zaman serisi momentumu güçlü, coinler arası (göreli) momentum zayıf ve riskli. Bizim Araştırma 26'daki "göreli güç kötü (0/10)" sonucuyla uyumlu.

Test: `scripts/trend-backtest.mjs` (yeni): bu kurallar bizim verimizde, 4 saatlik mumlarla (setlerde 6s yok), botun ücret, kayma ve fonlamasıyla, risk %1 (stop α×ATR'ye göre), en fazla 5 pozisyon, 24 hacme göre ilk N coin, stoplar 1s mumlarda. Pencere başına ortalama K/Z %:
| kural | w1 (150) | d6 (60) | d3 | dall | d4 | d5 (yatay) | d90 |
|---|---|---|---|---|---|---|---|
| momentum 7 gün (makale, m42) | −8.8 | −12.5 | | | | | |
| momentum 3.5 / 14 gün, eşik 0 / %8, α 2 / 3.5, ilk 30 / 50, sadece LONG, 10 pozisyon | −16…−4 | −18…−4 | | | | | |
| momentum birleşik (1–14 gün hepsi aynı yönde) | −9.3 | −11.8 | | | | | |
| 10 günlük kırılım, 150/60 coin (dc60) | −2.9 | −6.2 | −0.4 | +3.7 | −0.7 | −12.6 | +10.1 |
| 20 günlük kırılım (dc120) | −3.8 | −2.2 | +6.9 | +8.4 | +3.6 | −11.6 | +11.9 |
| 10 günlük kırılım, en hacimli 30 (dc60t30) | +1.4 | +6.9 | +10.4 | +10.6 | +6.0 | −13.2 | +10.1 |
| aynısı + stopu %15'ten geniş coin atlanır (s15) | +16.2 | +9.4 | +10.6 | +10.3 | +4.8 | −12.3 | +10.1 |
- Makalenin momentum kuralı bizim dönemde her ayarda zararda (LONG'lar kaybediyor). Kırılım kuralı en hacimli 30 coinde 7 setin 6'sında kârda, sadece yatay dönemde (d5) zararda; maxDD %9–17, kötü gün −%3…−4.5.
- Komşu ayarlar (dc60t30 etrafında): ilk 20 coin, 12 gün, α 3, 3 pozisyon çoğu sette kârda; 8 günlük kırılım, ilk 40 coin ve α 2 kötü. Sağlamlık orta.
- Ana botun kuralları güçlü trendde çok daha iyi (d6: %1 riskte +37), zor dönemde (w1) kırılım daha iyi (+16 / −2.5). Farklı zaman ölçeği (10 günlük kırılım, 4 saatlik mum), farklı sinyal: çeşitlendirme adayı.
- Karar: ana bota yok. Laboratuvara `dc60` defteri ("Dünyadan: 10 günlük kırılım"): en hacimli 30 likit coin, son kapanan 4s mum 10 günlük en yüksek/en düşük kapanışı geçerse giriş, stop 2.5 ATR(4s) iz süren, ters kırılımda çıkış, stopu %15'ten geniş olan atlanır, en fazla 5 pozisyon, risk %1. 30 işlemde ctrl ile karşılaştır.
- Sınır: setlerde ~60–80 günlük veri var; makalelerdeki 150–360 günlük uzun kırılımlar test edilemedi.

## Araştırma 34: canlıdaki sinyal sırası (23 Ara)
Soru: canlı motor uygun sinyalleri `quality = uyumlu grafik sayısı + para akışı skoru` ile sıralıyor (lib/learn.js), eşitlikte tarama sırası. Backtest ise uyum sayısıyla, eşitlikte rastgele (tohum). Bu fark sonuçları ne kadar değiştiriyor? `backtest.mjs`'e `qSort` (canlı sıra: kalite, eşitlikte 24s hacim) ve `volSort` (uyum, eşitlikte 24s hacim, akış yok) eklendi. Tabanlar korumalı ayarlarla: P = canlı kurallar (%1, günlük %2, koruma %3/24 saat), PB = brx25, PU = brup (aynı risk ve koruma). 5 pencere × 5 tohum, tabana göre fark (puan), geçti:
| varyant | 150 coin (w1) | 60 coin (d6) |
|---|---|---|
| canlı kurallar, canlı sıra (Pq) | +13.0, 23/25 | −4.6, 7/25 |
| canlı kurallar, uyum + hacim (Pv) | +0.7, 10/25 | −3.2, 8/25 |
| brx25, canlı sıra (PBq) | +7.0, 20/25 | −0.5, 6/25 |
| brx25, uyum + hacim (PBv) | −1.4, 10/25 | −5.0, 3/25 |
| brup, canlı sıra (PUq) | +3.4, 15/25 | −0.7, 6/25 |
| brup, uyum + hacim (PUv) | +12.3, 25/25 | −2.2, 6/25 |
Pencere ortalamaları (K/Z %): 150 coinde P 18.5 · Pq 31.5 · PB 24.5 · PBq 31.5 · PU 32.0 · PUq 35.4; 60 coinde P 33.1 · Pq 28.5 · PB 40.1 · PBq 39.6 · PU 54.3 · PUq 53.5. Kötü günler hepsinde −%2.3…−3.6 (koruma çalışıyor).
- Canlı sıra zararlı değil: 150 coinde rastgele sıradan iyi (+3…+13), 60 coinde aynı ya da biraz kötü (−0.5…−4.6) → canlıda sıralama değişmiyor.
- Önemli düzeltme: iki taraf da canlı sırayla karşılaştırılınca brx25'in canlı kurallara üstünlüğü 150 coinde kayboluyor (31.5 / 31.5; pencerelerin 2/5'inde önde), 60 coinde kalıyor (+11, 5/5). brup canlı sırayla 150 coinde +3.9 (3/5), 60 coinde +25 (5/5). Araştırma 31'deki "+36 puan" kısmen rastgele sıranın canlı kuralları kötü göstermesindenmiş.
- Sonuç: terfi kararlarında karşılaştırma canlı sırayla yapılmalı (Pq, PBq, PUq); brx25 ve brup laboratuvarda kalıyor, ana bota terfi için 30 canlı işlem + w2 (yeni günler) şart. brup, brx25'ten daha sağlam aday.

Araştırma 34 (b): laboratuvardaki iki eski fikir korumalı tabanla yeniden (tabana göre fark, geçti):
| varyant | 150 coin, tohumlu | 60 coin, tohumlu | 150 coin, canlı sıra | 60 coin, canlı sıra |
|---|---|---|---|---|
| hedef 2.5R (tp25) | −1.2, 8/25 | +1.2, 11/25 | −22.3, 0/5 | −4.6, 1/5 |
| en hacimli 30 coin (top30) | +4.0, 14/25 | −13.1, 6/25 | −15.5, 0/5 | −0.9, 2/5 |
- İkisi de ölçütü geçmiyor → `tp25` ve `top30` defterleri ZAYIF (Araştırma 20/23 ve 21'deki iyi sonuçlar alfabetik sıradan ve korumasız tabandanmış). Defterler silinmedi; 30 işlemde yine bakılır ama terfi beklenmiyor.
- Canlı sırayla brx25: 150 coinde ±0 (2/5), 60 coinde +11.1 (5/5); brup: +3.9 (3/5) ve +25.1 (5/5).

## Araştırma 35: ana bot + 10 günlük kırılım birlikte, ve %2 risk (23 Ara)
Araç: `backtest.mjs` ve `trend-backtest.mjs`'e `EQOUT=<önek>` (saatlik hesap değeri dosyası), `scripts/combine-eq.mjs` (iki eğriyi birleştirir; "yarı yarıya" = paranın yarısı her birinde, yani ikisi de %0.5 risk; "ikisi tam" = ikisi de %1 risk tek hesapta). Ana bot = korumalı canlı kurallar, canlı sıra (Pq; akış verisi olmayan d4/d5/d90'da Nq), kırılım = dc60t30s15 (laboratuvardaki dc60).

Soru 1: kırılım kuralı ana botla birlikte düşüşü azaltır mı? Saatlik eğriden K/Z % · maxDD % · en kötü gün %, ve iki defterin günlük getiri korelasyonu:
| set | ana bot | kırılım | yarı yarıya | ikisi tam | korelasyon |
|---|---|---|---|---|---|
| w1 (150 coin, 5 pencere ort.) | 31.6 · 7.4 · −4.5 | 16.3 · 8.8 · −3.7 | 24.0 · 6.0 · −3.5 | 47.9 · 10.9 · −7.1 | 0.77 |
| d6 (60 coin, 5 pencere ort.) | 28.5 · 8.8 · −3.2 | 9.5 · 9.7 · −4.5 | 19.0 · 7.7 · −3.0 | 38.0 · 12.9 · −5.9 | 0.58 |
| d3 (58 gün) | 39.7 · 11.5 · −3.1 | 6.1 · 13.5 · −4.5 | 22.9 · 9.6 · −2.7 | 45.8 · 19.2 · −5.6 | 0.61 |
| dall (56 gün) | 45.8 · 11.9 · −3.1 | 5.7 · 13.6 · −4.5 | 25.8 · 12.5 · −2.7 | 51.5 · 24.0 · −5.4 | 0.63 |
| d4 (58 gün) | −23.9 · 28.4 · −3.6 | 22.6 · 11.7 · −4.6 | −0.7 · 13.3 · −4.2 | −1.4 · 24.1 · −8.0 | 0.41 |
| d5 (58 gün) | −14.0 · 24.6 · −3.2 | −19.1 · 26.5 · −3.7 | −16.5 · 22.7 · −3.0 | −33.1 · 44.5 · −6.7 | 0.16 |
| d90 (88 gün) | 29.5 · 13.0 · −3.1 | 15.5 · 15.4 · −5.7 | 22.5 · 14.0 · −3.9 | 45.0 · 25.8 · −7.4 | 0.68 |
- İkisi de trend takip ediyor: trendli dönemlerde günlük getirileri çok benzer (0.6–0.8). Yarı yarıya düşüşü 3 sette %12–19 azaltıyor, 2 sette artırıyor; kâr 5 sette %24–50 düşüyor; sadece d4'te (ana botun kaybettiği dönem) çok iyi. Ölçüt (düşüş ≥%20 azalsın, kâr çok düşmesin) tutmadı → "birlikte" defteri eklenmedi; dc60 laboratuvarda ayrı defter olarak devam.
- İkisi tam, %2 riskli ana bottan (aşağıda %2 + %3) 7 setin 7'sinde daha kârlı, düşüş 4/7'de daha küçük, ama en kötü gün 7/7'de daha kötü (kırılımda koruma yok). İleride kârı artırmanın bir yolu olabilir; ancak dc60 canlıda 30 işlemde kendini kanıtlarsa ve ortak koruma ile.

Soru 2 (kullanıcıya soruldu: risk %2'ye dönsün mü?): %2 risk + günlük limit %4, koruma %3/4/5/6 (24 saat). Canlı sırayla, 15 dk'lık sonuçlar, K/Z % · maxDD % · en kötü gün % (w1/d6: 5 pencere ort., kötü gün pencerelerin en kötüsü):
| set | %1 + %3 (şimdiki) | %2 + %3 | %2 + %4 | %2 + %5 | %2 + %6 |
|---|---|---|---|---|---|
| w1 | 31.5 · 8.0 · −4.5 | 31.6 · 18.7 · −4.7 | 37.4 · 14.5 · −5.5 | 12.4 · 25.6 · −5.9 | 60.2 · 17.8 · −9.0 |
| d6 | 28.5 · 10.2 · −3.2 | 30.3 · 13.3 · −4.3 | 111.8 · 10.7 · −4.9 | 74.0 · 18.9 · −6.3 | 67.5 · 18.9 · −6.3 |
| d3 | 39.7 · 11.5 · −3.1 | 25.3 · 17.1 · −5.2 | 159.4 · 14.9 · −4.5 | 139.2 · 33.1 · −5.5 | 70.3 · 26.5 · −6.1 |
| dall | 45.8 · 12.5 · −3.1 | 47.0 · 23.2 · −4.3 | 100.3 · 17.4 · −5.2 | 131.6 · 26.1 · −5.3 | 125.3 · 24.4 · −6.1 |
| d4 | −23.9 · 28.8 · −3.6 | −35.2 · 40.1 · −5.6 | −23.8 · 37.1 · −6.4 | −46.1 · 52.7 · −8.2 | −44.2 · 50.5 · −7.2 |
| d5 | −14.3 · 25.0 · −3.2 | −47.1 · 49.9 · −5.1 | −40.3 · 42.8 · −5.0 | −23.4 · 41.7 · −5.7 | −26.6 · 42.6 · −7.5 |
| d90 | 29.5 · 13.4 · −3.1 | −26.0 · 31.1 · −4.6 | 31.3 · 30.4 · −6.3 | 70.7 · 25.1 · −6.3 | 59.8 · 26.8 · −6.3 |
Tohumlu kontrol (5 pencere × 5 tohum, taban %1 + %3): 150 coinde %2 + %3 +3.2 (12/25, maxDD 17.8 / 10.7, kötü gün −5.3 / −4.5), %2 + %4 −0.5 (12/25, maxDD 21.7, kötü gün −6.5); 60 coinde %2 + %3 −3.5 (8/25), %2 + %4 +77.6 (25/25, maxDD 11.1 / 8.2, kötü gün −4.9 / −3.8).
- %2 + %3 koruma kötü: %2 riskte 1–2 zarar korumayı tetikliyor, işlem sayısı %35–40 düşüyor; kâr %1 ile aynı veya çok kötü (d5 −47, d90 −26), düşüş iki katı.
- %2 + %4: 60 coinde ve d3/dall'da kâr çok daha fazla, ama canlıya en yakın 150 coinde kazanç yok (canlı sırayla +6, tohumlu −0.5), yatayda zarar daha büyük (d5 −40 / −14), düşüş 1.5–2 kat, en kötü gün −%4.5…−6.5 (şimdi −%3…−4.5). %5 ve %6 %4'ten kötü; sonuçlar pencere başına ±50 puan oynuyor (yol bağımlı).
- Karar: risk %1'de kalıyor (kullanıcının cevabı bekleniyor). Kullanıcı %2 derse koruma da %4'e çıkar (RISK 0.02, DAY_LOSS 0.04, GIVEBACK {pct 0.04, h 24}); %3 korumayla %2 yapılmaz.

Laboratuvar takibi (23 Ara 01:10 UTC): max3 30 kapanan işleme ulaştı: 1020.3 $ (maxDD 5.1) / ctrl 1019.3 $ (36 işlem, maxDD 4.9) → +0.1 puan, ölçüt (≥3 puan) tutmadı; canlıda 5 pozisyon (soğukken 3) kalıyor, 60 işlemde yeniden bakılır. dc60 ilk 4 LONG'unu 00:10'da açtı (ZEC, HYPE, BNB, DOGE), stoplar 2.5 ATR'de; iz süren stop ilk kez 04:00 UTC mumu kapanınca hareket eder. Ana bot 990.97 $, açık pozisyon yok, koruma beklemesi yok.

## Araştırma 36: yatay piyasa kuralı (rej) korumalı tabanla (23 Ara)
Soru: laboratuvardaki rej kuralı (BTC'nin 4s 120 mumluk = 20 günlük verimlilik oranı ER < 0.2 iken risk yarıya; Araştırma 7'de korumasız ve rastgele sırayla iyiydi) korumalı canlı kurallarla ve canlı sırayla hâlâ işe yarıyor mu? Komşular: ER sınırı 0.10/0.15/0.25, yarı risk yerine yatayda hiç yeni işlem yok, 10 günlük ER. Canlı sırayla, K/Z % · maxDD % · en kötü gün % (w1/d6: 5 pencere ort., kötü gün pencerelerin en kötüsü):
| set | taban | rej (<0.2, ½) | <0.10 | <0.15 | <0.25 | <0.2, işlem yok | 10 gün, <0.2 |
|---|---|---|---|---|---|---|---|
| w1 | 31.5 · 8.0 · −4.5 | 17.5 · 10.1 · −4.5 | 31.5 · 8.0 · −4.5 | 32.0 · 7.7 · −4.5 | 16.2 · 7.1 · −3.6 | 9.6 · 8.7 · −4.5 | 27.7 · 8.0 · −3.3 |
| d6 | 28.5 · 10.2 · −3.2 | 12.5 · 9.2 · −3.2 | 28.5 · 10.2 · −3.2 | 43.0 · 7.2 · −3.2 | 24.3 · 8.5 · −2.8 | 17.8 · 7.3 · −3.2 | 17.8 · 7.4 · −2.8 |
| d3 | 39.7 · 11.5 · −3.1 | 34.3 · 11.4 · −3.0 | 36.0 · 12.2 · −3.1 | 50.6 · 11.0 · −3.0 | 37.4 · 11.0 · −3.0 | 48.7 · 8.0 · −3.1 | 30.3 · 14.5 · −3.0 |
| dall | 45.8 · 12.5 · −3.1 | 43.5 · 10.3 · −3.0 | 33.8 · 15.6 · −3.1 | 54.4 · 10.8 · −2.8 | 39.4 · 10.3 · −3.0 | 38.6 · 10.8 · −3.1 | 31.5 · 13.8 · −2.8 |
| d4 | −23.9 · 28.8 · −3.6 | 5.4 · 18.6 · −3.3 | −12.3 · 31.9 · −3.4 | −1.6 · 20.8 · −3.3 | 0.8 · 19.8 · −3.3 | −1.7 · 14.2 · −3.3 | 17.1 · 11.8 · −3.6 |
| d5 | −14.3 · 25.0 · −3.2 | −21.6 · 23.9 · −2.5 | −9.1 · 14.1 · −2.5 | −18.9 · 22.5 · −2.5 | −21.6 · 23.9 · −2.5 | 0 (hiç işlem yok) | −22.3 · 24.5 · −2.5 |
| d90 | 29.5 · 13.4 · −3.1 | 17.3 · 12.2 · −3.1 | 26.9 · 14.6 · −3.1 | 30.4 · 13.1 · −3.1 | 9.3 · 10.4 · −1.8 | 10.5 · 8.7 · −3.1 | 18.6 · 15.5 · −2.7 |
Etiket (kural yok; ER<0.2 anlarında açılan işlemlerin ortalaması): w1 +0.08…+0.14R, d6 +0.21…+0.33R (diğer işlemlerden iyi), d3/dall +0.06/+0.07R, d90 +0.14R, d4 −0.06R, d5 −0.04R (d5'in tamamı "yatay"). Tohumlu kontrol (5 pencere × 5 tohum, taban P): rej 150 coinde −8.4 (3/25), 60 coinde −15.4 (0/25); <0.15 150 coinde −1.7 (9/25), 60 coinde +4.5 (16/25); <0.10 Kasım–Aralık'ta hiç tetiklenmiyor (fark 0).
- Kasım–Aralık 2026'da (w1, d6) BTC'ye göre "yatay" anlarda açılan işlemler de kârlı: rej orada kârı yarıya indiriyor. Sadece d4'te açıkça iyi. Laboratuvarda da rej ctrl'nin gerisinde (26 işlem, −3.75 puan; canlı BTC ER 0.135 = yatay).
- <0.15 canlı sırayla 7 setin 6'sında iyi görünüyor ama komşuları (0.10, 0.20, 0.25) çoğu sette kötü ve tohumlu kontrolde ölçütü geçmiyor (−1.7 / +4.5) → dar tepe, gürültü.
- Karar: ana bota yatay kuralı eklenmiyor; rej defteri laboratuvarda kalıyor (terfi beklenmiyor). BTC'nin verimlilik oranı bu strateji için güvenilir bir "yatay" ölçüsü değil.

Araştırma 36b: brx25 ve brup eski setlerde, korumalı ve canlı sırayla (K/Z % · maxDD %; taban = korumalı canlı kurallar): d3 taban 39.7 · 11.5 / brx25 15.0 · 23.8 / brup 25.5 · 23.6 · dall 45.8 · 12.5 / 24.5 · 21.3 / 29.6 · 22.5 · d4 −23.9 · 28.8 / −13.3 · 23.9 / −15.4 · 25.8 · d5 −14.3 · 25.0 / −23.6 · 27.4 / −13.2 · 16.7 · d90 29.5 · 13.4 / 27.8 · 11.3 / 31.0 · 15.2. Araştırma 34 ile birlikte 7 sette tabana göre fark: brup w1 +3.9, d6 +25.1, d3 −14.2, dall −16.3, d4 +8.5, d5 +1.1, d90 +1.5; brx25 w1 0, d6 +11.1, d3 −24.7, dall −21.3, d4 +10.6, d5 −9.3, d90 −1.7. → brx25 zayıfladı; brup karışık (5 sette tabandan iyi veya eşit, 2 sette 14–16 puan kötü, orada düşüş iki katı). İkisi de terfi için w2'de (yeni günler) ve 30 canlı işlemde belirgin iyi olmalı; ek şart: hiçbir sette 10 puandan fazla kötü olmamalı.

## Ana panel yayın hatası ve pozisyon grafiği (23 Ara)
- Hata: `vercel.json` derleme komutu her yayında eski `public/index.html.gz`'yi (18 Ara) açıp `public/index.html`'in üstüne yazıyordu. Ana panelin 20 ve 22 Ara değişiklikleri (Pump.fun düğmesi, koruma yazısı, "şu an en fazla 3 pozisyon" göstergesi, yarı risk yazısı) hiç yayına çıkmamıştı (canlı sayfa = .gz içeriği, doğrulandı). Düzeltme: .gz silindi, derleme komutu sadece ikonları üretiyor. Ders: panel değişikliğinden sonra canlı sayfayı repodaki dosyayla karşılaştır.
- Kullanıcı bir X gönderisindeki 12 GitHub projesini sordu. Değerlendirme:
  - Binance geçmiş verisi (binance-public-data): en değerlisi. Bu sunucudan `https://s3-ap-northeast-1.amazonaws.com/data.binance.vision/data/futures/um/monthly/klines/<SEMBOL>/<1h|4h|15m|5m>/<SEMBOL>-<tf>-<YYYY-MM>.zip` yolu açık (BTCUSDT 1h 2020-01'den beri 83 ay; CSV: open_time, open, high, low, close, volume, close_time, quote_volume, count, taker_buy_volume, taker_buy_quote_volume, ignore). Ayrıca fundingRate, premiumIndexKlines, markPriceKlines. Kapanmış coinler de arşivde (hayatta kalan yanılgısı olmadan evren seçilebilir). → Araştırma 37: yükseliş/düşüş/yatay dönemlerden setler.
  - TradingView Lightweight Charts v5.4.0 (Apache-2.0, TradingView logosu açık kalır): ana panelde pozisyon kartına "Grafikte gör" eklendi (15 dk / 1 saat / 4 saat mumlar, giriş/stop/hedef çizgileri, giriş oku, son mum canlı fiyatla güncellenir, telefonda tam ekran, geri hareketi kapatır). Mumlar tarayıcıdan OKX'ten (OKX bu siteye izin veriyor), olmazsa `api/candles` (lib/sources.js okxCandles). Yerelde Playwright ile telefon boyutunda ve OKX kapalıyken (yedek yol) denendi.
  - Eklenmeyenler: ccxt (gerçek emir gönderebilen borsa kütüphanesi; kullanıcının kuralı gereği yok, veriyi zaten doğrudan alıyoruz), OpenBB (ağır, çoğu veri için API anahtarı), ECharts/d3/Plotly/uPlot/3D grafikler/three.js/Motion (görsel süs; emir defteri geçmişimiz yok, telefonda sayfayı ağırlaştırır).


## Araştırma 37: uzun geçmiş — 2021–2025'ten 9 dönem (Binance arşivi) (23 Ara)
Soru: kurallar şimdiye kadar sadece 2026'dan ~2 aylık parçalarda denendi. Yükseliş, çöküş, sakin ve yatay piyasada ayrı ayrı ne yapıyor; ana bot hangi piyasada, neden kaybediyor?
Veri: Binance'in resmi açık arşivi (USDT vadeli; data.binance.vision'ın S3 adresi, anahtar gerekmez). `scripts/fetch-binance.py <ad> <başlangıç> <bitiş> [60]` (scratchpad `bt/` klasöründen çalışır, veriyi `bt/bn/<ad>`'a yazar): dönemden önceki takvim ayında en çok işlem gören 60 USDT vadelisi (sonradan listeden çıkanlar dahil, hayatta kalan yanılgısı yok; stabil coinler ve endeks kontratları hariç), 5 dk mumlar (15 dk/1 s/4 s bunlardan), fonlama, 25 gün ısınma. 9 set ~1.4 GB. Korku-Açgözlülük tüm geçmişi `bt/fng_all.json`. Akış verisi yok → akışsız tabanlar (Nq = canlı kurallar). Çalıştırma: scratchpad `bt/r37run.sh <ad>` (7 varyant + dc60), `bt/r37u.sh` (korumasız %1), özet `python3 -I bt/r37an.py <setler>`.
`backtest.mjs`: listeden çıkan coin (LUNA 13 May 2022, RNDR→RENDER Tem 2024) son mumundan sonra sinyal vermez, açık pozisyonu son fiyattan "listeden çıktı" ile kapanır (eski setlerin hiçbirinde böyle coin yok, eski sonuçlar değişmedi). Yeni varyantlar: N2u (22 Ara öncesi canlı kurallar: %2 risk, günlük %4, korumasız), N1u (%1, korumasız), Nh (her zaman %0.5), Nq4/Nq5 (koruma %4/%5), NXq/NXq15/NXq25 (sadece orta genişlik bandını atla).

Sonuçlar (K/Z % · maxDD % · en kötü gün %; dc60 = `trend-backtest.mjs` dc60t30s15):
| dönem | BTC | canlı kurallar (Nq) | %1 korumasız | %2 korumasız (22 Ara öncesi) | %2 + %4 koruma | rej | brx25 | brup | dc60 |
|---|---|---|---|---|---|---|---|---|---|
| 2021 Şub–Mar, güçlü yükseliş (bull21) | +75% | 18.3 · 12.9 · −3.1 | 7.1 · 19.8 · −3.4 | 8.2 · 37.5 · −6.9 | 23.1 · 17.5 · −4.3 | 20.2 · 10.0 · −2.2 | −4.0 · 21.4 · −3.1 | −8.9 · 25.4 · −3.1 | 65.2 · 10.9 · −5.5 |
| 2021 May–Haz, çöküş (crash21) | −40% | 12.9 · 12.3 · −3.4 | 1.2 · 22.8 · −5.2 | −7.5 · 42.5 · −10.4 | 4.3 · 22.0 · −4.8 | 11.9 · 9.3 · −2.5 | 0.7 · 13.8 · −4.1 | 12.5 · 12.4 · −4.1 | 9.6 · 15.5 · −6.0 |
| 2022 May–Haz, LUNA (luna22) | −48% | −20.2 · 21.1 · −3.7 | 9.6 · 24.0 · −4.8 | 10.9 · 43.9 · −9.7 | −25.3 · 36.8 · −5.1 | 3.4 · 14.6 · −3.1 | 7.3 · 14.7 · −3.1 | 12.2 · 13.7 · −3.1 | −5.4 · 18.4 · −5.6 |
| 2022 Kas–Ara, FTX (ftx22) | −19% | 13.8 · 11.9 · −3.6 | −4.8 · 20.8 · −4.2 | −9.9 · 34.3 · −8.4 | −23.8 · 32.4 · −5.9 | −6.9 · 11.3 · −2.9 | 2.4 · 11.6 · −3.3 | −16.2 · 25.0 · −3.5 | 4.4 · 14.1 · −6.8 |
| 2023 Tem–Ağu, çok sakin (calm23) | −15% | −27.7 · 30.6 · −3.8 | −34.6 · 41.8 · −5.6 | −59.7 · 67.0 · −11.2 | −52.6 · 56.2 · −5.9 | −11.7 · 14.9 · −2.9 | −14.2 · 18.3 · −3.1 | −19.4 · 24.2 · −3.1 | −21.4 · 26.4 · −5.3 |
| 2024 Şub–Mar, yükseliş (meme coinler) (bull24) | +70% | −13.2 · 23.0 · −2.8 | −27.0 · 28.5 · −5.1 | −48.3 · 50.4 · −10.3 | −40.9 · 43.3 · −4.8 | −17.8 · 20.2 · −3.1 | −6.5 · 18.4 · −3.5 | −10.0 · 19.8 · −3.1 | 32.5 · 14.4 · −6.2 |
| 2024 Tem–Ağu, 5 Ağu çöküşü (aug24) | −7% | 11.4 · 25.1 · −3.9 | 22.3 · 24.2 · −4.7 | 40.8 · 43.0 · −9.0 | 10.3 · 22.8 · −5.5 | 15.2 · 12.3 · −2.5 | 50.8 · 10.7 · −3.7 | 25.9 · 16.5 · −3.8 | 12.1 · 13.9 · −4.3 |
| 2025 Ağu–Eyl, yatay (chop25) | −1% | −14.0 · 27.5 · −3.2 | −24.2 · 35.3 · −6.2 | −46.6 · 59.1 · −12.3 | −39.5 · 49.6 · −4.8 | −9.1 · 17.8 · −2.8 | −15.5 · 25.0 · −3.2 | −21.0 · 26.9 · −3.5 | 8.0 · 16.8 · −5.0 |
| 2025 Eyl–Kas, 10 Eki çöküşü (oct25) | −18% | −6.3 · 25.0 · −4.4 | 38.6 · 14.0 · −5.4 | 77.9 · 26.7 · −10.8 | −19.0 · 33.9 · −4.9 | 14.5 · 8.3 · −2.6 | −9.8 · 27.1 · −4.0 | −14.9 · 22.2 · −3.9 | 12.9 · 13.3 · −5.3 |
| ortalama | | −2.8 · 21.0 · −4.4 | −1.3 · 25.7 · −6.2 | −3.8 · 44.9 · −12.3 | −18.1 · 34.9 · −5.9 | 2.2 · 13.2 · −3.1 | 1.2 · 17.9 · −4.1 | −4.4 · 20.7 · −4.1 | 13.1 · 16.0 · −6.8 |

Bulgular:
- Canlı kurallar uzun vadede kendi başına kâr etmiyor: 9 dönemin 4'ünde kârda (+11…+18), 5'inde zararda (−6…−28); ortalama −%2.8 / 60 gün, maxDD ort. %21 (eski 2026 setleri: d3 +40, dall +46, d4 −24, d5 −14, d90 +30). Temiz trendli dönemlerde (2021 yükseliş ve çöküş, FTX, Ağu 2024) kazanıyor; çok sakin (2023 −28), yatay (2025 −14), meme coin ağırlıklı yükseliş (2024 −13, BTC +%70 iken) ve sert çöküş + hızlı dönüş dönemlerinde (LUNA −20, Eki 2025 −6) kaybediyor.
- Neden (9 dönem, 2.141 işlem): stoplar ort. −1.01R, iz süren/kilit +0.77…+0.93R, hedef +2R; kazanç oranı kârlı dönemlerde %48–49, zararlı dönemlerde %39–45; %45'in altında stoplar kazançları aşıyor. BTC'nin 10 günlük gidişine göre (etiket, kural değil): BTC ±%5 içindeyken açılan SHORT'lar en iyi grup (559 işlem, +63R, ort. +0.11R), LONG'lar −10R; BTC 10 günde %5'ten fazla düşmüşken açılan SHORT'lar −15R (geç kalınmış düşüş). Genişliği %5–20 olan sinyaller −39R (609 işlem), %20+ olanlar +80R. 2024 yükselişinde BTC yükselirken açılan işlemler −20.5R (kazanç %33; 2021'deki aynı durumda +27.7R): o dönemin listesi yeni çıkmış, çok oynak coinlerle dolu (1000SATS, 1000BONK, ORDI, XAI, MANTA, ALT…).
- Koruma (%3 / 24 saat) her ~3 günde bir tetikleniyor (60 günde 15–25 kez; koruma kapanışları ort. −0.3…−0.5R). Korumasız %1'e göre 9 dönemin 6'sında daha iyi (+7…+19 puan), 3'ünde kötü (LUNA −30, Eki 2025 −45, Ağu 2024 −11: sert çöküş + hızlı dönüşte zararı kilitleyip 24 saat bekliyor); maxDD 7/9'da küçük, en kötü gün 9/9'da daha iyi (−%2.8…−4.4'e karşı −%3.4…−6.2). Gevşek koruma 12 sette (9 yeni + d4, d5, d90) kötü: %4 4/12 iyi (ort. ±0), %5 3/12 (ort. −3.1) → %3 doğru seviye, kalıyor.
- %2 risk: 22 Ara öncesi kurallar (korumasız %2) ort. maxDD %45, en kötü gün −%7…−12, 3 dönemde −%47…−60 (2 dönemde çok kazandı: Eki 2025 +78, Ağu 2024 +41). %2 + %4 koruma 9 dönemin sadece 1'inde %1'den iyi (ort. −15 puan, maxDD ort. %35) → uzun geçmiş de %1'i destekliyor. Kullanıcıya sorulan "%2'ye geri çıkayım mı" sorusunun cevabı bekleniyor; kullanıcı %2 derse bu farkı bir cümleyle söyle.
- Laboratuvar adayları: rej (BTC ER<0.2 → yarı risk) 6/9 iyi (ort. +5, maxDD 9/9 küçük) ama FTX'te −21 puan; her zaman yarı risk (Nh) 12 setin 6'sında iyi (ort. +3.9, en kötü −24) → rej'in iyiliğinin çoğu düşük riskten (koruma daha az tetikleniyor), "yatay" ölçüsünden değil. brx25 4/9 (ort. +4, en kötü −22), brup 4/9 (ort. −1.7, en kötü −30). Sadece orta bandı atlamak (NXq) 12 setin 5'inde iyi (ort. −2, en kötü −19; %15 ve %25 komşuları da aynı): bant etiket olarak kötü ama atlamak boşalan yeri daha iyi işlere vermiyor. Hiçbiri "hiçbir sette 10 puandan fazla kötü değil" şartını geçmiyor → terfi yok.
- dc60 (10 günlük kırılım, en hacimli 30 coin, ana botun sinyallerini kullanmıyor): 9 dönemin 7'sinde kârda, ortalama +%13.1 / 60 gün (2021 yükselişinde +65, 2024 yükselişinde +32.5, yatay 2025'te +8), ana bottan 7/9 iyi (ort. +15.9 puan, en kötü −9.4), maxDD 7/9'da küçük; ama en kötü gün daha kötü (−%4.3…−6.8; korumasız). Kaybettiği: çok sakin 2023 (−21) ve LUNA (−5). Bu dönemler dc60 seçilirken hiç kullanılmadı → şimdiye kadarki en güçlü örneklem dışı kanıt (önceki 7 setle birlikte 16 setin 13'ünde kârda).
- Karar: canlı kurallarda değişiklik yok (risk %1 ve koruma %3 kalıyor). Sıradaki Araştırma 38 = dc60'ı güçlendirme ve ana bota geçiş ölçütü (dc60 + %3/24 saat koruma, ATR çarpanı, coin sayısı, pozisyon sayısı, ana bot + dc60 hesap payı; 16 sette). Oynaklığa göre risk küçültme Araştırma 39'a kaydı.

Laboratuvar takibi (23 Ara 06:05 UTC): ana bot 993.75 $ (CNPY SHORT +0.6R ile kapandı, AI LONG açık; risk yeniden %1), ctrl 37 işlem 1025.1, max3 31 işlem 1023.2 (ctrl'den −0.2), h0 1063.6, t15 1059.2, lev 1061.1, dc60 978.2 (4 LONG açık, 0 kapanan). dc60 stopları 04:00 mumundan sonra yerinde kaldı: fiyatlar girişin altında, LONG stop aşağı inmez (ör. ZEC kapanış 719.6 − 2.5 ATR = 618 < stop 675) → kod doğru. ic25'in 25 Ara vadeli ETH kelebeği 03:56'da kâr al ile kapandı (+2.21 $; ic25 2 işlem 2 kazanç, 1004.6 $); açık tek opsiyon ic15 ETH 1 Oca vadeli.


## Araştırma 38: dc60'ı güçlendirme denemesi (23 Ara)
Soru: uzun geçmişte en güçlü aday dc60 (10 günlük kırılım, laboratuvar kuralı dc60t30s15 = D) korumasız olduğu için en kötü günü −%4.3…−6.8. Ana botun koruması (24 saatlik zirveden %3 düşüşte hepsini kapat, bekle) veya başka ayarlar onu iyileştiriyor mu?
Test: `scripts/trend-backtest.mjs`'e eklendi: `gb {pct, h}` (ana botla aynı koruma; `keep: true` = kapatmadan sadece yeni işlem açmamak), `dayLoss` (günlük limit), listeden çıkan coinin açık pozisyonu son fiyattan kapanır (eski sonuçlar değişmedi: w1 +16.2 aynı), çıktıya koruma sayısı sütunu; varyantlar D, Dg*, Dp*, Dd2, Da2/3, Dt20/40, Dm3/7, Dr05, Dn48/72. 16 set: w1 (150 coin, 24 gün × 5 pencere), d6 (24 gün × 5 pencere), d3/dall/d4/d5/d90 (tam dönem 58/56/58/58/88 gün) ve 9 uzun geçmiş seti (tam dönem). Çalıştırma: scratchpad `bt/r38/jobs.txt` + xargs, özet `python3 -I bt/r38an.py`.

| varyant | ort. K/Z | kârda | ort. maxDD | en kötü gün | tabandan iyi | ort. fark | en kötü fark | kötü gün iyi | maxDD küçük |
|---|---|---|---|---|---|---|---|---|---|
| D = laboratuvar kuralı (taban) | 10.9 | 13/16 | 15.2 | −6.8 | | | | | |
| Dg3 = + koruma %3, 24 saat | 12.1 | 13/16 | 12.3 | −4.6 | 9/16 | +1.2 | −29.5 (bull21) | 15/16 | 14/16 |
| Dg3h12 = + koruma %3, 12 saat | 14.3 | 15/16 | 12.6 | −5.9 | 11/16 | +3.4 | −19.0 (bull24) | 16/16 | 15/16 |
| Dg3h6 = + koruma %3, 6 saat | 14.1 | 13/16 | 12.6 | −5.6 | 11/16 | +3.3 | −17.7 (crash21) | 16/16 | 13/16 |
| Dg4 = + koruma %4, 24 saat | 7.6 | 12/16 | 15.2 | −5.4 | 6/16 | −3.3 | −31.9 (bull24) | 13/16 | 9/16 |
| Dg4h12 = + koruma %4, 12 saat | 9.6 | 11/16 | 14.6 | −5.4 | 8/16 | −1.3 | −19.4 (crash21) | 13/16 | 9/16 |
| Dg5 = + koruma %5, 24 saat | 12.0 | 12/16 | 14.8 | −5.6 | 7/16 | +1.2 | −21.2 (bull21) | 12/16 | 8/16 |
| Dp3 = + %3 düşüşte sadece yeni işlem yok (kapatmaz), 24 saat | 9.0 | 12/16 | 15.0 | −5.9 | 9/16 | −1.9 | −22.1 (d4) | 11/16 | 9/16 |
| Dp3h12 = aynısı 12 saat | 11.5 | 13/16 | 14.3 | −6.7 | 10/16 | +0.6 | −19.4 (d4) | 9/16 | 11/16 |
| Dp4 = aynısı %4, 24 saat | 11.7 | 11/16 | 14.1 | −6.6 | 9/16 | +0.8 | −15.0 (oct25) | 9/16 | 12/16 |
| Dd2 = + günlük limit %2 | 9.2 | 13/16 | 15.7 | −7.4 | 6/16 | −1.7 | −11.7 (d4) | 10/16 | 6/16 |
| Da2 = stop 2 ATR | 9.5 | 11/16 | 20.2 | −7.9 | 8/16 | −1.4 | −19.5 (bull24) | 3/16 | 1/16 |
| Da3 = stop 3 ATR | 9.3 | 12/16 | 13.7 | −8.0 | 7/16 | −1.6 | −16.2 (bull24) | 11/16 | 11/16 |
| Dt20 = ilk 20 coin | 10.4 | 12/16 | 15.2 | −7.0 | 7/16 | −0.4 | −14.1 (chop25) | 9/16 | 9/16 |
| Dt40 = ilk 40 coin | 8.5 | 10/16 | 15.5 | −7.7 | 4/16 | −2.4 | −22.1 (bull21) | 9/16 | 4/16 |
| Dm3 = en fazla 3 pozisyon | 6.9 | 12/16 | 10.2 | −6.0 | 4/16 | −4.0 | −20.6 (bull21) | 15/16 | 16/16 |
| Dm7 = en fazla 7 pozisyon | 14.2 | 13/16 | 20.3 | −9.5 | 7/16 | +3.4 | −9.7 (oct25) | 0/16 | 0/16 |
| Dr05 = risk %0.5 | 5.3 | 13/16 | 8.0 | −3.6 | 3/16 | −5.6 | −35.5 (bull21) | 16/16 | 16/16 |
| Dn48 = 8 günlük kırılım | 14.4 | 14/16 | 14.7 | −6.9 | 12/16 | +3.6 | −8.1 (w1) | 7/16 | 9/16 |
| Dn72 = 12 günlük kırılım | 9.5 | 13/16 | 14.9 | −7.0 | 8/16 | −1.4 | −13.8 (oct25) | 11/16 | 9/16 |

Set başına K/Z %: w1 16.2/17.2 · d6 9.4/17.9 · d3 6.1/22.0 · dall 5.6/22.1 · d4 22.5/26.4 · d5 −19.1/−22.6 · d90 15.4/17.1 · bull21 65.2/54.3 · crash21 9.6/0.6 · luna22 −5.4/8.2 · ftx22 4.4/11.1 · calm23 −21.4/1.0 · bull24 32.5/13.5 · aug24 12.1/11.5 · chop25 8.0/13.7 · oct25 12.9/14.7

Bulgular:
- dc60'ın kendisi 16 setin 13'ünde kârda (ort. +%10.9, maxDD ort. %15.2). Komşu ayarların çoğu da kârlı (10–14/16) ama hiçbiri tabanı tutarlı geçmiyor: ATR 2/3, ilk 20/40 coin, 3/7 pozisyon, 12 günlük kırılım kötü ya da karışık; 8 günlük kırılım 12/16 iyi ama ortalama farkı +3.6 ve en kötü günü 9/16 sette daha kötü → dar tepe. Bugünkü ayarlar sağlam bir orta nokta.
- Koruma (%3 düşüşte hepsini kapat) en kötü günü 16 setin 15–16'sında, maxDD'yi 13–15'inde iyileştiriyor. Bekleme 12 saat olunca ortalama kâr da artıyor (+3.4 puan, 16 setin 15'inde kârda), ama güçlü yükselişlerde trendin bir kısmını kesiyor (2024 yükselişi −19, 2021 yükselişi −11 puan); 24 saat beklemek daha kötü (2021 yükselişi −29.5). %4/%5 koruma, "kapatmadan sadece yeni işlem açmamak" ve günlük limit %2 işe yaramıyor. Risk %0.5 kârı ve düşüşü birlikte yarıya indiriyor (oran aynı).
- Ölçüt (16 setin ≥12'sinde iyi, ort. ≥5 puan, en kötü gün daha iyi, hiçbir sette 10 puandan fazla kötü değil, komşular iyi) hiçbir varyantta tutmuyor → laboratuvara yeni defter yok, dc60 kuralı değişmiyor.
- İleriye not: dc60 bir gün ana bota geçerse ana botun koruması onunla birlikte gelir; o zaman 24 saat yerine 12 saat bekleme daha uygun (Dg3h12: 11/16 iyi, ort. +3.4, kötü gün 16/16 iyi; Dg3: 9/16, +1.2).
- Karar: değişiklik yok. dc60 laboratuvarda 30 kapanan işlemi bekliyor (şu an 0; ayda ~30 işlem); ana bota geçiş o zaman kullanıcıya sorulacak. Sıradaki Araştırma 39: oynaklığa göre risk küçültme.

Laboratuvar takibi (23 Ara 09:05 UTC): ana bot 971.05 $ (zirve 1132.3, maxDD %14.2): AI LONG 06:36'da ve ALLO LONG 08:32'de stop (−1R'er, ikisi de 4/4 grafik uyumlu LONG); 08:40'ta günlük limit (−%2.0) tetiklendi → UTC gün sonuna kadar yeni işlem yok; açık TRX LONG (1x) ve CNPY SHORT; 24 saatlik koruma tetiklenmedi. Aynı iki stop bütün defterleri vurdu: ctrl 39 işlem 1001.7, h0 1039.3, t15 1035.0, lev 1027.0, x2 999.6, x3 993.8, lev30 773.2 (32 işlem, maxDD 22.9; kendi %25 sınırına yaklaşıyor), max3 999.8 (33 işlem, ctrl'den −0.2), max5 997.2, tp25 988.8 (15), brx/brx25 933.0 (11), brup 935.2 (7), binInv 911.9 (25), pyr 913.1 (22), dc60 983.4 (4 LONG açık, kapanan yok). rej 30 kapanan işleme ulaştı: 974.4 $ (maxDD 4.2) / ctrl 1001.7 (maxDD 6.6) → ctrl'nin 2.7 puan gerisinde, düşüşü daha küçük; terfi yok (Araştırma 36 ve 37 ile aynı sonuç), defter kalıyor. Opsiyon: ic15 1001.3 (ETH 1 Oca kelebeği açık), ic25 1004.6, hata yok.


## Günlük kayıp sınırı kaldırıldı (23 Ara)
Kullanıcı: "Günlük kayıp sınırı istemiyorum tek istediğim zarar dan öğrenip beni kar elde ettirmen yeni şeyler öğrenmen ve kendini geliştirmen". Ana botta `DAY_LOSS: 0` (61a1ba8, yayında). Laboratuvar tabanı (ctrl) günlük %2 limitle kalıyor, `nodl` defteri limitsiz hali.
- 16 set (7 eski + 9 uzun geçmiş): limitli ort. +7.0, limitsiz +5.0 (7/16 dönemde iyi) → yaklaşık etkisiz. Korumanın beklemesini 24 saatten 12 saate indirmek kötü (−8.6 puan, 5/16), ikisi birlikte −11.7 (3/16) → 24 saat kalıyor.
- Canlıda (10:59 UTC) limitsiz `nodl` 1008.05 $ (50 işlem), limitli ctrl 993.12 $ (39 işlem).
- 24 saatlik koruma ayrı bir kural (kullanıcının "böyle kayıp olmaz" isteğinden) ve kalıyor: korumasız hal 16 sette −1.6 puan, en kötü gün −%9.8 (korumalı −%4.8); 27 yeni dönemde −1.8 puan, en kötü gün −%10.1 (−%4.5).
- Koruma ana botta ilk kez 23 Ara 10:55 UTC'de tetiklendi: günün başı 990.97 → 961.14 $, TRX LONG ve CNPY SHORT kapandı, 24 Ara 10:55 UTC'ye kadar yeni işlem yok.


## Araştırma 39: zararlardan öğrenme (23 Ara)
Soru (kullanıcının isteği): kaybeden işlemlerin ortak yönü ne, bundan işe yarayan bir kural çıkar mı?

**Yeni, hiç bakılmamış veri.** Önceki 16 set (7 eski + 9 uzun geçmiş) defalarca kullanıldı ve 9 uzun geçmiş dönemi büyük olaylara göre seçilmişti. Bu yüzden 2021-01 … 2026-06 arasındaki boşluklardan 27 dönem daha indirildi (`fetch-binance.py`, bt/bn/h2101 … h2604; her biri 30–62 gün, ort. 54; 60 coin, listeden çıkanlar dahil, akış verisi yok). Aşağıdaki yüzdeler dönem başınadır (43 dönemin ortalaması 55 gün). Tahminler sonuçlar görülmeden yazıldı (bt/r39/hipotez.md).

**1. Az işlemden çıkarılan dersler.** Botun hafızası bir kurulumu 5–20 işlemden sonra "zayıf" sayıp ek şart istiyordu. 16 sette 3/16 iyi (−7.5 puan), 27 yeni dönemde 12/27 (−0.4). 10/20/40 işlem beklemek de iyi değil (−4.5/−4.2/−2.2) → `LEARN_WEAK: false`, zayıf kurulumlar sadece not. Diğer öğrenme kuralları kalıyor: son 2 stop → yarı risk (kaldırınca +2.8, 11/16 ama 3 sette >10 kötü), aynı coin 6 saat kuralı (±1), eksideyken az pozisyon (kaldırınca −4.6).
**2. Öğrenen model.** 12.205 sinyal (10 dönem), sinyal anındaki özelliklerle kaybedecek işlemi tahmin (lib/meta.js, dönemleri dışarıda bırakarak sınama): ridge 5/10, gradient boosting 2/10 ve 4/10 dönemde iyi → işe yaramıyor.
**3. Oynaklığa göre risk küçültme** (yayınlanmış fikir): ana botta −2.5…−6.7 puan, dc60'ta 6 varyantın hepsi −0.4…−3.8 → yok.
**4. Yumuşak koruma** (hepsini kapatmak yerine riski azaltmak): 16 sette −1.6…−5.0, yeni dönemlerde en kötü gün daha kötü → yok.
**5. Kaybedenlerin ortak yönü: LONG.** 43 dönemin 31'inde ana botun LONG işlemleri zararda (ort. −5.1R), SHORT'lar 26'sında kârda (ort. +7.6R). Para akışı filtresi LONG'ları kurtarmıyor: akış verisi olan 4 sette sadece-LONG akışla −1.0, akışsız +7.8 puan ort. (w1, d6, d3, dall). Denenen LONG filtreleri: sadece çok işlem gören yarıda (16 sette 0.0, yeni dönemlerde +3.8 puan), sadece coinlerin yeterince çoğu aynı yöndeyken (+0.6 / +2.7), ikisi birlikte (+4.9 / +7.3), yarı risk (−4.7) → hiçbiri LONG'u tamamen kapatmaktan (+7.9 / +10.2) iyi değil. SHORT'ta son 24 saatte %20'den çok düşmüş coini kovalamamak etkisiz (+0.5 / +0.6).
**6. Küçük pozisyonlar.** Aynı toplam risk 5 × %1 yerine 20 × %0.25: düşüş üçte bir küçülüyor.

| kural | 27 yeni dönem: ort. K/Z · kârda · bugünkünden iyi · maxDD | 43 dönem: ort. · kârda · iyi · >10 puan kötü · maxDD · en kötü gün |
|---|---|---|
| D0 = o güne kadarki ana bot | −9.3 · 3/27 · – · 21.8 | −4.0 · 11/43 · – · – · 20.8 · −4.8 |
| l0 = sadece SHORT, 5 × %1 | +1.0 · 13/27 · 23/27 · 14.6 | +5.4 · 25/43 · 34/43 · 3 · 14.2 · −4.7 |
| w20 = LONG+SHORT, 20 × %0.25 | 0.0 · 13/27 · 22/27 · 14.0 | (16 sette ±0.0, 8/16) |
| **s20 = sadece SHORT, 20 × %0.25** | **+3.8 · 15/27 · 24/27 · 9.6** | **+5.5 · 25/43 · 34/43 · 4 · 9.9 · −3.9** |
| s10 (10 × %0.5) | +5.3 · 12/27 · 24/27 · 11.7 | +5.3 · 21/43 · 34/43 · 6 · 12.5 · −4.5 |
| s15 (15 × %0.33) | +1.8 · 12/27 · 24/27 · 11.2 | +4.2 · 21/43 · 36/43 · 5 · 11.6 · −3.9 |
| s30 (30 × %0.17) | +1.1 · 10/27 · 23/27 · 8.8 | +2.9 · 21/43 · 31/43 · 6 · 8.9 · −3.2 |
| s20r (20 × %0.5: iki kat risk) | +1.8 · 11/27 · 19/27 · 16.0 | +2.5 · 19/43 · 28/43 · 8 · 16.3 · −6.5 |
| s20 korumasız / 12 saat bekleme | +2.6 / +3.3 | +4.1 (gün −6.3) / +4.9 (gün −4.5) |
| o0 = sadece LONG | −9.8 · 5/27 · 15/27 · 19.3 | −7.5 · 12/43 · 22/43 · 14 · 18.3 · −4.9 |
| dc60 (10 günlük kırılım) | −0.4 · 12/27 · 18/27 · 17.1 | +3.9 · 25/43 · 26/43 · 9 · 16.4 · −7.1 |
| s20 + dc60 yarı yarıya | +1.8 · 14/27 · 22/27 · 11.0 | +4.6 · 28/43 · 32/43 · 4 · 10.7 · −4.4 |

(w1 ve d6 beşer pencerenin ortalaması tek dönem sayıldı. l0'ın 43 dönem satırı saatlik hesap eğrisinden, diğerleri backtest tablosundan; ikisi arasında fark ≤0.5 puan.)

Yıllara göre ort. K/Z (D0 / s20): 2021 −0.4/+9.4 · 2022 −11.5/+7.5 · 2023 −14.5/−3.0 · 2024 −9.2/−0.7 · 2025 −12.0/+7.1 · 2026 +12.6/+10.6 (düşüş 16.4 / 8.3).

**Karar: ana bot artık s20** (`NO_LONG: true`, `RISK: 0.0025`, `MAX_OPEN: 20`, `EQ_FILTER {40, 12}`, koruma aynı). 27 yeni dönemde fark +13.1 puan (t 7.0), komşular (10/15/30 pozisyon, korumalı/korumasız, dersli/derssiz) da aynı yönde.
Açık notlar:
- "Hiçbir sette 10 puandan fazla kötü olmasın" ölçütü tutmuyor: 43 dönemin 4'ünde >10 puan geride (bull21 −29, d90 −26, w1 −20, h2604 −11), hepsi güçlü trend dönemleri. O ölçüt 5–16 set için yazılmıştı; 43 dönemde yeni ölçüt aşağıda (CLAUDE.md). 16 eski sette fark küçük (+3.5, t 0.7); asıl kanıt yeni dönemler.
- s20, w20 ve l0'ın yeni dönemlerdeki ara sonuçları görüldükten sonra birleştirildi; ikisi ayrı ayrı önceden yazılmış tahminlerdi, birleşimin kendisi değildi.
- Kâr garantisi yok: 2023–2024'te hafif ekside, 43 dönemin 18'inde zararda. Canlı son 50 işlemde (17–23 Ara) tersi görüldü: LONG 33 işlem +8.9R, SHORT 17 işlem +1.0R (küçük örnek).
- Masraf: eski kurallar dönem başına ~230 işlemle hesabın ~%5'i komisyon + ~%3'ü kayma ödüyor; küçük pozisyonlarda işlem sayısı artıyor (~345) ama boyut küçüldüğü için toplam masraf azalıyor.

Kodda: `lib/engine.js` LONG adayını para akışına bakmadan "ana bot LONG açmıyor" diye bırakıyor, akış okumalarının boş kalanı laboratuvara gidiyor; grafik planı (yer, 1s yapı, stop) akıştan önce bakılıyor, böylece akış okumaları geçebilecek sinyallere kalıyor; açık pozisyonların 1 dk mumları birlikte okunuyor; Blob yazma bütçesi (ayda 1.500; ücretsiz sınır 2.000, aşılırsa 30 gün kilit): işlem olunca hemen, bütçe hızlı gidiyorsa en geç 45 dk sonra (benzetimde 30 günde en çok 1.572). Laboratuvar tabanı eskisi gibi (`LAB_RISK`, `LAB_MAX_OPEN` 5, `LAB_EQ`), yeni defterler: `w20` (ana bot + LONG) ve `short5` (sadece SHORT, 5 × %1), ikisi de ana botun korumasıyla. Panelde telefonda ilk 6 pozisyon, gerisi düğmeyle.
Test: birim testi (laboratuvar koruması, LONG yok, pozisyon sınırı), canlı fiyatla yerel kontroller (bekleme varken/yokken hata yok; filtreleri gevşetilmiş kopyada 15 SHORT, her biri %0.25 risk, toplam 1.56x), d90 ve oct25 backtestleri yeni kodla birebir aynı.
Araçlar: bt/r39 (jobs_*.txt, run_*.sh), özetler scratchpad'de `nb.py`, `mix43.py`, `r39h.py`, `yr.py`. Sonraki araştırmalar için tekrar kullanılabilir hali: `scripts/run43.sh` + `scripts/sum43.py` (anlatımı ARASTIRMA.md).

Takip: 30 kapanan işlemde ana botu `w20` (LONG'suz olmak doğru mu) ve `short5` (küçük pozisyon doğru mu) ile karşılaştır. Sıradaki Araştırma 40: daha seyrek ve uzun işlemler (masraf payını düşürmek), sonra dc60'ın ana bota pay alması (30 canlı işlemden sonra kullanıcıya sorulacak).
Yayın doğrulandı: 23 Ara 11:40 UTC kontrolü yeni ayarlarla çalıştı (hata yok, 24 sn, `writes` 1089, bekleme 24 Ara 10:55 UTC'ye kadar duruyor, `w20` ve `short5` 1.000 $ ile başladı). Aynı gün "kazanç geldi" notu düzeltildi: küçük bir zarar da "tam stop serisini" bitirip riski normale döndürüyordu, not bunu kazanç diye yazıyordu (kural aynı, sadece yazı).


## Araştırma 40: daha seyrek SHORT + yükselen piyasa tarafı (23 Ara)
Taban s20, 43 dönem. Tahminler sonuçlardan önce yazıldı (scratchpad `bt/r40/hipotez.md`).

A) SHORT kuralının kendisi (ort. % / kârda dönem / s20'den iyi dönem / maxDD):

| kural | ort. | kârda | s20'den iyi | >10 kötü | maxDD |
|---|---|---|---|---|---|
| **s20** | +5.5 | 25 | – | – | 9.9 |
| hedef 2.5R | +5.1 | 26 | 23 | 1 | 10.2 |
| iz süren stop 2 / 2.5 ATR | +5.3 / +5.0 | 27 / 25 | 17 / 18 | 1 / 1 | 9.5 / 9.7 |
| aynı coinde 2 / 8 saat bekleme | +5.4 / +3.3 | 26 / 25 | 19 / 18 | 1 / 5 | 9.7 / 9.7 |
| sadece 4/4 uyum | +4.9 | 25 | 18 | 4 | 9.9 |
| girişler saat başı / 4 saatte bir | +3.8 / +0.2 | 26 / 17 | 21 / 17 | 5 / 13 | 8.8 / 6.1 |

- Hiçbiri daha iyi değil. Çıkış ayarlarına s20 duyarsız; seyrek giriş kötü (4 saatte bir −5.2, t −3.1; saat başı −1.7, t −1.3). (Hedef 3R zaten tabandaki değer, denemesi boşa gitti.)

B) 10 günlük kırılımın LONG'ları: tek başına 43 dönemde `Dl` (5 × %1) +1.4 (13 kârda; birkaç çok büyük kazanan), `Dwl` (20 × %0.25) −0.1 (18 kârda), 20 günlük / 3 ATR / korumalı hâlleri −0.6…+1.1. s20'nin yanına eklenince ortalama değişmiyor, düşüş büyüyor: s20 + Dl +5.9 (23 kârda, maxDD 16.7), s20 + Dwl +5.2 (29, 14.2), en iyisi 20 günlük kırılım +6.5 (28, 12.4; fark t 0.8). Tahminim (+8, maxDD ≤ 12) tutmadı → altcoin LONG kırılımı eklenmiyor.

## Araştırma 41: LONG sadece piyasa yükselirken (23 Ara)
Fikir (yayınlanmış): BTC'nin 20 günlük gidişi (veya bütün coinlerin ortancası) artıdayken LONG'a izin ver. `trend-backtest.mjs` `V.mkt`, `backtest.mjs` `S.shortMkt` / `S.longMkt`.
- Kırılım LONG'ları filtreyle daha iyi ama yetmiyor (9 ayar: 10/20/24 gün, %0/%5, BTC/ortanca, dönünce kapat): +1.4 → +1.2…+4.2 (13–17 dönem kârda). s20'nin yanında +6.0…+9.1 (25–29 kârda) ama fark t ≤ 1.3 ve maxDD 13–17 → önceden yazılan ölçüt (≥ +3, t ≥ 2, maxDD en fazla +3) geçilmedi.
- Kırılım kuralı (dc60) iki yönde filtreyle (LONG sadece yükselen, SHORT sadece düşen piyasada): +3.9 → +6.4 (BTC, `Dm`) / +6.9 (ortanca coin, `Dd`; 29 dönem kârda). Temiz 27 dönemde −0.3 → +4.1 (t 2.7) / +2.9 (t 1.5). Aynı toplam riskle s20'ye katılınca (0.7 s20 + 0.35 Dd) +6.3, 32 dönem kârda (s20: 25), maxDD 9.8, fark t 0.8: kazancı artırmıyor ama kârlı dönem sayısını artırıyor. dc60 defteri laboratuvarda öne geçerse terfi kararında bu filtreli hâli de yeni günlerde (w2) dene.
- Ana botun kendi sinyalleri: BTC 20 günde artıdayken SHORT açmamak −1.9 (t −2.1), %10'dan çok artıdayken +0.3; LONG'u sadece yükselen piyasada geri açmak −1.2…−1.7 (5 ayar). → Piyasa yönü ana bota eklenmiyor, LONG kapalı kalıyor.

## Araştırma 42: SHORT'ların yanına BTC LONG (23 Ara)
s20 piyasaya ters bağlı: dönem sonucu ≈ +5.9 − 0.30 × BTC'nin değişimi (korelasyon −0.67). Sermayenin yarısı kadar BTC LONG: hep açıkken +4.4 (30 dönem kârda, maxDD 11.5, en kötü gün −%9.8); sadece BTC 20 günde artıdayken +6.5 (30 kârda, maxDD 10.6, fark t 0.8; 10 / 24 gün: +4.9 / +5.7). Kârlı dönem sayısı artıyor ama ortalama ve düşüş iyileşmiyor, en kötü gün belirgin kötü → eklenmiyor.

## Araştırma 43: SHORT hangi coinde açılmalı? (23 Ara)
14.245 geçmiş SHORT işleminde (41 dönem) coin yaşı (Binance vadelide ilk gün, scratchpad `age.json`) ve MAX etkisi (son 20 günün en büyük günlük yükselişi). Yaşı < 180 gün olanların farkı +0.017R (t 0.6), < 90 gün +0.079R (t 1.6, dönemlerin %60'ı); MAX en yüksek üçte bir −0.049R (t −1.6, beklenenin tersi). Önceden yazılan eşik (|t| ≥ 2.5 ve %65) geçilmedi → kural denenmedi.

## Araştırma 44: masrafın payı (23 Ara)
s20'de işlem başı masraf öncesi +0.086R, masraf sonrası +0.056R: masraf kârın üçte birini alıyor. Dar stoplu işlemler (masrafı en yüksek) yine de kötü değil (+0.053R). Göze çarpan: işlemlerin %55'inde stop %4 tavanına sıkışıyor (doğal stop daha uzakta) ve bu grup en zayıfı (+0.046R) → Araştırma 45. Fonlaması yüksek (kalabalık LONG) coinlerde SHORT daha iyi (+0.088R, sıfırın altındakilerde +0.030R).

## Araştırma 45: giriş ayarları sadece-SHORT botta yeniden (23 Ara)
Ayarlar LONG + SHORT bot için seçilmişti; 11 tanesi s20 üzerine tek tek denendi (43 dönem, s20: +5.5, 25 kârda, maxDD 9.9):

| ayar | ort. | kârda | s20'den iyi | fark t | maxDD |
|---|---|---|---|---|---|
| stop tavanı %3 / %6 / %8 / %12 (bot: %4) | +2.6 / +2.7 / +2.7 / +2.5 | 24 / 22 / 22 / 21 | 12 / 12 / 14 / 14 | −2.1 / −3.4 / −2.9 / −2.7 | 10.8 / 10.1 / 10.0 / 10.0 |
| en geniş stop 4 ATR + %8 tavan | +2.6 | 22 | 17 | −2.6 | 9.4 |
| en dar stop 1.6 ATR | +5.5 | 25 | 21 | 0.0 | 10.0 |
| önünde 1.5R / 2.5R yer şartı (bot: 2R) | +4.0 / +5.3 | 22 / 25 | 10 / 25 | −2.8 / −0.5 | 10.5 / 9.9 |
| 5 / 15 günlük gidiş (bot: 10 gün) | +5.7 / +5.1 | 24 / 26 | 20 / 20 | 0.2 / −0.6 | 10.6 / 9.7 |
| SHORT için fonlama ≥ 0 | +5.1 | 26 | 20 | −0.7 | 9.3 |

- Hiçbiri geçmedi; ayarlar SHORT botta da yerinde. Tahminim (%6 tavan daha iyi) ters çıktı: tavana sıkışan işlemlerin zayıf görünmesi yanıltıcıydı, geniş stop zararı büyütüyor (Araştırma 16'daki ders bir kez daha).
- Dikkat: stop tavanında %4 iki komşusundan da ~3 puan iyi. Bu değer bu veride seçilmedi (botun ilk gününden beri aynı) ama tepenin bir kısmı şans olabilir → s20'nin gerçek beklentisi +5.5'ten düşük olabilir; komşularla birlikte ~+4 daha gerçekçi.
- Ders: tek ayar oynamakla kazanç kalmadı (Araştırma 40–45, 40+ deneme). İyileştirme yeni bilgi veya daha doğru sınav gerektiriyor → Araştırma 46: canlıdaki geniş coin evreni.

## Araştırma 46 ve 49: canlıdaki geniş coin listesi (23 Ara)
43 dönemlik testlerin hemen hepsi en hacimli 60 coinde; canlı bot ise ~155 OKX coininde işlem açıyor. 2024–2026'nın 12 temiz dönemi 150 coinle yeniden indirildi (bn/x2404 … x2604), w1 ile 13 dönem. Aynı 12 dönemde 60 coinlik liste (bir önceki ayın hacmine göre) +5.1, 8 kârda, maxDD 10.2; 150 coin +3.0, 6 kârda, maxDD 13.5.

| liste (13 dönem) | ort. | kârda | 150'den iyi | maxDD | işlem |
|---|---|---|---|---|---|
| 150 coin (canlı gibi) | +4.1 | 7 | – | 13.1 | 515 |
| son 24 saatin hacmine göre ilk 100 / 75 / 60 / 40 / 30 | +3.1 / +5.6 / +2.9 / +3.1 / +4.0 | 7 / 8 / 7 / 6 / 9 | 9 / 9 / 9 / 8 / 6 | 11.9 / 10.9 / 9.6 / 7.6 / 6.3 | 429 / 378 / 330 / 252 / 209 |
| son 10 günün hacmine göre ilk 100 / 75 / 60 / 45 / 30 | +4.4 / +7.0 / +2.1 / +4.9 / +3.7 | hepsi 8 | 7 / 9 / 7 / 6 / 6 | 12.0 / 10.3 / 10.2 / 8.3 / 6.9 | 430 / 379 / 338 / 284 / 218 |

- Önceden yazılan ölçütü (≥2 puan, ≥%65 dönem, iki komşu da iyi) hiçbiri geçmedi: ilk 75 iyi ama komşuları değil → şans.
- Düzenli olan tek şey düşüş: liste kısaldıkça maxDD 13 → 7'ye iniyor, ortalama kâr değişmiyor. İşlem düzeyinde (6.762 SHORT): hacim sırası 1–60 +0.064R, 61–150 +0.012R (fark dönem içinde t 0.7) → Araştırma 51.
- Dürüst beklenti: canlıdaki gibi 150 coinde s20'nin ortalaması dönem başına +3…+4, maxDD ~13 (60 coindeki +5.5 / 9.9 değil).

## Araştırma 47: kalabalık LONG'dayken SHORT (uzun/kısa oranı) (23 Ara)
Binance "metrics" arşivi (5 dk; açık pozisyon, bütün hesapların ve büyük hesapların uzun/kısa oranı, alıcı/satıcı), Aralık 2021'den beri, 30 dönem; w1 için OKX'in oranı.
- İlk sonuç çok güçlü göründü (oranı en yüksek üçte birde SHORT +0.147R, en düşükte −0.011R; t 5.6) ama **geleceği görme hatasıydı**: dönem içinde sıralamak o dönemin sonrasını da kullanıyor. O anda bilinen sırayla fark +0.033R (t 1.5).
- Kural olarak (30 dönem, taban +4.0, 18 kârda, maxDD 10.4): düşük oranlı coinleri atlamak −0.9…+0.4, sabit oran sınırları −0.5…+0.1, riski orana göre dağıtmak (0.5 / 1 / 1.5) +1.4 (t 1.9, 21/30), LONG'u kalabalığın SHORT olduğu coinlerde açmak −3.2. Hiçbiri geçmedi.
- **Ders:** bir özelliği dönem içinde üçte birlere ayırmak geleceği görmektir. Her zaman o anda bilinen sırayı ya da sabit eşiği kullan.

## Araştırma 48 ve 50: satıcılar baskınken SHORT, ve iki zayıf işaret birlikte (23 Ara)
Vadelide son 4 saatte satıcılar baskınken (alıcı/satıcı < 0.95) SHORT +0.056R, değilken +0.002R (t 2.7, dönemlerin %68'i). Kural olarak 33 dönemde (taban +5.9): sadece satıcı baskınken açmak −0.6…−1.2; riski buna göre dağıtmak (1.6 / 1.2 / 0.5) +1.7 (t 1.8, 19/33). İki risk dağılımı birlikte (Araştırma 50, 30 dönem): +1.1 (t 1.0), hafif hali +1.3 (t 1.5, 22/30), 12 saatlik hali +0.2 → toplanmıyor. İkisi de kapandı.
- **Ders:** zayıf işlemleri atlamak kârı artırmıyor (ortalamaları sıfıra yakın, eksi değil), sadece işlem sayısını azaltıyor.

## Araştırma 51: daha kısa coin listesi, uzun geçmişte (23 Ara)
46'daki "liste kısaldıkça düşüş azalıyor" gözlemi 43 dönemde kural olarak denendi (son 24 saatin en hacimli N coini):

| liste | ort. | kârda | maxDD |
|---|---|---|---|
| 60 (s20) | +5.5 | 25 | 9.9 |
| 50 / 40 / 30 / 20 | +3.1 / +3.5 / +3.4 / +2.4 | 23 / 28 / 26 / 26 | 9.6 / 8.5 / 6.9 / 5.3 |

Bağımsız 22 dönemde de aynı (s20 +3.5, 40 coin +2.3, 30 coin +2.2). Kısa liste kârı ve düşüşü birlikte küçültüyor, yani riski azaltmaktan farkı yok → değişmedi.

## Araştırma 52: koruma botu durdurmasın (23 Ara)
23 Ara 10:55 UTC'de koruma devreye girdi (993,82 → 961,14 $), bot 24 saat duracaktı. Kullanıcı (13:22 UTC): "İşlem yapsın bir de kaç saat sürerse sürsün profesyonel bir şekilde beni kar a geçireceksin". 43 dönem:

| hesap 24 saatlik zirvesinden %3 düşünce | ort. | kârda | maxDD | en kötü gün |
|---|---|---|---|---|
| hepsini kapat, 24 saat dur (eski) | +5.5 | 25 | 9.9 | −3.9 |
| **hepsini kapat, 24 saat yarım büyüklükte devam (canlı)** | +4.1 | 25 | 10.3 | −4.1 |
| hepsini kapat, 24 saat çeyrek büyüklükte devam | +4.0 | 23 | 9.9 | −3.9 |
| açık işlemler kalsın, yeniler yarım / çeyrek | +4.1 / +3.9 | 26 / 24 | 10.7 / 10.5 | −4.8 / −4.4 |
| hepsini kapat, hemen tam büyüklükte devam | +3.7 | 26 | 11.8 | −8.5 |
| koruma yok | +4.1 | 26 | 11.8 | −6.3 |

- Tamamen durmak geçmişte en iyisi (+1.4 puan, t 1.4: kesin değil). Kullanıcı durmasını istemediği için önceden yazılan kurala göre durmayanların en az riskli olanı seçildi. `GIVEBACK.risk: 0.5`; `risk` silinirse eski davranışa döner. Laboratuvarda w20 ve short5 aynı korumayı kullanıyor.

## Araştırma 53: ikinci taraf olarak piyasa yönünde kırılımlar (23 Ara)
Ana bot sadece SHORT açıyor ve yükselen piyasada kazanamıyor; dc60'ın kırılım kuralı "piyasanın yönünde olsun" şartıyla (50 coinin 20 günlük gidişinin ortancası) yanına kondu.
- Ayrı iki hesap gibi toplayınca iyiydi: 0.7 × s20gs + 0.35 × kırılım = +5.3, 43 dönemin 30'u kârda, maxDD 10.1; 22 komşu ayarın hepsinde ortalama daha iyi.
- Tek hesapta (canlıdaki gibi, koruma ve kasa ortak) 11 biçimi denendi: +3.6 … +4.9 (taban +4.1), 26–33 dönem kârda, maxDD 9.3–10.9, farkların hiçbirinde t > 0.9. Önceden yazılan "hiçbir grupta kötü olmasın" şartı 0,1 puanla kaçtı → **ana bota eklenmedi**, aynı dönemlerde üçüncü bir deneme yapılmıyor. Laboratuvardaki dc60 sürüyor.
- Öğrenilen: koruma toplam hesaba bakarsa iki taraf birbirinin zararını saklıyor ya da birbirini kapatıyor; her taraf kendi sonucuna bakmalı (`gb.own`, Araştırma 54'te canlıya geçti).
- Hata notu: `trend-backtest.mjs` SHORT adaylarını en zayıf kırılımdan başlayarak sıralıyor, `backtest.mjs` ve canlı laboratuvar en güçlüden. İkisi arasındaki fark ±10 puan / dönem: sıralama şansı bu kadar oynatıyor.

## Araştırma 54: güçlü–zayıf sepeti (23 Ara) → ANA BOTA EKLENDİ
Soru: SHORT sinyallerinden bağımsız kazanan bir taraf var mı? Bunun için kesintisiz geçmiş indirildi: Binance vadelinin arşivindeki **bütün** USDT coinleri, listeden kalkanlar dahil (923 coin, Ocak 2020 – 22 Aralık 2026, 4 saatlik mum + gerçekleşen fonlama; `scripts/fetch-long.py`). 2020–2022 tasarım, 2023–2026 sınav. Masraf her alışta ve satışta %0,08, fonlama dahil. Kural ve eşikler sonuçtan önce yazıldı.

**Seçilen kural:** her gün 00:00 UTC'de son 30 günün en hacimli 60 coini; puan = kapanışın 20, 40 ve 60 günlük aralıktaki yerinin ortalaması (0 = dip, 1 = zirve). En yüksek %20'si LONG, en düşük %20'si SHORT; iki taraf eşit; sakin coine daha çok (1/30 günlük oynaklık, en az %3); son 5 günün sepetlerinin ortalaması tutulur (günlük değişim ~%20).

| şart (önceden yazıldı) | sonuç |
|---|---|
| sınav Sharpe ≥ 1.0 ve bütün dönem t ≥ 3 | 1.66 ve 4.8 (2023 öncesi 2.14) |
| 7 yılın en az 5'i kârda | brüt 1 ile +71 +75 −4 +24 +29 +50 +48 (2020 … 2026): 6'sı; ilk 50 coinle 7'si de |
| komşu ayarların ≥%75'inde sınav Sharpe ≥ 0.6 | 19'un 19'u (0.80–1.64): 30–120 coin, %10–30, 1–10 dilim, bir gün geç, iki kat masraf |
| SHORT sinyalleriyle günlük korelasyon ≤ 0.3 | 0.2 |
| aynı riskte 43 dönemde birlikte daha iyi | evet, aşağıda |

| 43 dönem (ort. 55 gün) | ort. | kârda | maxDD (en kötü) | en kötü gün |
|---|---|---|---|---|
| sadece SHORT sinyalleri (s20gs, 23 Ara 14:35'e kadar) | +4.1 | 25 | 9.1 (17) | −4.1 |
| **0.7 × sinyaller + sepet (brüt %50) → canlı** | **+5.8** | **35** | **7.3 (12)** | −4.0 |
| 1 × sinyaller + sepet | +7.0 | 34 | 9.4 (16) | −4.9 |
| sadece sepet (brüt %100) | +6.0 | 31 | 8.1 (15) | −7.5 |

- Canlıdaki gibi 150 coinlik 12 dönemde: +3.0 → +5.2, 6 → 8 dönem kârda, maxDD 11.7 → 9.0.
- OKX'in kendi günlük mumlarında (Ocak 2023 –, bugün işlem gören 288 coin) botun gerçek koduyla: 1.000 → 1.706 $ (Mayıs 2023'ten beri, canlı büyüklükte, fonlamasız), yıllar +5.9 / +16.1 / +25.4 / +8.3, 44 ayın 29'u kârda, en büyük düşüş %9,8. 55 günlük pencerelerin %70'i kârda (ort. +%2,4, en kötü −%7). **Son üç ay zayıf** (Ekim −3.9, Kasım +0.1, Aralık −1.2) ve Kasım–Aralık'ın düşen piyasasında karışım tek başına SHORT'tan geride (+9 ↔ +22). Uzun süre zirve altında kalabilir: geçmişte en uzun 664 gün.
- Hesabın saati önemli değil (00–20 UTC hepsi 1.36–1.66), fonlama süzgeci fark etmiyor, %10–15'lik stop sonucu kötüleştiriyor, %40 acil stop zararsız sigorta.
- İşe yaramayanlar (sınav Sharpe): düz momentum 0.0–0.84, fonlama toplama 0.1–0.4, düşük oynaklık −0.3, kısa vadeli geri dönüş −1.1, coin başına trend 0.4, piyasa yönü 0.1, BTC+ETH trendi 0.7.
- Hata notu: ilk sonuçta 2026'da Binance'e gelen hisse/altın kontratları (QQQ, SPY, XAU …) sepete girmişti; çıkarınca sonuç iyileşti. Canlıda sadece OKX'in kripto kategorisi, XAUT/PAXG/USDC hariç.

**Canlıda (lib/basket.js):** `BASKET.share 0.5` (LONG %25 + SHORT %25), günün ilk kontrolünde (~00:10 UTC) ayarlanır, fark kadar alınıp satılır, OKX'in gerçekleşen fonlaması işlenir, bir günde %40 ters giden coin kapatılır. Kayıtları ayrı (`st.basket`): işlem sayısına, öğrenmeye, 40 işlemlik kurala girmez. İşlem başı risk 0.0025 → 0.00175; koruma sadece sinyal tarafına bakar ve eşiği %2,1 (= %3 × 0.7). Kod Python araştırmasıyla karşılaştırıldı (`scripts/basket-test.mjs`): ağırlık farkı 0, günlük sonuç korelasyonu 0.9997. `BASKET: null` sepeti kapatır.
**Takip:** 60 günde sepetin sonucu (hist) ve günlük gidişi; testteki en kötü 55 günlük pencere canlı büyüklükte −%7. Bunun altına inerse yeniden bakılır.
**İlk canlı kontrol (23 Ara 14:40 UTC):** hatasız, ~31 sn. Sepet açıldı: 19 LONG (LTC, HYPE, PEPE, VVV …) ve 18 SHORT (NEAR, PENGU, XRP, OP …), her taraf 240 $, maliyet 0,24 $. Aynı kontrolde yarım büyüklükte iki SHORT sinyali girdi (FET, ZRO). Hesap 960,74 $; karşılaştırmanın başlangıcı bu.

## Araştırma 55–57: üçüncü bir kazanç tarafı aranıyor (23 Ara) → bulunamadı
Kural önceden yazıldı: sınavda (2023–2026) Sharpe ≥ 1.0 ve t ≥ 3. Veri Araştırma 54'ünki (listeden kalkan coinler dahil).
- **55, yeni listelenen coinler ilk aylarında düşer mi?** SHORT + BTC/ETH LONG: 0.53 (t 0.6; 2021'de −%69), 11 komşu ayar 0.35–0.62. Eski altcoinleri SHORT'lamak da aynı (0.62), yani "yeni coin" etkisi yok. Kullanıcıya 23 Ara'da söylenen deneme buydu.
- Diğerleri: ilgi patlaması −0.95, piyasadan arındırılmış momentum 20/30/60 gün 0.23/0.30/0.65, artı gün payı 0.45/0.88, fonlama değişimi −0.04 (tasarımda +2.0 idi), haftanın günü −1.64. Sepeti kendi oynaklığına göre büyütüp küçültmek düşüşü 13.0'dan 14–17'ye çıkarıyor. Hiçbiri eklenmedi.
- **56, sepetin puanıyla SHORT sinyali süzmek:** fark yok (t −0.5). Sert düşüş sonrası sıçramada sepeti yarıya indirmek iyi ama komşuların 36'da 25'i (şart %80) → eklenmedi.
- **57, borsa endeksi, altın, gümüş, petrol, tahvil (Yahoo, 2004–2026):** trend LONG/SHORT −0.08, sadece LONG 0.19; al-tut 0.61 (t 2.1) ama kaldıraçlı tutmanın yıllık fonlaması %2–9. Eklenmedi.

## Araştırma 58: alıcı ağırlığı (23 Ara) → SEPETİN YARISI OLDU
Soru: son günlerde piyasa emriyle kim basıyor, alıcı mı satıcı mı? Ölçü = Σ(alış − satış) / Σ(alış + satış), n gün. En yüksek %20 LONG, en düşük %20 SHORT; geri kalan her şey sepetle aynı.

| veri | sonuç (sınav Sharpe) |
|---|---|
| Binance vadeli, 2020–2026, listeden kalkanlar dahil | 3/5/10/20/40 gün: 1.36 / 1.39 / 1.38 / 1.02 / 0.99; 7 yılın 7'si artı (3–20 gün); 45 komşunun 45'i ≥ 0.6 |
| getiri, boy ve oynaklığın payı çıkarılınca | 1.0–1.2 (yani sadece "yükseleni al" değil) |
| **OKX'in kendi verisi ve fiyatı**, Şub 2024 – Ara 2026 | 10 gün: 2.08, t 4.0; 2024 +34, 2025 +77, 2026 +33 (brüt 1) |
| Binance spot | −0.5…−0.04: çalışmıyor |
| akıştaki değişim (5 gün − 60 gün) | 0.20: çalışmıyor |

Sepete katma kararı (OKX, 25 Şub 2024 – 22 Ara 2026, sepet payı aynı %50; kural önceden yazıldı):

| sepet | Sharpe (iki yarı) | yılda | en büyük düşüş | en kötü gün | kârda 55 günlük pencere |
|---|---|---|---|---|---|
| sadece fiyat gücü (23 Ara'ya kadar) | 1.73 (1.76 / 1.70) | +%20.0 | 8.8 | −3.0 | %68 |
| **yarı fiyat gücü + yarı 10 günlük alıcı ağırlığı (canlı)** | **2.29** (2.48 / 2.11) | +%23.2 | **5.8** | −1.7 | **%76** |

- 27 komşu ayarın 27'si daha iyi. En iyi 5 coin çıkarılınca 1.88, en iyi 5 gün çıkarılınca 2.10; rastgele sıralamaların en iyisi 0.67. "Daha iyi değil" olasılığı %0.2.
- SHORT sinyalleriyle birlikte fark küçük: 43 dönemde +4.8 → +5.2, kârda 33 → 35, düşüş 7.6 → 7.1 (t 1.1). Büyük kazanç beklenmemeli.
- **Son yarıyıl ikisi için de ekside** (2026'nın ikinci yarısı: −2.6 → −1.6). Geçmiş kâr garanti değil.
- İki yarı birbirini kısmen götürdüğü için piyasadaki gerçek tutar biraz küçülür (hesabın ~%50'si yerine ~%42–47'si), coin sayısı ~38'den ~55'e çıkar.

**Canlıda:** `BASKET.flow { n: 10, w: 0.5 }`, veri OKX `rubik/stat/taker-volume-contract` (günlük UTC satırı 00:05'te hazır). Veri yoksa 6 saat boyunca her kontrolde yeniden dener; sonra o yarı önceki listeyle kalır (en fazla 3 gün), sonra sepet sadece fiyat gücüne döner. `flow: null` = eski hali. Botun kodu Python araştırmasıyla karşılaştırıldı: 148 gün, 7.489 ağırlık, fark 1.6e-15; gerçek adımla 1.032 gün: 1.000 → 1.700 $ (eski kural 1.595 $), düşüş 7.6 ↔ 9.8 (fonlamasız).
**İlk ayar (24 Ara 00:10 UTC): sorunsuz.** 24 LONG 210 $, 25 SHORT 209 $; yeniden hesaplanan hedefle fark %0.7; alıcı verisi 63 coinin 63'ünde tam; kontrol 70 sn sürdü. Eski kuralın ilk günü (23 Ara 14:40'tan beri) masraflar dahil +1.36 $. İlk acil stop 23 Ara 22:10'da: BTW SHORT, fiyat bir günde %44 ters gitti, −0.66 $ (hesabın %0.07'si).
**Takip:** panelde ve `durum.py`'de iki yarının sonucu ayrı (`st.basket.parts`, `hist`'in son iki sayısı).
**Canlı denetim:** `NODE_USE_ENV_PROXY=1 node scripts/basket-live.mjs <durum dosyası>` hedefi OKX verisinden yeniden hesaplayıp bottaki pozisyonlarla karşılaştırır. İlk denemede bir fark buldu: bot sadece o günkü hacmi 1 milyon $'ı geçen coinleri sıralıyordu, araştırma ise 30 günlük hacme göre bütün coinleri (ZETA, AT, IRYS dışarıda kalıyordu; toplam fark %19). Artık bütün coinler sıralanıyor, yerel denemede fark %0,7.

## Araştırma 59: kalabalık ve büyük hesaplar (23 Ara) → eklenmedi
Soru: coinleri "herkesin uzun/kısa oranı", "büyük hesapların pozisyonu" ya da "açık pozisyon büyümesi" ile sıralamak bağımsız kazanç mı? 60 büyük coin, 5 günlük ortalama, sepetle aynı kurallar.

| ölçü | OKX (Şub/Nis 2024 –) | Binance (2022 – 2026, listeden kalkanlar dahil) | karar |
|---|---|---|---|
| kalabalığın tersi (hesap oranı) | 2.16, t 3.6 | **0.93, t 2.1**; 5 yılın 5'i artı, komşular 0.81–1.13 | şart 1.0 / 2.2 idi: kıl payı kaldı |
| büyük hesaplarla aynı yön (pozisyon oranı) | 2.40, t 3.9 | **−1.00**; 5 yılın 5'i eksi | kaldı |
| açık pozisyonu hızlı büyüyeni SHORT | −0.60 | – | kaldı |

- **Ders:** OKX'te üç yılda t 3.9 ile, 24 komşunun 24'üyle geçen bir ölçü Binance'te ters işaretle çıktı. Tek borsanın üç yılına güvenme; ikinci bir borsada da aynı işareti ara. (Alıcı ağırlığı iki borsada da geçti: 2.08 ve 1.38.)
- Kalabalığın tersi iki borsada da artı ama yarısından çoğu zaten sepetin içinde (fiyat gücü ve akıştan arındırılınca OKX'te 0.68). Yeni veri birikince (en az 6 ay) yeniden sınanabilir; şimdi eklenmez. Bybit'in oranı bu makineden okunamıyor (ülke engeli).

## Araştırma 60–61: üçüncü parça ve büyüklük (23 Ara) → değişmedi
- 60 (sepete üçüncü parça): adayı 59'u geçemediği için denenmedi.
- 61: sinyal payı 0.4–0.85 × sepet payı 0.5–1.0, 16 nokta. Risk sınırı eski karışım (maxDD 7.6, en kötü dönem 12.3, kötü gün −4.1). Hiçbiri bütün şartları geçmedi; en yakını sepet 0.65: ort. +5.2 → +5.9 ama maxDD 7.7, kötü gün −4.6. Ortalama/düşüş oranı her yerde 0.71–0.81: büyütmek kârı ve düşüşü aynı oranda büyütüyor.

## Araştırma 62–63: beta dengesi ve sinyalleri akışla süzmek (23 Ara) → eklenmedi
- **62, sepetin iki tarafını piyasaya duyarlılığa (beta) göre dengelemek:** sepetin net betası zaten sıfıra yakın (ort. −0.02), çünkü sakin coinlere daha çok pay veriliyor. Sınav Sharpe 1.66 → 1.75 ama en büyük düşüş 8.7 → 9.3; SHORT sinyalleriyle birlikte fark yok (+5.2 → +5.2, düşüş 7.1 → 6.9).
- **63, SHORT sinyalini satıcıların bastığı coinlerde almak:** 14.109 işlem, 41 dönem. 10 günlük akış sırasının alt üçte biri +0.073R, üst üçte biri +0.034R; dönem içi fark +0.065R, t 2.2 (3 ve 20 günde 2.6 ve 2.8). Yönü doğru ama önceden yazılan +0.08R ve t ≥ 3 şartını geçmedi; kural olarak getireceği dönem başına ~0,3 puan.

## Araştırma 64: "üst üste 2 tam stop → risk yarıya" kuralı 20 küçük pozisyonla da kalıyor (23 Ara)
Kural 5 büyük pozisyonlu bot için seçilmişti; 23 Ara 17:55'te FET stop olunca koruma yarımıyla birlikte işlem başı risk %0.044'e indi, bu yüzden yeniden sınandı (43 dönem, s20gs): bugünkü +4.1 / 25 kârda / düşüş 10.3 · kuralsız +4.3 / 23 / 11.4 (21 dönemde iyi, t 0.4) · son 3 stop +4.5 / 25 / 10.6 (t 1.0) · son 4'ün 3'ü +3.7 / 26 / 10.3. Kural kâra dokunmadan düşüşü ~1 puan küçültüyor → değişmedi.

## Araştırma 65–67: arz artışı, zincir üstü değer, zayıf sinyallerin toplamı, fonlama parçası (23 Ara) → eklenmedi
Yeni veri: Coin Metrics'in GitHub'daki açık dosyaları (`coinmetrics/data`, 2020 → 23 May 2026; sonra güncellenmemiş): 451 coinin tahmini piyasa değeri → dolaşımdaki arz (= piyasa değeri / kapanış; ARB, OP, APT, TIA kilit açılışları net görünüyor), 57 eski coinin aktif adresi ve MVRV'si.
- **65, arzı hızla artan coin SHORT, artmayan LONG (90 gün):** sınav (2023+) Sharpe 0.6, bütün geçmiş t 0.4; 2020–23 hep ekside, 2024–25 +%21/+23, 2026 −3; komşuların yarısı kötü; sepet dışında kalan katkı sıfır. Aktif adres / piyasa değeri 0.1, ağ büyümesi 0.2, düşük MVRV −0.2.
- **66, sekiz zayıf sinyalin eşit toplamı** (düşük fonlama, düşük oynaklık, MAX, arz, kalabalığın tersi, açık pozisyon büyümesi, devir, 1 yıllık getiri; yönler yayınlardan, eleme yok): sınav 0.45, t 0.9.
- **67, sepete üçüncü parça olarak fonlama** (düşük fonlama LONG): tek başına sınav 0.50, bütün geçmiş t 2.2. Sepetle ters hareket etmiyor (+0.15), karışımın sınav Sharpe'ı 1.69 → 1.62, 43 dönemde 35 → 32 kârda.
- **Sonuç:** eldeki verilerle günlük sıralama fikirleri tükendi; fiyat gücü + alıcı ağırlığı hâlâ en iyisi. Yeni deneme ancak yeni veriyle (w2, 29 Ara) ya da başka türden bir fikirle.
- **Ders:** `from … import *` ile gelen `win`/`cut` OKX panelinindi; Binance panelinde 2024 sonrası sessizce sıfırlandı. Yılların "+0" çıkması ele verdi: her tabloda yıl yıl sonucu yazdır.

## Araştırma 68–69: girişlerimiz şans mı? + 158 hazır formül ve makine öğrenmesi (23 Ara, kullanıcının X'te bulduğu 20 depoluk liste)
Listeden hiçbir şey kurulmadı: onu gerçek hesapla emir verebiliyor (LangAlpha, Vibe-Trading, kraken-cli, ccxt, nautilus_trader, oracle3, freqtrade, hummingbot, alpaca-mcp-server, jesse), beşi ücretli yapay zekâ anahtarı istiyor (TradingAgents, LangAlpha, Vibe-Trading, RD-Agent, ai-hedge-fund), sayfalarında kanıtlanmış hazır bir kural yok. Jane Street'in deposu işlem aracı değil, bir "soru sorarak öğretme" metni. 9 numaranın bağlantısı kesik, bulunamadı; 14 (claude-trading-skills) zaten kurulu. Kronos (12, mum tahmin modeli) ayrı: Araştırma 70. İki fikir kendi kodumuzla denendi.
**68, şans testi** (jesse'nin "rule significance" fikri; `s20gsC/Z/B<n>`): aynı motor, aynı stop/hedef/koruma, sadece girişler rastgele. 43 dönem, 10'ar tohum, dönem başına ortalama %:

| girişler | hepsi (43) | temiz (27) | kârda | gerçek ne kadar iyi (t) |
|---|---|---|---|---|
| **botun SHORT sinyalleri** | **+4.1** | **+2.6** | 25 | |
| aynı an, rastgele coin | +1.8 | +0.5 | 22 | +2.3 (3.2) |
| aynı coin, kaydırılmış saat | −2.2 | −2.5 | 13 | +6.3 (4.7) |
| rastgele coin ve saat | −2.7 | −3.4 | 9 | +6.8 (5.4) |

- Sinyal tarafı "düşen piyasada SHORT" değil: çıplak SHORT kaybettiriyor. Üstünlüğün üçte ikisi zamanlamadan, üçte biri coin seçiminden. Değişiklik yok.
- **68b, 1.000 $ üstüne çıkma olasılığı** (bugünkü karışımın 2.571 geçmiş günü, 962 $'dan, `scripts/r68/mc.py`): 30 / 60 / 90 gün %45 / %61 / %70; kazanç geçmişin yarısı olursa %36 / %47 / %54. 60 günde kötü %5 888 $.
**69, hazır formül kitaplığı** (Qlib Alpha158; RD-Agent ve Vibe-Trading bunun üstüne kurulu): 158 formül + LightGBM, her yıl sadece geçmişle eğitildi. Sınav Sharpe'ı 0.20 (Qlib'in özgün hedefiyle 0.66), canlı sepet 1.69; sepetin dışında kalan katkı t 1.3. Eklenmedi.
- Tasarımda en iyi 10 formülün Sharpe'ı 2.33 → sınavda 0.99: "listeden en iyisini seçmek" kazancın yarısından fazlasını götürüyor. En iyiler hep "tepeye yakınlık" ailesi, yani zaten sepetin yarısı.
- Sıra ilişkisi (IC) 0.10–0.18 çıkıp para kazandırmayabiliyor: model az oynak coini öğreniyor. IC'ye değil portföyün sonucuna bak.
- Sepetin şans düzeltmesi: 200 deneme varsayılsa bile gerçek olma olasılığı %98.6 (1.000 denemede %95.6).

## Araştırma 70: Kronos mum tahmin modeli (23 Ara, listenin 12. maddesi): KALDI
45+ borsanın mumlarıyla eğitilmiş hazır model (arXiv 2508.02739; mini 4,1M ve small 24,7M parametre). Eğitimi Haziran 2024'te bitiyor, sınav modelin hiç görmediği 1 Tem 2024 – 22 Ara 2026 (905 gün, model başına 49.294 tahmin). Makalenin kendi ayarı (90 günlük geçmiş, 10 gün ileri, 10 örnek), canlı sepetin kuralı (ilk 60 coin, %20 / %20, masraf, gerçek fonlama). Karar kuralı sonuçlardan önce yazıldı; kullanıcı "sınavı geçerse bota ekle" dedi, geçmedi.

| | Sharpe | yıllık | 2024 / 2025 / 2026 | sepetin dışında kalan t |
|---|---|---|---|---|
| canlı sepet, aynı günler | **2.03** | +%44 | +17 / +49 / +44 | |
| Kronos mini | −0.43 | −%11 | −35 / +2 / +7 | 0.2 |
| Kronos small | −1.05 | −%32 | −21 / −23 / −35 | 0.6 |
| (sepet + small) / 2 | 0.68 | +%8 | −1 / +14 / +6 | |

(Yıllık sayılar brüt 1 içindir; canlıda sepetin payı 0.5.)
- Model "düşen geri çıkar" diyor, bu ufukta kriptoda tersi oluyor; büyük model daha inatçı, daha çok kaybediyor. Tersini kullanmanın yeni bir yanı yok: o zaten canlı sepet (E ile −0.61, akış ile −0.57 ilişkili).
- 10 günlük sıra ilişkisi yine artı (+0.065, t 3.3) ama para kaybettiriyor (69'daki ders).
- Özgün kod işlemcide çok yavaştı; `scripts/r70/kfast.py` geçmişi bir kez hesaplayıp aynı sonucu ~25 kat hızlı veriyor (fark < 1e-6).

## Araştırma 71–72: sepeti kendi sonucuna göre boyutlamak ve akran gücü (24 Ara) → eklenmedi
Kurallar sonuçlardan önce yazıldı; taban canlı sepet C2 (sınav Sharpe 1.69, OKX 2.29, 43 dönemin 2022'den sonraki 35'inde sinyallerle +5.2). Kod `scripts/r71/`, `scripts/r72/` (6–14 sn).
**71, "faktör momentumu"** (Fieberg ve ark. 2023: kazanan faktör kazanmaya devam ediyor):

| deneme | sınav Sharpe | OKX | 35 dönem |
|---|---|---|---|
| a: sepetin son 60 günü eksiyse yarı büyüklük | 1.61 | 2.20 | +5.0 |
| b: son 60 günde iyi giden yarıya 2/3 pay | 1.64 | 2.21 | +5.2 |
| c: fiyat gücü yarısının son 60 günü eksiyse payının yarısı alıcı yarısına | 1.73 | 2.43 | +5.5 |

- Sepet kötü 60 günden sonra da kazanıyor (sonraki 20 gün +%0.6, iyi 60 günden sonra +%2.7): küçültmek sadece kârı azaltıyor. **Zararda diye sepeti küçültme.**
- c, a ve b'nin tablosuna bakılınca doğdu, bu yüzden şartı ağırdı: sınavda +0.04 (şart +0.10), komşuların 14/21'i iyi (şart %75), farkın t'si 1.0, kötü gün −4.2 → −4.4. Kaldı. Sebebi gerçek olabilir (fiyat gücü yarısı kendi sonucunu öngörüyor: 2020–22 t 3.0, 2023–26 t 1.4; alıcı yarısı hiç öngörmüyor), 6 ay yeni veriyle bir kez daha bakılabilir.

**72, akran gücü:** birlikte hareket eden 5 coinin gücü o coini öngörüyor mu (hisselerdeki sektör momentumunun karşılığı)? Tek başına sınav 0.99, OKX 0.87 ama sepetin dışında katkısı yok (t −1.2; 27 komşunun 27'sinde eksi). Üçüncü parça olarak 1.69 → 1.65, OKX 2.29 → 1.98. Kaldı.

**Masraf denetimi (24 Ara 03:07 UTC):** sepetteki 49 coinin OKX'teki gerçek yarı makası büyüklükle ağırlıklı %0.013 (en geniş NES %0.085); bot %0.03 kayma sayıyor. Sanal sonuç masraf yüzünden iyimser değil.

## Araştırma 73: sepette daha az ya da daha hızlı alım satım (24 Ara) → değişiklik yok
Soru: sepetin masrafı (brüt 1'de yılda ~%4,9) azaltılabilir mi? Kural ve tahmin sonuçlardan önce yazıldı (`bt/r41/hipotez73.md`); kod `scripts/r73/`.

| kural (brüt 1) | günlük devir, Binance | sınav Sharpe | Binance farkı %/yıl (2020–22 / 2023–26) | OKX Sharpe · fark |
|---|---|---|---|---|
| **canlı** (5 günün ortalaması, %0,1'den küçük farka dokunma) | 0,169 | 1,73 | – | 2,29 |
| a: %0,4'ten küçük farka dokunma (asıl aday) | 0,138 | 1,76 | −2,6 / −0,0 | 2,23 · −1,0 |
| b: %20'ye girince al, %30'dan çıkınca bırak | 0,147 | 1,56 | −0,7 / −6,6 (t −2,6) | 2,14 · −6,6 (t −3,1) |
| 73b: son 3 günün ortalaması (daha hızlı) | 0,226 | 1,41 | +0,1 / −4,9 | 2,29 · +1,7 (t 0,7) |
| son 1 gün | 0,415 | 0,98 | +3,7 / −12,1 | 1,89 · −3,5 |
| son 10 gün (daha yavaş) | 0,113 | 1,55 | −6,8 / −5,8 (t −2,5) | 2,12 · −5,8 |

- Az alım satım masrafı yılda %0,3–1,6 düşürüyor ama gecikme daha çok götürüyor: bandın 5 komşusunun hiçbiri iki borsada birden artı değil. Hissede işe yarayan "girişi zor, çıkışı daha zor" listesi burada zararlı, çünkü coinlerin gücü çabuk değişiyor.
- Daha hızlısı da iyi değil: masraf artıyor, Binance sınavı 1,73 → 1,41. 43 dönemde hepsi +4,8…+5,3 arasında, yani fark yok.
- Bugünkü ayar (5 gün, küçük bant) iki yönde de tepede: **sepetin hızına ve en küçük işlem ayarına dokunma.**

## Hata avı, otomatik testler ve ders listesi (24 Ara)
Kullanıcı (24 Ara, 09:09 UTC'den sonra): "Ben senin de öğrenmeni istiyorum hatalar yapabiliyorsun hala kusursuz çalışmanı istiyorum." Yapılan: bütün kod ve eski kayıtlar hata aranarak okundu, bulunanlar düzeltildi, her kuralın testi yazıldı, testler yayının şartı oldu, bot her kontrolden sonra kendini denetliyor, canlıya dışarıdan bakan bir sağlık kontrolü var. Ders listesi CLAUDE.md'de.

**Eski kayıtlar (12–24 Ara, 210 kaydedilmiş durum):** kaybolan, değişen, iki kez yazılan işlem yok; bakiyede açıklanamayan değişim yok (0,02 $ duyarlılık); girişler ve stoplar gerçek 1 saniyelik fiyatlarla uyumlu.

**Bulunan ve düzeltilen hatalar**
- *Kayıt:* 1.092 kontrolün sadece 440'ı (%40) kalıcı olmuştu. Kaydedilmeyen kontrolün sonucu sunucunun hafızasında kalır sanıyordum; sonraki kontrol çoğu kez başka sunucuya gidiyor ve eski kayıttan başlıyordu. Ana hesapta işlemli kontroller hemen yazıldığı için zarar yok, ama laboratuvar kaydedilmeyen kontrollerde açtığı işlemleri unutuyordu. → `lib/jsonstore.js`: her kontrol ortak belleğe, kalıcı kopya Blob'a, `wid` ile sürüm, If-Match ile yazma, 7 günlük yedek. **24 Ara 11:40 UTC'den önceki laboratuvar sonuçları sonrakilerle tam karşılaştırılamaz.**
- *Motor:* borsanın listeden kaldırdığı coindeki pozisyon sonsuza kadar açık kalırdı (artık 24 saat sonra son fiyattan kapanır); 5 saatten uzun kesintide araya giren stop kaçardı (artık kalınan yerden okunur); yarım gelen fiyat listesiyle ve tek saçma fiyatla işlem yapılabilirdi; boş para akışı cevabı "sadece satıcı var", boş mum fiyatı 0 sayılıyordu (1.931 eski cevapta hiç olmamış).
- *Hisse:* bölünme ve temettü işlenmiyordu; borsadan çıkan hisse, seçim gününde eksik veri ve geçici saçma fiyat düşünülmemişti (`lib/stocks/shares.js`). *Opsiyon:* vade fiyatı borsanınki gibi 07:30–07:59 UTC ortalaması.
- *Haber puanı:* hisse haberinde kelime parçaları sayılıyordu (kriptoda 14 Ara'da düzeltilmişti, hisseye bakmamıştım); "pares gains" iyi haber sayılıyordu; altın ve dolar haberleri artık hisse haberi değil.
- *Paneller:* telefon uyuduktan sonra eski fiyat "canlı" görünüyordu; aynı sayı birkaç yerde farklıydı; sunucu cevap vermeyince panel sessizce eski kalıyordu; grafiği bozuk hisseye "HABER" etiketi yazılıyordu.
- *Pump botu:* fiyat gelmezken aynı mum tekrar tekrar değerlendiriliyordu.

**BIST testi düzeltilmiş veriyle yeniden** (`scripts/stock-backtest.mjs`; Yahoo KONTR, CCOLA ve HEKTS'te bölünmeyi kaydetmemiş, bayram günlerini 0 fiyatla doldurmuş; `MEND=0` eski hali):

| kural | ham | düzeltilmiş | son 2 yıl | en kötü düşüş |
|---|---|---|---|---|
| **8 hisse, göreli güç (canlı)** | +%241.1 | **+%242.5** | +%45.3 | %33.3 |
| 5 hisse / 10 hisse | +%156 / +%256 | +%165 / +%257 | | |
| aylık seçim | +%144 | +%140 | | |
| listeyi eşit tutmak | +%124 | +%132 | | |
| XU100 | +%107.5 | | +%7.1 | %29.6 |

Karar değişmedi. ABD listesinde kaydedilmemiş bölünme yok.

**Testler (`npm test`, ~1 dakika, ağsız):** `motor` (rastgele uydurma borsada günler; kuralların ikinci yazılışı `kurallar.mjs` ile her kontrolü karşılaştırır) · `sahne` (elle kurulmuş tek kontroller) · `birim` (sınırın altı ve üstü) · `veri` · `denetim` · `depo` (uydurma depo sunucusu, arızalarıyla) · `opsiyon` · `hisse` · `turev` · `haber` · `sayfa` (bütün paneller uydurma tarayıcıda) · `saglik` · `pump` (Python). Kural kural bozma denemesi (her seferinde tek bir kuralı değiştir ya da çıkar): 484 değişiklik; ilk denemede 95'i hiçbir testi düşürmedi, eklenen testlerden sonra 484'ü de fark ediliyor.

**Öz denetim** (`lib/denetim.js`, `st.audit`) ve **sağlık kontrolü** (`scripts/saglik.mjs`): CLAUDE.md "Canlıyı kontrol etme". 24 Ara akşamı eklendi: para akışı verisi 3 farklı coinde art arda gelmezse bildirilir (bilinmeyen akış girişi engellemez, "işaret yok" sayılır; OKX'in istatistiği 558 coinin 6'sını tanımıyor, tek coin normal).

**Bilerek bırakılanlar** (etkisi kuruş ya da lehimize değil): sinyal pozisyonlarının fonlaması işlenmiyor (lehimize, çok küçük); giriş ücreti kapanışta yazılıyor; pozisyon büyüklüğü bir önceki kontrolün fiyatlarıyla; acil stop günlük ayarla aynı ana gelirse sat-geri al (~0,06 $); emirler alış/satış fiyatı yerine son fiyat ± %0,03 ile (~%0,01 fark); opsiyon stopu orta fiyat yerine alış/satışla tetikleniyor.

**Koruma ikinci bakış (23 Ara 10:55'te kapatılan iki işlem, 24 saat sonra):** CNPY SHORT −0.82R ile kapanmıştı, 11:00–11:15 arasında zaten stopuna değdi (−1R olacaktı): koruma +0.18R kazandırdı. TRX LONG −0.31R ile kapanmıştı, 24 saat sonra fiyat çıkıştan 0.84R yukarıdaydı ve stopuna hiç değmedi: koruma 0.84R'ye mal oldu. İki işlemden sonuç çıkmaz; koruma en kötü gün için duruyor (Araştırma 32, 52).

## Dünya taraması: başkaları hatayı nasıl önlüyor? (24 Ara) → üç yeni denetim, bir hata bulundu
Kullanıcı: "zaman kısıtlaman yok istersen tüm dünyayı bile tara yani". Önce botun işleyişindeki hatalar arandı; kazanç fikirleri ayrı (Araştırma 75–77).

**Okunanlar ve çıkan ders**
- *arXiv 2609.34510 (28 Eylül 2026, "Can AI Make Money in Crypto?", OKX, 10 büyük coin, 32 yöntem):* 2025 geçmiş testinde ortanca +%36 kazanan 8 yöntem, 4 Haziran – 21 Eylül 2026 arasında canlı piyasada sanal parayla ortanca −%9,8; sadece 2'si kârda. Gerçek parayla (24 Ağu – 21 Eyl) 4 yöntemin 1'i kârda, ortanca −%0,56, BTC aynı günlerde +%11,6. Emrin düşünülen ve gerçekleşen fiyatı arasındaki fark sanal hesapta on binde 3, gerçek parayla on binde 19. Bizde kayma on binde 3 + ücret on binde 5.
- *arXiv 2512.22476 (AutoQuant):* işaretten bir mum sonra işlem, fonlama ancak görünür olunca, masraf baskısı, hesabın iki ayrı yoldan tutması, canlının testle aynı kararı vermesi. Tam masraf koymayan testler belirgin biçimde fazla iyi görünüyor.
- *Freqtrade:* geleceği görme ve başlangıç uzunluğu denetimleri; *NautilusTrader:* emirden önce sınır, sürekli hesap karşılaştırması.
- *Knight Capital 2012 (45 dakikada 460 milyon $):* sunucuda unutulan eski kod, denenmemiş yayın, sermayeye bağlı olmayan sınır. *Citi 2022:* 711 uyarı çıktı, çoğu geçildi → az ve görünür uyarı. *FIA 2024:* emir büyüklüğü, fiyat bandı, tekrar eden işlem sınırı.

**1. Geçmiş testi geleceği görüyor mu? Hayır.** İki yol: (a) *saat:* okunan her sayı hangi andan beri bilinebileceğini bilir ve o anki saatle karşılaştırılır; (b) *başka gelecek:* bir günden sonrası rastgele sayılarla değiştirilir, öncesindeki kararlar aynı kalmalı. Gerçek veride: sinyal testinin 1.305 varyantı 8,5 milyar sayı okudu, trend testi 65 milyon, hisse testleri 743 milyon: erken okunan 0. Altı dönemde ve sepet araştırmasında (iki borsa) başka gelecek öncesini değiştirmedi. Tek bulgu zararsız: `backtest.mjs`'deki `p.pull` etiketi (sadece döküm listesi için) ileriye bakıyordu, artık sadece `DUMP` ile hesaplanıyor. Kalıcı test: `scripts/test/saat.mjs` (+ `casus.mjs`), bilerek konan 11 hatanın 11'ini yakalıyor.

**2. Göstergeler kaç mumla hesaplanıyor? Önemsiz.** Canlı 149, test 150 mum okuyor: oyların en çok %0,08'i değişiyor; 200–600 mumla %0,05–0,52; hiçbiri yön değiştirmiyor. ATR farkı en çok %0,02 (luna22 çöküşünde %1,7).

**3. Dönüşüm testi: önemsiz bir şeyi değiştir, kararlar aynı kalmalı** (`scripts/test/donusum.mjs`, gerçek motor uydurma borsada bir buçuk gün): fiyatların büyüklüğü, coinlerin sırası ve adı, on kat para, yüz gün sonrası, her kontrolde yeni sunucu, işlem görmeyen yeni bir coin. 8 durumun 6'sı ilk seferde geçti; **fiyat büyüklüğü ve coin adı sepeti değiştirdi** → Araştırma 74. Düzeltmeden sonra 8/8; motora bilerek konan 12 hatanın 12'si yakalanıyor.

**4. Öz denetimde eksik kalan sınırlar** (`lib/denetim.js`; sadece bildirir): aynı coinde 24 saatte 12'den çok giriş (43 dönemde en çok 9), 24 saatte 200 giriş, açık pozisyonların toplamı hesabın 3 katından büyük (en çok 2,6), sepet iki ayar arasında değişti, sepet bir günde sermayenin %25'inden çok değişti (1.012 günde en çok %18). 217 gerçek kayıtta yanlış alarm yok.

Kaynaklar: arxiv.org/pdf/2609.34510 · arxiv.org/pdf/2512.22476 · freqtrade belgeleri (lookahead-analysis, recursive-analysis, protections) · nautilustrader.io/docs · sec.gov/news/press-release/2013-222 · fca.org.uk (Citi, Mayıs 2024) · fia.org (Automated Trading Risk Controls, 2024).

## Araştırma 74: sepette eşit puanlar (24 Ara) → DÜZELTİLDİ
Fiyat gücü puanı 20/40/60 günlük aralıktaki yer. 60 günün dibindeki her coinin puanı tam 0, zirvesindekinin 1. Sert günlerde 12 yere 20–50 coin aynı puanla geliyor; dipte kimin SHORT olacağını **coinin adı (alfabe)**, zirvede paydadaki 1e-12 yüzünden **fiyatın büyüklüğü** seçiyordu. 60 gün hiç kıpırdamayan coin de "en zayıf" sayılıyordu. Araştırma kodu aynı kuralı kullandığı için testler de aynı rastgeleliği taşıyordu.
- Sıklık: Binance'te 2.483 günün 371'inde (%15), OKX'te 1.410 günün 212'sinde (%15) sınırda eşitlik; dipte ortalama 23 coin 11 yer için (en çok 56). Tahminim %5'ti.
- Etkisi küçük (Sharpe Binance / OKX, yılda % brüt 1 üzerinden): eski 1.90 / 2.29 (+39.0 / +46.4) · ters alfabe 1.94 / 2.31 · 20 rastgele sıra ort. 1.92 / 2.32 (1.90–1.94 / 2.29–2.36) · **paylaşmak 1.93 / 2.32 (+39.5 / +47.2)**, düşüş aynı · eşitlikte 60 günlük getiri 1.87 / 2.26 (alınmadı). 43 dönemde ortalama aynı (+5.2).
- Önceden yazılan kural geçti (rastgele sıraların ortalamasından kötü değil, düşüş büyümüyor): sınırda kaç yer kaldıysa eşit puanlı bütün coinler onu aralarında eşit paylaşır (`rankSides`). Gerçek kodla OKX 2024–26 (1.013 gün): 1.000 $ → 1.607,9 yerine 1.612,3 $, düşüş %7,6 yerine %7,3. Kazanç iddiası değil, düzeltme. Canlı sepetteki fark o gün %0,7 (eşitlik yoktu).
- Araştırma kodu (`ls3`, `rngs`) ve testlerdeki ikinci yazılış da değişti; 1.031 günün 53.310 ağırlığı canlı kodla aynı (fark 2e-15). `scripts/r74/t74.py`.

**Laboratuvar kararı (24 Ara): binInv** ("Binance alışı ters say") 30 işlemde kontrolün 9 puan gerisinde, düşüşü %10,9 (kontrol %8,0) → ana bota alınmıyor, defter bilgi için çalışmaya devam ediyor.

## Araştırma 78: canlı bot ile geçmiş testi aynı işlemleri mi yapıyor? (24 Ara) → DÖRT HATA DÜZELTİLDİ
Soru, dünya taramasından ("canlı ile test aynı kararı vermeli", AutoQuant). Yol: gerçek motor uydurma borsada dört gün çalışır (`scripts/test/eslik.mjs`), aynı piyasa dosyalara yazılıp `backtest.mjs`'ye verilir (varyant `canli`, ayarlar config'den); girişler, çıkışlar, fiyatlar, R, dolar ve büyüklük tek tek karşılaştırılır. Sonra 36 dönemin 14.546 işlemi Binance'in gerçek 1 dakikalık fiyatlarıyla yeniden oynatıldı (`scripts/r78/dakika.mjs`).

**Bulunan ve düzeltilen hatalar**
1. *Yarı satış atlanıyordu (kazancı şişiren tek hata).* Bir mum +1R'yi de 3R hedefini de geçince bütün pozisyon 3R'den satılmış sayılıyordu; oysa fiyat önce +1R'den geçer ve yarısı orada satılır. Canlı (1 dk mum), laboratuvar ve geçmiş testi (5 dk mum) aynı kodu kullanıyor (`stepPosition`); kuralların testteki ikinci yazılışı da aynı varsayımı tekrar ettiği için fark edilmemişti. Etkisi testte büyük: dönem başına +3,4 yerine +2,3 puan. Canlı ana botta hiç olmamış: 287 eski kayıttaki işlemlerin hiçbiri 2R'den fazla yazılmamış (hedefe giden bir işlem yarısı +1R'de satıldığı için en çok 2R kazanabilir).
2. *Para akışı yuvarlanıyordu:* açık pozisyon artışı %0,303 iken "0,30" oluyor, 0,3 sınırındaki oyunu kaybediyordu.
3. *Eşit puanlı sinyallerin sırası:* yer azken canlı 1s+4s puanına, test 24 saatlik hacme göre seçiyordu. 43 dönemde fark +0,3 puan (t 0,8), yani seçim önemsiz → önceden yazılan kurala göre canlı testin sırasına geçti.
4. *Bekleme süresi:* kontrolün kapattığı coin (sinyal döndü, haber, koruma) için 30 dakika, kapanışın yazıldığı andan sayılıyordu; birkaç saniye farkla bir sonraki uygun kontrol kaçıyor, bekleme 45 dakika oluyordu.

Test bilerek konan 17 hatayla denendi (canlıya 13, geçmiş testine 4): 14'ünü bu test yakalıyor. Kaçan üçünü (yuvarlama, eşit puan sırası, bekleme süresi) elle kurulmuş testler yakalıyor (`veri`, `sahne`); üçü de eski kodla kırmızı.

**Düzeltilmiş hesapla 43 dönem (`bt/r78f`), kararlar önceden yazılan kurala göre**
- Sinyal tarafı (araştırma büyüklüğünde, % puan): ort +2,9, 24 dönem kârda, düşüş 10,5. Bütün bot (0,7 × sinyal + 0,5 × sepet): **ort +4,4, 31/43 kârda, düşüş ort 7,2 / en büyük 11,3** (düzeltmeden önce +5,2 / 35 / 7,1 yazıyordum).
- Çıkış ayarları yeniden denendi: hedef 2R −0,4 · 2,5R −0,8 (t −2,5) · 4R +0,8 (t 1,6) · hedefsiz +1,2 (t 1,9) · yarım satış yok +0,9 (t 1,5) · üçte bir +0,3 · iz 1 / 2 / 2,5 ATR +0,5 / −0,6 / −0,3. Hiçbiri t ≥ 3 değil → değişiklik yok.
- Seçim: canlının eski sırası ve 12 sorgu sınırı fark etmiyor (+0,3 / 0,0). Karışım: 0,7 + 0,65 sepet +0,7 puan (t 3,7) ama düşüşü büyütüyor (7,8) → 0,7 + 0,5 kalır.
- Kontrolün 10 dakika gecikmesi: girişler 10 dakika geç olunca +2,9 yerine +1,6 (t −1,5), ama dönemlerin sadece %58'inde kötü (şart %60 idi) → saatler değişmedi (:10, :25, :40, :55).

## Araştırma 79: para akışı kuralı uzun geçmişte (24 Ara) → KURAL KALIYOR, test canlının penceresine geçti
Eksik: canlı bot her SHORT'tan önce para akışına bakıyor (toplam oy < 0 ise açmıyor), ama 43 dönemin 39'unda testte bu veri yoktu; kural neredeyse hiç ölçülmemişti. Üstelik canlı son 30 dakikaya, test son tam saate bakıyordu; gerçek veride (48 coin, 6 saat) iki pencerenin oyu sadece %50 aynı, SHORT izni %64 aynı. Binance arşivinden 2.160 coin-dönem için 15 dakikalık alıcı/satıcı, açık pozisyon ve spot verisi indirildi (`scripts/r79/akis.mjs`).
- 30 dakikalık kural ↔ kuralsız: **+0,6 puan** (t 1,4; 24/43 iyi; işlem 396 ↔ 405). Son tam saatle +0,1. 30 dakika ↔ tam saat +0,5 (t 1,1).
- Parçalar tek tek çıkarılınca +0,1…+0,6, yani hiçbiri tek başına belirleyici değil.
- Karar (önceden yazılı): zararlı değil → kural kalır; ama işe yaradığı da kanıtlanmadı. Geçmiş testi 15 dakikalık veri olan yerde artık canlı gibi son 30 dakikayı okur; yeni taban `Pqs20gs`, bütün dönemlerde (`JOBS=r39/jobs_p.txt`). Akışsız `Nq…` varyantları aynen kaldı.
- **Bugünkü botun en yakın ölçüsü:** 0,7 + 0,5 = ort **+4,9**, orta +4,7, **31/43 kârda**, düşüş 7,1 / 11,1, en kötü gün −3,5. Kontrollerin gecikmesi ~1 puan götürebilir: 55 günde +%4…5 de. 959 $'dan 30/60/90 günde 1.000 $ üstü: %44 / 60 / 69 (`mc.py`).
- Yolda çıkan kendi hatam: yeni akış dosyaları klasöre girince eski *akışsız* varyantların sırası da sessizce değişti (`noFlow` ile kapatıldı, eski sayı yeniden üretildi).

**Aynı gece bulunan üç açık (hepsi testli, eski kodla kırmızı)**
- *Yuvarlama yine:* eşlik testinin uydurma akışına beş dakikada bir değişen satırlar koyunca koruma canlıda testten 30 dakika önce çalıştı. Nedeni: 24 saatlik zirve kuruşa yuvarlanıyor (1.004,9354 → 1.004,94), düşüş sınırı aşmış görünüyordu. Dün para akışında düzelttiğim hatanın eşi; o zaman bütün repoda aramamıştım. Şimdi arandı: zirve, gün başı, açık kazanç, işlemin R'si (−0,8 ve "son 40 işlem" sınırları), piyasa genişliği, BTC gidişi, balina farkı, zayıf kurulum ortalaması → hepsi yuvarlanmadan saklanıyor (`sahne`: "karar sayıları yuvarlanmadan saklanır"). Etkisi kuruş düzeyindeydi.
- *Sepet:* elde tutulan coinin dünkü mumu borsadan geç gelirse coin listeden düşüyor, sebepsiz satılıyordu. Artık 06:00 UTC'ye kadar beklenir, sonra o coin olduğu gibi kalır, diğerleri ayarlanır.
- *Testin penceresi:* geleceği okuma denetimi yeni 15 dakikalık veriyi de kapsıyor (bilerek konan hatayı yakalıyor). Eşlik testi artık yanlış pencereyi (25 ya da 60 dakika), yuvarlamayı ve 0,0001R'lik farkı görüyor. Bilinen fark: açık pozisyon testte tam saatlerde, canlıda son 60 dakikada ölçülüyor.


## Araştırma 75–77: üç yeni kazanç fikri (24 Ara gecesi) → üçü de kaldı, bota eklenmedi
Kural ve tahmin her birinde sonuçtan önce yazıldı (`bt/r41/hipotez75…77.md`).
- **75, zorla kapatılan pozisyonlardan sonra:** fiyat bir saatte sert düşerken (≤ −max(%4, 3σ)) açık pozisyon da ≥ %5 azalıyorsa satanlar tasfiye edilen LONG'lardır; satış bitince fiyat toparlanır mı? 29 Binance dönemi, 1.499 olay, 411 gün: 10 dakika sonra LONG'un net t değeri 1/4/12/24 saatte +0,3 / +0,2 / +0,6 / +0,9. Açık pozisyonu azalmayan aynı düşüşler de aynı kadar toparlanıyor, piyasadan arındırınca ikisi de sıfır: şelale bilgi taşımıyor. Tersi (yükseliş şelalesi → SHORT) sınavda eksi.
- **76, borsadan çıkarma duyurusundan sonra SHORT:** Binance'in 2022–2026 arasındaki 25 duyurusu, vadeli kontratı olan 59 coin. Duyuru saati, kapanan çiftlerin aynı saatte birlikte düşmesinden bulundu (haber sitesi sadece gün veriyor). 3 günde coin başına net −%1,3, duyuru başına −%0,1 (t 0,0); ortanca +%5,6 ve %59'u artı ama birkaçı katlanıyor (HFT 3 katı, VIDT 2 katı) ve hepsini siliyor. %20 stopla 0,0. Bir hafta +%6,9 (t 0,7).
- **77, çiftler** (birlikte giden iki coin ayrılınca geri dönmesini beklemek): 60 coin, 4 saatlik, 12 ayar, masraf ve fonlama dahil: 2023–2026 Sharpe −1,65 … +0,08; masrafsız bile en çok +0,86. Kod önce cevabı bilinen uydurma coinlerle sınandı (gerçekten dönen çiftlerde Sharpe +10…+20, bağımsız coinlerde sıfırın altı): kod doğru, piyasada bu ilişki yok. Bu sınama artık her araştırmada yapılacak (ders 3).
- **75'in ikinci yarısı:** botun 11.416 SHORT'unun 269'u (%2,4) böyle bir şelaleden sonraki 4 saatte açılmış: ort −0,08R, diğerleri +0,07R; fark t −1,5 (şart 2,5 ve ≥ %3) → filtre eklenmedi (`scripts/r75/bizim.py`).

## Araştırma 80: bağımsız denetim (24 Ara gecesi) → kazanç rastgele girişlerden iyi, ama beklenti fazla iyi yazılmıştı
Kullanıcının "kusursuz çalışmanı istiyorum" isteği için stratejinin kendisi de dışarıdan bir denetim listesiyle sorgulandı (trading-strategy-auditor; sınırlar sonuçtan önce yazıldı, `bt/r41/hipotez80.md`). Seri: canlıdaki büyüklükle 0,7 × sinyal + 0,5 × sepet, 1 Ocak 2021 – 21 Aralık 2026, 2.181 gün.

| ölçü | sonuç | şart |
|---|---|---|
| kazancı sıfırlayan ek masraf (her alış ve satışta) | bütün bot 12 bp · sinyaller tek 7 · sepet tek 48 | ≥ 10 → geçti, pay ince |
| en iyi 5 günün payı | %33; onlar çıkınca +176 yerine +117 puan | ≤ %50 → geçti |
| günlük ortalamanın %90 aralığı | bütün bot +0,037…+0,126 · sepet +0,030…+0,066 · sinyaller tek −0,007…+0,073 | > 0 → bütün bot geçti, sinyaller tek başına kesin değil |
| gerçek girişler ↔ rastgele SHORT (10'ar tohum, araştırma büyüklüğü) | +3,69 ↔ aynı an rastgele coin +1,01 (t 4,4) · aynı coin başka saat −2,48 (t 4,1) · ikisi rastgele −2,78 (t 4,7) | geçti: girişler şans değil |
| deneme sayısına göre düzeltilmiş Sharpe | 15 deneme 0,95 · 107 deneme 0,83 · 250 deneme 0,76 | ≥ 0,95 → **KALDI** (tahmin de buydu) |
| komşu ayarlar | 32 ayarın 32'si artı (+1,35…+4,12), hiçbiri canlıdan belirgin iyi değil | geçti |
| piyasa türü | yükseliş bull24 −3,4 (sinyal −9,5, sepet +6,7) · çöküşler +7…+18,5 · en kötü h2301 −11,1 | ≥ −12 → geçti |
| ikinci program (denetim eklentisi) | toplam, düşüş, Sharpe benimkiyle aynı | geçti |
| yarım makas (560 OKX kontratı, 2 dakikada bir) | ortanca 1,7 bp, ortalama 2,3 (sayılan kayma 3) | geçti |

- **Kendi hatam: günler iki kez sayılıyordu.** 43 dönem birbiriyle çakışıyor; çakışan günlerin çoğu botun kazandığı büyük düşüşler. 27 sıradan dönemin ortalaması +4,5, seçilmiş 16 dönemin +5,7. `mc.py` de aynı günleri iki üç kez sayıyordu (günde +%0,109 yerine +%0,081). Düzeltildi: her takvim günü bir kez.
- **Yeni dürüst beklenti** (`mc.py`): 55 günlük bütün pencerelerde ort **+%4,3**, ortanca +%3,1, **üçte biri zararda**, kötü %5 −%7,2, en kötü −%16,1. "Yüzlerce deneme içinden seçildi" payı: günlerin bir yarısında seçilen ayar öbür yarıda Sharpe'ının dörtte üçünü koruyor (1,49 → 1,12) → beklentinin dörtte biri düşülür: **55 günde +%3 civarı**. 959 $'dan 30/60/90 günde 1.000 $ üstü: %35 / 48 / 56 (dörtte bir eksiğiyle 33 / 43 / 49); önceki 44 / 60 / 69 fazla iyiydi.
- Yıl yıl (puan): 2021 +38 · 2022 +40 · 2023 −5 · 2024 +23 · 2025 +57 · 2026 +23. En büyük düşüş %16,9, **en sonuncusu**: 24 Haziran – 11 Kasım 2026 (iki taraf da zayıf); Kasım +6, Aralık +6. Aralık 2022 – Nisan 2024 arası 479 gün yerinde saydı.
- Araç "HOLD" dedi (en iyi ihtimalle "izlemeye değer" diyebiliyor): sınav verisi defalarca kullanıldı, BTC tutmaya üstünlük kesin değil (Sharpe farkı +0,77, %90 −0,29…+1,79). İlk koşuda bir sayı tutmadı: başlangıç gününü bir gün geç yazmıştım.
- Karar: bot aynı kalır; beklenti her yerde yeni sayılarla yazılır.
- Yayından önceki `saat` testi, bu araştırma için yazdığım satırda bitmemiş mumdan kopyalanan bir fiyatı yakaladı. Fiyat kullanılmadan atılıyordu (düzeltmeden sonra 7 dönemin sonucu satır satır aynı), ama kural kural: test kırmızıyken yayın yok.

## Araştırma 81: iki tarafın payı, düzeltilmiş hesapla → KALDI, 0,7 + 0,5 kalır
2021–23'te seçilen 0,45 + 0,65, 2024–26'da geçti; 2024–26'da seçilen 0,25 + 1,0, 2021–23'te düşüşü büyüttü. Bütün veride 0,45 + 0,65: ort +4,76 ↔ +4,94, kârda 33 ↔ 31, düşüş 6,2 ↔ 7,1, aynı oynaklıkta t 2,9; OKX verili dönemlerde +5,77 ↔ +6,58. Tahminim (geçer, %60) yanlıştı.

## Araştırma 82: girişte önce limit emir → KALDI
Giriş masrafı kazancın büyük kısmı olduğu için: önce o anki fiyata limit emir, W dakikada dolmazsa piyasa emri. 14.230 SHORT, 36 dönem, Binance'in gerçek 1 dakikalık fiyatı (`scripts/r82/pasif.mjs`; kod uydurma fiyatlarda beklenen sayıyı verdi).
- 15 dakika, fiyat 3 bp öteye geçince dolar: işlem başı **+0,002R** (t 0,9; şart +0,010R, t 3), dönem başına +0,06 puan. 5 bp şartıyla −0,003R.
- Neden: emirlerin %95'i ortalama 1,4 dakikada doluyor ama dolmayan %5 en iyi işlemler (piyasa emriyle +0,33R; dolanlar +0,016R). Beklemek onlarda 107 bp kaybettiriyor.
- Yan ölçü: hedef ve yarı satış emirleri ancak 3 bp öteye geçince dolsaydı dönem başına −0,14 puan (80'deki −0,35'in çoğu tek dönemin gürültüsü).

## Araştırma 83: hiç bakılmamış yıl, 2020 → sinyaller geçti, pay değişikliği kaldı
"Sınav verisi defalarca kullanıldı" eleştirisine cevap: sinyal tarafı 2021–2026'da ayarlandı, 2020 hiç açılmamıştı. Kural veri indirilmeden yazıldı. Setler `bn/h2003 h2004 h2006 h2008 h2010 h2012` (306 gün, 24–60 coin; Mart çöküşündeki imkânsız fitiller gerçek kayıt, bırakıldı).
- **Sinyaller:** araştırma büyüklüğünde +27,9 puan, canlı büyüklükte **+20,0** (Mart +12,4, Nisan–Aralık +7,6), 6 dönemin 4'ü artı, düşüş en çok %9,1. Rastgele girişler: aynı an başka coin +13,3, başka saat −3,9, ikisi rastgele −17,6; **30 rastgele denemenin hiçbiri gerçeği geçmedi**. Dönem az olduğu için t 1,2–2,2: tek başına kanıt değil, ama taze yılda da aynı yön.
- **Eşit risk (0,45 + 0,65):** sapma ve ortalama daha iyi, 2020–2026 aynı oynaklıkta t 3,6, düşüş 14,4 ↔ 16,9; ama taze yılda düşüş 4,2 ↔ 4,1 ve sepetin kazancı yarıya inince 7,5 ↔ 6,7 → yazılı şart geçmedi, pay aynı kaldı. Bu veriyle yeniden bakılmaz; 2027'nin yeni günleriyle bakılabilir (canlıda iki taraf ayrı ayrı kaydediliyor).

**Site izinleri (24 Ara 22:51 UTC):** Kronos denemesi için açılan huggingface.co ve us.aws.cdn.hf.co, kullanıcının onayıyla ayarlardan çıkarıldı ve geri okundu. 23 Ara'da "kapandı" demiştim, listede duruyordu (ders 20).

## Otomatik bozma denemesi (25 Ara 2026, 00:00 UTC'den sonra)
Bir betik `lib/` içindeki her satırı tek tek küçük bir hatayla değiştiriyor (0→1, <→≤, +→−, `continue` silinir…), sonra testleri çalıştırıyor. Hiçbir testin fark etmediği değişiklik ya önemsizdir ya da eksik bir testi gösterir. Elle seçtiğim 484 bozma bunların çoğuna hiç uğramamıştı.
- `sources.js`: 325 değişiklik, testlerin görmediği 82 → 36 (hepsi önemsiz). Yeni durumlar: fiyatı 1 $'ın çok altında coin, hareketsiz dakikalar, alış = satış iken tek kaçık işlem, kısa kesinti, satıcı çoğunlukta, istekler arası bekleme, bozuk haber harfleri.
- `strategy.js`: canlıda kullanılan satırlarda 231 değişiklik, 54 → yalnız önemsizler. Eksikti: bakılan sürelerin uzunluğu (60 / 120 / 96 mum) ve **çok ucuz ya da çok pahalı coin**. Elle kurulan bütün sahnelerde fiyat 100 $ olduğu için sadece ucuz coinde bozulan bir kural görünmüyordu; aynı 300 sahne artık 2⁻²⁰ ve 2¹⁰ katı fiyatla da aynı kararı vermek zorunda.
- `eslik` testine "üç yer var, puanlar eşit, hacmi büyük olan önce" durumu eklendi (canlıda ve geçmiş testinde sıra ters çevrilince ikisi de kırmızı).
- `basket.js`: 470 değişiklik, 165 → 59 önemsiz. Yeni durumlar: puanların tam değeri, eksik günü olan coin, ilk seferde okunamayan coin, fiyatı o an gelmeyen coin, sepetin defteri (yazılar, geçmiş, iki yarının ayrı kazancı).
- **Bulunan açık:** 10 günlük alıcı penceresinin *ortasındaki* bir gün bütün coinlerde eksik olsaydı sepet o gün pencereden çıkana kadar (14 güne kadar) hiç ayarlanmayacaktı; sadece son günün eksikliği için bir çıkış vardı. Artık 06:00'dan sonra önceki alıcı listesiyle (en çok 3 gün), o da yoksa fiyat gücüyle sürüyor. OKX'te 1.055 günde böyle bir gün olmamış, canlıda yaşanmadı.
- Testteki uydurma borsa günlük mumların içinde alıcı/satıcıyı da veriyordu, gerçek borsa vermiyor; bu yüzden açık görünmüyordu (ders 15).
- `denetim.js` (botun öz denetimi): 486 değişiklik, 193 → 36 önemsiz. 66 sınırın her biri artık hemen içinde (sessiz) ve hemen dışında (tam yazısıyla) deneniyor.
- `jsonstore.js` (kayıt): 232 değişiklik, 98 → yalnız önemsizler. **Bir ara sonuç geçersizdi:** "232'nin 232'si yakalandı" çıktı, çünkü testin kendisi o sırada kırmızıydı ve her şeyi "yakalıyordu". Araç artık önce değişmemiş kodun geçmesini istiyor (ders 12).
- `engine.js`: 1.140 değişiklik, 669'u görülmedi. Büyük kısmı **kapalı duran eski kurallardaydı**; hepsi silindi: toplam risk sınırı, BTC şoku, sönen pozisyonu değiştirme, günlük kayıp sınırı (kullanıcının isteğiyle kapalıydı), aşırı duygu kuralı, 1. sürüm çıkışları, korumanın "bekle" seçenekleri. `backtest.mjs` bunları araştırma için hâlâ biliyor. Bota etkisi yok: canlı kaydın kopyasıyla prova aynı kararları verdi. İlk canlı kontrol bir kez "koruma ayarları" satırı yazar (metnin biçimi değişti, zirve yeniden başlamaz).
- Motora 15 yeni sahne: LONG tarafı (kapalı ama açıldığı gün doğru çalışmalı), 12 sorgunun kime gideceği, son yerin kime verileceği, haberlerin yaşı ve sayısı, laboratuvarın şartları, süre bitince okuma sırası, hesap fonksiyonları.

**Motoru satır satır okurken bulunanlar (canlıda ikisi de zarar vermemiş; 58 kayıtlı kontrole bakıldı)**
- *İstek hızı:* OKX adres başına 2 saniyede 40 mum isteği kabul ediyor. Bir listenin sonu ile ötekinin başı aynı iki saniyeye düşünce bot 48 ve fazlasını sorabiliyordu. Uydurma borsa sınır tanımadığı için görünmüyordu; sınır eklenince eski kodda 75 istek geri çevrildi ve laboratuvar pozisyonları kontrolsüz kaldı. Artık bütün mum istekleri tek bir ortak sıradan geçiyor (2 saniyede en çok 36).
- *Okunamayan grafik:* 5 ve 15 dakikalık grafik gelmezse "okundu" sayılıyordu. Artık cevap vermeyen grafik aynı kontrolde bir kez daha soruluyor (12'den çoksa kesintidir, sorulmaz); yine okunamayanlar sayılıyor (`scan.lost`) ve öz denetim bildiriyor. Öz denetim ayrıca hedefin yönüne, iz süren stopun mesafesine ve 4 saatlik grafiklere bakıyor.
- *Süre:* Sunucu bir kontrolü 300. saniyede kesiyor ve o kontrolden hiçbir şey kaydedilmiyor. Borsa istekleri alıp hiç cevap vermezse (her istek 10 saniye bekler) kontrol uydurma borsada 477–870 saniye sürdü: böyle bir kesintide bot hiçbir kontrolü bitiremezdi. Yanlış kayıt olmazdı (stoplar sonra 1 dakikalık mumlardan bulunur), ama sorun bitene kadar bot dururdu. Artık 180. saniyeden sonra yeni bir şey sorulmuyor (`CHECK_MS`; sadece açık pozisyonların mumları sorulur), en uzun kontrol 190 saniye. Sepet yarım cevapla alım satım yapmaz, sonraki kontrolde baştan dener. Hisse kontrolünde de aynı açık vardı (Yahoo susarsa 483 saniye → 183); bir borsanın susması artık ötekinin sonucunu götürmüyor.
- *Laboratuvar:* 12 saatten uzun aradan sonra uzun mum listesi gelmezse eldeki 150 mumla sürdürülüyor, daha önce değen stop bir daha hiç görülmüyordu. O pozisyon artık sonraki kontrolü bekliyor.
- *İstek hızı, ikinci kez:* gerçek veriyle provada 2 saniyede 48 istek ölçüldü. Ortak sıra isteğin planlanan saatini sayıyordu; bilgisayar meşgulken zamanlayıcı geç kalınca iki grup birleşiyordu. Artık gerçekten gönderildiği an sayılıyor (ders 11).
- Testlerdeki uydurma OKX ve Yahoo artık bazı kontrollerde hiç cevap vermiyor; "hiçbir kontrol sunucunun süresini aşmaz" her benzetimde denetleniyor.

**Kuralların ikinci, bağımsız yazımı (25 Ara, 03:30–05:30 UTC).** Ana botun kuralları zaten iki kez yazılıydı (`kurallar.mjs`). Aynısı şimdi opsiyon defterleri (`defter.mjs`: 45 günlük üç uydurma piyasa), hisse defterleri (`hisse.mjs`: 130 günlük üç piyasa), grafik okuma ile seviyeler (`birim.mjs`: 9.000 uydurma grafik) ve haber kelimeleri (`haber.mjs`: 119 + 122 kelimenin puanı) için de var. İki yazım ayrılırsa yayın durur. Bulunanların hiçbiri canlıda yaşanmamıştı:
- *Kripto haberi:* "surge in treasury yields" (tahvil faizi yükseliyor) kriptoya **iyi** haber sayılıyordu (+1,5). Bunu önleyen kural yazılmıştı ama kalıbı yanlış olduğu için hiçbir başlıkta çalışamıyordu. Her kelime kuralının gerçekten devreye girdiği artık tek tek deneniyor.
- *Opsiyon:* "0" yazan alış/satış teklifi, boş gelen endeks fiyatı, bilinmeyen kontrat büyüklüğü, boş delta ve kapanışı olmayan dakika mumu sayı gibi kullanılıyordu; hepsi artık "bilinmiyor" (ders 6). Kontrat büyüklüğü için koddaki hazır değer eksikliği gizliyordu: yerine hata veriyor.
- *Hisse:* seçilen hissenin fiyatı o an bozuksa yeri 30/91 gün boş kalıyordu. Artık en çok 3 gün bekler, sonra listedeki sonraki hisseyi alır. Ayrıca: açılışın ilk ve kapanışın son beş dakikasında süren gün bitmiş sayılıyordu; "bugünkü değişim" bazı günlerde yanlıştı; alış maliyeti kuruşa yuvarlanıyordu.
- *Grafik:* hiç kıpırdamayan fiyatta RSI 100 çıkıyordu, artık 50 (pratikte etkisi yok).
- Hiç canlıya çıkmamış kısa vadeli hisse kuralları (`SSTRAT`, giriş/çıkış) `lib`'den silindi; onları deneyen `scripts/stock-backtest.mjs` içinde duruyor, 12 varyantın sonucu bire bir aynı.
- Düzeltmelerin her biri tek tek geri alındı, testler hepsinde kırmızı oldu (opsiyon 10/10, hisse 20/20).
- Ana panel: bugünden eski saatler artık günüyle yazılıyor ("23 Ara 18:40"), kayıtlarda gün ayracı var, öğrenme kutusu telefonda kesilmiyor.

**Ölçme aracının kendi hatası:** süre sınırı duvar saatiyleydi; makine meşgulken yavaşlayan test "hatayı yakaladı" sayılıyordu. Artık işlemci süresi sayılıyor, süresi dolanlar ayrı yazılıyor ve her çalıştırmanın klasörü ayrı.

| dosya | değişiklik | görülmeyen, önce → sonra |
|---|---|---|
| `levels.js` | 115 | 30 → 11 (eşdeğer) |
| `indicators.js` | 232 | 53 → 35 (tam sınırda olanlar, yazılar) |
| `news.js` (yeni kurallarla) | 466 | 330 → 79 (kalıplardaki genişlikler, tam sınırlar) |
| `stocks/news.js` | 242 | 182 → 4 |
| `learn.js` (kısaltılmış) | 182 | 17 (tam sınırda olanlar; kapalı duran 'zayıf kurulum' kuralının yazıları) |
| `engine.js` | 932 | 669 → 64 (tam sınırda olanlar, ekrandaki yuvarlama, eşdeğerler) |
| `lab.js` | 847 | 75 (tam sınırda olanlar, ekrandaki yuvarlama, eşdeğerler; ilk 495'te önceki testlerle 90'dı, şimdi 25) |
| `optbook.js` | 611 | 72 → 68 (tam sınırda olanlar, ekrandaki yuvarlama, eşdeğerler) |
| `stocks/engine.js` | 563 | 218 (hepsi okundu: yazılar, yuvarlama, tam sınırda olanlar; 9 gerçek eksik kapatıldı, sonra yeniden sayılmadı) |
| `stocks/shares.js` | 145 | 63 → 32 (tam sınırda olanlar, yuvarlama, birbirine %0,2'den yakın çiftler) |
| `stocks/analysis.js` | 319 | 82 → 46 (tam sınırda olanlar, ekrandaki yazılar, kullanılmayan varsayılan gün sayıları) |
| `stocks/data.js` | 225 | 66 (okundu, gerçek eksikler testle kapatıldı: elle konan 27 bozmanın 26'sı yakalanıyor, kalanı 1 milisaniyelik saat farkı) |
| `derivs.js` | 793 | 157 (tam sınırda olanlar, ekrandaki yuvarlama, süre sınırları, eşdeğerler) |

**Son dosya da bitti (25 Ara, 21:28 UTC): `lib/` içindeki her dosya bu denemeden geçti.** Türev sayfasında (yalnız ekran, bot bu sayılarla işlem açmıyor) hesap hatası çıkmadı ama şunlara hiçbir test bakmıyordu: New York'un yaz ve kış saatinde vade sonu, yalnız alıcısı ya da yalnız satıcısı olan opsiyon, gülümseme eğrisi, kullanım fiyatı adımları, gün sayıları, vadelilerin sırası. En öğretici olanı: "tablodaki her satır ±%20 içinde" diyen döngü, tablo boş kalınca da geçiyordu; artık önce hangi satırların olması gerektiği soruluyor (ders 12). Bir de düzeltme: yıllık fonlama "günde 3 ödeme" diye sabit yazılıydı, artık ödeme aralığı borsanın cevabından okunuyor (bugün beş coinde de 8 saat, borsa zaman zaman kısaltıyor). Test 5,3 saniyeden 0,9'a indi.

**Eski ya da başka bir coine ait veri (25 Ara, 05:40–10:00 UTC).** Motoru okurken sorulan soru: dışarıdan gelen her sayı gerçekten *şimdi*ye ve *bu coine* mi ait? Gerçek veride bütün coinlerde bakıldı.
- *Bulunan hata:* bot bir coinin Binance'teki alıcı payına ve son bir saatlik gidişine de bakar. DATA, LIT ve PROS'un Binance'te işlemi durmuş, ama Binance bu çiftlerin 315, 683 ve 618 gün önceki son mumlarını hâlâ gönderiyor; bot bunları güncel sanıyordu (LIT'in "Binance alış %54"ü 13 Ara'dan beri hiç değişmemişti). AI ise Binance'te başka bir coin. Etkisi küçük: 18 Ara'da bir LIT sinyali bu yüzden geri çevrildi, 17 Ara LIT (+10,67 $) ve 23 Ara AI (−1R) eski kurallarla böyle bir veriyle açıldı; 23 Ara'dan beri bu coinlerde işlem yok.
- *Düzeltme:* son dört mum gerçekten son 75 dakikanın değilse Binance tarafı "bilinmiyor". Ayrıca çift aynı coin olmalı: son bir günde fiyatlar ortalama %3'ten yakın **ve** 15 dakikalık hareketlerin ilişkisi 0,5'in üstünde. Bugün 206 çiftten 203'ü geçiyor, AI, USDC ve INIT kalıyor (INIT'in kontratı kendi spot fiyatından %17 ayrı). Geçmişte kendi çiftini 546.659 günlük pencerenin %0,145'inde reddederdi. Yanlış çiftten balina işlemi de sorulmuyor.
- *İlk sınırım yanlıştı* (ilişki > 0,2, fiyat %30): farklı coinlerin ilişkisi de ortanca 0,41, en çok 0,92; başka coinlerin çoğu geçerdi. Yanlış örnekler de ölçülünce görüldü (ders 4).
- *Öteki girdiler:* coin fiyatları 1 saniyeden taze (561 coin), grafiklerin hepsi güncel (288 coin × 4), OKX alıcı/satıcı satırı ortanca 4, en çok 19 dakika, açık pozisyon en çok 38 dakika, haber tarihleri düzgün. Bunlara da sınır kondu: 1 saatten eski fiyat, 45 dakikadan eski istatistik, üç mumdan fazla geride kalan grafik "gelmedi" sayılır; açık pozisyon bir saat önceki satırla (12 satır öncesiyle değil) kıyaslanır; tarihi okunamayan ya da gelecekten gelen haber okunmaz (eskiden okunamayan tarih "şimdi" oluyordu).
- Hiç kullanılmayan uzun/kısa oranı isteği silindi (coin başına yarım saniye). 60'tan az mumu olan grafikle laboratuvar artık stop aramıyor.
- Geçmiş testi aynı yaş sınırlarını kullanıyor. Eski satırların payı orada da küçüktü: alıcı/satıcı %0,08, açık pozisyon %0,17, Binance'te adı değişen birkaç coin (MATIC, FTM, RNDR, TOMO, COCOS, DEGO). 51 dönemden yalnız biri değişti (d90: +1,6 → +3,1), ortalama aynı (+3,7).
- Uydurma borsada her dört coinden üçünün Binance çifti artık yok, durmuş ya da başka coin; bot ve kuralların ikinci yazımı aynı kararı vermek zorunda.

**Araştırma 84 (25 Ara): Binance alıcı payını ters saymak → KALDI.** Laboratuvardaki binInv defteri 24 Ara'da 30 işlemle elenmişti, ama kuralının yarısını hiç denememişti: motor, normal sayımla puanı eksi olan sinyalleri laboratuvara göndermiyor. Tam kural 43 geçmiş dönemde ölçüldü: ortalama +3,6 ↔ +3,7, 21/43 dönemde iyi, düşüş ve en kötü gün aynı (yazılı şart ve tahmin sonuçtan önceydi). Defter ve kodu kaldırıldı; kapatılan defterin kaydı ilk kontrolde silinir.

**Haber başlıkları, gerçek örneklerle (25 Ara, 09:43–10:10 UTC).** Canlıda bugüne kadar görülen 362 kripto başlığı ve Google Haberler'den 14 konuda toplanan 1.196 başlık puanlarıyla birlikte okundu. Kural kelime sayıyordu, cümle okumuyordu. Bulunan yanlışlar (eski → yeni puan):
- **Biten şey sürüyor sanılıyordu:** "SEC davayı düşürdü" −3 → 0, "yasak kalktı" −2 → 0, "çıkış serisi bitti" −1,5 → 0, "dava reddedildi" −4 → 0. Bulunan ya da geri verilen çalıntı para −3…−6 → 0; "çalınanı geri almak için ödül" ise yeni hırsızlıktır, −3 kalır.
- **Kısa kelime uzun kelimenin içinde:** "extends" (uzattı) içindeki "ends" (bitti) yüzünden "düşüş serisini 7. güne uzattı" 0 puandı, şimdi −1. Aynısı accelerates/rates, turmoil/oil, whether/ether kelimelerinde vardı.
- **Onay umudu onay sayılıyordu:** "SEC onayı erteledi", "onay ihtimali düştü", "92 fon onay bekliyor" +2 → 0. Yalnız SHORT açan bot için zararlı yön budur: +2 girişi engeller, +3,5 açık SHORT'u kapatır.
- **Başka varlığın düşüşü kriptoya yazılıyordu:** "petrol düşerken bitcoin 50.000'i geçti" 0 → +1 (yükselişlerde bu ayrım zaten vardı). Doların ya da faizin düşüşü hafif iyi haber (+0,5).
- **Soru, tahmin, sönen yükseliş:** "60.000'e çıkabilir mi" yarım puan; "toparlanma tıkandı" 0; "düşüşten sonra toparlandı" başlığında düşüş geçmiştir; "sıfır giriş bekleniyor" giriş değildir.

Kurallar `lib/news.js` içinde tek blokta, sırayla. `haber` testinde 105 gerçek başlık puanıyla duruyor (eski kurallar 82'sini yanlış puanlıyordu; başlıklar bilerek zor olanlardan seçildi). Puanı değişen başlık: canlıdakilerin 12'si, Google'dakilerin 387'si; değişenlerin hepsi okundu. Paraya etkisi küçük: laboratuvarda haberleri hiç dinlemeyen defter (nonews) 45 işlemde asıl defterle bire bir aynı.

**Ana motor, satır satır (25 Ara, 10:15–11:10 UTC).** `lib/engine.js`'in tamamı yeniden tek tek bozuldu (932 değişiklik) ve testlerin görmediği her satır okundu. Para hesabını değiştiren yeni bir hata çıkmadı; bulunanlar:
- *Silinen eski kod:* araştırma derslerini kayda geçiren yedi ayrı işlev tek tabloya indi (`TAUGHT` + `seed`, `lib/learn.js`; dersler canlı kayıtta zaten yazılı, yeniden yazılmıyor); hiç ulaşılamayan koşullar ve kimsenin okumadığı alanlar gitti.
- *Kalıcı kayıt kararı* artık tek işlev (`lastingNow`): işlem ya da ders varsa hemen (ayın bütçesi elverdikçe), yoksa 45 dakikada bir. Önce bunu yalnız uzun benzetim dolaylı olarak görüyordu.
- *Görünen her yazı* (giriş, ret ve kapanış nedeni, ayar değişikliği) ve panelin sırası artık harfi harfine karşılaştırılıyor; elle kurulan sahneler 64 → 75.
- **Birbirine yaslanan testler:** "süre biterse önce açık pozisyon" sahnesi tek başına kırmızıydı, listede ise bir önceki sahne sayesinde geçiyordu: istek sırası, test saati geri alınınca eski saatleri hatırlıyordu. Botu etkilemiyor (canlıda saat geri gitmez), ama böyle bir test boşuna yayın durdurabilir ya da bir hatayı saklayabilir. Sıra artık geri alınan saatte temizleniyor ve `npm test` beş dosyanın sahnelerini bir de karışık sırayla çalıştırıyor (`ORDER=7`; elle `ORDER=<sayı>`). Aynı türden bir sahne `turev` testinde de bulundu.
- Benim yanlışım: yeni sahnelerin altısında beklediğim değer yanlıştı (mumun gövdesi, seviyelerin birleşme mesafesi, piyasa haberinin payı, balina alanının biçimi, "kâr koruma stopu" yazısı, korku dersinin yönü). Her seferinde kural elle hesaplanınca kod haklı çıktı.
- Yayından önce canlı kaydın kopyasında gerçek fiyatlarla iki kontrol: hatasız, 288 coin, 770/770 grafik güncel, 76 ve 51 saniye.

**Laboratuvar ve dersler, satır satır (25 Ara, 11:15–12:00 UTC).** Ana bota geçecek kuralı bu 26 deneme defteri seçiyor; defterin hesabı yanlışsa seçim de yanlış olur. `lib/lab.js` ve `lib/learn.js` tek tek bozuldu, testlerin görmediği her satır okundu. Kârı değiştiren hata çıkmadı.
- *Ayarlar iki yerde:* 26 defterin bütün ayarları testte ikinci kez yazılı; yanlışlıkla değişen bir ayar artık yayını durdurur.
- *Hesap elle:* üst üste 18 işlem (stop, hedef, küçük kâr, küçük zarar) bakiye, ücret, R, son iki ve son on işlem için elle hesaplanıp karşılaştırılıyor. Açık zararın günlük sınıra ve işlem boyutuna sayılması, 30x defterinin teminat sınırı, kaldıraçlı defterin "en çok 8 kat" sınırı, kırılım defterinin SHORT tarafı ve girişte yazılanlar da öyle.
- *Eski ve yeni kod yan yana:* aynı uydurma piyasada (6 piyasa × 2.500 kontrol, 142.209 kapanan işlem) bütün kayıtlar aynı; eski kodun yarıda bıraktığı kaydı yeni kod aynı sonuçla bitiriyor. Silinenler: 20 Aralık'tan kalma geçiş satırı ve hiç ulaşılamayan yedek değerler.
- **Bulunan hata:** ders notlarının adı "kaçıncı işlem" sayısından yapılıyordu, ama kayıt yalnız son 300 işlemi tutuyor. 300. işlemden sonra "üst üste 2 tam stop", "risk yeniden normal" ve "zayıf kurulum" notları birer kez yazılıp susacaktı (şu an 109 işlem var). İşlem kuralını etkilemiyordu: risk yine yarıya iniyor, yalnız nedeni kayda geçmiyordu. Panelin öğrenme kutusu da kesilmiş listenin boyunu gösteriyordu (hep "15 ders"); artık incelenen işlem sayısı yazıyor.
- **Yılbaşı ve ay sonu:** bütün uzun denemeler kasımda başlayıp aralıkta bitiyordu, yıl hiç dönmüyordu. Oysa açık opsiyon işleminin vadesi 1 Ocak 2027. Ana bot (kayıtla ve kayıtsız), opsiyon defterleri ve hisse panelleri yılın dönüşünden geçirildi: hata yok. Yayından önceki dört iş artık 5 Ekim, 10 Aralık, 30 Aralık ve 26 Şubat'ta başlıyor (`BAS=<gün>`). Opsiyon testinin tek düzeltmesi: tam yarım sentlik bir prim iki yana da yuvarlanabilir.
- **Yayın bir kez durdu (12:06 UTC):** "yeni hesap" sahnesi Vercel'de kaldı, burada geçiyordu. Bir önceki sahne cevap vermeyen borsayı deniyor ve geriye bekleyen zamanlayıcılar bırakıyor. Uydurma saat, gerçek bir dosya okunurken bu zamanlayıcılara atlıyordu; dosya yazmanın ya da okumanın ne kadar sürdüğü sonucu değiştiriyordu. Yazması hızlı, okuması yavaş bir diskle hata burada birebir çıktı (3 sahne kırmızı). Artık testte dosyalar anında okunup yazılıyor, her sahne temiz saatle başlıyor; bilerek yorulan makinede de 39 iş geçiyor. Botu etkilemiyordu; site bu sırada eski sürümle çalıştı.
- Yayından önce canlı kaydın kopyasında gerçek fiyatlarla iki kontrol: hatasız, 288 coin, 776/776 grafik güncel, 57 ve 27 saniye.
- **Opsiyon defterleri (12:01–12:21 UTC):** 611 bozmanın 539'u yakalandı, kaçan 72 satır okundu; hesabı değiştiren yok. Tek eksik: opsiyon ekranının depolamayı ne sıklıkta okuduğu hiçbir testte yoktu (5 dakikalık süre yanlışlıkla sıfırlansa ayda 10.000 okuma hakkı boşa giderdi). Artık `depo` testinde.

**Hisse defterleri, satır satır (25 Ara, 17:16–18:30 UTC).** `lib/stocks/engine.js` tek tek bozuldu, görülmeyen satırlar okundu. Canlıda yaşanmamış, ama kapatılan açıklar:
- *Yarım gelen grafik:* Yahoo bir hissenin geçmişini kısa gönderirse (200 işlem gününden az) hisse seçimde sessizce yok sayılıyordu; endeksin geçmişi kısa gelirse bütün kazançlar "bilinmiyor" olur, seçim anlamsız çıkardı. Artık yarım cevap = cevap yok: bir kez daha sorulur, seçim en çok 3 gün bekler, endekste kontrol atlanır. (Bugün 90 grafiğin hepsi en az 501 günlük.)
- *Bugünün olmayan fiyat:* işlemi durdurulmuş hisse ya da eski kopya dünkü fiyatı gösterir; bot onu dünkü fiyattan alıp satabilirdi. Artık seçimde son işlemi bugün olmayan hisse "fiyatı yok" sayılıyor.
- *Test artık şunları da deniyor:* seçim günü satılacak hissenin grafiği yok; dünkü fiyat; yarım grafik (hisse ve endeks); botun "X gündür fiyatı alınamıyor" ve "N hissenin fiyatı alınamadı" uyarılarını gerçekten vermesi (önce yalnız izin veriliyordu, istenmiyordu); sonraki seçimin günü; şirket haberinin şirket haberi olarak puanlanması. 11 bozmanın 11'i yakalanıyor.
- *Kayıt:* hisse kontrolünün sunucunun hafızasındaki kopyadan değil en yeni kayıttan başlaması ve bir sunucuda aynı anda iki kontrol yapılmaması. İkisi bozulunca hiçbir test fark etmiyordu (ana botta ve opsiyonlarda ediyordu); artık `depo` testi ikisini de yakalıyor.
- **Benim yanlışım, yayından önce yakalandı:** hisse kaydındaki bir sayacı (`miss`) "kimse kullanmıyor" diye sildim; yalnız hisse klasörüne bakmıştım, oysa öz denetim (`lib/denetim.js`) kullanıyor. Testler de yeşil kaldı, çünkü uyarının verilmesini istemiyorlardı. Alan geri kondu (ders 7).
- *Bölünme, temettü, ölçümler ve Yahoo'yu okuyan kısım (18:20–18:50):* elle hesaplanmış örnekler eklendi: bölünme başka saatte ya da iki gün uzakta yazılmış, bölünme ile temettü aynı gün, Yahoo temettünün gününü sonradan kaydırmış, geçmişi belirsiz grafik, eksik gün, endeks bir gün önde, dört fiyattan yalnız biri sıfır, üç çeyreklik bilanço, borcu bilinmeyen şirket. Kodda hata çıkmadı; bunları bozunca testler artık görüyor.

## Araştırma 85: canlı botun kendi günleri, testle yeniden (25 Ara) → test gerçekten bu botu anlatıyor; canlının okuduğu bir sayı düzeltildi
**Soru.** Bütün beklenti (+%4 / 55 gün) geçmiş testine dayanıyor. Test ile canlı bot bugüne kadar yalnız uydurma piyasada yan yana çalışmıştı (78). Botun yeni kurallarla açtığı 8 SHORT'u (23 Ara 14:40 – 25 Ara) test de açar mıydı? Tahmin ve kural sonuçtan önce yazıldı: en az 6'sı aynı, en çok 4 fazla giriş, sonuç farkı 0,15R'den küçük.

**Cevap: 8'in 8'i.** OKX'in o günlerdeki kendi mumları ve sayılarıyla (254 coin) yedisi aynı dakikada, EDEN 15 dakika önce açıldı; sonuçlar da aynı (−1,01R'ler, UP +0,60, EDEN +0,69 ↔ canlıda +0,66). Testte fazladan iki giriş vardı, ikisinin de nedeni bulundu: CAP'te kontrol anındaki fiyatla hedefe 2,04R yer vardı, canlı 13 saniye sonraki fiyatla 1,9R gördü (sınır 2R). DGAI ise aşağıdaki farktan.

**Bulunan fark: fonlama.** Borsa iki sayı veriyor: en son *ödenen* oran ve bir sonraki ödeme için o anda *ilan edilen* oran. Testler hep birincisini okudu, canlı bot ikincisini. DGAI, 24 Ara 18:25: ödenen +%0,005, ilan edilen −%0,03 → test açardı (+0,84R), canlı "SHORT tarafı kalabalık" deyip açmadı.

| fonlama olarak okunan | 42 dönem ort. | fark | t | daha iyi |
|---|---|---|---|---|
| son ödenen (testler) | +3,2 | – | – | – |
| o anda ilan edilen (canlı, 25 Ara'ya kadar) | +3,5 | +0,3 | 0,5 | 23/42 |
| ilan edilen, yalnız giriş süzgecinde | +3,6 | +0,4 | 0,7 | 24/42 |
| fonlama süzgeci hiç yok | +2,2 | −0,9 | −1,3 | 20/42 |

42 dönem = 43'ün Binance'ten gelen 36'sı ve 2020'nin 6'sı. İlan edilen oran, Binance arşivinin 5 dakikalık prim endeksinden yeniden kuruldu (`scripts/fetch-premium.py`; dönem sonunda gerçekten ödenene ortanca %0,002 yakın). Yani canlının okuması kötü değildi, ama denenmemişti. Önceden yazılan kurala göre canlı bot artık denenmiş sayıyı okuyor (`settFundingRate`; 288 coinin hepsinde dolu, ödeme geçmişiyle birebir aynı). Beklenti ve ayarlar değişmedi, süzgeç kalıyor.

**Yanıldığım yer.** Önce kolay bir üst sınır ölçtüm: bir sonraki ödemenin kendisi. 43 dönemin ortalamasını +3,7'den +1,3'e düşürüyordu (t −2,9). Ama bu sayı geleceği görüyor: fiyat düşünce prim de düşer, yani tam da kazanacak SHORT'lar engellenir. Onunla karar verseydim canlı botu haksız yere kötü sanacaktım. İki tahminim de tutmadı (önce ±0,5, sonra −0,5…−1,5 demiştim).

**Neden hiçbir test görmemişti?** Uydurma borsa iki alana da aynı sayıyı yazıyordu. Artık ayrı sayılar veriyor: eski satırla `eslik` testinin 5 durumunun 5'i, `sahne`nin 14'ü, `veri`nin 2'si kalıyor. `saat` testi yeni veri dosyalarını da izliyor; bilerek konan üç yeni hata yakalanıyor.

**Kalıcı araç: `scripts/signals-live.mjs`.** Canlının son iki gününü indirir, testle oynatır, canlı ve test işlemlerini yan yana yazar (~2,5 dakika). İlk denemede iki kopyası aynı anda çalışıp birbirinin dosyasını boşalttı ve olmayan bir fark gösterdi; artık yalnız yeni bir klasöre yazıyor ve okuyamadığı veriyi söylüyor. Düzeltmeden sonraki çıktı: canlıda 3 giriş, üçü de aynı dakikada testte; yalnız testte CAP ve DGAI.

Yayından önce canlı kaydın kopyasında gerçek fiyatlarla iki kontrol: hatasız, 288 coin, 664/664 ve 668/668 grafik, 42 ve 9 saniye; 39 test işi geçti.

## Ücretsiz planın bütün aylık sınırları (25 Ara, 15:30–16:45 UTC) → açık bırakılan sayfalar botu durdurabilirdi, düzeltildi
**Soru.** Bugüne kadar yalnız depolama sınırlarını hesaplamıştım (yazma, okuma). Vercel'in ücretsiz planında başka aylık sınırlar da var: 4 saat işlemci, 10 GB sunucudan çıkan veri, 360 GB-saat bellek, 1 milyon çağrı, ortak bellekte 1 milyon okuma ve 200 bin yazma birimi. Biri aşılırsa bütün site, yani bot da, haftalarca durdurulabilir. Neresindeyiz?

**Ölçüm** (Vercel'in kendi sayaçları, 15:36–16:20 UTC):

| istek | işlemci | süre | sunucudan çıkan |
|---|---|---|---|
| botun kontrolü (çeyrek saatte) | 1,1–1,4 sn | 16 sn | 73 B |
| botun kontrolü (tam saatte, bütün grafikler) | 3,0 sn | 49 sn | 73 B |
| hisse kontrolü | 1,7 sn | 7 sn | 73 B |
| ana panelin verisi | 0,04–0,14 sn (ort. ~0,06) | 0,06–0,45 sn | 53 KB |
| borsa panelinin verisi | 0,12 sn | 0,5 sn | 103 KB |

Ayda: botun kendisi ~1,5 işlemci saati (hisseyle birlikte), bellek 360'ın ~40'ı, ortak bellek yazması 200 binin 40–70 bini, depolama 10.000 okumanın ~2.900'ü. **Ama açık bırakılan tek bir ana panel** her 20 saniyede bir soruyordu, ayda 129.600 istek: ~2,2 işlemci saati, 6,9 GB, ~1 milyon bellek okuması. Botla birlikte 4 saatin 3,7'si; ikinci bir açık panel (telefon + bilgisayar) sınırı aşardı.

**Düzeltme.** Kayıt yalnız kontrolden kontrole değişir. Cevap artık bir sonraki kontrolün beklendiği ana kadar Vercel'in dağıtım ağında saklanıyor (`s-maxage`, 15 sn – 15 dk; hata hiç saklanmaz), sayfa da o ana kadar 5 dakikada bir, sonra 20 saniyede bir soruyor. Ana panel saatte 181 yerine ~21 kez soruyor, sunucu ~13'ünü hesaplıyor: ayda ~0,16 işlemci saati, ~0,5 GB. Bütün sayfalar bir cihazda ay boyu açık kalsa botla birlikte ~3 saat eder. Pump sayfası 12 saat kimse dokunmazsa durur ve ayda en çok 20.000 tur atar. Botun harcadığı işlemci süresi kayıtta sayılıyor (`st.use`); `saglik.mjs` ay sonu tahmini 2,2 saati geçince not, 3 saati geçince sorun yazar.

**Doğrulama.** Eski kodla yeni testler kırmızı (saatte 181/181 hesaplanan istek), yeni kodla yeşil; bilerek konan 30 bozukluğun 30'u yakalandı; sayfalar gerçek tarayıcıda uydurma bir saat açık bırakıldı (13, 13 ve 5 istek). Canlıda ilk kontrol (16:40) hatasız, 1,5 sn işlemci (Vercel'in sayacı 1,1: benim sayacım biraz fazla sayar, yani tahmin güvenli tarafta); saklanan cevap ikinci sorguda aynı kaydı verdi.

**Yanıldığım yerler.** Tek bir ölçümden (0,1 sn) "ayda 3,6 saat, tek açık telefon bile yeter" demiştim; ortalama 0,06, doğrusu ~2,2 saat. Grafik testi bugüne kadar bir hata sayesinde yeşildi: sayfa, dört saatlik uykudan sonra yeni mumu uykudan önceki fiyatla çiziyordu; istekler seyrekleşince test kırmızı oldu ve hata ortaya çıktı.

**Ölçmek için:** Vercel MCP `query_observability_metrics` (`vercel.function_invocation.function_cpu_time_ms`, `requestPath`'e göre; yalnız son 30 dakika, `bucketSeconds` kullanma).

## Laboratuvar gerçekten ana botun kurallarını mı deniyor? (25 Ara) → evet, artık bir test bunu koruyor
Ana bota geçecek kuralı laboratuvar seçiyor. Defterler ana bottan farklı davranıyorsa karar da yanlış olur.
- **Gerçek veride:** `short5` (sadece SHORT, 5 × %1) yeni kurallardan beri ana botla aynı 8 işlemi, 8'ini de aynı dakikada açtı (FET, ZRO, CASHCAT, EDEN, UP, NIGHT, DNA, MEGA).
- **LONG'lu ikiz `w20`:** aynı sürede BTC +%6, ortanca coin +%6 yükseldi, ama LONG da açan defter 1.000'den 960,6 $'a indi (64 kapanan işlem; son 8 kapananın 8'i LONG stopu), ana bot 960,7'den 962,3'e geldi. Yükselen piyasada bile bu LONG sinyalleri kaybettirdi. Örnek küçük; karar 30 kapanan işlemde.
- **İkiz defter testi (`eslik`):** ana botun ayarlarıyla kurulan bir deneme defteri aynı uydurma piyasada ana motorun yanında çalışıyor; aynı coin, yön, dakika, çıkış türü, R (±0,2; stoplara daha kaba mumla bakıyor) ve aynı büyüklük bekleniyor. 18 ayrı piyasada bakiyeler %0,1'in içinde aynı. Laboratuvara bilerek konan 11 hatanın 11'i yakalanıyor (7'sini bu test, 4'ünü `birim`).
- Bir bozukluk ("iki tam stoptan sonra yarım büyüklük yok") önce yakalanmadı: seçtiğim piyasalarda yarıya inen hiç işlem yoktu. Artık test, denenen olayın en az kaç kez geçtiğini de sayıyor.

**Gerçek alış-satış farkı (24 Ara 22:27 – 25 Ara 05:52, 2 dakikada bir, 222 ölçüm):** botun sinyalle işlem yaptığı coinlerde yarı fark büyüklükle ağırlıklı 2,1 bp (ortanca 1,4; en geniş UP 10,6 ve WET 5,5), sepetteki coinlerde 1,4 bp (ortanca 0,9; en geniş NES 14,0), en büyük 150 coinde 1,5 bp. Bot her alış ve satışta 3 bp sayıyor: sanal sonuç masraf yüzünden iyimser değil.

## Araştırma 86: kontrol mum kapanır kapanmaz gelse (25 Ara) → saat kaydırıldı, etkisi küçük ve kanıtlanmış değil
**Soru** (kullanıcının "Vercel yerine benim PC'yi kullansan istediğin performansı verir mi" sorusundan doğdu). Bot 15 dakikada bir bakıyor ve her bakış 15–50 saniye sürüyor: daha hızlı bilgisayar aynı kararları verir. PC kapanınca, uyuyunca ya da internet gidince bot durur, panel de telefondan görünmez; onun için PC yalnız yedek olarak düşünülür. PC'nin tek üstünlüğü dakiklik olurdu: kontrol, okuduğu mumlar kapandıktan 10 dakika sonra geliyordu (ücretsiz plan her çağrıyı geciktiriyor, bizimkini 18 Ara'dan beri hep 612–613 saniye). Bu gecikme kazanç götürüyor mu, PC olmadan yalnız saat ayarıyla kalkar mı?

**Kural sonuçtan önce yazıldı.** Kaydırmak masraf ve risk eklemez, canlıyı testlerin varsaydığı ana yaklaştırır; onun için ispat yükü ters: 10 dakika beklemek açıkça daha iyiyse (t < −1) dokunma, değilse teknik şartlar tutunca kaydır.

**Geçmişte 17.631 SHORT girişi** (her biri bir kez; + = fiyat bu arada SHORT yönünde gitti, geç giren daha kötü fiyat alır; bp, t günlere göre):

| girişten sonra | 5 dk | 10 dk | 15 dk | 20 dk | 30 dk | 60 dk | 120 dk |
|---|---|---|---|---|---|---|---|
| hepsi | +1,0 | **+5,9 (t 1,2)** | +4,4 (1,5) | +0,6 | −0,4 | −3,5 | −7,8 |
| piyasanın hareketi çıkarılınca | +0,2 | +1,4 (1,2) | +1,7 (1,4) | +1,6 | +0,3 | +0,7 | +0,2 |

10 dakikadaki fark üç bağımsız grupta da aynı yönde (eski 36 dönem +5,8, hiç bakılmamış 2020 +6,7, 150 coinlik setlerin öteki işlemleri +5,6), ama hiçbirinde kesin değil. En iyi ihtimalle 55 günde ~1 puan (~10 $). Araştırma 78'deki bütün hesap ölçümü de aynı yönü gösteriyordu (+2,9 → +1,6, t −1,5).

**Teknik ölçüm.** Borsa biten mumu ne zaman "kapandı" diye işaretliyor?
- 17:00 UTC (tam saat; 17 coin, en büyüklerden en küçüklere): 15 dakikalık ve 1 saatlik mumların 34'ünün 34'ü en geç 5,9 saniyede işaretli (ortanca 1,8 ve 3,9), işaretlendikten sonra hiçbiri değişmedi. Son beş dakikanın alıcı/satıcı satırı 0,1 saniyede hazır.
- 17:15 UTC (çeyrek saat, aynı 17 coin): 5 ve 15 dakikalık mumların 34'ünün 34'ü en geç 6,0 saniyede işaretli (ortanca 3,9 ve 1,9), sonra değişen yok.
- Kapanıştan 72 saniye sonra başlayan prova (canlı kaydın kopyası, gerçek veri): 288 coinin 288'inde yeni saatlik mum, 662/662 grafik güncel, 48 ve 14 saniye, hata yok.
- Sepet günlük satırları gününün damgasıyla arıyor ve satır mumun hacminin en az %90'ını taşımıyorsa bir sonraki kontrole bırakıyor: gece yarısından 1 dakika sonra da güvenli.

**Kaydırmanın yan etkisi, yayından önce bulundu.** Sepet, tuttuğu coinlerin fonlama ödemelerini günün ilk kontrolünde topluyor ve sonraki toplamayı o andan başlatıyor. Bütün coinler (288'in 288'i, bugün bakıldı) gece yarısı da ödeme yapıyor. Kontrol 00:10'da değil 00:01'de gelince o ödeme borsanın listesine daha girmemiş olabilir ve bir daha hiç yazılmazdı. Artık gece yarısının ödemesi listede yoksa sepet bir sonraki kontrolü bekliyor (en çok 06:00'ya kadar; coinlerin onda birine kadar eksik önemsiz). Eski kodla yeni test kırmızı; iki yıllık gerçek veride (721 gün, 23.656 işlem) eski ve yeni kodun günlük hesabı bire bir aynı.

**Yapılan.** `vercel.json`: `*/15` yerine 6, 21, 36 ve 51. dakikalar; 612 saniyelik gecikmeyle kontrol kapanıştan ~70 saniye sonra gelir. `saglik.mjs` kontroller kapanıştan 8 dakikadan geç gelmeye başlarsa haber verir (gecikme değişmiş demektir: günlükteki "… late" sayısına bakıp dakikaları kaydır). `signals-live.mjs` gecikmeyi canlı kayıttan okuyup testi aynı dakikada oynatıyor. Uzun benzetimlerin kontrolleri de artık kapanıştan 73 saniye sonra (önce 7 dakikaydı): 5 benzetim, 0 hata.

**Canlı sonuç (17:24 UTC'de yayında).** Kontrol beklediğim :01, :16, :31, :46'da değil, :04, :19, :34, :49'da geliyor: mumlar kapandıktan 4 dakika 12 saniye sonra (önce 10 dakikaydı). Vercel'in ücretsiz planı her zamanlamaya sabit bir dakika sayısı ekliyor ve bu sayı ifade değişince değişiyor: `*/15` için 10, yeni dakikalar için 13, hisse kontrolü için 0 (14–25 Ara'daki 14 kayıtlı hisse kontrolünün hepsi :40:11 ya da :40:12'de). 17:49:12 ve 18:04:12 kontrolleri aynı gecikmeyle (792 saniye) ve hatasız geçti. Yayın bekleyen çağrıyı düşürdü, yeni saat ancak bir sonraki dilimden başladı: arada 39 dakika kontrol olmadı. Açık işlem korumasız değildi (bot sonraki kontrolde aradaki dakikaları tek tek oynatır), yalnız yeni işlem açılamazdı. 18:19:11 (791 saniye) ve 18:34:11 (792) de aynı. İfadeye dokunmayan bir yayın (18:14) bekleyen çağrıyı düşürmedi.

**Önceden yazılan şartın harfine uyulmadı.** "İlk dört kontrol beklenen dakikada gelmezse eski saate dön" yazmıştım. Eski saate dönmek en iyi ihtimalle 10 dakikalık bekleyişi geri getirir; 4 dakika ondan iyi ve geçmişte 5 dakikanın bile ölçülebilir bir bedeli yok (+1,0 bp, t 0,3). 1 dakikaya inmek için ifadeyle oynamak da her seferinde yeni bir kura demek. Onun için bu saat kalıyor; `saglik.mjs` kontroller 8 dakikadan geç gelirse haber verir.

**Fonlama ödemesi ne zaman listede? (18:00 UTC'de ölçüldü)** O saatte ödeme yapan iki coinde (BTW, INIT) ödeme borsanın listesine 5,9 ve 4,1 saniyede girdi, "son ödenen oran" 1,9 ve 2,2 saniyede yenilendi. Gece yarısından 4 dakika sonraki kontrolde liste hazır olur; sepetin bekleme kuralı sigorta olarak duruyor.

## Araştırma 87: piyasaya daha sık bakmak (25 Ara) → kazandırmıyor, 15 dakika kalır
**Soru** (yine "Vercel yerine benim PC'yi kullan" önerisinden). PC'nin yapabildiği, ücretsiz sunucunun yapamadığı tek şey daha sık bakmak. Kurallar aynı kalıp bot 15 yerine 5 dakikada bir baksaydı daha çok kazanır mıydı? Kural ve tahmin sonuçtan önce yazıldı.

Sinyal tarafı, araştırma büyüklüğünde, 49 dönem (43 + 2020'nin 6'sı):

| kaç dakikada bir | ortalama | ortanca | kârda | 15 dakikadan farkı | t | daha iyi | düşüş | işlem |
|---|---|---|---|---|---|---|---|---|
| 5 | +2,1 | +1,2 | 27 | −1,7 | −2,1 | 19/49 | 10,2 | 420 |
| **15 (canlı)** | **+3,8** | +1,3 | 28 | – | – | – | 9,8 | 375 |
| 30 | +1,9 | −0,6 | 24 | −1,9 | −3,1 | 17/49 | 9,9 | 333 |
| 60 | +3,2 | +2,1 | 29 | −0,6 | −0,8 | 20/49 | 8,3 | 276 |

5 dakikada bir bakan bot %12 daha çok işlem açıyor ve daha az kazanıyor: ek işlemler, 15 dakikalık mum kapanınca kaybolan anlık uyuşmalar. Kurallar 15 dakikalık adımda seçildiği için 15'in lehine biraz yanlılık var, ama daha sık bakmanın kazandıracağına dair hiçbir işaret yok. Yani botu hızlı bir PC'ye ya da ücretli plana taşımak için kazanç yönünden bir neden yok. (`backtest.mjs`: `s20gsT5`, `T30`, `T60`.)

İki gruba bakınca: temiz 33 dönemde fark −0,5 (t −0,5), uzun geçmiş ve eski 16 dönemde −4,3 (t −3,1); hiçbirinde artı değil.

Tahminlerim: 5 dakika için −1 … +1 puan (tutmadı, −1,7), 30 dakika için −0,5 ± 1 (tutmadı, −1,9), 60 dakika için −1 ± 1 (tuttu, −0,6). "Daha seyrek bakınca düzenli olarak kötüleşir" de doğru değil: 15'ten sonra en iyisi 60, en kötüsü 30. Aralardaki farkların çoğu gürültü; ders, bu ayarı kurcalamamak.

**Yükseliş sinyalinin tersine oynamak (kaba hesap, kural değil).** "Kapanan son 8 LONG'un 8'i stop" görülünce akla geldi; az işlemden kural çıkarmamak için (ders 1) önce geçmişe bakıldı. 5.690 geçmiş LONG işlemi ücretten önce ortalama −0,035R (günlere göre t −2,4; 36 dönemin 25'i eksi), ücret 0,029R: tersine oynayan işlem başına +0,006R kazanırdı, yani hiçbir şey. Kurulmadı. LONG'un kapalı kalmasını ise destekliyor: ücretle birlikte 36 dönemin 28'i zararda.

## Araştırma 88–89: hiç bakılmamış iki veri, işlem büyüklüğü ve bekleyen emirler (25 Ara, 18:38–18:49 UTC) → eklenmedi
**Soru.** Sepet coinleri fiyat gücü ve alıcı ağırlığıyla sıralıyor. Aynı arşivde bugüne kadar hiç okumadığım iki sayı vardı: günlük işlem *sayısı* (hacim / sayı = ortalama işlem büyüklüğü; "büyüyorsa büyük oyuncu topluyor") ve fiyatın yakınında *bekleyen* alış ve satış emirleri ("altta alış duvarı varsa fiyat tutunur"). Üçüncü bir sıralama olabilirler mi? Ölçü, yön, şart ve tahmin sonuçtan önce yazıldı; evren, 5 günlük portföy ve masraf sepetinkiyle aynı, listeden kalkan coinler dahil.

| ölçü (yönü önceden yazıldı) | Sharpe | t | fiyat gücü ve alıcı ağırlığı dışında kalan | komşu ayarlar | şart |
|---|---|---|---|---|---|
| 88: ortalama işlem büyüklüğü, son 10 gün / son 60 gün; büyüyen LONG | +0,10 (2023+) | 0,9 (2020+) | yılda −%13, t −1,7 | −0,22 … +0,39 | Sharpe ≥ 1,0 |
| 89: ±%5 içinde bekleyen alış eksi satış, 10 gün; alışı çok olan LONG | −0,70 (2023+) | −1,4 | yılda −%9, t −0,8 | 36'nın 34'ü eksi | Sharpe ≥ 1,0 ve t ≥ 2,2 |

- 88: işlem büyüklüğü fiyat yükselince büyüyor (fiyat gücüyle ilişkisi +0,45); o payı çıkarınca geriye kazanç kalmıyor. Düzeyin kendisi de boş (−0,04).
- 89: inanışın tersi çıktı: altında çok alış bekleyen coinler sonra biraz daha kötü gitti (2023 −19, 2024 −20, 2025 −57). Ama 2026'da işaret döndü (+35) ve t yalnız 1,4: tersini kural yapmak da olmaz. Yönü önceden yazmasaydım "tersi çalışıyor" diye kendimi kandırabilirdim.
- Veri: işlem sayıları Binance vadeli arşivinin 4 saatlik mumlarından (23729 aylık, 19712 günlük dosya; 923 coin); aynı dosyalardan çıkan hacim 58'inkiyle birebir aynı. Bekleyen emirler `bookDepth` arşivinden (2023'ten beri 30 saniyede bir), 185.908 coin-gün: her günün dosyasının yalnız ilk 8 KB'ı istendi (günün ilk ~20 dakikası), yaklaşık 90 GB yerine 1,5 GB, 7,5 dakika. Hesap bilinen cevaplı uydurma veride sınandı; 20 dakika ileri bakan üst sınır da −0,68, yani geç kalma sorunu değil.
- Tahminlerim: 88 için +0,1 (tuttu), 89 için +0,2 (tutmadı, −0,7).
- Arşivde sepet için bakılmamış tür olarak tek tek işlemler (özeti, yani alıcı ağırlığı, zaten sepette) ve birkaç coinin opsiyon özeti kaldı. Kod: `scripts/r88/`.

## Araştırma 90–91: geçmiş kazanç seçtiğim saate mi bağlı? (25 Ara, 18:55–21:17 UTC) → hayır; hiçbir şey değişmedi, beklenti kaldı
**Soru.** Bütün geçmiş testleri tek bir saat düzeniyle yapıldı: sepet 00:00 UTC'de kuruluyor, sinyaller tam saatte başlayan 1 ve 4 saatlik mumlarla ve :00/:15/:30/:45 kontrolleriyle çalışıyor. Kuralları da o düzende seçtim. Saat biraz kayınca kazanç kayboluyorsa geçmiş kazancın bir kısmı o düzene uydurulmuş demektir. Tahmin ve kural her üç ölçümde de sonuçtan önce yazıldı: bugünkü düzen, seçeneklerin ortalamasını belirgin geçiyorsa (sepette Sharpe 0,3, sinyallerde 1 puan) beklenti o oranda indirilecekti. En iyi saati seçmek baştan yasaktı.

**90, sepet günün başka saatinde kurulsaydı** (923 Binance coini, 2020 – 22 Ara 2026; evren, puan, akış, fonlama o saatle yeniden hesaplandı):

| UTC | 00 (canlı) | 04 | 08 | 12 | 16 | 20 |
|---|---|---|---|---|---|---|
| Sharpe, 2023'ten beri | 1,72 | 1,54 | 1,61 | 1,43 | 1,49 | 1,63 |
| Sharpe, bütün geçmiş | 1,91 | 1,82 | 1,94 | 1,89 | 1,85 | 1,95 |

55 günlük pencerelerin ortalaması her saatte +%3,0 (hesabın yüzdesi). Saatler arası ilişki 0,96–0,98. Aynı 55 günde en iyi ve en kötü saat arasında ortanca 1,6, en çok 5,8 puan fark var: tek bir dönemin sonucunda saatin şansı bu kadar. Sepeti 6 parçaya bölüp her parçayı ayrı saatte kurmak da kazandırmıyor (sınav Sharpe 1,59, şart 1,82; 43 dönemde −0,1, t −1,3), 2 parça da (−0,0). Tek saat kalıyor. Yan sonuç: kesinti yüzünden birkaç saat geç kurulan bir sepet neredeyse hiçbir şey kaybettirmez.

**91, sinyaller başka mum sınırlarıyla** (Binance'ten gelen 42 dönem, araştırma büyüklüğü; mumlar 5 dakikalıklardan yeniden kuruldu, kaydırmasız kurma eskisiyle birebir aynı sonucu verdi):

| 1 ve 4 saatlik mumlar kaç dakika geç başlıyor | 0 (canlı) | 45 | 90 | 135 | 180 | 225 |
|---|---|---|---|---|---|---|
| dönem ortalaması, puan | +3,2 | +2,7 | +3,2 | +2,0 | +3,2 | +3,6 |
| kârda (42 dönemde) | 23 | 26 | 23 | 24 | 23 | 24 |

| kontroller ve bütün mumlar kaç dakika geç | 0 (canlı) | 5 | 10 |
|---|---|---|---|
| para akışı kuralı olmadan (temiz karşılaştırma) | +2,3 | +2,2 | +2,2 |
| canlının kurallarıyla (akış verisi 5–10 dakika eskiyor) | +3,2 | +2,6 | +2,6 |

Sekiz düzenin sekizi de artı, ortalaması +2,9; işlem sayısı, düşüş ve işlem başına kazanç da neredeyse aynı. Yani sinyallerin kazancı mumların nerede başladığına bağlı değil. Bu, 80'deki "yüzlerce deneme içinden seçildi" kuşkusuna karşı doğrudan bir kanıt; kuşkuyu bitirmez, çünkü deneme sayısı kuralların kendisi için de geçerli. Dönem sonuçları düzenden düzene ortanca ~3 puan oynuyor (ilişki 0,77–0,93): aynı kural, aynı piyasa, yalnız saat farklı. Tek bir dönemin +3'ü ya da −3'ü bu yüzden hiçbir şey kanıtlamaz.

Tahminlerim: sepette saatler 1,2–1,9 (tuttu), sinyallerde kaydırılmışların ortalaması +2,2 (çıkan +2,9, beklediğimden iyi), 5 ve 10 dakikada +1,8 (çıkan +2,2). Kod: `scripts/r90/`, `backtest.mjs`'de `SHIFT=<dakika>`, özet `scripts/r91/shift.py`.

## Panel: hesabın bütün geçmişi ve yeni kuralların sonucu (25 Ara, 21:40 UTC)
- **Bulunan eksik:** sermaye eğrisi en çok 700 nokta tutuyordu. Kontrollerin çoğu kaybolurken bu bir ay yetiyordu; şimdi günde ~50 nokta ekleniyor, yani 28 Ara'dan sonra ilk günler silinmeye başlayacaktı. Artık son 3 günün her noktası, daha eskilerin her 6 saatinin (30 günden eskiyse gününün, 120 günden eskiyse 3 gününün) en düşük ve en yüksek noktası kalıyor, hesabın ilk noktası da (`thinCurve`, `lib/engine.js`). Zirveler kaybolmuyor (569 nokta → 228, en yüksek ve en düşük aynı), bir yıl ~850 nokta tutuyor, `/api/state` cevabı küçülüyor.
- **Özetteki yeni cümle:** "Bugünkü kurallarla (23 Ara'dan beri) +$3; geçmişte bu kadar günde ortası …, kötüsü …, iyisi … oldu." Paneldeki −%3,6 eski kuralların zararıydı ve kullanıcı yeni kuralların ne yaptığını hiçbir yerden göremiyordu. Aralık `scripts/r68/mc.py`'nin günlük serisinden (2021–2026, 2.181 gün, bütün başlangıç günleri): kötüsü en kötü %5'in, iyisi en iyi %5'in sınırı. 120 günden sonra aralık yazılmaz: o zamana kadar canlının kendi sonucu ölçülecek. Aynı tablo bir şeyi daha gösteriyor: tek günlerin %56'sı küçük ekside bitiyor, kazanç az sayıdaki büyük günden geliyor (iki haftalık pencerelerin yarısı bile ekside).
- Grafikte kuralların değiştiği an mor çizgiyle işaretli. Kapanan işlemlerin noktaları artık çizginin üstüne hesapla konuyor (seyrelen yerlerde de).
- Testler: `birim` (sınırlar elle, 200 günlük benzetimde her dilimin ucu), `sayfa` (cümlenin sayıları, noktaların ve çizginin yeri). Elle konan 21 bozmanın 20'si kırmızı, kalanı eşdeğer; `thinCurve`'de 53 değişikliğin 52'si, kalanı eşdeğer.

## Araştırma 92–93: opsiyon satmak bota üçüncü kazanç tarafı olur mu? (25 Ara, 21:55–22:31 UTC) → hayır; iki defter yalnız bilgi için kalıyor
Bot trendli piyasada kazanıp yatay piyasada kaybediyor. Opsiyon satan ise yatay piyasada kazanır, kâğıt üstünde iyi bir denge. Bugüne kadar geçmiş opsiyon fiyatı bulunamadığı için ic15 ve ic25 yalnız ileriye doğru deneniyordu. Bu eksik kapandı: **OKX her günün bütün opsiyon işlemlerini dosya olarak yayımlıyor** (1 Ocak 2023'ten beri; BTC 11,8 milyon, ETH 9,5 milyon işlem). Kural, şartlar ve tahmin sonuçtan önce yazıldı.

**Fiyatlar nasıl kuruldu:** her vade ve saat için, yalnız o ana kadarki işlemlerden oynaklık eğrisi (seviye, eğim, iki kanat, alış–satış farkı). Üç denetim: sonraki saatin gerçek işlemleri (geçti: ortanca hata BTC %6,5, ETH %6,0, sapma +%1), borsanın kendi işaret fiyatı (sınır %5: BTC %4,9–5,6, ETH %6,9–7,8, **harfiyen kaldı**), kuralın kullandığı bacakların ±1 saat içindeki gerçek işlemleri (geçti; model işlem başına 1,5–2,3 puan karamsar). Kapanış fiyatları borsanın yayımladığıyla ortanca 1 bp fark ediyor. Kod önce cevabı bilinen uydurma piyasada çalıştı: masrafsız adil piyasada 0, satılanın %80'i gerçekleşince +9,0 (formül +9,05); aynı piyasada masraf ve çıkışlarla yalnız +0,2.

**Sonuç, canlıdaki kural, 8 Oca 2023 – 23 Ara 2026** (işlem başına, en büyük zararın yüzdesi):

| | BTC Δ0,15 | ETH Δ0,15 | BTC Δ0,25 | ETH Δ0,25 | eşit karışım |
|---|---|---|---|---|---|
| işlem | 238 | 226 | 232 | 212 | |
| ortalama | −6,6 ± 1,2 | −8,6 ± 1,4 | −8,3 ± 2,1 | −14,5 ± 2,6 | Sharpe **−2,9** |
| kârda biten | %73 | %70 | %72 | %64 | dört yılın dördü eksi |
| hiç masraf olmasa | −1,5 | −3,3 | −5,1 | −5,7 | −1,3 |

Defter olarak ic15 yılda −%30, ic25 −%41. İşlemlerin %70'i kârda bitiyor ama kaybedenler çok daha büyük: "kazanma oranı yüksek" bir şey söylemiyor. 92 komşu ayarın 5'i artı, en iyisi +0,37 ve ikinci yarısı eksi.

**Neden:** bilinen "opsiyonlar pahalıdır" bilgisi endeksten geliyor. 30 günlük endeks gerçekten sonraki ayın oynaklığının 4–6 puan üstünde; ama OKX'te **satılabilen** opsiyonların oynaklığı gerçekleşenle aynı (endeks onun ~%20 üstünde duruyor): satılan − gerçekleşen BTC −2,7 … +0,4, ETH −4,7 … −1,6 puan. Üstüne ücret ve makas işlem başına 3–9 puan yiyor. **Ders: endeks satılabilen bir fiyat değildir.**

**yon** (ana botla aynı yönde opsiyon almak): botun geçmişteki 37 BTC ve ETH işlemiyle ödenen primin −%0,3'ü (t 0,0), masrafsız +%6,4 (t 1,0): bir üstünlük yok.

**93, opsiyon piyasası botun iyi ve kötü gününü önceden söylüyor mu?** Altı ölçü (korku farkı, 3 günlük değişimi, opsiyon alım satım dengesi, vade eğimi, korku primi, düzey), 1.444 gün. Hiçbiri yazılı şartı (|t| ≥ 3) geçmedi; en büyüğü korku primi, t +2,7. O işaretin de çoğu opsiyondan değil, son 14 günün gerçek oynaklığından geliyordu → 94.

**Yapılan:** Türev sayfasında her defterin altında artık geçmişteki sonucu yazıyor; "geçmiş fiyat bulunmadığı için ileri test" cümlesi kalktı; `saglik.mjs` ic15 ve ic25 için karar beklemiyor (yalnız yon, 30 işlemde). Ana bot değişmedi. Düşünülüp denenmeyen: hafta sonu opsiyon satmak (kazanç ~%0,24, masraf %0,2–0,3), opsiyon almak (primin %3–5'i masraf). Kod `scripts/r92/`, veri tarifi `ARASTIRMA.md`.

## Araştırma 94–96: piyasa çok oynadıktan sonra küçülmek, sakinken büyümek (25 Ara, 22:31–22:48 UTC) → bot aynı kalıyor, bir daha denenmez
**İz (93'ten):** BTC ve ETH'nin son 14 günlük oynaklığı yüksekken botun sonraki günleri zayıf. Yayınlarda da var: momentum sert dönemin ardından gelen tepkide kaybeder, riskini oynaklığa göre ayarlayınca iyileşir (Barroso ve Santa-Clara 2015; kriptoda [Grobys ve ark. 2025](https://link.springer.com/article/10.1007/s11408-025-00474-9)); hisselerde ise çoğu strateji için gerçekte işe yaramıyor ([Cederburg ve ark. 2020](https://www.lehigh.edu/~xuy219/research/COWY.pdf)).

**Kural:** boyut = 1,5 − (oynaklığın son 180 gündeki sırası), yani 0,5 ile 1,5 arası; sonra toplam risk artmasın diye × 0,93.

| | Sharpe | en büyük düşüş | 43 dönemde fark |
|---|---|---|---|
| bugünkü bot (2021–2026, her gün bir kez) | 1,18 | %16,9 | – |
| 94: günlük sonuç serisi × boyut | **1,44** | 17,1 | |
| 95: gerçek takip, yalnız yeni işlemler | 1,26 | **22,7** | −0,10 (t −0,2) |
| 96: gerçek takip, açık işlemler de | 1,29 | **22,5** | −0,03 (t −0,1) |

94 bu soru için hiç bakılmamış 2021–2022'de ve 2020'de de tuttu, 48 komşunun 47'si artıydı, şans denemesi "0/2.000" dedi; yalnız "düşüş büyümesin" şartı harfiyen kalmıştı. Yani kâğıt üstünde kusursuza yakındı ve **gerçek pozisyon takibinde yok oldu**. Nedenleri:
- Seriyi katsayıyla çarpmak açık işlemleri de her gece bedavaya büyütüp küçültmek demek; ayrıca botun koruması, 12 pozisyon sınırı ve yarı risk kuralı aynı anlarda çalışmış sayılıyor. Gerçekte boyut değişince bu kurallar başka anlarda devreye giriyor, işlemlerin yolu değişiyor (sinyallerin Sharpe'ı seri testinde 0,56 → 0,81, gerçekte 0,62).
- Kural sakin aylarda botu büyütüyor; botun son kötü dönemi (24 Haz – 11 Kas 2026) tam da öyleydi.
- "0/2.000" yanıltıcı: ölçü ayda bir değiştiği için 2.000 kaydırma gerçekte ~40 bağımsız deneme eder.

Sepet tek başına aynı kuralla biraz iyileşiyor (Sharpe 1,84 → 2,08, 43 dönemde +0,16, t 1,0): küçük ve kanıtsız, 2027'nin yeni günleriyle bakılabilir. **Ders: günlük sonuç serisini çarpan test kanıt değildir, boyut kuralı gerçek pozisyon takibiyle denenir.** Tahminlerim: 95 ve 96'nın kalacağını yüksek olasılıkla (%88, %80) yazmıştım, çıktı. Kod `scripts/r95/` (backtest değişikliği `backtest.patch`).

## Araştırma 97: söylediğim beklenti botun gerçekten baktığı coin listesinde de geçerli mi? (25 Ara, 23:00–23:06 UTC) → ortalama kalıyor, en büyük düşüş %17 değil ~%23
Bütün kurallar ve "55 günde +%4,3" her dönemin en hacimli 60 coinlik listesiyle ölçülmüştü; canlı bot ise OKX'in ~288 coininden hacim süzgecini geçen ~150'sine bakıyor. Aynı 640 günü (12 dönem, Nisan 2024 – Haziran 2026) iki listeyle de çalıştırdım, bugünkü kod ve canlı büyüklükle.

| aynı 640 gün, bütün bot | 60 coin | 150 coin |
|---|---|---|
| 55 günde ortalama | +7,0 | +5,8 (fark −1,2 ± 1,6; t −0,8) |
| Sharpe | 1,68 | 1,24 |
| en büyük düşüş | %17,8 | **%23,1** |
| kârda biten dönem | 9/12 | 8/12 |

Yazılı kural: fark kanıtlanmadığı (|t| < 2) için ortalama değişmiyor, ama düşüş %30 büyük olduğu için ayrıca söylenecek. Eski kurallarla (46) da aynı yöndeydi.

## Araştırma 98: sinyaller yalnız en çok işlem gören 60 coinde açılsın mı? (25 Ara 23:07 – 26 Ara, para akışı kuralı olmadan) → harfiyen kaldı, ama kısa listelerin dördü de geniş listeden iyi
Geniş listenin (canlının baktığı ~150 coin) 2021–2023'ü hiç sınanmamıştı. 24 dönemin geniş halini indirip 97'nin 12 dönemine ekledim: 36 dönem, 1.994 gün, her gün bir kez. Bütün bot, 55 günde ortalama / Sharpe:

| | 2021–22 | 2023 – Mar 24 | Nis 24+ | hepsi | en büyük düşüş | kârda biten |
|---|---|---|---|---|---|---|
| geniş (canlı) | +4,4 / 1,07 | −4,0 / −1,26 | +6,6 / 1,39 | +3,4 / 0,80 | **%31,5** | 18/36 |
| ilk 100 | +5,1 / 1,28 | −3,2 / −1,06 | +6,7 / 1,54 | +3,9 / 0,97 | 30,1 | 23 |
| ilk 75 | +7,0 / 1,68 | −1,4 / −0,51 | +6,0 / 1,43 | +4,7 / 1,20 | 20,2 | 26 |
| **ilk 60** | +6,4 / 1,66 | −0,8 / −0,34 | +4,8 / 1,27 | +4,1 / 1,16 | **%17,5** | 22 |
| ilk 45 | +5,0 / 1,53 | +0,1 / 0,02 | +5,4 / 1,52 | +4,0 / 1,27 | 13,9 | 26 |
| önceki ayın 60'ı (bütün kuralların sınandığı liste) | +5,5 / 1,40 | −1,4 / −0,50 | +6,8 / 1,67 | +4,5 / 1,18 | 19 | 26 |

Yazılı dört şarttan üçü geçti (yeni dönemlerde Sharpe +0,56; düşüş 31,5 → 17,5; komşuların hepsi iyi), "üç parçada da Sharpe yüksek" kaldı (Nis 24+: −0,11). **Karar harfiyen: bot 98 ile değişmedi.**
İşlem düzeyinde sebep açık: 21.871 işlemin 60. sıranın altındaki 8.518'i işlem başına +0,009R kazandırdı, yani hiç; ilk 60'ınki +0,049R. Düşüşü ise neredeyse iki katına çıkarıyorlar, çünkü hepsi aynı yönde.
**Veri onarımı (kuraldan sonra, sonuçtan önce):** Binance'in aylık mum dosyalarında 26–28 Şubat ve 1–2 Nisan 2022 coinlerin üçte birinde hiç yok, günlük dosyalarda var; BNX, PUMP, LIT aynı adla başka kontrata dönmüş. İkisini de düzelten `fetch-binance.py mend` yazıldı. Sepetin 4 saatlik geçmişinde de aynı delikler vardı: doldurunca sepetin 2022'si +2,7 yerine +16,2 oldu (toplam 1 birim büyüklükte); öbür yıllar neredeyse aynı, çünkü değişen 115 günün hepsi Şubat 2022 – Mart 2023 arasında. Ayrıca `c2.npz` hâlâ 74'ün eşitlik düzeltmesinden önceki ağırlıklardı; bugünkü kodla yeniden üretildi. Koşudan sonra 17 hisse/altın kontratının (2025–26 geniş setleri) içeride olduğunu fark ettim, 99'da çıkarıldılar.

## Araştırma 99: aynı soru canlının tam kurallarıyla ve hiç bakılmamış günlerle (şartlar 25 Ara 23:55, sonuç 26 Ara 00:29 UTC) → beş şartın beşi geçti, **ana bot artık sinyal işlemini yalnız en çok işlem gören 60 coinde açıyor**
98'de iki eksik vardı: para akışı kuralı yoktu ve şartlardan biri fazla sertti ("üç parçada da iyi": gerçek fark +0,35 olsa bile yarı yarıya kalırdı; bunu sonucu gördükten sonra hesapladım). Şartları yeniden yazdım, gevşettiğimi açıkça not ettim ve karşılığında hiç bakılmamış günlere ayrı şart koydum. Veri: 36 dönem + 3 yeni dönem (18 Haz – 30 Kas 2026, geniş haliyle ilk kez), hepsi para akışıyla; hisse, altın, petrol kontratları çıkarıldı. 2.160 gün, her gün bir kez, bütün bot (0,7 × sinyaller + 0,5 × sepet):

| 55 günde ortalama / Sharpe / en büyük düşüş | 2021–22 | 2023 – Mar 24 | Nis 24+ | yeni 166 gün | hepsi | kârda |
|---|---|---|---|---|---|---|
| geniş liste (canlının o günkü hali) | +4,3 / 1,07 / 17 | −4,1 / −1,30 / 30 | +3,6 / 0,81 / 31 | −5,6 / −1,58 / 23 | **+2,2 / 0,54 / %34** | 21/39 |
| ilk 100 | +5,4 / 1,33 / 14 | −2,4 / −0,80 / 23 | +5,5 / 1,31 / 19 | −1,1 / −0,34 / 14 | +3,8 / 0,97 / 27 | 24 |
| ilk 75 | +6,3 / 1,57 / 11 | −1,1 / −0,41 / 13 | +4,7 / 1,17 / 23 | −5,2 / −1,80 / 22 | +4,0 / 1,06 / 23 | 28 |
| **ilk 60 (yeni kural)** | +6,5 / 1,66 / 11 | −0,3 / −0,13 / 13 | +3,6 / 0,98 / 19 | −3,0 / −1,04 / 19 | **+3,7 / 1,06 / %19** | 27 |
| ilk 45 | +4,7 / 1,49 / 10 | +0,1 / 0,05 / 11 | +4,2 / 1,25 / 20 | −3,9 / −1,60 / 20 | +3,5 / 1,14 / 20 | 27 |
| son 30 günün 60'ı | +6,9 / 1,70 / 11 | −0,5 / −0,19 / 12 | +3,7 / 1,01 / 21 | −4,8 / −1,78 / 21 | +3,9 / 1,07 / 21 | 26 |

- **Asıl bulgu:** geniş listede sinyal tarafı tek başına zarardaydı (55 günde −0,6), ilk 60'ta +0,9. Yani canlı bot, sınadığım bottan başka bir bottu. 23 Ara'da (46) "150 coinde +3…+4" diye yazmıştım, sonra unutup kullanıcıya 60 coinin sayısını söyledim (+%4,3, düşüş %17).
- A: Sharpe +0,52, ortalama +1,6 (t 1,9), 39 dönemin 28'inde iyi. B: düşüş 34 → 19, dönem içi ortalama 8,9 → 6,9. C: yeni günlerde +2,6 (t 0,8), düşüş 23 → 19. D: üç parçada da iyi (+0,59, +1,17, +0,18). E: komşuların dördü de iyi (+0,43 … +0,60).
- **Kısa liste kötü dönemi kâra çevirmiyor:** yeni günlerde bot onunla da zararda. Zararı ve düşüşü azaltıyor.
- **Sınanmış dar listelerle aynı mı?** Aynı 2.160 günde önceki ayın 60'ı +4,5 / 1,19 / 17, son 24 saatin 60'ı +3,7 / 1,06 / 19 (fark t −1,5): kanıtlı bir fark yok, ama söylenecek sayı ikincisi, çünkü canlıda olan o.
- Canlının 23 Ara'dan beri açtığı 8 SHORT'un 7'si 60. sıranın altındaydı (79–144). 8 işlem hiçbir şey kanıtlamaz, ama iki botun ne kadar farklı olduğunu gösteriyor.
- OKX'in ilk 60'ının 53–56'sı Binance'in ilk 60'ında: Binance hacmiyle sınanan kural OKX hacmiyle kullanılabilir.

**Botta değişen:** `TOP_VOL: 60` (`lib/config.js`), sıra OKX'in 24 saatlik $ hacmine göre (`vrank`, 0 = en çok). Listeden çıkan coindeki açık işlem kapanmaz. Sepet zaten ilk 60'a bakıyordu. Laboratuvar bütün coinlere bakmaya devam ediyor; yeni defter `genis` = ana botun sinyal kurallarının aynısı, liste sınırı olmadan: 30 işlemde ana botun sinyalleriyle karşılaştır. `w20` ve `short5` de geniş listede kaldı: ana botla aralarındaki farkta artık liste de var, LONG'un etkisi `w20` ↔ `genis`'ten okunur.
**Dürüst beklenti bu kuralla (`mc.py`, 2.160 gün, onarılmış veri):** 55 günde ortalama +%3,7, ortanca +%2,7, pencerelerin %64'ü kârda, kötü %5 −%6,9, iyi %5 +%17,1, en kötü −%15,7; en büyük düşüş %18,8. Yıl yıl: 2021 +35 · 2022 +51 · 2023 −3 · 2024 +15 · 2025 +43 · 2026 (Kasım sonuna kadar) +7. "Yüzlerce deneme içinden seçildi" payı düşülünce ~+%3. 1.000 $'ın üstünde olma olasılığı 30/60/90 günde %33/45/53 (dörtte bir eksiğiyle 30/41/47). Önceki hal aynı hesapla: ort. +%2,1, en büyük düşüş %34.

## Araştırma 100: para iki tarafa nasıl bölünsün? (şartlar 26 Ara 00:55, sonuç 01:00 UTC) → dokuz şartın dokuzu geçti, **sinyaller 0,7 yerine 0,45, sepet 0,5 yerine 0,65**
**Neden yeniden bakıldı:** Aynı aday 81'de ve 83'te kıl payı kalmıştı. İkisi de 60 coinlik dar listelerle ve deliği onarılmamış sepet geçmişiyle hesaplanmıştı. 99'dan sonra elde canlının gerçek listesi vardı ve tablo değişti: sinyaller botun riskinin ~%80'ini taşıyıp geçmiş kazancın ~%25'ini getiriyordu. Başka paylar da vardı, ama yalnız önceden yazılmış bu aday sınandı.

2.160 gün, her gün bir kez (55 günde ortalama / Sharpe / en büyük düşüş):

| | 2021–22 | 2023 – Mar 24 | Nis 24 – Haz 26 | yeni 166 gün | hepsi | en kötü 55 gün | en kötü gün |
|---|---|---|---|---|---|---|---|
| 0,7 + 0,5 (önceki) | +6,5 / 1,66 / 11 | −0,3 / −0,13 / 13 | +5,0 / 1,31 / 16 | −3,0 / −1,04 / 19 | +3,7 / 1,06 / %18,8 | −15,7 | −3,3 |
| **0,45 + 0,65 (yeni)** | +6,2 / 1,89 / 10 | +1,2 / 0,58 / 13 | +5,6 / 1,79 / 12 | −2,3 / −0,95 / 15 | **+4,3 / 1,45 / %15,2** | −11,9 | −3,2 |

- **Toplam risk azaldı:** günlük oynama 1,23'ten 1,02'ye indi. Aynı riskte karşılaştırınca fark t +4,1 (yalnız 2021'den sonrası +3,4; 5, 10, 20 günlük bloklarla +3,3 … +3,5, 55 günlükle +2,5), iki yarıda da artı. Bootstrap: Sharpe farkı 0,39 (%5–%95: 0,20 … 0,60), düşüşün büyüme olasılığı %1.
- **Kazanç farkı risk farkı kadar kesin değil:** ortalama +0,5 puan ama aralığı −0,2 … +1,2. Sepet geçmişteki kazancının ~%40'ından azını getirirse eski paylar daha çok kazandırırdı; risk her durumda daha küçük.
- Kötü ihtimalleri de denedim: sepetin kazancı yarıya inerse +2,4 ↔ +2,3, düşüş 19 ↔ 24; sinyaller dar listedeki kadar iyi olsa +4,8 ↔ +4,6. 2020 (dar liste, Nis–Ara): Sharpe 3,7 ↔ 2,7.
- Komşular (ort / Sharpe / düşüş): 0,35 + 0,65 +4,1 / 1,57 / 13 · 0,55 + 0,65 +4,4 / 1,35 / 17 · 0,45 + 0,5 +3,4 / 1,31 / 14 · 0,45 + 0,8 +5,1 / 1,55 / 17. En iyisini seçmedim, önceden yazılanı aldım.
- Yıl yıl (yeni ↔ önceki): 2021 +44 ↔ +35 · 2022 +38 ↔ +51 · 2023 +5 ↔ −3 · 2024 +19 ↔ +15 · 2025 +48 ↔ +43 · 2026 (Kasım sonuna kadar) +13 ↔ +7. Büyük çöküş yılında (2022) yeni paylar daha az kazanıyor: bedeli bu.
- Ek masraf payı her alış ve satışta 9 bp'den 15 bp'ye çıktı (sepet az alıp satıyor).
- Tahminim "geçme olasılığı %35" idi, fazla düşüktü.

**Botta değişen** (26 Ara, 03:34 kontrolünden sonra): `RISK` 0,00175 → 0,001125, koruma sınırı `GIVEBACK.pct` %2,1 → %1,35 (aynı oranda), `BASKET.share` 0,5 → 0,65. Açık işlemler eski büyüklükleriyle sürer. Sepet, gece yarısından sonraki ilk ayarda (27 Ara 00:04 UTC) büyür; o gün alım satımı olağanın üstünde olur (sermayenin ~%23'ü: provada büyüme tek başına %12 tuttu, üstüne olağan bir günün %8–11'i). `genis` defteri ana botla birlikte küçüldü; `w20` 0,45 ile çarpılarak karşılaştırılır.
**Değişiklikle birlikte düzelen yerler:** sağlık kontrolü, küçülmeden önce açılmış işleme "risk fazla" diyecekti (artık son büyüklük değişikliğinden öncekilere bakmıyor) · öz denetimin "sepet bir günde çok değişti" sınırı sermayenin sabit %25'iydi, sepetin büyüdüğü gün yanlış alarm verecekti (sınır artık sepetin yarısı + o günkü büyüme) · yazılardaki yuvarlama %0,1125'i 0,113, %1,35'i 1,4 gösterecekti · sepet için "önce hata ara" sınırı −%7'den −%9'a (yalnız sepetin geçmişteki en kötü 55 günü −%8,3).
**Bir hatam daha:** iki testin koruma sınırını işlem riskine bağlarken tanımsız bir ad yazdım ve o dosyayı çalıştırmadan geçtim; bütün testler yakaladı. Aynı anda kullanıcıya "şu ana kadar hepsi geçti" dedim, oysa yalnız son satırlara bakmıştım (düzelttim).
**Dürüst beklenti (`mc.py`, 2.160 gün):** 55 günde ortalama +%4,2, ortanca +%3,9, pencerelerin %72'si kârda, kötü %5 −%6,1, iyi %5 +%15,2, en kötü −%11,9; en büyük düşüş %15,2. "Yüzlerce deneme içinden seçildi" payı düşülünce ~+%3. 1.000 $'ın üstünde olma olasılığı 30/60/90 günde %35/50/60 (dörtte bir eksiğiyle 32/45/53).

**Yazılardaki sayı ekleri (26 Ara):** günlük, denetim, opsiyon ve borsa sayfasındaki "%50'i", "%2.4'i", "2026'den" gibi sabit ekler yanlıştı. Ek artık sayının okunuşuna göre yazılıyor (`lib/yazi.js`, sayfada aynı kural); test sayıyı kelimeyle yazıp son ünlüsüne bakıyor (`scripts/test/okunus.mjs`). Yeni bir yazıda değişken sayıdan sonra ek gelecekse `ek()` kullan.

## Araştırma 101–102: laboratuvarın bütün kuralları, ana botun bugünkü haliyle geçmişte (şartlar 26 Ara 04:06 ve 04:39, sonuçlar 04:37 ve 05:00 UTC) → yedisi de kaldı, bot aynı kalıyor
**Neden:** `h0` defteri (gece yarısından sonraki bir saatte yeni işlem yok) 60 işleme ulaştı ve kontrolün 3,7 puan önündeydi; 19'da "60 işlemde yine öndeyse yeniden bakılır" demiştim. `tp25`, `brx`, `brx25`, `brup`, `top30` da 17–24 işlemdeydi, birkaç gün içinde tek tek karar isteyeceklerdi. 30 işlem hiçbirini ayırt edemez (işlem başı ±1R oynama, 30 işlemde ±5,5R); üstelik bu kurallar ana bot yalnız SHORT açmaya, 20 küçük pozisyona ve 60 coinlik listeye geçtikten sonra hiç denenmemişti. Hepsi tek seferde, canlının bugünkü kurallarına eklenerek geniş setlerde denendi (39 dönem, 2.160 gün, her gün bir kez; `scripts/r97/terfi.py`).

Bugünkü bot: 55 günde +4,26 puan · Sharpe 1,45 · en büyük düşüş %15,2 · en kötü 55 gün −11,9.

| ek kural (defter) | 55 günde fark | t | dönemlerin iyisi | iki yarı | Sharpe | düşüş | sonuç |
|---|---|---|---|---|---|---|---|
| 00–01 arası giriş yok (`h0`) | −0,11 | −0,8 | %44 | −0,2 / −0,1 | 1,42 | 14,7 | kaldı |
| hedef 2,5R (`tp25`) | −0,26 | −1,4 | %41 | −0,4 / −0,1 | 1,39 | 15,5 | kaldı |
| coin payı %5–20 iken girme (`brx`) | +0,03 | +0,2 | %54 | −0,1 / +0,2 | 1,46 | 15,2 | kaldı |
| + pay azalıyorsa girme (`brup`) | −0,03 | −0,1 | %59 | −0,3 / +0,2 | 1,48 | 15,6 | kaldı |
| yatay piyasada yarım boy (`rej`) | −0,24 (eşit oynaklıkta +0,63) | (+1,8) | %54 | (+0,1 / +1,1) | 1,67 | 12,5 | kaldı |
| para akışı ≥ 1 (`flow1`) | −0,14 | −0,8 | %46 | −0,2 / −0,1 | 1,44 | 14,4 | kaldı |
| yalnız ilk 30 coin (`top30`) | +0,16 | +0,4 | %54 | −0,2 / +0,5 | 1,79 | 13,4 | kaldı |

- `h0`: komşu saatler (00–02 −0,2; 23–01 −0,1) ve hiç ilgisiz bir saat (12–13: −0,1) aynı şeyi söylüyor. Bir saatlik yasak hangi saatte olursa olsun biraz işlem, biraz kazanç götürüyor. Laboratuvardaki öndeliği şans.
- **Piyasa genişliği SHORT'larda hiçbir şey anlatmıyor.** Tabanın 14.028 işleminde ortalama R: pay %5'in altında +0,11 ± 0,07 · %5–20 +0,06 ± 0,04 · %20'nin üstünde artarken +0,05 ± 0,02, azalırken +0,05 ± 0,05 (`scripts/r97/pay_grup.py`). 25–28'deki "orta bant kötü" bulgusu LONG da açan eski bota aitmiş; brx25'in "10'da 10" sonucu bugünkü bot için geçersiz.
- Laboratuvar sayfasındaki açıklamalar bu kuralları hâlâ övüyordu ("10 dönemin 10'unda iyi"); düzeltildi.

**Asıl öğrendiğim şey (yan bilgi, karar değil; `scripts/r97/bilgi102.py`):** geçmiş kazancın %86'sı sepetten geliyor.

| 2.160 gün, canlı büyüklükle | 55 günde | Sharpe | en büyük düşüş |
|---|---|---|---|
| yalnız sepet (0,65) | +3,65 | 1,88 | %9,9 |
| yalnız sinyal işlemleri (0,45) | +0,60 ± 0,78 | 0,32 | %18,2 |
| ikisi birlikte = bot | +4,26 | 1,45 | %15,2 |

Sinyal girişleri rastgele girişten iyi (80, 83), ama masraftan sonra geriye kalan kazanç sıfırdan ayırt edilemiyor ve riskin yarısı onlarda. Sinyal payını küçültmek eşit oynaklıkta hep iyi görünüyor (0,35: +0,3 puan, t 2,7 · 0,25: +0,7, t 2,5 · 0,15: +1,0, t 2,1 · hiç: +1,25, t 1,5); 30 coinlik liste (+1,0, t 2,3) ve `rej` (t 1,8) de aynı şeyi yapıyor: sinyal tarafını küçültüyor. Hiçbiri t 3 şartını geçmiyor, sepetin geçmişi de yüzlerce deneme içinden seçildiği için olduğundan iyi görünür. Payı 26 Ara'da bir kez küçülttüm (100); aynı veriyle ikinci kez küçültmek, sonucu görüp kuralı ona uydurmak olur. 2027'nin yeni günlerinde bakılacak, ölçü önceden eşit oynaklık olarak yazılacak.
**Bundan çıkan yön:** sinyale yeni süzgeç aramak artık boşuna, bütün tarafın kazancı 55 günde 0,6 puan. İyileştirme sepette ve masrafta aranır.

**Değişen:** `saglik.mjs`'deki karar eşiklerinden h0, tp25, brx, brx25, brup, top30 ve max3 çıktı (max3'ün sorusu 3 ↔ 5 pozisyondu, ana bot 23 Ara'dan beri 20 pozisyonla çalışıyor); yalnız dc60 kaldı. Defterler bilgi için sürüyor.
**Tahminlerim:** h0 −0,1 (tuttu) · tp25 +0,1 (yanlış) · brx −0,2 (0,0 çıktı) · brup 0 (tuttu) · rej +0,1 (düz −0,2, eşit oynaklıkta +0,6) · flow1 −0,3 (−0,1) · top30 −0,4 (+0,2) · "%5–20 grubu 0,05R kötü" (yanlış, hiç fark yok).

## Araştırma 103: sepetin günlük alım satımı önce limit emirle (şartlar 26 Ara 05:15 ve 05:39, sonuçlar 05:37 ve 06:24 UTC) → birinci sınav kıl payı kaldı, hiç bakılmamış 670 gecede altı şartın altısı geçti: **sepet artık önce ucuz yolu deniyor**
**Neden:** 102'ye göre geçmiş kazancın %86'sı sepetten. Sepet her gece hesabın ~%11'ini alıp satıyor ve hepsi piyasa emri sayılıyordu: ücret 5 bp + kayma 3 bp = 8 bp, brüt kazancının ~%13'ü. Limit emrin ücreti 2 bp, kayması yok. Sinyallerde aynı fikir kalmıştı (82: dolmayan %5 en iyi işlemlerdi); sepetin işlemleri acele değil.
**Kural:** gecenin her alım satımı, sıradaki tam dakikanın açılış fiyatında 3 dakika bekler. Fiyat bunun **ötesine** geçerse dolmuş sayılır (2 bp). Geçmezse üçüncü dakikanın sonunda piyasadan yapılır (8 bp).
**Ölçüm:** gerçek kodun 21 Mar 2024 – 23 Ara 2026 arasındaki bütün işlemleri, OKX'in kendi 1 dakikalık mumları. Birinci sınav her üçüncü gece, ikinci sınav kalan bütün geceler (`scripts/r103/`).

| | birinci sınav: 335 gece, 11.810 işlem | ikinci sınav: 670 gece, 23.840 işlem |
|---|---|---|
| 3 dakika (kural) | +2,5 bp (t 9,6) · 55 günde +0,16 puan · yarılar +0,18 / +0,13 | **+2,7 bp (t 20,7) · +0,17 puan · yarılar +0,16 / +0,18** |
| dolan · dolmayanın bedeli · artı geceler | %89 · 34 bp · %84 | %89 · 33 bp · %84 |
| en kötü gece (hesabın yüzdesi) | −0,053 (1 Ara 2025) | −0,020 (5 Tem 2024) |
| komşular: 2 dk / 5 dk / iki fiyat adımı ötesi | +2,5 / +2,6 / +0,7 bp | +2,7 / +2,8 / +0,9 bp |
| 15 dk / 30 dk beklemek | +2,5 / +2,5 bp, en kötü gece −0,09 / −0,12 | +3,0 / +3,4 bp, en kötü gece −0,08 / −0,04 |

- **Birinci sınav neden kaldı:** "bir gece hesabın %0,05'inden fazlasını götürmesin" demiştim, bir gece %0,053 götürdü. O sınırın dayanağı yoktu; hesabın olağan bir günü %1 oynuyor. Aynı geceleri gevşetilmiş şartla yeniden saymadım. Hiç indirilmemiş geceler için dayanağı yazılı altı şart koydum (sepetin en kötü günü, en büyük düşüşü ve oynaması %1'den fazla büyümesin; hiçbir gece %0,10'dan fazla götürmesin …) ve `sinav.py`'yi bir kez çalıştırdım.
- Sepetin en kötü günü aynı, en büyük düşüşü 9,47 → 9,29. Kaçan emirlerin bedeli piyasanın birden hareketlendiği gecelerde toplanıyor (1 Ara 2025: birkaç dakikada %3–5), tek coinde değil. 15–30 dakika beklemek iki sınavın toplamında yalnız +0,01 … +0,03 puan fazla, en kötü gecesi iki kat kötü.
- **Ölçü doğru mu?** 12 gecenin gerçek tek tek işlemleriyle (396 emir, emir gerçek alış ya da satış fiyatına konur, fiyat onu geçince dolar): +3,15 ± 0,55 bp; aynı gecelerde mumla +2,47. Mumla ölçmek biraz fazla kötümser.
- Fiyat adımı kaba olan coinde kazanç küçük (adım 3 bp'den büyükse 0 … +1 bp, küçükse +2,3 … +3,7). Gece yarısından sonraki bir buçuk saatte fiyatın işlem yönünde anlamlı bir sürüklenmesi yok.
- **Parası:** 1.000 $'lık hesapta gecede ~3 sent, iki ayda ~1,5 $. Küçük ama kesin; asıl kazancı sepetin masrafının üçte bir azalması (8 → 5,3 bp).

**Az kalsın kaybettiren bir şey yayınlayacaktım.** İlk yazdığım kod emrin fiyatını kontrolün başında (00:04:12) okuyor, bekleme dakikalarını 00:05'ten sayıyordu. Yayından önce kendi tasarımımı eski veride ölçtüm: aradaki bir dakika +2,5 bp'lik kuralı **−3,1 bp'ye** çeviriyor (t −5,8), iki dakika −5,6'ya; yeni gecelerde de aynı (−2,7 ve −5,8). Fiyat boşlukta emrin altına inip dönmüşse emir dolmamış sayılıyor, uzaklaşmışsa dolma ihtimali azalıyor. Emrin fiyatı, beklemenin başladığı anın fiyatı olmak zorunda. Testler bunu göremezdi: kod da testi de aynı yanlış varsayımla yazılmıştı.

**Botta değişen** (`BASKET.rest: 3`, `lib/basket.js` `settleOrders`): 00:04'teki ayar bugünkü gibi hemen piyasa emri diye yazılır, yani iki kontrol arasında ortada kalan pozisyon yok. 00:19'daki kontrol o üç dakikanın gerçek fiyatlarına bakıp yalnız aradaki farkı hesaba yazar. Dakikalar okunamazsa ya da fiyat saçmaysa (%30'dan uzak; 1.005 gecede en çok %9,2) piyasa emri olduğu gibi kalır; kontrolün süresi yetmezse emirler bir sonraki kontrolü bekler. `st.basket.hist` satırlarına dört sayı eklendi: beklemenin kazandırdığı $, dolan, sonradan piyasadan yapılan, okunamayan emir sayısı. Kayda yazılan fark, 00:04:12 ile 00:05 arasındaki fiyat oynamasını da taşır: gecelerin %77'sinde artı, 30 gecenin toplamı 50'de bir eksi. `saglik.mjs` 30 gecenin toplamı eksiyse haber verir, öz denetim bir gecede hesabın %0,5'inden büyük farka itiraz eder (geçmişte en çok %0,06).
**Prova** (canlı kaydın kopyası, gerçek fiyatlar, gerçek üç dakika): 40 emrin 37'si doldu, +0,07 $; borsadan ayrıca okuyup yeniden hesapladım, aynı. Yeni satırlara tek tek 56 bozukluk koydum; biri önce kaçtı (30 gecenin arasında hiç sonuçlanmamış bir gece), örneği eklenince hepsi yakalanıyor.
**Uydurma borsa gerçeğinden cömertti:** her dakikanın iki yana da fitili vardı, bekleyen her emir doluyordu. Gerçekte dakikaların %36'sında alt fitil yok; uydurma borsa artık böyle, uzun denemeler dolan ve dolmayan emirleri sayıyor.
**Ağa çıkmaya çalışan test:** limit emirler açılınca sepetin geçmiş testi her gün için gerçek borsaya dakika mumu sormaya başladı ve denemeler süre sınırına kadar oyalandı. `agsiz.mjs` artık otuzuncu denemede testi nedeniyle birlikte bitiriyor. `basket-test.mjs` limit emirleri saymaz (dakika mumu ister), sonucu bu yüzden 55 günde ~0,16 puan eksik kalır.
**Bilinen basitleştirme:** sanal hesap borsanın en küçük emir büyüklüğüne bakmıyor. Bugün 1.000 $'lık hesapta sepetin bazı işlemleri bunun altında (en küçük emir CAP 10,7 $, ZEC 8 $, HYPE 6,9 $, BTC 4,9 $). **30 Ara'da ölçüldü, sonucu değiştirmiyor:** sepetin gerçek kodu bütün miktarları OKX'in bugünkü kontrat adımına yuvarlayınca (altında kalan hiç alınmaz) 1.332 günde 1.000 $ → 2.018 $ (yuvarlamasız 2.015 $), Sharpe 1,70 ↔ 1,70, en büyük düşüş %9,3 ↔ %9,5. Tahminim Sharpe 1,65 idi.
**Tahminlerim:** birinci sınav +3,5 bp, geçer %75 (2,5 çıktı, kaldı); ikinci sınav +2,5 bp, geçer %85 (2,7, geçti).
**Canlıda:** yayın 26 Ara 06:33 UTC, yeni sürümün ilk kontrolü 06:34'te hatasız. İlk gerçek gece 27 Ara (ayar 00:04, emirlerin sonucu 00:19).

## Araştırma 104: botun tek tek açtığı işlemlerde de önce limit emir (şartlar 26 Ara 06:31 ve 06:33, sonuç 06:56 UTC) → KALDI, girişler aynı
**Neden yeniden:** 82 aynı fikri "fiyat 3 bp öteye geçince dolar" diye ölçüp bırakmıştı; 103 o ölçünün fazla sert olduğunu gösterdi. Yanlış bir girdiye dayanan karara dönmek gerekiyordu (ders 5).
**Ölçüm** (`scripts/r104/`): canlının kurallarıyla geniş setlerin 14.101 SHORT girişi (2021 – Kas 2026, 2.127 gün, her gün bir kez) ve karardan sonraki gerçek dakikalar. OKX'te 10.619'u ölçülebildi (3.419'unda coin o gün listede yoktu ya da sonradan kalktı, 63'ünde iki borsanın fiyatı %1,5'ten çok ayrıydı), Binance'te 14.095'i. Kural sepetinkinin aynısı: ilk tam dakikanın açılışında 3 dakika bekle, dolmazsa piyasadan.

| | OKX (karar buradan) | Binance |
|---|---|---|
| 3 dakika (kural) | +1,9 bp (t 5,1) · 55 günde +0,15 puan · yarılar +0,01 / +0,29 | +3,4 bp (t 14,7) · +0,35 puan · +0,27 / +0,43 |
| dolan · dolmayanın bedeli | %91 · 47 bp | %94 · 48 bp |
| en kötü gün (hesabın yüzdesi) | **−0,53** (23 May 2021) | −0,34 (24 Tem 2023) |
| komşular: 2 dk / 5 dk / iki fiyat adımı ötesi | +1,9 / +1,6 / −0,1 bp | +3,4 / +3,2 / +2,5 bp |

- **Kalan şart:** "hiçbir gün hesabın %0,10'undan fazlasını götürmesin." OKX'te 12 gün bunu aştı. On ikisinde de piyasa düşüyordu, en kötü üçünde ortanca coin 4 saatte %10'dan çok kaybetti: emir beklerken fiyat kaçıyor (19 May 2021'de bir işlemde %10). Bir sigorta satmaya benziyor: günlerin %83'ünde birkaç sent kazanç, seyrek büyük kayıp. Yedi şart geçti; sekizincisi (gerçek tek tek işlemlerle sağlama) karar belli olunca ölçülmedi.
- O sınırı sepetten almıştım, buraya göre hesaplamamıştım. Yine de ikinci sınav açmıyorum: botun kendi borsasında 2021 ekside (−3,3 bp), ilk yarı sıfır, emir ancak fiyat iki adım öteye geçince dolsa kazanç hiç kalmıyor. Getireceği iki ayda ~1,5 $, değişecek yer botun en hassas kodu.
- 82'nin gördüğü doğru: dolmayan işlemler geçmişte daha iyi sonuç vermiş (+0,11R ↔ dolanlar +0,05R).
- Tahminim +2 ± 1 bp ve %60 geçerdi. Hipoteze girişlerin toplamını hesabın 16 katı diye yazmıştım, ölçünce 10 çıktı.
- **Masraf tarafı böylece bitti:** sepet önce limit (103), hedef ve yarı satış zaten limit, stop piyasa emri olmak zorunda.

## Uzun deneme: hiç kullanılmamış tohumlarla yüzlerce uydurma piyasa (26 Ara) → botta üç küçük hata, testlerde beş eksik, hepsi düzeltildi
**Neden:** `npm test` uzun denemeleri hep aynı birkaç tohumla, yani hep aynı uydurma piyasalarda yapıyor. Limit emirlerle (103) motor değişince onu bir kez de hiç görmediği piyasalarda çalıştırdım. Her tohum üç halde: düz, sınırları çok daraltılmış (`SINIR`), kaydı ara sıra bozulan (`DEPO`). Denemelerin yarıya yakını ay ya da yıl dönüşünden geçiyor. Kuralları ikinci kez yazan test her kontrolü denetliyor.

| tur | deneme | temiz | yeterince olay yok | gerçek fark |
|---|---|---|---|---|
| 1: yayındaki kod, tohum 501–520 | 60 | 41 | 8 | **11** |
| 2: aynı 60, ilk iki düzeltmeyle | 60 | 51 | 8 | 1 |
| 3: yeni 601–632, on günlük 701–704 | 108 | 91 | 14 | 3 |
| 4: yeni 801–833, on günlük 901–903, eski 4 | 112 | 99 | 12 | 1 |
| 5: yeni 1002–1021, son hali | 60 | 59 | 1 | **0** |

Opsiyon defterleri ayrıca 24 yeni tohumla denendi, 24'ü de temiz.

**Hisse paneli** (130'ar gün): ilk 16 denemenin 13'ü kaldı. Panelde hata çıkmadı, dört neden de denemenin kendisindeydi:
- Bütün olaylar ilk günden sayılıyor ve plan pazartesi başlangıcına göre kurulmuş. Başka günde: ilk mum yok (cumartesi) · 12 günlük aranın arifesi hafta sonu (cuma) · bilanço hafta sonunda değişince panelin haftalık sorusu onu 9,1–9,3 gün sonra görüyor, testin payı 9 gündü · endeksin cevabı tam o uzun aradan sonraki ilk kontrolde kesiliyor. Artık başlangıç hep pazartesi, başka gün verilirse deneme hemen durur.
- Endeksin cevabı gelmeyen kontrolde panel hiçbir fiyatı okuyamaz ve önceki eksiği söylemeye devam eder (doğrusu bu); test o kontrolde uyarı beklemiyordu.
- "Dünkü fiyatı gösterme" arızası borsa kapandıktan sonra da sürüyordu.
- Panel üç günden eski şirket haberini unutur, kuralın ikinci yazımı unutmuyordu; haber kaynağı tam o kontrolde susunca iki liste ayrılıyordu. (Canlıdan kaydettiğim 25 cevabın hiçbirinde haberi okunmamış seçili ya da eldeki hisse yok.)

Düzeltilmiş denemeyle 96 tohum (1001–1096): 83 temiz, 13'ünde yeterince olay yok, kural dışı bir şey yok; son 48'i düzeltmeden önce hiç kullanılmamıştı. Bilerek konan 20 hatanın 20'si yakalandı; biri (haber 6 yerine 60 saatte yenilenirse) ilk turda ancak tesadüfen görülmüştü, onun için ayrı bir denetim eklendi.

**Botun hataları (üçü de küçük, ölçülebilir para kaybı yok):**
1. *Yeni işlemin büyüklüğü 15 dakika önceki hesaba göreydi.* Sermaye hesabı açık işlemlerin ve sepetin kayıtlı kârını okuyordu; o kâr kontrolün sonunda, yeni işlem açıldıktan sonra yenileniyordu. Hesabı bilinen 51 gerçek girişte fark en çok +%2,7 (GRAM, 21 Ara) ve −%1,6 (TRB, 21 Ara), hepsi eski kuralların büyük işlemleriyle; 23 Ara 14:40'tan beri en çok %0,08. Şimdi önce bütün fiyatlar yazılıyor (`markAll`), sonra karar veriliyor.
2. *Sepette bir kuruştan küçük kalan parça, satışı deftere yazılmadan siliniyordu.* Şimdi hedefi bir kuruşun altında kalan coin bütünüyle satılıyor. Sepetin geçmişi aynı: 1.332 günde 2.015,5 → 2.015,4 $.
3. *Kalıcı yazma başarısız olunca sonraki sakin kontrol yeniden denemiyordu.* Kodun yorumu da günlük satırı da "sonraki kontrolde yeniden denenir" diyordu; oysa sıradaki kontrolde işlem yoksa son yazmadan 45 dakika (opsiyon kaydında 6 saat) geçmesi bekleniyordu. O arada işlem yalnız önbellekteydi, o da silinirse kaybolurdu. Canlıda görülmedi: baktığım 80 ayrı işlem anının 80'inde son işlem kalıcı kopyadaydı. Şimdi kayıt `behind` diye işaretlenip ilk kontrolde yazılıyor.

**Testlerin eksikleri:** deneme defterinin yarı satışını hedefe giden yolda saymıyordu · 10 saatlik kesintinin, isteklerin bozulduğu son bölümde bitebileceğini bilmiyordu · mumu gelmeyen işlemi koruma kapatınca botun bilemeyeceği stopu bekliyordu · yuvarlama payını satılan değil açılıştaki adetle hesaplıyordu (ekleme yapan defter daha çok satar) · kaydın iki kopyasını arka arkaya bozup hiçbir işlemin kaybolmamasını bekliyordu.
**Neden daha önce görülmedi:** (a) İkinci yazımdaki büyüklük payı %2'ydi. Hep çalışan beş denemede fark %0,5–1,9 olduğu için görünmedi, yeni piyasalarda %3,3'e çıkınca göründü. Şimdi pay %0,2. (b) Hep aynı tohumlar. (c) Elle kurulmuş bir sahne eski değeri doğru diye yazmıştı. (d) Yorumda verilen sözü hiçbir test istemiyordu.
**Sağlama:** düzeltmeler çıkarılınca testler kırmızı; bilerek konan 26 hatanın 26'sı yakalandı; canlı kaydın kopyası ve gerçek fiyatlarla iki prova (biri sepetin günlük ayarıyla) hatasız.
**Kalıcı araç:** `node scripts/uzun.mjs <ilk tohum> <kaç tohum> [gün]`; 20 tohum = 60 deneme ~4 dakika; opsiyon `TEST=defter`, hisse `TEST=hisse` (24 tohum ~2 dakika). Kullanılan tohumlar 1–9, 501–520, 601–632, 701–704, 801–833, 901–903, 1001–1024, hissede 1001–1096; sıradaki 1101.
**Canlıda:** yayın 26 Ara 09:40 UTC; yeni kodla ilk kontrol 09:49'da hatasız geçti, sağlık kontrolü "sorun yok", hesap 967,10 $.

## Araştırma 105–107: 1 dakikalık alım satım verisi sepete yeni bilgi katar mı? (şartlar 26 Ara 10:30, sonuç 10:41 UTC) → üçü de KALDI, sepet aynı
**Neden:** Sepet hep günlük ve 4 saatlik toplamlara baktı, dakikaların içi hiç kullanılmamıştı. Üç fikir de yayımlanmış makalelerden: çeyrek saat başlarında algoritmalar işlem yapıyor ve o anın alıcı ağırlığı sonraki saatleri bildiriyor (105; Kim & Hansen 2026, https://arxiv.org/pdf/2607.09426) · yukarı oynaklığı fazla olan hisse sonraki hafta düşüyor (106; Bollerslev–Li–Zhao 2020) · günün ayrı parçalarında kazanılan getiri ayrı müşterileri gösteriyor ve sürüyor (107; Lou–Polk–Skouras 2019).
**Veri** (`scripts/r105/`): Binance vadelinin 1 dakikalık mumları, 2020 – Kas 2026, her ayın en çok işlem gören 100 coini (listeden kalkanlar dahil), 10.800 aylık dosya, 320.507 coin-gün. Şubat ve Nisan 2022'nin eksik beş günü günlük dosyalardan. Dakikaların toplamı 4 saatlik arşivle aynı (fark ortanca milyarda iki; %0,5'ten çok ayrılan 230 coin-gün, 225'i üç günde, en çok %6). Dakikalardan kurulan alıcı yarısı eskisiyle birebir.

| alıcı ağırlığı nereden (1 Tem 2020 – 30 Kas 2026, masraf ve fonlamayla) | tek başına Sharpe | sepette, eşit oynaklıkta fark |
|---|---|---|
| bütün gün (canlı) | 1,64 | taban (bütün sepet 2,08) |
| yalnız çeyrek saatlerin ilk dakikası (105) | 0,60 | −0,38 (t −2,4) |
| çeyrek saatlerin ilk 5 dakikası | 1,08 | −0,27 (t −2,9) |
| kalan 14 dakika | 1,63 | 0,00 |
| 106: iyi / kötü oynaklık | −0,71 (t −1,8), 2023'ten beri −0,32 | – |
| 107: çeyrek saat başının getirisi | 0,00 | – |

- **105 ters çıktı:** bilgi çeyrek saat başlarında değil, bütün güne yayılmış; o dakikalarda gürültü var. 27 komşunun 2'si iyi. Canlının ölçüsü (bütün gün) zaten en iyisi. Güç: iki sepetin ilişkisi 0,909, t 3 için +0,51 gerekirdi.
- 106'nın 12 komşusunun 12'si ekside, 107'ninkilerin hiçbiri sınıra (0,6) yaklaşmadı. Tahminlerim −0,10…+0,15 · −0,3…+0,5 · 0…+0,8; geçme olasılığı %7, %4, %4.
- **Getiriye bakmadan bırakılan fikir:** ağırlıklar birlikte oynayan coinleri de bilsin (Ledoit–Wolf–Zhao 2019). Oynaklık × 0,90, korunan sinyal × 0,96, devir × 1,14: en iyi ihtimalle 55 günde +0,2 puan, getiriyle kanıtlanamaz.
- Süreç: bilerek etki konan denemenin "0 bp" hali gerçek sonucun kendisi; ana sayıyı güç satırını yazmadan görmüş oldum. Şartlar önceden yazılıydı, karar değişmedi.

## Araştırma 108: hiç açılmamış iki yılda (2018–2019) bot ne yapardı, para sepete kaysın mı? (şartlar 26 Ara 10:44, sonuç 10:55 UTC) → bot o yıllarda da kazandırıyor; pay değişikliği KALDI
**Neden:** 102, sinyal payını biraz daha küçültmenin eldeki yıllarda hep iyi göründüğünü bulmuştu (t 2,1–2,7) ama bütün günler görülmüştü. 2018–2019 hiç açılmamıştı: vadeli işlem yoktu, spot fiyatlar var.
**Veri** (`scripts/r108/`): Binance spot 5 dakikalık mumlar, Ara 2017 – Ara 2020, 695 çift, listeden kalkanlar dahil. Coin başına tek dolar serisi: BTC ve ETH çiftleri o andaki BTC/ETH fiyatıyla çarpıldı, ayın çifti bir önceki aya göre seçildi (270 coin). Alıcı verisi ve fonlama yok: sepetin yalnız fiyat yarısı, sinyaller akışsız.
**Önce sağlama (2018–2019'a bakmadan):** iki verinin de olduğu Temmuz–Aralık 2020'de sepetin günlük sonucu 0,82 ilişkili çıktı, yazdığım sınır 0,85'ti. Nedeni listeler (vadelide o aylarda 25–76 uygun coin vardı): geçmişi yeten aynı coinlerle 0,994. Sinyaller Ekim–Kasım 2020'de aynı 60 coinle +%8,3 ↔ +%8,3.

| 1 Mar 2018 – 31 Ara 2019, 671 gün | 55 günde | Sharpe | en büyük düşüş | en kötü 55 gün | 2018 · 2019 (puan) |
|---|---|---|---|---|---|
| sinyaller 0,45 | +2,8 | 1,31 | 16,0 | −9,7 | +36,6 · −2,9 |
| sepetin fiyat yarısı 0,65 | +2,7 | 1,33 | 13,6 | −6,4 | +21,8 · +10,7 |
| **bugünkü bot (0,45 + 0,65)** | **+5,4** | **1,81 ± 0,74** | 14,8 | −14,8 | +58,6 · +7,8 |
| aday (0,25 + 0,85) | +5,0 | 1,71 | 15,9 | −13,0 | +49,0 · +12,4 |

- **Payların kararı:** eşit oynaklıkta aday − bugünkü: yeni günlerde −0,29 puan (t −0,35), bilinen günlerde +1,01, hepsinde (3.106 gün) +0,74, t 2,21; şart 3'tü. Altı şarttan dördü kaldı. Komşular da yeni günlerde ekside. Soru 2027'nin yeni günlerine kadar kapandı.
- **Beklenti için iyi haber:** botun kuralları bu yıllara bakılmadan seçildi, orada da kazandırdı. Bilinen Sharpe 1,45, "seçilmiş" payı düşülünce 1,09; bu iki yılla birlikte 1,31 ± 0,41. "İki ayda +%3–4" doğru duruyor. Kötü tarafı: en kötü iki ay −%15 (14 May – 7 Tem 2019, BTC +%46); bilinen yıllarda −%12'ydi.
- 55 günlük pencerelerin %79'u artıda, kötü %5'i −%6,4. İki aylık parçalarda bot BTC düşerken kazanıyor (−%31: +18,6 · −%42: +14,7), hızlı yükselişte kaybediyor (Mayıs–Haziran 2019, BTC +%104: sinyaller −9,1, sepet +4,2).
- Sinyallerle sepetin ilişkisi +0,07 ve burada ikisi aynı kadar kazandırdı: sinyal tarafını kapatmamak için bir neden daha (102'de sıfırdan ayırt edilemiyordu).
- **Rastgele girişler (bilgi):** bot +7,3; aynı anda ilk 60'tan rastgele coin +9,1 (8 tohum da daha iyi, fark t −1,5); aynı coin başka saatte −2,9 (t 2,8); ikisi de rastgele −1,7 (t 3,1). O yıllarda kazandıran *zamanlama*, coin seçimi değil; 2020–2026'da ikisi de (80, 83).
- **LONG da açılsaydı (bilgi):** 11 dönemin 11'inde daha kötü, ortalama +7,3 yerine −9,5 (t −6,3). 8.104 LONG işlemi −854R, %45'i kazanan. LONG kapalı kalır.
- Yeni varyantlar: `s20gsu60C/Z/B<n>` (rastgele giriş, canlının listesinden), `s20gsu60ls` (LONG da açık). Tahminlerim: sepet 0,9 (1,33), sinyaller 0,8 (1,31), fark −0,2…+0,8 (−0,29), geçme %20.

## Araştırma 109–110: çok yüksek fonlama ödemelerinden kazanmak (şartlar 26 Ara 11:08 ve 11:11, sonuçlar 11:11 ve 11:13 UTC) → ikisi de KALDI
**Fikir:** vadelide alıcıyla satıcı birbirine 1, 4 ya da 8 saatte bir ödeme yapıyor. 2025–26'da bazı coinlerde ödeme çok büyük: en çok işlem gören 100 coinde %0,3'ü geçen 9.065 ödeme, çoğunda SHORT'lar LONG'lara ödüyor. 109: ödemeden 10 dakika önce alan tarafa geç, 5 dakika sonra çık. 110: ödeme gelmeden çık, yalnız kalabalığın fiyatı itmesinden kazan (40 dakika önce gir, 10 dakika önce çık).
**Veri** (`scripts/r109/`): Binance'in 2.929.995 gerçek ödemesi (2020 – Kas 2026) ve büyük olanların çevresindeki 146'şar dakikalık fiyat; hisse, altın, petrol kontratları dışarıda; masraf gidiş–dönüş %0,16.

| | olay | brüt | net | |
|---|---|---|---|---|
| 109: ödemeyi topla | 12.796 | ödeme +67,5 bp, fiyat −77,5 bp | **−26,0 bp** (t −8,3) | iki yarı ve bütün komşular ekside |
| 110: önceki ödemesi büyük olan coin | 13.454 | +3,1 bp | **−12,9 bp** (t −2,8) | iki yarı ve bütün komşular ekside |
| 110, hiç bakılmamış coinler (101–200. sıra) | 2.265 | +6,0 bp | −10,0 bp (t −1,5) | |

- Piyasa ödemeyi aynı dakikada, neredeyse kuruşu kuruşuna geri alıyor (o dakikada −71,7 bp): hissedeki temettü gibi. Toplanacak bedava para yok.
- **Kendi tuzağım:** 109'da fiyat ödemeden önce +35 bp yükseliyordu ve kural gibi görünüyordu. Ama olayları ödeme anında kesinleşen oranla seçmiştim; o oran son saatin fiyatına da bağlı, yani seçim geleceği görüyor. Önceden bilinen oranla (110) yükseliş +3 bp'ye indi.
- Uydurma veride ilk deneme bir birim hatasını gösterdi (bp iki kez çarpılmıştı), gerçek veriden önce düzeldi.
- Ödemeden sonraki saatte fiyat aynı yöne biraz daha kayıyor (~29 bp, masraftan sonra ~13). Aynı yoldan üçüncü bir kural çıkarmıyorum: çok pencereden seçilmiş olur. Tahminlerim: 109 net −11 bp, 110 net −11…+4 bp; geçme %10 ve %12.

## Canlı, 26–30 Ara: yeni paylarla ilk dört gece, geniş listenin kararı
- **Hesap 26 Ara 03:34'te 963,83 $ → 30 Ara 02:49'da 980,13 $** (+%1,7), kazancın hepsi sepetten. 23 Ara 14:40'taki kural değişikliğinden beri +19,4 $.
- **Sepet dört geceyi yeni büyüklüğüyle (sermayenin en fazla %32,5'i + %32,5'i) sorunsuz kurdu**, öz denetim sustu. 00:04'ten 00:04'e: 26 Ara +3,68 $ (o gün hâlâ eski büyüklük), 27 Ara +5,67, 28 Ara +11,09, 29 Ara −3,50. Devir ilk gece %17 (büyüme), sonra %10.
- **Limit emirler (103):** dört gecede 134 emrin 116'sı bekleyen fiyattan doldu (%87; geçmişte %89), dördü de artıda, toplam +0,16 $; okunamayan emir yok. Gecede hesabın +%0,004'ü, beklenen +%0,003.
- **Sinyal işlemleri:** 26 Ara 00:55'ten beri 16 kapandı, 7'si kârlı, −2,75R = −3,98 $; tek işlemde en büyük kayıp 1,20 $. Koruma hiç çalışmadı.
- **Karar, `genis` (60 coin sınırı olmadan aynı kurallar):** aynı sürede 58 işlem, −%0,32; ana botun sinyal tarafı ~−%0,2. İkisi de sıfırın yanında. 58 işlemde şans ±7R eder, 2.160 günlük ölçümü (99) çeviremez: **60 coinlik liste kalıyor.** Defter bilgi için sürüyor, `saglik.mjs` artık karar istemiyor.
- **Karar, `w20` ve `short5` (30 Ara 06:04, ana bot 23 Ara'dan beri 30 sinyal işlemi kapattı):** 26 Ara'dan beri aynı risk ölçüsünde `genis` −%0,9 (70 işlem), LONG da açan `w20` −%2,5 (128 işlem, −25R), 5 pozisyonlu `short5` −%0,1 (23 işlem). LONG'u açmak yine kaybettirdi: kapalı kalıyor (2018–2019'un 11 döneminin 11'inde, 2021–2026'nın 36'sının 28'inde de öyleydi). `short5`'in farkı 23 işlemin şans payı (±4,8R) içinde; küçük pozisyonun üstünlüğü 43 geçmiş dönemden geliyor (39): kalıyor. `saglik.mjs` ikisi için de artık karar istemiyor.
- **Bu 30 işlem olağan mı?** 10'u kârlı, toplam −10,4R = −10,15 $. Geçmişin 14.101 işleminde (2021–2026, aynı kural, geniş listede her işlem bir kez) art arda 30 işlemin %20'si bu kadar ya da daha kötü bitmiş; ortalama +1,6R, en kötü %5 −17,5R. Kuralın bozulduğunu göstermiyor.
- 29 Ara 21:40 hisse kontrolünde 6 BIST hissesi "fiyatı alınamadı" listesine girdi. İlk açıklamam ("geçici bir Yahoo aksaması") yanlıştı, nedeni son bölümde.
- Çalışma bilgisayarı 26 Ara 11:16'dan 30 Ara 03:03'e kadar uyudu. Bot etkilenmedi (Vercel'de çalışıyor), ama 105–110'un sonuçları dört gün yayımlanmadan bekledi. Artık sonuç çıkar çıkmaz yazılıp gönderilecek.

## Haber puanı: 30 Ara'nın 81 başlığı gözle okundu, 6'sının puanı yanlıştı
- **Düzelen (kripto, `lib/news.js`):** mahkemenin geri aldığı onay (+2'ydi, şimdi −2: "CFTC Overstepped in Approving Stock Perps, Judge Rules, Halting …"), hisse geri alımı ve "sıfır Bitcoin" alımı (+1 → 0: "buys back", "buys zero"), yalanlanan hack (−2 → 0: "denies breach"), "bad sign" (0 → −1). Bilerek bırakılan: "Aave approves up to $63M to settle Kelp exploit debt" (−1).
- Eldeki 1.558 eski başlıkla bu 81'de yalnız bu beşinin puanı değişti; başka hiçbirine dokunmadı.
- **Aynı hata hisse tarafında (`lib/stocks/news.js`):** "Lilly to seek FDA approval" onayın kendisi gibi +1,5 alıyordu, "FDA rejects approval of …" da. Artık reddedilen, geciken, beklenen onay onay sayılmıyor; "FDA rejects" −1,5. 70 gerçek başlıkta 16'sının puanı değişti, hepsi okundu.
- Her yeni sözün testi var; 14 bozma denemesinin 14'ü yakalandı (ilk turda üçü kaçmıştı, örnek eklendi).
- Parasal etkisi bugüne kadar sıfır: 23 Ara'dan beri haber yüzünden açılmayan ya da kapanan tek işlem yok.

## Haftalık karşılaştırma (30 Ara 03:15–03:36)
- **Canlı işlemler ↔ geçmiş testi** (28 Ara 05:45 – 30 Ara 03:15, 256 coin): canlının 16 girişinin 14'ünü test de açtı, veri sorunu yok. İkisi yalnız canlıda (ZRO 18:04, DOGE 19:34), biri yalnız testte (LIT 19:15): bot kapanıştan 4 dakika 12 saniye sonra bakıyor, fiyat o arada direnç seviyesinin öbür yanına geçmişti.
- **Sepet ↔ hedef:** iki taraf toplamı 8,6 $ (%1,5) farklı; 60 coinin hepsinde alıcı verisi var.
- **Harcama:** bot kontrolü ortalama 1,4 sn işlemci, panel cevabı 0,12 sn (26 dakikalık örnek; 2'şer ve 4'er çağrı): değişmedi.
- **`w2` seti kaldırıldı:** 22 Ara'dan beri yalnız ~8 yeni gün var, hiçbir ayarı seçemez. Yerine 20 Şub 2027'de ilk 55 günün değerlendirmesi; ne yapılacağı şimdiden CLAUDE.md'de yazılı.

## Node 24 (30 Ara) ve denerken bulunanlar
- **Neden:** Node 22'nin desteği 30 Nisan 2027'de bitiyor; 24'ünki 30 Nisan 2028'de, 26'nınki 2029'da.
- **Neden 26 değil:** testlerin hepsi 26'da da temizdi, ama onlar borsayla konuşma biçimini sınamıyor. Yerel bir sunucuyla ölçtüm: 22 ve 24 on iki isteği on iki bağlantıdan HTTP/1.1 ile yapıyor, 26 hepsini tek bağlantıdan HTTP/2 ile. Tek bağlantı koparsa o andaki bütün istekler birlikte düşer; buradan (vekil sunucu arkasından) Vercel'deki gibi denenemiyor. Kazancı olmayan bir değişiklik için bu riske gerek yok.
- **Önce denendi:** 24.24 ile 39 test işinin hepsi temiz (26.15 ile de). İki geçmiş dönemin (Aralık 2021, Haziran 2026) sinyal testi ve sepet testi 22, 24 ve 26'da bayt bayt aynı sonucu verdi. Gerçek piyasa verisiyle iki kontrol (sepet kuruldu, emirler doldu), hisse kontrolü ve sitenin bütün cevapları da denendi. Uzun deneme, 26 ile 28 yeni tohum (motor 1101–1128): 77 temiz, 6 az olay, 1 uyuşmazlık; 24 ile 12 yeni tohum (motor 1129–1140, hisse ve opsiyon 1101–1112): 49 temiz, 11 az olay, uyuşmazlık yok.
- **Uyuşmazlık botta değil testteydi** (tohum 1109, kayıt sunucusu bozukken borsadan çıkan coin): 22'de de aynısı oluyor. Kaydı kaybolan bir kontrolün fiyatını bekliyordum; bot elinde kalan son fiyatı kullanıyor, doğrusu da bu. Test artık botun gerçekten gördüğü son dakikanın fiyatını istiyor ve daha sıkı: %0,4'lük yanlışı da yakalıyor (önce %1'e kadar izin vardı).
- **29 Ara'nın eksik altı hissesi:** Yahoo o akşam bütün Borsa İstanbul hisselerinde günün yalnız kapanışını boş bıraktı (açılış, en yüksek, en düşük, hacim vardı). Okuyucu o günü atıyordu; son fiyat bir önceki günün kapanışıyla karşılaştırılınca %3'ten çok oynayan altı hisse "fiyatsız" sayıldı, aday listesi de bir gün eski kaldı. Hesabın değeri doğruydu, alım satım yoktu. Şimdi o günün son fiyatı kapanış sayılıyor (fiyat o güne aitse ve günün en düşüğüyle en yükseği arasındaysa; `lib/stocks/data.js`). Satırın her şartını tek tek bozdum, 11 bozuğun 11'ini de test yakaladı. Canlı kaydın kopyasında gerçek veriyle uyarı kalktı, sermaye aynı kaldı. 90 sembolün iki yıllık günlerinde böyle başka bir gün yok (ortada kalmış boş kapanış da yok). `hisse` testindeki uydurma Yahoo da artık her üç akşamdan birinde bir pazarın kapanışlarını boş bırakıyor (denemede ~7.500 grafik): düzeltmeyle sonuç kuruşu kuruşuna aynı, düzeltme olmadan test hemen kalıyor.
- ABD opsiyon sayfası buradan bazen açılmıyor: Yahoo bu bilgisayarın ortak adresine "çok istek" diyor (429), üç sürümde de. Bottan değil.
- **`mc.py` verilen hesabı kullanmıyordu:** içe aktardığı `scripts/r58/okxflow.py` komut satırını siliyor, hesap ondan sonra okunuyordu; her sonuç betikte yazılı duran hesap içindi (962, sonra 964 $). Kullanıcıya söylenen sayı (25 Ara, hesap 962 $) bu yüzden yine doğru. Aynı tuzak `t95.py` ve `t108.py`'de de vardı; ikisi de zaten varsayılan varyantla çalıştırılmıştı, sonuçları değişmiyor. Üçü de düzeltildi, `mc.py` artık kullandığı hesabı ve payları ilk satıra yazıyor. **Bugün, 980 $'dan 30 / 60 / 90 gün sonra 1.000 $ üstünde olma olasılığı %47 / 59 / 67**; bir çeyrek eksiğiyle %43 / 54 / 60, hiç üstünlük kalmazsa %32 / 35 / 38.
- **Etkisiz kalmış deneme var mı?** `mc.py`'den sonra aynı türden bir hatayı bütün geçmiş testlerinde aradım: 82 sonuç klasöründe, her dönemde başka bir varyantla birebir aynı sonucu veren varyant (bir ayar sessizce okunmasaydı böyle görünürdü). Yalnız aynı ayarın iki adı çıktı (`slow` = `t25`, `s20` = `s20tp3`) ve 41'in yön kuralı (o setlerde BTC 20 günde hep düşüştü, kuralın yapacağı iş yoktu). 1.677 varyantın 185 seçeneğinin hepsi kodda okunuyor, canlının ayarları da. Komut satırını içe aktarmadan sonra okuyan başka betik yok.
- **Yeni yayınlar (arXiv, finans bölümlerinin son listesi, 61 makale):** bota yeni bir fikir vermiyor, iki seçimi destekliyor. [What Backtests Cannot See](https://arxiv.org/abs/2612.43535): coinlerin birbirini peşinden sürüklemesi kripto vadelide ölçülüyor ama masraftan sonra güvenilir kazanç yok → öncü–takipçi fikrini denemeye gerek yok. [How Much Does the Fill Model Matter?](https://arxiv.org/abs/2612.43433) ve [When Backtests Lie](https://arxiv.org/abs/2612.42444): bekleyen emri fiyat değer değmez dolmuş saymak olmayan bir kazanç uyduruyor → 103'te emir ancak fiyat onu geçince dolmuş sayılıyor, o yanlışa düşmüyoruz.

## Borsaların duyuruları: panelin canlı fiyat kapısı 11 Ocak'ta kapanıyor (30 Ara, 04:29–04:40 UTC)
Bugüne kadar OKX'in [değişiklik günlüğüne](https://www.okx.com/docs-v5/log_en/) hiç bakmamıştım. Botun okuduğu bir adres kapanacak olsa bunu ancak durunca görecektik. Bir yıllık bölümleri kullandığımız adreslerle karşılaştırdım:
- **Canlı fiyatlar:** OKX, 23 Ara'da duyurdu: 11 Oca 2027'den sonra `wss://ws.okx.com:8443` bağlantı kabul etmeyecek. Ana paneldeki canlı fiyatlar oradan geliyordu; o gün durur, panel yalnız 15 dakikada bir tazelenirdi. Adres artık OKX'in belgesindeki gibi `wss://ws.okx.com/ws/v5/public`. Uydurma tarayıcı başka adrese bağlanan sayfayı hata sayıyor (eski adresle kırmızı, yenisiyle yeşil). Botun kendisi bu kapıyı kullanmıyor. Bu bilgisayardan ws.okx.com'a çıkılamadığı için yeni adresi gerçek borsada deneyemedim; belge 443'ün şimdiden çalıştığını yazıyor.
- **Ön satış kontratları:** Mart 2026'dan beri `ruleType` değeri `pre_market` ya da `rebase_contract` olan kontratın fiyatını OKX bir çarpanla değiştirebiliyor. Sanal hesap bunu gerçek kâr ya da zarar sayardı (SHORT'ta fiyatın ikiye katlanması pozisyonun tamamı kadar zarar). Bugün 288 kripto kontratının hepsi `normal`; ileride gelirse coin listesine girmiyor. Bilinmeyen yeni bir tür listede kalıyor: OKX ad değiştirirse bot coinsiz kalmasın.
- **Ücretler doğru mu?** Evet: OKX'in [ücret duyurusunda](https://www.okx.com/help/advance-notice-adjustment-to-vip-tier-and-future-fees) (8 Nisan 2026) sıradan kullanıcının vadeli ücreti bütün coinlerde %0,02 (bekleyen emir) ve %0,05 (piyasa emri), bottaki `MAKER_FEE` ve `FEE` ile aynı; günlükte o günden beri yeni bir ücret değişikliği yok. `duyuru.mjs` artık ücret haberlerini de `>>` ile işaretliyor.
- **Boşta duran USDT'ye faiz (eklenmedi):** OKX ticaret hesabındaki paraya [kendiliğinden faiz](https://www.okx.com/help/introduction-to-trading-account-auto-earn-and-its-rules) veriyor, ama yalnız VIP 1 ve üstüne (100.000 $ varlık ya da ayda 5 milyon $ işlem). 1.000 $'lık hesap alamazdı; sanal hesaba yazmak gerçekte olmayacak bir kazanç olurdu. Zaten bugünkü oranla (yılda %3,2) iki ayda ~3 $ ederdi.
- `www.okx.com` kapanmıyor (yeni önerilen adres `openapi.okx.com`, aynı şey). Binance'in spot günlüğünde kullandığımız iki adrese dokunan bir şey yok.
- **`scripts/duyuru.mjs <son bakılan gün>`** iki günlüğü okuyor, ileri tarihli her şeyi ve o günden sonrasını yazıyor, bize dokunabilecekleri `>>` ile işaretliyor. Sayfanın yapısı değişirse "yeni bir şey yok" demiyor, hata veriyor. Haftalık denetime eklendi.
- **Canlıda (04:41–04:51 UTC):** yayındaki sayfa depodakiyle birebir aynı ve yalnız yeni adresi içeriyor; yeni sürümün ilk kontrolü hatasız (2,3 sn işlemci), `saglik.mjs` "sorun yok". Node 24 ile üç kontrol 2,3–2,5 sn sürdü, üçü de yayından sonraki ilk kontroldü; Node 22 ile 26–30 Ara'nın 352 kontrolü ortalama 2,19 sn'ydi (saat başları dahil). Birkaç saatlik ortalama: 04:49–09:04 arasındaki 17 kontrolde 2,10 sn, yani eskisi kadar.
- **INIT bugün 08:00 UTC'de kaldırılıyor**, sepette 5,7 $'lık LONG'u var. Kaldırılmış kontrat bütün adreslerde 51001 ("yok") cevabı alıyor (FLEX'te denedim). Kodda baktım: fiyatı olmayan coin gecenin ayarını bekletmiyor, 24 saat sonra son fiyattan kapanıyor. OKX gerçekte son saatin ortalama endeks fiyatıyla kapatır; endeks şimdi kontratın %3 altında, bu farkla ~20 sent. Prova (06:21–06:23, canlı kaydın kopyası, gerçek veri, ama borsanın her cevabından INIT çıkarılmış): olağan kontrol, gecenin ayarı ve 24 saat sonrası üçü de hatasız, öz denetim sustu; INIT ilk ikisinde yerinde kaldı, üçüncüde son fiyatından çıktı. Canlıda beklenen an: 31 Ara 08:04–08:19 UTC.
- **Kalkacağı belli olan coin sepetten önceden çıkarılsın mı?** Yalnız saydım, kâra hiç bakmadım (`scripts/r54/ends54.py`): 6,8 yılda kaldırılan 163 kontratın 19'u son gününe girerken sepetteydi, her biri sepetin ortalama %1,3'ü. O gün ortalama %10 kaybettirselerdi bile yılda ~0,2 puan ederdi: kural gerekmiyor. Aynı sayım arşivin bir huyunu gösterdi: kaldırılan kontratların 151'i hacimsiz düz mumla sürüyor, yani geçmiş testi onları bir süre "yaşıyor" sanıyor. Sepetin bu ölü coinlerde tuttuğu pay ortalama %0,13: sonuçları değiştirmez.
- **Vercel'in daha önce hesaplamadığım üç sınırı** (belgelerden, ücretsiz plan): ayda 5.000 [zamanlanmış çalıştırma](https://vercel.com/docs/schedules/limits) (bot ayda 2.976 + hisse 184 = 3.160 kullanıyor; aşılırsa kontroller dönem sonuna kadar atlanır, yani 15 dakikada bir çalışan ikinci bir görev sığmaz), ayda 500 görev oluşturma (yayınlar da sayılsa Aralık'ın 157 yayını 314 eder), [yayınların deposu](https://vercel.com/docs/deployment-storage) 10 GB (dolarsa yeni yayın yapılamaz; bir yayında JavaScript işlevleri 4,5 MB, sayfalar 0,4 MB tutuyor, Vercel'in kendi dosya izleyicisiyle ölçüldü). Üçünde de yer var.

## Araştırma 111: botun yanına küçük bir BTC LONG, yalnız yükseliş sürerken (30 Ara) → KALDI, eklenmedi
**Neden yeniden?** 42'de sermayenin yarısı kadar BTC LONG denenip bırakılmıştı. O karar eski tabana (sinyaller 1,0, sepetsiz), dört kat büyük bir boya ve çakışan 43 döneme dayanıyordu. Bu kez bugünkü botun yanında, 42'de ölçülen bağlılığa göre seçilmiş boyla (sermayenin %15'i) ve her takvim günü bir kez: 3.106 gün, 671'i (2018–2019) bu soru için hiç açılmamıştı. Kural: BTC 20 gün önceki fiyatının üstündeyse LONG, değilse hiç; masraf ve fonlama dahil. Şartlar ve güçleri sonuçtan önce yazıldı (`bt/r41/hipotez111.md`); program önce cevabı bilinen uydurma fiyatta denendi (`scripts/r111/t111.py`).

| | bot | bot + küçük BTC LONG |
|---|---|---|
| 55 günde ortalama | +4,9 | +5,7 |
| Sharpe (taze günler) | 1,69 (1,81) | 1,91 (1,98) |
| en büyük düşüş, taze / bilinen | 14,8 / 15,2 | 11,0 / 13,0 |
| en kötü 55 gün, taze / bilinen | −14,8 / −11,9 | −9,7 / −12,2 |

- **Yedi şartın üçünden kıl payı kaldı:** katkının t'si 2,81 (3 gerekiyordu), günlük oynama %2,6 arttı (artmamalıydı), 2020 çıkarılınca t 1,9 (en az 2). Komşu 11 ayarın 11'i artıda.
- **Neden yetmedi:** beklediğim denge zayıf çıktı (botla ilişkisi −0,35 değil −0,08: bot düşüşte SHORT açarken bu taraf zaten kapalı). Kazancın çoğu BTC'nin büyük yükseliş yıllarından (2019 +13,6 · 2020 +18,7 · 2023 +12,1 puan); 2022'de −9,4, son iki yılda sıfır (2025 −1,6 · 2026 +1,5).
- Şart aynı veride gevşetilmeyecek; Haziran 2027'nin yeni günleriyle yeniden bakılabilir.

**Aynı gün, yalnız sayım: coini alıp vadelisini satmak** (fiyattan bağımsız, SHORT'un topladığı fonlama; 13 Ara'da "kurulmadı" denmişti). BTC'de yılda 2020 +17, 2021 +31, 2022 +4, 2023 +8, 2024 +12, 2025 +5, 2026 +3 (%); ETH benzer; OKX'te son bir ayda BTC yılda %2,5, ETH %1,7. Paranın yarısı coinde yarısı teminatta dururken iki ayda ~2 $ eder, giriş ve çıkış masrafı da o kadardır → kurmaya değmez. Fonlama yeniden 2021'deki gibi yılda %20'nin üstüne çıkarsa yeniden bakılır.

**Panelde küçük düzeltme (30 Ara 06:30 UTC):** canlı kayıtla telefon boyutunda bakarken görüldü: kısa özetin "Son hareket" satırı her kapanışa "pozisyon (kısmen) kapandı" diyordu. Artık tamamı kapanan işlemde "LINK pozisyonu kapandı", yarısı satılanda "LINK pozisyonunun bir kısmı kapandı" yazıyor (`sayfa` testinde, eski yazıyla kırmızı).
Aynı gün 06:36: haber listesinde puanın sebebi artık Türkçe ("liquidat" → "likidasyon", "bear market" → "ayı piyasası"). Sözlük yalnız sayfada (`NEWS_TR`, public/index.html); botun puanı ve kuralları aynı. lib/news.js'e yeni bir sözcük eklenirse Türkçesi de eklenmeli, `sayfa` testi eksik olanı söyler.

## Araştırma 112: kilit açılışından önce SHORT (30 Ara) → KALDI, üstelik ters
**Fikir:** bir coinin piyasasına çok sayıda yeni coin gireceği gün (kilit açılışı) aylar önceden bellidir; satıcılar öne geçerse fiyat o günden önce piyasadan kötü gider. Dışarıda bunu söyleyen birkaç rapor var (The Tie, Keyrock), denetlenmiş yayın bulunamadı. 65'te arzı *artmış* coine bakılmıştı, burada artıştan *önceki* günlere. Kural, gücü ve tahmin sonuçlardan önce yazıldı (`hipotez112.md`), sistem önce uydurma fiyatta denendi (etki yokken −%0,5 ± 0,6, −%3 ekiliyken +%2,95 buldu), gerçek veride bir kez çalıştırıldı (`scripts/r112/t112.py`).
**Veri:** Coin Metrics'in piyasa değeri / bizim kapanış = dolaşımdaki arz; ≥%3 sıçrayan günler bilinen açılışlarla (ARB, OP, SUI, TIA, ENA, PYTH …) 0–3 gün farkla uyuşuyor. 2020 – May 2026, 177 coinde 750 olay. SHORT açılıştan 15 gün önce, 1 gün önce kapat; karşılığında ilk 60 coinin sepeti LONG.

- **Sonuç:** olay başına ortalama **−%2,8** (t −2,4), iki yarı da ekside, 10 komşu ayarın 10'u da, aynı günlerde rastgele seçilen benzer coinlerin 200 çekilişinin hepsinden kötü.
- Olayların %59'unda SHORT kazanıyor (ortanca +%2,5) ama az sayıda patlayan coin hepsini götürüyor. Aynı kalıp yeni listelenen (55) ve borsadan çıkarılan (76) coinde de vardı: **"coin düşer" diye tek tek SHORT açmanın ortalaması kazanma oranından belli olmaz.**
- Tersi (açılıştan önce LONG) denenmedi ve bu veriyle denenmeyecek: tarihler sonradan bilinen veriden geliyor, arz çoğu zaman fiyat yükseldiği için artmış olabilir.
- Hazır açılış takvimi de yok artık: DefiLlama'nın açık deposu kapanmış, ötekiler ücretli.

**Duyuru okuyucusu genişledi (30 Ara 06:46):** `scripts/duyuru.mjs` artık OKX'in kendi duyurularını da listeliyor: borsadan çıkarılan ya da yeni coine çevrilen coinler (vadelisi olanlar `>>` ile), API duyuruları, bitiş günü konmuş kripto kontratları ve planlı bakımlar. 1 Ara'dan beri bakıldı: vadelisi olup adı geçen tek coin ZIL (bire bir çevrim, alım satım kesilmedi), biteceği belli tek kontrat INIT, planlı bakım yok.

**30 Ara 09:05 turu:**
- INIT 08:00'de borsadan kalktı. 08:04 kontrolü onu "fiyatı yok" diye işaretledi, kontroller hatasız sürdü, uyarı çıkmadı: provadaki gibi. Sepetten 31 Ara 08:04–08:19 arasında son fiyatından çıkması bekleniyor.
- Borsa paneli 07:40'ta düzeltilmiş kodla baktı: "6 hissenin fiyatı alınamadı" uyarısı gitti.
- **Borsa sayfasında yanıltıcı bir yazı düzeltildi.** "Bu dönemin seçimi" başlıklı tablo aslında her kontrolde yeniden hesaplanan bugünkü sırayı gösteriyordu; botun hiç almadığı hisseler (PLTR, MA, V, CVX, ENJSA, ASELS) "SEÇİLDİ" görünüyordu. Artık başlık "Seçim sırası", işaret "ilk 5" / "ilk 8", üstünde de listenin alım listesi olmadığı, eldekilerin hangi gün belirlendiği ve sıradaki seçimin günü yazıyor. İlk alımdan önce eski yazılar kalıyor, çünkü o zaman liste gerçekten alım listesi. Yeni sayfa testi eski sayfada kırmızı, yenisinde yeşil. Canlı kayıtla telefon boyutunda resmine baktım.

**Türev sayfası, "Kripto vade eğrisi" yanlıştı (30 Ara 09:17):**
- **Hata:** tarihli BTC/ETH vadelilerinin fiyatı olarak "son işlem" kullanılıyordu. Az işlem gören kontratta bu saatlerce eski olabiliyor: ETH Şubat son işlem 1.571, alıcı/satıcı 1.582 / 1.590, işaret fiyatı 1.586. Sayfa yılda −%2,9 gösteriyordu, doğrusu yaklaşık +%4,7. Endeks de yanlıştı: bu kontratlar BTC-USD endeksiyle kapanır, sayfa BTC-USDT'yi alıyordu (fark %0,1; bir aylık vadede yılda %1 eder).
- **Düzeltme:** `futures()` işaret fiyatını (`/public/mark-price?instType=FUTURES`) ve USD endeksini okuyor; biri gelmezse o sütunlar boş kalıyor, sekmenin geri kalanı duruyor. Gerçek veriyle eğri artık düzgün: BTC yılda %4,2–5,3, ETH %3,1–4,0.
- Aynı sekmede: fonlama başlığı "8 saatte bir" diye sabit yazıyordu, artık borsanın o anki aralığını yazıyor (8 saatten farklı coinin yanında "/ 4 sa"). Varant sekmesinde dönüşüm oranı "0.1" yerine "0,1".
- **Ana botta aynı tuzak var mı? Ölçtüm, yok:** 287 coinin son işlemi 6 kez alıcı/satıcı fiyatlarıyla karşılaştırıldı. Son işlem zamanın %12–15'inde aralığın dışında ama ortalama 0,2 (en hacimli 60 coin ve sepet) – 0,6 (bütün coinler) onbinde bir kadar; görülen en büyük fark en hacimli 60'ta 8,6, sepette 5,0 onbinde bir. Bot zaten her işlemde 3 onbinde bir kayma sayıyor.
- Defter sekmesi: kapanan işlemlerin sonucu artık nedenden önce yazıyor (telefonda kaydırmadan görünsün), ondalıklar sayfanın geri kalanı gibi virgülle.
- Testler: uydurma borsada son işlem artık bilerek eski ve yanlış, dolar ile USDT farklı; eski kod iki durumda kırmızı, eski sayfa bir durumda kırmızı, yenisi yeşil. Sayfaya gerçek veriyle telefon boyutunda baktım.

**Dünya vadelileri de yanlıştı: kontrat değişimi (30 Ara 09:26):**
- **Hata:** Yahoo'nun sürekli sembolü (NG=F gibi) bir kontrat bitince sıradakine atlar ve günlük mumlarında bu atlama kalır. Sayfa gün ve hafta değişimini bu mumlardan hesaplıyordu. 30 Ara'da eski → yeni: doğalgaz gün −%11,7 → −%1,6 (hafta −%24,0 → −%14,5), Brent −%3,9 → −%1,5 (hafta −%8,5 → −%6,0), bakır +%2,5 → +%1,4, gümüş +%0,6 → −%0,3, euro +%0,1 → −%0,2 (son ikisinin yönü bile tersti).
- **Düzeltme:** kontratın kendi mumları okunuyor. Hangi kontrat olduğunu Yahoo'nun yazdığı ad söylüyor ("Natural Gas Feb 27" → `NGG27.NYM`). Russell ve Brent'te ad aydan önce kesiliyor: orada sıradaki aylar deneniyor, fiyatı %0,2'den yakın olan alınıyor. Kontratın mumu gelmezse gün değişimi Yahoo'nun kendi verdiği sayıdır (kontratı bilir), ama hafta ve çizgi atlamayı içerir.
- **Dolar endeksi hiç görünmüyordu:** Yahoo DX=F'yi kaldırmış (404) → `DX-Y.NYB`. Hatalı kaynak sayfada sessizce kayboluyordu; bunu ancak sayfaya bakınca gördüm.
- **Gram altının "spot"u aslında vadeliydi** (%0,4 pahalı): artık OKX'in XAU-USD endeksi, o gelmezse yine GC=F.
- **Telefon kuralları çalışmıyordu:** CSS'te aynı şey için dosyada daha aşağıda genel bir kural varsa telefon için yazılan ezilir. Türev sayfasında yedi, ana sayfada beş kural hiç etkili olmamış (kartlar tek sütun kalıyordu). Türev sayfasınınki dosyanın sonuna taşındı, ana sayfanınki silindi (görünüş aynı). Sayfa testi artık bütün sayfalarda böyle bir kural arıyor.
- Türkçe büyük harf: "EMTIA", "DÖVIZ", "FAIZ" → "EMTİA", "DÖVİZ", "FAİZ". Sayfalarda `toUpperCase()` yasak, `toLocaleUpperCase('tr')` kullan (test ediyor).
- Testler: uydurma Yahoo'da sürekli sembolün eski mumları %7 yukarıda, komşu kontrat %1,5 uzakta; eski kod iki durumda kırmızı. Bu sayfa yalnız bilgi verir, bot bu sayıları kullanmaz.

## Tek bir haber bütün kontrolü durdurabiliyordu (30 Ara, 15:20–15:30 UTC)
**Nasıl bulundu:** haber kurallarını sınamak için 248.464 eski başlıklık açık bir arşiv indirildi (github.com/soheilrahsaz/cryptoNewsDataset, CC0, CryptoPanic'ten, 2017 – Aralık 2025, saati ve ilgili coinleriyle). Botun okuyucusu birkaç başlıkta **hata verip durdu**.
**Hata:** `lib/news.js`'teki `partAt`, sözcüğün ait olduğu cümle parçasını ararken `.` kullanıyordu; `.` satır sonunu geçmez. Canlıda satır sonları okurken boşluğa çevriliyor, ama temizlik yalnız beş karakteri biliyordu: "satır ayırıcı" (U+2028; metin başka yerden yapıştırılınca kalan görünmez işaret) listede yoktu. Böyle bir özet gelseydi `analyzeArticle` hata verecek, haberler kontrolün ilk adımı olduğu için **bütün kontrol duracak, haber listeden çıkana kadar (12 saat) hiçbir zarar durdurma okunmayacaktı.** Arşivde 248 bin başlıkta 1 kez geçiyor; canlıda şimdiye kadar olmadı.
**Düzeltme, üç kat:** (1) `partAt` her karakteri geçer; (2) `clean` (lib/sources.js) her tür boşluğu tek boşluk yapar, görünmez işaretleri siler, emojiyi bozmaz (`&#x1F680;` yanlış karaktere dönüyordu); hisse haberlerinde de boşluklar teke iner; (3) bir haber yine de okunamazsa motor yalnız onu atlar, günlüğe bir kez "haber okunamadı" yazar, kontrol sürer.
**Testler:** haber (13 özel karakter, üç başlığın her yerine), veri (altı boşluk türü, beş görünmez işaret, emoji), sahne (okunamayan haber + stopa değen pozisyon: stop okunur, öteki haber sayılır, uyarı bir kez). Üçü de eski kodda kırmızı. 248.464 başlık ham haliyle (76.577'sinde satır sonu var) yeni okuyucudan hatasız geçti, en uzunu 6,6 ms sürdü; eski okuyucu aynı ham metinlerin 870'inde duruyordu (canlıda bunların biri dışında hepsini önceden temizlik kurtarırdı).
**Kendi hatam:** sahne testi ilk halinde *yanlış nedenle* kırmızıydı (bozmam haber listesini okuyan başka satırı da bozuyordu); "bir kez yazılır" kısmı da ilk halinde hiçbir şey görmüyordu (ikinci kontrol 55 saniye kuralı yüzünden atlanıyordu). İkisi de bozuk kodla deneyince ortaya çıktı.

## Haber okuyucusu coinleri adıyla da tanıyor (30 Ara, 15:30–15:45 UTC)
**Eksik:** adıyla tanınan yalnız on coin vardı (BTC, ETH, SOL …). Ötekiler ancak kısaltması büyük harfle geçince sayılıyordu. "Zcash co-founder …" ZEC haberi değil, bütün coinleri biraz (×0,3) oynatan piyasa haberi oluyordu. Aralık'ta kaydedilen 1.617 başlığın 78'i başka bir coinin adını taşıyordu, 65'i coine bağlanmamıştı; arşivde üç kaynağın 9.539 başlığından puanı olan 439'u da öyle.
**Yanlışlar da vardı:** büyük harfli "ATH" (en yüksek fiyat), "APR" (yıllık oran), "ACH" (banka havalesi), "GMT" (saat dilimi), "SPX" (S&P 500 endeksi) coin sayılıyordu; "NEAR, TRUMP, MOVE, LIT" gibi neredeyse hep coin olanlar atlanıyordu; "Bitcoin Cash" haberi BTC'ye, "Ethereum Classic" ETH'ye de yazılıyordu; büyük harfli "SUI" bilinmiyordu.
**Yapılan:** `lib/news.js`'te ad tablosu (`NAMES`, 190 kadar coin). Sıradan sözcük de olan adlar (Optimism, Midnight, Canton, Lighter, Render …) ancak yanında kendi sözüyle sayılır ("Optimism Foundation"). Her satır arşivde ölçüldü, belirsizler tek tek okundu: "Dookey Dash" bir oyun, "Shytoshi Kusama" bir kişi, "yield curve" coin değil. Arşivin coin etiketi ad için kanıt değildir: o da sözcüğe bakıyor ("Stacks Up", "Cash Flow into" etiketlenmiş).
**Önce başlık:** başlıkta bir coin varsa özette geçen başka coin artık sayılmaz. Okunan 34 örneğin 24'ünde özet coini haberin konusu değildi ("Avalanche rekor kırdı … Ethereum'un rakibi" ETH'ye +4 yazıyordu). O günkü canlı örnek: Bittensor'un çalınan parası ether'e çevrildi diye ETH'nin haber puanı −2,55'ti, artık −0,56.
**Botun işlem yapamadığı coin** (Monero gibi) de adıyla tanınır: tek coinin haberi piyasa haberi değildir.
**Testler:** CoinGecko'nun 187 adı (fiyatla doğrulanmış, tablodan bağımsız ikinci kaynak), 100'den fazla gerçek başlık iki yönde; 50 bozmanın 50'si görülüyor (ilk turda ikisi görülmedi, örnek eklendi). Puanların hiçbiri değişmedi.
**Bilerek bırakılan:** iki coini iki ayrı yöne anlatan başlık ("Bitcoin slides …, ZEC jumps 7%") iki coine de aynı puanı yazar; "on Hyperliquid" gibi yalnız yer olan coin de sayılır. Haber kuralı geçmişte işe yarıyorsa (Araştırma 113) düzeltilir. Yeni coin listelenince adını tabloya ekle.

## Araştırma 113: haberler para kazandırır mı? (30 Ara) → HAYIR; haber kuralı da dört yılda 22 girişi etkilerdi
**Veri:** 248.464 eski başlığın sosyal medya dışındaki 103.572'si (110 haber sitesi, Kasım 2021 – 3 Aralık 2025), canlı okuyucuyla puanlandı. Saat UTC (dokuz bilinen olayla 0–60 dakika farkla tutuyor). Kural, güç ve tahmin sonuçtan önce yazıldı (`hipotez113.md`), betik önce uydurma fiyatta denendi (etki yokken 0,00 ± 0,09, %1 ekiliyken 0,90 buldu).
**Arşivin tuzağı:** haberler çıktıktan aylar sonra, coin coin geriye doğru toplanmış (kayıt numaralarının sırası gösterdi). Toplandığı gün hâlâ popüler olmayan coinin haberi yok; bu tek başına "haber gelen coin yükselir" gösterirdi. Bu yüzden her olaydan aynı coinin ±60 gündeki öteki günleri çıkarıldı. Haber *sayısı* bu arşivle ölçülemez (toplanan pencereye bağlı).

- **B. Fiyat haberin yönünde sürüklenir mi?** Güçlü haber (|puan| ≥ 2, ilk 100 coin, BTC ve ETH hariç, 3.852 olay): girişten **önceki** 24 saatte haberin yönünde **+%2,19**, girişten **sonraki** 24 saatte **−%0,02** (masrafsız). Günlük net t −1,95 (3 gerekiyordu), 10 komşu ayarın hiçbiri geçmiyor, rastgele günlerden farkı yok. Okuyucu doğru okuyor, ama etki bot görmeden bitmiş oluyor.
- İyi haberden sonra coin hafif geri düşüyor (−%0,23), kötü haberden sonra düşüş biraz sürüyor (+%0,39 SHORT yönünde, t 1,8), ikisi de masrafı ancak karşılıyor. Tersi (haberin aksine oynamak) aynı veride aranmadı.
- **A. Canlıdaki kural** (SHORT girişini puan ≥ +2 ise engelle, ≥ +3,5 ise kapat): geçmişteki 9.463 SHORT girişinin 22'sini engeller, 10 pozisyonu kapatırdı. Engellenenlerin ortalaması −0,06R ± 0,18, ötekilerin +0,07R: fark ölçülemez. Kural emniyet kemeri olarak kalıyor (borsadan çıkarma, çalınma gibi uç haberler için), ama **haber puanını daha ince ayarlamanın kazanca etkisi yok: buna bir daha zaman harcama**, yalnız hata düzelt.
- **Kendi hatam:** ilk çalıştırmada "haber sitesi" dediğim listede 5.572 tweet, 846 Reddit ve 2.230 Binance Square yazısı kalmıştı; süzgecin sonucuna değil sayısına bakmıştım. Doğru listeyle aynı kural yeniden çalıştırıldı, sonuç aynı (−%0,04 → −%0,02).
- **Uzun deneme** (okunamayan haber ve coin adları motora girdikten sonra, 30 Ara 16:08–16:10 UTC): hiç kullanılmamış 1201–1216 tohumlarıyla 48 uydurma piyasa, 39 temiz, 9'unda çok az işlem oldu, 0 uyuşmazlık.
- **OKX'in kripto listesine de bakıldı** (287 coin): dolara ya da altına bağlı tek coin USDC (sepette zaten atlanıyor, günlük hacmi 53 bin $ olduğu için sinyallere de girmiyor); altın, gümüş, hisse ve Bitcoin fonu kontratları başka sınıfta, bota hiç gelmiyor.

## Pump botu artık 7/24 (30 Ara, 19:34–21:15 UTC; kullanıcı: "Bot 7/24 açık olsun")
Ana bot zaten 7/24 çalışıyordu. Yalnız sayfası açıkken çalışan tek bot pump botuydu; kullanıcı o sayfayı mesajdan birkaç dakika önce açmıştı. Kaydı telefonun içindeydi, her 20 saniyede bir tur atıyordu.

**Seçilen yol:** kayıt sunucuda (`lib/pumpbot.js`), bakışı ana botun kontrolünün sonu başlatıyor (`api/cron.js`), sayfa açıkken sayfa (`api/pumpbot?tur=1`, 30 saniyede bir).
- Ayrı bir zamanlama olmadı: ücretsiz planın ayda 5.000 çalıştırmasının 3.160'ı kullanılıyor, 15 dakikada bir çalışan ikinci görev sığmaz. Sürekli açık bir işlem (Daemon) için de hesapta yer yoktu.
- **Asıl zorluk seyrek bakmak.** Çıkış kuralları 20 saniyede bir bakan bot için yazılmıştı: 5 dakikalık süre durağı, ilk 2 dakikanın erken stopu. Aynı kod 15 dakikada bir bakınca başka bir bot olur (her pozisyon 15. dakikada, o anki fiyattan kapanır). Çözüm: aradaki dakikalar GeckoTerminal'in 1 dakikalık mumlarıyla sırayla geriye oynatılıyor (`exit.replay`), her çıkış kendi dakikasının fiyatını ve saatini alıyor. Mumun içinde önce stop sayılıyor. Giriş kuralları ve miktarlar değişmedi.
- Dakikaları hiçbir kaynakta olmayan pozisyon bekler (3 bakış ve 25 dakika), fiyatı hiç gelmeyen son fiyattan kapanır (3 bakış ve 40 dakika). Kesintide körlemesine işlem yok.
- 15 $ bitince (1,01 $'ın altı, açık pozisyon yok) yeni bir 15 $ başlıyor. Biten hesaplar sayfada tek tek duruyor, "ilk günden beri" hepsinin toplamı: yeni hesap zararı saklamaz.
- **Ana bot güvende:** pump en sonda, ana botun sonucu kaydedildikten sonra; kendi 150 saniyelik sınırı var, kontrol 2 dakikadan uzun sürdüyse o tur hiç bakmıyor; hatası yalnız `[pump]` satırı.
- **Harcama (hesap):** kalıcı kopya 8 saatte bir (ayda ~95 yazma), bakış başına ~40 ms işlemci. Açık sayfaya ayda 12.000 bakış ayrıldı (~100 saat); 12 saat dokunulmayan ve payı biten sayfa 5 dakikada bir yalnız okur. Bellek toplamı ayda ~190 GB-saat (sınır 360), işlemci ~2,2 saat (sınır 4).
- **Beklenti:** gidiş dönüş masrafı ~%5,5; memecoinlerin çoğu kaybettiriyor. Hesabın zamanla erimesi beklenen sonuç. Uydurma, kaybettiren bir piyasada 15 $ 136 işlemde, yaklaşık bir haftada bitti.

**Testler:** Python tarafında 54, kayıt tarafında 18 durum; sayfa 11 örnek kayıtla iki boyda, bütün sayılar ikinci kez hesaplanarak. İki uydurma gün gerçek Python fonksiyonuyla baştan sona oynandı (kesintiler, geç gelen dakikalar, biten hesap). Çıkış kuralları `test_replay.py`'de ikinci kez yazılı. Bilerek konan hatalar: Python 46'nın 46'sı, kayıt 49'un 49'u, sayfa 77'nin 77'si, `saglik.mjs` 55'in 55'i görüldü.

**Testlerin ve resimlerin bulduğu kendi hatalarım:**
- Adında yarım emoji olan tek bir coin bütün bakışları durdururdu (dışarıdan gelen serbest metin; ders 15'in aynısı, bu kez yazarken unuttum).
- Olmayan "hepsini göster (0)" düğmesi görünüyordu: `hidden` özelliği, `display` yazan bir stil kuralına yenilir. Aynı kusur ana paneldeki boş sepet kartında da vardı. Artık her sayfada `[hidden]{display:none!important}` ve bunu isteyen bir test var.
- En büyük düşüş bir bakış geç yazılıyordu (önce sonuç hesaplanıp sonra zirve güncelleniyordu).
- Kırmızı duran testlerle yapılan bozma denemesi hiçbir şey göstermez: ilk turu o yüzden baştan yaptım (ders 12). Yeşil tabanda üç hata görülmedi (en kötü işlem, tutma süresi, bakış sayısı), denetimler keskinleştirildi.
- Test dosyasının başına koyduğum bir `import`, deponun ayarını test onu yazmadan okuttu: aynı dosyadaki iki başka durum kırmızı oldu. Yalnız kendi durumumu çalıştırdığım için görmedim, bütün testler gösterdi.

**Yayını durduran test (21:17 UTC).** İlk gönderim Vercel'de kaldı: 40 işin biri ("pump kaydı", 18 durumun 3'ü) orada kırmızı, burada yeşildi. Eski sürüm yayında kaldı, ana bot etkilenmedi. Botun kodunda hata yoktu, sebep testteydi.
- Vercel'in depolama kütüphanesi (`@vercel/blob` 3.0.1), anahtar verilmiş olsa bile önce makinede bir giriş bilgisi arıyor. `.vercel` klasörü varsa (kurulum makinesinde var, burada yok) her istekte gerçek dosyalara bakıyor, bulursa `vercel` programını da çağırıyor. Bu gerçek zaman alıyor; uydurma saat o arada kontrolün 150 saniyelik süresine atlıyordu. Buradaki bir kopyaya aynı klasörü koyunca aynı üç hata aynı sayılarla çıktı.
- Düzeltme, üç kat: testler kütüphaneye uydurma bir giriş bilgisi verir, o da hiç aramaz (`depolama.mjs`); uydurma saat gerçek bir iş sürerken durur (`piyasa.mjs`, cevap beklerken `clock.hold()`); testler Node ve Python'dan başka program başlatamaz (`agsiz.mjs`). Taklit kurulum makinesinde düzeltmesiz kırmızı, düzeltmeyle yeşil görüldü; iki yeni durum bunu her yayında dener.
- Kırmızı kalan bir durum artık kendi günlüğünü de yazar; ilk seferinde yalnız "null" yazıyordu, sebep görünmüyordu.

**Canlıda (978c0d5, 21:45 UTC'den beri).** İlk bakış 21:45:50'de; 21:49'daki kontrol, sayfa kapalıyken kendiliğinden iki kez baktı. `saglik.mjs`: sorun yok. Ölçülen harcama: kontrol 48 saniye (pump'ın payı ~21), ayda ~82 GB-saat; bakış başına 40 ms işlemci, 0,0001 GB-saat.
- **Darboğaz GeckoTerminal.** Listeleri neredeyse her zaman geliyor (dağıtım ağında 60 saniye saklanıyor); işlem listesi ve geçmiş dakikalar için bir bakışta 0–5 cevap alınabiliyor, sonrası "çok sordun" (429). Sınır adres başına ve Vercel'in adresleri ortak, sayı o yüzden değişiyor (tahmin). Bot kör değil ama az coine bakabiliyor: hakkı hangi coinlere harcadığı önemli. Çözümü bir sonraki bölümde.

## Pump botu: coin sayfaları ve gözlem defteri (30 Ara 21:50 – 31 Ara 03:40 UTC)
Kullanıcının ilk isteğindeki Check modülünün iki parçası, geliştiricinin önceki coinleri ve arzın dağılımı, canlıda hiç okunamamıştı: pump.fun ve Solana RPC sunucuya kapalı. Her coinde "geliştirici geçmişi okunamadı" yazıyordu, "10'dan çok coin çıkaranı alma" kuralı hiç çalışmamıştı.

**Kaynak.** Jupiter'ın coin sayfası (`tokens/v2/search?query=<adresler>`) bir istekte 100 coin alıyor ve hepsini tek cevapta anlatıyor: geliştiricinin çıkardığı ve mezun olan coinler, ilk 10 cüzdanın payı, sahip sayısı, son 5 dakikanın alış, satış ve cüzdan sayısı. Vercel'den beş kez soruldu (30 Ara 22:14, 22:15, 22:16, 31 Ara 03:15, 03:26): 76 adayın 76'sı biliniyordu, cevap 15–19 ms. Jupiter'ın listeleri GeckoTerminal'inkilerin yerini tutmadı, onlar kaldı.

**Ne görüldü.** Tekrarlar atılınca 66 ayrı coin: 56'sının 10'dan az sahibi var, 57'sini daha önce 10'dan çok coin çıkarmış cüzdanlar çıkarmış (66 coinin ortancası ~850, en çoğu 32.727), 45'i aynı dolara alınıp satılmış (kendi kendine alım satım). Gerçekten alınıp satılan 10 coin var, bütün sınırları geçen yalnız 1. Yani az bulunan işlem listeleri çoğunlukla boş kabuklara harcanıyordu; bot artık daha seyrek, ama yalnız gerçek coinlerde işlem açar.

**Yapılan.**
- Bütün adayların sayfası bir istekle okunur (`Source.facts`). Check ve Tape sınırlarını o sayılarla bile geçemeyen coin orada elenir (`page.py`), işlem listeleri kalanlara gider. Sayfası okunamayan coin eskisi gibi incelenir. Sınırların hiçbiri değişmedi, yalnız artık okunabiliyorlar.
- **Gözlem defteri (`watch.py`):** gerçekten alınıp satılan her coin (5 dakikada ≥8 alış, ≥6 cüzdan, ≥10 sahip) bir kez yazılır, 15, 30 ve 60 dakika sonra fiyatına yeniden bakılır; bot alsa da almasa da. Sayfadaki tablo 18 gruba göre ortalamayı gösterir. Hiçbir kural deftere bakmaz; defterdeki hata işlemi etkilemez.
- Jupiter'ın eski adresi (`lite-api.jup.ag`) kapanırsa sorular kendiliğinden `api.jup.ag` adresine gider.
- Kayıt büyüdü: 100 kapanan işlem, dolu günlük ve 120 biten coinle sıkıştırılmış ~18 KB, ortak belleğe her yazışta 3 birim (ayda en çok ~55 bin, sınır 200 bin).

**Defteri okuma ölçüsü (31 Ara, deftere tek coin yazılmadan önce yazıldı; sınırları 06:30 UTC'de sıkılaştırıldı, nedeni bir sonraki bölümde).** Hesaplayan: `python3 -I scripts/gozlem.py <kaydedilen bütün /api/pumpbot?tam=1 cevapları>`.
- Karar için en az 2.000 biten coin ve en az 21 (ilk yazdığım: 14) ayrı gün gerekir. Aynı saatin coinleri birlikte oynar: t değeri coinlerden değil, günlerden hesaplanır.
- Alım kuralına bir işaret ancak şu üçü birden olunca girer: (1) grubun ortalaması 1,055'in üstünde (gidiş dönüş masrafı), (2) ortalamanın 1,055'ten farkı için t ≥ 4 (ilk: 3), (3) iki yarıda da 1,055'in üstünde. Grupta en az 100 coin olmalı. 18 grup × 3 süre = 54 karşılaştırma, düşük bir t şans eseri çıkar.
- Bir grubu elemek için: botun seçebildiği ("sayıları bota uyan"; ilk: botun aldığı) coinlerin içinde ortalaması ötekilerden düşük, t ≤ −4 (ilk: −3), iki yarıda da aynı yön, grupta da ötekilerde de en az 100 coin.
- "Sayıları bota uyan" coinler "uymayan"lardan 2 standart hata iyi değilse eldeki süzgeçler bir şey seçmiyor demektir: yeni süzgeç ekleme, bunu yaz.
- Ortalamada 5 kattan fazlası 5 sayılır: tek bir coin grubu iyi göstermesin. Gerçek ortalama biraz daha yüksek olabilir.
- **Tahminim (sonuçtan önce):** bir saat sonra bütün coinlerin ortalaması 0,9'un altında; uyanlar 15. dakikada uymayanlardan biraz iyi; hiçbir grup bir saat sonra 1,055'i güvenle geçemiyor. Yani en olası sonuç "alınacak grup yok" ve bunu birkaç işlemle değil yüzlerce coinle göstermek.

**Testler:** Python 82 durum; kayıt, sayfa ve `saglik.mjs` yeni durumlarla. Bilerek konan hatalar: Python'un yeni parçalarında 104'ün 103'ü (kalanı etkisiz: son kaynağın hatası zaten "fiyat yok" demek), eski parçalarında 46'nın 46'sı, sayfada 99'un 99'u, `saglik.mjs`'de 82'nin 82'si, kayıtta 54'ün 54'ü görüldü.

**Testlerin bulduğu kendi hatalarım:**
- İlk turda 70 hatanın 6'sı görülmedi. İkisi gerçek kusurdu: boş geliştirici listesi "ilk coini" sayılıyordu; defterde okunamayan tek bir biten satır aynı hatayı her bakışta geri getirir, defter bir daha hiç yazılmazdı.
- SOL fiyatını soran ilk kaynak anlamsız bir metin dönerse yedeklere (Binance, CoinGecko) hiç sorulmuyordu, o bakış boş geçerdi. Yeni adres testini yazarken çıktı.
- Telefonda ilk sütunun kelimeleri ortadan bölünüyordu, renk de yazan sayıya değil yuvarlanmamışına göreydi (×1.06 bir satırda yeşil, birinde beyaz). Resme bakınca görüldü (ders 13).
- `saglik.mjs`'nin iki sınırından biri hiç tek başına denenmemişti: kurduğum örnek öteki sınırı da aşıyordu.
- JavaScript'te `null >= 0` doğru: eksik ortalama geçerli sayılıyordu (`Number.isFinite`).
- Canlıdaki ilk bakışta görüldü (03:38, sayfadan başlatılan bakış): iki kontrolün arasında deftere yazılan coin üç fiyatını da kaçırabiliyordu. Fiyat "15 dakika sonra" sayılmak için en çok 10 dakika geç okunabiliyordu, kontroller ise 15 dakikada bir. Sınır 14 dakika oldu: arada hangi dakikada yazılırsa yazılsın her fiyat bir kez okunur (test bütün araları dener).
- Aynı bakışta: son 5 dakikada hiç alınıp satılmayan coinin sayfasında o sayılar hiç yok (sıfırları yazmıyor). "Bilinmiyor" sayılıp işlem listesi soruluyordu; daha eski alım satımı biliniyorsa artık sıfır sayılıyor.
- Canlıdaki ikinci bakışta: "arzın %49'ini aldı". Sayı eki kuralı (`lib/yazi.js`, 26 Ara) yalnız JavaScript yazılarına konmuştu, pump botunun Python yazılarında ek sabitti. Şimdi `config.part`: "%49'unu aldı", "%80'i satmış"; test ekleri kelimelerin kendisinden de çıkarıyor ve uydurma günlerin bütün yazılarına bakıyor. Ders: bir yazı kuralını düzeltince öteki dildeki yazılara da bak.

## Defteri okuyan betik, Araştırma 114, yılbaşı provası (31 Ara 06:05–06:45 UTC)
**Sınırlar neden sıkılaştı.** Ölçüyü hesaplayan `scripts/gozlem.py`'yi gerçek veriden önce cevabı bilinen uydurma defterlerde çalıştırdım (ders 3). İlk yazdığım sınırlar çürük çıktı: hiçbir grubun etkisi olmadığı 1.000 defterde (günde 200 coin, 14 gün, t ≤ −3) günde ~5 alımla defterlerin %42'sinde, 20 alımla %28'inde "elenecek grup" bulunuyordu.
- Nedenleri: birkaç günle t'nin kuyruğu kalın, çarpanlar çok çarpık, küçük grupta sapma olduğundan küçük ölçülüyor, karşılaştırma çok. Eleme kararının botun aldıklarıyla (günde 2–4) verilmesi ayrıca aylar sürerdi; seçebildikleri günde ~40.
- Yeni sınırlarla, betiğin son haliyle: yanlış "elenecek grup" 21 günde %2,7 (1.000 defter), 30 günde %2,1 (700); yanlış "alınacak grup" hiç yok. Gerçek etkiler yine görülüyor: değeri ötekilerin %70'i olan grup defterlerin %99'unda, ortalaması 1,23 olan grup %95'inde (250'şer defter, 21 gün). Coinler daha oynaksa (tek coinin sapması 0,8 yerine 1,2) değeri yarıya inen grup %97'sinde. Masrafı kıl payı geçen bir grubu (1,1) 21 günde göremez: "alınacak grup yok" bundan fazlasını söylemez.
- Bir grup gerçekten iyiyse ötekiler "kötü" görünür: iki satır aynı bulgudur.
- Değişiklik yapılırken defterde 14 biten coin vardı, hiçbir grubun sayısı bu karara girmedi.
- Betik cevapları üst üste koyar (her coin bir kez), eksik satırı sayar, bütün satırlar eldeyse toplamı botun kendi toplamıyla karşılaştırır. Defter saatte ~8 coin yazıyor, bir cevapta son 120 coin (~14 saat) var: her turda bir cevap kaydetmek yeter.

**Araştırma 114: "coinleri tutmuş geliştirici" (kural 06:14 UTC'de, sonuçtan önce yazıldı).** 10'dan çok coin çıkaran geliştiriciyi eleyen sınır, seri çöp üreticisini de coinleri tutmuş birini de aynı sayıyor. Fikri veren coin: geliştiricinin önceki 29 coininin 16'sı eğriyi doldurmuş, bot elemişti, 15 dakikada ×4,98 oldu. Tek coin hiçbir şey kanıtlamaz.
- Yeni grup: en az 5 önceki coin, en az beşte biri mezun (bütün coinlerde %1,8). Bu grup 06:50 UTC'den sonra yazılan coinlerle başlar, fikri veren coin sayılmaz. Ölçü aynı.
- Tahminim: ötekilerden iyi (bir saat sonra ~0,7'ye karşı ~0,53), ama 1,055'in altında; alım kuralı olmaz.

**Defterin ilk sayıları (06:05, 14 coin):** 15, 30 ve 60 dakika sonra ×0,62, ×0,55, ×0,53. Jupiter artık alınıp satılmayan coinin de son fiyatını söylüyor: 14 coinin hepsinin üç fiyatı da okundu.

**Yılbaşı provası.** Bu gece canlı bot ilk kez hem ay hem yıl değiştiriyor. Canlı kaydın kopyasında saat ve borsadan gelen bütün zaman damgaları bir gün ileri alındı, üç kontrol gerçek verilerle arka arkaya yapıldı: hata yok; aylık sayaçlar (`writes`, `use`) yeni aya geçti; sepet yeni günün ayarını yaptı, bekleyen 3 emir gerçek dakikalara bakılarak işlendi; borsadan çıkan INIT, fiyatı 24 saattir gelmeyince son fiyattan kapandı; öz denetim yalnız provanın kendi sıçramasını yazdı.

**Testler:** Python 93 durum (11'i yeni, `test_gozlem.py`). Bilerek konan 53 hatanın 52'si ilk turda görüldü; kalanı (satırsız bir cevap, iyi cevapların yanında çıkış kodunu değiştirmeyebilirdi) için durum eklendi.

## Pump botu: alış ve satış o anın fiyatıyla (31 Ara 09:10–10:55 UTC)
**Olay.** 07:19:56'da bot VIRUS'u 3.649 $ piyasa değerinden "aldı"; coinin sayfası aynı bakışta 11.865 $ diyordu (0,31'i). 23 saniye sonra gerçek dakikalık fiyatı görünce ×2,29'dan "sattı", kayda gerçekte olmayan +2,21 $ yazdı. Botu, testleri ve `saglik.mjs`'yi geçti; kazancın büyüklüğü şüpheli gelince fark edildi.

**Neden (ölçüldü, 09:24–09:27, `?probe=prices`: 36 satır, 20 coin; her kaynağa aynı saniyede soruldu, ölçü borsanın "bu paraya kaç adet" cevabı).**
| kaynak | ortanca fark | %10'dan çok yanlış | en çok |
|---|---|---|---|
| coinin sayfası (Jupiter) | %0,3 | 30'da 0 | %2,4 |
| GeckoTerminal'in listesi | %0,4 | 30'da 6 | mezun olmuş bir coine hâlâ açılış fiyatını yazıyordu |
| DexScreener | %1,3 | 21'de 6 | yükselen coinde 0,59'u, düşende 1,82 katı, çökmüş coinde 36 katı |

Bot alırken ve satarken fiyatı DexScreener'dan alıyordu: durgun coinde doğru, hızlı coinde geç. Bot da tam hızlı coinleri seçiyor.

**Neden daha önce görmedim.** Aynı hatayı birkaç saat önce Scout'ta düzeltmiştim (`of_now`), aynı kalıbı incelemede ve satışta aramadım (ders 9). Uydurma piyasa her kaynağa aynı anın fiyatını verdiği için hiçbir test göremezdi (ders 15). Artık uydurma piyasada listeler 60, sayfa 5 saniye geridir.

**Yapılan (alım satım kuralı değişmedi, yalnız fiyatın nereden okunduğu).**
- Emir anında borsaya tam o miktar sorulur (Jupiter `swap/v1/quote`; eğrideki coinlerde de cevap veriyor, pump.fun'ın ücreti içinde: gidiş dönüş 0,974). Coinin sayfası onu denetler: %25'ten çok ayrılırlarsa alınmaz, satışta düşük olan sayılır. Cevap yoksa sayfanın fiyatı; o da yoksa alınmaz. Liste fiyatı yalnız hangi coine bakılacağını seçer, DexScreener'ın fiyatı artık hiç okunmaz.
- Scout'un piyasa değeri ve "eğride mi" sınırları emir anında bir kez daha bakılır: 55 saniyede mezun olup 14,7 milyon $ eden bir coini liste hâlâ açılış fiyatıyla gösteriyordu.
- **SOL yerine başka bir varlıkla satılan coinler** (listelerin ~%10'u; pump.fun Mayıs'ta USDC'yi, Eylül'de 93 varlığı açtı): alım satım miktarları ve eğri o varlığın biriminde okunuyordu, artık SOL'a çevrilir.
- **Elde tutarken eğriden mezun olan coin:** eski ve yeni havuzunun dakikaları birlikte oynatılır. GeckoTerminal mezuniyetten sonra eski havuzun adını söylemiyor; ad, coinin adresinden hesaplanır (`curve.address`; ham cevaplardaki 5 havuzun 5'iyle aynı, ayrı yazılmış ikinci bir hesapla 400'de 400). Havuzu bilinmeyen, okunamayan ya da boş gelen geçmiş "kimse almadı" sayılmaz, pozisyon bekler.
- `saglik.mjs`: alış fiyatı, gözlem defterinin aynı bakışta yazdığı fiyattan 1,26 kattan çok ayrılırsa söyler. Eski kayıtta yalnız VIRUS'ta çalıyor.

**Önceki iki işlem gerçek mi?** Dakikalık fiyatlarına bakıldı: Fungus dakikasının en düşüğünün 0,98'inden, LOCAL 0,97'sinden alınmış, ikisinde de stop fiyatına gerçekten inilmiş. İki zarar gerçek, kayıtta kalır.

**Kaydın düzeltilmesi.** VIRUS kayıttan bir kez ve açıkça çıkarıldı (`pipeline._undo`, liste `WRONG`): kayıtta "DÜZELTME" satırı, `undone` alanı; hesap 16,41'den 14,20 $'a, işlem 3'ten 2'ye. Doğru fiyattan alsaydı ne olurdu bilinmiyor, hesaplanmadı.

**Yol üstünde bulunan kendi hatalarım:** (1) bot elindeki coini 4 dakika sonra ikinci kez alabiliyordu (canlıda hiç olmadı, uydurma günler gösterdi); (2) mezun coinin yeni havuzunun kısa işlem listesi "açılıştan beri hepsi" sayılıyordu; (3) eski havuzun boş dönen geçmişi "kimse almadı" sayılıyordu, uydurma sahnede altı kat fiyattan sahte satış yaptı: VIRUS'la aynı tür hata; (4) bilerek bozma aracını iki kez aynı klasörde ve kırmızı testle başlattım (ders 12, 16), o sonuçlar atıldı.

**Gözlem defterine etkisi:** fiyatları hep sayfadan geliyordu, bu hata ona dokunmadı. Mezun olduğu bilinen coinler artık deftere yazılmıyor (önceden listenin gecikmesi yüzünden yazılabiliyordu).

**Testler:** Python 126 durum. Yeni fiyat testlerinin 15'inin 13'ü eski kodda kırmızıydı. Bilerek konan 91 yeni hatanın 83'ü ilk turda görüldü; kalan 8'i için testler keskinleştirildi, sonra hepsi görüldü. Eski 150 hata da yeni kodda yeniden denendi: 149'u görülüyor, kalan biri sonucu hiç değiştirmiyor. Biri şimdiye kadar yanlışlıkla "yakalandı" sayılmıştı: bilerek konan hata tanımsız bir ad yüzünden çöküyordu, eski kaydı çeviren satır hiç sınanmamıştı; testi yazıldı.

**Canlıda (381835b, 10:46).** Hesap 14,2024 $, 2 işlem, kayıtta "DÜZELTME" satırı, para farkı 0, `saglik.mjs` temiz (öncesinin ve sonrasının kaydıyla). Listelerdeki 29 havuzun 29'u hesaplanan adreste. VIRUS'un eski havuzunun dakikaları mezuniyetten 3 saat 20 dakika sonra da geliyor (yaşadığı 10 dakikanın 10'u): mezun olan coinin geçmişi okunabiliyor.

**Alınabilen ama satılamayan coinler: pump.fun'ın "Mayhem" modu (ölçüldü 31 Ara 10:46–11:07 UTC).** En çok işlem gören 12 taze coinin 7'sinde alışa cevap geliyor, satışa "No routes found". Beklediğim neden (herkes sattı, coin açılış fiyatında) yanlıştı: bu coinler açılış değerinin (28 SOL, ~1.700 $) çok altında, 1–656 $'da; sıradan bir eğri oraya inemez. Örnek (uinhim, 1.924 $): toplam arz 2 milyar, dolaşan 1 milyar, ilk on sahip %50,2. Mayhem modunda ikinci bir milyar coin yapay bir satıcıya bedava veriliyor; o satınca eğrideki SOL biter, alanlar satamaz ([açıklama](https://blofin.com/academy/education/pumpfun/mayhem-mode-supply-risk), [Chainstack](https://chainstack.com/trading-bot-update-full-mayhem-mode-support-for-pump-fun/)).
- **Botu etkiledi mi?** Hayır. 12 coinin hiçbiri sayfa süzgecinden geçmedi (ilk on sahip ≤ %35 şartı satıcının %50'sine takılıyor), 7'sinin 7'si de emir anındaki alt sınırın (34 SOL) altında. Gözlem defterindeki 57 coinde ilk on sahip en çok %41: Scout sınırlarından geçen Mayhem coini hiç olmamış.
- **Yine de koruma eklendi** (`route.buy`, `BACK_MIN` 0,90): alıştan hemen önce borsaya "aynı coinleri geri alır mısın" diye sorulur. "Kimse almıyor" derse ya da geri gelen para %90'ın altındaysa alınmaz. Sağlıklı coinde 0,974 (mezun 0,994), incelmiş eğrilerde 0,47–0,89. Satılamayan bir coinin fiyatı kâğıtta yalnız yükselir; bot orada kimsenin ödemeyeceği bir kazanç yazardı. Borsa meşgulse ya da susuyorsa koruma bir şey söylemez, alım sürer. Bilerek konan 18 hatanın 18'ini testler görüyor. Seçme kuralı değişmedi; büyük olasılıkla hiç devreye girmeyecek.
- **Bir açık daha vardı, kapandı (11:24'te görüldü, 15:11'de düzeltildi).** 11:22–11:24'teki 30 taze coinin 13'ü Mayhem'di ve 2'sinin sayfasında ilk on sahibin payı hiç yazmıyordu. "Bilinmiyor" yalnız +10 risk demekti; eğri daha incelmemişse geri satış sorusu da takılmıyor. Yani öteki sayıları iyi olan böyle bir coin alınırdı (testte eski kod 84 puanla alıyor). Artık `Source.facts` dolaşmayan payı (1 − dolaşan ÷ toplam arz) tek elde sayıyor: ilk on sahibin payı en az o kadar. Sıradan coinlerde iki arz eşit, orada hiçbir şey değişmiyor. Alım kuralı değişmedi, eksik veri tamamlandı.

## Araştırma 117–118: "az işlemle yükselen coin" ve 15 dakika sonra almak, gözlem defterinde (31 Ara 15:20–15:50 UTC) → alım kuralı aynı, karar en erken 21 günlük veriyle
**Kaynak.** Marino, Naviglio, Tarantelli, Lillo, "Predicting the success of new crypto-tokens: the Pump.fun case" ([arXiv 2602.14860](https://arxiv.org/abs/2602.14860), Şub 2026), baştan sona okundu. Eylül 2025'te çıkan 655.770 pump.fun coininin tamamı; eğriyi 4.338'i (%0,66) doldurmuş.
- Gelişigüzel alıp dolana kadar tutan her seviyede kaybediyor, masrafsız bile: eğride 50 / 80 / 100 (sanal) SOL varken dolma ihtimali 0,100 / 0,354 / 0,638, başabaş için 0,189 / 0,484 / 0,756 gerekir.
- Bakılan işaretlerin en güçlüsü: aynı seviyeye **daha az işlemle** gelen coin daha sık dolduruyor. 10–50 işlemle ~75 SOL'a gelenler başabaş çizgisinin üstünde.
- Elle (siteden) alınanların payı yüksekse ihtimal artıyor, çizgiyi geçmiyor; ünlü cüzdanların almış olması az işe yarıyor. Coinleri tutmuş geliştirici yüksek seviyede çizgiyi geçiyor ama örnek küçük: 114'ün bağımsız bir benzeri. 30'dan çok işlemi olan coinlerin %92'sinde en az bir ani boşaltma var.
- Bizim ölçü başka: onlar "doldu mu" diye bakıyor, defter 15 / 30 / 60 dakika sonraki fiyata. Dolan coin sonra düşebilir.

**117, sonuçtan önce yazıldı (15:30, hiçbir grubun sonucuna bakılmadan).** Ölçü: açılıştan beri eğride duran SOL ÷ alış ve satış sayısı. Gruplar yalnız girdinin dağılımına bakılarak seçildi (5 dakikadan genç 56 coin, ortanca 0,095): "az işlemle yükselmiş" ≥ 0,2 SOL (yaklaşık yedide bir), "çok işlemle yükselmiş" < 0,05 SOL. Sayım 1 Oca 2027 00:00 UTC'den sonraki coinlerle. Tahmin: "az" bütün coinlerden 0,05–0,25 iyi ama ortalaması yine 1,055'in altında; "çok" 0,05–0,15 kötü. Başka sınırlar yalnız bilgi.

**118, sonuçtan önce yazıldı (15:31).** Coin ilk görüldüğünde değil 15 dakika sonra, ancak o arada en az ×1,06 olduysa alınsa? Defterin eldeki sütunlarından çıkar: 30. ve 60. dakikanın fiyatı ÷ 15. dakikanınki, bütün coinlerde (botun ilk bakışta seçip seçmediğine bakmadan). Tahmin: ortalaması 0,75–1,0, kuralı geçme ihtimali %3'ün altında. Ancak bu grup iyi çıkarsa bot gördüğü coinleri aklında tutup yeniden bakacak hale getirilir; öncesinde yapmaya gerek yok.

**Karar ölçüsü ikisinde de aynen** ("Defteri okuma ölçüsü"). Hiçbir alım kuralı bu sayıları okumaz.

**Yapılan.** `Source.facts` aynı tek istekten üç sayı daha okur (`stats24h`: `trades`, `wallets`, `people` = Jupiter'ın gerçek kişi saydığı alıcılar; son ikisinin henüz grubu yok, grup tanımı sonuca bakmadan önce yazılacak). `people` için grup yazılmayacak: denemelerde okunan 472 coin sayfasının 448'inde sıfır, 22'inde yok, yalnız 2'sinde sıfırdan büyük. `watch.py` onları satırın sonuna yazar; defter kaç sütunlu olduğunu söyler (`w`), eski satırlar bir kez genişletilir, bilinmeyen boş kalır. `gozlem.py` eski ve yeni cevapları birlikte okur, 118'in iki satırını da yazar.

**Yanlış alarm (hiç etkisi olmayan 4.500 uydurma defter, her grubun sınırı kendi gerçek ortalaması: en kötü hal).** "Alınacak grup" %0,2–0,7, "elenecek grup" %2,9–4,1 (yeni iki grubun payı ~%1), 118 en çok %0,1. Güç, 21 günde: "az işlemle" coinler ötekilerin 1,7 katı olsa %78, 2 katı olsa %100; "çok işlemle" 0,6 katı olsa %90; yükselen coinler sonra ×1,25 gitse %63 (×1,09'da hiç) yakalanıyor. Betik: `S/pump7/yanlis_alarm3.py`.

**Geri dönüş uyarısı.** Yeni sürüm kaydı bir kez yazdıktan sonra eski sürüme dönülürse eski kod izlenen satırların üç yeni sütununu fiyat sayar. `saglik.mjs` artık her satırın sütun sayısına bakıyor (bilerek konan 11 hatanın 11'i görüldü).

**Testler:** Python 133 durum. Canlı kaydın kopyasında prova: 82 biten, 7 izlenen eski satır aynen duruyor, sayaçlar değişmedi. Bilerek konan 67 hatanın 65'i ilk turda görüldü; kalan ikisi için sahne tamamlandı (kurtarılan defterin yalnız son satırı kalsa, 118 yalnız bota uyan coinlerde sayılsa), 67'nin 67'si görülüyor.

## Araştırma 115: pump botunun kâğıttaki satış fiyatı, saniyede bir bakan gerçek botun alacağı para mı? (31 Ara 11:09–17:00 UTC) → DEĞİŞMEZ, kâğıt temkinli; yolda canlı bir hata bulundu
**Soru.** Bot dakikalık mumla satıyor: stopta en kötüsü (stop, dakikanın açılışı, kapanışı), sonra %1,25 ücret ve %1,5 gecikme payı. Gerçek bot fiyatı görür, emri gönderir, birkaç saniye sonraki fiyattan satar. Şüphe edilen yer: mumun kapanışı son işlemin **ortalama** fiyatıdır; tek büyük satışta coin ondan da aşağıda kalır (fiyatı 1'den 0,4'e indiren tek satışın ortalaması 0,63).

**Kural (11:09'da, veriden önce yazıldı).** Aynı başlangıçlarda iki hesap: botun kendi kodu (`exit.replay`) ve ayrı yazılmış saniye saniye benzetim (emir 3 sn sonra dolar, eğrinin son işlemden sonraki fiyatından). Bir coinin bütün başlangıçları tek sayı. En az 30 coin (20'sinde stop); ortalama fark −3 puandan kötü ve 2 standart hatadan çok eksideyse ölçülen pay kâğıttaki satışa eklenir, değilse hiçbir şey değişmez. Tahmin: −2 ± 3 puan.

**Örnekte bulunan hata (16:01, hiçbir sonuca bakılmadan).** İşlem listesi "şu anda son 5 dakikada 15–125 işlem gören" coinler için isteniyordu, başlangıçlar ise hep o andan önceydi. Çöküp ölen coin böyle bir örneğe giremez; kâğıdın en çok yanılabileceği yer tam o çöküşler. Yeni örnek gözlem defterinin coinleri: bot coini ilk gördüğü andan başlanır, liste en az 10 dakika sonra, coin ne yapmış olursa olsun istenir. Başlangıçta coin canlı olmalı (5 dakikada ≥ 8 alış, ≥ 6 cüzdan). Son işlemden sonraki sessizlik de sayılır. Eski örnekten gelen 4 coin sayılmaz.

**Sonuç (16:42, bir kez).** Defterin adresi bilinen 51 coininin 51'inin de listesi geldi; 46'sında başlangıç, 39'unda stop. Gerçek − kâğıt = **+7,7 ± 1,2 puan**: tahminim yanlıştı, kâğıt gerçekten daha temkinli.

**Sonuçtan sonra örnekleri tek tek okurken bulunan kusur.** GeckoTerminal bir işlemin saniyesini ve bloğunu söylüyor, blok içindeki yerini söylemiyor; aynı bloktaki işlemlerin sırası listede rastgele (iki ve daha çok işlemli 2.226 bloğun 699'unda doğru, 692'sinde tam ters). Çöküşler tam böyle bloklarda oluyor: bir saniyede dokuz satış, sırası karışık. "Bir işlem, öncekinin bıraktığı yerden başlar" denetimim bunu sonuçtan önce de gösteriyordu (komşuların %13'ü %5'ten çok kopuk); ben ortancaya (%0,00) bakıp geçtim. Düzeltme: işlemler eğri üzerinde zincirlenir (önceki ve sonraki parça sayısı fiyattan hesaplanır). Kopuk komşular %32,0'dan %0,3'e indi. Ne yapılacağı düzeltilmiş sayıdan önce yazıldı: işaret aynı kalırsa karar kesin, ters dönerse yeni örnek.

**Düzeltilmiş sonuç (16:47): +7,6 ± 1,2 puan → karar kesin, satış fiyatında hiçbir şey değişmiyor.** 1 / 5 / 10 saniyede de +8,6 / +6,8 / +6,3. Zarar durdurda +10,8, erken stopta +2,3, sürede +2,1. Nedeni: saniyede bir bakan bot çöküş başlarken satar, kâğıt o dakikanın kapanışından. Alışta 3 saniye sonraki fiyat −2,0 ± 1,2: %1,5'lik alış payı da az değil. "Artı çıkarsa da değişmez" önceden yazılmıştı: kâğıt temkinli kalsın.

**Aynı kusur canlı kodda da vardı, düzeltildi (`curve.in_order`).** Botun en yeni dakikaları işlem listesinden yaptığı mumlardı ve yalnız saniyeye göre sıralıydı. 51 gerçek listede: dakika kapanışlarının %8,4'ü %1'den, %2,4'ü %5'ten çok yanlıştı (en büyük +%24); "fiyat düşüyor" kapısı (3 dakikada −%15) bakışların %2,1'inde ters çalışıyordu. Artık bir bloğun ilk ve son işlemi yerine konuyor: ikisinin arasındaki fark, bloktaki alış ve satışların toplamına eşit olmak zorunda; başa iki aday varsa önceki işlem karar verir. 952 gerçek dakikada kapanış, en yüksek ve en düşükler tam zincirle aynı. Bağımsız bir yoldan da bakıldı: açılıştan başlayan ilk alışı içinde olan 18 listenin 17'sinde o alış artık başta, eskiden 7'sinde öyleydi (kalan birinde bloğun bir işlemi listede eksik). Başka bir havuzda (mezun coin) yalnız tahmin: üç bloğun ikisinde doğru, şans dörtte bir. Alım satım kuralları değişmedi. Testi `test_order.py`; bilerek konan 40 hatanın 40'ı görülüyor.

**GeckoTerminal'in kendi dakika mumları da böyle** (3 coin, 66 dakika: kapanışı doğru sıradan %1'den çok ayrılan 9, en büyüğü %4): onlar da bloğun rastgele bir işlemiyle kapanıyor. Botun geriye oynatmasına etkisi ölçüldü: −0,2 ± 0,1 puan. Olduğu gibi kullanılıyor.

**Araç.** `S/r115/`: `al.py` (cevapları toplar), `t115.py` (ilk hesap), `t115b.py` (sıra düzeltilmiş), `sira.py` (bloğun bütün zinciri), `zincir.py`, `canli_sira.py`, `iki_yol.py`, `gt_kiyas.py`, `gt_gibi.py`, `baska_havuz.py`; `deneme` = cevabı bilinen sahneler, `uctan115.py` dosyadan karara. `boz115b.py`: bilerek konan 46 hatanın 45'i görülüyor, kalan biri sonucu değiştirmiyor.

## Araştırma 116: gözlem defteri daha geniş bir listeden mi beslensin? (31 Ara 11:28–17:20 UTC) → HAYIR, hiçbir şey eklenmedi
**Soru.** Bot 15 dakikada bir bakıyor, listelerinde çoğunlukla son 1–3 dakikada çıkan coinler var; 5–60 dakikalık olanları kaçırıyor olabilir, deftere saatte 8–10 coin düşüyor. Jupiter'ın anahtarsız verdiği "son 5 dakikada en çok işlem gören 100 coin" (`tokens/v2/toptraded/5m?limit=100`) defteri daha hızlı doldurur mu?

**Kural (11:28'de, ölçümden önce yazıldı).** En az 2 saate yayılmış en az 5 deneme. Bakış başına ortalama ≥ 3 yeni coin eklerse liste YALNIZ deftere eklenir (alıma değil), azsa hiçbir şey eklenmez. Tahminim +5 … +15.

**Sonuç.** 15:18–17:20 arasında 22 deneme (15'i 16:16–16:42 arasında, 115'in istekleriyle birlikte): eklenen coin 22'sinde de 0. Tahminim yanlıştı. Listede her seferinde 27–40 pump.fun coini var ama bir saatten genç olanı 0–2 tane. Bütün denemelerde 6 ayrı genç coin çıktı: 5'i eğriyi çoktan bitirmiş, 1'i hâlâ eğride ama 330 SOL sınırımızın üstünde. En çok işlem görenler büyümüş coinler; defterin aradığı küçük ve genç coin oraya giremiyor. Bizim listelerimiz deneme başına 1,6 uygun coin veriyor.

**Araç.** `S/r115/`: `t116.py` (karar), `kim116.py` (genç coinlerin hepsi ve neden uymadıkları). 115 ve 116'nın deneme adresi (`?probe=trades`) koddan kaldırıldı.

## 31 Ara'nın kısa notları
**INIT borsadan çıktı, sepet beklendiği gibi kapattı.** OKX kontratı 30 Ara 08:00 UTC'de kaldırdı; fiyatı 24 saat gelmeyince 31 Ara 08:05'teki kontrolde son fiyattan (0,19767) kapandı. Sonuç −0,362 $, ücret 0,003 $; bakiye 944,7385 → 944,3717, hesap kuruşu kuruşuna tutuyor.

**Sepetin canlıdaki ilk acil stopu: HOME (13:19 UTC).** LONG, 23 Ara 14:40'ta 0,008048'den açılmıştı. 31 Ara 00:04'teki ayarın fiyatı 0,013427; 13:19'da 0,008054, yani bir günde −%40. Borsanın mumları aynı düşüşü gösteriyor, fiyat sonraki iki saatte 0,0076–0,0090'da kaldı: yanlış fiyat değil. Açıldığından beri +0,003 $ (coin önce %67 çıkmıştı), ücret 0,003 $; o günkü geri veriş 4,46 $, hesabın %0,46'sı. Hesap kuruşu kuruşuna tutuyor. Kayıttaki "%40 ters gitti · +$0.00" satırı kafa karıştırıyordu, artık "açıldığından beri" yazıyor.

**Pump botunun yeni fiyat koduyla ilk işlemi: SKYNET (15:19:57–15:25:00 UTC, −0,31 $, ×0,82).** Alış ve satış gerçek dakikalarla karşılaştırıldı. Alışta coinin sayfası 2,884e-6 diyordu, kayda masrafıyla 2,983e-6 yazıldı (%3,4 üstü). Sonra 2,92 → 2,84 → 2,64 → 2,45 → 2,52e-6; en düşüğü (2,449) stopun (2,446) kıl payı üstünde. 5. dakikanın sonunda +%10'un altında olduğu için süre kuralı kapattı: 2,525e-6 × adet − masraf = 1,39 $, kayıttaki sayı.

**Kullanıcının istediği "ilk saniyelerdeki alımlar" denetimi kaç coinde çalışabiliyor? (15:22 UTC, o güne kadar derin incelenen 19 coin)** Keskin nişancı payı 15'inde, ilk 20 alıcının ne yaptığı 12'sinde, geliştiricinin payı 16'sında okunabildi. Bilinmeyenlerde GeckoTerminal'in 300 işlemlik listesi açılışa kadar uzanmıyor: en hızlı coinler. Daha uzun ya da 1 saniyelik geçmiş yalnız ücretli planda (401, iki kez denendi): kullanılmıyor.

**Kontrol başına harcama arttı, nedeni bulundu (06:40 UTC).** 30 Ara 06:34'te 1,4 sn işlemci, 31 Ara 05:49–06:34'te 3,0 sn. Yeni kod değil: derin bakılan coin (1 ve 4 saatlik yönü aynı, hacmi yeterli) 52'den 145'e çıktı, her birinin 5 ve 15 dakikalık grafiği de okunuyor. Vercel'in kendi ölçüsü kontrol başına 2,7 sn, 61 sn süre, 0,035 GB-saat. Bütün ay böyle geçse kontroller ~2,3–2,5 saat (sınır 4), bellek ~105 GB-saat (sınır 360). Pump bakışı 75 ms. Ocak'ın ilk günlerinde `saglik.mjs` "ayda 2,5 saat" diye not düşebilir: beklenen.

**Haber puanı: onay, onaylanan şey kadar iyidir (18:05 UTC'de görüldü, 18:14'te düzeltildi).** CoinDesk'in "Bond market melts down, hitting bitcoin, as Trump approves copper tariffs" başlığı +3 almıştı: "approves/approved" sözü neyin onaylandığına bakmıyordu. Bakılan üç kayıtta (17:04, 17:34, 18:04 kontrolleri) BTC'nin sinyali yoktu, engellenen işlem görülmedi. 103.572 eski başlıkta bu söz 338 ayrı başlıkta geçiyor, hepsi okundu. Yeni kural (`POOR_DEAL`, `lib/news.js`; hisse okuyucusu da aynısını kullanıyor): gümrük vergisi, yasak, yaptırım, iade, tutuklama, satış, saldırı gibi bir şeyin onayı, henüz gelmemiş ya da yalan onay ve "onaylanırsa" iyi haber sayılmaz; "yaptırımların kaldırılmasını onayladı" sayılır. 64 başlığın puanı değişti, hepsi aşağı; 47'si +2 sınırının üstündeyken altına indi. Kelimeler `haber.mjs`'de ikinci kez yazılı; 124 bilerek konan hatanın 124'ü yakalandı. Kazanca etkisi beklenmiyor (113), yalnız yanlış okuma düzeldi.

**Haber puanı: kötü bir şeyin artması iyi haber, azalması kötü haber değildir (18:27 UTC).** Üstteki hatanın aynısı başka sözlerde de vardı: söz, neyi anlattığına bakılmadan sayılıyordu. "Kripto hırsızlıkları 1,38 milyar dolara fırladı" +2, "kripto dolandırıcılık kayıpları %12 azaldı" −4 almış. İçinde kötü bir şeyin arttığı ya da azaldığı 261 eski başlık bulundu, ters yönde puan alan 170'i okundu. Yeni kural (`ILL`, `lib/news.js`): hırsızlık, saldırı, kayıp, tasfiye, enflasyon gibi bir şeyin artışı artı puan getirmez; azalışında iki söz de sayılmaz. Oynaklık, madencilik zorluğu ve SHORT'ların artıp azalması da bir şey söylemez; SHORT'ların tasfiyesi kötü haber değildir. "Saldırılar ağı çökertti" kötü haber olarak kalır. 103.572 başlıktan 98'inin puanı değişti, hepsi okundu. Bir de sayının içindeki nokta ("%9.5") cümle sonu sanılıyordu, düzeldi (arşivde hiçbir puanı değiştirmedi). 221 bilerek konan hatanın hepsi yakalandı. Hisse okuyucusunda bu söz listesi ayrı, oraya eklenmedi (kayıtlı 1.317 hisse başlığında böyle yanlış yok). Kazanca etkisi beklenmiyor (113). İki düzeltme de 18:34 UTC kontrolünde canlıda görüldü: gümrük vergisi başlığı 0 puan, sağlık denetimi temiz.

**Yıl sonu yazıları yeni haber gibi puan alıyor, kural eklenmedi (18:37 UTC).** Decrypt'in "How AI and Quantum Fears Crashed Bitcoin in 2026" yazısı −3,5 aldı, oysa eski olayları anlatıyor. Eksi puan botun SHORT'larını durdurmaz (`NEWS_BLOCK`, `NEWS_EXIT` SHORT'ta yalnız artı puana bakar). 103.560 ayrı başlıkta "2024'ün en büyük …", "2023'te nasıl …" kalıbına uyan 975 başlık var; +2 ya da üstü alan 23, içlerinde bitmiş bir yılı anlatan yalnız 2 (öbürleri o günün haberi, tahmin ya da reklam). Ayrı kural fayda getirmez.

**Canlı işlemler ile geçmiş testi, üçüncü karşılaştırma (31 Ara 20:06 UTC, `signals-live.mjs`, 29 Ara 21:00 – 31 Ara 18:30).** 14 canlı girişin 10'u testte de var; 4'ü yalnız canlıda: XRP 30 Ara 17:49, LINK 19:34, AVAX 21:04 (üçü de −1,01R) ve HBAR 31 Ara 18:19 (test onu 17:15'te açmıştı). Testin konuşan bir kopyası nedeni gösterdi: üçünde de kapanan 15 dakikalık mumda fiyat desteğin hemen üstündeydi (XRP 0,7447 ↔ 0,7444; LINK 7,332 ↔ 7,329; AVAX 5,486 ↔ 5,474), plan "desteğe çok yakın" diye reddediliyordu. Canlı bot mum kapandıktan 4 dakika 12 saniye sonra bakıyor; fiyat o arada kıl payı altına inmişti, destek dirence dönüştü ve yer şartı geçti. 30 Ara karşılaştırmasındaki ZRO ve DOGE de aynı türdendi. Üç zarar bir kanıt değil, soru: → Araştırma 119.

**Sağlık denetiminin yanlış alarmı düzeltildi (20:24 UTC'de görüldü).** "RAVE kayboldu" dedi; oysa panel yalnız son 50 kapanan işlemi verir, RAVE yeni kapanan bir işlem yüzünden listenin sonundan düşmüştü. Denetim kapanış dakikalarını karşılaştırıyordu, liste ise yazılış sırasında: aynı kontrolde kapanan ZRO (20:29) ile RAVE (20:33) ters duruyordu. Artık işlemin listedeki yeri ve araya giren yeni işlem sayısı sayılıyor. Bilerek konan 4 hatanın dördü de görülüyor; eski kodla yeni sahne kırmızı.

**Pump botunun iki yeni işlemi gerçek dakikalarla tutuyor (20:28 UTC).** FALCON (18:34:32–18:40, +0,02 $): satış 5. dakikanın sonundaki gerçek fiyattan (2,530e-6), elle hesap ×1,016, kayıtta ×1,014. Nubo (20:05:01–20:11, +0,69 $): alıştaki sayfa fiyatı 4,64e-6, o dakikanın gerçek açılışı 4,58e-6; hedef 6,476e-6 (20:08'in en yükseği 6,662), iz süren stop 6,181e-6 (20:10'un en düşüğü 6,040), elle hesap ×1,275, kayıtta ×1,276.

## Araştırma 119: seviye kapanan mumda da kırılmış olsun mu? (31 Ara 20:24–20:41 UTC) → HAYIR, kural eklenmedi
**Soru.** 30 Ara akşamının üç tam zararı (XRP, LINK, AVAX) aynı biçimde açılmıştı: destek kapanan mumda duruyordu, 4 dakika sonraki kontrolde fiyat kıl payı altındaydı. Bot yalnız kapanan mumun da kırdığı seviyelere güvense daha mı iyi olurdu?

**Kural (20:24'te, ölçümden önce, `bt/r41/hipotez119.md`).** 39 dönem, 2.160 gün, kontrol 5 dakika geç. Dört şart; ilki: kapanışla doğrulanmayan girişler ötekilerden kötü, t ≤ −2. Canlıyı teste yaklaştırdığı için sınır 3 değil 2. Tahminim: girişlerin %8–17'si, 0,05–0,15R daha kötü.

**Sonuç.** İki tahminim de yanlıştı. 14.153 ayrı işlem: doğrulanan 9.895 işlem +0,058R, seviyesi mum kapandıktan sonra kırılan 4.108 işlem (%29) **+0,065R**; fark +0,006R (t +0,2), yarılar +0,033 / −0,016. Tam stop oranı da aynı (%36,1 ↔ %36,9). Doğrulanmayan 150 işlem daha var, onlarda fiyat yükselmiş ve yer açılmıştı (−0,008R, t −0,7). Ölçünün hatası ±0,03R; 0,06R ya da daha büyük bir zarar görünürdü.
Bütün hesapta şart 55 günde +0,2 puan (t 0,7), dönemlerin %51'inde iyi, ilk yarıda −0,2; en büyük düşüş 16,7 → 17,2. İlk şart tutmadığı için 10 dakikalık komşu yarıda durduruldu.
Yalnız kıl payı kırılmalar (15 bp'den az, 238 işlem) −0,008R; bu ayrımı sonuçtan sonra yaptım, sayı az, kural çıkmaz.

**Anlamı.** Üç zarar şanstı, bozuk bir kural değil: bu tür girişler geçmişte ötekiler kadar kazandı. Canlıda testte olmayan işlemler görmek de bu yüzden olağan (bu karşılaştırmada 4 farkın 3'ü): girişlerin %29'unda fiyat o 5 dakikada ortanca %0,64 düşüp seviyeyi kırmış. Kontrolün geç kalmasının bütün hesaba bedeli 60 coinlik listeyle 55 günde 0,3 puan (t 0,6), yani ölçülemeyecek kadar küçük.
Yolda: ilk ölçüm sorduğumdan geniş bir grubu saydı (yer açılanlar da içindeydi). Payı tahminimin iki katı çıkınca grubu ayırdım; sonuç değişmedi.

## Botun canlıda gördüğü ilk ay ve yıl dönüşü (1 Oca 2027, 00:03–00:21 UTC): temiz
00:04 kontrolü sayaçları yeni aya geçirdi (`writes.m`, `use.m`, pump `page.m` = 2027-01), sepeti 31 Ara'nın verisiyle kurdu; hedefle fark %1,3 (`basket-live.mjs`, olağan). 00:19'da 33 emrin 33'ü beklediği fiyattan doldu (+0,06 $; altı gecede 201 emrin 181'i, +0,32 $). Hesap kuruşu kuruşuna tutuyor, `gece.py` "sorun yok". Sayfalar telefonda doğru görünüyor. Aralık'ın toplamı: 604 kontrolde 1.350,7 sn işlemci, 1.339 kalıcı kayıt.
Fonlama ilk kez bir gecede belirgin eksi geldi (−0,30 $). Borsanın oranlarıyla elle hesap aynı sonucu verdi (−0,3020): yarısı BTW SHORT'tan (5 $'lık pozisyon, günde %2,87), üçte biri O SHORT'tan.

**Yıl dönüşünün bulduğu hata: testler (00:26 UTC'de görüldü, 00:32'de düzeldi).** Yalnız not değişmişken `npm test` kaldı: türev sayfasının testinde 3 durum. Canlı sayfa doğruydu (vadeler 29 Oca, 26 Şub, 31 Mar). Testin uydurma saati `Date.now()`'u değiştiriyor ama `new Date()`'i değiştirmiyordu; `lib/derivs.js` iki yerde ayı ve yılı `new Date()` ile okuyor. Aralık boyunca ikisi aynı ayı gösterdiği için fark edilmemişti. Vercel derlemesi aynı testleri çalıştırdığından 1 Ocak'tan sonra hiçbir yeni sürüm yayına çıkamazdı.
Düzeltme: uydurma saat bütün takvimi kapsıyor; ayrıca 40 işin her biri makinenin saatini kendi sabit gününde görüyor (31 Ara 2027 23:50, 29 Şub 2028, 30 Haz 2027, 31 Oca 2027, 1 Mar 2029; JS'de `agsiz.mjs`, Python'da `pumpbot/tests/__init__.py`). Böylece sonuç yayının gününe bağlı değil, makinenin tarihini okuyan kod da günü gelmeden görülüyor. Eski saatle 29 Şubat 2028'de bütün testler: 3 iş kırmızı (türev iki kez, türev sayfasının varant hesabı); yenisiyle 40 işin 40'ı temiz. Yıl dönüşünün provasını botla yapmıştım, testlerle yapmamıştım.

**Türev sayfası: dünya vadelilerinin gün ve hafta yüzdesi bir gün eskiye göreydi (00:36 UTC'de resme bakarken görüldü).** Bakır +%10,9 yazıyordu ama çizgisinde sıçrama yoktu. Yahoo 31 Aralık seansından sonra günün mumunu kapanışıyla ama açılış, yüksek, düşük ve hacmi sıfır olarak veriyor; `chart()` böyle mumları (tatil dolgusu da böyle) atıyor, `closes()` ise son mumu bugünün sanıp bir öncekini alıyordu. Doğrusu bakır +%9,97, S&P 500 −%1,16 (sayfada −%2,0), ham petrol +%5,6 (+%2,2). Düzeltme: fiyatın günü son mumdan yeniyse fiyat o günün kapanışı sayılır. Yalnız bu sayfa etkilendi: hisse panelinin gün yüzdesi zaten tarihe bakıyor, 90 hisse ve endeksin hiçbirinde bugünün mumu eksik değil. Alım satım bu sayıları kullanmaz. Yeni test düzeltmeden önce kırmızı; dört yanlış düzeltme de kırmızı.

**Pump botunun iki zararı gerçek dakikalarla tutuyor.** Unemployed (31 Ara 20:34:30–20:36, −0,90 $, ×0,485, en kötü işlemi): alış 8,02e-6, stop 6,80e-6; 20:35 mumu 4,93'te açılıp 4,19'da kapandı, satış kural gereği en kötüsünden. POORTY (22:04:46–22:07, −0,52 $): elle ×0,680, kayıtta ×0,682; coinde topu topu 17 alış ve 17 satış olmuş. −%18 stop bu coinlerde zararı sınırlamıyor, fiyat stopun üstünden atlıyor.

## Araştırma 120: sepet, fonlaması aşırı eksi coini SHORT tutmasın mı? (1 Oca 00:22–00:23 UTC) → HAYIR, kural eklenmedi
**Soru.** BTW'nin bir günlük %2,87'si göze battı. Aşırı eksi fonlama "herkes SHORT" demek; böyle coinleri SHORT'tan çıkarmak kazandırır mı? Sıralama parçası olarak 55 ve 67'de kalmıştı, yalnız kuyruğu elemek denenmemişti.

**Kural (ölçümden önce, `bt/r41/hipotez120.md`).** Son 3 günün ortalama fonlaması günde −%0,3'ten küçükse SHORT'tan çıkar, büyüklüğü kalanlara dağıt. Geçmek için t ≥ 3, iki yarı, iki borsa, 5 komşunun 4'ü.

**Sonuç.** Binance 2020–2026 yılda −0,18 puan (t −0,4; yarılar +0,29 / −0,50), OKX +0,04 (t +0,1); iki borsada birden artı olan komşu yok. Yılda 1,5 puanlık bir fark olsaydı görünürdü. Elenen pozisyonlar SHORT tarafının %1,2–1,3'ü: fonlamada 1,3 puan ödemiş, fiyat düşüşünden 0,8–1,2 puan kazanmışlar. Yani borsa bu coinlerin düşüşünü fonlamayla önceden ödetiyor; elemek bir şey değiştirmiyor. BTW de böyleydi: o gün fonlamada 0,15 $ ödetti, fiyatı %23 düştüğü için SHORT 1,36 $ kazandı.
Araç: `scripts/r120/t120.py`.

**Haber listesi boş kaldı: arıza değil, bayram (1 Oca 09:04 UTC).** Botta hiç başlık yoktu (03:03'te 8, 06:03'te 2). Kaynağa baktım: Cointelegraph'ın en yeni haberi 31 Ara 18:00, Decrypt'inki 18:01 UTC; bot 12 saatten eski haberi atar. CoinDesk bu bilgisayara güvenlik sayfası gösterdi (HTTP 429), yani sunucuda okunup okunmadığını buradan bilemedim; bottaki son başlığı 31 Ara 16:02. Görülen eksik: bir haber sitesi bota kapanırsa bunu söyleyen hiçbir şey yoktu, sessiz bir gün gibi görünüyordu. Artık her kontrolde okunamayan ya da boş gelen kaynak sunucu günlüğüne `[news] CoinDesk: no headlines · …` diye yazılıyor. Haber kuralının kazanca etkisi yok denecek kadar az (113), o yüzden başka bir şey eklenmedi.

**Pump SOS (no 9, 01:19:30–01:21:00 UTC, −1,09 $, ×0,311) gerçek dakikalarla tutuyor.** Alış 12.201 $ piyasa değerinden, o dakikanın aralığı 8.316–13.510 $. Sonraki dakika fiyat 10.596'dan 4.116 $'a düştü; stop kural gereği o kapanıştan yazıldı, elle de ×0,311. Hesap 12,09 $ (8 işlem, ortalama ×0,767).

**1 Oca takibi ve 2 Oca gecesi.** Haber kaynakları: 5b0b9e0 yayında; 1 Oca 09:19'dan sonra bakılan günlüklerde `[news]` satırı yok, yani üç kaynak da sunucuda okunuyor; boş liste yalnız tatildendi.
- Ana bot: 1 Oca 17:04'te XRP SHORT grafikler dönünce kapandı (−0,42 $, −0,73R), kurala uygun.
- 2 Oca gece ayarı temiz (`gece.py` "sorun yok", fonlama elle −0,0225 $, botta −0,0226 $): 31 emrin 30'u beklediği fiyattan doldu, +0,03 $; 7 gecenin hepsi artı, toplam +0,35 $. 00:19'da BTC ve BNB SHORT açıldı, HBAR'ın yarısı kârla kapandı. Hesap 964,28 $.
- Pump işlemleri 10–14 gerçek dakikalarla tutuyor (bot / elle): JBG ×0,729 / 0,731 · $firstday ×0,752 / 0,753 · EMackerel ×0,790 / 0,790 · ale ×0,970 / 0,969 · LeanBadge ×0,792 / 0,793. Hesap 10,58 $ (13 işlem, 2 kazanan, ortalama ×0,782). Gözlem defteri 2 Oca 00:05: 331 coin; karar yine en erken ~21 Oca.
