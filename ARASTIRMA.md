# Araştırma kılavuzu: geçmiş veri testleri

Sonuçlar ve kararlar `NOTLAR.md`'de. Burada sadece veri, komutlar ve ölçütler var. Çalışma klasörü: `/tmp/claude-0/s/472949100093/scratchpad/bt` (kaybolursa aşağıdaki betiklerle yeniden kurulur).

## Veri: 43 dönem
| grup | setler | not |
|---|---|---|
| 27 sıradan dönem | `bn/h2101` … `bn/h2604` | Araştırma 39'da ilk kez kullanıldı; 30–62 gün, 60 coin, para akışı yok |
| 9 uzun geçmiş | `bn/bull21 crash21 luna22 ftx22 calm23 bull24 aug24 chop25 oct25` | büyük olaylara göre seçildi (Araştırma 37), ~60 gün, para akışı yok |
| 7 eski | `d3 dall d4 d5 d90 d6 w/w1` | d3, dall, d6, w1'de para akışı var; d6 ve w1 beşer kaydırılmış 24 günlük pencere; w1 = 150 OKX coini (17 Kas–22 Ara), canlıya en yakını |

| 6 taze dönem, 2020 | `bn/h2003 h2004 h2006 h2008 h2010 h2012` | Araştırma 83'te ilk ve tek kez kullanıldı; 306 gün, 24–60 coin, para akışı var; iş listesi `r83/jobs.txt`; 43 döneme katma |

- **Kesintisiz geçmiş (Araştırma 54):** Binance vadelinin bütün USDT coinleri, listeden kalkanlar dahil, 4 saatlik mum + fonlama, Ocak 2020 – 22 Ara 2026: `python3 -I scripts/fetch-long.py list|get|build` → `long/<COIN>.npz`; `python3 scripts/r54/xs54.py build` → `long/panel.npz`. Günlük/haftalık kurallar için (saniyeler sürer), `scripts/r54/`: `xs54.py` (P = günlük panel, `ls`, `sim`, `line`), `combo54.py` (43 dönemde s20gs eğrileriyle karıştır: `curves`, `table`), `okx54.py` + `okxd.mjs` (OKX günlük mumları). 2026'daki hisse/altın kontratlarını `drop_tradfi` çıkarır (OKX enstrüman listesi `okxinst/i.json` gerekir). İş klasörü `SCRATCH` değişkeni.
  - Kaldırılan kontratların çoğu arşivde hacimsiz, düz mumla sürer (163'ün 151'i): bir coinin gerçek son günü, hacmi olan son mumun günüdür (`V > 0`), son mumun günü değil (`scripts/r54/ends54.py`).
