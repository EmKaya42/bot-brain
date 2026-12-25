# bot-brain: proje hafızası

Claude Code bu dosyayı her oturumun başında kendiliğinden okur. Ayrıntılı geçmiş ve kararlar `NOTLAR.md`'de (araştırmalar numarayla), geçmiş veri testlerinin verisi ve komutları `ARASTIRMA.md`'de. Yeni bir karar veya ders olunca `NOTLAR.md`'ye tarihli bölüm ekle, bu dosyada sadece özeti güncel tut.

## Ne bu
- Sanal parayla (paper) çalışan kripto vadeli işlem botu. **Gerçek emir yok, hiçbir zaman.** Başlangıç bakiyesi 1.000 $.
- Arayüz Türkçe: https://bot-brain-ruby.vercel.app · `/` ana panel (pozisyon kartında "Grafikte gör": mum grafiği + giriş/stop/hedef çizgileri; `public/vendor/lightweight-charts`, sadece açılınca yüklenir; mumlar tarayıcıdan OKX'ten, olmazsa `api/candles`) · `/lab.html` deneme laboratuvarı · `/borsa.html` hisse paneli · `/turev.html` opsiyon/vadeli paneli (Defter sekmesi: OKX BTC/ETH opsiyonlarıyla sanal defterler ic15, ic25, yon) · `/pump.html` pump.fun meme coin botu (sanal 15 $, Python `pumpbot/` + `api/pump.py`, durum tarayıcıda, sadece panel açıkken çalışır; ayrıntı `pumpbot/README.md`).
- Kullanıcı Samsung S25 Ultra'dan bakıyor: sayfalar telefonda düzgün görünmeli.

