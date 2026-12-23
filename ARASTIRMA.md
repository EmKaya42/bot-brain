# Araştırma kılavuzu: geçmiş veri testleri

Sonuçlar ve kararlar `NOTLAR.md`'de. Burada sadece veri, komutlar ve ölçütler var. Çalışma klasörü: `/tmp/claude-0/s/472949100093/scratchpad/bt` (kaybolursa aşağıdaki betiklerle yeniden kurulur).

## Veri: 43 dönem
| grup | setler | not |
|---|---|---|
| 27 sıradan dönem | `bn/h2101` … `bn/h2604` | Araştırma 39'da ilk kez kullanıldı; 30–62 gün, 60 coin, para akışı yok |
| 9 uzun geçmiş | `bn/bull21 crash21 luna22 ftx22 calm23 bull24 aug24 chop25 oct25` | büyük olaylara göre seçildi (Araştırma 37), ~60 gün, para akışı yok |
| 7 eski | `d3 dall d4 d5 d90 d6 w/w1` | d3, dall, d6, w1'de para akışı var; d6 ve w1 beşer kaydırılmış 24 günlük pencere; w1 = 150 OKX coini (17 Kas–22 Ara), canlıya en yakını |

- Bütün setler artık görüldü. Yeni bir fikrin temiz sınavı: yeni günler (`w2`, ~29 Aralık'tan sonra) ve henüz indirilmemiş aylar (2020, daha az coin; arşivde olup olmadığına bak).
- Yeni dönem: `python3 -I scripts/fetch-binance.py <ad> <başlangıç YYYY-AA-GG> <bitiş> [60] [25]` → `bn/<ad>` + `bn/<ad>.meta.json` (`days` = test günü).
- Geniş set yenileme (~haftada bir): `node fetchW1.mjs w2 150 35`, sonra `node fetchFlow.mjs w/w2 36` ve `node fetchOvol.mjs w/w2 <başlangıçtan 10 gün önce>`.
- `fng_all.json` = 2018'den beri Korku-Açgözlülük.

## Yeni bir kuralı deneme
1. `scripts/backtest.mjs` içinde varyant ekle (`V[\`${pre}ad\`] = { ...V[\`${pre}s20\`], … }`). `Pq…` = para akışıyla, `Nq…` = akışsız; `s20` = bugünkü ana bot, `D0` = 23 Aralık'a kadarki ana bot.
2. 43 dönemde çalıştır (bt klasöründen; 4 süreç, varyant başına ~2–3 dk; önce `ONLY='bn/h2[1-3]'` gibi bir parçayla dene):
   `sh /home/user/bot-brain/scripts/run43.sh r40 s20 <varyantlar>` (öneksiz adlar)
3. Özet: `python3 -I /home/user/bot-brain/scripts/sum43.py r40 s20` (dönem dönem için sona `x`).
- Trend kuralları (dc60 = `D`): `node scripts/trend-backtest.mjs bn/<ad> <gün> 0 D <varyantlar>` (saniyeler sürer).
- Saatlik hesap eğrisi: `EQ=1` ile run43.sh, `EQOUT=<önek>` ile tek tek; iki eğriyi birleştirme `scripts/combine-eq.mjs` veya scratchpad `mix43.py`.
- Kaydırılmış pencere + tohum: `SEEDS=5 PAR=4 node scripts/windows.mjs w/w1 24 0.125,2.125,4.125,6.125,8.125 <taban> <varyantlar>` (d6: `d6 24 0,2,4,6,8`).
- İşlem listesi ve özellikler: `DUMP=<varyant>` (+ `FEAT=1`, lib/meta.js).

## Ölçüt (taban s20)
- Dönemlerin ≥%70'inde daha iyi, ortalama ≥5 puan, en fazla %10'unda 10 puandan çok kötü, en kötü gün kötüleşmemeli, komşu ayarlar da iyi.
- Önce tahminini yaz (hangi kural, neden iyi olmalı), sonra sonuca bak. Çok sayıda varyant deneyip en iyisini seçmek kendini kandırmaktır: 40 denemenin 1–2'si şansla geçer.
- Geçen kural önce laboratuvara ayrı defter olarak girer; ana bota 30 kapanan canlı işlemden sonra. Riski artıran değişiklik yok.

## Dikkat
- 4 işlemci var: aynı anda en fazla 4 süreç. Uzun işleri arka planda, sonunda işaret dosyasıyla (`touch …/done`) çalıştır.
- Koşu sürerken kullanılan dosyaları değiştirme; run43.sh bu yüzden kodun kopyasıyla çalışır.
- İndirilen dosyaları okuyan Python `-I` ile çalışır; betikler indirilen klasörlerin dışında durur.
- Tek dönemlik fark ±8–12 puan şans olabilir (Araştırma 31).