- **Alıcı/satıcı ve kalabalık verisi, günlük (Araştırma 58–61, `scripts/r58/`; betikler `$SCRATCH/r55` içinden çalışır):**
  - Binance vadeli akışı: `python3 scripts/r58/taker.py` (fetch-long'un ham mumlarından) → `r55/taker.npz`; `flowlib.py` (flow, resid, comb), panel `lib55.py`.
  - OKX: `cd $SCRATCH/r58 && NODE_USE_ENV_PROXY=1 node <repo>/scripts/r58/okxrub.mjs okxtk|okxls|okxlp|okxoi` (alıcı/satıcı, hesap oranı, büyük hesap pozisyonu, açık pozisyon; `coins.json` gerekir; Şubat 2024'ten önce sıfır) → `okxflow.py`, `l.py`.
  - Binance günlük kalabalık verisi: `metrics-list.py`, sonra `python3 -I metrics-get.py list.json met <parça> <parça sayısı>` (~470 dosya/sn, 6 dk) → `t59c.py`.
  - Karar denemeleri: `m.py` (OKX), `n.py` / `t60mix.py` (SHORT sinyalleriyle karışım), `t61.py` (büyüklük ızgarası).
  - Sepet fikri şablonları (en yenisi `scripts/r120/t120.py`, 5 sn): `scripts/r71/t71.py`, `r72/t72.py`, `r73/t73.py`, `r74/t74.py` (eşit puanlar): `cd $SCRATCH/r55 && python3 <repo>/scripts/r74/t74.py`. Gerçek kodla: `TAKER=$SCRATCH/r58/okxtk node scripts/basket-test.mjs $SCRATCH/bt/okxd [ağırlıklar.json] 2024-03-15`.
- Geleceği görme denetimi gerçek veride: `node --import ./scripts/test/casus.mjs scripts/backtest.mjs <veri> <varyantlar>` (sonunda okunan / erken okunan sayı); varyant adları `node scripts/backtest.mjs <veri> --list`. İşlem listesi: `DUMP=<varyant>`.
- Geniş setler (150 coin): 39 dönem, bkz. son bölüm (Araştırma 97–99).
- Binance "metrics" arşivi (5 dk: açık pozisyon, uzun/kısa oranları, alıcı/satıcı; Aralık 2021'den beri) setlerde `<COIN>_met.json`; OKX 5 dakikalık veriyi son günler için, günlüğü Şubat 2024'ten beri veriyor (`rubik/stat/contracts/…-contract`, period=1Dutc).
- Bütün setler artık görüldü: 2020 (83), geniş listeler (99), 2018–2019 da (108). Yeni bir fikrin temiz sınavı yalnız yeni günler; bir haftalık yeni gün hiçbir şey kanıtlamaz.
- Yeni dönem: `python3 -I scripts/fetch-binance.py <ad> <başlangıç YYYY-AA-GG> <bitiş> [60] [25]` → `bn/<ad>` + `bn/<ad>.meta.json` (`days` = test günü).
- Canlı dönemin geniş seti, gerekirse: `node fetchW1.mjs <ad> 150 35`, sonra `node fetchFlow.mjs w/<ad> 36` ve `node fetchOvol.mjs w/<ad> <başlangıçtan 10 gün önce>`. Ayar seçmek için değil: birkaç haftalık yeni gün bunu yapamaz.
- `fng_all.json` = 2018'den beri Korku-Açgözlülük.

## Yeni bir kuralı deneme
1. `scripts/backtest.mjs` içinde varyant ekle (`V[\`${pre}ad\`] = { ...V[\`${pre}s20\`], … }`). `Pq…` = para akışıyla, `Nq…` = akışsız; `s20` = bugünkü ana bot, `D0` = 23 Aralık'a kadarki ana bot.
2. 43 dönemde çalıştır (bt klasöründen; 4 süreç, varyant başına ~2–3 dk; önce `ONLY='bn/h2[1-3]'` gibi bir parçayla dene):
   `sh /home/user/bot-brain/scripts/run43.sh r40 s20 <varyantlar>` (öneksiz adlar)
3. Özet: `python3 -I /home/user/bot-brain/scripts/sum43.py r40 s20` (dönem dönem için sona `x`).
- Trend kuralları (dc60 = `D`): `node scripts/trend-backtest.mjs bn/<ad> <gün> 0 D <varyantlar>` (saniyeler sürer).
- Saatlik hesap eğrisi: `EQ=1` ile run43.sh, `EQOUT=<önek>` ile tek tek; iki eğriyi birleştirme `scripts/combine-eq.mjs` veya scratchpad `mix43.py`.
- Kaydırılmış pencere + tohum: `SEEDS=5 PAR=4 node scripts/windows.mjs w/w1 24 0.125,2.125,4.125,6.125,8.125 <taban> <varyantlar>` (d6: `d6 24 0,2,4,6,8`).
- Canlı sepetin kodu geçmiş günlerde, Python araştırmasıyla karşılaştırmalı: `TAKER=<okxtk klasörü> node scripts/basket-test.mjs <okxd klasörü> [ağırlıklar]`; sinyal + sepet birleşimi `scripts/r54/combo54.py`.
- İşlem listesi ve özellikler: `DUMP=<varyant>` (+ `FEAT=1`, lib/meta.js).

## Ölçüt (taban s20gs; canlı toplam = 0,45 × s20gs + 0,65 × sepet, Araştırma 100)
- Dönemlerin ≥%70'inde daha iyi, ortalama ≥5 puan, en fazla %10'unda 10 puandan çok kötü, en kötü gün kötüleşmemeli, komşu ayarlar da iyi.
- "Küçük ama kesin" yol: t ≥ 3, dönemlerin ≥%65'i, iki yarıda da artı, komşular artı, maxDD büyümüyor.
- Ayrı eğrileri karıştırmak ile tek hesap farklı çıkabilir (koruma ve kasa ortak, Araştırma 53): ikinci taraf ya kendi başına durmalı ya da tek hesapta denenmeli.
- Önce tahminini yaz (hangi kural, neden iyi olmalı), sonra sonuca bak. Çok sayıda varyant deneyip en iyisini seçmek kendini kandırmaktır: 40 denemenin 1–2'si şansla geçer.
- Geçen kural önce laboratuvara ayrı defter olarak girer; ana bota 30 kapanan canlı işlemden sonra. Riski artıran değişiklik yok.

## Dikkat
- 4 işlemci var: aynı anda en fazla 4 süreç. Uzun işleri arka planda, sonunda işaret dosyasıyla (`touch …/done`) çalıştır.
- Koşu sürerken kullanılan dosyaları değiştirme; run43.sh bu yüzden kodun kopyasıyla çalışır.
- İndirilen dosyaları okuyan Python `-I` ile çalışır; betikler indirilen klasörlerin dışında durur.
- `sum43.py` karşılaştırma tabanını aynı klasörde ister. EQ eğrileri saatlik.
- Bir özelliği dönem içinde sıralama: geleceği görür (Araştırma 47).
- Tek dönemlik fark ±8–12 puan şans olabilir (Araştırma 31).

## Zincir üstü veri ve arz (Araştırma 65–67, `scripts/r65/`)
- Coin Metrics açık verisi: `https://raw.githubusercontent.com/coinmetrics/data/master/csv/<coin>.csv` (küçük harf; ticari olmayan kullanım). `names.py` coin listesini yazar, `xargs -P 8 -n 1 sh get.sh < names.txt` indirir (`$SCRATCH/r65/cm`, ~650 dosya, 84 MB). 23 Mayıs 2026'da bitiyor. Arzın sıçradığı günler (kilit açılışları) ve öncesi: `python3 -W ignore scripts/r112/t112.py [say|dene]` (112).
- `CapMrktEstUSD` 451 coin (ilk 60'ın 50+'si, 2021 →) → dolaşımdaki arz = değer / kapanış. `AdrActCnt`, `CapMVRVCur`, `SplyCur` 57 eski coin. Borsa giriş/çıkışı sadece BTC ve ETH.
- `t65.py` arz ve değer sinyalleri, `t66.py` sekiz sinyalin toplamı (yıllık tablo), `t67.py` sepete üçüncü parça denemesi (Binance + OKX + 43 dönem; yeni bir parça denemek için kalıp budur).

## Şans testi ve formül kitaplığı (Araştırma 68–69)
- Yeni bir giriş kuralı önce şans testinden geçer: `sh scripts/run43.sh r68 s20gs s20gsC1 … s20gsB10` (C = aynı an rastgele coin, Z = kaydırılmış saat, B = ikisi; ~20 dk), sonra `python3 -I scripts/r68/t68.py r68`. Başka taban için `rnd: { mode, seed, key }` (key = tabanın adı).
- `CURVES=r80:Pqs20gs python3 scripts/r68/mc.py <hesap $>`: dürüst beklenti (her takvim günü bir kez: 55 günlük pencereler, yıl yıl) ve hesabın 30/60/90 günde 1.000 $ üstünde olma olasılığı (10 günlük bloklarla).
- Kazanç saate mi bağlı (90–91)? Sepet: `SCRATCH=<scratchpad> python3 scripts/r90/taker4.py`, sonra `python3 scripts/r90/hour.py 0` … `5`, sonra `parts.py` (toplam ~1 dk). Sinyaller: `SHIFT=<dakika>` ile `run43.sh` (45, 90 … yalnız 1 ve 4 saatlik mumlar; 5 ve 10 kontroller de; yalnız 5 dakikalık mumları tam olan `bn/` setleri), klasör adları `r91s45` … ya da `r91g0`, `r91g5` …; özet `python3 -I scripts/r91/shift.py <bt> [r91g0 Nqs20gs r91g 5,10]`.
- Yeni bir günlük sıralama fikri için hazır örnekler (`SCRATCH=<scratchpad>`): `scripts/r88/count.py` + `t88.py` (4 saatlik arşivden bir sütun, burada işlem sayısı) ve `want.py` → `NODE_USE_ENV_PROXY=1 node scripts/r88/depth.mjs $SCRATCH/r89 96` → `t89.py` (Binance'in günlük dosyalarının yalnız başını okuyarak bekleyen emirler; 7,5 dk indirme, 13 sn hesap).
- Kitaplık (`$SCRATCH/r69`): `close.py`, `feat.py` (158 formül, 45 sn), `train.py 5 <tohum> 2021,…,2026 1 [z]` (LightGBM + ridge; ayrı bir Python ortamında `pip install lightgbm scikit-learn`), `t69.py [z]`, `zoo.py <parça> 3` + `zoosum.py` (tek tek formüller ve şans düzeltmesi).
- Hazır tahmin modeli (Araştırma 70, `scripts/r70/`, çalışma klasörü `$SCRATCH/r70`): `prep.py b|o` günlük mumlar, `run.py <klasör> b <model> <çevirici> <ad> <parça> 4` (4 parça; mini 10 dk, small 28 dk), sonra `t70.py <ad>`. Model kodu `r70/code/model/` (shiyu-coder/Kronos), ağırlıklar huggingface.co/NeoQuasar, PyTorch işlemci sürümü conda-forge'dan. Yeni bir mum modeli denenecekse `run.py`'deki tahmin satırını değiştirmek yeter; önce boş modelle dene (`random`, sonuç ~0 olmalı). 23 Ara'da kullanıcının isteğiyle site izinleri kapatıldı, `r70` klasörü ve makine öğrenmesi ortamları silindi (69'dan sadece `c2.npz` duruyor, `mc.py` onu kullanır): yeniden denemek için kurulum ve izin gerekir.

## Canlı ile testi karşılaştırma ve para akışı geçmişi (Araştırma 78–79)
- `node scripts/test/eslik.mjs` (`V=1` ayrıntı, `LIB=` / `TEST=` başka sürüm): canlı motor ile `backtest.mjs` aynı uydurma piyasada. Varyant `canli` = `lib/config.js`'deki sayılar, `canliN` = akışsız.
- `backtest.mjs` ortam değişkenleri: `WALK=1m` (stoplar 1 dakikalık mumla), `BARS=149`, `SET='{"SLIP":0.0013}'` (config değerlerini değiştirir), `DUMP=<varyant> DUMPTO=<dosya>` (işlem listesi). Seçenekler: `late` (kontrol kaç dakika geç), `sel` (canlının seçimi), `flow.m: 60` (son tam saat), `flow.skip`, `noFlow`.
- **Seviye kapanan mumda da kırılmış mı (119):** `s20gsu60L5`, `L10` (kontrol 5 ya da 10 dakika geç) ve sonuna `c` eklenmişi (plan iki fiyatla da tutmalı); işlem listesinde `conf` = kapanış fiyatıyla da tutuyordu. Betikler `S/r119h/`: `t119.py`, `ayir119.py`, `bak119.py`; hesap `terfi.py r119a/s20gsu60L5 r119a/s20gsu60L5c`.
- **Ne sıklıkta bakılsın (87):** `step` ayarı = iki kontrol arası dakika; varyantlar `s20gsT5`, `s20gsT30`, `s20gsT60` (canlı 15).
- **Canlının kendi günleri (85):** `NODE_USE_ENV_PROXY=1 node scripts/signals-live.mjs <durum dosyası> <yeni klasör> [gün, 1.9]` (~2,5 dk). OKX'in mumlarını, fonlamasını ve 5 dakikalık alıcı/satıcı satırlarını (borsa yalnız 2 gün saklar) indirir, `canliL5` varyantını oynatır, işlemleri yan yana yazar. `canliL5` = canlı ayarlar, kontrol `LATE` dakika geç (araç canlı kayıttan okur: 25 Ara'ya kadar 10, sonra 0), en çok 12 akış okuması, 5 dakikalık satırlar; `BEFORE=<dosya>` = testten önceki işlemler. Klasör sonra başka denemeler için veri seti olarak kalır.
- İlan edilen fonlama (85): `python3 -I scripts/fetch-premium.py bn <setler>` → `<COIN>_fre.json`; varyantlar `s20gsfrL` (süzgeç ve akış puanı), `s20gsfrS` (yalnız süzgeç), `s20gsfr0` (süzgeç yok). İş listesi: `(grep bn/ r39/jobs_p.txt; cat r83/jobs.txt) > jobs.txt`, sonuç klasörü `r87`.
- Gerçek 1 dakikalık fiyatla yeniden oynatma: `scripts/r78/dakika.mjs`, özet `dakika.py`; kayma `kayma.py`, fonlama `fonlama.py`.
- Para akışı geçmişi: `NODE_USE_ENV_PROXY=1 node scripts/r79/akis.mjs <veri klasörü> …` (Binance arşivi → `_flow.json`: `taker` saatlik, `tk15` 15 dakikalık, `oi`, `bin` spot).
- Akışla 43 dönem: `awk '{$5="Pq"; print}' r39/jobs_n.txt > r39/jobs_p.txt`, sonra `EQ=1 JOBS=r39/jobs_p.txt sh scripts/run43.sh <klasör> <taban> <varyantlar>` ve `sum43.py`. Klasör `r79`'da adlar eski: `s20gs` = son tam saat, `s20gsm30` = canlıdaki gibi (yeni kodda `s20gs`), `s20gsnf` = akışsız.
- Sinyal + sepet karışımı (`combo54.py`): `CURVES=<klasör>:<önekli varyant>` hangi ölçümün okunacağını seçer, varsayılan `r79:Pqs20gsm30`.

## Denetim ve yeni fikirler (Araştırma 75–83)
- `backtest.mjs` seçenekleri: `xc` = her alış ve satışta ek masraf (`s20gsc5 c10 c20`: 5/10/20 bp), `thr` = limit emir ancak fiyat o kadar öteye geçince dolar (`s20gsthr`: 3 bp), komşular `s20gsn15 n30 g25 g35 cap3 cap5 b15 b60 m48 m72 eq0`.
- Denetim (`scripts/r80/`): `denetim.py r80 r80r` (masraf payı, yoğunluk, blok örnekleme, piyasa türleri, rastgele girişe göre; günlük seriyi `r80_gunler.npz`'ye yazar), `denemeler.py <bt>` (bütün denemeler → düzeltilmiş Sharpe, PBO), `deneme_sepet.py` (sepetin 107 kuralı), `kanit.py r80r <denetim eklentisi> <çıkış>` (ikinci program), `pay.py` (iki tarafın payı, 81). Hepsi `SCRATCH=<scratchpad> python3 -W ignore …`.
- Gerçek 1 dakikalık fiyatla giriş denemesi (82): işlem listeleri `DUMP=Pqs20gs`, sonra `NODE_USE_ENV_PROXY=1 node scripts/r82/pasif.mjs <listeler> <çıkış> <parça>/4` ve `python3 -I scripts/r82/pasif.py <çıkışlar>`.
- 2020 sınavı (83): `EQ=1 JOBS=r83/jobs.txt sh scripts/run43.sh r83 s20gs s20gsnf s20gsc10 s20gsC1 …`, sonra `scripts/r83/taze.py`. Başka bir dönem listesinin eğrileri: `CURVES=<klasör>:<varyant> CURVEJOBS=<iş listesi>`.
- Şelale (75): `scripts/r75/pak.py <setler>` → `olay.py <klasör>` → `bizim.py <klasör> <işlem listeleri>`. Çıkarma duyurusu (76): `spot.mjs` → `duyuru.py` → `veri.py` → `olay.py`. Çiftler (77): `scripts/r77/t77.py`.

## Opsiyon verisi ve oynaklığa göre boyut (Araştırma 92–96)
- **Kaynak:** OKX her günün bütün işlemlerini yayımlıyor: `https://www.okx.com/cdn/okex/traderecords/trades/daily/<YYYYAAGG>/alloption-trades-<YYYY-AA-GG>.zip` (1 Ocak 2023'ten dünkü güne; gün UTC+8'e göre; 25–800 KB). Vadeliler `allswap-trades-…` (Ekim 2021'den beri, günde 60 MB – 1,2 GB). Süresi o gün dolan opsiyonların işaret fiyatı `market/history-mark-price-candles` ile yalnız aynı gün alınabiliyor; endeks mumları `market/history-index-candles` (en az Aralık 2022'den beri).
- Komutlar (`export SCRATCH=<scratchpad>`, çalışma klasörü `$SCRATCH/r92`): `indir.py $SCRATCH/r92 bvol kl` (Binance oynaklık endeksi, 5 dakikalık mumlar), `indir_isl.py $SCRATCH/r92/isl` (205 MB), `endeks.py`, `isle.py $SCRATCH/r92` (işlemler tek tabloya), `iv.py` (her işlemin oynaklığı), `yuzey.py 20 24` (saatlik eğriler), denetimler `kabul.py`, `kabul2.py`, `denetim3.py`, kodun uydurma piyasada sınanması `uydurma.py`, sonuç `sonuc.py`, `prim.py`, `komsu.py` (2,5 dk), `yon.py`; 93: `olcu.py`, `t93.py`, `t93b.py`. scipy yok, normal dağılım `bs.py`'de tabloyla.
- 94–96 (`scripts/r95/`): `mum.py $SCRATCH/r95/ham` (BTC ve ETH günlük kapanış), `t94.py`, `t94b.py` (günlük seri), `f95.py` (katsayılar → `boyut.json`), `yil2020.py`; gerçek takip: `git apply scripts/r95/backtest.patch`, sonra `DAYF=$SCRATCH/r95/boyut.json EQ=1 JOBS=r88_jobs.txt sh scripts/run43.sh r95 s20gs s20gsvm s20gsvmr`, `t95.py`, `t96.py`. Bir boyut kuralını bir daha yalnız günlük seriyle deneme.

## Canlının baktığı geniş liste, veri onarımı ve iki tarafın payı (Araştırma 97–100, `scripts/r97/`)
- **Geniş setler (39 dönem, 2.160 gün, 150 coin):** `bn/x2101 … x2312`, `xbull21 … xoct25`, `x2404 … x2604` ve hiç bakılmamışken bir kez kullanılan `x2606 x2608 x2610` (18 Haz – 1 Ara 2026). İş listesi `r99_jobs.txt` (run43 için 5 sütun), `r99_jobs7.txt` (aynısı + `kn eqh`; `combo54.py` ve `mc.py` `CURVEJOBS` ile bunu ister). Dar h setlerinin tarihlerine geniş liste: `python3 -I genis.py h2101 h2104 …` (dar listenin dosyalarını bağlar, kalanı indirir).
- **2026'da Binance vadelide hisse, altın, petrol de var**; canlı bot bakmıyor. Yeni set indirirken `EXCLUDE=<ad listesi>` ver: liste `hisse.py`'den (OKX'in kendi sınıfı + adları tek tek okudum; 306 ad).
- **Binance'in aylık mum dosyaları eksik:** 26–28 Şub ve 1–2 Nis 2022'de coinlerin üçte biri, BNX'in birkaç günü yok; günlük dosyalarda var. Ayrıca aynı adla başka kontrat başlayabiliyor (BNX, PUMP, LIT; 4 saatlik geçmişte AERGO, ANT, CTK, CVC, CVX, SLP, MAVIA, MDT, NU, TLM, ICP). `python3 -I scripts/fetch-binance.py mend <set> …` ikisini de düzeltir (asıl dosyalar `bn/onceki/`), yeni indirmeler kendiliğinden geçer. 4 saatlik kesintisiz geçmiş: `delik.py` → `doldur.py` → `panel.py` → `c2yeni.py` (sepetin ağırlıkları `r69/c2.npz`); eski dosyalar `…_eksik.npz`, `c2_eski.npz`.
- Geniş setlere para akışı: `python3 -I met99.py <parça> 2 <setler>` (saatlik açık pozisyon, Aralık 2021'den beri var), sonra `akis.mjs`.
- Koşu ve sonuç: `EQ=1 JOBS=r99_jobs.txt sh scripts/run43.sh r99 s20gs s20gsu100 s20gsu75 s20gsu60 s20gsu45 s20gsu60d30` (~20 dk), `SCRATCH=<scratchpad> python3 -W ignore scripts/r97/t99.py`. Varyant `s20gsu<n>` = yalnız son 24 saatin en hacimli n coini, `s20gsu60d30` = son 30 günün. OKX ile Binance'in hacim sırası: `hacim_iki.py`; OKX'te adı değişen kontrat var mı: `ayniad.mjs`.
- Beklenti bu listeyle: `CURVES=r99:<varyant> CURVEJOBS=r99_jobs7.txt python3 scripts/r68/mc.py <hesap $>`, paneldeki `PAST` satırı `scripts/r97/past.py`.
- İki tarafın payı (100): `SCRATCH=<scratchpad> python3 -W ignore scripts/r97/pay100.py` (dokuz şart, komşular), `pay100b.py` (blok t, bootstrap, ikinci hesap, yalnız sepetin en kötü pencereleri). `mc.py` payları `K` ve `G` ile alır (varsayılan 0,45 ve 0,65; eskisi `K=.7 G=.5`).

## Sepetin limit emirleri (Araştırma 103, `scripts/r103/`)
- Sepetin gerçek kodla her gece yaptığı işlemler: `TAKER=r58/okxtk node scripts/r103/liste.mjs bt/okxd r103/liste.json`. Bu işlemlerin 00:00–01:39 arası 1 dakikalık mumları: `STEP=3 OFF=<0|1|2> python3 -I scripts/r103/indir.py r103/liste.json r103/mum_3_<n>.jsonl` (her üçüncü gece, ~12.000 işlem, saniyede 9 istek, 20–30 dk; durdurulup sürdürülebilir).
- `python3 -I scripts/r103/olc.py <dosyalar>` kuralları ve komşularını ölçer (`olc.py uydurma`: cevabı bilinen uydurma fiyat). `sinav.py <sepetin günlük sonucu> <dosyalar>` ikinci sınavın altı şartı; günlük sonuç `basket-test.mjs`'nin `OUT=<dosya>` çıktısıdır. `yan.py <dosyalar>`: emrin fiyatı ile beklemenin başı arasındaki boşluğun bedeli, en büyük sıçramalar, gerçek dakikaların fitilleri, canlı kaydın gürültüsü.
- Gerçek tek tek işlemlerle aynı ölçü: `sh scripts/r103/islem.sh <klasör> <yyyyaagg> …` (OKX'in günlük işlem dosyasından ilk 20 dakika), sonra `kiyas.py <liste.json> <mum dosyası> <klasör>`.
- Sinyal girişleri için aynı soru (104, `scripts/r104/`): `cd bt && DUMP=Pqs20gsu60 JOBS=r99_jobs.txt sh …/scripts/run43.sh <klasör> s20gsu60` (işlemler `bn/trades_<set>_…json`), `liste.py bt r104/liste.json` (her işlem bir kez, hesaptaki payıyla), `indir.py okx|binance liste.json <dosya>` (karardan sonraki 100 dakika; OKX 22 dk, Binance 4 dk), `olc.py liste.json <dosya> <özet.json>`, `sinav.py <okx özeti> <binance özeti>`, `bilgi.py bt liste.json <dosya>` (dolan ve dolmayan işlemlerin geçmişteki sonucu).

## 1 dakikalık mumlar, 2018–2019 ve fonlama ödemeleri (Araştırma 105–110)
Hepsi `export SCRATCH=<scratchpad>` ister; çalışma klasörleri `$SCRATCH/r105` ve `$SCRATCH/r109`, betikler kendi klasörlerinden okunur.
- **1 dakikalık mumlar (105–107, `scripts/r105/`):** `liste.py`, `liste2.py` hangi coin-ayların gerektiğini yazar; `python3 -I indir.py <liste.json> $SCRATCH/r105/gun <parça> <parça sayısı>` (10.800 aylık dosya; mumlar saklanmaz, coin-gün başına 259 sayı: saatin dakikasına ve günün saatine göre hacim, alış, getiri), `doldur.py` (Şub/Nis 2022'nin eksik günleri), `kur.py` → `dakika.npz`, `saatlik.npz` ve 4 saatlik arşivle sağlama. `t105.py guc | deneme <bp> | sonuc`. Yalnız risk: `risk.py`, `risk2.py` (`epo.py`: birlikte oynayan coinleri bilen ağırlıklar).
- **2018–2019 (108, `scripts/r108/`):** `spot_liste.py` → `spot_indir.py list`, `spot_indir.py get <parça> <parça sayısı>` (13.015 dosya, 4 süreçle ~150 sn) → `spot_kur.py` (coin başına dolar serisi + 4 saatlik panel `long/panel_spot.npz`) → `setler108.sh` (11 set: `bn/s1803 … s1911`, 119–162 coin) → `EQ=1 JOBS=s108_jobs.txt sh scripts/run43.sh r108 s20gsu60` (önek `Nq`). Sağlama `dogrula108.py`, `dogrula108b.py`; karar `t108.py`; ayrıntı `bak108.py`; rastgele girişler `run43.sh r108r s20gsu60 s20gsu60C1 …`, `rnd108.py <klasör>`. **Bu yıllar bir kez kullanıldı; bir daha sınav sayılmaz.** Alıcı verisi ve fonlama yok.
- **Fonlama ödemeleri (109–110, `scripts/r109/`):** `say.py` (fetch-long'un ham fonlama dosyalarından bütün ödemeler → `odeme.npz`), `indir.py liste | al <parça> <parça sayısı>` (ödemenin 70 dakika öncesinden 75 dakika sonrasına), `t109.py [uydurma <geri alınan pay> <tohum>]`; 110: `liste110.py`, `indir2.py liste | al <parça> <parça sayısı> olay110.npz p110`, `t110.py`.

## Eski haber başlıkları (Araştırma 113, `scripts/r113/`)
- **Kaynak:** `git clone https://github.com/soheilrahsaz/cryptoNewsDataset` (CC0; CryptoPanic, 2017 – 3 Aralık 2025), `csvOutput/*.rar` → `bsdtar -xf` (paket `libarchive-tools`) → her biri kendi klasöründe `<ad>/<ad>.csv`. **Dikkat:** haberlerden aylar sonra coin coin toplanmış (yaşayan coinler), etiketler kısmen sözcükten üretilmiş ("Stacks Up" → STX), oylar sonradan verilmiş.
- `python3 -I scripts/r113/oku.py <klasör> $SCRATCH` → `r116/site.json` (yalnız haber siteleri) ve `evren.json`; `node scripts/r113/olay.mjs` → canlı okuyucunun gördüğü anlar (`olay.json`, yalnız botun üç kaynağı `olay3.json`); `python3 -W ignore scripts/r113/t113.py [say | dene]` sınav; `node scripts/r113/giris.mjs` canlı haber kuralının geçmiş SHORT işlemlerine etkisi (~2,5 dk).