## Kullanıcının kuralları
- Sadece sanal işlem. Canlı emir gönderen eklenti (Trade It, NinjaTrader, MetaTrader, Alpaca live, Binance/OKX emir) kurma; API anahtarı, şifre veya hesap bilgisi isteme; ücretli hosted sürümleri ekleme. Başka projelerden sadece fikir al, kodu kendin yaz.
- Sürekli rapor verme; kullanıcı sorunca ayrıntılı rapor ver. Takip ve geliştirmeyi sessizce yap.
- Değişiklik için izin verdi ("sormana gerek yok"); yine de önce laboratuvarda dene, ana bota sadece kanıtlanınca ekle.
- Günlük kayıp sınırı istemiyor (23 Ara; ayar 25 Ara'da koddan da silindi). İstediği: zararlardan ders çıkarmak, yeni şeyler öğrenmek, kâr. Bot durmasın (23 Ara: "İşlem yapsın … profesyonel bir şekilde beni kar a geçireceksin"): 24 saatlik koruma kaldı ama durdurmuyor, yarım büyüklükte devam ediyor. Bu konuyu yeniden sorma.
- 24 Ara: "Ben senin de öğrenmeni istiyorum, hatalar yapabiliyorsun hala, kusursuz çalışmanı istiyorum." Araştırma için zaman sınırı yok. Aşağıdaki ders listesi bunun için: her işte uygula, yeni bir hata yapınca ekle.
- 25 Ara: "En önemlisi şuan kripto kısmı." Sıra seçmek gerekince önce ana bot, sepet ve laboratuvar; sonra opsiyon ve hisse.
- Yanıtlar Türkçe, sade dille.

## Hatalarımdan dersler (her işte uygula; olaylar NOTLAR.md "Hata avı", 24 Ara)
**Veri ve araştırma**
1. Kuralı, tahmini ve geçme şartını sonuçtan önce yaz. Az işlemden kural çıkarma (tek kayıptan çıkan kurallar kârı düşürmüştü).
2. O anda bilinmeyen hiçbir şeyi kullanma: dönem içinde sıralamak ya da üçe bölmek geleceği görmektir (Araştırma 47).
3. Bulduğun işareti ikinci borsada da ara, tek borsada t 3.9 bile yetmez (59). Sıra ilişkisine (IC) değil portföyün parasına bak (69, 70). Araştırma kodunu gerçek veriden önce cevabı bilinen uydurma veride çalıştır (77, 82). Her takvim gününü bir kez say: 43 dönem çakışıyor, çakışan günler çoğunlukla kazanılan çöküşler (80).
4. İki şeyi ayıran sınırı yanlış örneklerde de ölç: ayrı coinler de birlikte oynuyor (15 dakikalık hareketlerin ilişkisi ortanca 0,41), "aynı coin mi" sınırımın ilk hali çoğunu geçirecekti (25 Ara). Testten önce veride bozukluk ara: imkânsız sıçrama, sıfır fiyat, kaydedilmemiş bölünme, kripto sanılan hisse/altın kontratı (54; BIST testi). Klasöre yeni veri koyunca eski bir sayıyı yeniden üret: yeni dosya eski varyantların sonucunu da değiştirebilir (79).
5. Canlının yaptığı ile testin yaptığı aynı mı bak: coin listesi, sıra, masraf, gecikme, okunan verinin penceresi. `eslik` testi ikisini aynı uydurma piyasada yan yana çalıştırır (78); gerçek veride `signals-live.mjs` ve `basket-live.mjs`. Aynı adlı sayı aynı şey olmayabilir: test son ödenen fonlamayı, canlı bot o anda ilan edileni okuyordu; uydurma borsa ikisine de aynı sayıyı yazdığı için hiçbir test görmemişti (85). Uydurma veride böyle ikizlere ayrı sayı ver. Geleceği gören bir üst sınırla karar verme (85).

**Kod**
6. Bilinmeyen sıfır değildir, eski veri güncel değildir. Her girdi için sor: eksik, eski, yanlış ya da iki kez gelirse ne olur? O durumu teste ekle. Eksik değerin yerine koda hazır sayı yazma, hata ver (opsiyon kontratı). Dış verinin **yaşına ve kimliğine** gerçek veride bütün coinlerde bak: Binance'te işlemi durmuş çift yıllar önceki son mumunu hâlâ gönderiyor, aynı kısaltma başka bir coin olabiliyor (25 Ara: LIT, DATA, PROS, AI). Günün ya da mumun bittiğini damgasından değil piyasanın saatinden anla (Yahoo süren günü bitmiş gibi damgalıyor).
7. Yeni koruma da zarar verebilir: genel kesintide ve nadir ama normal durumda ne yaptığını dene. Hiç devreye giremeyen koruma da olur: her şartın ve kelime kalıbının en az bir kez çalıştığını göster (tahvil faizi kuralı). Deneme defteri de adındaki kuralı gerçekten görmeli (binInv kuralının yarısını hiç görmüyordu, 84).
8. Dış servisin ve kütüphanenin davranışını varsayma, kaynağına bak ya da ölç (kontrollerin %60'ı kayboluyordu, çünkü sunucunun hafızasını koruduğunu sanmıştım). Ücretsiz sınırların hepsini hesapla: yazma da okuma da.
9. Bir hatayı bulunca aynı kalıbı bütün repoda ara (kripto haberinde düzelttiğim hata hisse haberinde 10 gün daha yaşadı; para akışında düzelttiğim yuvarlama korumanın zirvesinde ve 8 yerde daha duruyordu, 79).
10. Aynı sayı tek fonksiyondan çıkar, etiket saklanan nedenden gelir; belirsiz bir dönüş değeri (`undefined`) "olmadı" sayılmaz. "Canlı" yazısının yaş sınırı, her isteğin ve bütün kontrolün süre sınırı (sunucu 300. saniyede keser, hiçbir şey kaydedilmez), saklanan her listenin son kullanma tarihi olur. Boyu sınırlı bir listenin uzunluğunu ad ya da sayaç yapma (300. işlemden sonra ders notları susacaktı, 25 Ara).
11. Sınırla karşılaştırmadan önce yuvarlama (%0,303'lük artış "0,30" oldu, oyu kayboldu). Süreyi olayın anından say; yazıldığı ya da planlandığı andan değil (30 dakikalık bekleme 45 oluyordu, 78; istek sırası borsanın hız sınırını aşıyordu, 25 Ara).

**Test**
12. Koruma çıkarılınca testin kırmızı olduğunu görmeden test sayma; önce değişmemiş kod geçmeli: kırmızı bir test her hatayı "yakalar" (25 Ara: 232'nin 232'si). Tek tek denenen 484 bozuk değişikliğin 95'ini ilk başta hiçbir test fark etmiyordu.
13. Sınırın hemen altını ve üstünü elle kurulmuş sahnede dene, birden fazla rastgele piyasa kullan (yaşaması gereken olayları say: hiç olmadıysa o test de yoktur), çok ucuz ve çok pahalı coini de dene, tek kesin beklenti yaz. Beklediğin değer koddan farklıysa önce kuralı elle hesapla (25 Ara: altı sahnede yanlış olan bendim). Takvim de değişsin: bütün uzun denemeler kasım–aralıkta kalıyordu, artık bazıları yılın ve ayın dönüşünde başlıyor (`BAS=<gün>`).
14. Ara sıra kalan test önemsiz değildir: nedenini bulmadan yayınlama. Test geçsin diye alarmın sınırını gevşetme. Bir sahne öncekinin bıraktığı sayesinde geçmesin: sahneler her yayında karışık sırayla da çalışır (`ORDER=<sayı>`, 25 Ara). Sonuç makinenin hızına da bağlı olmasın: burada yüzlerce kez geçen bir test Vercel'de kalıp yayını durdurdu, çünkü uydurma saat gerçek bir dosya okunurken ileri atlayabiliyordu (25 Ara).
15. Kendi uydurduğun örnek yetmez: metin okuyan kuralı yüzlerce gerçek başlıkla dene ve puanı değişen her başlığı oku (25 Ara: 1.558 başlıkta altı tür yanlış; "extends" içindeki "ends"). Testin hiç uğramadığı satırlara bak. Uydurma veri gerçeğe benzesin (bir saat boyunca hiç değişmeyen akış verisi yanlış pencereyi ve yuvarlanan zirveyi gizliyordu, 79) ve gerçeğinden cömert olmasın: istek sınırı, eksik alan, hiç gelmeyen cevap (25 Ara). Kapatılan kuralı koddan sil, sınanmadan durmasın. Yayından önce canlı kayıtların kopyası ve gerçek veriyle prova yap, panelleri telefon boyutunda aç.
16. Aynı anda çalışan denemelerin klasörleri ayrı olsun, toplam en çok 4 iş çalışsın; ölçüm makinenin meşgullüğüne bağlı olmasın (duvar saati değil işlemci süresi, 25 Ara).
17. Doğru cevabı bilmesen de önemsiz bir şeyi değiştir (ad, sıra, fiyatın büyüklüğü, para, tarih): karar değişiyorsa hata var. Eşitliği kimin bozduğunu ve formüldeki sabit küçük sayıları sor (sepeti günlerin %15'inde alfabe seçiyordu, 74).
18. İki kez yazılan kural aynı yanlış varsayımı taşıyabilir: sonucu daha ince gerçek veriyle de karşılaştır (bir mum +1R'yi de 3R'yi de geçince bütün pozisyon 3R'den satılmış sayılıyordu; canlı, laboratuvar, geçmiş testi ve onları denetleyen test aynı hatadaydı, 78).

**Yayın ve konuşma**
19. Yayından sonra canlıya bak: sayfalar repoyla aynı mı, ilk kontrol hatasız mı, panel o kontrolü gösteriyor mu.
20. "Yaptım, kapattım, geçti" demeden hemen önce geri oku (iki site izni için "kapandı" dedim, listede duruyordu).
21. Saati `date -u`'dan ya da dosyadan al, tahmin yazma.

**İşlem**
22. Aynı yöndeki büyük pozisyonlar birlikte kaybettirir (22 Ara: 5 SHORT 75 dakikada −107 $): çok sayıda küçük pozisyon + koruma.

## Yapı
- `lib/engine.js` her kontrolde: veri okur, açık pozisyonları yönetir, yeni girişlere karar verir, laboratuvarı ve sepeti çalıştırır, kendini denetler, kaydeder. Fiyatı 24 saattir gelmeyen coin son fiyattan kapanır; kesintiden sonra stoplar kalınan yerden aranır.
- `lib/strategy.js` pozisyon açma/yönetme (stop, +1R yarı kapama, iz süren stop) · `lib/config.js` ayarlar. **Ana bot 23 Ara'dan beri (Araştırma 39) sadece SHORT açıyor, 20 küçük pozisyonla**: NO_LONG, RISK 0.00175, MAX_OPEN 20 · günlük kayıp limiti yok · koruma GIVEBACK: sinyal işlemlerinin sonucu 24 saatlik zirvesinden hesabın %2.1'i kadar geri düşerse bu işlemlerin hepsi kapanır, 24 saat yarım büyüklükte devam (Araştırma 32, 52, 54) · LEARN_WEAK false (az işlemden çıkan "zayıf kurulum" dersi sadece not) · MAX_LEV 3, MIN_AGREE 3 · iz süren stop 1.5 ATR (`MAIN_S`). Laboratuvar tabanı eski kurallar: LAB_RISK 0.01, LAB_MAX_OPEN 5, LAB_EQ, LONG+SHORT, 2 ATR.
- **`lib/basket.js` ana botun ikinci tarafı (Araştırma 54, 58): güçlü–zayıf sepeti.** Günün ilk kontrolünde (UTC) en hacimli 60 coinden en güçlü %20'yi LONG, en zayıf %20'yi SHORT tutar (sermayenin en fazla %25'i + %25'i). Yarısı fiyat gücüne (60 günlük aralıktaki yer), yarısı alıcı ağırlığına göre (son 10 günde piyasa emriyle net alış, OKX `taker-volume-contract`; `BASKET.flow`, `null` = sadece fiyat gücü). Eşit puanlı coinler kalan yeri paylaşır (74). Alıcı verisi yoksa ya da elde tutulan bir coinin dünkü mumu gelmediyse 6 saat bekler, sonra o yarı / o coin olduğu gibi kalır. Kayıtları `st.basket`'te ayrı: pozisyon listesine, öğrenmeye, 40 işlemlik kurala ve korumaya girmez; hesaba (bakiye, sermaye) girer. `C.BASKET: null` = kapat.
- Son 40 kapanan işlemin toplamı eksiyken en fazla 12 pozisyon (`EQ_FILTER`; laboratuvarda 10 işlem / 3 pozisyon, `LAB_EQ`). Kâr al ve +1R yarı kapatma limit emir ücretiyle (`MAKER_FEE` %0.02).
- `lib/lab.js` deneme defterleri: ctrl (ana botun 23 Ara'ya kadarki kuralları), x2, x3, lev, lev30, pyr, max3/max5, balina, akış…, `dc60` (botun sinyalleri yerine 10 günlük kırılım, Araştırma 33), `w20` (ana bot + LONG), `short5` (sadece SHORT ama 5 × %1); son ikisi kendi %3 korumasıyla (`LAB_GB`). Her biri ayrı 1.000 $ ile aynı sinyalleri işler. 24 Ara 11:40 UTC'den önce kontrollerinin çoğu kaybolmuştu, eski sonuçları tam karşılaştırılamaz.
- `lib/stocks/` hisse paneli (BIST ve ABD, ayrı hesaplar; bölünme, temettü, borsadan çıkma `shares.js`) · `lib/optbook.js` opsiyon defterleri · `lib/derivs.js` türev paneli · `lib/news.js`, `lib/stocks/news.js` haber puanı.
- **Kayıt (`lib/jsonstore.js`):** her kontrolün sonucu ortak belleğe (Vercel Runtime Cache), kalıcı kopya Vercel Blob'a (işlemde ya da 45 dakikada bir; ayda 1.500 yazma bütçesi, ücretsiz sınır 2.000 yazma / 10.000 okuma, aşılırsa 30 gün kilit); her gün yedek. Eski ya da bozuk kayıt yenisinin üstüne yazılamaz. Eski bir belgeyi elle geri koymak için yeni `wid` ve `persistedAt` = şimdi ver.
- **Öz denetim (`lib/denetim.js`):** her kontrolden sonra önceki ve sonraki kayıt karşılaştırılır (para, kaybolan işlem, risk, çok sık işlem, sepet, laboratuvar, veri); bozuk sayı varsa kontrol geri alınır, diğer sorunlar `st.audit`'e, panele ve `[denetim]` diye günlüğe yazılır.
- Zamanlama: Vercel `bot-check` her 15 dk (Hobby planında ~10 dk gecikmeli: :10, :25, :40, :55), `stocks-check` hafta içi 07:40–21:40 UTC 2 saatte bir.
- Geçmiş veri testi: `scripts/backtest.mjs`, 43 dönem `scripts/run43.sh` + `scripts/sum43.py`; günlük kurallar için 2020–2026 kesintisiz geçmiş `scripts/r54/`, alıcı ve kalabalık verisi `scripts/r58/`; kaydırılmış pencereler `SEEDS=5 node scripts/windows.mjs`; hisse `scripts/stock-backtest.mjs`. Veriler scratchpad'de (`bt/`), kaybolduysa `ARASTIRMA.md`'deki komutlarla yeniden indirilir. Eski ana bot = `NqD0`/`PqD0`, bugünkü sinyal tarafı `Pqs20gs` (canlıda × 0.7; para akışıyla, bütün dönemler `JOBS=r39/jobs_p.txt`; `Nqs20gs` akışsız).

## Test ve yayın
- `npm test` (~2 dk, 39 iş): uydurma borsa, depo, tarayıcı ve saatle her şeyi çalıştırır; ağ ve gizli anahtar yok. `npm test -- <ad parçası>`, `V=1` ayrıntı. Yeni test dosyasını `scripts/test/hepsi.mjs` listesine ekle. **Vercel derlemesi de aynı testleri çalıştırır; biri kalırsa yayın durur, site eski sürümde kalır.**
- `saat` testi geçmiş testlerinin geleceği okumadığını, `donusum` testi önemsiz değişikliklerin kararı değiştirmediğini, `eslik` testi canlı motorla `backtest.mjs`'nin (varyant `canli`: ayarlar config'den) aynı piyasada aynı işlemleri yaptığını denetler; `backtest.mjs`'ye yeni bir veri okuma eklersen `saat.mjs`'deki varyant listesi onu da kapsamalı.
- Kurallar ikinci kez testlerde yazılı: motor `scripts/test/kurallar.mjs`, opsiyon defterleri `defter.mjs`, hisse defterleri `hisse.mjs`, grafik okuma ve seviyeler `birim.mjs`, haber kelimeleri `haber.mjs`. Kural değişince ikisini de değiştir, sonra kuralı bir kez bozup testin yakaladığını gör.
- `main`'e push = production yayını (derleme ~2 dk). `create_deployment` kullanma. Sonra Vercel MCP `list_deployments` ile READY olduğunu, canlı sayfaların repoyla aynı olduğunu ve ilk kontrolün hatasız geçtiğini doğrula (`saglik.mjs`).
- `public/` altına `.gz` kopya koyma: 18–23 Ara arası derleme eski `index.html.gz`'yi yeni ana panelin üstüne yazıyordu.
- Commit: `git -c user.name=Claude -c user.email=noreply@anthropic.com`.

## Canlıyı kontrol etme
- Cevapları Vercel MCP `web_fetch_vercel_url` ile kaydet: `/api/state?tick=0&r=<sayı>`, `/api/stocks?r=<sayı>`, `/api/turev?t=defter&r=<sayı>`, gerekirse sayfalar. Sonra:
  - `node scripts/saglik.mjs <dosya> …` → "sorun yok" ya da sorunların listesi (bot çalışıyor mu, ayarlar repodaki gibi mi, para tutuyor mu, iki kayıt arasında kaybolan var mı, sepet, laboratuvar, kayıt bütçesi, hisse, opsiyon, sayfalar) ve karar isteyen eşikler (`KARAR:`).
  - `python3 -I scripts/durum.py <durum dosyası>` → hesap, açık işlemler, sepet, son olaylar, laboratuvar.
  - `NODE_USE_ENV_PROXY=1 node scripts/basket-live.mjs <durum dosyası>` → sepet hedefiyle aynı mı (fark ~%1 olmalı; haftada bir).
  - `NODE_USE_ENV_PROXY=1 node scripts/signals-live.mjs <durum dosyası> <yeni klasör>` → botun son iki günde açtığı işlemleri geçmiş testi de açar mıydı (~2,5 dk; haftada bir ve bir kural ya da veri kaynağı değişince). Açıklanamayan her farkın nedenini bul.
- Günlük: `get_runtime_logs` (en fazla son 50 dk). `[cron] … went on from cache|blob|backup` satırı kontrolün hangi kopyadan sürdüğünü söyler. Blob: `get_storage_stores_by_id`, `usageQuotaExceeded` false olmalı.

## Laboratuvardan ana bota terfi
- En az 30 kapanmış işlem. Riski kendiliğinden artırma (20 × %0.5 geçmişte daha kötü, Araştırma 39) · karar ölçütüne kötü gün de bakılır · lev, ctrl ve x2'yi geçmeli.
- Taban: 0.7 × s20gs + 0.5 × sepet (C2: yarı fiyat gücü, yarı alıcı ağırlığı), 43 dönemde: ≥%70'inde iyi, ortalama ≥5 puan, en fazla %10'unda 10 puandan çok kötü, en kötü gün kötüleşmemeli, komşu ayarlar da iyi. "Küçük ama kesin": t ≥ 3.0, dönemlerin ≥%65'inde iyi, iki yarıda da artı, komşular artı, düşüş büyümüyor.
- Ana botu canlıda `w20` ve `short5` ile karşılaştır (30 kapanan işlem): LONG'suzluk ve küçük pozisyon doğru mu? w20 ≥3 puan önde ve düşüşü büyük değilse kullanıcıya sor.
- dc60 30 işlemde ctrl'yi ≥3 puan geçer ve düşüşü küçükse kullanıcıya sor (ana bota geçerse korumada 12 saat bekleme daha uygun). tp25, brx, brx25, brup, top30, rej: 30 işlemde ctrl ile karşılaştır (brx25/brup için ayrıca w2 kontrolü).
- lev maxDD > %25 → kademeleri küçült · lev30 zirveden %50 düşerse 30x→20x. (lev30'un %25 sınırı 24 Ara'da tetiklendi: şimdilik hepsi 10x.)

## Bilinenler (kısa)
- **Dürüst beklenti (Araştırma 80; her takvim günü bir kez, 2021–2026):** 55 günde ort. +%4,3, ortanca +%3,1, üçte biri zararda, kötü %5 −%7, en kötü −%16; "yüzlerce deneme içinden seçildi" payı düşülünce ~+%3. En büyük düşüş %16,9 (24 Haz – 11 Kas 2026, en sonuncusu). Hesaplayan: `scripts/r68/mc.py`. Çakışan 43 dönemin ortalaması (+4,9) sadece ayarları karşılaştırmak içindir, beklenti diye söyleme. Ek masraf payı ince: her alış ve satışta +12 bp kazancı siler (sinyaller tek 7, sepet 48).
- Kaybettiren LONG'lardı (43 dönemin 31'inde ekside); sadece SHORT + 20 küçük pozisyon 34/43 dönemde daha iyi (Araştırma 39). Bedeli güçlü yükselişte daha az kâr. SHORT girişleri rastgele girişten belirgin iyi (80: +3.7 ↔ aynı an rastgele coin +1.0, rastgele saat −2.5; hiç bakılmamış 2020'de de 30 rastgele denemenin hepsinden iyi, 83): şans değil, girişleri değiştirme.
- Strateji trendli ve oynak piyasada kazanıyor, yatay ve sakin piyasada kaybediyor. Az işlem gören coinler zarar ettiriyor (21); yeni araştırmayı geniş evrende (`bt/w/w1`, 150 coin) ve canlının sinyal sırasıyla yap (`Pq…`).
- "Çok emin" (4/4 + akış ≥3) işlemler en kötü gruptu; büyütmek kazandırmadı (8, 12). Kazanana ekleme iyi dönemde kârı, kötü dönemde zararı büyütüyor (6).
- Girişten sonra geri çekilen işlemler kaybediyor, hemen koşanlar kazanıyor (9).
- Tek dönemlik sonuç çok gürültülü: sadece eşit sinyallerin sırası bile ±8–12 puan oynatıyor (31).
- Sepet kötü 60 günden sonra da kazanıyor: zararda diye küçültme (71). Sepetin hızına ve en küçük işlem ayarına dokunma (73).
- Kullanıcının günde 50 $ hedefi (1.000 $'da günde %5) gerçekçi değil ve büyük risk ister; açıkça söylendi (22 Ara). %2 risk isterse koruma %4 / 24 saat olmalı (35).

## Denendi, olmadı: yeniden deneme (ayrıntı NOTLAR.md, araştırma numarasıyla)
- **Giriş:** limitle giriş (9), saat/gün (10), giriş filtrelerini kapatmak (14, 22), 10 günlük gidiş kuralını kapatmak (13), geniş stopu atlamak (16), hacme göre coin seçimi (17), göreli güce göre sıralama (26), 4/4 ya da seyrek giriş ve daha uzun bekleme (40), stop tavanı, yer şartı, gidiş günü (45), coin yaşı ve MAX (43), kısa coin listesi (46, 51), uzun/kısa oranı (47), alıcı/satıcı oranı ve birleşimi (48, 50), girişi sepetin puanıyla ya da akışla süzmek (56, 63), gece yarısı arası h0 (19), genişlik kuralları brx/brx25/brup ana bota (25–37, sadece laboratuvarda), önce limit emir sonra piyasa emri (82: dolmayan %5 en iyi işlemler), Binance alıcı payını ters saymak (84, defteri binInv kaldırıldı), fonlama süzgecini kaldırmak ya da ilan edilen oranı okumak (85), tasfiye şelalesinden sonra açmamak (75).
- **Çıkış ve risk:** stop türleri (11), zaman stopu ve erken kesme (9, 13), hedef / +1R payı / kilit (15, 40; 2.5R izleniyor: tp25), aynı yönde toplu risk (12), oynaklığa göre risk ve zararı tahmin eden model (39), yumuşak koruma (39, 52), 2 stoptan sonra yarı risk kuralını kaldırmak (64), BTC şoku kuralı (32), yatay piyasada yarım risk ana bota (36), %2 risk + %3 koruma (35).
- **Başka taraflar:** ortalamaya dönüş (18), düz momentum (33, 54), altcoin LONG kırılımı (40), LONG'u sadece yükselişte açmak (41), BTC LONG ile dengeleme (42), kırılımı aynı hesaba koymak (53), dc60 ile yarı yarıya (35), fonlama toplama, düşük oynaklık, kısa vadeli geri dönüş, coin başına trend (54), yeni listelenen coin SHORT, ilgi patlaması, haftanın günü (55), borsa/altın/petrol trendi (57), tasfiye şelalesinden sonra LONG (75), borsadan çıkarma duyurusundan sonra SHORT (76), çiftler (77), arz artışı/kilit açılışı ve zincir üstü değer (65), zayıf sinyallerin toplamı (66), hazır formül kitaplığı Alpha158 + LightGBM (69), Kronos (70).
- **Sepet:** arındırılmış momentum, artı gün payı, fonlama değişimi, oynaklığa göre boyutlama (55), spot akışı ve akıştaki değişim (58), büyük hesapların pozisyonu (iki borsada ters işaret) ve açık pozisyon büyümesi (59), büyütmek ve iki tarafın payı (61, 81, 83: 0,45 + 0,65 düşüşte kıl payı kaldı; 2027'nin yeni günleriyle bakılabilir), beta dengesi (62), fonlama parçası (67), kendi sonucuna göre boyutlama (71), akran gücü (72), daha az / daha hızlı alım satım (73). Günlük sıralama fikirleri eldeki veriyle tükendi.
- Haziran 2027'den sonra yeni veriyle yeniden bakılabilir: kalabalığın tersi (hesap oranı, 59), üçüncü dilimler (67, 69), 71c.

## Bekleyen işler
- Yeni veri seti `w2` (~29 Ara): s20gs, sepetle birleşimler, w20, D0, brx25, brup, dc60 orada denenecek.
- Sepet takibi: `st.basket.hist` ([zaman, toplam sonuç $, LONG, SHORT, devir, fiyat gücü yarısı $, alıcı yarısı $]; son ikisi masrafsız). 55 günde −%7'den kötüyse önce hata ara; kötü ay (−%4) normal.
- Opsiyon defterleri (21 Ara başladı): 30 kapanan işlemde ic15 ile ic25'i birbiriyle ve hiç işlem yapmamakla, yon'u ana botun BTC/ETH işlemleriyle karşılaştır.
- 21 Ocak 2027 TCMB kararından sonra `lib/derivs.js` içindeki TCMB_RATE'i güncelle.
- "Çok emin" pozisyonlar birlikte düşmeye devam ederse: aynı yönde en fazla 2 "çok emin" kuralını laboratuvarda dene.
- Kullanıcının başka sohbette yaptığı "coinbot" bilgileri gelirse incele, işe yarayanları laboratuvarda dene.
